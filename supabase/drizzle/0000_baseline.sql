CREATE TYPE "public"."booking_status" AS ENUM('PENDING_PAYMENT_HOLD', 'FIXED_SLOT_RESERVED', 'CONFIRMED', 'CANCELLED_EARLY_RECOVERED', 'CANCELLED_LATE_FORFEITED', 'ATTENDED', 'NO_SHOW');--> statement-breakpoint
CREATE TYPE "public"."fulfillment_type" AS ENUM('NONE', 'STUDIO_PICKUP', 'HOME_DELIVERY');--> statement-breakpoint
CREATE TYPE "public"."ledger_movement_type" AS ENUM('PURCHASE_CREDIT', 'SUBSCRIPTION_RENEWAL_CREDIT', 'BOOKING_DEBIT', 'EARLY_CANCEL_REFUND_CREDIT', 'LATE_CANCEL_FORFEIT_LOG', 'EXPIRATION_DEBIT', 'ADMIN_ADJUSTMENT');--> statement-breakpoint
CREATE TYPE "public"."order_item_type" AS ENUM('PACK_PLAN', 'SINGLE_CLASS', 'FIXED_SUBSCRIPTION_INIT', 'CHECKOUT_ADDON', 'EVENT_TICKET', 'VIRTUAL_MEMBERSHIP', 'PHYSICAL_PRODUCT', 'COMBO_KIT');--> statement-breakpoint
CREATE TYPE "public"."pack_activation_trigger" AS ENUM('ON_PURCHASE', 'ON_FIRST_BOOKING');--> statement-breakpoint
CREATE TYPE "public"."subscription_status" AS ENUM('PENDING_AUTH', 'ACTIVE', 'PAST_DUE_GRACE', 'CANCEL_SCHEDULED', 'CANCELLED', 'EXPIRED_UNPAID');--> statement-breakpoint
CREATE TYPE "public"."user_pack_status" AS ENUM('PENDING_FIRST_USE', 'ACTIVE', 'EXHAUSTED', 'EXPIRED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('ALUMNA', 'COACH', 'STAFF', 'ADMIN');--> statement-breakpoint
CREATE TABLE "addon_vouchers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"voucher_code" text NOT NULL,
	"order_id" uuid NOT NULL,
	"order_item_id" uuid NOT NULL,
	"addon_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"status" text DEFAULT 'ISSUED' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"redeemed_at" timestamp with time zone,
	"redeemed_notes" text,
	"partner_notified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "addon_vouchers_voucher_code_unique" UNIQUE("voucher_code")
);
--> statement-breakpoint
CREATE TABLE "booking_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"order_id" uuid,
	"total_classes" integer NOT NULL,
	"terms_version_id" uuid NOT NULL,
	"terms_version" integer NOT NULL,
	"terms_accepted_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" uuid,
	"user_id" uuid NOT NULL,
	"class_session_id" uuid NOT NULL,
	"user_pack_id" uuid,
	"fixed_subscription_id" uuid,
	"status" "booking_status" NOT NULL,
	"hold_expires_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"hours_before_start_at_cancel" numeric(6, 2),
	"terms_version" integer NOT NULL,
	"terms_accepted_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "checkout_addons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"subtitle" text,
	"description" text NOT NULL,
	"conditions_text" text NOT NULL,
	"image_url" text,
	"price_ars" integer NOT NULL,
	"partner_name" text NOT NULL,
	"partner_notify_email" text,
	"partner_notify_whatsapp" text,
	"voucher_validity_days" integer DEFAULT 45 NOT NULL,
	"max_qty_per_order" integer DEFAULT 2 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "class_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"weekly_schedule_id" uuid,
	"discipline_id" uuid NOT NULL,
	"coach_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"capacity_total" integer NOT NULL,
	"seats_occupied" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'SCHEDULED' NOT NULL,
	"cancel_reason" text,
	"lock_version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_no_overbooking" CHECK ("class_sessions"."seats_occupied" >= 0 AND "class_sessions"."seats_occupied" <= "class_sessions"."capacity_total")
);
--> statement-breakpoint
CREATE TABLE "cms_sections" (
	"section_key" text PRIMARY KEY NOT NULL,
	"content" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "coach_disciplines" (
	"coach_id" uuid NOT NULL,
	"discipline_id" uuid NOT NULL,
	CONSTRAINT "coach_disciplines_coach_id_discipline_id_pk" PRIMARY KEY("coach_id","discipline_id")
);
--> statement-breakpoint
CREATE TABLE "coaches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"bio" text NOT NULL,
	"photo_url" text NOT NULL,
	"specialties" text[] DEFAULT '{}'::text[] NOT NULL,
	"instagram_handle" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coaches_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "coaches_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "disciplines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"short_description" text NOT NULL,
	"full_description" text NOT NULL,
	"intensity_level" text,
	"duration_minutes" integer DEFAULT 60 NOT NULL,
	"default_capacity" integer DEFAULT 8 NOT NULL,
	"cover_image_url" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "disciplines_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "discount_coupons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"discount_type" text NOT NULL,
	"discount_value" integer NOT NULL,
	"applies_to" text DEFAULT 'PACKS' NOT NULL,
	"min_order_ars" integer DEFAULT 0 NOT NULL,
	"valid_from" timestamp with time zone DEFAULT now() NOT NULL,
	"valid_until" timestamp with time zone,
	"max_uses_total" integer,
	"max_uses_per_user" integer DEFAULT 1 NOT NULL,
	"uses_count" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discount_coupons_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"event_type" text NOT NULL,
	"description" text NOT NULL,
	"coach_id" uuid,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"price_ars" integer NOT NULL,
	"capacity_total" integer NOT NULL,
	"seats_sold" integer DEFAULT 0 NOT NULL,
	"cover_image_url" text,
	"is_published" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "events_slug_unique" UNIQUE("slug"),
	CONSTRAINT "chk_event_capacity" CHECK ("events"."seats_sold" >= 0 AND "events"."seats_sold" <= "events"."capacity_total")
);
--> statement-breakpoint
CREATE TABLE "faqs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"question" text NOT NULL,
	"answer" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_visible" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fixed_subscription_slots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subscription_id" uuid NOT NULL,
	"weekly_schedule_id" uuid NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fixed_subscription_slots_subscription_id_weekly_schedule_id_unique" UNIQUE("subscription_id","weekly_schedule_id")
);
--> statement-breakpoint
CREATE TABLE "fixed_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"pack_plan_id" uuid NOT NULL,
	"mp_preapproval_id" text,
	"mp_payer_email" text NOT NULL,
	"status" "subscription_status" DEFAULT 'PENDING_AUTH' NOT NULL,
	"recurring_amount_ars" integer NOT NULL,
	"billing_lead_days" smallint DEFAULT 10 NOT NULL,
	"anchor_day_of_month" smallint NOT NULL,
	"current_service_start" timestamp with time zone,
	"current_service_end" timestamp with time zone,
	"next_billing_date" timestamp with time zone,
	"pre_billing_notified_at" timestamp with time zone,
	"cancel_requested_at" timestamp with time zone,
	"cancellation_reason" text,
	"terms_version_id" uuid NOT NULL,
	"terms_version" integer NOT NULL,
	"terms_accepted_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fixed_subscriptions_mp_preapproval_id_unique" UNIQUE("mp_preapproval_id")
);
--> statement-breakpoint
CREATE TABLE "gallery_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"media_type" text NOT NULL,
	"media_url" text NOT NULL,
	"thumbnail_url" text,
	"caption" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_visible" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"channel" text NOT NULL,
	"template_key" text NOT NULL,
	"dedup_key" text NOT NULL,
	"recipient" text NOT NULL,
	"provider_message_id" text,
	"status" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_logs_dedup_key_unique" UNIQUE("dedup_key")
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"item_type" "order_item_type" NOT NULL,
	"reference_id" uuid NOT NULL,
	"title_snapshot" text NOT NULL,
	"unit_price_ars" integer NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"line_total_ars" integer NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_shipments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"fulfillment_type" "fulfillment_type" NOT NULL,
	"recipient_name" text NOT NULL,
	"address_line" text,
	"city" text,
	"postal_code" text,
	"province" text,
	"carrier_name" text,
	"tracking_code" text,
	"status" text DEFAULT 'PREPARING' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_shipments_order_id_unique" UNIQUE("order_id")
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_number" bigserial NOT NULL,
	"user_id" uuid NOT NULL,
	"subtotal_ars" integer NOT NULL,
	"discount_ars" integer DEFAULT 0 NOT NULL,
	"addons_total_ars" integer DEFAULT 0 NOT NULL,
	"shipping_ars" integer DEFAULT 0 NOT NULL,
	"total_ars" integer NOT NULL,
	"coupon_id" uuid,
	"payment_method" text DEFAULT 'MERCADOPAGO' NOT NULL,
	"payment_status" text DEFAULT 'PENDING' NOT NULL,
	"mp_preference_id" text,
	"mp_payment_id" text,
	"transfer_receipt_url" text,
	"fulfillment_type" "fulfillment_type" DEFAULT 'NONE' NOT NULL,
	"terms_version_id" uuid NOT NULL,
	"terms_version" integer NOT NULL,
	"terms_accepted_at" timestamp with time zone NOT NULL,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_order_number_unique" UNIQUE("order_number"),
	CONSTRAINT "orders_mp_payment_id_unique" UNIQUE("mp_payment_id")
);
--> statement-breakpoint
CREATE TABLE "pack_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"sessions_count" integer NOT NULL,
	"price_ars" integer NOT NULL,
	"validity_days" integer DEFAULT 30 NOT NULL,
	"activation_trigger" "pack_activation_trigger" NOT NULL,
	"is_single_class" boolean DEFAULT false NOT NULL,
	"supports_fixed_schedule" boolean DEFAULT false NOT NULL,
	"fixed_weekly_slots" integer,
	"allow_bank_transfer" boolean DEFAULT false NOT NULL,
	"badge_text" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sku" text NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"price_ars" integer NOT NULL,
	"stock_qty" integer DEFAULT 0 NOT NULL,
	"is_combo_kit" boolean DEFAULT false NOT NULL,
	"included_virtual_plan_id" uuid,
	"included_virtual_days" integer DEFAULT 0,
	"images" text[] DEFAULT '{}'::text[] NOT NULL,
	"is_active" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "products_sku_unique" UNIQUE("sku")
);
--> statement-breakpoint
CREATE TABLE "schedule_exceptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exception_date" date NOT NULL,
	"weekly_schedule_id" uuid,
	"is_cancelled" boolean DEFAULT true NOT NULL,
	"override_coach_id" uuid,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"user_pack_id" uuid NOT NULL,
	"booking_id" uuid,
	"order_id" uuid,
	"movement_type" "ledger_movement_type" NOT NULL,
	"delta" integer NOT NULL,
	"balance_after" integer NOT NULL,
	"notes" text,
	"performed_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subscription_billing_cycles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subscription_id" uuid NOT NULL,
	"cycle_number" integer NOT NULL,
	"service_period_start" timestamp with time zone NOT NULL,
	"service_period_end" timestamp with time zone NOT NULL,
	"scheduled_billing_at" timestamp with time zone NOT NULL,
	"mp_authorized_payment_id" text,
	"mp_payment_id" text,
	"order_id" uuid,
	"retry_count" smallint DEFAULT 0 NOT NULL,
	"status" text NOT NULL,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_billing_cycles_mp_authorized_payment_id_unique" UNIQUE("mp_authorized_payment_id"),
	CONSTRAINT "subscription_billing_cycles_mp_payment_id_unique" UNIQUE("mp_payment_id"),
	CONSTRAINT "subscription_billing_cycles_subscription_id_cycle_number_unique" UNIQUE("subscription_id","cycle_number")
);
--> statement-breakpoint
CREATE TABLE "terms_acceptances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"terms_version_id" uuid NOT NULL,
	"terms_version" integer NOT NULL,
	"context_type" text NOT NULL,
	"reference_id" uuid NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" "inet",
	"user_agent" text
);
--> statement-breakpoint
CREATE TABLE "terms_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"version_number" integer NOT NULL,
	"title" text DEFAULT 'Términos y Condiciones y Normas del Estudio' NOT NULL,
	"content_markdown" text NOT NULL,
	"content_sha256" text NOT NULL,
	"is_current" boolean DEFAULT false NOT NULL,
	"published_by" uuid,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "terms_versions_version_number_unique" UNIQUE("version_number")
);
--> statement-breakpoint
CREATE TABLE "testimonials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"author_name" text NOT NULL,
	"quote" text NOT NULL,
	"rating" smallint DEFAULT 5,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_visible" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_packs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"pack_plan_id" uuid NOT NULL,
	"order_id" uuid,
	"subscription_id" uuid,
	"sessions_initial" integer NOT NULL,
	"sessions_remaining" integer NOT NULL,
	"activation_trigger" "pack_activation_trigger" NOT NULL,
	"validity_days" integer DEFAULT 30 NOT NULL,
	"purchased_at" timestamp with time zone DEFAULT now() NOT NULL,
	"activated_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"status" "user_pack_status" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_virtual_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"mp_preapproval_id" text,
	"status" "subscription_status" NOT NULL,
	"current_period_end" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_virtual_memberships_mp_preapproval_id_unique" UNIQUE("mp_preapproval_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"full_name" text NOT NULL,
	"phone_e164" text,
	"dni" text,
	"role" "user_role" DEFAULT 'ALUMNA' NOT NULL,
	"whatsapp_opt_in" boolean DEFAULT false NOT NULL,
	"whatsapp_opt_in_at" timestamp with time zone,
	"emergency_notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "video_library" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"coach_id" uuid,
	"discipline_id" uuid,
	"stream_asset_id" text NOT NULL,
	"duration_seconds" integer NOT NULL,
	"release_month" date NOT NULL,
	"is_published" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "video_library_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "virtual_membership_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"monthly_price_ars" integer NOT NULL,
	"description" text NOT NULL,
	"is_active" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "waitlist_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"class_session_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"entry_mode" text DEFAULT 'WAITLIST' NOT NULL,
	"status" text DEFAULT 'WAITING' NOT NULL,
	"notified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "waitlist_entries_class_session_id_user_id_unique" UNIQUE("class_session_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "webhook_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"external_event_id" text NOT NULL,
	"event_topic" text NOT NULL,
	"resource_id" text NOT NULL,
	"signature_valid" boolean NOT NULL,
	"payload" jsonb NOT NULL,
	"status" text NOT NULL,
	"error_message" text,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "webhook_events_external_event_id_unique" UNIQUE("external_event_id")
);
--> statement-breakpoint
CREATE TABLE "weekly_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"day_of_week" smallint NOT NULL,
	"start_time" time NOT NULL,
	"duration_minutes" integer DEFAULT 60 NOT NULL,
	"discipline_id" uuid NOT NULL,
	"coach_id" uuid NOT NULL,
	"capacity" integer NOT NULL,
	"allows_fixed_slot" boolean DEFAULT true NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "addon_vouchers" ADD CONSTRAINT "addon_vouchers_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "addon_vouchers" ADD CONSTRAINT "addon_vouchers_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "addon_vouchers" ADD CONSTRAINT "addon_vouchers_addon_id_checkout_addons_id_fk" FOREIGN KEY ("addon_id") REFERENCES "public"."checkout_addons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "addon_vouchers" ADD CONSTRAINT "addon_vouchers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_batches" ADD CONSTRAINT "booking_batches_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_batches" ADD CONSTRAINT "booking_batches_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_batches" ADD CONSTRAINT "booking_batches_terms_version_id_terms_versions_id_fk" FOREIGN KEY ("terms_version_id") REFERENCES "public"."terms_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_batch_id_booking_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."booking_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_class_session_id_class_sessions_id_fk" FOREIGN KEY ("class_session_id") REFERENCES "public"."class_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_user_pack_id_user_packs_id_fk" FOREIGN KEY ("user_pack_id") REFERENCES "public"."user_packs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_fixed_subscription_id_fixed_subscriptions_id_fk" FOREIGN KEY ("fixed_subscription_id") REFERENCES "public"."fixed_subscriptions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_sessions" ADD CONSTRAINT "class_sessions_weekly_schedule_id_weekly_schedules_id_fk" FOREIGN KEY ("weekly_schedule_id") REFERENCES "public"."weekly_schedules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_sessions" ADD CONSTRAINT "class_sessions_discipline_id_disciplines_id_fk" FOREIGN KEY ("discipline_id") REFERENCES "public"."disciplines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_sessions" ADD CONSTRAINT "class_sessions_coach_id_coaches_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coaches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cms_sections" ADD CONSTRAINT "cms_sections_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_disciplines" ADD CONSTRAINT "coach_disciplines_coach_id_coaches_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coaches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_disciplines" ADD CONSTRAINT "coach_disciplines_discipline_id_disciplines_id_fk" FOREIGN KEY ("discipline_id") REFERENCES "public"."disciplines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coaches" ADD CONSTRAINT "coaches_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_coach_id_coaches_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coaches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_subscription_slots" ADD CONSTRAINT "fixed_subscription_slots_subscription_id_fixed_subscriptions_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."fixed_subscriptions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_subscription_slots" ADD CONSTRAINT "fixed_subscription_slots_weekly_schedule_id_weekly_schedules_id_fk" FOREIGN KEY ("weekly_schedule_id") REFERENCES "public"."weekly_schedules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_subscriptions" ADD CONSTRAINT "fixed_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_subscriptions" ADD CONSTRAINT "fixed_subscriptions_pack_plan_id_pack_plans_id_fk" FOREIGN KEY ("pack_plan_id") REFERENCES "public"."pack_plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_subscriptions" ADD CONSTRAINT "fixed_subscriptions_terms_version_id_terms_versions_id_fk" FOREIGN KEY ("terms_version_id") REFERENCES "public"."terms_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_shipments" ADD CONSTRAINT "order_shipments_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_coupon_id_discount_coupons_id_fk" FOREIGN KEY ("coupon_id") REFERENCES "public"."discount_coupons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_terms_version_id_terms_versions_id_fk" FOREIGN KEY ("terms_version_id") REFERENCES "public"."terms_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_included_virtual_plan_id_virtual_membership_plans_id_fk" FOREIGN KEY ("included_virtual_plan_id") REFERENCES "public"."virtual_membership_plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_exceptions" ADD CONSTRAINT "schedule_exceptions_weekly_schedule_id_weekly_schedules_id_fk" FOREIGN KEY ("weekly_schedule_id") REFERENCES "public"."weekly_schedules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_exceptions" ADD CONSTRAINT "schedule_exceptions_override_coach_id_coaches_id_fk" FOREIGN KEY ("override_coach_id") REFERENCES "public"."coaches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_ledger" ADD CONSTRAINT "session_ledger_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_ledger" ADD CONSTRAINT "session_ledger_user_pack_id_user_packs_id_fk" FOREIGN KEY ("user_pack_id") REFERENCES "public"."user_packs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_ledger" ADD CONSTRAINT "session_ledger_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_ledger" ADD CONSTRAINT "session_ledger_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_ledger" ADD CONSTRAINT "session_ledger_performed_by_users_id_fk" FOREIGN KEY ("performed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_billing_cycles" ADD CONSTRAINT "subscription_billing_cycles_subscription_id_fixed_subscriptions_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."fixed_subscriptions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_billing_cycles" ADD CONSTRAINT "subscription_billing_cycles_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "terms_acceptances" ADD CONSTRAINT "terms_acceptances_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "terms_acceptances" ADD CONSTRAINT "terms_acceptances_terms_version_id_terms_versions_id_fk" FOREIGN KEY ("terms_version_id") REFERENCES "public"."terms_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "terms_versions" ADD CONSTRAINT "terms_versions_published_by_users_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_packs" ADD CONSTRAINT "user_packs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_packs" ADD CONSTRAINT "user_packs_pack_plan_id_pack_plans_id_fk" FOREIGN KEY ("pack_plan_id") REFERENCES "public"."pack_plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_packs" ADD CONSTRAINT "user_packs_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_packs" ADD CONSTRAINT "user_packs_subscription_id_fixed_subscriptions_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."fixed_subscriptions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_virtual_memberships" ADD CONSTRAINT "user_virtual_memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_virtual_memberships" ADD CONSTRAINT "user_virtual_memberships_plan_id_virtual_membership_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."virtual_membership_plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_library" ADD CONSTRAINT "video_library_coach_id_coaches_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coaches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_library" ADD CONSTRAINT "video_library_discipline_id_disciplines_id_fk" FOREIGN KEY ("discipline_id") REFERENCES "public"."disciplines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_class_session_id_class_sessions_id_fk" FOREIGN KEY ("class_session_id") REFERENCES "public"."class_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weekly_schedules" ADD CONSTRAINT "weekly_schedules_discipline_id_disciplines_id_fk" FOREIGN KEY ("discipline_id") REFERENCES "public"."disciplines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weekly_schedules" ADD CONSTRAINT "weekly_schedules_coach_id_coaches_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coaches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "idx_unique_active_booking_per_user" ON "bookings" USING btree ("user_id","class_session_id") WHERE "bookings"."status" IN ('PENDING_PAYMENT_HOLD', 'FIXED_SLOT_RESERVED', 'CONFIRMED');--> statement-breakpoint
CREATE INDEX "idx_class_sessions_calendar" ON "class_sessions" USING btree ("starts_at","discipline_id","coach_id");--> statement-breakpoint
CREATE INDEX "idx_class_sessions_by_coach" ON "class_sessions" USING btree ("coach_id","starts_at");--> statement-breakpoint
CREATE INDEX "idx_subs_billing_radar" ON "fixed_subscriptions" USING btree ("status","next_billing_date","current_service_end");--> statement-breakpoint
CREATE INDEX "idx_pack_plans_sessions_asc" ON "pack_plans" USING btree ("sessions_count");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_terms_single_current" ON "terms_versions" USING btree ("is_current") WHERE "terms_versions"."is_current" = true;--> statement-breakpoint
CREATE INDEX "idx_user_packs_usable" ON "user_packs" USING btree ("user_id","status","expires_at");--> statement-breakpoint
CREATE INDEX "idx_waitlist_fifo" ON "waitlist_entries" USING btree ("class_session_id","created_at");