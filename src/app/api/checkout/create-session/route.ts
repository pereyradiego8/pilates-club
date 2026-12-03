import { canShowCatalogFixtures, integrationMode, isStaging, providerSetting } from "@/lib/integration-env";
import { releaseExpiredCheckoutHolds } from "@/server/services/checkout-holds";
import { assertCouponCapacity, couponUsage } from "@/server/services/coupon-usage";
import { NextResponse } from "next/server";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  bookingBatches,
  bookings,
  checkoutAddons,
  classSessions,
  discountCoupons,
  fixedSubscriptionSlots,
  fixedSubscriptions,
  orderItems,
  orders,
  packPlans,
  users,
  weeklySchedules,
} from "@/db/schema";
import { packDiscountArs } from "@/lib/pack-coupon";
import { FALLBACK_PACK_PLANS } from "@/lib/fallback-data";
import {
  createMpCheckoutPreference,
  canSimulateFixedEnrollment,
  hasRealMercadoPagoToken,
} from "@/lib/mercadopago";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { toArgentinaTime } from "@/lib/timezone";
import { TermsVersionChangedError } from "@/server/services/terms-version-error";
import { recordLegalTermsAcceptance } from "@/server/actions/terms";
import {
  demoCreateBankTransferOrder,
  demoSimulateOrderApproval,
  getDemoState,
} from "@/server/demo/local-demo-store";
import { isDatabaseConfigured } from "@/server/queries/public-site";
import {
  sendBookingAndVoucherConfirmation,
  sendPackPurchaseWithSixHourPolicy,
  sendPartnerAddonSaleAlert,
} from "@/server/services/notifications";

const addonSelectionSchema = z.object({
  addonId: z.string().min(1),
  quantity: z.number().int().min(1).max(5),
});

const createCheckoutSchema = z.object({
  packPlanId: z.string().min(1),
  cartSessionIds: z.array(z.string()).default([]),
  addonsSelected: z.array(addonSelectionSchema).default([]),
  fixedSlotIds: z.array(z.string()).default([]),
  couponCode: z.string().trim().optional(),
  paymentMethod: z.enum(["MERCADOPAGO", "BANK_TRANSFER"]).default("MERCADOPAGO"),
  transferReference: z.string().trim().optional(),
  expectedTotalArs: z.number().int().nonnegative().optional(),
  acceptedTermsVersion: z.number().int().positive(),
  acceptedBookingTermsVersion: z.number().int().positive().optional(),
}).refine((input) => (!input.cartSessionIds.length && !input.fixedSlotIds.length) ||
  input.acceptedBookingTermsVersion === input.acceptedTermsVersion, {
  message: "Aceptá también los términos de la reserva antes de continuar.",
  path: ["acceptedBookingTermsVersion"],
}).refine((input) => input.paymentMethod !== "BANK_TRANSFER" || Boolean(input.transferReference), {
  message: "Ingresá el número de comprobante o el enlace al recibo.",
  path: ["transferReference"],
});

class QuoteChangedError extends Error {
  constructor() { super("El total cambió. Revisá el importe actualizado antes de confirmar."); }
}

function verifyQuotedTotal(expected: number | undefined, current: number) {
  if (expected !== undefined && current !== expected) throw new QuoteChangedError();
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = createCheckoutSchema.parse(body);
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

    if (
      new Set(parsed.cartSessionIds).size !== parsed.cartSessionIds.length ||
      new Set(parsed.fixedSlotIds).size !== parsed.fixedSlotIds.length ||
      new Set(parsed.addonsSelected.map((item) => item.addonId)).size !==
        parsed.addonsSelected.length
    ) {
      return NextResponse.json(
        { error: "La selección contiene elementos duplicados. Revisala e intentá nuevamente." },
        { status: 400 }
      );
    }

    if (parsed.fixedSlotIds.length && !canSimulateFixedEnrollment()) {
      return NextResponse.json({ error: "Las nuevas adhesiones a horario fijo todavía no están habilitadas." }, { status: 409 });
    }

    const paymentMode = integrationMode("MP");
    const testPayer = process.env.PILATES_TEST_MP_PAYER_EMAIL;
    if (parsed.paymentMethod === "MERCADOPAGO" && paymentMode !== "mock" && (
      !hasRealMercadoPagoToken() || !providerSetting("MP", "MP_WEBHOOK_SECRET") ||
      !process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://") ||
      (paymentMode === "test" && !testPayer)
    )) {
      return NextResponse.json({ error: "Mercado Pago no está configurado para recibir pagos." }, { status: 503 });
    }

    if ((!canShowCatalogFixtures() || isStaging()) && !isDatabaseConfigured()) {
      return NextResponse.json(
        { error: "El checkout productivo no está disponible: falta configurar la base de datos." },
        { status: 503 }
      );
    }

    // =========================================================================
    // MODO DEMO LOCAL (SIN SUPABASE CONFIGURADO AÚN)
    // =========================================================================
    if (!isDatabaseConfigured()) {
      const demo = getDemoState();
      const plan = FALLBACK_PACK_PLANS.find((p) => p.id === parsed.packPlanId);
      if (parsed.acceptedTermsVersion !== 1) {
        return NextResponse.json({ error: "Revisá la versión vigente de los términos de la demo." }, { status: 400 });
      }
      if (!plan) {
        return NextResponse.json({ error: "Pack no encontrado." }, { status: 404 });
      }

      let discountArs = 0;
      if (parsed.couponCode) {
        const clean = parsed.couponCode.toUpperCase().trim();
        const foundCoupon = demo.coupons.find(
          (c) => c.code === clean && c.isActive
        );
        if (!foundCoupon) throw new Error("El código promocional no es válido.");
        discountArs = packDiscountArs(foundCoupon, plan.priceArs);
      }

      let addonsTotal = 0;
      for (const sel of parsed.addonsSelected) {
        const addon = demo.addons.find((a) => a.id === sel.addonId && a.isActive);
        if (addon) addonsTotal += addon.priceArs * sel.quantity;
      }

      const finalTotalArs =
        Math.max(0, plan.priceArs - discountArs) + addonsTotal;
      verifyQuotedTotal(parsed.expectedTotalArs, finalTotalArs);

      if (parsed.paymentMethod === "BANK_TRANSFER") {
        if (!plan.allowBankTransfer) {
          return NextResponse.json(
            { error: "Este pack no tiene habilitado el pago por transferencia." },
            { status: 400 }
          );
        }
        demoCreateBankTransferOrder({
          packPlanId: plan.id,
          transferReference: parsed.transferReference || "Comprobante enviado",
          totalArs: finalTotalArs,
          termsVersion: parsed.acceptedTermsVersion,
        });
        return NextResponse.json({
          checkoutUrl: `${appUrl}/mi-cuenta?pago=revision`,
          mode: "BANK_TRANSFER_UNDER_REVIEW",
        });
      }

      const simUrl = new URL("/checkout/simulador", appUrl);
      simUrl.searchParams.set("packId", plan.id);
      simUrl.searchParams.set("packName", plan.name);
      simUrl.searchParams.set("totalArs", String(finalTotalArs));
      simUrl.searchParams.set("discountArs", String(discountArs));
      simUrl.searchParams.set("termsVersion", String(parsed.acceptedTermsVersion));
      if (parsed.acceptedBookingTermsVersion) simUrl.searchParams.set("bookingTerms", String(parsed.acceptedBookingTermsVersion));
      if (parsed.cartSessionIds.length > 0) {
        simUrl.searchParams.set("cart", parsed.cartSessionIds.join(","));
      }
      if (parsed.addonsSelected.length > 0) {
        simUrl.searchParams.set(
          "addons",
          encodeURIComponent(JSON.stringify(parsed.addonsSelected))
        );
      }
      if (parsed.fixedSlotIds.length > 0) {
        simUrl.searchParams.set("fixedSlots", parsed.fixedSlotIds.join(","));
      }

      return NextResponse.json({
        checkoutUrl: simUrl.toString(),
        mode: "DEMO_SANDBOX",
      });
    }

    // =========================================================================
    // MODO PRODUCTIVO POSTGRESQL TRANSACCIONAL
    // =========================================================================
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { error: "Ingresá con tu email antes de continuar al pago." },
        { status: 401 }
      );
    }

    const isFixedSubscriptionInit = parsed.fixedSlotIds.length > 0;

    const checkoutTx = await db.transaction(async (tx) => {
      await releaseExpiredCheckoutHolds(tx);

      // Serializa checkouts y reservas simultáneas de la misma alumna.
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, user.id))
        .for("update");

      const [plan] = await tx
        .select()
        .from(packPlans)
        .where(
          and(eq(packPlans.id, parsed.packPlanId), eq(packPlans.isActive, true))
        );

      if (!plan) {
        throw new Error("El pack seleccionado no está disponible.");
      }

      if (isFixedSubscriptionInit) {
        if (!plan.supportsFixedSchedule) {
          throw new Error(
            "El plan seleccionado no admite modalidad de horario fijo semanal."
          );
        }
        if (parsed.paymentMethod !== "MERCADOPAGO") {
          throw new Error(
            "Los horarios fijos requieren obligatoriamente adhesión a débito automático con MercadoPago."
          );
        }
        const requiredFixedSlots = plan.fixedWeeklySlots ?? 1;
        if (parsed.fixedSlotIds.length !== requiredFixedSlots) {
          throw new Error(
            `Para el ${plan.name} debés elegir exactamente ${requiredFixedSlots} ${
              requiredFixedSlots === 1 ? "horario fijo semanal" : "horarios fijos semanales"
            }.`
          );
        }

        const validFixedSchedules = await tx
          .select({
            id: weeklySchedules.id,
            dayOfWeek: weeklySchedules.dayOfWeek,
            startTime: weeklySchedules.startTime,
            durationMinutes: weeklySchedules.durationMinutes,
          })
          .from(weeklySchedules)
          .where(
            and(
              inArray(weeklySchedules.id, parsed.fixedSlotIds),
              eq(weeklySchedules.isActive, true),
              eq(weeklySchedules.allowsFixedSlot, true)
            )
          )
          .for("update");

        if (validFixedSchedules.length !== parsed.fixedSlotIds.length) {
          throw new Error(
            "Uno o más horarios elegidos ya no están disponibles para una suscripción fija."
          );
        }

        const fixedSlotsByDay = new Map<number, Array<{ start: number; end: number }>>();
        for (const slot of validFixedSchedules) {
          const [hours, minutes] = slot.startTime.split(":").map(Number);
          const start = hours * 60 + minutes;
          const end = start + slot.durationMinutes;
          const daySlots = fixedSlotsByDay.get(slot.dayOfWeek) ?? [];
          if (daySlots.some((existing) => start < existing.end && end > existing.start)) {
            throw new Error(
              "Elegiste dos horarios fijos que se superponen en el mismo día."
            );
          }
          daySlots.push({ start, end });
          fixedSlotsByDay.set(slot.dayOfWeek, daySlots);
        }
      }

      if (
        parsed.paymentMethod === "BANK_TRANSFER" &&
        !plan.allowBankTransfer
      ) {
        throw new Error(
          "Este pack se abona exclusivamente de forma automática por MercadoPago."
        );
      }

      if (
        parsed.paymentMethod === "BANK_TRANSFER" &&
        parsed.cartSessionIds.length > 0
      ) {
        throw new Error(
          "Para reservar turnos en este checkout necesitás pagar con Mercado Pago. También podés comprar el pack por transferencia y reservar las clases luego de acreditado."
        );
      }

      if (
        parsed.cartSessionIds.length > 0 &&
        parsed.cartSessionIds.length > plan.sessionsCount
      ) {
        throw new Error(
          `Tenés ${parsed.cartSessionIds.length} clases en tu selección y el ${plan.name} incluye ${plan.sessionsCount}.`
        );
      }

      // Cupón opcional
      let discountArs = 0;
      let couponId: string | null = null;
      if (parsed.couponCode) {
        const cleanCode = parsed.couponCode.toUpperCase().trim();
        const [coupon] = await tx
          .select()
          .from(discountCoupons)
          .where(
            and(
              eq(discountCoupons.code, cleanCode),
              eq(discountCoupons.isActive, true)
            )
          )
          .for("update");

        if (!coupon) throw new Error("El código promocional no es válido.");
        const now = new Date();
        const usage = await couponUsage(tx, coupon.id, now, user.id);
        assertCouponCapacity(coupon, usage);
        discountArs = packDiscountArs({ ...coupon, usesCount: usage.total }, plan.priceArs, now);
        couponId = coupon.id;
      }

      // Extras / Upsells seleccionados en el Checkout (estilo PedidosYa)
      let addonsTotalArs = 0;
      const verifiedAddons: Array<{
        addon: typeof checkoutAddons.$inferSelect;
        quantity: number;
      }> = [];

      if (parsed.addonsSelected.length > 0) {
        const addonIds = parsed.addonsSelected.map((a) => a.addonId);
        const dbAddons = await tx
          .select()
          .from(checkoutAddons)
          .where(
            and(
              inArray(checkoutAddons.id, addonIds),
              eq(checkoutAddons.isActive, true)
            )
          );

        if (dbAddons.length !== addonIds.length) {
          throw new Error("Uno o más extras ya no están disponibles.");
        }

        const addonMap = new Map(dbAddons.map((a) => [a.id, a]));
        for (const reqAddon of parsed.addonsSelected) {
          const found = addonMap.get(reqAddon.addonId);
          if (!found) {
            throw new Error("Uno o más extras ya no están disponibles.");
          }
          if (reqAddon.quantity > found.maxQtyPerOrder) {
            throw new Error(
              `El extra "${found.title}" permite un máximo de ${found.maxQtyPerOrder} unidades por compra.`
            );
          }
          addonsTotalArs += found.priceArs * reqAddon.quantity;
          verifiedAddons.push({ addon: found, quantity: reqAddon.quantity });
        }
      }

      const subtotalArs = plan.priceArs;
      const netPackArs = Math.max(0, subtotalArs - discountArs);
      const totalArs = netPackArs + addonsTotalArs;
      verifyQuotedTotal(parsed.expectedTotalArs, totalArs);
      const orderId = crypto.randomUUID();

      const legalMeta = await recordLegalTermsAcceptance(tx, {
        userId: user.id,
        acceptedTermsVersionNumber: parsed.acceptedTermsVersion,
        contextType: "ORDER_CHECKOUT",
        referenceId: orderId,
      });

      const initialPaymentStatus =
        parsed.paymentMethod === "BANK_TRANSFER" ? "UNDER_REVIEW" : "PENDING";

      const [createdOrder] = await tx
        .insert(orders)
        .values({
          id: orderId,
          mpPreferenceId: paymentMode === "mock" && parsed.paymentMethod === "MERCADOPAGO" ? `MOCK-${orderId}` : null,
          createdAt: new Date(),
          userId: user.id,
          subtotalArs,
          discountArs,
          addonsTotalArs,
          totalArs,
          couponId,
          paymentMethod: parsed.paymentMethod,
          paymentStatus: initialPaymentStatus,
          transferReceiptUrl: parsed.transferReference || null,
          termsVersionId: legalMeta.termsVersionId,
          termsVersion: legalMeta.termsVersion,
          termsAcceptedAt: legalMeta.termsAcceptedAt,
        })
        .returning();

      if (isFixedSubscriptionInit) {
        const nowAR = toArgentinaTime(new Date());
        const subId = crypto.randomUUID();
        const bookingConsent = await recordLegalTermsAcceptance(tx, {
          userId: user.id, acceptedTermsVersionNumber: parsed.acceptedBookingTermsVersion!,
          contextType: "BOOKING_CONFIRM", referenceId: subId,
        });
        const [sub] = await tx
          .insert(fixedSubscriptions)
          .values({
            id: subId,
            userId: user.id,
            packPlanId: plan.id,
            mpPayerEmail: user.email ?? "",
            status: "PENDING_AUTH",
            recurringAmountArs: plan.priceArs,
            billingLeadDays: 10,
            anchorDayOfMonth: nowAR.getDate(),
            termsVersionId: bookingConsent.termsVersionId,
            termsVersion: bookingConsent.termsVersion,
            termsAcceptedAt: bookingConsent.termsAcceptedAt,
          })
          .returning();

        await tx.insert(fixedSubscriptionSlots).values(
          parsed.fixedSlotIds.map((slotId) => ({
            subscriptionId: sub.id,
            weeklyScheduleId: slotId,
            isActive: true,
          }))
        );

        await tx.insert(orderItems).values({
          orderId: createdOrder.id,
          itemType: "FIXED_SUBSCRIPTION_INIT",
          referenceId: sub.id,
          titleSnapshot: `${plan.name} (Adhesión Horario Fijo)`,
          unitPriceArs: netPackArs,
          quantity: 1,
          lineTotalArs: netPackArs,
        });
      } else {
        await tx.insert(orderItems).values({
          orderId: createdOrder.id,
          itemType: plan.isSingleClass ? "SINGLE_CLASS" : "PACK_PLAN",
          metadata: {
            sessionsCount: plan.sessionsCount, validityDays: plan.validityDays, activationTrigger: plan.activationTrigger,
          },
          referenceId: plan.id,
          titleSnapshot: plan.name,
          unitPriceArs: netPackArs,
          quantity: 1,
          lineTotalArs: netPackArs,
        });
      }

      for (const va of verifiedAddons) {
        await tx.insert(orderItems).values({
          orderId: createdOrder.id,
          itemType: "CHECKOUT_ADDON",
          metadata: {
            conditionsText: va.addon.conditionsText, partnerName: va.addon.partnerName,
            voucherValidityDays: va.addon.voucherValidityDays,
          },
          referenceId: va.addon.id,
          titleSnapshot: va.addon.title,
          unitPriceArs: va.addon.priceArs,
          quantity: va.quantity,
          lineTotalArs: va.addon.priceArs * va.quantity,
        });
      }

      // Bloqueo temporal (10 min) de turnos en carrito.
      const uniqueSortedSessionIds = [...parsed.cartSessionIds].sort();
      if (uniqueSortedSessionIds.length > 0) {
        const lockedSessions = await tx
          .select()
          .from(classSessions)
          .where(inArray(classSessions.id, uniqueSortedSessionIds))
          .orderBy(asc(classSessions.id))
          .for("update");

        if (lockedSessions.length !== uniqueSortedSessionIds.length) {
          throw new Error("Uno o más turnos seleccionados ya no existen en la agenda.");
        }

        const now = new Date();
        for (const sess of lockedSessions) {
          if (sess.status !== "SCHEDULED") {
            throw new Error("Uno de los turnos seleccionados ya no está disponible.");
          }
          if (sess.startsAt <= now) {
            throw new Error("No podés reservar una clase que ya comenzó.");
          }
          if (sess.seatsOccupied >= sess.capacityTotal) {
            throw new Error(
              "Se acaba de ocupar la última cama en uno de los turnos elegidos."
            );
          }
        }

        const activeStatuses = [
          "PENDING_PAYMENT_HOLD",
          "FIXED_SLOT_RESERVED",
          "CONFIRMED",
        ] as const;
        const existingSelectedBookings = await tx
          .select({ classSessionId: bookings.classSessionId })
          .from(bookings)
          .where(
            and(
              eq(bookings.userId, user.id),
              inArray(bookings.classSessionId, uniqueSortedSessionIds),
              inArray(bookings.status, [...activeStatuses])
            )
          );

        if (existingSelectedBookings.length > 0) {
          throw new Error("Ya tenés una reserva activa en uno de los turnos elegidos.");
        }

        const existingUpcomingBookings = await tx
          .select({
            startsAt: classSessions.startsAt,
            endsAt: classSessions.endsAt,
          })
          .from(bookings)
          .innerJoin(
            classSessions,
            eq(bookings.classSessionId, classSessions.id)
          )
          .where(
            and(
              eq(bookings.userId, user.id),
              inArray(bookings.status, [...activeStatuses])
            )
          );

        const allSelectedSessions = [...lockedSessions].sort(
          (a, b) => a.startsAt.getTime() - b.startsAt.getTime()
        );
        for (let index = 1; index < allSelectedSessions.length; index++) {
          const previous = allSelectedSessions[index - 1];
          const current = allSelectedSessions[index];
          if (current.startsAt < previous.endsAt) {
            throw new Error("Seleccionaste dos clases que se superponen en el horario.");
          }
        }

        for (const selected of allSelectedSessions) {
          const overlapsExisting = existingUpcomingBookings.some(
            (booked) =>
              booked.startsAt < selected.endsAt &&
              booked.endsAt > selected.startsAt
          );
          if (overlapsExisting) {
            throw new Error("Uno de los turnos se superpone con otra reserva activa de tu cuenta.");
          }
        }

        const holdExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
        const batchId = crypto.randomUUID();

        const bookingConsent = await recordLegalTermsAcceptance(tx, {
          userId: user.id,
          acceptedTermsVersionNumber: parsed.acceptedBookingTermsVersion!,
          contextType: "BOOKING_CONFIRM",
          referenceId: batchId,
        });

        await tx.insert(bookingBatches).values({
          id: batchId,
          userId: user.id,
          orderId: createdOrder.id,
          totalClasses: lockedSessions.length,
          termsVersionId: bookingConsent.termsVersionId,
          termsVersion: bookingConsent.termsVersion,
          termsAcceptedAt: bookingConsent.termsAcceptedAt,
        });

        for (const sess of lockedSessions) {
          await tx.insert(bookings).values({
            batchId,
            userId: user.id,
            classSessionId: sess.id,
            status: "PENDING_PAYMENT_HOLD",
            holdExpiresAt,
            termsVersion: bookingConsent.termsVersion,
            termsAcceptedAt: bookingConsent.termsAcceptedAt,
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

      return {
        order: createdOrder,
        plan,
        netPackArs,
        verifiedAddons,
      };
    });

    if (parsed.paymentMethod === "BANK_TRANSFER") {
      return NextResponse.json({
        checkoutUrl: `${appUrl}/mi-cuenta?pago=revision`,
        mode: "BANK_TRANSFER_UNDER_REVIEW",
      });
    }

    if (hasRealMercadoPagoToken()) {
      const mpItems = [
        {
          id: checkoutTx.plan.id,
          title: `Pilates Club ® · ${checkoutTx.plan.name}`,
          quantity: 1,
          unitPriceArs: checkoutTx.netPackArs,
        },
        ...checkoutTx.verifiedAddons.map((va) => ({
          id: va.addon.id,
          title: `Extra Alianza · ${va.addon.title}`,
          quantity: va.quantity,
          unitPriceArs: va.addon.priceArs,
        })),
      ];

      const prefResponse = await createMpCheckoutPreference({
        orderId: checkoutTx.order.id,
        createdAt: checkoutTx.order.createdAt,
        payerEmail: paymentMode === "test" ? testPayer! : (user.email ?? ""),
        items: mpItems,
        appUrl,
      });

      await db
        .update(orders)
        .set({ mpPreferenceId: prefResponse.id ?? null })
        .where(eq(orders.id, checkoutTx.order.id));

      return NextResponse.json({
        checkoutUrl: paymentMode === "test" ? (prefResponse.sandbox_init_point ?? prefResponse.init_point) : prefResponse.init_point,
        mode: paymentMode === "test" ? "MERCADOPAGO_TEST" : "MERCADOPAGO_LIVE",
      });
    }

    const simUrl = new URL("/checkout/simulador", appUrl);
    simUrl.searchParams.set("orderId", checkoutTx.order.id);
    simUrl.searchParams.set("packName", checkoutTx.plan.name);
    simUrl.searchParams.set("totalArs", String(checkoutTx.order.totalArs));

    return NextResponse.json({
      checkoutUrl: simUrl.toString(),
      mode: "DB_SANDBOX",
    });
  } catch (err) {
    if (err instanceof TermsVersionChangedError) {
      return NextResponse.json({ error: err.message, code: "TERMS_CHANGED" }, { status: 409 });
    }
    if (err instanceof QuoteChangedError) {
      return NextResponse.json({ error: err.message, code: "QUOTE_CHANGED" }, { status: 409 });
    }
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Error al iniciar el proceso de pago.",
      },
      { status: 400 }
    );
  }
}

export async function PUT(request: Request) {
  if (integrationMode("MP") !== "mock" || (!isDatabaseConfigured() && (isStaging() || !canShowCatalogFixtures()))) {
    return NextResponse.json(
      { error: "Simulador deshabilitado en producción." },
      { status: 403 }
    );
  }

  const body = await request.json();

  if (!isDatabaseConfigured()) {
    const demo = getDemoState();
    if (body.termsVersion !== 1 || ((body.cartSessionIds?.length || body.fixedSlotIds?.length) && body.bookingTermsVersion !== 1)) {
      return NextResponse.json({ error: "Volvé a aceptar los términos vigentes." }, { status: 400 });
    }
    const res = demoSimulateOrderApproval({
      packPlanId: body.packPlanId,
      cartSessionIds: body.cartSessionIds ?? [],
      addonsSelected: body.addonsSelected ?? [],
      discountArs: Number(body.discountArs ?? 0),
      termsVersion: body.termsVersion,
      bookingTermsVersion: body.bookingTermsVersion,
      fixedSlotIds: body.fixedSlotIds ?? [],
    });
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }

    // Registra las notificaciones automáticas también en el modo demo local
    await sendPackPurchaseWithSixHourPolicy({
      userId: demo.profile.id,
      fullName: demo.profile.fullName,
      email: demo.profile.email,
      phoneE164: demo.profile.phoneE164,
      whatsappOptIn: demo.profile.whatsappOptIn,
      orderId: res.orderId,
      packName: res.plan.name,
      sessionsCount: res.plan.sessionsCount,
    });

    if (res.createdVouchers.length > 0) {
      await sendBookingAndVoucherConfirmation({
        userId: demo.profile.id,
        fullName: demo.profile.fullName,
        email: demo.profile.email,
        phoneE164: demo.profile.phoneE164,
        whatsappOptIn: demo.profile.whatsappOptIn,
        referenceKey: res.orderId,
        classesSummary: [],
        vouchers: res.createdVouchers.map((v) => ({
          code: v.voucherCode,
          title: v.addonTitle,
          partnerName: v.partnerName,
        })),
      });

      for (const v of res.createdVouchers) {
        await sendPartnerAddonSaleAlert({
          voucherCode: v.voucherCode,
          addonTitle: v.addonTitle,
          priceArs: v.priceArs,
          partnerName: v.partnerName,
          partnerEmail: "pilatesclubb@gmail.com",
          partnerWhatsapp: "+5491141811763",
          studentName: demo.profile.fullName,
          studentEmail: demo.profile.email,
        });
      }
    }

    return NextResponse.json({ ok: true });
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  const orderId = z.string().uuid().safeParse(body.orderId);
  if (!user || !orderId.success) {
    return NextResponse.json({ error: "Orden simulada no disponible." }, { status: 403 });
  }
  const [order] = await db.select({ id: orders.id }).from(orders)
    .where(and(eq(orders.id, orderId.data), eq(orders.userId, user.id),
      eq(orders.paymentMethod, "MERCADOPAGO"), eq(orders.mpPreferenceId, `MOCK-${orderId.data}`))).limit(1);
  if (!order) return NextResponse.json({ error: "Orden simulada no disponible." }, { status: 403 });

  const { fulfillApprovedOrderTransaction } = await import(
    "@/server/services/booking-engine"
  );
  await fulfillApprovedOrderTransaction({
    orderId: order.id,
    mpPaymentId: `SANDBOX-${order.id}`,
    simulateFixedEnrollment: true,
  });

  return NextResponse.json({ ok: true });
}