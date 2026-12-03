import { addDays } from "date-fns";
import { and, asc, eq, gt, gte, inArray, lte, sql } from "drizzle-orm";
import { db, type DbTransaction } from "@/db";
import {
  bookings,
  classSessions,
  fixedSubscriptionSlots,
  fixedSubscriptions,
  packPlans,
  sessionLedger,
  subscriptionBillingCycles,
  userPacks,
  users,
  waitlistEntries,
  webhookEvents,
  weeklySchedules,
} from "@/db/schema";
import { cancelMpPreapprovalMandate, canSimulateFixedEnrollment, getMpMandate } from "@/lib/mercadopago";
import {
  computeNextFixedSubscriptionWindow,
  firstFixedCycleEndUtc,
} from "@/lib/timezone";
import {
  sendPackPurchaseWithSixHourPolicy,
  sendWaitlistSpotReleasedAlert,
} from "./notifications";

/**
 * Genera reservas CONFIRMED para el período ya pago `[serviceStart, serviceEnd]`
 * y reservas preventivas `FIXED_SLOT_RESERVED` para las 4 semanas siguientes,
 * garantizando que nadie le ocupe su reformer fijo antes del cobro anticipado del día -10.
 */
async function materializeFixedSlotsForSubscriptionTx(
  tx: DbTransaction,
  params: {
    subscriptionId: string;
    userId: string;
    userPackId: string;
    weeklyScheduleIds: string[];
    paidPeriodStart: Date;
    paidPeriodEnd: Date;
    termsVersion: number;
    termsAcceptedAt: Date;
  }
) {
  if (params.weeklyScheduleIds.length === 0) return;

  const rollingHorizon = addDays(params.paidPeriodEnd, 30);

  const matchingSessions = await tx
    .select()
    .from(classSessions)
    .where(
      and(
        inArray(classSessions.weeklyScheduleId, params.weeklyScheduleIds),
        eq(classSessions.status, "SCHEDULED"),
        gte(classSessions.startsAt, params.paidPeriodStart),
        lte(classSessions.startsAt, rollingHorizon)
      )
    )
    .orderBy(asc(classSessions.id))
    .for("update");

  const debitBooking = async (bookingId: string) => {
    const [pack] = await tx.update(userPacks)
      .set({
        sessionsRemaining: sql`${userPacks.sessionsRemaining} - 1`,
        status: sql`CASE WHEN ${userPacks.sessionsRemaining} = 1 THEN 'EXHAUSTED'::user_pack_status ELSE ${userPacks.status} END`,
      })
      .where(and(eq(userPacks.id, params.userPackId), gt(userPacks.sessionsRemaining, 0)))
      .returning({ balance: userPacks.sessionsRemaining });
    if (!pack) throw new Error("Las fechas fijas del ciclo superan las sesiones pagadas.");
    await tx.insert(sessionLedger).values({
      userId: params.userId, userPackId: params.userPackId, bookingId,
      movementType: "BOOKING_DEBIT", delta: -1, balanceAfter: pack.balance,
      notes: "Reserva de horario fijo del ciclo abonado",
    });
  };

  for (const sess of matchingSessions) {
    const isInsidePaidCycle = sess.startsAt <= params.paidPeriodEnd;
    const desiredStatus = isInsidePaidCycle
      ? ("CONFIRMED" as const)
      : ("FIXED_SLOT_RESERVED" as const);

    const [existing] = await tx
      .select()
      .from(bookings)
      .where(
        and(
          eq(bookings.userId, params.userId),
          eq(bookings.classSessionId, sess.id)
        )
      );

    if (existing) {
      if (
        existing.fixedSubscriptionId === params.subscriptionId &&
        existing.status === "FIXED_SLOT_RESERVED" &&
        desiredStatus === "CONFIRMED"
      ) {
        await tx
          .update(bookings)
          .set({
            status: "CONFIRMED",
            userPackId: params.userPackId,
            fixedSubscriptionId: params.subscriptionId,
          })
          .where(eq(bookings.id, existing.id));
        await debitBooking(existing.id);
      }
      continue;
    }

    if (sess.seatsOccupied >= sess.capacityTotal) {
      if (isInsidePaidCycle) throw new Error("Un turno fijo del ciclo pagado perdió el cupo disponible.");
      continue;
    }

    const [created] = await tx.insert(bookings).values({
      userId: params.userId,
      classSessionId: sess.id,
      userPackId: isInsidePaidCycle ? params.userPackId : null,
      fixedSubscriptionId: params.subscriptionId,
      status: desiredStatus,
      termsVersion: params.termsVersion,
      termsAcceptedAt: params.termsAcceptedAt,
    }).returning({ id: bookings.id });
    if (isInsidePaidCycle) await debitBooking(created.id);

    await tx
      .update(classSessions)
      .set({
        seatsOccupied: sql`${classSessions.seatsOccupied} + 1`,
        lockVersion: sql`${classSessions.lockVersion} + 1`,
      })
      .where(eq(classSessions.id, sess.id));
  }
}

/**
 * Libera todas las camas preventivas `FIXED_SLOT_RESERVED` posteriores a `cutoffUtc`
 * (usado al pedir baja voluntaria o al vencer impago el último día del ciclo)
 * y notifica automáticamente a la lista de espera.
 */
export async function releaseFutureFixedHoldsTx(
  tx: DbTransaction,
  params: {
    subscriptionId: string;
    afterUtc: Date;
  }
) {
  const futureHolds = await tx
    .select({
      bookingId: bookings.id,
      classSessionId: bookings.classSessionId,
    })
    .from(bookings)
    .innerJoin(classSessions, eq(bookings.classSessionId, classSessions.id))
    .where(
      and(
        eq(bookings.fixedSubscriptionId, params.subscriptionId),
        eq(bookings.status, "FIXED_SLOT_RESERVED"),
        gt(classSessions.startsAt, params.afterUtc)
      )
    )
    .for("update");

  const releasedSessionIds: string[] = [];

  for (const h of futureHolds) {
    await tx
      .update(bookings)
      .set({
        status: "CANCELLED_EARLY_RECOVERED",
        cancelledAt: new Date(),
      })
      .where(eq(bookings.id, h.bookingId));

    await tx
      .update(classSessions)
      .set({
        seatsOccupied: sql`GREATEST(0, ${classSessions.seatsOccupied} - 1)`,
        lockVersion: sql`${classSessions.lockVersion} + 1`,
      })
      .where(eq(classSessions.id, h.classSessionId));

    releasedSessionIds.push(h.classSessionId);
  }

  return releasedSessionIds;
}

/**
 * Activa el Ciclo 1 o procesa la Renovación Anticipada (-8 a -10 días) aprobada por Webhook MP.
 */
export class FixedPaymentNeedsReconciliation extends Error {}

export async function activateOrRenewFixedSubscriptionTx(
  tx: DbTransaction,
  params: {
    subscriptionId: string;
    orderId?: string;
    mpPaymentId: string;
    simulateEnrollment?: boolean;
  }
) {
  const [sub] = await tx
    .select()
    .from(fixedSubscriptions)
    .where(eq(fixedSubscriptions.id, params.subscriptionId))
    .for("update");

  if (!sub) throw new Error("Suscripción fija no encontrada.");

  const [existingCycle] = await tx
    .select()
    .from(subscriptionBillingCycles)
    .where(eq(subscriptionBillingCycles.mpPaymentId, params.mpPaymentId))
    .limit(1)
    .for("update");

  const [plan] = await tx
    .select()
    .from(packPlans)
    .where(eq(packPlans.id, sub.packPlanId));
  if (!plan) throw new Error("Plan asociado no encontrado.");

  // Un mismo cobro autorizado puede generar más de una notificación de Mercado Pago.
  // El ID del pago se usa como clave de idempotencia para no acreditar dos ciclos.
  if (existingCycle) {
    return {
      subscriptionId: sub.id,
      userId: sub.userId,
      packName: plan.name,
      sessionsCount: plan.sessionsCount,
      cycleNumber: existingCycle.cycleNumber,
      newEndUtc: existingCycle.servicePeriodEnd,
      nextBillingUtc: sub.nextBillingDate ?? existingCycle.servicePeriodEnd,
      alreadyProcessed: true as const,
    };
  }

  const now = new Date();
  if (
    ["CANCEL_SCHEDULED", "CANCELLED", "EXPIRED_UNPAID"].includes(sub.status) ||
    (sub.currentServiceEnd && now > sub.currentServiceEnd)
  ) {
    throw new FixedPaymentNeedsReconciliation("El abono está dado de baja o vencido. El pago requiere conciliación antes de asignar cupos.");
  }
  const isSimulatedEnrollment =
    params.simulateEnrollment && !sub.mpPreapprovalId && canSimulateFixedEnrollment();
  if (!sub.currentServiceEnd && !isSimulatedEnrollment) {
    if (!sub.mpPreapprovalId) throw new Error("El primer ciclo requiere un mandato autorizado.");
    const mandate = await getMpMandate(sub.mpPreapprovalId);
    if (mandate.status !== "authorized" || mandate.external_reference !== sub.id ||
        mandate.auto_recurring?.currency_id !== "ARS" ||
        Number(mandate.auto_recurring.transaction_amount) !== sub.recurringAmountArs) {
      throw new Error("El mandato de débito todavía no habilita este abono.");
    }
  }

  const slotsRows = await tx
    .select({ weeklyScheduleId: fixedSubscriptionSlots.weeklyScheduleId })
    .from(fixedSubscriptionSlots)
    .where(
      and(
        eq(fixedSubscriptionSlots.subscriptionId, sub.id),
        eq(fixedSubscriptionSlots.isActive, true)
      )
    );
  const slotIds = slotsRows.map((s) => s.weeklyScheduleId);

  let scheduledBillingAt = now;
  let newStartUtc: Date;
  let newEndUtc: Date;
  let nextBillingUtc: Date;
  let nextCycleNumber = 1;

  if (!sub.currentServiceEnd || sub.status === "PENDING_AUTH") {
    // Ciclo inicial 1
    newStartUtc = now;
    newEndUtc = firstFixedCycleEndUtc(now, sub.anchorDayOfMonth);
    const windowNext = computeNextFixedSubscriptionWindow({
      currentPeriodEndUtc: newEndUtc,
      anchorDayOfMonth: sub.anchorDayOfMonth,
      billingLeadDays: sub.billingLeadDays,
    });
    nextBillingUtc = windowNext.scheduledBillingAtUtc;
    nextCycleNumber = 1;
  } else {
    // Renovación anticipada en Día -10 (extiende desde el fin del ciclo vigente sin solapar ni perder días)
    const windowNext = computeNextFixedSubscriptionWindow({
      currentPeriodEndUtc: sub.currentServiceEnd,
      anchorDayOfMonth: sub.anchorDayOfMonth,
      billingLeadDays: sub.billingLeadDays,
    });
    scheduledBillingAt = windowNext.scheduledBillingAtUtc;
    newStartUtc = windowNext.nextServiceStartUtc;
    newEndUtc = windowNext.nextServiceEndUtc;

    const followingWindow = computeNextFixedSubscriptionWindow({
      currentPeriodEndUtc: newEndUtc,
      anchorDayOfMonth: sub.anchorDayOfMonth,
      billingLeadDays: sub.billingLeadDays,
    });
    nextBillingUtc = followingWindow.scheduledBillingAtUtc;

    const existingCycles = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(subscriptionBillingCycles)
      .where(eq(subscriptionBillingCycles.subscriptionId, sub.id));
    nextCycleNumber = (existingCycles[0]?.count ?? 1) + 1;
  }

  await tx
    .update(fixedSubscriptions)
    .set({
      status: "ACTIVE",
      currentServiceStart: sub.currentServiceStart ?? newStartUtc,
      currentServiceEnd: newEndUtc,
      nextBillingDate: nextBillingUtc,
      preBillingNotifiedAt: null,
    })
    .where(eq(fixedSubscriptions.id, sub.id));

  await tx.insert(subscriptionBillingCycles).values({
    subscriptionId: sub.id,
    cycleNumber: nextCycleNumber,
    servicePeriodStart: newStartUtc,
    servicePeriodEnd: newEndUtc,
    scheduledBillingAt,
    mpPaymentId: params.mpPaymentId,
    orderId: params.orderId ?? null,
    status: "PAID",
    paidAt: now,
  });

  const [createdPack] = await tx
    .insert(userPacks)
    .values({
      userId: sub.userId,
      packPlanId: plan.id,
      orderId: params.orderId ?? null,
      subscriptionId: sub.id,
      sessionsInitial: plan.sessionsCount,
      sessionsRemaining: plan.sessionsCount,
      activationTrigger: "ON_PURCHASE",
      validityDays: plan.validityDays,
      purchasedAt: now,
      activatedAt: newStartUtc,
      expiresAt: newEndUtc,
      status: "ACTIVE",
    })
    .returning();

  await tx.insert(sessionLedger).values({
    userId: sub.userId,
    userPackId: createdPack.id,
    orderId: params.orderId ?? null,
    movementType:
      nextCycleNumber === 1 ? "PURCHASE_CREDIT" : "SUBSCRIPTION_RENEWAL_CREDIT",
    delta: plan.sessionsCount,
    balanceAfter: plan.sessionsCount,
    notes: `Ciclo #${nextCycleNumber} Horario Fijo (${plan.name}) · MP #${params.mpPaymentId}`,
  });

  await materializeFixedSlotsForSubscriptionTx(tx, {
    subscriptionId: sub.id,
    userId: sub.userId,
    userPackId: createdPack.id,
    weeklyScheduleIds: slotIds,
    paidPeriodStart: newStartUtc,
    paidPeriodEnd: newEndUtc,
    termsVersion: sub.termsVersion,
    termsAcceptedAt: sub.termsAcceptedAt,
  });

  return {
    subscriptionId: sub.id,
    userId: sub.userId,
    packName: plan.name,
    sessionsCount: plan.sessionsCount,
    cycleNumber: nextCycleNumber,
    newEndUtc,
    nextBillingUtc,
  };
}

/**
 * Baja voluntaria solicitada por la alumna desde su portal:
 * Detiene el débito y deja los turnos del período pago hasta el corte.
 */
export async function cancelFixedSubscriptionByUser(params: {
  userId: string;
  subscriptionId: string;
  reason?: string;
}) {
  return db.transaction(async (tx) => {
    const [sub] = await tx
      .select()
      .from(fixedSubscriptions)
      .where(
        and(
          eq(fixedSubscriptions.id, params.subscriptionId),
          eq(fixedSubscriptions.userId, params.userId)
        )
      )
      .for("update");

    if (!sub) throw new Error("No encontramos esa suscripción en tu cuenta.");
    if (sub.status === "CANCELLED" || sub.status === "EXPIRED_UNPAID") {
      throw new Error("La suscripción ya se encuentra dada de baja.");
    }

    if (sub.mpPreapprovalId) await cancelMpPreapprovalMandate(sub.mpPreapprovalId);
    const cutoff = sub.currentServiceEnd ?? new Date();

    await tx
      .update(fixedSubscriptions)
      .set({
        status: sub.currentServiceEnd ? "CANCEL_SCHEDULED" : "CANCELLED",
        cancelRequestedAt: new Date(),
        cancellationReason: params.reason ?? "Baja autogestionada desde Portal Alumna",
      })
      .where(eq(fixedSubscriptions.id, sub.id));

    return {
      currentServiceEnd: cutoff,
    };
  });
}

/**
 * Corte automático diario (Cron 00:10 AR): libera cupos fijos de suscripciones
 * que finalizaron su último día pago en `PAST_DUE_GRACE` o `CANCEL_SCHEDULED`.
 */
export async function runFixedSubscriptionsCutoffSweep() {
  const now = new Date();
  const expiredSubs = await db
    .select()
    .from(fixedSubscriptions)
    .where(
      and(
        inArray(fixedSubscriptions.status, [
          "ACTIVE",
          "PAST_DUE_GRACE",
          "CANCEL_SCHEDULED",
        ]),
        lte(fixedSubscriptions.currentServiceEnd, now)
      )
    );

  let processedCount = 0;

  for (const sub of expiredSubs) {
    const releasedSessionIds = await db.transaction(async (tx) => {
      const [current] = await tx.select().from(fixedSubscriptions)
        .where(eq(fixedSubscriptions.id, sub.id)).for("update");
      if (!current?.currentServiceEnd || current.currentServiceEnd > now ||
          !["ACTIVE", "PAST_DUE_GRACE", "CANCEL_SCHEDULED"].includes(current.status)) return null;
      if (current.mpPreapprovalId && current.status !== "CANCEL_SCHEDULED") {
        await tx.insert(webhookEvents).values({
          provider: "INTERNAL",
          externalEventId: `fixed-cutoff-cancel:${current.mpPreapprovalId}`,
          eventTopic: "fixed_cutoff_cancel_mandate",
          resourceId: current.mpPreapprovalId,
          signatureValid: false,
          payload: { subscriptionId: current.id },
          status: "PENDING",
        }).onConflictDoNothing({ target: webhookEvents.externalEventId });
      }
      const nextStatus = current.status === "CANCEL_SCHEDULED" ? "CANCELLED" : "EXPIRED_UNPAID";
      await tx
        .update(fixedSubscriptions)
        .set({ status: nextStatus })
        .where(eq(fixedSubscriptions.id, sub.id));

      return await releaseFutureFixedHoldsTx(tx, {
        subscriptionId: sub.id,
        afterUtc: current.currentServiceEnd,
      });
    });

    if (!releasedSessionIds) continue;

    // Si liberó camas con lista de espera, avisa automáticamente
    if (releasedSessionIds.length > 0) {
      const waitingEntries = await db
        .select({
          waitlistId: waitlistEntries.id,
          userId: users.id,
          fullName: users.fullName,
          email: users.email,
          phoneE164: users.phoneE164,
          whatsappOptIn: users.whatsappOptIn,
          startsAt: classSessions.startsAt,
        })
        .from(waitlistEntries)
        .innerJoin(users, eq(waitlistEntries.userId, users.id))
        .innerJoin(
          classSessions,
          eq(waitlistEntries.classSessionId, classSessions.id)
        )
        .where(
          and(
            inArray(waitlistEntries.classSessionId, releasedSessionIds),
            eq(waitlistEntries.status, "WAITING")
          )
        )
        .limit(5);

      for (const w of waitingEntries) {
        await sendWaitlistSpotReleasedAlert({
          waitlistEntryId: w.waitlistId,
          userId: w.userId,
          fullName: w.fullName,
          email: w.email,
          phoneE164: w.phoneE164,
          whatsappOptIn: w.whatsappOptIn,
          disciplineName: "Pilates Reformer",
          coachName: "tu Coach",
          startsAt: w.startsAt,
        });
      }
    }

    processedCount++;
  }

  const pending = and(
    eq(webhookEvents.provider, "INTERNAL"),
    eq(webhookEvents.eventTopic, "fixed_cutoff_cancel_mandate"),
    inArray(webhookEvents.status, ["PENDING", "FAILED"]),
  );
  const candidates = await db.select({ id: webhookEvents.id }).from(webhookEvents)
    .where(pending)
    .orderBy(asc(webhookEvents.processedAt))
    .limit(10);

  for (const candidate of candidates) {
    await db.transaction(async (tx) => {
      const [task] = await tx.select({ mandateId: webhookEvents.resourceId }).from(webhookEvents)
        .where(and(eq(webhookEvents.id, candidate.id), pending))
        .for("update", { skipLocked: true });
      if (!task) return;
      let errorMessage: string | null = null;
      try {
        await cancelMpPreapprovalMandate(task.mandateId);
      } catch (error) {
        errorMessage = error instanceof Error ? error.message.slice(0, 500) : "No se pudo cancelar el mandato.";
      }
      await tx.update(webhookEvents).set({
        status: errorMessage === null ? "PROCESSED" : "FAILED",
        errorMessage,
        processedAt: new Date(),
      }).where(eq(webhookEvents.id, candidate.id));
    });
  }
  const [remaining] = await db.select({ count: sql<number>`count(*)::int` })
    .from(webhookEvents).where(pending);
  return { processedCount, pendingCancellations: remaining.count };
}
