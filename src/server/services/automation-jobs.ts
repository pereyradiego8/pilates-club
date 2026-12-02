import { notifyExpiredCheckoutWaitlist, releaseExpiredCheckoutHolds } from "./checkout-holds";
import { TZDate } from "@date-fns/tz";
import { addDays, format } from "date-fns";
import { and, eq, gt, gte, isNull, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  bookings,
  classSessions,
  coaches,
  disciplines,
  fixedSubscriptions,
  packPlans,
  sessionLedger,
  userPacks,
  users,
} from "@/db/schema";
import { getMpMandate } from "@/lib/mercadopago";
import { AR_TIMEZONE, toArgentinaTime } from "@/lib/timezone";
import { getDemoState } from "@/server/demo/local-demo-store";
import { isDatabaseConfigured } from "@/server/queries/public-site";
import { generateUpcomingClassSessions } from "./class-schedule";
import { runFixedSubscriptionsCutoffSweep } from "./fixed-subscriptions-engine";
import {
  sendPackExpiringReminder,
  sendPreBilling48hReminder,
  sendUpcomingClassReminder,
} from "./notifications";

/**
 * 1. Libera holds de checkout (>10 min sin pago aprobado)
 */
export async function runReleaseCheckoutHoldsJob() {
  if (!isDatabaseConfigured()) return { releasedCount: 0, notifiedCount: 0 };
  const releasedCount = await db.transaction(releaseExpiredCheckoutHolds);
  const notifiedCount = await notifyExpiredCheckoutWaitlist();
  return { releasedCount, notifiedCount };
}

/**
 * 2. Vencimiento diario de packs (00:05 AR) asentando EXPIRATION_DEBIT en session_ledger
 */
export async function runExpireUserPacksJob() {
  if (!isDatabaseConfigured()) {
    const demo = getDemoState();
    const now = new Date();
    let expired = 0;
    for (const p of demo.userPacks) {
      if (p.status === "ACTIVE" && p.expiresAt && p.expiresAt < now) {
        const forfeited = p.sessionsRemaining;
        p.status = "EXPIRED";
        p.sessionsRemaining = 0;
        if (forfeited > 0) {
          demo.ledger.unshift({
            id: `demo-exp-${Date.now()}`,
            createdAt: now,
            movementType: "EXPIRATION_DEBIT",
            packName: p.packName,
            delta: -forfeited,
            balanceAfter: 0,
            notes: "Vencimiento automático por cumplimiento de los 30 días",
          });
        }
        expired++;
      }
    }
    return { expiredCount: expired };
  }

  return await db.transaction(async (tx) => {
    const now = new Date();
    const expiredPacks = await tx
      .select()
      .from(userPacks)
      .where(and(eq(userPacks.status, "ACTIVE"), lte(userPacks.expiresAt, now)))
      .for("update");

    for (const p of expiredPacks) {
      const rem = p.sessionsRemaining;
      await tx
        .update(userPacks)
        .set({ status: "EXPIRED", sessionsRemaining: 0 })
        .where(eq(userPacks.id, p.id));

      if (rem > 0) {
        await tx.insert(sessionLedger).values({
          userId: p.userId,
          userPackId: p.id,
          movementType: "EXPIRATION_DEBIT",
          delta: -rem,
          balanceAfter: 0,
          notes: "Caducidad automática por cumplimiento de vigencia (30 días)",
        });
      }
    }

    return { expiredCount: expiredPacks.length };
  });
}

/**
 * 3. Aviso de pack próximo a vencer (exactamente a 7 días y a 3 días calendario AR)
 */
export async function runPackExpiryRemindersJob() {
  if (!isDatabaseConfigured()) {
    const demo = getDemoState();
    const activePack = demo.userPacks.find(
      (p) => p.status === "ACTIVE" && p.sessionsRemaining > 0 && p.expiresAt
    );
    if (!activePack || !activePack.expiresAt) return { sentCount: 0 };

    await sendPackExpiringReminder({
      userPackId: activePack.id,
      daysLeft: 7,
      userId: demo.profile.id,
      fullName: demo.profile.fullName,
      email: demo.profile.email,
      phoneE164: demo.profile.phoneE164,
      whatsappOptIn: demo.profile.whatsappOptIn,
      packName: activePack.packName,
      sessionsRemaining: activePack.sessionsRemaining,
      expiresAt: activePack.expiresAt,
    });
    return { sentCount: 1 };
  }

  const nowAR = toArgentinaTime(new Date());
  let sentCount = 0;

  for (const daysLeft of [7, 3] as const) {
    const targetDay = addDays(nowAR, daysLeft);
    const startAR = new TZDate(
      targetDay.getFullYear(),
      targetDay.getMonth(),
      targetDay.getDate(),
      0,
      0,
      0,
      0,
      AR_TIMEZONE
    );
    const endAR = new TZDate(
      targetDay.getFullYear(),
      targetDay.getMonth(),
      targetDay.getDate(),
      23,
      59,
      59,
      999,
      AR_TIMEZONE
    );

    const rows = await db
      .select({
        userPackId: userPacks.id,
        sessionsRemaining: userPacks.sessionsRemaining,
        expiresAt: userPacks.expiresAt,
        packName: packPlans.name,
        userId: users.id,
        fullName: users.fullName,
        email: users.email,
        phoneE164: users.phoneE164,
        whatsappOptIn: users.whatsappOptIn,
      })
      .from(userPacks)
      .innerJoin(users, eq(userPacks.userId, users.id))
      .innerJoin(packPlans, eq(userPacks.packPlanId, packPlans.id))
      .where(
        and(
          eq(userPacks.status, "ACTIVE"),
          gt(userPacks.sessionsRemaining, 0),
          gte(userPacks.expiresAt, new Date(startAR.getTime())),
          lte(userPacks.expiresAt, new Date(endAR.getTime()))
        )
      );

    for (const r of rows) {
      if (!r.expiresAt) continue;
      const res = await sendPackExpiringReminder({
        userPackId: r.userPackId,
        daysLeft,
        userId: r.userId,
        fullName: r.fullName,
        email: r.email,
        phoneE164: r.phoneE164,
        whatsappOptIn: r.whatsappOptIn,
        packName: r.packName,
        sessionsRemaining: r.sessionsRemaining,
        expiresAt: r.expiresAt,
      });
      if (res.sent) sentCount++;
    }
  }

  return { sentCount };
}

/**
 * 4. Pre-aviso automático 48 horas antes del intento de débito de Horario Fijo
 */
export async function runPreBilling48hNoticeJob() {
  if (!isDatabaseConfigured()) {
    const demo = getDemoState();
    if (!demo.fixedSubscription || demo.fixedSubscription.status !== "ACTIVE") {
      return { sentCount: 0 };
    }
    const sub = demo.fixedSubscription;
    const result = await sendPreBilling48hReminder({
      subscriptionId: sub.id,
      billingDateKey: format(toArgentinaTime(sub.nextBillingDate), "yyyy-MM-dd"),
      userId: demo.profile.id,
      fullName: demo.profile.fullName,
      email: demo.profile.email,
      phoneE164: demo.profile.phoneE164,
      whatsappOptIn: demo.profile.whatsappOptIn,
      packName: sub.packName,
      amountArs: sub.recurringAmountArs,
      scheduledBillingAt: sub.nextBillingDate,
    });
    return { sentCount: result.sent ? 1 : 0 };
  }

  const now = new Date();
  const in44Hours = new Date(now.getTime() + 44 * 60 * 60 * 1000);
  const in52Hours = new Date(now.getTime() + 52 * 60 * 60 * 1000);

  const due = and(
    eq(fixedSubscriptions.status, "ACTIVE"),
    isNull(fixedSubscriptions.preBillingNotifiedAt),
    gte(fixedSubscriptions.nextBillingDate, in44Hours),
    lte(fixedSubscriptions.nextBillingDate, in52Hours),
  );
  const candidates = await db.select({ id: fixedSubscriptions.id }).from(fixedSubscriptions).where(due);
  const calendarIssues: Array<{ subscriptionId: string; localDate: string; providerDate: string | null }> = [];
  let sentCount = 0;
  for (const candidate of candidates) {
    await db.transaction(async (tx) => {
      const [s] = await tx.select({
        subId: fixedSubscriptions.id,
        mpPreapprovalId: fixedSubscriptions.mpPreapprovalId,
        nextBillingDate: fixedSubscriptions.nextBillingDate,
        amountArs: fixedSubscriptions.recurringAmountArs,
        packName: packPlans.name,
        userId: users.id,
        fullName: users.fullName,
        email: users.email,
        phoneE164: users.phoneE164,
        whatsappOptIn: users.whatsappOptIn,
      }).from(fixedSubscriptions)
        .innerJoin(users, eq(fixedSubscriptions.userId, users.id))
        .innerJoin(packPlans, eq(fixedSubscriptions.packPlanId, packPlans.id))
        .where(and(eq(fixedSubscriptions.id, candidate.id), due))
        .for("update", { of: fixedSubscriptions, skipLocked: true });
      if (!s?.nextBillingDate) return;

      const mandate = s.mpPreapprovalId
        ? await getMpMandate(s.mpPreapprovalId).catch(() => null) : null;
      const providerDate = mandate?.next_payment_date || null;
      if (mandate?.status !== "authorized" || mandate.external_reference !== s.subId ||
          !providerDate || Math.floor(Date.parse(providerDate) / 60_000) !==
            Math.floor(s.nextBillingDate.getTime() / 60_000)) {
        const issue = { subscriptionId: s.subId, localDate: s.nextBillingDate.toISOString(), providerDate };
        calendarIssues.push(issue);
        console.warn("Calendario de débito sin confirmar en Mercado Pago", issue);
        return;
      }

      const result = await sendPreBilling48hReminder({
        subscriptionId: s.subId,
        billingDateKey: format(toArgentinaTime(s.nextBillingDate), "yyyy-MM-dd"),
        userId: s.userId,
        fullName: s.fullName,
        email: s.email,
        phoneE164: s.phoneE164,
        whatsappOptIn: s.whatsappOptIn,
        packName: s.packName,
        amountArs: s.amountArs,
        scheduledBillingAt: s.nextBillingDate,
      });
      if (result.sent || result.channelUsed === "DUPLICATE") {
        await tx.update(fixedSubscriptions).set({ preBillingNotifiedAt: now })
          .where(eq(fixedSubscriptions.id, s.subId));
      }
      if (result.sent) sentCount++;
    });
  }

  return { sentCount, calendarIssues };
}

/**
 * 5. Recordatorio de clase próxima (ventana +17.5h a +18.5h, respetando opt-in y SIN política de 6 hs)
 */
export async function runUpcomingClassRemindersJob() {
  if (!isDatabaseConfigured()) {
    const demo = getDemoState();
    const nextBooking = demo.bookings.find((b) => b.status === "CONFIRMED");
    if (!nextBooking) return { sentCount: 0 };

    await sendUpcomingClassReminder({
      bookingId: nextBooking.id,
      userId: demo.profile.id,
      fullName: demo.profile.fullName,
      email: demo.profile.email,
      phoneE164: demo.profile.phoneE164,
      whatsappOptIn: demo.profile.whatsappOptIn,
      disciplineName: nextBooking.disciplineName,
      coachName: nextBooking.coachName,
      startsAt: nextBooking.startsAt,
    });
    return { sentCount: 1 };
  }

  const now = new Date();
  const windowStart = new Date(now.getTime() + 17.5 * 60 * 60 * 1000);
  const windowEnd = new Date(now.getTime() + 18.5 * 60 * 60 * 1000);

  const upcomingRows = await db
    .select({
      bookingId: bookings.id,
      startsAt: classSessions.startsAt,
      disciplineName: disciplines.name,
      coachName: coaches.name,
      userId: users.id,
      fullName: users.fullName,
      email: users.email,
      phoneE164: users.phoneE164,
      whatsappOptIn: users.whatsappOptIn,
    })
    .from(bookings)
    .innerJoin(classSessions, eq(bookings.classSessionId, classSessions.id))
    .innerJoin(disciplines, eq(classSessions.disciplineId, disciplines.id))
    .innerJoin(coaches, eq(classSessions.coachId, coaches.id))
    .innerJoin(users, eq(bookings.userId, users.id))
    .where(
      and(
        eq(bookings.status, "CONFIRMED"),
        gte(classSessions.startsAt, windowStart),
        lte(classSessions.startsAt, windowEnd)
      )
    );

  let sentCount = 0;
  for (const r of upcomingRows) {
    const res = await sendUpcomingClassReminder(r);
    if (res.sent) sentCount++;
  }

  return { sentCount };
}

export async function runGenerateClassSessionsJob() {
  return isDatabaseConfigured() ? generateUpcomingClassSessions() : { createdCount: 0 };
}

export async function runAllDailyJobsBundle() {
  const [holds, expiredPacks, subsCutoff, expiryRem, debitRem, schedule] =
    await Promise.all([
      runReleaseCheckoutHoldsJob(),
      runExpireUserPacksJob(),
      isDatabaseConfigured()
        ? runFixedSubscriptionsCutoffSweep()
        : Promise.resolve({ processedCount: 0 }),
      runPackExpiryRemindersJob(),
      runPreBilling48hNoticeJob(),
      runGenerateClassSessionsJob(),
    ]);

  return {
    holds,
    expiredPacks,
    subsCutoff,
    expiryRem,
    debitRem,
    schedule,
  };
}