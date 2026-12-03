import { releaseExpiredCheckoutHolds } from "@/server/services/checkout-holds";
import { checkoutWindowMs } from "@/lib/pack-coupon";
import { assertCouponCapacity, CouponCapacityError, couponUsage } from "@/server/services/coupon-usage";
import { discountCoupons } from "@/db/schema";
import { randomBytes } from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db, type DbTransaction } from "@/db";
import {
  addonVouchers,
  bookingBatches,
  bookings,
  checkoutAddons,
  classSessions,
  coaches,
  disciplines,
  events,
  orderItems,
  orders,
  packPlans,
  sessionLedger,
  userPacks,
  users,
  waitlistEntries,
} from "@/db/schema";
import {
  computePackExpirationUtc,
  evaluateSixHourCancellation,
} from "@/lib/timezone";
import { recordLegalTermsAcceptance } from "@/server/actions/terms";
import { activateOrRenewFixedSubscriptionTx } from "./fixed-subscriptions-engine";
import {
  sendBookingAndVoucherConfirmation,
  sendPackPurchaseWithSixHourPolicy,
  sendPartnerAddonSaleAlert,
  sendWaitlistSpotReleasedAlert,
} from "./notifications";

function generateUniqueVoucherCode(): string {
  return `PC-SPA-${randomBytes(12).toString("hex").toUpperCase()}`;
}

async function consumeCreditsFromUserPacksTx(
  tx: DbTransaction,
  params: {
    userId: string;
    bookingIdsWithTitles: Array<{ bookingId: string; label: string }>;
    now?: Date;
    performedBy?: string;
  }
): Promise<Array<{ bookingId: string; userPackId: string }>> {
  const now = params.now ?? new Date();
  const eligibilityAt = now.toISOString();

  const lockedPacksResult = await tx.execute(sql`
    SELECT id, sessions_remaining, activation_trigger, validity_days, status, expires_at
    FROM public.user_packs
    WHERE user_id = ${params.userId}::uuid
      AND status IN ('ACTIVE', 'PENDING_FIRST_USE')
      AND sessions_remaining > 0
      AND (activated_at IS NULL OR activated_at <= ${eligibilityAt}::timestamptz)
      AND (expires_at IS NULL OR expires_at > ${eligibilityAt}::timestamptz)
    ORDER BY
      CASE WHEN status = 'ACTIVE' THEN 0 ELSE 1 END ASC,
      expires_at ASC NULLS LAST,
      purchased_at ASC
    FOR UPDATE
  `);

  const availablePacks = lockedPacksResult as unknown as Array<{
    id: string;
    sessions_remaining: number;
    activation_trigger: "ON_PURCHASE" | "ON_FIRST_BOOKING";
    validity_days: number;
    status: "ACTIVE" | "PENDING_FIRST_USE";
    expires_at: Date | null;
  }>;

  const totalAvailable = availablePacks.reduce(
    (sum, p) => sum + Number(p.sessions_remaining),
    0
  );

  if (totalAvailable < params.bookingIdsWithTitles.length) {
    throw new Error(
      `Saldo insuficiente: seleccionaste ${params.bookingIdsWithTitles.length} clases y contás con ${totalAvailable} sesiones disponibles.`
    );
  }

  const assignments: Array<{ bookingId: string; userPackId: string }> = [];
  let packIdx = 0;

  for (const item of params.bookingIdsWithTitles) {
    while (
      packIdx < availablePacks.length &&
      availablePacks[packIdx].sessions_remaining <= 0
    ) {
      packIdx++;
    }

    const chosenPack = availablePacks[packIdx];
    const isFirstUseActivation = chosenPack.status === "PENDING_FIRST_USE";
    const newRemaining = Number(chosenPack.sessions_remaining) - 1;
    chosenPack.sessions_remaining = newRemaining;

    const nextStatus = newRemaining === 0 ? "EXHAUSTED" : "ACTIVE";
    const activatedAt = isFirstUseActivation ? now : undefined;
    const computedExpiresAt = isFirstUseActivation
      ? computePackExpirationUtc(now, Number(chosenPack.validity_days))
      : undefined;

    if (isFirstUseActivation) {
      chosenPack.status = "ACTIVE";
    }

    await tx
      .update(userPacks)
      .set({
        sessionsRemaining: newRemaining,
        status: nextStatus,
        ...(activatedAt ? { activatedAt } : {}),
        ...(computedExpiresAt ? { expiresAt: computedExpiresAt } : {}),
      })
      .where(eq(userPacks.id, chosenPack.id));

    await tx.insert(sessionLedger).values({
      userId: params.userId,
      userPackId: chosenPack.id,
      bookingId: item.bookingId,
      movementType: "BOOKING_DEBIT",
      delta: -1,
      balanceAfter: newRemaining,
      notes: item.label,
      performedBy: params.performedBy ?? params.userId,
    });

    assignments.push({
      bookingId: item.bookingId,
      userPackId: chosenPack.id,
    });
  }

  return assignments;
}

export async function confirmMultiClassBookingBatchWithPack(params: {
  userId: string;
  classSessionIds: string[];
  acceptedTermsVersion: number;
  staffOverride?: { actorId: string; reason: string };
}) {
  const uniqueSortedSessionIds = Array.from(
    new Set(params.classSessionIds)
  ).sort();
  if (uniqueSortedSessionIds.length === 0) {
    throw new Error("Seleccioná al menos una clase para reservar.");
  }

  const txResult = await db.transaction(async (tx) => {
    await releaseExpiredCheckoutHolds(tx);

    // Serializa reservas concurrentes de una misma alumna, incluso cuando
    // los turnos seleccionados son sesiones distintas que podrían superponerse.
    const [studentProfile] = await tx
      .select({ role: users.role })
      .from(users)
      .where(eq(users.id, params.userId))
      .for("update");

    if (params.staffOverride && studentProfile?.role !== "ALUMNA") {
      throw new Error("Seleccioná una alumna válida.");
    }

    const lockedSessions = await tx
      .select()
      .from(classSessions)
      .where(inArray(classSessions.id, uniqueSortedSessionIds))
      .orderBy(asc(classSessions.id))
      .for("update");

    if (lockedSessions.length !== uniqueSortedSessionIds.length) {
      throw new Error(
        "Uno o más turnos seleccionados ya no existen en la agenda."
      );
    }

    const now = new Date();

    for (const sess of lockedSessions) {
      if (sess.status !== "SCHEDULED") {
        throw new Error(
          "Uno de los turnos seleccionados fue cancelado o ya finalizó."
        );
      }
      if (sess.startsAt <= now) {
        throw new Error("No es posible reservar una clase que ya comenzó.");
      }
      if (sess.seatsOccupied >= sess.capacityTotal) {
        throw new Error(
          "Se acaba de ocupar la última cama en uno de los horarios elegidos. Podés anotarte en su lista de espera."
        );
      }
    }

    const existingBookings = await tx
      .select({ classSessionId: bookings.classSessionId })
      .from(bookings)
      .where(
        and(
          eq(bookings.userId, params.userId),
          inArray(bookings.classSessionId, uniqueSortedSessionIds),
          inArray(bookings.status, [
            "PENDING_PAYMENT_HOLD",
            "FIXED_SLOT_RESERVED",
            "CONFIRMED",
          ])
        )
      );

    if (existingBookings.length > 0) {
      throw new Error(
        "Ya contás con un reformer reservado en uno de los horarios elegidos."
      );
    }

    const batchId = crypto.randomUUID();
    const legalMeta = await recordLegalTermsAcceptance(tx, {
      userId: params.userId,
      acceptedTermsVersionNumber: params.acceptedTermsVersion,
      contextType: params.staffOverride ? "STAFF_BOOKING_CONFIRM" : "BOOKING_CONFIRM",
      referenceId: batchId,
    });

    await tx.insert(bookingBatches).values({
      id: batchId,
      userId: params.userId,
      totalClasses: lockedSessions.length,
      termsVersionId: legalMeta.termsVersionId,
      termsVersion: legalMeta.termsVersion,
      termsAcceptedAt: legalMeta.termsAcceptedAt,
    });

    const insertedBookingMeta: Array<{ bookingId: string; label: string }> = [];

    for (const sess of lockedSessions) {
      const bookingId = crypto.randomUUID();
      await tx.insert(bookings).values({
        id: bookingId,
        batchId,
        userId: params.userId,
        classSessionId: sess.id,
        status: "CONFIRMED",
        termsVersion: legalMeta.termsVersion,
        termsAcceptedAt: legalMeta.termsAcceptedAt,
      });

      await tx
        .update(classSessions)
        .set({
          seatsOccupied: sql`${classSessions.seatsOccupied} + 1`,
          lockVersion: sql`${classSessions.lockVersion} + 1`,
        })
        .where(eq(classSessions.id, sess.id));

      insertedBookingMeta.push({
        bookingId,
        label: params.staffOverride
          ? `Reserva excepcional: ${params.staffOverride.reason}`
          : `Reserva turno ${sess.startsAt.toISOString()}`,
      });
    }

    const packAssignments = await consumeCreditsFromUserPacksTx(tx, {
      userId: params.userId,
      bookingIdsWithTitles: insertedBookingMeta,
      performedBy: params.staffOverride?.actorId,
    });

    for (const assign of packAssignments) {
      await tx
        .update(bookings)
        .set({ userPackId: assign.userPackId })
        .where(eq(bookings.id, assign.bookingId));
    }

    const [student] = await tx
      .select()
      .from(users)
      .where(eq(users.id, params.userId));

    const richSessions = await tx
      .select({
        disciplineName: disciplines.name,
        coachName: coaches.name,
        startsAt: classSessions.startsAt,
      })
      .from(classSessions)
      .innerJoin(disciplines, eq(classSessions.disciplineId, disciplines.id))
      .innerJoin(coaches, eq(classSessions.coachId, coaches.id))
      .where(inArray(classSessions.id, uniqueSortedSessionIds))
      .orderBy(asc(classSessions.startsAt));

    return {
      batchId,
      bookedCount: lockedSessions.length,
      student,
      richSessions,
    };
  });

  if (txResult.student) {
    await sendBookingAndVoucherConfirmation({
      userId: txResult.student.id,
      fullName: txResult.student.fullName,
      email: txResult.student.email,
      phoneE164: txResult.student.phoneE164,
      whatsappOptIn: txResult.student.whatsappOptIn,
      referenceKey: txResult.batchId,
      classesSummary: txResult.richSessions,
    });
  }

  return {
    batchId: txResult.batchId,
    bookedCount: txResult.bookedCount,
  };
}

export async function executeSixHourCancellationTx(params: {
  userId: string;
  bookingId: string;
}) {
  const txOutcome = await db.transaction(async (tx) => {
    const [booking] = await tx
      .select()
      .from(bookings)
      .where(
        and(eq(bookings.id, params.bookingId), eq(bookings.userId, params.userId))
      )
      .for("update");

    if (!booking) {
      throw new Error("No encontramos esa reserva en tu cuenta.");
    }

    if (booking.status !== "CONFIRMED") {
      throw new Error("Esta reserva ya fue cancelada o procesada anteriormente.");
    }

    const [session] = await tx
      .select()
      .from(classSessions)
      .where(eq(classSessions.id, booking.classSessionId))
      .for("update");

    if (!session) {
      throw new Error("El turno asociado no existe.");
    }

    const [disc] = await tx
      .select({ name: disciplines.name })
      .from(disciplines)
      .where(eq(disciplines.id, session.disciplineId));
    const [coach] = await tx
      .select({ name: coaches.name })
      .from(coaches)
      .where(eq(coaches.id, session.coachId));

    const now = new Date();
    const evaluation = evaluateSixHourCancellation(session.startsAt, now);

    if (evaluation.isAlreadyStarted) {
      throw new Error("La clase ya comenzó y no admite cancelación.");
    }

    await tx
      .update(classSessions)
      .set({
        seatsOccupied: sql`GREATEST(0, ${classSessions.seatsOccupied} - 1)`,
        lockVersion: sql`${classSessions.lockVersion} + 1`,
      })
      .where(eq(classSessions.id, session.id));

    if (evaluation.recoversSession) {
      await tx
        .update(bookings)
        .set({
          status: "CANCELLED_EARLY_RECOVERED",
          cancelledAt: now,
          hoursBeforeStartAtCancel: evaluation.hoursBeforeStart.toFixed(2),
        })
        .where(eq(bookings.id, booking.id));

      if (booking.userPackId) {
        const [pack] = await tx
          .select()
          .from(userPacks)
          .where(eq(userPacks.id, booking.userPackId))
          .for("update");

        if (pack) {
          const newBalance = pack.sessionsRemaining + 1;
          const isStillValid = !pack.expiresAt || pack.expiresAt > now;
          const restoredStatus =
            pack.status === "EXHAUSTED" && isStillValid ? "ACTIVE" : pack.status;

          await tx
            .update(userPacks)
            .set({
              sessionsRemaining: newBalance,
              status: restoredStatus,
            })
            .where(eq(userPacks.id, pack.id));

          await tx.insert(sessionLedger).values({
            userId: params.userId,
            userPackId: pack.id,
            bookingId: booking.id,
            movementType: "EARLY_CANCEL_REFUND_CREDIT",
            delta: 1,
            balanceAfter: newBalance,
            notes: `Cancelación anticipada (${evaluation.hoursBeforeStart} hs >= 6 hs): sesión reintegrada al pack`,
            performedBy: params.userId,
          });
        }
      }
    } else {
      await tx
        .update(bookings)
        .set({
          status: "CANCELLED_LATE_FORFEITED",
          cancelledAt: now,
          hoursBeforeStartAtCancel: evaluation.hoursBeforeStart.toFixed(2),
        })
        .where(eq(bookings.id, booking.id));

      if (booking.userPackId) {
        const [pack] = await tx
          .select()
          .from(userPacks)
          .where(eq(userPacks.id, booking.userPackId));

        if (pack) {
          await tx.insert(sessionLedger).values({
            userId: params.userId,
            userPackId: pack.id,
            bookingId: booking.id,
            movementType: "LATE_CANCEL_FORFEIT_LOG",
            delta: 0,
            balanceAfter: pack.sessionsRemaining,
            notes: `Cancelación con ${evaluation.hoursBeforeStart} hs (< 6 hs): sesión perdida según política`,
            performedBy: params.userId,
          });
        }
      }
    }

    const waitingList = await tx
      .select({
        entryId: waitlistEntries.id,
        userId: users.id,
        fullName: users.fullName,
        email: users.email,
        phoneE164: users.phoneE164,
        whatsappOptIn: users.whatsappOptIn,
      })
      .from(waitlistEntries)
      .innerJoin(users, eq(waitlistEntries.userId, users.id))
      .where(
        and(
          eq(waitlistEntries.classSessionId, session.id),
          eq(waitlistEntries.status, "WAITING")
        )
      )
      .orderBy(asc(waitlistEntries.createdAt))
      .limit(3);

    if (waitingList.length > 0) {
      await tx
        .update(waitlistEntries)
        .set({ status: "NOTIFIED", notifiedAt: now })
        .where(
          inArray(
            waitlistEntries.id,
            waitingList.map((w) => w.entryId)
          )
        );
    }

    return {
      recoveredSession: evaluation.recoversSession,
      hoursBeforeStart: evaluation.hoursBeforeStart,
      waitingList,
      startsAt: session.startsAt,
      disciplineName: disc?.name ?? "Pilates Reformer",
      coachName: coach?.name ?? "tu Coach",
    };
  });

  // Dispara alerta automática de cupo liberado a la lista de espera (fuera de la transacción DB)
  for (const w of txOutcome.waitingList) {
    await sendWaitlistSpotReleasedAlert({
      waitlistEntryId: w.entryId,
      userId: w.userId,
      fullName: w.fullName,
      email: w.email,
      phoneE164: w.phoneE164,
      whatsappOptIn: w.whatsappOptIn,
      disciplineName: txOutcome.disciplineName,
      coachName: txOutcome.coachName,
      startsAt: txOutcome.startsAt,
    });
  }

  return {
    recoveredSession: txOutcome.recoveredSession,
    hoursBeforeStart: txOutcome.hoursBeforeStart,
    waitlistNotifiedCount: txOutcome.waitingList.length,
  };
}

/**
 * Acreditación atómica e idempotente de una orden aprobada (Packs, Clases sueltas,
 * Suscripción Horario Fijo Ciclo 1, Eventos y Vouchers de Extras/Upsells del Spa).
 */
export async function fulfillApprovedOrderTransaction(params: {
  orderId: string;
  mpPaymentId: string;
  providerApprovedAt?: Date;
  bankTransferApproval?: true;
  simulateFixedEnrollment?: true;
}) {
  const outcome = await db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(orders)
      .where(eq(orders.id, params.orderId))
      .for("update");

    if (!order) {
      throw new Error(`Orden ${params.orderId} no encontrada.`);
    }

    if (params.bankTransferApproval && (
      order.paymentMethod !== "BANK_TRANSFER" ||
      !["UNDER_REVIEW", "APPROVED"].includes(order.paymentStatus)
    )) {
      throw new Error("Solo podés aprobar una transferencia informada y en revisión.");
    }

    if (order.paymentStatus === "TRANSFER_REJECTED") {
      throw new Error("La transferencia ya fue rechazada.");
    }

    if (["APPROVED", "COUPON_PAYMENT_REVIEW", "FIXED_PAYMENT_REVIEW", "REFUNDED"].includes(order.paymentStatus)) {
      if (order.paymentMethod === "MERCADOPAGO" && order.mpPaymentId !== params.mpPaymentId) {
        throw new Error("La orden ya tiene registrado otro pago de Mercado Pago.");
      }
      return { alreadyProcessed: true as const, order };
    }

    if (order.couponId) {
      const [coupon] = await tx.select().from(discountCoupons)
        .where(eq(discountCoupons.id, order.couponId)).for("update");
      const now = new Date();
      const usage = await couponUsage(tx, coupon.id, now, order.userId, order.id);
      try {
        assertCouponCapacity(coupon, usage);
      } catch (error) {
        if (!(error instanceof CouponCapacityError) || order.paymentMethod !== "MERCADOPAGO" ||
            !params.providerApprovedAt || now.getTime() - order.createdAt.getTime() < checkoutWindowMs) throw error;

        const [reviewOrder] = await tx.update(orders).set({
          paymentStatus: "COUPON_PAYMENT_REVIEW",
          mpPaymentId: params.mpPaymentId,
          paidAt: params.providerApprovedAt,
        }).where(eq(orders.id, order.id)).returning();
        return { alreadyProcessed: true as const, order: reviewOrder };
      }
    }

    const now = new Date();

    await tx
      .update(orders)
      .set({
        paymentStatus: "APPROVED",
        mpPaymentId: params.mpPaymentId,
        paidAt: now,
      })
      .where(eq(orders.id, order.id));

    const [student] = await tx
      .select()
      .from(users)
      .where(eq(users.id, order.userId));

    const items = await tx
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id));

    let creditedPackMeta: { name: string; sessionsCount: number } | null = null;
    const issuedVouchers: Array<{
      code: string;
      title: string;
      priceArs: number;
      partnerName: string;
      partnerEmail: string;
      partnerWhatsapp: string | null;
    }> = [];

    for (const item of items) {
      if (item.itemType === "PACK_PLAN" || item.itemType === "SINGLE_CLASS") {
        const [plan] = await tx
          .select()
          .from(packPlans)
          .where(eq(packPlans.id, item.referenceId));

        if (plan) {
          const snapshot = item.metadata as Partial<Pick<typeof plan,
            "sessionsCount" | "validityDays" | "activationTrigger">>;
          const sessionsCount = snapshot.sessionsCount ?? plan.sessionsCount;
          const validityDays = snapshot.validityDays ?? plan.validityDays;
          const activationTrigger = snapshot.activationTrigger ?? plan.activationTrigger;
          const immediate = activationTrigger === "ON_PURCHASE";
          const [createdPack] = await tx
            .insert(userPacks)
            .values({
              userId: order.userId,
              packPlanId: plan.id,
              orderId: order.id,
              sessionsInitial: sessionsCount,
              sessionsRemaining: sessionsCount,
              activationTrigger: activationTrigger,
              validityDays: validityDays,
              purchasedAt: now,
              activatedAt: immediate ? now : null,
              expiresAt: immediate
                ? computePackExpirationUtc(now, validityDays)
                : null,
              status: immediate ? "ACTIVE" : "PENDING_FIRST_USE",
            })
            .returning();

          await tx.insert(sessionLedger).values({
            userId: order.userId,
            userPackId: createdPack.id,
            orderId: order.id,
            movementType: "PURCHASE_CREDIT",
            delta: sessionsCount,
            balanceAfter: sessionsCount,
            notes: `Compra aprobada (${item.titleSnapshot}) · MP #${params.mpPaymentId}`,
          });

          creditedPackMeta = {
            name: item.titleSnapshot,
            sessionsCount: sessionsCount,
          };
        }
      }

      if (item.itemType === "FIXED_SUBSCRIPTION_INIT") {
        const subActivation = await activateOrRenewFixedSubscriptionTx(tx, {
          subscriptionId: item.referenceId,
          orderId: order.id,
          mpPaymentId: params.mpPaymentId,
          simulateEnrollment: params.simulateFixedEnrollment,
        });
        creditedPackMeta = {
          name: `${subActivation.packName} (Horario Fijo)`,
          sessionsCount: subActivation.sessionsCount,
        };
      }

      if (item.itemType === "CHECKOUT_ADDON") {
        const [addon] = await tx
          .select()
          .from(checkoutAddons)
          .where(eq(checkoutAddons.id, item.referenceId));

        if (addon) {
          const snapshot = item.metadata as Partial<Pick<typeof addon, "voucherValidityDays" | "partnerName">>;
          for (let q = 0; q < item.quantity; q++) {
            const voucherCode = generateUniqueVoucherCode();
            const expiresAt = computePackExpirationUtc(
              now,
              snapshot.voucherValidityDays ?? addon.voucherValidityDays
            );

            await tx.insert(addonVouchers).values({
              voucherCode,
              orderId: order.id,
              orderItemId: item.id,
              addonId: addon.id,
              userId: order.userId,
              status: "ISSUED",
              expiresAt,
              partnerNotifiedAt: now,
            });

            issuedVouchers.push({
              code: voucherCode,
              title: item.titleSnapshot,
              priceArs: item.unitPriceArs,
              partnerName: snapshot.partnerName ?? addon.partnerName,
              partnerEmail: addon.partnerNotifyEmail ?? "pilatesclubb@gmail.com",
              partnerWhatsapp: addon.partnerNotifyWhatsapp,
            });
          }
        }
      }

      if (item.itemType === "EVENT_TICKET") {
        await tx
          .update(events)
          .set({
            seatsSold: sql`LEAST(${events.capacityTotal}, ${events.seatsSold} + ${item.quantity})`,
          })
          .where(eq(events.id, item.referenceId));
      }
    }

    // Si tenía reservas en PENDING_PAYMENT_HOLD, las confirma y descuenta sesiones
    const confirmedClassesSummary: Array<{
      disciplineName: string;
      coachName: string;
      startsAt: Date;
    }> = [];

    const [heldBatch] = await tx
      .select()
      .from(bookingBatches)
      .where(eq(bookingBatches.orderId, order.id));

    if (heldBatch) {
      const heldBookings = await tx
        .select()
        .from(bookings)
        .where(
          and(
            eq(bookings.batchId, heldBatch.id),
            eq(bookings.status, "PENDING_PAYMENT_HOLD")
          )
        )
        .for("update");

      if (heldBookings.length > 0) {
        const assignments = await consumeCreditsFromUserPacksTx(tx, {
          userId: order.userId,
          now,
          bookingIdsWithTitles: heldBookings.map((b) => ({
            bookingId: b.id,
            label: `Confirmación automática post-pago orden #${order.orderNumber}`,
          })),
        });

        for (const assign of assignments) {
          await tx
            .update(bookings)
            .set({
              status: "CONFIRMED",
              holdExpiresAt: null,
              userPackId: assign.userPackId,
            })
            .where(eq(bookings.id, assign.bookingId));
        }

        const sessionRows = await tx
          .select({
            disciplineName: disciplines.name,
            coachName: coaches.name,
            startsAt: classSessions.startsAt,
          })
          .from(classSessions)
          .innerJoin(disciplines, eq(classSessions.disciplineId, disciplines.id))
          .innerJoin(coaches, eq(classSessions.coachId, coaches.id))
          .where(
            inArray(
              classSessions.id,
              heldBookings.map((h) => h.classSessionId)
            )
          )
          .orderBy(asc(classSessions.startsAt));

        confirmedClassesSummary.push(...sessionRows);
      }
    }

    return {
      alreadyProcessed: false as const,
      orderId: order.id,
      student,
      creditedPackMeta,
      confirmedClassesSummary,
      issuedVouchers,
    };
  });

  if (outcome.alreadyProcessed || !outcome.student) {
    return outcome;
  }

  // Disparo asíncrono de notificaciones post-transacción DB:
  // 1) Acreditación + Política de 6 horas (ÚNICO envío)
  if (outcome.creditedPackMeta) {
    await sendPackPurchaseWithSixHourPolicy({
      userId: outcome.student.id,
      fullName: outcome.student.fullName,
      email: outcome.student.email,
      phoneE164: outcome.student.phoneE164,
      whatsappOptIn: outcome.student.whatsappOptIn,
      orderId: outcome.orderId,
      packName: outcome.creditedPackMeta.name,
      sessionsCount: outcome.creditedPackMeta.sessionsCount,
    });
  }

  // 2) Confirmación de turnos reservados y/o Vouchers de Spa para la alumna
  if (
    outcome.confirmedClassesSummary.length > 0 ||
    outcome.issuedVouchers.length > 0
  ) {
    await sendBookingAndVoucherConfirmation({
      userId: outcome.student.id,
      fullName: outcome.student.fullName,
      email: outcome.student.email,
      phoneE164: outcome.student.phoneE164,
      whatsappOptIn: outcome.student.whatsappOptIn,
      referenceKey: outcome.orderId,
      classesSummary: outcome.confirmedClassesSummary,
      vouchers: outcome.issuedVouchers.map((v) => ({
        code: v.code,
        title: v.title,
        partnerName: v.partnerName,
      })),
    });
  }

  // 3) Notificación automática al Spa Aliado / Estudio por cada voucher vendido
  for (const v of outcome.issuedVouchers) {
    await sendPartnerAddonSaleAlert({
      voucherCode: v.code,
      addonTitle: v.title,
      priceArs: v.priceArs,
      partnerName: v.partnerName,
      partnerEmail: v.partnerEmail,
      partnerWhatsapp: v.partnerWhatsapp,
      studentName: outcome.student.fullName,
      studentEmail: outcome.student.email,
    });
  }

  return outcome;
}