import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  check,
  customType,
  date,
  index,
  inet,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// ============================================================================
// ENUMS
// ============================================================================
export const userRoleEnum = pgEnum("user_role", [
  "ALUMNA",
  "COACH",
  "STAFF",
  "ADMIN",
]);

export const packActivationTriggerEnum = pgEnum("pack_activation_trigger", [
  "ON_PURCHASE",
  "ON_FIRST_BOOKING",
]);

export const userPackStatusEnum = pgEnum("user_pack_status", [
  "PENDING_FIRST_USE",
  "ACTIVE",
  "EXHAUSTED",
  "EXPIRED",
  "CANCELLED",
]);

export const ledgerMovementTypeEnum = pgEnum("ledger_movement_type", [
  "PURCHASE_CREDIT",
  "SUBSCRIPTION_RENEWAL_CREDIT",
  "BOOKING_DEBIT",
  "EARLY_CANCEL_REFUND_CREDIT",
  "LATE_CANCEL_FORFEIT_LOG",
  "EXPIRATION_DEBIT",
  "ADMIN_ADJUSTMENT",
]);

export const bookingStatusEnum = pgEnum("booking_status", [
  "PENDING_PAYMENT_HOLD",
  "FIXED_SLOT_RESERVED",
  "CONFIRMED",
  "CANCELLED_EARLY_RECOVERED",
  "CANCELLED_LATE_FORFEITED",
  "ATTENDED",
  "NO_SHOW",
]);

export const subscriptionStatusEnum = pgEnum("subscription_status", [
  "PENDING_AUTH",
  "ACTIVE",
  "PAST_DUE_GRACE",
  "CANCEL_SCHEDULED",
  "CANCELLED",
  "EXPIRED_UNPAID",
]);

export const orderItemTypeEnum = pgEnum("order_item_type", [
  "PACK_PLAN",
  "SINGLE_CLASS",
  "FIXED_SUBSCRIPTION_INIT",
  "CHECKOUT_ADDON",
  "EVENT_TICKET",
  "VIRTUAL_MEMBERSHIP", // Fase 2
  "PHYSICAL_PRODUCT",   // Fase 2
  "COMBO_KIT",          // Fase 2
]);

export const fulfillmentTypeEnum = pgEnum("fulfillment_type", [
  "NONE",
  "STUDIO_PICKUP",
  "HOME_DELIVERY",
]);

// ============================================================================
// 1. USUARIOS & TÉRMINOS VERSIONADOS
// ============================================================================
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  fullName: text("full_name").notNull(),
  phoneE164: text("phone_e164"),
  dni: text("dni"),
  role: userRoleEnum("role").notNull().default("ALUMNA"),
  whatsappOptIn: boolean("whatsapp_opt_in").notNull().default(false),
  whatsappOptInAt: timestamp("whatsapp_opt_in_at", { withTimezone: true }),
  emergencyNotes: text("emergency_notes"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const termsVersions = pgTable(
  "terms_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    versionNumber: integer("version_number").notNull().unique(),
    title: text("title").notNull().default("Términos y Condiciones y Normas del Estudio"),
    contentMarkdown: text("content_markdown").notNull(),
    contentSha256: text("content_sha256").notNull(),
    isCurrent: boolean("is_current").notNull().default(false),
    publishedBy: uuid("published_by").references(() => users.id),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_terms_single_current")
      .on(table.isCurrent)
      .where(sql`${table.isCurrent} = true`),
  ]
);

export const termsAcceptances = pgTable("terms_acceptances", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  termsVersionId: uuid("terms_version_id").notNull().references(() => termsVersions.id),
  termsVersion: integer("terms_version").notNull(),
  contextType: text("context_type").notNull(), // 'ORDER_CHECKOUT' | 'BOOKING_CONFIRM' | 'STAFF_BOOKING_CONFIRM'
  referenceId: uuid("reference_id").notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
  ipAddress: inet("ip_address"),
  userAgent: text("user_agent"),
});

// ============================================================================
// 2. DISCIPLINAS, COACHES, GRILLA HORARIA Y EVENTOS
// ============================================================================
export const disciplines = pgTable("disciplines", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  shortDescription: text("short_description").notNull(),
  fullDescription: text("full_description").notNull(),
  intensityLevel: text("intensity_level"),
  durationMinutes: integer("duration_minutes").notNull().default(60),
  defaultCapacity: integer("default_capacity").notNull().default(8),
  coverImageUrl: text("cover_image_url"),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const coaches = pgTable("coaches", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").unique().references(() => users.id),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  bio: text("bio").notNull(),
  photoUrl: text("photo_url").notNull(),
  specialties: text("specialties").array().notNull().default(sql`'{}'::text[]`),
  instagramHandle: text("instagram_handle"),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const coachDisciplines = pgTable(
  "coach_disciplines",
  {
    coachId: uuid("coach_id").notNull().references(() => coaches.id, { onDelete: "cascade" }),
    disciplineId: uuid("discipline_id").notNull().references(() => disciplines.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.coachId, t.disciplineId] })]
);

export const weeklySchedules = pgTable("weekly_schedules", {
  id: uuid("id").primaryKey().defaultRandom(),
  dayOfWeek: smallint("day_of_week").notNull(), // 0=Dom .. 6=Sáb (AR)
  startTime: time("start_time").notNull(),
  durationMinutes: integer("duration_minutes").notNull().default(60),
  disciplineId: uuid("discipline_id").notNull().references(() => disciplines.id),
  coachId: uuid("coach_id").notNull().references(() => coaches.id),
  capacity: integer("capacity").notNull(),
  allowsFixedSlot: boolean("allows_fixed_slot").notNull().default(true),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const scheduleExceptions = pgTable("schedule_exceptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  exceptionDate: date("exception_date").notNull(),
  weeklyScheduleId: uuid("weekly_schedule_id").references(() => weeklySchedules.id, {
    onDelete: "cascade",
  }),
  isCancelled: boolean("is_cancelled").notNull().default(true),
  overrideCoachId: uuid("override_coach_id").references(() => coaches.id),
  reason: text("reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const classSessions = pgTable(
  "class_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    weeklyScheduleId: uuid("weekly_schedule_id").references(() => weeklySchedules.id),
    disciplineId: uuid("discipline_id").notNull().references(() => disciplines.id),
    coachId: uuid("coach_id").notNull().references(() => coaches.id),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    capacityTotal: integer("capacity_total").notNull(),
    seatsOccupied: integer("seats_occupied").notNull().default(0),
    status: text("status").notNull().default("SCHEDULED"),
    cancelReason: text("cancel_reason"),
    lockVersion: integer("lock_version").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "chk_no_overbooking",
      sql`${table.seatsOccupied} >= 0 AND ${table.seatsOccupied} <= ${table.capacityTotal}`
    ),
    index("idx_class_sessions_calendar").on(table.startsAt, table.disciplineId, table.coachId),
    index("idx_class_sessions_by_coach").on(table.coachId, table.startsAt),
  ]
);

export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    eventType: text("event_type").notNull(), // WORKSHOP | OPEN_CLASS | INSTRUCTOR_COURSE | SPECIAL
    description: text("description").notNull(),
    coachId: uuid("coach_id").references(() => coaches.id),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    priceArs: integer("price_ars").notNull(),
    capacityTotal: integer("capacity_total").notNull(),
    seatsSold: integer("seats_sold").notNull().default(0),
    coverImageUrl: text("cover_image_url"),
    isPublished: boolean("is_published").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "chk_event_capacity",
      sql`${table.seatsSold} >= 0 AND ${table.seatsSold} <= ${table.capacityTotal}`
    ),
  ]
);

// ============================================================================
// 3. PACKS, EXTRAS DE CHECKOUT (UPSELLS) Y CUPONES
// ============================================================================
export const packPlans = pgTable(
  "pack_plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    sessionsCount: integer("sessions_count").notNull(),
    priceArs: integer("price_ars").notNull(),
    validityDays: integer("validity_days").notNull().default(30),
    activationTrigger: packActivationTriggerEnum("activation_trigger").notNull(),
    isSingleClass: boolean("is_single_class").notNull().default(false),
    supportsFixedSchedule: boolean("supports_fixed_schedule").notNull().default(false),
    fixedWeeklySlots: integer("fixed_weekly_slots"),
    allowBankTransfer: boolean("allow_bank_transfer").notNull().default(false),
    badgeText: text("badge_text"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_pack_plans_sessions_asc").on(table.sessionsCount)]
);

export const checkoutAddons = pgTable("checkout_addons", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  subtitle: text("subtitle"),
  description: text("description").notNull(),
  conditionsText: text("conditions_text").notNull(),
  imageUrl: text("image_url"),
  priceArs: integer("price_ars").notNull(),
  partnerName: text("partner_name").notNull(),
  partnerNotifyEmail: text("partner_notify_email"),
  partnerNotifyWhatsapp: text("partner_notify_whatsapp"),
  voucherValidityDays: integer("voucher_validity_days").notNull().default(45),
  maxQtyPerOrder: integer("max_qty_per_order").notNull().default(2),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const discountCoupons = pgTable("discount_coupons", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull().unique(),
  discountType: text("discount_type").notNull(), // PERCENTAGE | FIXED_ARS
  discountValue: integer("discount_value").notNull(),
  appliesTo: text("applies_to").notNull().default("PACKS"),
  minOrderArs: integer("min_order_ars").notNull().default(0),
  validFrom: timestamp("valid_from", { withTimezone: true }).notNull().defaultNow(),
  validUntil: timestamp("valid_until", { withTimezone: true }),
  maxUsesTotal: integer("max_uses_total"),
  maxUsesPerUser: integer("max_uses_per_user").notNull().default(1),
  usesCount: integer("uses_count").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ============================================================================
// 4. ÓRDENES, ITEMS POLIMÓRFICOS, VOUCHERS SPA Y WEBHOOKS
// ============================================================================
export const orders = pgTable("orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderNumber: bigserial("order_number", { mode: "number" }).unique(),
  userId: uuid("user_id").notNull().references(() => users.id),
  subtotalArs: integer("subtotal_ars").notNull(),
  discountArs: integer("discount_ars").notNull().default(0),
  addonsTotalArs: integer("addons_total_ars").notNull().default(0),
  shippingArs: integer("shipping_ars").notNull().default(0),
  totalArs: integer("total_ars").notNull(),
  couponId: uuid("coupon_id").references(() => discountCoupons.id),
  paymentMethod: text("payment_method").notNull().default("MERCADOPAGO"),
  paymentStatus: text("payment_status").notNull().default("PENDING"),
  mpPreferenceId: text("mp_preference_id"),
  mpPaymentId: text("mp_payment_id").unique(),
  transferReceiptUrl: text("transfer_receipt_url"),
  fulfillmentType: fulfillmentTypeEnum("fulfillment_type").notNull().default("NONE"),
  termsVersionId: uuid("terms_version_id").notNull().references(() => termsVersions.id),
  termsVersion: integer("terms_version").notNull(),
  termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }).notNull(),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

export const transferReceipts = pgTable("transfer_receipts", {
  orderId: uuid("order_id").primaryKey().references(() => orders.id, { onDelete: "cascade" }),
  contentType: text("content_type").notNull(),
  contents: bytea("contents").notNull(),
}, (table) => [
  check("chk_transfer_receipt_type", sql`${table.contentType} IN ('application/pdf', 'image/jpeg', 'image/png')`),
  check("chk_transfer_receipt_size", sql`octet_length(${table.contents}) BETWEEN 1 AND 2097152`),
]);

export const orderItems = pgTable("order_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  itemType: orderItemTypeEnum("item_type").notNull(),
  referenceId: uuid("reference_id").notNull(),
  titleSnapshot: text("title_snapshot").notNull(),
  unitPriceArs: integer("unit_price_ars").notNull(),
  quantity: integer("quantity").notNull().default(1),
  lineTotalArs: integer("line_total_ars").notNull(),
  metadata: jsonb("metadata").notNull().default({}),
});

export const addonVouchers = pgTable("addon_vouchers", {
  id: uuid("id").primaryKey().defaultRandom(),
  voucherCode: text("voucher_code").notNull().unique(),
  orderId: uuid("order_id").notNull().references(() => orders.id),
  orderItemId: uuid("order_item_id").notNull().references(() => orderItems.id),
  addonId: uuid("addon_id").notNull().references(() => checkoutAddons.id),
  userId: uuid("user_id").notNull().references(() => users.id),
  status: text("status").notNull().default("ISSUED"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  redeemedAt: timestamp("redeemed_at", { withTimezone: true }),
  redeemedNotes: text("redeemed_notes"),
  partnerNotifiedAt: timestamp("partner_notified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const webhookEvents = pgTable("webhook_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  provider: text("provider").notNull(),
  externalEventId: text("external_event_id").notNull().unique(),
  eventTopic: text("event_topic").notNull(),
  resourceId: text("resource_id").notNull(),
  signatureValid: boolean("signature_valid").notNull(),
  payload: jsonb("payload").notNull(),
  status: text("status").notNull(),
  errorMessage: text("error_message"),
  processedAt: timestamp("processed_at", { withTimezone: true }).notNull().defaultNow(),
});

// ============================================================================
// 5. HORARIOS FIJOS Y SUSCRIPCIONES PRE-FACTURADAS (-8 A -10 DÍAS)
// ============================================================================
export const fixedSubscriptions = pgTable(
  "fixed_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id),
    packPlanId: uuid("pack_plan_id").notNull().references(() => packPlans.id),
    mpPreapprovalId: text("mp_preapproval_id").unique(),
    mpPayerEmail: text("mp_payer_email").notNull(),
    status: subscriptionStatusEnum("status").notNull().default("PENDING_AUTH"),
    recurringAmountArs: integer("recurring_amount_ars").notNull(),
    billingLeadDays: smallint("billing_lead_days").notNull().default(10),
    anchorDayOfMonth: smallint("anchor_day_of_month").notNull(),
    currentServiceStart: timestamp("current_service_start", { withTimezone: true }),
    currentServiceEnd: timestamp("current_service_end", { withTimezone: true }),
    nextBillingDate: timestamp("next_billing_date", { withTimezone: true }),
    preBillingNotifiedAt: timestamp("pre_billing_notified_at", { withTimezone: true }),
    cancelRequestedAt: timestamp("cancel_requested_at", { withTimezone: true }),
    cancellationReason: text("cancellation_reason"),
    termsVersionId: uuid("terms_version_id").notNull().references(() => termsVersions.id),
    termsVersion: integer("terms_version").notNull(),
    termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_subs_billing_radar").on(
      table.status,
      table.nextBillingDate,
      table.currentServiceEnd
    ),
  ]
);

export const fixedSubscriptionSlots = pgTable(
  "fixed_subscription_slots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    subscriptionId: uuid("subscription_id")
      .notNull()
      .references(() => fixedSubscriptions.id, { onDelete: "cascade" }),
    weeklyScheduleId: uuid("weekly_schedule_id")
      .notNull()
      .references(() => weeklySchedules.id),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.subscriptionId, t.weeklyScheduleId)]
);

export const subscriptionBillingCycles = pgTable(
  "subscription_billing_cycles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    subscriptionId: uuid("subscription_id")
      .notNull()
      .references(() => fixedSubscriptions.id),
    cycleNumber: integer("cycle_number").notNull(),
    servicePeriodStart: timestamp("service_period_start", { withTimezone: true }).notNull(),
    servicePeriodEnd: timestamp("service_period_end", { withTimezone: true }).notNull(),
    scheduledBillingAt: timestamp("scheduled_billing_at", { withTimezone: true }).notNull(),
    mpAuthorizedPaymentId: text("mp_authorized_payment_id").unique(),
    mpPaymentId: text("mp_payment_id").unique(),
    orderId: uuid("order_id").references(() => orders.id),
    retryCount: smallint("retry_count").notNull().default(0),
    status: text("status").notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.subscriptionId, t.cycleNumber)]
);

// ============================================================================
// 6. PACKS DE ALUMNA, RESERVAS MULTI-CLASE, LEDGER Y LISTA DE ESPERA
// ============================================================================
export const userPacks = pgTable(
  "user_packs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id),
    packPlanId: uuid("pack_plan_id").notNull().references(() => packPlans.id),
    orderId: uuid("order_id").references(() => orders.id),
    subscriptionId: uuid("subscription_id").references(() => fixedSubscriptions.id),
    sessionsInitial: integer("sessions_initial").notNull(),
    sessionsRemaining: integer("sessions_remaining").notNull(),
    activationTrigger: packActivationTriggerEnum("activation_trigger").notNull(),
    validityDays: integer("validity_days").notNull().default(30),
    purchasedAt: timestamp("purchased_at", { withTimezone: true }).notNull().defaultNow(),
    activatedAt: timestamp("activated_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    status: userPackStatusEnum("status").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_user_packs_usable").on(t.userId, t.status, t.expiresAt)]
);

export const bookingBatches = pgTable("booking_batches", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  orderId: uuid("order_id").references(() => orders.id),
  totalClasses: integer("total_classes").notNull(),
  termsVersionId: uuid("terms_version_id").notNull().references(() => termsVersions.id),
  termsVersion: integer("terms_version").notNull(),
  termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    batchId: uuid("batch_id").references(() => bookingBatches.id),
    userId: uuid("user_id").notNull().references(() => users.id),
    classSessionId: uuid("class_session_id").notNull().references(() => classSessions.id),
    userPackId: uuid("user_pack_id").references(() => userPacks.id),
    fixedSubscriptionId: uuid("fixed_subscription_id").references(
      () => fixedSubscriptions.id
    ),
    status: bookingStatusEnum("status").notNull(),
    holdExpiresAt: timestamp("hold_expires_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    hoursBeforeStartAtCancel: numeric("hours_before_start_at_cancel", {
      precision: 6,
      scale: 2,
    }),
    termsVersion: integer("terms_version").notNull(),
    termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_unique_active_booking_per_user")
      .on(table.userId, table.classSessionId)
      .where(
        sql`${table.status} IN ('PENDING_PAYMENT_HOLD', 'FIXED_SLOT_RESERVED', 'CONFIRMED')`
      ),
  ]
);

export const sessionLedger = pgTable("session_ledger", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  userPackId: uuid("user_pack_id").notNull().references(() => userPacks.id),
  bookingId: uuid("booking_id").references(() => bookings.id),
  orderId: uuid("order_id").references(() => orders.id),
  movementType: ledgerMovementTypeEnum("movement_type").notNull(),
  delta: integer("delta").notNull(),
  balanceAfter: integer("balance_after").notNull(),
  notes: text("notes"),
  performedBy: uuid("performed_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const waitlistEntries = pgTable(
  "waitlist_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    classSessionId: uuid("class_session_id")
      .notNull()
      .references(() => classSessions.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id),
    entryMode: text("entry_mode").notNull().default("WAITLIST"),
    status: text("status").notNull().default("WAITING"),
    notifiedAt: timestamp("notified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique().on(t.classSessionId, t.userId),
    index("idx_waitlist_fifo").on(t.classSessionId, t.createdAt),
  ]
);

// ============================================================================
// 7. NOTIFICACIONES Y CMS EDITORIAL
// ============================================================================
export const notificationLogs = pgTable("notification_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => users.id),
  channel: text("channel").notNull(),
  templateKey: text("template_key").notNull(),
  dedupKey: text("dedup_key").notNull().unique(),
  recipient: text("recipient").notNull(),
  providerMessageId: text("provider_message_id"),
  status: text("status").notNull(),
  payload: jsonb("payload").default({}),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
});

export const cmsSections = pgTable("cms_sections", {
  sectionKey: text("section_key").primaryKey(),
  content: jsonb("content").notNull(),
  updatedBy: uuid("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const galleryItems = pgTable("gallery_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  mediaType: text("media_type").notNull(),
  mediaUrl: text("media_url").notNull(),
  thumbnailUrl: text("thumbnail_url"),
  caption: text("caption"),
  sortOrder: integer("sort_order").notNull().default(0),
  isVisible: boolean("is_visible").notNull().default(true),
});

export const faqs = pgTable("faqs", {
  id: uuid("id").primaryKey().defaultRandom(),
  question: text("question").notNull(),
  answer: text("answer").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  isVisible: boolean("is_visible").notNull().default(true),
});

export const testimonials = pgTable("testimonials", {
  id: uuid("id").primaryKey().defaultRandom(),
  authorName: text("author_name").notNull(),
  quote: text("quote").notNull(),
  rating: smallint("rating").default(5),
  sortOrder: integer("sort_order").notNull().default(0),
  isVisible: boolean("is_visible").notNull().default(true),
});

// ============================================================================
// 8. EXTENSIÓN FASE 2: MEMBRESÍAS VIRTUALES ON-DEMAND & KITS FÍSICOS
// ============================================================================
export const virtualMembershipPlans = pgTable("virtual_membership_plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  monthlyPriceArs: integer("monthly_price_ars").notNull(),
  description: text("description").notNull(),
  isActive: boolean("is_active").notNull().default(false),
});

export const userVirtualMemberships = pgTable("user_virtual_memberships", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  planId: uuid("plan_id").notNull().references(() => virtualMembershipPlans.id),
  mpPreapprovalId: text("mp_preapproval_id").unique(),
  status: subscriptionStatusEnum("status").notNull(),
  currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const videoLibrary = pgTable("video_library", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  coachId: uuid("coach_id").references(() => coaches.id),
  disciplineId: uuid("discipline_id").references(() => disciplines.id),
  streamAssetId: text("stream_asset_id").notNull(),
  durationSeconds: integer("duration_seconds").notNull(),
  releaseMonth: date("release_month").notNull(),
  isPublished: boolean("is_published").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const products = pgTable("products", {
  id: uuid("id").primaryKey().defaultRandom(),
  sku: text("sku").notNull().unique(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  priceArs: integer("price_ars").notNull(),
  stockQty: integer("stock_qty").notNull().default(0),
  isComboKit: boolean("is_combo_kit").notNull().default(false),
  includedVirtualPlanId: uuid("included_virtual_plan_id").references(
    () => virtualMembershipPlans.id
  ),
  includedVirtualDays: integer("included_virtual_days").default(0),
  images: text("images").array().notNull().default(sql`'{}'::text[]`),
  isActive: boolean("is_active").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const orderShipments = pgTable("order_shipments", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id").notNull().unique().references(() => orders.id),
  fulfillmentType: fulfillmentTypeEnum("fulfillment_type").notNull(),
  recipientName: text("recipient_name").notNull(),
  addressLine: text("address_line"),
  city: text("city"),
  postalCode: text("postal_code"),
  province: text("province"),
  carrierName: text("carrier_name"),
  trackingCode: text("tracking_code"),
  status: text("status").notNull().default("PREPARING"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});