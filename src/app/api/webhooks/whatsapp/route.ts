import { providerSetting } from "@/lib/integration-env";
import { createHmac, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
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

/**
 * POST: Recepción de mensajes entrantes y baja de notificaciones solicitada por la alumna.
 * En producción se valida X-Hub-Signature-256 antes de interpretar el payload.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  const signatureValid = isValidMetaSignature(
    rawBody,
    request.headers.get("x-hub-signature-256"),
    providerSetting("WHATSAPP", "WHATSAPP_APP_SECRET") ?? ""
  );

  if (!signatureValid) {
    return NextResponse.json(
      { error: "Invalid WhatsApp webhook signature" },
      { status: 401 }
    );
  }

  let payload: {
    entry?: Array<{
      changes?: Array<{
        value?: {
          messages?: Array<{
            from?: string;
            text?: { body?: string };
          }>;
        };
      }>;
    }>;
  };

  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Webhook de WhatsApp sin base configurada." }, { status: 503 });
  }

  try {
    for (const entry of payload?.entry ?? []) {
      for (const change of entry?.changes ?? []) {
        for (const msg of change?.value?.messages ?? []) {
          const fromDigits = String(msg?.from ?? "");
          const textBody = String(msg?.text?.body ?? "")
            .trim()
            .toUpperCase();

          if (
            fromDigits &&
            ["BAJA", "STOP", "CANCELAR AVISOS"].includes(textBody)
          ) {
            await db
              .update(users)
              .set({ whatsappOptIn: false, whatsappOptInAt: null })
              .where(eq(users.phoneE164, `+${fromDigits}`));
          }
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
