"use server";

import { canShowCatalogFixtures, integrationMode, schedulerMode } from "@/lib/integration-env";

import { TZDate } from "@date-fns/tz";
import { and, eq, gt, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import {
  addonVouchers,
  checkoutAddons,
  discountCoupons,
  fixedSubscriptions,
  orders,
  orderItems,
} from "@/db/schema";
import { fetchMpPaymentById, updateMpPreapprovalCardToken } from "@/lib/mercadopago";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AR_TIMEZONE, computeNextFixedSubscriptionWindow } from "@/lib/timezone";
import { getDemoState } from "@/server/demo/local-demo-store";
import { isDatabaseConfigured } from "@/server/queries/public-site";
import { fulfillApprovedOrderTransaction } from "@/server/services/booking-engine";
import { cancelFixedSubscriptionByUser } from "@/server/services/fixed-subscriptions-engine";
import { runAllDailyJobsBundle, runUpcomingClassRemindersJob } from "@/server/services/automation-jobs";
import { requireAdminOrStaff } from "./admin-guard";

// 1. GESTIÓN DE EXTRAS / UPSELLS DEL CHECKOUT (ALIANZAS SPA)
const addonFormSchema = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(3, "Ingresá el título del servicio."),
  subtitle: z.string().trim().optional(),
  description: z.string().trim().min(10, "Ingresá la descripción."),
  conditionsText: z.string().trim().min(5, "Detallá las condiciones de canje."),
  imageUrl: z.string().trim().optional(),
  priceArs: z.coerce.number().int().positive("El precio debe ser mayor a $0."),
  partnerName: z.string().trim().min(2, "Ingresá el nombre del Spa / Aliado."),
  partnerNotifyEmail: z.string().email().optional().or(z.literal("")),
  partnerNotifyWhatsapp: z.string().trim().optional(),
  voucherValidityDays: z.coerce.number().int().min(7).max(365).default(45),
});

export async function saveCheckoutAddonAction(rawInput: unknown) {
  try {
    const data = addonFormSchema.parse(rawInput);

    if (!isDatabaseConfigured()) {
      const demo = getDemoState();
      const previous = data.id ? demo.addons.find((addon) => addon.id === data.id) : undefined;
      if (data.id && !previous) throw new Error("El extra ya no existe.");
      const addon = {
        id: previous?.id ?? `addon-${Date.now()}`,
        title: data.title,
        subtitle: data.subtitle ?? "Alianza Bienestar",
        description: data.description,
        conditionsText: data.conditionsText,
        imageUrl:
          data.imageUrl ||
          "https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?auto=format&fit=crop&w=600&q=80",
        priceArs: data.priceArs,
        partnerName: data.partnerName,
        partnerNotifyEmail: data.partnerNotifyEmail || "pilatesclubb@gmail.com",
        partnerNotifyWhatsapp: data.partnerNotifyWhatsapp || "+5491141811763",
        voucherValidityDays: data.voucherValidityDays,
        maxQtyPerOrder: previous?.maxQtyPerOrder ?? 2,
        isActive: previous?.isActive ?? true,
        sortOrder: previous?.sortOrder ?? demo.addons.length + 1,
      };
      if (previous) Object.assign(previous, addon);
      else demo.addons.unshift(addon);
      revalidatePath("/reservar");
      revalidatePath("/admin/comercial");
      return { ok: true as const };
    }

    await requireAdminOrStaff();
    const values = {
      title: data.title,
      subtitle: data.subtitle || null,
      description: data.description,
      conditionsText: data.conditionsText,
      imageUrl: data.imageUrl || null,
      priceArs: data.priceArs,
      partnerName: data.partnerName,
      partnerNotifyEmail: data.partnerNotifyEmail || null,
      partnerNotifyWhatsapp: data.partnerNotifyWhatsapp || null,
      voucherValidityDays: data.voucherValidityDays,
    };
    if (data.id) {
      await db.transaction(async (tx) => {
        const [previous] = await tx.select().from(checkoutAddons).where(eq(checkoutAddons.id, data.id!)).for("update");
        if (!previous) throw new Error("El extra ya no existe.");
        const snapshot = {
          conditionsText: previous.conditionsText, partnerName: previous.partnerName,
          voucherValidityDays: previous.voucherValidityDays,
        };
        await tx.update(orderItems)
          .set({ metadata: sql`${orderItems.metadata} || ${JSON.stringify(snapshot)}::jsonb` })
          .where(and(eq(orderItems.referenceId, previous.id), eq(orderItems.itemType, "CHECKOUT_ADDON"),
            sql`NOT (${orderItems.metadata} ? 'conditionsText')`));
        await tx.update(checkoutAddons).set({
          ...values,
          subtitle: data.subtitle === undefined ? previous.subtitle : values.subtitle,
          partnerNotifyWhatsapp: data.partnerNotifyWhatsapp === undefined ? previous.partnerNotifyWhatsapp : values.partnerNotifyWhatsapp,
        }).where(eq(checkoutAddons.id, previous.id));
      });
    } else {
      await db.insert(checkoutAddons).values({ ...values, maxQtyPerOrder: 2, isActive: true });
    }

    revalidatePath("/reservar");
    revalidatePath("/admin/comercial");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Error al guardar el extra.",
    };
  }
}

export async function toggleCheckoutAddonActiveAction(
  id: string,
  isActive: boolean
) {
  try {
    if (!isDatabaseConfigured()) {
      const demo = getDemoState();
      const target = demo.addons.find((a) => a.id === id);
      if (target) target.isActive = isActive;
      revalidatePath("/reservar");
      revalidatePath("/admin/comercial");
      return { ok: true as const };
    }

    await requireAdminOrStaff();
    await db
      .update(checkoutAddons)
      .set({ isActive })
      .where(eq(checkoutAddons.id, id));
    revalidatePath("/reservar");
    revalidatePath("/admin/comercial");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Error al actualizar el extra.",
    };
  }
}

// 2. GESTIÓN DE CUPONES DE DESCUENTO
const couponSchema = z.object({
  code: z.string().trim().min(3).max(30),
  discountType: z.enum(["PERCENTAGE", "FIXED_ARS"]),
  discountValue: z.coerce.number().int().positive(),
  minOrderArs: z.coerce.number().int().min(0).default(0),
  maxUsesTotal: z.coerce.number().int().positive().optional(),
  validFromDate: z.string().date().optional(),
  validUntilDate: z.string().date().optional(),
});

export async function saveDiscountCouponAction(rawInput: unknown) {
  try {
    const data = couponSchema.parse(rawInput);
    const upperCode = data.code.toUpperCase().replace(/\s+/g, "");
    const now = new Date();
    const argentinaDate = (date: string, endOfDay: boolean) => {
      const [year, month, day] = date.split("-").map(Number);
      return new Date(new TZDate(year, month - 1, day, endOfDay ? 23 : 0,
        endOfDay ? 59 : 0, endOfDay ? 59 : 0, endOfDay ? 999 : 0, AR_TIMEZONE).getTime());
    };
    const validFrom = data.validFromDate ? argentinaDate(data.validFromDate, false) : now;
    const validUntil = data.validUntilDate ? argentinaDate(data.validUntilDate, true) : null;
    if (validUntil && validUntil < validFrom) throw new Error("La fecha de fin debe ser igual o posterior al inicio.");


    if (!isDatabaseConfigured()) {
      const demo = getDemoState();
      demo.coupons.unshift({
        id: `coup-${Date.now()}`,
        code: upperCode,
        discountType: data.discountType,
        discountValue: data.discountValue,
        appliesTo: "ALL",
        minOrderArs: data.minOrderArs,
        validFrom,
        validUntil: validUntil ?? new Date(now.getTime() + 60 * 86400000),
        maxUsesTotal: data.maxUsesTotal ?? 100,
        maxUsesPerUser: 1,
        usesCount: 0,
        isActive: true,
      });
      revalidatePath("/admin/comercial");
      return { ok: true as const };
    }

    await requireAdminOrStaff();
    await db.insert(discountCoupons).values({
      code: upperCode,
      discountType: data.discountType,
      discountValue: data.discountValue,
      appliesTo: "ALL",
      minOrderArs: data.minOrderArs,
      validFrom,
      validUntil,
      maxUsesTotal: data.maxUsesTotal ?? null,
      isActive: true,
    });

    revalidatePath("/admin/comercial");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "No se pudo crear el cupón.",
    };
  }
}

export async function toggleCouponActiveAction(id: string, isActive: boolean) {
  try {
    if (!isDatabaseConfigured()) {
      const demo = getDemoState();
      const c = demo.coupons.find((item) => item.id === id);
      if (c) c.isActive = isActive;
      revalidatePath("/admin/comercial");
      return { ok: true as const };
    }

    await requireAdminOrStaff();
    await db
      .update(discountCoupons)
      .set({ isActive })
      .where(eq(discountCoupons.id, id));
    revalidatePath("/admin/comercial");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Error al actualizar cupón.",
    };
  }
}

// 3. CANJE DE VOUCHERS SPA & APROBACIÓN DE TRANSFERENCIAS EN OPERACIÓN DIARIA
export async function markVoucherRedeemedAction(voucherId: string) {
  try {
    if (!isDatabaseConfigured() && canShowCatalogFixtures()) {
      const demo = getDemoState();
      const v = demo.vouchers.find((item) => item.id === voucherId);
      if (!v || v.status !== "ISSUED" || v.expiresAt <= new Date()) {
        return { ok: false as const, error: "Este voucher ya no está disponible para canje." };
      }
      v.status = "REDEEMED";
      v.redeemedAt = new Date();
      revalidatePath("/admin/operacion");
      revalidatePath("/mi-cuenta");
      return { ok: true as const };
    }

    await requireAdminOrStaff();
    const now = new Date();
    const [redeemed] = await db.update(addonVouchers)
      .set({ status: "REDEEMED", redeemedAt: now })
      .where(and(eq(addonVouchers.id, voucherId), eq(addonVouchers.status, "ISSUED"), gt(addonVouchers.expiresAt, now)))
      .returning({ id: addonVouchers.id });
    if (!redeemed) return { ok: false as const, error: "Este voucher ya no está disponible para canje." };

    revalidatePath("/admin/operacion");
    revalidatePath("/mi-cuenta");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "No se pudo marcar el voucher.",
    };
  }
}

export async function approveBankTransferOrderAction(orderId: string) {
  try {
    if (!isDatabaseConfigured()) {
      const demo = getDemoState();
      const ord = demo.orders.find((o) => o.id === orderId);
      if (!ord || ord.paymentMethod !== "BANK_TRANSFER" ||
          !["UNDER_REVIEW", "APPROVED"].includes(ord.paymentStatus)) {
        return { ok: false as const, error: "Solo podés aprobar una transferencia informada y en revisión." };
      }
      if (ord.paymentStatus === "UNDER_REVIEW") {
        ord.paymentStatus = "APPROVED";
        ord.paidAt = new Date();
      }
      revalidatePath("/admin/operacion");
      revalidatePath("/mi-cuenta");
      return { ok: true as const };
    }

    await requireAdminOrStaff();
    await fulfillApprovedOrderTransaction({
      orderId,
      mpPaymentId: `TRANSFER-APPROVED-${orderId}`,
      bankTransferApproval: true,
    });

    revalidatePath("/admin/operacion");
    revalidatePath("/mi-cuenta");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Error al aprobar transferencia.",
    };
  }
}

export async function rejectBankTransferOrderAction(orderId: string) {
  try {
    if (!isDatabaseConfigured()) {
      const order = getDemoState().orders.find((item) => item.id === orderId);
      if (order?.paymentMethod !== "BANK_TRANSFER" ||
          !["UNDER_REVIEW", "TRANSFER_REJECTED"].includes(order.paymentStatus)) {
        return { ok: false as const, error: "Solo podés rechazar una transferencia en revisión." };
      }
      order.paymentStatus = "TRANSFER_REJECTED";
    } else {
      await requireAdminOrStaff();
      const id = z.string().uuid().parse(orderId);
      const transfer = and(eq(orders.id, id), eq(orders.paymentMethod, "BANK_TRANSFER"));
      const [rejected] = await db.update(orders).set({ paymentStatus: "TRANSFER_REJECTED" })
        .where(and(transfer, eq(orders.paymentStatus, "UNDER_REVIEW"))).returning({ id: orders.id });
      if (!rejected) {
        const [existing] = await db.select({ status: orders.paymentStatus }).from(orders).where(transfer);
        if (existing?.status !== "TRANSFER_REJECTED") {
          return { ok: false as const, error: "Solo podés rechazar una transferencia en revisión." };
        }
      }
    }

    revalidatePath("/admin/operacion");
    revalidatePath("/mi-cuenta");
    return { ok: true as const };
  } catch {
    return { ok: false as const, error: "No se pudo rechazar la transferencia." };
  }
}

// 4. ACCIONES DE HORARIO FIJO (BAJA VOLUNTARIA, CAMBIO DE TARJETA Y SIMULACIONES SANDBOX -10D)
export async function cancelMyFixedSubscriptionAction(subscriptionId: string) {
  try {
    if (!isDatabaseConfigured()) {
      const demo = getDemoState();
      if (demo.fixedSubscription) {
        demo.fixedSubscription.status = "CANCEL_SCHEDULED";
        demo.fixedSubscription.cancelRequestedAt = new Date();
      }
      revalidatePath("/mi-cuenta");
      revalidatePath("/admin/automatizaciones");
      return { ok: true as const };
    }

    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { ok: false as const, error: "Sesión expirada." };

    await cancelFixedSubscriptionByUser({
      userId: user.id,
      subscriptionId,
    });

    revalidatePath("/mi-cuenta");
    revalidatePath("/reservar");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "No se pudo procesar la baja.",
    };
  }
}

export async function updateMySubscriptionCardAction(params: {
  subscriptionId: string;
  cardTokenOrLastFour: string;
}) {
  try {
    if (!isDatabaseConfigured()) {
      const demo = getDemoState();
      if (demo.fixedSubscription) {
        demo.fixedSubscription.cardLastFour = params.cardTokenOrLastFour
          .replace(/\D/g, "")
          .slice(-4)
          .padStart(4, "8");
      }
      revalidatePath("/mi-cuenta");
      return { ok: true as const };
    }

    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { ok: false as const, error: "Sesión expirada." };

    const [sub] = await db
      .select()
      .from(fixedSubscriptions)
      .where(eq(fixedSubscriptions.id, params.subscriptionId));

    if (!sub || sub.userId !== user.id) {
      return { ok: false as const, error: "Suscripción no encontrada." };
    }

    if (!sub.mpPreapprovalId) {
      return { ok: false as const, error: "Esta suscripción todavía no tiene un mandato de débito." };
    }
    await updateMpPreapprovalCardToken({
      preapprovalId: sub.mpPreapprovalId,
      cardTokenId: params.cardTokenOrLastFour,
    });

    revalidatePath("/mi-cuenta");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "No se pudo actualizar el medio de pago.",
    };
  }
}

/**
 * Simulador interactivo para verificar en vivo en Desarrollo Local todas las transiciones
 * de la máquina de estados del débito anticipado (-10 días) y disparadores de cron.
 */
export async function simulateSubscriptionLifecycleEventAction(
  eventType:
    | "RENEW_DAY_MINUS_10_OK"
    | "PAYMENT_REJECTED_GRACE"
    | "CYCLE_END_CUTOFF"
    | "RUN_ALL_CRONS"
) {
  try {
    if (eventType === "RUN_ALL_CRONS") {
      if (schedulerMode() !== "manual") {
        return { ok: false as const, error: "El disparador manual está deshabilitado." };
      }
      await requireAdminOrStaff();
      await runAllDailyJobsBundle();
      await runUpcomingClassRemindersJob();
      revalidatePath("/admin/automatizaciones");
      revalidatePath("/mi-cuenta");
      return {
        ok: true as const,
        message:
          "Cron jobs ejecutados: avisos de vencimiento (-7d/-3d), pre-aviso de débito (-48h) y recordatorios de clase enviados.",
      };
    }

    if (integrationMode("MP") !== "mock") {
      return { ok: false as const, error: "La simulación de abonos está deshabilitada." };
    }

    if (!isDatabaseConfigured()) {
      const demo = getDemoState();
      const sub = demo.fixedSubscription;
      if (!sub) {
        return {
          ok: false as const,
          error: "Primero activá un Horario Fijo desde 'Mi Cuenta -> Mi horario fijo'.",
        };
      }

      if (eventType === "RENEW_DAY_MINUS_10_OK") {
        const nextWin = computeNextFixedSubscriptionWindow({
          currentPeriodEndUtc: sub.currentServiceEnd,
          anchorDayOfMonth: sub.anchorDayOfMonth,
          billingLeadDays: sub.billingLeadDays,
        });
        const afterNext = computeNextFixedSubscriptionWindow({
          currentPeriodEndUtc: nextWin.nextServiceEndUtc,
          anchorDayOfMonth: sub.anchorDayOfMonth,
          billingLeadDays: sub.billingLeadDays,
        });
        sub.currentServiceEnd = nextWin.nextServiceEndUtc;
        sub.nextBillingDate = afterNext.scheduledBillingAtUtc;
        sub.status = "ACTIVE";
        sub.cycleNumber += 1;

        demo.ledger.unshift({
          id: `demo-ren-${Date.now()}`,
          createdAt: new Date(),
          movementType: "SUBSCRIPTION_RENEWAL_CREDIT",
          packName: sub.packName,
          delta: 8,
          balanceAfter: 8,
          notes: `Renovación anticipada (-10d) Ciclo #${sub.cycleNumber} aprobada`,
        });

        revalidatePath("/mi-cuenta");
        revalidatePath("/admin/automatizaciones");
        return {
          ok: true as const,
          message: `Cobro anticipado (-10d) aprobado: ciclo extendido y próximo débito programado 10 días antes del nuevo vencimiento.`,
        };
      }

      if (eventType === "PAYMENT_REJECTED_GRACE") {
        sub.status = "PAST_DUE_GRACE";
        revalidatePath("/mi-cuenta");
        revalidatePath("/admin/automatizaciones");
        return {
          ok: true as const,
          message:
            "Simulado rechazo de tarjeta en Día -10: pasó a PAST_DUE_GRACE conservando su cama hasta el último día pago.",
        };
      }

      if (eventType === "CYCLE_END_CUTOFF") {
        sub.status =
          sub.status === "CANCEL_SCHEDULED" ? "CANCELLED" : "EXPIRED_UNPAID";
        revalidatePath("/mi-cuenta");
        revalidatePath("/admin/automatizaciones");
        return {
          ok: true as const,
          message:
            "Corte de fin de ciclo ejecutado: mandato cancelado en MP y cupo fijo liberado automáticamente para el mes siguiente.",
        };
      }
    }

    return { ok: true as const, message: "Evento procesado." };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Error en simulación.",
    };
  }
}
export async function reconcileReviewedPaymentRefundAction(orderId: string) {
  try {
    await requireAdminOrStaff();
    const id = z.string().uuid().parse(orderId);
    const [order] = await db.select().from(orders).where(eq(orders.id, id));
    if (order?.paymentStatus === "REFUNDED") return { ok: true as const };
    if (!order?.mpPaymentId ||
        !["COUPON_PAYMENT_REVIEW", "FIXED_PAYMENT_REVIEW"].includes(order.paymentStatus)) {
      return { ok: false as const, error: "No hay un pago pendiente de revisión." };
    }

    const payment = await fetchMpPaymentById(order.mpPaymentId);
    if (String(payment.id) !== order.mpPaymentId ||
        (order.paymentStatus === "COUPON_PAYMENT_REVIEW" && payment.external_reference !== id) ||
        payment.status !== "refunded" || payment.currency_id !== "ARS" ||
        Math.round(Number(payment.transaction_amount) * 100) !== order.totalArs * 100) {
      return { ok: false as const, error: "Mercado Pago todavía no confirma una devolución total." };
    }

    await db.update(orders).set({ paymentStatus: "REFUNDED" }).where(
      and(eq(orders.id, id), eq(orders.paymentStatus, order.paymentStatus)),
    );
    revalidatePath("/admin/operacion");
    revalidatePath("/mi-cuenta");
    return { ok: true as const };
  } catch {
    return { ok: false as const, error: "No se pudo verificar la devolución. Intentá nuevamente." };
  }
}
