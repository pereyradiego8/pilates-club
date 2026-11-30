import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { isDatabaseConfigured } from "@/server/queries/public-site";

/**
 * GET: Verificación oficial del Webhook en Meta Business Manager (hub.challenge)
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  if (mode === "subscribe" && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    return new Response(challenge ?? "", { status: 200 });
  }
  return NextResponse.json({ error: "Verification failed" }, { status: 403 });
}

/**
 * POST: Recepción de mensajes entrantes (Opt-out automático si la alumna envía "BAJA" o "STOP")
 */
export async function POST(request: Request) {
  try {
    const payload = await request.json();
    if (!isDatabaseConfigured()) {
      return NextResponse.json({ ok: true });
    }

    const entries = payload?.entry ?? [];
    for (const entry of entries) {
      for (const change of entry?.changes ?? []) {
        const messages = change?.value?.messages ?? [];
        for (const msg of messages) {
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
              .set({ whatsappOptIn: false })
              .where(eq(users.phoneE164, `+${fromDigits}`));
          }
        }
      }
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true });
  }
}