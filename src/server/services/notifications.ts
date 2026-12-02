import { integrationMode, providerSetting } from "@/lib/integration-env";
import { Resend } from "resend";
import { db } from "@/db";
import { notificationLogs } from "@/db/schema";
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

  const whatsappMode = integrationMode("WHATSAPP");
  const emailMode = integrationMode("EMAIL");
  const whatsappRecipient = whatsappMode === "test"
    ? process.env.PILATES_TEST_WHATSAPP_TO : params.recipientPhoneE164;
  const emailRecipient = emailMode === "test" ? process.env.PILATES_TEST_EMAIL_TO : params.recipientEmail;
  const wantsWhatsApp = Boolean(params.recipientPhoneE164) &&
    (!params.requiresOptIn || params.whatsappOptIn);

  async function simulate(channel: "WHATSAPP" | "EMAIL") {
    const [logged] = await db.insert(notificationLogs).values({
      userId: params.userId ?? null, channel, templateKey: params.templateKey,
      dedupKey: params.dedupKey, recipient: "fixture@pilates-staging.invalid",
      status: "SIMULATED", payload: { subject: params.subject, whatsappBody: params.whatsappBody },
    }).onConflictDoNothing().returning({ id: notificationLogs.id });
    return { sent: Boolean(logged), channelUsed: logged ? channel : "DUPLICATE" as const };
  }
  if (wantsWhatsApp && whatsappMode === "mock") return simulate("WHATSAPP");
  if (wantsWhatsApp && whatsappRecipient && hasLiveWhatsAppConfig()) {
    const cleanPhone = whatsappRecipient.replace(/[^0-9]/g, "");
    try {
      const waRes = await fetch(
        `https://graph.facebook.com/v21.0/${providerSetting("WHATSAPP", "WHATSAPP_PHONE_NUMBER_ID")}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${providerSetting("WHATSAPP", "WHATSAPP_ACCESS_TOKEN")}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: cleanPhone,
            type: "text",
            text: { preview_url: true, body: params.whatsappBody },
          }),
        }
      );

      if (waRes.ok) {
        const waJson = (await waRes.json()) as {
          messages?: Array<{ id?: string }>;
        };
        const inserted = await db
          .insert(notificationLogs)
          .values({
            userId: params.userId ?? null,
            channel: "WHATSAPP",
            templateKey: params.templateKey,
            dedupKey: params.dedupKey,
            recipient: whatsappRecipient,
            providerMessageId: waJson.messages?.[0]?.id ?? null,
            status: "SENT",
            payload: { body: params.whatsappBody },
          })
          .onConflictDoNothing()
          .returning();

        if (inserted.length === 0) return { sent: false, channelUsed: "DUPLICATE" };
        return { sent: true, channelUsed: "WHATSAPP" };
      }
    } catch (err) {
      console.error("Fallo envío WhatsApp Cloud API, activando fallback Email:", err);
    }
  }

  if (emailMode === "mock") return simulate("EMAIL");

  let providerMsgId: string | null = null;
  const emailFrom = providerSetting("EMAIL", "EMAIL_FROM");
  if (emailRecipient && emailFrom && hasLiveResendConfig()) {
    const resend = new Resend(providerSetting("EMAIL", "RESEND_API_KEY")!);
    const emailRes = await resend.emails.send({
      from: emailFrom,
      to: emailRecipient,
      subject: params.subject,
      html: wrapEditorialEmail(params.subject, params.emailHtmlBody),
    });
    providerMsgId = emailRes.data?.id ?? null;
  }

  if (!providerMsgId || !emailRecipient) {
    return { sent: false, channelUsed: "EMAIL" };
  }

  const insertedEmail = await db
    .insert(notificationLogs)
    .values({
      userId: params.userId ?? null,
      channel: "EMAIL",
      templateKey: params.templateKey,
      dedupKey: params.dedupKey,
      recipient: emailRecipient,
      providerMessageId: providerMsgId,
      status: "SENT",
      payload: { subject: params.subject, whatsappBody: params.whatsappBody },
    })
    .onConflictDoNothing()
    .returning();

  if (insertedEmail.length === 0) return { sent: false, channelUsed: "DUPLICATE" };
  return { sent: true, channelUsed: "EMAIL" };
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
  studentName: string;
  studentEmail: string;
}) {
  const lines = [
    "✨ *Nuevo Extra Vendido en Checkout Pilates Club ®*",
    `• Servicio: ${params.addonTitle} (${formatCurrencyARS(params.priceArs)})`,
    `• Alumna: ${params.studentName} (${params.studentEmail})`,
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