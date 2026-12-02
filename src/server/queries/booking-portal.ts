import { TZDate } from "@date-fns/tz";
import { addDays } from "date-fns";
import { and, asc, desc, eq, gt, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  addonVouchers,
  bookings,
  checkoutAddons,
  classSessions,
  coaches,
  disciplines,
  fixedSubscriptionSlots,
  fixedSubscriptions,
  notificationLogs,
  orders,
  orderItems,
  packPlans,
  sessionLedger,
  userPacks,
  users,
  waitlistEntries,
  weeklySchedules,
} from "@/db/schema";
import {
  FALLBACK_WEEKLY_FIXED_SLOTS,
} from "@/lib/fallback-data";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AR_TIMEZONE, toArgentinaTime } from "@/lib/timezone";
import { getDemoState } from "@/server/demo/local-demo-store";
import { getPublicSiteData, isDatabaseConfigured } from "./public-site";

export interface ExplorerClassCard {
  id: string;
  disciplineId: string;
  disciplineSlug: string;
  disciplineName: string;
  shortDescription: string;
  fullDescription: string;
  intensityLevel: string | null;
  durationMinutes: number;
  coachId: string;
  coachSlug: string;
  coachName: string;
  coachPhotoUrl: string;
  startsAtIso: string;
  endsAtIso: string;
  capacityTotal: number;
  seatsOccupied: number;
  seatsAvailable: number;
  waitlistCount: number;
  alreadyBookedByMe: boolean;
  alreadyWaitlistedByMe: boolean;
}

export async function getBookingExplorerData() {
  const publicData = await getPublicSiteData();

  if (!isDatabaseConfigured()) {
    const demo = getDemoState();
    const usableCredits = demo.userPacks
      .filter((p) => p.status === "ACTIVE" || p.status === "PENDING_FIRST_USE")
      .reduce((sum, p) => sum + p.sessionsRemaining, 0);

    const confirmedIds = new Set(
      demo.bookings
        .filter((b) => b.status === "CONFIRMED")
        .map((b) => b.classSessionId)
    );

    const sessions: ExplorerClassCard[] = demo.sessions.map((s) => ({
      id: s.id,
      disciplineId: s.disciplineId,
      disciplineSlug: s.disciplineSlug,
      disciplineName: s.disciplineName,
      shortDescription: s.shortDescription,
      fullDescription: s.fullDescription,
      intensityLevel: s.intensityLevel,
      durationMinutes: s.durationMinutes,
      coachId: s.coachId,
      coachSlug: s.coachSlug,
      coachName: s.coachName,
      coachPhotoUrl: s.coachPhotoUrl,
      startsAtIso: s.startsAt.toISOString(),
      endsAtIso: s.endsAt.toISOString(),
      capacityTotal: s.capacityTotal,
      seatsOccupied: s.seatsOccupied,
      seatsAvailable: Math.max(0, s.capacityTotal - s.seatsOccupied),
      waitlistCount: s.waitlistCount,
      alreadyBookedByMe: confirmedIds.has(s.id),
      alreadyWaitlistedByMe: demo.waitlistSessionIds.has(s.id),
    }));

    return {
      isLiveDb: false,
      isAuthenticated: true,
      userEmail: demo.profile.email,
      usableCredits,
      disciplines: publicData.disciplines,
      coaches: publicData.coaches,
      packs: publicData.packs,
      addons: demo.addons.filter((a) => a.isActive),
      terms: publicData.terms,
      sessions,
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const now = new Date();
  const horizon = addDays(now, 21);

  const [rawSessions, activeAddons] = await Promise.all([
    db
      .select({
        id: classSessions.id,
        disciplineId: disciplines.id,
        disciplineSlug: disciplines.slug,
        disciplineName: disciplines.name,
        shortDescription: disciplines.shortDescription,
        fullDescription: disciplines.fullDescription,
        intensityLevel: disciplines.intensityLevel,
        durationMinutes: disciplines.durationMinutes,
        coachId: coaches.id,
        coachSlug: coaches.slug,
        coachName: coaches.name,
        coachPhotoUrl: coaches.photoUrl,
        startsAt: classSessions.startsAt,
        endsAt: classSessions.endsAt,
        capacityTotal: classSessions.capacityTotal,
        seatsOccupied: classSessions.seatsOccupied,
      })
      .from(classSessions)
      .innerJoin(disciplines, eq(classSessions.disciplineId, disciplines.id))
      .innerJoin(coaches, eq(classSessions.coachId, coaches.id))
      .where(
        and(
          eq(classSessions.status, "SCHEDULED"),
          gte(classSessions.startsAt, now),
          lte(classSessions.startsAt, horizon)
        )
      )
      .orderBy(asc(classSessions.startsAt)),
    db
      .select()
      .from(checkoutAddons)
      .where(eq(checkoutAddons.isActive, true))
      .orderBy(asc(checkoutAddons.sortOrder)),
  ]);

  const sessionIds = rawSessions.map((s) => s.id);

  const waitlistCountsRows =
    sessionIds.length > 0
      ? await db
          .select({
            classSessionId: waitlistEntries.classSessionId,
            count: sql<number>`count(*)::int`,
          })
          .from(waitlistEntries)
          .where(
            and(
              inArray(waitlistEntries.classSessionId, sessionIds),
              eq(waitlistEntries.status, "WAITING")
            )
          )
          .groupBy(waitlistEntries.classSessionId)
      : [];

  const waitlistMap = new Map(
    waitlistCountsRows.map((r) => [r.classSessionId, r.count])
  );

  let usableCredits = 0;
  const myBookedSet = new Set<string>();
  const myWaitlistSet = new Set<string>();

  if (user) {
    const [packsRows, myBookingsRows, myWaitRows] = await Promise.all([
      db
        .select({ sessionsRemaining: userPacks.sessionsRemaining })
        .from(userPacks)
        .where(
          and(
            eq(userPacks.userId, user.id),
            or(isNull(userPacks.activatedAt), lte(userPacks.activatedAt, now)),
            or(isNull(userPacks.expiresAt), gt(userPacks.expiresAt, now)),
            inArray(userPacks.status, ["ACTIVE", "PENDING_FIRST_USE"])
          )
        ),
      sessionIds.length > 0
        ? db
            .select({ classSessionId: bookings.classSessionId })
            .from(bookings)
            .where(
              and(
                eq(bookings.userId, user.id),
                inArray(bookings.classSessionId, sessionIds),
                inArray(bookings.status, [
                  "PENDING_PAYMENT_HOLD",
                  "FIXED_SLOT_RESERVED",
                  "CONFIRMED",
                ])
              )
            )
        : Promise.resolve([]),
      sessionIds.length > 0
        ? db
            .select({ classSessionId: waitlistEntries.classSessionId })
            .from(waitlistEntries)
            .where(
              and(
                eq(waitlistEntries.userId, user.id),
                inArray(waitlistEntries.classSessionId, sessionIds),
                eq(waitlistEntries.status, "WAITING")
              )
            )
        : Promise.resolve([]),
    ]);

    usableCredits = packsRows.reduce((acc, r) => acc + r.sessionsRemaining, 0);
    myBookingsRows.forEach((b) => myBookedSet.add(b.classSessionId));
    myWaitRows.forEach((w) => myWaitlistSet.add(w.classSessionId));
  }

  const sessions: ExplorerClassCard[] = rawSessions.map((s) => ({
    id: s.id,
    disciplineId: s.disciplineId,
    disciplineSlug: s.disciplineSlug,
    disciplineName: s.disciplineName,
    shortDescription: s.shortDescription,
    fullDescription: s.fullDescription,
    intensityLevel: s.intensityLevel,
    durationMinutes: s.durationMinutes,
    coachId: s.coachId,
    coachSlug: s.coachSlug,
    coachName: s.coachName,
    coachPhotoUrl: s.coachPhotoUrl,
    startsAtIso: s.startsAt.toISOString(),
    endsAtIso: s.endsAt.toISOString(),
    capacityTotal: s.capacityTotal,
    seatsOccupied: s.seatsOccupied,
    seatsAvailable: Math.max(0, s.capacityTotal - s.seatsOccupied),
    waitlistCount: waitlistMap.get(s.id) ?? 0,
    alreadyBookedByMe: myBookedSet.has(s.id),
    alreadyWaitlistedByMe: myWaitlistSet.has(s.id),
  }));

  return {
    isLiveDb: true,
    isAuthenticated: Boolean(user),
    userEmail: user?.email ?? null,
    usableCredits,
    disciplines: publicData.disciplines,
    coaches: publicData.coaches,
    packs: publicData.packs,
    addons: activeAddons,
    terms: publicData.terms,
    sessions,
  };
}

export async function getAlumnaPortalData() {
  const publicData = await getPublicSiteData();

  if (!isDatabaseConfigured()) {
    const demo = getDemoState();
    return {
      isLiveDb: false,
      profile: demo.profile,
      bookings: demo.bookings.map((b) => ({
        ...b,
        startsAtIso: b.startsAt.toISOString(),
        endsAtIso: b.endsAt.toISOString(),
        cancelledAtIso: b.cancelledAt?.toISOString() ?? null,
      })),
      packs: demo.userPacks.map((p) => ({
        ...p,
        purchasedAtIso: p.purchasedAt.toISOString(),
        activatedAtIso: p.activatedAt?.toISOString() ?? null,
        expiresAtIso: p.expiresAt?.toISOString() ?? null,
      })),
      ledger: demo.ledger.map((l) => ({
        ...l,
        createdAtIso: l.createdAt.toISOString(),
      })),
      orders: demo.orders.map((o) => ({
        ...o,
        createdAtIso: o.createdAt.toISOString(),
        paidAtIso: o.paidAt?.toISOString() ?? null,
      })),
      vouchers: demo.vouchers.map((v) => ({
        id: v.id,
        voucherCode: v.voucherCode,
        addonTitle: v.addonTitle,
        partnerName: v.partnerName,
        status: v.status,
        expiresAtIso: v.expiresAt.toISOString(),
      })),
      fixedSubscription: demo.fixedSubscription
        ? {
            id: demo.fixedSubscription.id,
            packName: demo.fixedSubscription.packName,
            recurringAmountArs: demo.fixedSubscription.recurringAmountArs,
            billingLeadDays: demo.fixedSubscription.billingLeadDays,
            status: demo.fixedSubscription.status,
            currentServiceEndIso:
              demo.fixedSubscription.currentServiceEnd.toISOString(),
            nextBillingDateIso:
              demo.fixedSubscription.nextBillingDate.toISOString(),
            cardLastFour: demo.fixedSubscription.cardLastFour,
            selectedSlots: demo.fixedSubscription.selectedSlots,
          }
        : null,
      fixedEligiblePacks: publicData.packs.filter(
        (p) => p.supportsFixedSchedule
      ),
      weeklyFixedOptions: FALLBACK_WEEKLY_FIXED_SLOTS,
      terms: publicData.terms,
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const [
    profileRows,
    bookingRows,
    packRows,
    ledgerRows,
    orderRows,
    voucherRows,
    subRows,
    weeklySlotRows,
  ] = await Promise.all([
    db.select().from(users).where(eq(users.id, user.id)).limit(1),
    db
      .select({
        id: bookings.id,
        classSessionId: bookings.classSessionId,
        disciplineName: disciplines.name,
        coachName: coaches.name,
        startsAt: classSessions.startsAt,
        endsAt: classSessions.endsAt,
        status: bookings.status,
        cancelledAt: bookings.cancelledAt,
        hoursBeforeStartAtCancel: bookings.hoursBeforeStartAtCancel,
        termsVersion: bookings.termsVersion,
      })
      .from(bookings)
      .innerJoin(classSessions, eq(bookings.classSessionId, classSessions.id))
      .innerJoin(disciplines, eq(classSessions.disciplineId, disciplines.id))
      .innerJoin(coaches, eq(classSessions.coachId, coaches.id))
      .where(eq(bookings.userId, user.id))
      .orderBy(desc(classSessions.startsAt)),
    db
      .select({
        id: userPacks.id,
        packPlanId: userPacks.packPlanId,
        packName: sql<string>`coalesce(
          (select oi.title_snapshot from order_items oi where oi.order_id = ${userPacks.orderId}
            and oi.reference_id = ${userPacks.packPlanId} and oi.item_type in ('PACK_PLAN', 'SINGLE_CLASS')
            order by oi.id limit 1), ${packPlans.name}
        )`,
        sessionsInitial: userPacks.sessionsInitial,
        sessionsRemaining: userPacks.sessionsRemaining,
        activationTrigger: userPacks.activationTrigger,
        validityDays: userPacks.validityDays,
        purchasedAt: userPacks.purchasedAt,
        activatedAt: userPacks.activatedAt,
        expiresAt: userPacks.expiresAt,
        status: userPacks.status,
      })
      .from(userPacks)
      .innerJoin(packPlans, eq(userPacks.packPlanId, packPlans.id))
      .where(eq(userPacks.userId, user.id))
      .orderBy(desc(userPacks.purchasedAt)),
    db
      .select({
        id: sessionLedger.id,
        createdAt: sessionLedger.createdAt,
        movementType: sessionLedger.movementType,
        packName: sql<string>`coalesce(
          (select oi.title_snapshot from order_items oi where oi.order_id = ${userPacks.orderId}
            and oi.reference_id = ${userPacks.packPlanId} and oi.item_type in ('PACK_PLAN', 'SINGLE_CLASS')
            order by oi.id limit 1), ${packPlans.name}
        )`,
        delta: sessionLedger.delta,
        balanceAfter: sessionLedger.balanceAfter,
        notes: sessionLedger.notes,
      })
      .from(sessionLedger)
      .innerJoin(userPacks, eq(sessionLedger.userPackId, userPacks.id))
      .innerJoin(packPlans, eq(userPacks.packPlanId, packPlans.id))
      .where(eq(sessionLedger.userId, user.id))
      .orderBy(desc(sessionLedger.createdAt))
      .limit(35),
    db
      .select()
      .from(orders)
      .where(eq(orders.userId, user.id))
      .orderBy(desc(orders.createdAt)),
    db
      .select({
        id: addonVouchers.id,
        voucherCode: addonVouchers.voucherCode,
        status: addonVouchers.status,
        expiresAt: addonVouchers.expiresAt,
        addonTitle: orderItems.titleSnapshot,
        partnerName: sql<string>`coalesce(${orderItems.metadata}->>'partnerName', ${checkoutAddons.partnerName})`,
      })
      .from(addonVouchers)
      .innerJoin(checkoutAddons, eq(addonVouchers.addonId, checkoutAddons.id))
      .innerJoin(orderItems, eq(addonVouchers.orderItemId, orderItems.id))
      .where(eq(addonVouchers.userId, user.id))
      .orderBy(desc(addonVouchers.createdAt)),
    db
      .select({
        id: fixedSubscriptions.id,
        packName: packPlans.name,
        recurringAmountArs: fixedSubscriptions.recurringAmountArs,
        billingLeadDays: fixedSubscriptions.billingLeadDays,
        status: fixedSubscriptions.status,
        currentServiceEnd: fixedSubscriptions.currentServiceEnd,
        nextBillingDate: fixedSubscriptions.nextBillingDate,
      })
      .from(fixedSubscriptions)
      .innerJoin(packPlans, eq(fixedSubscriptions.packPlanId, packPlans.id))
      .where(eq(fixedSubscriptions.userId, user.id))
      .orderBy(desc(fixedSubscriptions.createdAt))
      .limit(1),
    db
      .select({
        id: weeklySchedules.id,
        dayOfWeek: weeklySchedules.dayOfWeek,
        startTime: weeklySchedules.startTime,
        capacity: weeklySchedules.capacity,
        disciplineName: disciplines.name,
        coachName: coaches.name,
      })
      .from(weeklySchedules)
      .innerJoin(disciplines, eq(weeklySchedules.disciplineId, disciplines.id))
      .innerJoin(coaches, eq(weeklySchedules.coachId, coaches.id))
      .where(
        and(
          eq(weeklySchedules.isActive, true),
          eq(weeklySchedules.allowsFixedSlot, true)
        )
      )
      .orderBy(asc(weeklySchedules.dayOfWeek), asc(weeklySchedules.startTime)),
  ]);

  const profile = profileRows[0];
  if (!profile) return null;

  let formattedSub: {
    id: string;
    packName: string;
    recurringAmountArs: number;
    billingLeadDays: number;
    status: string;
    currentServiceEndIso: string | null;
    nextBillingDateIso: string | null;
    cardLastFour: string;
    selectedSlots: Array<{
      id: string;
      dayOfWeek: number;
      startTime: string;
      disciplineName: string;
      coachName: string;
    }>;
  } | null = null;

  const activeSub = subRows[0];
  if (activeSub) {
    const subSlotRows = await db
      .select({
        id: weeklySchedules.id,
        dayOfWeek: weeklySchedules.dayOfWeek,
        startTime: weeklySchedules.startTime,
        disciplineName: disciplines.name,
        coachName: coaches.name,
      })
      .from(fixedSubscriptionSlots)
      .innerJoin(
        weeklySchedules,
        eq(fixedSubscriptionSlots.weeklyScheduleId, weeklySchedules.id)
      )
      .innerJoin(disciplines, eq(weeklySchedules.disciplineId, disciplines.id))
      .innerJoin(coaches, eq(weeklySchedules.coachId, coaches.id))
      .where(eq(fixedSubscriptionSlots.subscriptionId, activeSub.id));

    formattedSub = {
      id: activeSub.id,
      packName: activeSub.packName,
      recurringAmountArs: activeSub.recurringAmountArs,
      billingLeadDays: activeSub.billingLeadDays,
      status: activeSub.status,
      currentServiceEndIso: activeSub.currentServiceEnd?.toISOString() ?? null,
      nextBillingDateIso: activeSub.nextBillingDate?.toISOString() ?? null,
      cardLastFour: "MP",
      selectedSlots: subSlotRows.map((s) => ({
        ...s,
        startTime: s.startTime.slice(0, 5),
      })),
    };
  }

  return {
    isLiveDb: true,
    profile: {
      id: profile.id,
      fullName: profile.fullName,
      email: profile.email,
      phoneE164: profile.phoneE164 ?? "",
      whatsappOptIn: profile.whatsappOptIn,
      emergencyNotes: profile.emergencyNotes ?? "",
    },
    bookings: bookingRows.map((b) => ({
      ...b,
      packName: "Pack Pilates Club ®",
      startsAtIso: b.startsAt.toISOString(),
      endsAtIso: b.endsAt.toISOString(),
      cancelledAtIso: b.cancelledAt?.toISOString() ?? null,
      hoursBeforeStartAtCancel: b.hoursBeforeStartAtCancel
        ? Number(b.hoursBeforeStartAtCancel)
        : null,
    })),
    packs: packRows.map((p) => ({
      ...p,
      purchasedAtIso: p.purchasedAt.toISOString(),
      activatedAtIso: p.activatedAt?.toISOString() ?? null,
      expiresAtIso: p.expiresAt?.toISOString() ?? null,
    })),
    ledger: ledgerRows.map((l) => ({
      ...l,
      notes: l.notes ?? "",
      createdAtIso: l.createdAt.toISOString(),
    })),
    orders: orderRows.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      title: `Orden #${o.orderNumber}`,
      totalArs: o.totalArs,
      paymentMethod: o.paymentMethod as "MERCADOPAGO" | "BANK_TRANSFER",
      paymentStatus: o.paymentStatus,
      termsVersion: o.termsVersion,
      createdAtIso: o.createdAt.toISOString(),
      paidAtIso: o.paidAt?.toISOString() ?? null,
    })),
    vouchers: voucherRows.map((v) => ({
      id: v.id,
      voucherCode: v.voucherCode,
      addonTitle: v.addonTitle,
      partnerName: v.partnerName,
      status: v.status,
      expiresAtIso: v.expiresAt.toISOString(),
    })),
    fixedSubscription: formattedSub,
    fixedEligiblePacks: publicData.packs.filter((p) => p.supportsFixedSchedule),
    weeklyFixedOptions: weeklySlotRows.map((w) => ({
      ...w,
      startTime: w.startTime.slice(0, 5),
    })),
    terms: publicData.terms,
  };
}

export async function getVoucherByCode(code: string) {
  const cleanCode = code.trim().toUpperCase();

  if (!isDatabaseConfigured()) {
    const demo = getDemoState();
    const found = demo.vouchers.find((v) => v.voucherCode === cleanCode);
    if (!found) return null;
    return {
      voucherCode: found.voucherCode,
      addonTitle: found.addonTitle,
      partnerName: found.partnerName,
      conditionsText: found.conditionsText,
      status: found.status,
      expiresAtIso: found.expiresAt.toISOString(),
      createdAtIso: found.createdAt.toISOString(),
    };
  }

  const [row] = await db
    .select({
      voucherCode: addonVouchers.voucherCode,
      status: addonVouchers.status,
      expiresAt: addonVouchers.expiresAt,
      createdAt: addonVouchers.createdAt,
      addonTitle: orderItems.titleSnapshot,
      partnerName: sql<string>`coalesce(${orderItems.metadata}->>'partnerName', ${checkoutAddons.partnerName})`,
      conditionsText: sql<string>`coalesce(${orderItems.metadata}->>'conditionsText', ${checkoutAddons.conditionsText})`,
    })
    .from(addonVouchers)
    .innerJoin(checkoutAddons, eq(addonVouchers.addonId, checkoutAddons.id))
      .innerJoin(orderItems, eq(addonVouchers.orderItemId, orderItems.id))
    .where(eq(addonVouchers.voucherCode, cleanCode))
    .limit(1);

  if (!row) return null;
  return {
    ...row,
    expiresAtIso: row.expiresAt.toISOString(),
    createdAtIso: row.createdAt.toISOString(),
  };
}

export async function getAdminDailyOperationsData(dateStringAR?: string) {
  const nowAR = toArgentinaTime(new Date());
  const targetStr =
    dateStringAR && /^\d{4}-\d{2}-\d{2}$/.test(dateStringAR)
      ? dateStringAR
      : `${nowAR.getFullYear()}-${String(nowAR.getMonth() + 1).padStart(
          2,
          "0"
        )}-${String(nowAR.getDate()).padStart(2, "0")}`;

  const [y, m, d] = targetStr.split("-").map(Number);
  const dayStartAR = new TZDate(y, m - 1, d, 0, 0, 0, 0, AR_TIMEZONE);
  const dayEndAR = new TZDate(y, m - 1, d, 23, 59, 59, 999, AR_TIMEZONE);

  if (!isDatabaseConfigured()) {
    const demo = getDemoState();
    const daySessions = demo.sessions
      .filter((s) => s.startsAt >= dayStartAR && s.startsAt <= dayEndAR)
      .map((s) => ({
        id: s.id,
        disciplineName: s.disciplineName,
        coachName: s.coachName,
        startsAtIso: s.startsAt.toISOString(),
        capacityTotal: s.capacityTotal,
        seatsOccupied: s.seatsOccupied,
        attendees: demo.bookings
          .filter(
            (b) =>
              b.classSessionId === s.id &&
              b.status !== "CANCELLED_EARLY_RECOVERED"
          )
          .map((b) => ({
            bookingId: b.id,
            fullName: b.studentName,
            email: b.studentEmail,
            status: b.status,
          })),
      }));

    return {
      isLiveDb: false,
      selectedDateAR: targetStr,
      sessions: daySessions,
      students: [
        {
          id: demo.profile.id,
          fullName: demo.profile.fullName,
          email: demo.profile.email,
          phoneE164: demo.profile.phoneE164,
          activeSessionsRemaining: demo.userPacks.reduce(
            (s, p) => s + p.sessionsRemaining,
            0
          ),
        },
      ],
      vouchers: demo.vouchers.map((v) => ({
        id: v.id,
        voucherCode: v.voucherCode,
        addonTitle: v.addonTitle,
        partnerName: v.partnerName,
        studentName: v.studentName,
        status: v.status,
        expiresAtIso: v.expiresAt.toISOString(),
      })),
      paymentsInReview: [],
      pendingTransferOrders: demo.orders
        .filter((o) => o.paymentStatus === "UNDER_REVIEW")
        .map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          studentName: demo.profile.fullName,
          totalArs: o.totalArs,
          transferReference: o.transferReference ?? "",
        })),
    };
  }

  const [
    sessionsRows,
    allStudents,
    activePackBalances,
    voucherRows,
    pendingTransfers,
    paymentsInReview,
  ] = await Promise.all([
    db
      .select({
        id: classSessions.id,
        disciplineName: disciplines.name,
        coachName: coaches.name,
        startsAt: classSessions.startsAt,
        capacityTotal: classSessions.capacityTotal,
        seatsOccupied: classSessions.seatsOccupied,
      })
      .from(classSessions)
      .innerJoin(disciplines, eq(classSessions.disciplineId, disciplines.id))
      .innerJoin(coaches, eq(classSessions.coachId, coaches.id))
      .where(
        and(
          gte(classSessions.startsAt, new Date(dayStartAR.getTime())),
          lte(classSessions.startsAt, new Date(dayEndAR.getTime()))
        )
      )
      .orderBy(asc(classSessions.startsAt)),
    db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        phoneE164: users.phoneE164,
      })
      .from(users)
      .where(eq(users.role, "ALUMNA"))
      .orderBy(asc(users.fullName))
      .limit(100),
    db
      .select({
        userId: userPacks.userId,
        rem: sql<number>`COALESCE(SUM(${userPacks.sessionsRemaining}), 0)::int`,
      })
      .from(userPacks)
      .where(inArray(userPacks.status, ["ACTIVE", "PENDING_FIRST_USE"]))
      .groupBy(userPacks.userId),
    db
      .select({
        id: addonVouchers.id,
        voucherCode: addonVouchers.voucherCode,
        status: addonVouchers.status,
        expiresAt: addonVouchers.expiresAt,
        addonTitle: orderItems.titleSnapshot,
        partnerName: sql<string>`coalesce(${orderItems.metadata}->>'partnerName', ${checkoutAddons.partnerName})`,
        studentName: users.fullName,
      })
      .from(addonVouchers)
      .innerJoin(checkoutAddons, eq(addonVouchers.addonId, checkoutAddons.id))
      .innerJoin(orderItems, eq(addonVouchers.orderItemId, orderItems.id))
      .innerJoin(users, eq(addonVouchers.userId, users.id))
      .orderBy(desc(addonVouchers.createdAt))
      .limit(40),
    db
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        totalArs: orders.totalArs,
        transferReference: orders.transferReceiptUrl,
        studentName: users.fullName,
      })
      .from(orders)
      .innerJoin(users, eq(orders.userId, users.id))
      .where(and(eq(orders.paymentMethod, "BANK_TRANSFER"), eq(orders.paymentStatus, "UNDER_REVIEW")))
      .orderBy(desc(orders.createdAt)),
    db.select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      totalArs: orders.totalArs,
      mpPaymentId: orders.mpPaymentId,
      paymentStatus: orders.paymentStatus,
      studentName: users.fullName,
    }).from(orders).innerJoin(users, eq(orders.userId, users.id))
      .where(inArray(orders.paymentStatus, ["COUPON_PAYMENT_REVIEW", "FIXED_PAYMENT_REVIEW"]))
      .orderBy(desc(orders.paidAt)),
  ]);

  const sessionIds = sessionsRows.map((s) => s.id);
  const attendeesRows =
    sessionIds.length > 0
      ? await db
          .select({
            bookingId: bookings.id,
            classSessionId: bookings.classSessionId,
            status: bookings.status,
            fullName: users.fullName,
            email: users.email,
          })
          .from(bookings)
          .innerJoin(users, eq(bookings.userId, users.id))
          .where(inArray(bookings.classSessionId, sessionIds))
      : [];

  const balanceMap = new Map(activePackBalances.map((b) => [b.userId, b.rem]));

  return {
    isLiveDb: true,
    selectedDateAR: targetStr,
    sessions: sessionsRows.map((s) => ({
      id: s.id,
      disciplineName: s.disciplineName,
      coachName: s.coachName,
      startsAtIso: s.startsAt.toISOString(),
      capacityTotal: s.capacityTotal,
      seatsOccupied: s.seatsOccupied,
      attendees: attendeesRows.filter(
        (a) =>
          a.classSessionId === s.id && a.status !== "CANCELLED_EARLY_RECOVERED"
      ),
    })),
    students: allStudents.map((st) => ({
      id: st.id,
      fullName: st.fullName,
      email: st.email,
      phoneE164: st.phoneE164 ?? "",
      activeSessionsRemaining: balanceMap.get(st.id) ?? 0,
    })),
    vouchers: voucherRows.map((v) => ({
      ...v,
      expiresAtIso: v.expiresAt.toISOString(),
    })),
    paymentsInReview,
    pendingTransferOrders: pendingTransfers.map((p) => ({
      ...p,
      transferReference: p.transferReference ?? "",
    })),
  };
}

export async function getAdminAutomationsMonitorData() {
  if (!isDatabaseConfigured()) {
    const demo = getDemoState();
    return {
      isLiveDb: false,
      subscriptions: demo.fixedSubscription
        ? [
            {
              id: demo.fixedSubscription.id,
              studentName: demo.profile.fullName,
              studentEmail: demo.profile.email,
              packName: demo.fixedSubscription.packName,
              recurringAmountArs: demo.fixedSubscription.recurringAmountArs,
              billingLeadDays: demo.fixedSubscription.billingLeadDays,
              status: demo.fixedSubscription.status,
              currentServiceEndIso:
                demo.fixedSubscription.currentServiceEnd.toISOString(),
              nextBillingDateIso:
                demo.fixedSubscription.nextBillingDate.toISOString(),
            },
          ]
        : [],
      notifications: demo.notifications.map((n) => ({
        ...n,
        sentAtIso: n.sentAt.toISOString(),
      })),
    };
  }

  const [subsRows, notifRows] = await Promise.all([
    db
      .select({
        id: fixedSubscriptions.id,
        studentName: users.fullName,
        studentEmail: users.email,
        packName: packPlans.name,
        recurringAmountArs: fixedSubscriptions.recurringAmountArs,
        billingLeadDays: fixedSubscriptions.billingLeadDays,
        status: fixedSubscriptions.status,
        currentServiceEnd: fixedSubscriptions.currentServiceEnd,
        nextBillingDate: fixedSubscriptions.nextBillingDate,
      })
      .from(fixedSubscriptions)
      .innerJoin(users, eq(fixedSubscriptions.userId, users.id))
      .innerJoin(packPlans, eq(fixedSubscriptions.packPlanId, packPlans.id))
      .orderBy(desc(fixedSubscriptions.createdAt))
      .limit(50),
    db
      .select()
      .from(notificationLogs)
      .orderBy(desc(notificationLogs.sentAt))
      .limit(50),
  ]);

  return {
    isLiveDb: true,
    subscriptions: subsRows.map((s) => ({
      ...s,
      currentServiceEndIso: s.currentServiceEnd?.toISOString() ?? null,
      nextBillingDateIso: s.nextBillingDate?.toISOString() ?? null,
    })),
    notifications: notifRows.map((n) => ({
      id: n.id,
      channel: n.channel as "WHATSAPP" | "EMAIL",
      templateKey: n.templateKey,
      dedupKey: n.dedupKey,
      recipient: n.recipient,
      previewText: String(
        (n.payload as Record<string, unknown>)?.body ??
          (n.payload as Record<string, unknown>)?.whatsappBody ??
          n.templateKey
      ),
      status: n.status,
      sentAtIso: n.sentAt.toISOString(),
    })),
  };
}