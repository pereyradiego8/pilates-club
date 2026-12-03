import { TZDate } from "@date-fns/tz";
import { addDays } from "date-fns";
import {
  FALLBACK_CHECKOUT_ADDONS,
  FALLBACK_COACHES,
  FALLBACK_COUPONS,
  FALLBACK_DISCIPLINES,
  FALLBACK_PACK_PLANS,
  FALLBACK_WEEKLY_FIXED_SLOTS,
} from "@/lib/fallback-data";
import {
  AR_TIMEZONE,
  computeNextFixedSubscriptionWindow,
  computePackExpirationUtc,
  evaluateSixHourCancellation,
  firstFixedCycleEndUtc,
  toArgentinaTime,
} from "@/lib/timezone";

export interface DemoSessionSlot {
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
  startsAt: Date;
  endsAt: Date;
  capacityTotal: number;
  seatsOccupied: number;
  waitlistCount: number;
}

export interface DemoUserPack {
  id: string;
  packPlanId: string;
  packName: string;
  sessionsInitial: number;
  sessionsRemaining: number;
  activationTrigger: "ON_PURCHASE" | "ON_FIRST_BOOKING";
  validityDays: number;
  purchasedAt: Date;
  activatedAt: Date | null;
  expiresAt: Date | null;
  status: "PENDING_FIRST_USE" | "ACTIVE" | "EXHAUSTED" | "EXPIRED";
}

export interface DemoBookingRecord {
  id: string;
  classSessionId: string;
  disciplineName: string;
  coachName: string;
  startsAt: Date;
  endsAt: Date;
  userPackId: string;
  packName: string;
  status:
    | "CONFIRMED"
    | "FIXED_SLOT_RESERVED"
    | "CANCELLED_EARLY_RECOVERED"
    | "CANCELLED_LATE_FORFEITED"
    | "ATTENDED"
    | "NO_SHOW";
  cancelledAt: Date | null;
  hoursBeforeStartAtCancel: number | null;
  termsVersion: number;
  termsAcceptedAt: Date;
  studentName: string;
  studentEmail: string;
}

export interface DemoLedgerEntry {
  id: string;
  createdAt: Date;
  movementType:
    | "PURCHASE_CREDIT"
    | "SUBSCRIPTION_RENEWAL_CREDIT"
    | "BOOKING_DEBIT"
    | "EARLY_CANCEL_REFUND_CREDIT"
    | "LATE_CANCEL_FORFEIT_LOG"
    | "EXPIRATION_DEBIT"
    | "ADMIN_ADJUSTMENT";
  packName: string;
  delta: number;
  balanceAfter: number;
  notes: string;
}

export interface DemoOrderRecord {
  id: string;
  orderNumber: number;
  createdAt: Date;
  paidAt: Date | null;
  title: string;
  totalArs: number;
  paymentMethod: "MERCADOPAGO" | "BANK_TRANSFER";
  paymentStatus: "PENDING" | "UNDER_REVIEW" | "APPROVED" | "TRANSFER_REJECTED";
  transferReference?: string | null;
  termsVersion: number;
}

export interface DemoAddonVoucher {
  id: string;
  voucherCode: string;
  orderNumber: number;
  addonId: string;
  addonTitle: string;
  partnerName: string;
  conditionsText: string;
  priceArs: number;
  studentName: string;
  studentEmail: string;
  status: "ISSUED" | "REDEEMED";
  expiresAt: Date;
  redeemedAt: Date | null;
  createdAt: Date;
}

export interface DemoFixedSubscription {
  id: string;
  packPlanId: string;
  packName: string;
  recurringAmountArs: number;
  billingLeadDays: number;
  anchorDayOfMonth: number;
  status:
    | "ACTIVE"
    | "PAST_DUE_GRACE"
    | "CANCEL_SCHEDULED"
    | "CANCELLED"
    | "EXPIRED_UNPAID";
  currentServiceStart: Date;
  currentServiceEnd: Date;
  nextBillingDate: Date;
  cardLastFour: string;
  selectedSlots: Array<{
    id: string;
    dayOfWeek: number;
    startTime: string;
    disciplineName: string;
    coachName: string;
  }>;
  cycleNumber: number;
  cancelRequestedAt: Date | null;
}

export interface DemoNotificationLog {
  id: string;
  channel: "WHATSAPP" | "EMAIL";
  templateKey: string;
  dedupKey: string;
  recipient: string;
  previewText: string;
  status: "SENT";
  sentAt: Date;
}

interface GlobalDemoState {
  initialized: boolean;
  sessions: DemoSessionSlot[];
  userPacks: DemoUserPack[];
  bookings: DemoBookingRecord[];
  ledger: DemoLedgerEntry[];
  orders: DemoOrderRecord[];
  addons: typeof FALLBACK_CHECKOUT_ADDONS;
  coupons: typeof FALLBACK_COUPONS;
  vouchers: DemoAddonVoucher[];
  fixedSubscription: DemoFixedSubscription | null;
  notifications: DemoNotificationLog[];
  waitlistSessionIds: Set<string>;
  profile: {
    id: string;
    fullName: string;
    email: string;
    phoneE164: string;
    whatsappOptIn: boolean;
    emergencyNotes: string;
  };
}

const globalForDemo = globalThis as unknown as {
  __pilatesClubDemoStateV4?: GlobalDemoState;
};

function generateVoucherCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "PC-SPA-";
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function buildDemoSessions(now = new Date()): DemoSessionSlot[] {
  const nowAR = toArgentinaTime(now);
  const hoursSchedule = [8, 9, 10, 12, 17, 18, 19, 20];
  const sessions: DemoSessionSlot[] = [];

  for (let dayOffset = 0; dayOffset < 14; dayOffset++) {
    const dayAR = addDays(nowAR, dayOffset);
    const dow = dayAR.getDay();
    if (dow === 0) continue;

    const activeHours = dow === 6 ? [9, 10, 11, 12] : hoursSchedule;

    activeHours.forEach((hour, idx) => {
      const startAR = new TZDate(
        dayAR.getFullYear(),
        dayAR.getMonth(),
        dayAR.getDate(),
        hour,
        0,
        0,
        0,
        AR_TIMEZONE
      );
      const startUtc = new Date(startAR.getTime());
      if (startUtc.getTime() <= now.getTime() + 20 * 60 * 1000) return;

      const disc =
        FALLBACK_DISCIPLINES[(dayOffset + idx) % FALLBACK_DISCIPLINES.length];
      const coach =
        FALLBACK_COACHES[(dayOffset + idx * 2) % FALLBACK_COACHES.length];

      const isFullSample =
        (dayOffset === 1 && hour === 18) || (dayOffset === 2 && hour === 9);
      const seatsOccupied = isFullSample ? 8 : (dayOffset * 3 + idx * 2) % 7;

      sessions.push({
        id: `demo-sess-${dayOffset}-${hour}`,
        disciplineId: disc.id,
        disciplineSlug: disc.slug,
        disciplineName: disc.name,
        shortDescription: disc.shortDescription,
        fullDescription: disc.fullDescription,
        intensityLevel: disc.intensityLevel,
        durationMinutes: disc.durationMinutes,
        coachId: coach.id,
        coachSlug: coach.slug,
        coachName: coach.name,
        coachPhotoUrl: coach.photoUrl,
        startsAt: startUtc,
        endsAt: new Date(startUtc.getTime() + 60 * 60 * 1000),
        capacityTotal: 8,
        seatsOccupied,
        waitlistCount: isFullSample ? 2 : 0,
      });
    });
  }

  return sessions;
}

function buildInitialDemoState(): GlobalDemoState {
  const now = new Date();
  const sessions = buildDemoSessions(now);
  const initialPackPurchasedAt = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
  const initialPackExpiresAt = computePackExpirationUtc(now, 30);

  const samplePack: DemoUserPack = {
    id: "demo-upack-8",
    packPlanId: "pack-8",
    packName: "Pack 8 sesiones",
    sessionsInitial: 8,
    sessionsRemaining: 6,
    activationTrigger: "ON_FIRST_BOOKING",
    validityDays: 30,
    purchasedAt: initialPackPurchasedAt,
    activatedAt: initialPackPurchasedAt,
    expiresAt: initialPackExpiresAt,
    status: "ACTIVE",
  };

  const sampleBookings: DemoBookingRecord[] = [];
  if (sessions.length >= 2) {
    const nearSession = sessions[0];
    const futureSession = sessions[Math.min(6, sessions.length - 1)];

    nearSession.seatsOccupied = Math.min(
      nearSession.capacityTotal,
      nearSession.seatsOccupied + 1
    );
    futureSession.seatsOccupied = Math.min(
      futureSession.capacityTotal,
      futureSession.seatsOccupied + 1
    );

    sampleBookings.push(
      {
        id: "demo-book-1",
        classSessionId: nearSession.id,
        disciplineName: nearSession.disciplineName,
        coachName: nearSession.coachName,
        startsAt: nearSession.startsAt,
        endsAt: nearSession.endsAt,
        userPackId: samplePack.id,
        packName: samplePack.packName,
        status: "CONFIRMED",
        cancelledAt: null,
        hoursBeforeStartAtCancel: null,
        termsVersion: 1,
        termsAcceptedAt: initialPackPurchasedAt,
        studentName: "Valentina Gómez (Demo)",
        studentEmail: "valentina@ejemplo.com",
      },
      {
        id: "demo-book-2",
        classSessionId: futureSession.id,
        disciplineName: futureSession.disciplineName,
        coachName: futureSession.coachName,
        startsAt: futureSession.startsAt,
        endsAt: futureSession.endsAt,
        userPackId: samplePack.id,
        packName: samplePack.packName,
        status: "CONFIRMED",
        cancelledAt: null,
        hoursBeforeStartAtCancel: null,
        termsVersion: 1,
        termsAcceptedAt: initialPackPurchasedAt,
        studentName: "Valentina Gómez (Demo)",
        studentEmail: "valentina@ejemplo.com",
      }
    );
  }

  return {
    initialized: true,
    sessions,
    userPacks: [samplePack],
    bookings: sampleBookings,
    ledger: [
      {
        id: "demo-led-3",
        createdAt: initialPackPurchasedAt,
        movementType: "BOOKING_DEBIT",
        packName: "Pack 8 sesiones",
        delta: -2,
        balanceAfter: 6,
        notes: "Reserva inicial de 2 turnos de corrido",
      },
      {
        id: "demo-led-1",
        createdAt: initialPackPurchasedAt,
        movementType: "PURCHASE_CREDIT",
        packName: "Pack 8 sesiones",
        delta: 8,
        balanceAfter: 8,
        notes: "Acreditación automática MercadoPago #1001",
      },
    ],
    orders: [
      {
        id: "demo-order-1001",
        orderNumber: 1001,
        createdAt: initialPackPurchasedAt,
        paidAt: initialPackPurchasedAt,
        title: "Pack 8 sesiones",
        totalArs: 98000,
        paymentMethod: "MERCADOPAGO",
        paymentStatus: "APPROVED",
        termsVersion: 1,
      },
    ],
    addons: structuredClone(FALLBACK_CHECKOUT_ADDONS),
    coupons: structuredClone(FALLBACK_COUPONS),
    vouchers: [],
    fixedSubscription: null,
    notifications: [],
    waitlistSessionIds: new Set<string>(),
    profile: {
      id: "demo-user-1",
      fullName: "Valentina Gómez",
      email: "valentina@ejemplo.com",
      phoneE164: "+5491155551234",
      whatsappOptIn: true,
      emergencyNotes: "",
    },
  };
}

export function getDemoState(): GlobalDemoState {
  if (!globalForDemo.__pilatesClubDemoStateV4) {
    globalForDemo.__pilatesClubDemoStateV4 = buildInitialDemoState();
  }
  return globalForDemo.__pilatesClubDemoStateV4;
}

export function demoConfirmBookingsWithPacks(params: {
  classSessionIds: string[];
  termsVersion: number;
}): { ok: true; bookedCount: number } | { ok: false; error: string } {
  const state = getDemoState();
  const now = new Date();

  const usablePacks = state.userPacks.filter(
    (p) =>
      (p.status === "ACTIVE" || p.status === "PENDING_FIRST_USE") &&
      p.sessionsRemaining > 0 &&
      (!p.expiresAt || p.expiresAt > now)
  );

  const totalCredits = usablePacks.reduce(
    (acc, p) => acc + p.sessionsRemaining,
    0
  );
  if (totalCredits < params.classSessionIds.length) {
    return {
      ok: false,
      error: `Necesitás ${params.classSessionIds.length} sesiones disponibles y tenés ${totalCredits}. Elegí un pack abajo para comprar y confirmar todo junto.`,
    };
  }

  const targetSessions: DemoSessionSlot[] = [];
  for (const id of params.classSessionIds) {
    const s = state.sessions.find((item) => item.id === id);
    if (!s)
      return {
        ok: false,
        error: "Uno de los horarios seleccionados ya no existe.",
      };
    if (s.seatsOccupied >= s.capacityTotal) {
      return {
        ok: false,
        error: `Se acaba de ocupar la última cama en ${s.disciplineName}. Podés sumarte a la lista de espera.`,
      };
    }
    const alreadyBooked = state.bookings.some(
      (b) => b.classSessionId === id && b.status === "CONFIRMED"
    );
    if (alreadyBooked) {
      return {
        ok: false,
        error: `Ya tenés un reformer reservado en ${s.disciplineName}.`,
      };
    }
    targetSessions.push(s);
  }

  for (const s of targetSessions) {
    const pack = usablePacks.find((p) => p.sessionsRemaining > 0)!;
    if (pack.status === "PENDING_FIRST_USE") {
      pack.status = "ACTIVE";
      pack.activatedAt = now;
      pack.expiresAt = computePackExpirationUtc(now, pack.validityDays);
    }

    pack.sessionsRemaining -= 1;
    if (pack.sessionsRemaining === 0) {
      pack.status = "EXHAUSTED";
    }

    s.seatsOccupied += 1;

    const bookingId = `demo-book-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    state.bookings.unshift({
      id: bookingId,
      classSessionId: s.id,
      disciplineName: s.disciplineName,
      coachName: s.coachName,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      userPackId: pack.id,
      packName: pack.packName,
      status: "CONFIRMED",
      cancelledAt: null,
      hoursBeforeStartAtCancel: null,
      termsVersion: params.termsVersion,
      termsAcceptedAt: now,
      studentName: state.profile.fullName,
      studentEmail: state.profile.email,
    });

    state.ledger.unshift({
      id: `demo-led-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: now,
      movementType: "BOOKING_DEBIT",
      packName: pack.packName,
      delta: -1,
      balanceAfter: pack.sessionsRemaining,
      notes: `Reserva ${s.disciplineName} (Coach ${s.coachName})`,
    });
  }

  return { ok: true, bookedCount: targetSessions.length };
}

export function demoCancelBooking(bookingId: string) {
  const state = getDemoState();
  const booking = state.bookings.find((b) => b.id === bookingId);
  if (!booking || booking.status !== "CONFIRMED") {
    return { ok: false as const, error: "La reserva no está activa." };
  }

  const now = new Date();
  const evalResult = evaluateSixHourCancellation(booking.startsAt, now);
  if (evalResult.isAlreadyStarted) {
    return {
      ok: false as const,
      error: "La clase ya comenzó y no puede cancelarse.",
    };
  }

  const session = state.sessions.find((s) => s.id === booking.classSessionId);
  if (session) {
    session.seatsOccupied = Math.max(0, session.seatsOccupied - 1);
  }

  const pack = state.userPacks.find((p) => p.id === booking.userPackId);
  booking.cancelledAt = now;
  booking.hoursBeforeStartAtCancel = evalResult.hoursBeforeStart;

  if (evalResult.recoversSession) {
    booking.status = "CANCELLED_EARLY_RECOVERED";
    if (pack) {
      pack.sessionsRemaining += 1;
      if (pack.status === "EXHAUSTED") pack.status = "ACTIVE";
      state.ledger.unshift({
        id: `demo-led-${Date.now()}`,
        createdAt: now,
        movementType: "EARLY_CANCEL_REFUND_CREDIT",
        packName: pack.packName,
        delta: 1,
        balanceAfter: pack.sessionsRemaining,
        notes: `Cancelación con ${evalResult.hoursBeforeStart} hs de anticipación (>= 6 hs): sesión recuperada`,
      });
    }
    return {
      ok: true as const,
      recoveredSession: true,
      hoursBeforeStart: evalResult.hoursBeforeStart,
      sessionInfo: session,
    };
  } else {
    booking.status = "CANCELLED_LATE_FORFEITED";
    state.ledger.unshift({
      id: `demo-led-${Date.now()}`,
      createdAt: now,
      movementType: "LATE_CANCEL_FORFEIT_LOG",
      packName: pack?.packName ?? booking.packName,
      delta: 0,
      balanceAfter: pack?.sessionsRemaining ?? 0,
      notes: `Cancelación fuera de término (${evalResult.hoursBeforeStart} hs < 6 hs): sesión consumida`,
    });
    return {
      ok: true as const,
      recoveredSession: false,
      hoursBeforeStart: evalResult.hoursBeforeStart,
      sessionInfo: session,
    };
  }
}

export function demoSimulateOrderApproval(params: {
  packPlanId: string;
  cartSessionIds: string[];
  addonsSelected?: Array<{ addonId: string; quantity: number }>;
  discountArs: number;
  termsVersion: number;
  bookingTermsVersion?: number;
  fixedSlotIds?: string[];
}) {
  if (params.cartSessionIds.length && params.bookingTermsVersion !== params.termsVersion) {
    return { ok: false as const, error: "Aceptá los términos de la reserva." };
  }
  const state = getDemoState();
  const plan = FALLBACK_PACK_PLANS.find((p) => p.id === params.packPlanId);
  if (!plan) return { ok: false as const, error: "Pack inexistente." };

  const now = new Date();
  const orderNumber = 1000 + state.orders.length + 1;

  let addonsTotal = 0;
  const createdVouchers: DemoAddonVoucher[] = [];

  for (const sel of params.addonsSelected ?? []) {
    const addon = state.addons.find((a) => a.id === sel.addonId);
    if (!addon || sel.quantity <= 0) continue;
    addonsTotal += addon.priceArs * sel.quantity;

    for (let q = 0; q < sel.quantity; q++) {
      const voucher: DemoAddonVoucher = {
        id: `demo-vouch-${Date.now()}-${q}`,
        voucherCode: generateVoucherCode(),
        orderNumber,
        addonId: addon.id,
        addonTitle: addon.title,
        partnerName: addon.partnerName,
        conditionsText: addon.conditionsText,
        priceArs: addon.priceArs,
        studentName: state.profile.fullName,
        studentEmail: state.profile.email,
        status: "ISSUED",
        expiresAt: computePackExpirationUtc(now, addon.voucherValidityDays),
        redeemedAt: null,
        createdAt: now,
      };
      state.vouchers.unshift(voucher);
      createdVouchers.push(voucher);
    }
  }

  const totalArs = Math.max(0, plan.priceArs - params.discountArs) + addonsTotal;
  const orderId = `demo-order-${orderNumber}`;
  const orderTitle =
    createdVouchers.length > 0
      ? `${plan.name} + ${createdVouchers.length} Extra Spa`
      : plan.name;

  state.orders.unshift({
    id: orderId,
    orderNumber,
    createdAt: now,
    paidAt: now,
    title: orderTitle,
    totalArs,
    paymentMethod: "MERCADOPAGO",
    paymentStatus: "APPROVED",
    termsVersion: params.termsVersion,
  });

  const isImmediateActivation =
    plan.activationTrigger === "ON_PURCHASE" ||
    Boolean(params.fixedSlotIds && params.fixedSlotIds.length > 0);

  const newPack: DemoUserPack = {
    id: `demo-upack-${Date.now()}`,
    packPlanId: plan.id,
    packName: plan.name,
    sessionsInitial: plan.sessionsCount,
    sessionsRemaining: plan.sessionsCount,
    activationTrigger: plan.activationTrigger,
    validityDays: plan.validityDays,
    purchasedAt: now,
    activatedAt: isImmediateActivation ? now : null,
    expiresAt: isImmediateActivation
      ? computePackExpirationUtc(now, plan.validityDays)
      : null,
    status: isImmediateActivation ? "ACTIVE" : "PENDING_FIRST_USE",
  };

  state.userPacks.unshift(newPack);
  state.ledger.unshift({
    id: `demo-led-buy-${Date.now()}`,
    createdAt: now,
    movementType: "PURCHASE_CREDIT",
    packName: plan.name,
    delta: plan.sessionsCount,
    balanceAfter: plan.sessionsCount,
    notes: `Acreditación automática orden #${orderNumber}`,
  });

  if (params.cartSessionIds.length > 0) {
    demoConfirmBookingsWithPacks({
      classSessionIds: params.cartSessionIds,
      termsVersion: params.bookingTermsVersion!,
    });
  }

  // Si es adhesión a Horario Fijo con Débito Automático Anticipado (-10 días)
  if (params.fixedSlotIds && params.fixedSlotIds.length > 0) {
    const nowAR = toArgentinaTime(now);
    const anchorDay = nowAR.getDate();
    const firstEndUtc = firstFixedCycleEndUtc(now);
    const windowCalc = computeNextFixedSubscriptionWindow({
      currentPeriodEndUtc: firstEndUtc,
      anchorDayOfMonth: anchorDay,
      billingLeadDays: 10,
    });

    const chosenSlots = FALLBACK_WEEKLY_FIXED_SLOTS.filter((w) =>
      params.fixedSlotIds!.includes(w.id)
    );

    state.fixedSubscription = {
      id: `demo-fsub-${Date.now()}`,
      packPlanId: plan.id,
      packName: plan.name,
      recurringAmountArs: plan.priceArs,
      billingLeadDays: 10,
      anchorDayOfMonth: anchorDay,
      status: "ACTIVE",
      currentServiceStart: now,
      currentServiceEnd: firstEndUtc,
      nextBillingDate: windowCalc.scheduledBillingAtUtc,
      cardLastFour: "4509",
      selectedSlots: chosenSlots,
      cycleNumber: 1,
      cancelRequestedAt: null,
    };
  }

  return {
    ok: true as const,
    orderId,
    orderNumber,
    plan,
    createdVouchers,
  };
}

export function demoCreateBankTransferOrder(params: {
  packPlanId: string;
  transferReference: string;
  totalArs: number;
  termsVersion: number;
}) {
  const state = getDemoState();
  const plan = FALLBACK_PACK_PLANS.find((p) => p.id === params.packPlanId);
  if (!plan) return { ok: false as const, error: "Pack no encontrado." };

  const orderNumber = 1000 + state.orders.length + 1;
  state.orders.unshift({
    id: `demo-order-${orderNumber}`,
    orderNumber,
    createdAt: new Date(),
    paidAt: null,
    title: `${plan.name} (Transferencia)`,
    totalArs: params.totalArs,
    paymentMethod: "BANK_TRANSFER",
    paymentStatus: "UNDER_REVIEW",
    transferReference: params.transferReference,
    termsVersion: params.termsVersion,
  });

  return { ok: true as const, orderNumber };
}