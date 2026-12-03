import { and, asc, eq, gte, inArray, isNotNull, sql } from "drizzle-orm";
import { recoverableNotificationTemplates } from "@/lib/notification-status";
import { integrationMode, providerSetting } from "@/lib/integration-env";
import { Resend } from "resend";
import { db, type DbTransaction } from "@/db";
import { notificationLogs, users, webhookEvents } from "@/db/schema";
import { formatCurrencyARS, formatDateAR, formatTimeAR } from "@/lib/timezone";
import { getDemoState } from "@/server/demo/local-demo-store";
import { isDatabaseConfigured } from "@/server/queries/public-site";

export type NotificationTemplateKey =
  | "PACK_PURCHASE_WITH_6H_POLICY"
  | "BOOKING_CONFIRMATION_AND_VOUCHER"
  | "PARTNER_ADDON_SALE_ALERT"
  | "CLASS_REMINDER_18H"
  | "PACK_EXPIRY_WARNING"
  | "FIXED_DEBIT_48H_NOTICE"
  | "WAITLIST_SPOT_RELEASED"
  | "SUBSCRIPTION_PAYMENT_FAILED";

interface DispatchOmnichannelParams {
  userId?: string;
  recipientName: string;
  recipientEmail: string;
  recipientPhoneE164?: string | null;
  whatsappOptIn: boolean;
  requireProviderDelivery?: boolean;
  requiresOptIn: boolean; // True en recordatorios periódicos; si optIn=false salta a Email
  templateKey: NotificationTemplateKey;
  dedupKey: string;
  subject: string;
  whatsappBody: string;
  emailHtmlBody: string;
  expiresAt?: string;
}

function hasLiveWhatsAppConfig(): boolean {
  const token = providerSetting("WHATSAPP", "WHATSAPP_ACCESS_TOKEN");
  const phoneId = providerSetting("WHATSAPP", "WHATSAPP_PHONE_NUMBER_ID");
  return Boolean(
    token &&
      phoneId &&
      !token.includes("...") &&
      !phoneId.includes("...")
  );
}

function hasLiveResendConfig(): boolean {
  const key = providerSetting("EMAIL", "RESEND_API_KEY");
  return Boolean(key && !key.includes("...") && key.startsWith("re_"));
}

function wrapEditorialEmail(title: string, innerHtml: string): string {
  return `
    <div style="background:#F5F4F0;padding:32px 16px;font-family:'Helvetica Neue',Arial,sans-serif;color:#262523;">
      <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E6E3DA;border-radius:16px;padding:32px;">
        <p style="margin:0 0 8px 0;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#6E6B64;">
          Pilates Club ® · Av. Santa Fe 3138, Recoleta
        </p>
        <h1 style="margin:0 0 20px 0;font-family:Georgia,serif;font-weight:500;font-size:26px;color:#262523;">
          ${title}
        </h1>
        <div style="font-size:14px;line-height:1.65;color:#262523;">
          ${innerHtml}
        </div>
        <hr style="border:none;border-top:1px solid #E6E3DA;margin:28px 0 16px 0;" />
        <p style="margin:0;font-size:12px;color:#6E6B64;">
          WhatsApp Estudio: +54 9 11 4181-1763 · Instagram: @pilatessclub
        </p>
      </div>
    </div>
  `;
}

/**
 * Despacha por WhatsApp Business Cloud API (si corresponde por opt-in y hay teléfono)
 * con fallback garantizado a Email transaccional vía Resend, registrando `dedup_key` único.
 */
export async function dispatchOmnichannelNotification(
  params: DispatchOmnichannelParams
): Promise<{ sent: boolean; channelUsed: "WHATSAPP" | "EMAIL" | "DUPLICATE" }> {
  if (!isDatabaseConfigured()) {
    const demo = getDemoState();
    if (demo.notifications.some((n) => n.dedupKey === params.dedupKey)) {
      return { sent: false, channelUsed: "DUPLICATE" };
    }

    const canUseWhatsApp =
      Boolean(params.recipientPhoneE164) &&
      (!params.requiresOptIn || params.whatsappOptIn);

    const chosenChannel = canUseWhatsApp ? "WHATSAPP" : "EMAIL";
    demo.notifications.unshift({
      id: `demo-notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      channel: chosenChannel,
      templateKey: params.templateKey,
      dedupKey: params.dedupKey,
      recipient:
        chosenChannel === "WHATSAPP"
          ? params.recipientPhoneE164!
          : params.recipientEmail,
      previewText: params.whatsappBody,
      status: "SENT",
      sentAt: new Date(),
    });

    return { sent: true, channelUsed: chosenChannel };
  }

  if (recoverableNotificationTemplates.some((key) => key === params.templateKey)) {
    await db.insert(notificationLogs).values({
      userId: params.userId ?? null,
      channel: "EMAIL",
      templateKey: params.templateKey,
      dedupKey: params.dedupKey,
      recipient: "—",
      status: "QUEUED",
      payload: { dispatch: params, whatsappBody: params.whatsappBody, attempts: 0 },
    }).onConflictDoNothing({ target: notificationLogs.dedupKey });
    return attemptQueuedNotification(params.dedupKey);
  }

  const delivery = await deliverNotification(params);
  if (!delivery) return { sent: false, channelUsed: "EMAIL" };
  const [logged] = await db.insert(notificationLogs).values({
    userId: params.userId ?? null,
    templateKey: params.templateKey,
    dedupKey: params.dedupKey,
    ...delivery,
    status: delivery.status === "ACCEPTED" ? "SENT" : delivery.status,
    payload: { subject: params.subject, whatsappBody: params.whatsappBody },
  }).onConflictDoNothing().returning({ id: notificationLogs.id });
  return { sent: Boolean(logged), channelUsed: logged ? delivery.channel : "DUPLICATE" };
}

type Delivery = {
  channel: "WHATSAPP" | "EMAIL";
  recipient: string;
  providerMessageId?: string;
  status: "ACCEPTED" | "SIMULATED";
};

async function deliverNotification(params: DispatchOmnichannelParams): Promise<Delivery | null> {
  const whatsappMode = integrationMode("WHATSAPP");
  const emailMode = integrationMode("EMAIL");
  const whatsappRecipient = whatsappMode === "test"
    ? process.env.PILATES_TEST_WHATSAPP_TO : params.recipientPhoneE164;
  const emailRecipient = emailMode === "test" ? process.env.PILATES_TEST_EMAIL_TO : params.recipientEmail;
  const wantsWhatsApp = Boolean(params.recipientPhoneE164) &&
    (!params.requiresOptIn || params.whatsappOptIn);

  function simulate(channel: Delivery["channel"]): Delivery {
    return { channel, recipient: "fixture@pilates-staging.invalid", status: "SIMULATED" };
  }

  if (wantsWhatsApp && whatsappMode === "mock") return simulate("WHATSAPP");
  if (wantsWhatsApp && whatsappRecipient && hasLiveWhatsAppConfig()) {
    try {
      const response = await fetch(
        `https://graph.facebook.com/v21.0/${providerSetting("WHATSAPP", "WHATSAPP_PHONE_NUMBER_ID")}/messages`,
        {
          method: "POST",
          signal: AbortSignal.timeout(4_000),
          headers: {
            Authorization: `Bearer ${providerSetting("WHATSAPP", "WHATSAPP_ACCESS_TOKEN")}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: whatsappRecipient.replace(/[^0-9]/g, ""),
            type: "text",
            text: { preview_url: true, body: params.whatsappBody },
          }),
        },
      );
      if (response.ok) {
        const data = await response.json() as { messages?: Array<{ id?: string }> };
        const id = data.messages?.[0]?.id;
        if (id) return { channel: "WHATSAPP", recipient: whatsappRecipient, providerMessageId: id, status: "ACCEPTED" };
      }
    } catch {
      // El correo queda disponible como respaldo.
    }
  }

  if (emailMode === "mock") return simulate("EMAIL");
  const emailFrom = providerSetting("EMAIL", "EMAIL_FROM");
  if (!emailRecipient || !emailFrom || !hasLiveResendConfig()) return null;
  try {
    const resend = new Resend(providerSetting("EMAIL", "RESEND_API_KEY")!);
    const result = await resend.emails.send({
      from: emailFrom,
      to: emailRecipient,
      subject: params.subject,
      html: wrapEditorialEmail(params.subject, params.emailHtmlBody),
    }, { idempotencyKey: params.dedupKey });
    if (result.data?.id) {
      return { channel: "EMAIL", recipient: emailRecipient, providerMessageId: result.data.id, status: "ACCEPTED" };
    }
  } catch {
    // Un fallo de ambos canales deja el aviso disponible para reintento.
  }
  return null;
}

const queueStatuses = ["QUEUED", "RETRY_PENDING"];
const maxAttempts = 5;
type QueuePayload = { dispatch?: DispatchOmnichannelParams; whatsappBody: string; attempts: number; nextAttemptAt?: string };

function readyNotifications(now: Date) {
  return and(inArray(notificationLogs.status, queueStatuses),
    sql`coalesce(${notificationLogs.payload}->>'nextAttemptAt', '') <= ${now.toISOString()}`);
}

async function attemptQueuedNotification(dedupKey: string): Promise<{ sent: boolean; channelUsed: Delivery["channel"] | "DUPLICATE" }> {
  return db.transaction(async (tx) => {
    const now = new Date();
    const [row] = await tx.select().from(notificationLogs)
      .where(and(eq(notificationLogs.dedupKey, dedupKey), readyNotifications(now)))
      .for("update", { skipLocked: true });
    const payload = row?.payload as QueuePayload | undefined;
    if (!row || !payload?.dispatch) return { sent: false, channelUsed: "DUPLICATE" };
    const params = payload.dispatch;
    const whereId = eq(notificationLogs.id, row.id);
    const preview = { whatsappBody: payload.whatsappBody, attempts: payload.attempts };
    if (params.expiresAt && params.expiresAt <= now.toISOString()) {
      await tx.update(notificationLogs).set({ status: "EXPIRED", payload: preview, sentAt: now }).where(whereId);
      return { sent: false, channelUsed: "EMAIL" };
    }

    // El consentimiento se consulta de nuevo al reintentar un recordatorio.
    if (params.requiresOptIn && params.userId) {
      const [student] = await tx.select({ whatsappOptIn: users.whatsappOptIn, phone: users.phoneE164, email: users.email })
        .from(users).where(eq(users.id, params.userId));
      params.whatsappOptIn = student?.whatsappOptIn ?? false;
      params.recipientPhoneE164 = student?.phone;
      params.recipientEmail = student?.email ?? params.recipientEmail;
    }
    const delivery = await deliverNotification(params);
    const attempts = payload.attempts + 1;
    if (delivery) {
      const receipt = delivery.channel === "WHATSAPP" && delivery.providerMessageId
        ? await findEarlyWhatsAppReceipt(tx, delivery.providerMessageId) : undefined;
      await tx.update(notificationLogs).set({
        ...delivery, status: receipt ?? delivery.status,
        sentAt: now, payload: { ...preview, attempts },
      }).where(whereId);
      return { sent: true, channelUsed: delivery.channel };
    }

    const nextAttemptAt = new Date(now.getTime() + 15 * 60_000 * 2 ** (attempts - 1)).toISOString();
    await tx.update(notificationLogs).set({
      sentAt: now,
      status: attempts < maxAttempts ? "RETRY_PENDING" : "FAILED",
      payload: attempts < maxAttempts
        ? { ...preview, attempts, dispatch: params, nextAttemptAt }
        : { ...preview, attempts },
    }).where(whereId);
    return { sent: false, channelUsed: "EMAIL" };
  });
}

export async function runNotificationQueueJob() {
  if (!isDatabaseConfigured()) return { retried: 0, accepted: 0 };
  const due = await db.select({ key: notificationLogs.dedupKey }).from(notificationLogs)
    .where(readyNotifications(new Date())).orderBy(asc(notificationLogs.sentAt)).limit(10);
  let accepted = 0;
  for (const { key } of due) {
    if ((await attemptQueuedNotification(key)).sent) accepted++;
  }
  return { retried: due.length, accepted };
}

type WhatsAppReceipt = "DELIVERED" | "DELIVERY_FAILED";
const whatsappReceiptKey = (id: string, status: WhatsAppReceipt) => `whatsapp:receipt:${id}:${status}`;

async function lockWhatsAppReceipt(tx: DbTransaction, id: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`whatsapp:receipt:${id}`}))`);
}

async function findEarlyWhatsAppReceipt(tx: DbTransaction, id: string) {
  await lockWhatsAppReceipt(tx, id);
  const receipts = await tx.select({ status: webhookEvents.status }).from(webhookEvents)
    .where(inArray(webhookEvents.externalEventId, [
      whatsappReceiptKey(id, "DELIVERED"), whatsappReceiptKey(id, "DELIVERY_FAILED"),
    ]));
  return receipts.some((row) => row.status === "DELIVERED") ? "DELIVERED"
    : receipts.some((row) => row.status === "DELIVERY_FAILED") ? "DELIVERY_FAILED" : undefined;
}

export async function recordWhatsAppDelivery(providerId: string, status: WhatsAppReceipt) {
  await db.transaction(async (tx) => {
    await lockWhatsAppReceipt(tx, providerId);
    const [row] = await tx.select({ id: notificationLogs.id, status: notificationLogs.status, templateKey: notificationLogs.templateKey })
      .from(notificationLogs).where(and(eq(notificationLogs.channel, "WHATSAPP"),
        eq(notificationLogs.providerMessageId, providerId))).limit(1);
    if (!row) {
      // Meta puede avisar antes de que la respuesta de envío quede registrada.
      await tx.insert(webhookEvents).values({
        provider: "WHATSAPP", externalEventId: whatsappReceiptKey(providerId, status),
        eventTopic: "WHATSAPP_DELIVERY", resourceId: providerId, signatureValid: true,
        payload: {}, status,
      }).onConflictDoNothing({ target: webhookEvents.externalEventId });
      return;
    }
    if (recoverableNotificationTemplates.some((key) => key === row.templateKey) &&
        (row.status === "ACCEPTED" || (status === "DELIVERED" && row.status === "DELIVERY_FAILED"))) {
      await tx.update(notificationLogs).set({ status }).where(eq(notificationLogs.id, row.id));
    }
  });
}

export async function runEmailDeliveryChecks() {
  if (!isDatabaseConfigured() || !hasLiveResendConfig()) return;
  const now = new Date();
  const emails = await db.select({ id: notificationLogs.id, providerId: notificationLogs.providerMessageId })
    .from(notificationLogs).where(and(eq(notificationLogs.channel, "EMAIL"), eq(notificationLogs.status, "ACCEPTED"),
      isNotNull(notificationLogs.providerMessageId), gte(notificationLogs.sentAt, new Date(now.getTime() - 7 * 86_400_000))))
    .orderBy(sql`coalesce(${notificationLogs.payload}->>'lastCheckedAt', '')`, asc(notificationLogs.sentAt)).limit(5);
  const resend = new Resend(providerSetting("EMAIL", "RESEND_API_KEY")!);
  for (const email of emails) {
    if (!email.providerId) continue;
    const result = await resend.emails.get(email.providerId).catch(() => null);
    const event = result?.data?.last_event;
    const status = event && ["delivered", "opened", "clicked"].includes(event) ? "DELIVERED"
      : event && ["bounced", "canceled", "failed"].includes(event) ? "DELIVERY_FAILED" : "ACCEPTED";
    await db.update(notificationLogs).set({
      status,
      payload: sql`${notificationLogs.payload} || jsonb_build_object('lastCheckedAt', ${now.toISOString()}::text)`,
    }).where(and(eq(notificationLogs.id, email.id), eq(notificationLogs.status, "ACCEPTED")));
  }
}

/**
 * 1. COMPRA O RENOVACIÓN DE PACK:
 * ÚNICO momento donde se envía el recordatorio automático de la política de 6 horas.
 */
export async function sendPackPurchaseWithSixHourPolicy(params: {
  userId?: string;
  fullName: string;
  email: string;
  phoneE164?: string | null;
  whatsappOptIn: boolean;
  orderId: string;
  packName: string;
  sessionsCount: number;
}) {
  const firstName = params.fullName.split(" ")[0];
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

  const whatsappBody = [
    `Hola ${firstName}, ¡gracias por elegir Pilates Club ®! 🤍`,
    `Acreditamos tu *${params.packName}* (${params.sessionsCount} ${
      params.sessionsCount === 1 ? "sesión" : "sesiones"
    }).`,
    `📌 *Recordatorio importante sobre cancelaciones:* No realizamos devoluciones de dinero. Podés cancelar tus turnos hasta *6 horas antes* del inicio de la clase desde tu cuenta sin perder la sesión (queda nuevamente a favor en tu pack). Con menos de 6 horas, la sesión se computa como tomada.`,
    `Reservá tus horarios con tu Coach acá: ${appUrl}/reservar`,
  ].join("\n\n");

  const emailHtmlBody = `
    <p>Hola <strong>${firstName}</strong>, ¡qué alegría recibirte en el estudio!</p>
    <p>Ya acreditamos automáticamente tu <strong>${params.packName}</strong> (${params.sessionsCount} sesiones).</p>
    <div style="background:#FAF7F0;border:1px solid #E6E3DA;border-radius:12px;padding:16px;margin:18px 0;">
      <strong>Política de cancelación (Regla de 6 horas — sin devolución de dinero):</strong><br/>
      Si necesitás reprogramar, cancelá tu turno desde tu cuenta con al menos <strong>6 horas de anticipación</strong> (hora Buenos Aires) y la sesión volverá automáticamente a quedar disponible en tu pack. Si faltan menos de 6 horas, la sesión queda consumida.
    </div>
    <p><a href="${appUrl}/reservar" style="display:inline-block;background:#C7C2A5;color:#262523;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:600;">Reservar mis clases</a></p>
  `;

  return dispatchOmnichannelNotification({
    userId: params.userId,
    recipientName: params.fullName,
    recipientEmail: params.email,
    recipientPhoneE164: params.phoneE164,
    whatsappOptIn: params.whatsappOptIn,
    requiresOptIn: false,
    templateKey: "PACK_PURCHASE_WITH_6H_POLICY",
    dedupKey: `pack_purchase_6h:${params.orderId}`,
    subject: `Tu ${params.packName} ya está acreditado · Pilates Club ®`,
    whatsappBody,
    emailHtmlBody,
  });
}

/**
 * 2. CONFIRMACIÓN DE RESERVA + VOUCHERS DE EXTRAS DEL SPA (si sumó upsells)
 */
export async function sendBookingAndVoucherConfirmation(params: {
  userId?: string;
  fullName: string;
  email: string;
  phoneE164?: string | null;
  whatsappOptIn: boolean;
  referenceKey: string;
  classesSummary: Array<{ disciplineName: string; coachName: string; startsAt: Date }>;
  vouchers?: Array<{ code: string; title: string; partnerName: string }>;
}) {
  const firstName = params.fullName.split(" ")[0];
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

  const classesLines = params.classesSummary
    .map(
      (c) =>
        `• ${c.disciplineName} con Coach ${c.coachName} — ${formatDateAR(
          c.startsAt
        )} a las ${formatTimeAR(c.startsAt)}`
    )
    .join("\n");

  const vouchersSection =
    params.vouchers && params.vouchers.length > 0
      ? [
          "✨ *Tus vouchers de experiencia adicional:*",
          ...params.vouchers.map(
            (v) =>
              `• ${v.title} (${v.partnerName}) — Código: *${v.code}* -> ${appUrl}/voucher/${v.code}`
          ),
        ].join("\n")
      : "";

  const parts = [
    params.classesSummary.length > 0
      ? `Hola ${firstName} 🤍 Confirmamos tus turnos en Pilates Club ®:\n\n${classesLines}`
      : `Hola ${firstName} 🤍 Confirmamos tus extras adquiridos en Pilates Club ®.`,
  ];
  if (vouchersSection) parts.push(vouchersSection);
  parts.push(
    "📍 Te esperamos en Av. Santa Fe 3138, Recoleta (recordá traer medias antideslizantes)."
  );

  const whatsappBody = parts.join("\n\n");

  const emailHtmlBody = `
    <p>Hola <strong>${firstName}</strong>,</p>
    ${
      params.classesSummary.length > 0
        ? `<p>Tus clases quedaron confirmadas:</p><ul>${params.classesSummary
            .map(
              (c) =>
                `<li><strong>${c.disciplineName}</strong> (Coach ${
                  c.coachName
                }) — ${formatDateAR(c.startsAt)} · ${formatTimeAR(c.startsAt)}</li>`
            )
            .join("")}</ul>`
        : ""
    }
    ${
      params.vouchers && params.vouchers.length > 0
        ? `<p><strong>Tus vouchers adicionales:</strong></p><ul>${params.vouchers
            .map(
              (v) =>
                `<li>${v.title} (${v.partnerName}) — Voucher <a href="${appUrl}/voucher/${v.code}"><strong>${v.code}</strong></a></li>`
            )
            .join("")}</ul>`
        : ""
    }
    <p>Te esperamos en Av. Santa Fe 3138, Recoleta.</p>
  `;

  return dispatchOmnichannelNotification({
    userId: params.userId,
    recipientName: params.fullName,
    recipientEmail: params.email,
    recipientPhoneE164: params.phoneE164,
    whatsappOptIn: params.whatsappOptIn,
    requiresOptIn: false,
    templateKey: "BOOKING_CONFIRMATION_AND_VOUCHER",
    dedupKey: `booking_confirm:${params.referenceKey}`,
    subject: "Confirmación de reserva · Pilates Club ®",
    whatsappBody,
    emailHtmlBody,
  });
}

/**
 * Notificación automática al Estudio / Spa Aliado cuando una alumna suma un Extra en el Checkout
 */
export async function sendPartnerAddonSaleAlert(params: {
  voucherCode: string;
  addonTitle: string;
  priceArs: number;
  partnerName: string;
  partnerEmail: string;
  partnerWhatsapp?: string | null;
}) {
  const lines = [
    "✨ *Nuevo Extra Vendido en Checkout Pilates Club ®*",
    `• Servicio: ${params.addonTitle} (${formatCurrencyARS(params.priceArs)})`,
    `• Código Voucher: *${params.voucherCode}*`,
  ];
  const whatsappBody = lines.join("\n");

  return dispatchOmnichannelNotification({
    recipientName: params.partnerName,
    recipientEmail: params.partnerEmail,
    recipientPhoneE164: params.partnerWhatsapp,
    whatsappOptIn: true,
    requiresOptIn: false,
    templateKey: "PARTNER_ADDON_SALE_ALERT",
    dedupKey: `partner_voucher:${params.voucherCode}`,
    subject: `Nuevo voucher emitido (${params.voucherCode}) · ${params.addonTitle}`,
    whatsappBody,
    emailHtmlBody: `<p>${lines.join("<br/>")}</p>`,
  });
}

/**
 * 3. RECORDATORIO DE CLASE PRÓXIMA (18 hs antes — respeta opt-in y NO repite política de 6 hs)
 */
export async function sendUpcomingClassReminder(params: {
  bookingId: string;
  userId: string;
  fullName: string;
  email: string;
  phoneE164?: string | null;
  whatsappOptIn: boolean;
  disciplineName: string;
  coachName: string;
  startsAt: Date;
}) {
  const firstName = params.fullName.split(" ")[0];
  const whatsappBody =
    `Hola ${firstName} 🤍 Te recordamos tu clase de *${params.disciplineName}* junto a tu Coach *${params.coachName}* mañana (${formatDateAR(
      params.startsAt
    )}) a las *${formatTimeAR(params.startsAt)}* en Av. Santa Fe 3138.`;

  return dispatchOmnichannelNotification({
    userId: params.userId,
    recipientName: params.fullName,
    recipientEmail: params.email,
    recipientPhoneE164: params.phoneE164,
    whatsappOptIn: params.whatsappOptIn,
    requiresOptIn: true,
    templateKey: "CLASS_REMINDER_18H",
    expiresAt: params.startsAt.toISOString(),
    dedupKey: `class_rem_18h:${params.bookingId}`,
    subject: `Recordatorio de tu clase de ${params.disciplineName} · Pilates Club ®`,
    whatsappBody,
    emailHtmlBody: `<p>${whatsappBody}</p>`,
  });
}

/**
 * 4. AVISO DE PACK PRÓXIMO A VENCER (7 días y 3 días antes con sesiones pendientes)
 */
export async function sendPackExpiringReminder(params: {
  userPackId: string;
  daysLeft: 7 | 3;
  userId: string;
  fullName: string;
  email: string;
  phoneE164?: string | null;
  whatsappOptIn: boolean;
  packName: string;
  sessionsRemaining: number;
  expiresAt: Date;
}) {
  const firstName = params.fullName.split(" ")[0];
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

  const whatsappBody =
    `Hola ${firstName} 🤍 Te quedan *${params.sessionsRemaining} ${
      params.sessionsRemaining === 1 ? "sesión pendiente" : "sesiones pendientes"
    }* de tu *${params.packName}* y vence en *${params.daysLeft} días* (${formatDateAR(
      params.expiresAt
    )}). Agendá tus clases acá: ${appUrl}/reservar`;

  return dispatchOmnichannelNotification({
    userId: params.userId,
    recipientName: params.fullName,
    recipientEmail: params.email,
    recipientPhoneE164: params.phoneE164,
    whatsappOptIn: params.whatsappOptIn,
    requiresOptIn: true,
    templateKey: "PACK_EXPIRY_WARNING",
    expiresAt: params.expiresAt.toISOString(),
    dedupKey: `pack_exp_${params.daysLeft}d:${params.userPackId}`,
    subject: `Tenés ${params.sessionsRemaining} sesiones disponibles por vencer · Pilates Club ®`,
    whatsappBody,
    emailHtmlBody: `<p>${whatsappBody}</p>`,
  });
}

/**
 * 5. AVISO DE PRÓXIMO DÉBITO AUTOMÁTICO (48 hs antes del intento de cobro anticipado)
 */
export async function sendPreBilling48hReminder(params: {
  subscriptionId: string;
  billingDateKey: string;
  userId: string;
  fullName: string;
  email: string;
  phoneE164?: string | null;
  whatsappOptIn: boolean;
  packName: string;
  amountArs: number;
  scheduledBillingAt: Date;
}) {
  const firstName = params.fullName.split(" ")[0];
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

  const paragraphs = [
    `Hola ${firstName} 🤍 En 48 horas (${formatDateAR(
      params.scheduledBillingAt
    )}) se procesará el débito automático anticipado de *${formatCurrencyARS(
      params.amountArs
    )}* correspondiente al próximo mes de tu horario fijo (*${params.packName}*).`,
    `Recordá contar con saldo disponible para conservar tu reformer fijo semanal, o gestioná tu suscripción desde ${appUrl}/mi-cuenta`,
  ];

  return dispatchOmnichannelNotification({
    userId: params.userId,
    recipientName: params.fullName,
    recipientEmail: params.email,
    recipientPhoneE164: params.phoneE164,
    whatsappOptIn: params.whatsappOptIn,
    requiresOptIn: true,
    templateKey: "FIXED_DEBIT_48H_NOTICE",
    dedupKey: `debit_48h:${params.subscriptionId}:${params.billingDateKey}`,
    subject: "Aviso de próximo débito automático de tu horario fijo · Pilates Club ®",
    whatsappBody: paragraphs.join("\n\n"),
    emailHtmlBody: paragraphs.map((p) => `<p>${p}</p>`).join(""),
  });
}

/**
 * 6. AVISO DE CUPO LIBERADO EN LISTA DE ESPERA
 */
export async function sendWaitlistSpotReleasedAlert(params: {
  waitlistEntryId: string;
  userId: string;
  fullName: string;
  email: string;
  phoneE164?: string | null;
  whatsappOptIn: boolean;
  disciplineName: string;
  coachName: string;
  startsAt: Date;
  requireProviderDelivery?: boolean;
}) {
  const firstName = params.fullName.split(" ")[0];
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

  const whatsappBody =
    `¡Hola ${firstName}! ✨ Se acaba de liberar un reformer en *${params.disciplineName}* con tu Coach *${params.coachName}* (${formatDateAR(
      params.startsAt
    )} a las ${formatTimeAR(
      params.startsAt
    )}). Ingresá ahora para reservarlo antes de que se ocupe: ${appUrl}/reservar`;

  return dispatchOmnichannelNotification({
    userId: params.userId,
    recipientName: params.fullName,
    recipientEmail: params.email,
    recipientPhoneE164: params.phoneE164,
    whatsappOptIn: params.whatsappOptIn,
    requiresOptIn: false,
    requireProviderDelivery: params.requireProviderDelivery,
    templateKey: "WAITLIST_SPOT_RELEASED",
    dedupKey: `waitlist_spot:${params.waitlistEntryId}`,
    subject: `¡Se liberó una cama en ${params.disciplineName}! · Pilates Club ®`,
    whatsappBody,
    emailHtmlBody: `<p>${whatsappBody}</p>`,
  });
}