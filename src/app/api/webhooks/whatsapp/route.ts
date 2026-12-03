import { recordWhatsAppDelivery } from "@/server/services/notifications";
import { integrationMode, isStaging, providerSetting } from "@/lib/integration-env";
import { createHmac, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { users, webhookEvents } from "@/db/schema";
import { z } from "zod";
import { isDatabaseConfigured } from "@/server/queries/public-site";

function isValidMetaSignature(
  rawBody: string,
  signature: string | null,
  appSecret: string
): boolean {
  if (!signature || !appSecret) return false;

  const suppliedHex = signature.startsWith("sha256=")
    ? signature.slice("sha256=".length)
    : "";

  if (!/^[a-f0-9]{64}$/i.test(suppliedHex)) return false;

  const expected = createHmac("sha256", appSecret)
    .update(rawBody, "utf8")
    .digest();
  const supplied = Buffer.from(suppliedHex, "hex");

  return (
    supplied.length === expected.length &&
    timingSafeEqual(supplied, expected)
  );
}

/**
 * GET: Verificación del Webhook en Meta Business Manager (hub.challenge).
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");
  const verifyToken = providerSetting("WHATSAPP", "WHATSAPP_VERIFY_TOKEN");

  if (mode === "subscribe" && verifyToken && token === verifyToken) {
    return new Response(challenge ?? "", { status: 200 });
  }

  return NextResponse.json({ error: "Verification failed" }, { status: 403 });
}

const optOutMessage = z.object({
  id: z.string().min(1).max(512),
  from: z.string().regex(/^[1-9][0-9]{6,14}$/),
  text: z.object({ body: z.string().trim().toUpperCase().pipe(z.enum(["BAJA", "STOP", "CANCELAR AVISOS"])) }),
});

const webhookPayload = z.object({
  entry: z.array(z.object({
    changes: z.array(z.object({
      value: z.object({
        messages: z.array(z.unknown()).optional(),
        statuses: z.array(z.object({ id: z.string().min(1), status: z.string() })).optional(),
      }).optional(),
    })).optional(),
  })).optional(),
});

/**
 * POST: Recepción de mensajes entrantes y baja de notificaciones solicitada por la alumna.
 * En producción se valida X-Hub-Signature-256 antes de interpretar el payload.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  const signatureValid = isValidMetaSignature(
    rawBody,
    request.headers.get("x-hub-signature-256"),
    (isStaging() && integrationMode("WHATSAPP") === "mock"
      ? process.env.PILATES_STAGING_WHATSAPP_APP_SECRET
      : providerSetting("WHATSAPP", "WHATSAPP_APP_SECRET")) ?? ""
  );

  if (!signatureValid) {
    return NextResponse.json(
      { error: "Invalid WhatsApp webhook signature" },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }
  const parsed = webhookPayload.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid WhatsApp payload" }, { status: 400 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Webhook de WhatsApp sin base configurada." }, { status: 503 });
  }

  try {
    for (const entry of parsed.data.entry ?? []) {
      for (const change of entry.changes ?? []) {
        for (const receipt of change.value?.statuses ?? []) {
          if (receipt.status === "delivered" || receipt.status === "read") {
            await recordWhatsAppDelivery(receipt.id, "DELIVERED");
          } else if (receipt.status === "failed") {
            await recordWhatsAppDelivery(receipt.id, "DELIVERY_FAILED");
          }
        }
        for (const message of change.value?.messages ?? []) {
          const optOut = optOutMessage.safeParse(message);
          if (!optOut.success) continue;
          const { id, from, text } = optOut.data;

          await db.transaction(async (tx) => {
            const [event] = await tx.insert(webhookEvents).values({
              provider: "WHATSAPP",
              externalEventId: `whatsapp:opt-out:${id}`,
              eventTopic: "WHATSAPP_OPT_OUT",
              resourceId: id,
              signatureValid: true,
              payload: { command: text.body },
              status: "PROCESSING",
            }).onConflictDoNothing({ target: webhookEvents.externalEventId })
              .returning({ id: webhookEvents.id });
            if (!event) return;

            const affected = await tx.update(users)
              .set({ whatsappOptIn: false, whatsappOptInAt: null })
              .where(and(eq(users.phoneE164, `+${from}`), eq(users.whatsappOptIn, true)))
              .returning({ id: users.id });
            await tx.update(webhookEvents).set({
              status: "PROCESSED",
              payload: { command: text.body, affectedUserIds: affected.map((user) => user.id) },
            }).where(eq(webhookEvents.id, event.id));
          });
        }
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Error procesando webhook WhatsApp:", err);
    return NextResponse.json(
      { error: "WhatsApp webhook processing failed" },
      { status: 500 }
    );
  }
}
