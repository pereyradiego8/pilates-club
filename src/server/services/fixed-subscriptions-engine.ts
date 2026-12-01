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
  weeklySchedules,
} from "@/db/schema";
import { cancelMpPreapprovalMandate } from "@/lib/mercadopago";
import {
  computeNextFixedSubscriptionWindow,
  computePackExpirationUtc,
  toArgentinaTime,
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
      }
      continue;
    }

    if (sess.seatsOccupied >= sess.capacityTotal) {
      // Si el turno puntual estaba lleno al momento del alta, lo saltea sin romper el resto del mes
      continue;
    }

    await tx.insert(bookings).values({
      userId: params.userId,
      classSessionId: sess.id,
      userPackId: isInsidePaidCycle ? params.userPackId : null,
      fixedSubscriptionId: params.subscriptionId,
      status: desiredStatus,
      termsVersion: params.termsVersion,
      termsAcceptedAt: params.termsAcceptedAt,
    });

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
export async function activateOrRenewFixedSubscriptionTx(
  tx: DbTransaction,
  params: {
    subscriptionId: string;
    orderId?: string;
    mpPaymentId: string;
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

  const now = new Date();
  let newStartUtc: Date;
  let newEndUtc: Date;
  let nextBillingUtc: Date;
  let nextCycleNumber = 1;

  if (!sub.currentServiceEnd || sub.status === "PENDING_AUTH") {
    // Ciclo inicial 1
    newStartUtc = now;
    newEndUtc = computePackExpirationUtc(now, 30);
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
    scheduledBillingAt: now,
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
 * Cancela inmediatamente el mandato en MercadoPago y libera los holds posteriores al ciclo ya abonado.
 */
export async function cancelFixedSubscriptionByUser(params: {
  userId: string;
  subscriptionId: string;
  reason?: string;
}) {
  const result = await db.transaction(async (tx) => {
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

    const cutoff = sub.currentServiceEnd ?? new Date();

    await tx
      .update(fixedSubscriptions)
      .set({
        status: "CANCEL_SCHEDULED",
        cancelRequestedAt: new Date(),
        cancellationReason: params.reason ?? "Baja autogestionada desde Portal Alumna",
      })
      .where(eq(fixedSubscriptions.id, sub.id));

    const releasedSessionIds = await releaseFutureFixedHoldsTx(tx, {
      subscriptionId: sub.id,
      afterUtc: cutoff,
    });

    return {
      mpPreapprovalId: sub.mpPreapprovalId,
      currentServiceEnd: cutoff,
      releasedSessionIds,
    };
  });

  if (result.mpPreapprovalId) {
    await cancelMpPreapprovalMandate(result.mpPreapprovalId);
  }

  return result;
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
          "PAST_DUE_GRACE",
          "CANCEL_SCHEDULED",
        ]),
        lte(fixedSubscriptions.currentServiceEnd, now)
      )
    );

  let processedCount = 0;

  for (const sub of expiredSubs) {
    if (sub.mpPreapprovalId) {
      await cancelMpPreapprovalMandate(sub.mpPreapprovalId);
    }

    const releasedSessionIds = await db.transaction(async (tx) => {
      const nextStatus =
        sub.status === "PAST_DUE_GRACE" ? "EXPIRED_UNPAID" : "CANCELLED";

      await tx
        .update(fixedSubscriptions)
        .set({ status: nextStatus })
        .where(eq(fixedSubscriptions.id, sub.id));

      return await releaseFutureFixedHoldsTx(tx, {
        subscriptionId: sub.id,
        afterUtc: now,
      });
    });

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

  return { processedCount };
}