import { providerSetting } from "@/lib/integration-env";
import { isDatabaseConfigured } from "@/server/queries/public-site";
import { NextResponse } from "next/server";
import { and, eq, inArray, lt, or } from "drizzle-orm";
import { db } from "@/db";
import {
  fixedSubscriptions,
  orders,
  orderItems,
  users,
  webhookEvents,
} from "@/db/schema";
import {
  fetchMpAuthorizedPayment,
  hasRealMercadoPagoToken,
  fetchMpPaymentById,
  getMpMandate,
  verifyMercadoPagoWebhookSignature,
} from "@/lib/mercadopago";
import { fulfillApprovedOrderTransaction } from "@/server/services/booking-engine";
import { activateOrRenewFixedSubscriptionTx, FixedPaymentNeedsReconciliation } from "@/server/services/fixed-subscriptions-engine";
import { sendPackPurchaseWithSixHourPolicy } from "@/server/services/notifications";

const STALE_PROCESSING_WINDOW_MS = 10 * 60 * 1000;

export async function POST(request: Request) {
  const secret = providerSetting("MP", "MP_WEBHOOK_SECRET");
  if (!secret || !hasRealMercadoPagoToken() || !isDatabaseConfigured()) {
    return NextResponse.json({ error: "Webhook de Mercado Pago no disponible." }, { status: 503 });
  }
  let claimedWebhookEventId: string | null = null;

  try {
    const url = new URL(request.url);
    const rawBodyText = await request.text();

    let rawBody: Record<string, unknown>;
    try {
      rawBody = JSON.parse(rawBodyText) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
    }

    const data = rawBody.data as { id?: string | number } | undefined;
    const topic = String(
      rawBody.type ?? rawBody.topic ?? url.searchParams.get("type") ?? "unknown"
    );
    const dataId = String(data?.id ?? url.searchParams.get("data.id") ?? "");

    if (!dataId) {
      return NextResponse.json({ received: true }, { status: 200 });
    }

    const xSignature = request.headers.get("x-signature");
    const xRequestId = request.headers.get("x-request-id");


    const signatureValid = verifyMercadoPagoWebhookSignature({
      xSignature,
      xRequestId,
      dataId,
      secret,
    });

    if (!signatureValid) {
      return NextResponse.json(
        { error: "Invalid webhook signature" },
        { status: 401 }
      );
    }

    const action = String(rawBody.action ?? "event");
    const notificationId = rawBody.id;
    const resourceEvent = `${topic}:${dataId}:${action}`;
    const externalEventId = typeof notificationId === "number" || typeof notificationId === "string"
      ? `${resourceEvent}:${notificationId}` : resourceEvent;
    const now = new Date();
    const staleBefore = new Date(now.getTime() - STALE_PROCESSING_WINDOW_MS);

    // Primero se reclama el evento como PROCESSING. Nunca se lo marca PROCESSED
    // antes de completar la acreditación: así los fallos pueden reintentarse.
    const insertedEvent = await db
      .insert(webhookEvents)
      .values({
        provider: "MERCADOPAGO",
        externalEventId,
        eventTopic: topic,
        resourceId: dataId,
        signatureValid,
        payload: rawBody,
        status: "PROCESSING",
        processedAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: webhookEvents.id });

    if (insertedEvent.length > 0) {
      claimedWebhookEventId = insertedEvent[0].id;
    } else {
      const [existingEvent] = await db
        .select({
          id: webhookEvents.id,
          status: webhookEvents.status,
        })
        .from(webhookEvents)
        .where(eq(webhookEvents.externalEventId, externalEventId))
        .limit(1);

      if (!existingEvent) {
        throw new Error("No se pudo recuperar el registro del webhook.");
      }

      if (existingEvent.status === "PROCESSED") {
        // Antes de esta corrección los eventos se marcaban PROCESSED antes
        // de acreditar la orden. Recupera esos casos si MP confirma el pago
        // pero la orden local todavía figura pendiente.
        let needsLegacyRecovery = ["subscription_authorized_payment", "authorized_payment", "subscription_preapproval", "preapproval"].includes(topic);
        if (topic === "payment") {
          const previousPayment = await fetchMpPaymentById(dataId);
          if (
            previousPayment.status === "approved" &&
            previousPayment.external_reference
          ) {
            const [relatedOrder] = await db
              .select({ paymentStatus: orders.paymentStatus })
              .from(orders)
              .where(eq(orders.id, previousPayment.external_reference))
              .limit(1);
            needsLegacyRecovery =
              relatedOrder?.paymentStatus === "PENDING";
          }
        }

        if (!needsLegacyRecovery) {
          return NextResponse.json({ duplicate: true }, { status: 200 });
        }

        const reopenedEvent = await db
          .update(webhookEvents)
          .set({
            status: "PROCESSING",
            signatureValid,
            payload: rawBody,
            errorMessage: null,
            processedAt: now,
          })
          .where(
            and(
              eq(webhookEvents.id, existingEvent.id),
              eq(webhookEvents.status, "PROCESSED")
            )
          )
          .returning({ id: webhookEvents.id });

        if (reopenedEvent.length === 0) {
          return NextResponse.json(
            { received: true, processing: true },
            { status: 503 }
          );
        }

        claimedWebhookEventId = reopenedEvent[0].id;
      } else {
        // Recupera eventos fallidos o procesos abandonados hace más de diez minutos.
        // La condición se aplica en un UPDATE atómico para evitar dos workers a la vez.
        const reclaimedEvent = await db
          .update(webhookEvents)
          .set({
            status: "PROCESSING",
            signatureValid,
            payload: rawBody,
            errorMessage: null,
            processedAt: now,
          })
          .where(
            and(
              eq(webhookEvents.id, existingEvent.id),
              or(
                eq(webhookEvents.status, "FAILED"),
                and(
                  eq(webhookEvents.status, "PROCESSING"),
                  lt(webhookEvents.processedAt, staleBefore)
                )
              )
            )
          )
          .returning({ id: webhookEvents.id });

        if (reclaimedEvent.length === 0) {
          // Un 5xx hace que el proveedor pueda reintentar si el worker anterior
          // quedó interrumpido mientras el evento seguía en PROCESSING.
          return NextResponse.json(
            { received: true, processing: true },
            { status: 503 }
          );
        }

        claimedWebhookEventId = reclaimedEvent[0].id;
      }
    }

    // 1. Pago de Orden Checkout Pro (Packs, Clases, Extras y Ciclo 1).
    if (topic === "payment") {
      const mpPayment = await fetchMpPaymentById(dataId);

      if (mpPayment.status === "approved") {
        const externalReference = mpPayment.external_reference?.trim();
        if (!externalReference) {
          throw new Error("El pago aprobado no contiene external_reference.");
        }

        const [order] = await db
          .select()
          .from(orders)
          .where(eq(orders.id, externalReference))
          .limit(1);

        if (!order) {
          throw new Error("No existe una orden asociada al pago aprobado.");
        }

        if (order.paymentMethod !== "MERCADOPAGO") {
          throw new Error("El método de pago de la orden no coincide con Mercado Pago.");
        }

        if (String(mpPayment.currency_id) !== "ARS") {
          throw new Error("La moneda del pago no coincide con la orden en ARS.");
        }

        const paidAmount = Number(mpPayment.transaction_amount);
        if (
          !Number.isFinite(paidAmount) ||
          Math.round(paidAmount * 100) !== Math.round(order.totalArs * 100)
        ) {
          throw new Error("El importe aprobado no coincide con el total de la orden.");
        }

        if (
          order.paymentStatus !== "PENDING" &&
          !["APPROVED", "COUPON_PAYMENT_REVIEW", "REFUNDED"].includes(order.paymentStatus)
        ) {
          throw new Error("La orden no está en un estado habilitado para acreditación.");
        }

        if (
          order.paymentStatus !== "PENDING" &&
          order.mpPaymentId &&
          order.mpPaymentId !== String(mpPayment.id)
        ) {
          throw new Error("La orden ya fue acreditada con otro pago.");
        }

        await fulfillApprovedOrderTransaction({
          orderId: order.id,
          mpPaymentId: String(mpPayment.id),
          providerApprovedAt: mpPayment.date_approved ? new Date(mpPayment.date_approved) : new Date(),
        });
      }
    }

    // 2. Cobro automático anticipado de Suscripción Horario Fijo.
    if (
      topic === "subscription_authorized_payment" ||
      topic === "authorized_payment"
    ) {
      const authPayment = await fetchMpAuthorizedPayment(dataId);
      const [sub] = await db
        .select()
        .from(fixedSubscriptions)
        .where(eq(fixedSubscriptions.mpPreapprovalId, authPayment.preapproval_id))
        .limit(1);

      if (sub) {
        const payStatus = authPayment.payment?.status ?? authPayment.status;
        if (payStatus === "approved" || payStatus === "processed") {
          if (!authPayment.payment?.id) throw new Error("El débito todavía no tiene un pago confirmado.");
          const paymentId = String(authPayment.payment.id);
          const [recordedReview] = await db.select({ id: orders.id })
            .from(orders).innerJoin(orderItems, eq(orderItems.orderId, orders.id))
            .where(and(
              eq(orders.mpPaymentId, paymentId),
              eq(orderItems.referenceId, sub.id),
              eq(orderItems.itemType, "FIXED_SUBSCRIPTION_INIT"),
              inArray(orders.paymentStatus, ["FIXED_PAYMENT_REVIEW", "REFUNDED"]),
            )).limit(1);
          if (recordedReview) {
            await db.update(webhookEvents).set({ status: "PROCESSED", processedAt: new Date() })
              .where(eq(webhookEvents.id, claimedWebhookEventId!));
            return NextResponse.json({ duplicate: true });
          }
          const receipt = await fetchMpPaymentById(paymentId);
          if (receipt.status !== "approved" || receipt.currency_id !== "ARS" ||
              Number(receipt.transaction_amount) !== sub.recurringAmountArs) {
            throw new Error("El débito no coincide con el importe aprobado del abono.");
          }
          const renewed = await db.transaction(async (tx) => {
            try {
              return await activateOrRenewFixedSubscriptionTx(tx, {
                subscriptionId: sub.id,
                mpPaymentId: paymentId,
              });
            } catch (error) {
              if (!(error instanceof FixedPaymentNeedsReconciliation)) throw error;

              const [order] = await tx.insert(orders).values({
                userId: sub.userId,
                subtotalArs: sub.recurringAmountArs,
                totalArs: sub.recurringAmountArs,
                paymentMethod: "MERCADOPAGO",
                paymentStatus: "FIXED_PAYMENT_REVIEW",
                mpPaymentId: paymentId,
                paidAt: receipt.date_approved ? new Date(receipt.date_approved) : new Date(),
                termsVersionId: sub.termsVersionId,
                termsVersion: sub.termsVersion,
                termsAcceptedAt: sub.termsAcceptedAt,
              }).onConflictDoNothing({ target: orders.mpPaymentId }).returning({ id: orders.id });

              if (order) {
                await tx.insert(orderItems).values({
                  orderId: order.id,
                  itemType: "FIXED_SUBSCRIPTION_INIT",
                  referenceId: sub.id,
                  titleSnapshot: "Renovación de horario fijo",
                  quantity: 1,
                  unitPriceArs: sub.recurringAmountArs,
                  lineTotalArs: sub.recurringAmountArs,
                });
              }
              return null;
            }
          });

          const [student] = await db
            .select()
            .from(users)
            .where(eq(users.id, sub.userId))
            .limit(1);

          if (student && renewed) {
            await sendPackPurchaseWithSixHourPolicy({
              userId: student.id,
              fullName: student.fullName,
              email: student.email,
              phoneE164: student.phoneE164,
              whatsappOptIn: student.whatsappOptIn,
              orderId: `sub-cycle-${sub.id}-${renewed.cycleNumber}`,
              packName: `${renewed.packName} (Renovación Horario Fijo)`,
              sessionsCount: renewed.sessionsCount,
            });
          }
        } else if (payStatus === "rejected" || payStatus === "recycling") {
          await db
            .update(fixedSubscriptions)
            .set({ status: "PAST_DUE_GRACE" })
            .where(and(eq(fixedSubscriptions.id, sub.id), eq(fixedSubscriptions.status, "ACTIVE")));
        }
      }
    }

    if (topic === "subscription_preapproval" || topic === "preapproval") {
      const mandate = await getMpMandate(dataId);
      if (mandate.status === "cancelled" || mandate.status === "paused") {
        await db.update(fixedSubscriptions)
          .set({ status: "CANCEL_SCHEDULED", cancelRequestedAt: new Date() })
          .where(and(eq(fixedSubscriptions.mpPreapprovalId, mandate.id),
            inArray(fixedSubscriptions.status, ["ACTIVE", "PAST_DUE_GRACE"])));
      }
    }

    if (claimedWebhookEventId) {
      await db
        .update(webhookEvents)
        .set({
          status: "PROCESSED",
          errorMessage: null,
          processedAt: new Date(),
        })
        .where(eq(webhookEvents.id, claimedWebhookEventId));
    }

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (err) {
    if (claimedWebhookEventId) {
      try {
        await db
          .update(webhookEvents)
          .set({
            status: "FAILED",
            errorMessage:
              err instanceof Error ? err.message.slice(0, 2000) : "Unknown error",
            processedAt: new Date(),
          })
          .where(eq(webhookEvents.id, claimedWebhookEventId));
      } catch (persistError) {
        console.error("No se pudo registrar el fallo del webhook:", persistError);
      }
    }

    console.error("Error procesando webhook MercadoPago:", err);
    return NextResponse.json(
      { error: "Webhook processing error" },
      { status: 500 }
    );
  }
}
