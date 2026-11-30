import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { fixedSubscriptions, users, webhookEvents } from "@/db/schema";
import {
  fetchMpAuthorizedPayment,
  fetchMpPaymentById,
  verifyMercadoPagoWebhookSignature,
} from "@/lib/mercadopago";
import { fulfillApprovedOrderTransaction } from "@/server/services/booking-engine";
import { activateOrRenewFixedSubscriptionTx } from "@/server/services/fixed-subscriptions-engine";
import { sendPackPurchaseWithSixHourPolicy } from "@/server/services/notifications";

export async function POST(request: Request) {
  try {
    const url = new URL(request.url);
    const rawBody = await request.json();

    const topic = String(
      rawBody.type ?? rawBody.topic ?? url.searchParams.get("type") ?? "unknown"
    );
    const dataId = String(
      rawBody?.data?.id ?? url.searchParams.get("data.id") ?? ""
    );

    if (!dataId) {
      return NextResponse.json({ received: true }, { status: 200 });
    }

    const xSignature = request.headers.get("x-signature");
    const xRequestId = request.headers.get("x-request-id");
    const secret = process.env.MP_WEBHOOK_SECRET ?? "";

    const signatureValid = verifyMercadoPagoWebhookSignature({
      xSignature,
      xRequestId,
      dataId,
      secret,
    });

    if (process.env.NODE_ENV === "production" && !signatureValid) {
      return NextResponse.json(
        { error: "Invalid webhook signature" },
        { status: 401 }
      );
    }

    const externalEventId = `${topic}:${dataId}:${rawBody.action ?? "event"}`;

    const insertedEvent = await db
      .insert(webhookEvents)
      .values({
        provider: "MERCADOPAGO",
        externalEventId,
        eventTopic: topic,
        resourceId: dataId,
        signatureValid,
        payload: rawBody,
        status: "PROCESSED",
      })
      .onConflictDoNothing()
      .returning();

    if (insertedEvent.length === 0) {
      return NextResponse.json({ duplicate: true }, { status: 200 });
    }

    // 1. Pago de Orden Checkout Pro (Packs, Clases sueltas, Extras Spa, Ciclo 1)
    if (topic === "payment") {
      const mpPayment = await fetchMpPaymentById(dataId);
      if (mpPayment.status === "approved" && mpPayment.external_reference) {
        await fulfillApprovedOrderTransaction({
          orderId: mpPayment.external_reference,
          mpPaymentId: String(mpPayment.id),
        });
      }
    }

    // 2. Cobro automático anticipado (-10 días) de Suscripción Horario Fijo
    if (
      topic === "subscription_authorized_payment" ||
      topic === "authorized_payment"
    ) {
      const authPayment = await fetchMpAuthorizedPayment(dataId);
      const [sub] = await db
        .select()
        .from(fixedSubscriptions)
        .where(eq(fixedSubscriptions.mpPreapprovalId, authPayment.preapproval_id));

      if (sub) {
        const payStatus = authPayment.payment?.status ?? authPayment.status;
        if (payStatus === "approved" || payStatus === "processed") {
          const renewed = await db.transaction(async (tx) => {
            return await activateOrRenewFixedSubscriptionTx(tx, {
              subscriptionId: sub.id,
              mpPaymentId: String(authPayment.payment?.id ?? authPayment.id),
            });
          });

          const [student] = await db
            .select()
            .from(users)
            .where(eq(users.id, sub.userId));

          if (student) {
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
            .where(eq(fixedSubscriptions.id, sub.id));
        }
      }
    }

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (err) {
    console.error("Error procesando webhook MercadoPago:", err);
    return NextResponse.json(
      { error: "Webhook processing error" },
      { status: 500 }
    );
  }
}