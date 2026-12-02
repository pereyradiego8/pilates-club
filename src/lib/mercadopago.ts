import { integrationMode, providerSetting } from "./integration-env";
import { checkoutWindowMs } from "@/lib/pack-coupon";
import { createHmac, timingSafeEqual } from "crypto";
import { MercadoPagoConfig, Payment, Preference } from "mercadopago";

export function hasRealMercadoPagoToken(): boolean {
  const token = providerSetting("MP", "MP_ACCESS_TOKEN");
  return Boolean(token && !token.includes("...") && token.length > 20 &&
    (integrationMode("MP") === "test" || token.startsWith("APP_USR-")));
}

function requireMercadoPagoToken() {
  if (!hasRealMercadoPagoToken()) throw new Error("Mercado Pago no está configurado.");
  return providerSetting("MP", "MP_ACCESS_TOKEN")!;
}

// El alta actual solo simula un abono. Los cobros y mandatos reales requieren dos confirmaciones.
export function canSimulateFixedEnrollment() {
  return integrationMode("MP") === "mock";
}

export async function getMpMandate(id: string, signal?: AbortSignal): Promise<{
  id: string; status: string; external_reference: string;
  next_payment_date?: string | null;
  auto_recurring: { currency_id: string; transaction_amount: number };
}> {
  const response = await fetch(`https://api.mercadopago.com/preapproval/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${requireMercadoPagoToken()}` },
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error("No se pudo verificar el mandato en Mercado Pago.");
  return response.json();
}

export function verifyMercadoPagoWebhookSignature(params: {
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string;
  secret: string;
}): boolean {
  if (!params.xSignature || !params.xRequestId || !params.secret) return false;

  const parts = Object.fromEntries(
    params.xSignature.split(",").map((part) => {
      const [k, v] = part.trim().split("=");
      return [k, v];
    })
  );

  const ts = parts.ts;
  const v1 = parts.v1;
  if (!ts || !v1) return false;

  const manifest = `id:${params.dataId};request-id:${params.xRequestId};ts:${ts};`;
  const computed = createHmac("sha256", params.secret)
    .update(manifest)
    .digest("hex");

  try {
    return timingSafeEqual(
      Buffer.from(computed, "hex"),
      Buffer.from(v1, "hex")
    );
  } catch {
    return false;
  }
}

export async function createMpCheckoutPreference(params: {
  createdAt: Date;
  orderId: string;
  payerEmail: string;
  items: Array<{
    id: string;
    title: string;
    quantity: number;
    unitPriceArs: number;
  }>;
  appUrl: string;
}) {
  const mpClient = new MercadoPagoConfig({
    accessToken: requireMercadoPagoToken()!,
  });
  const preference = new Preference(mpClient);
  const now = new Date();
  const expiresAt = new Date(params.createdAt.getTime() + checkoutWindowMs);

  return await preference.create({
    body: {
      external_reference: params.orderId,
      items: params.items.map((it) => ({
        id: it.id,
        title: it.title,
        quantity: it.quantity,
        currency_id: "ARS",
        unit_price: it.unitPriceArs,
      })),
      payer: { email: params.payerEmail },
      back_urls: {
        success: `${params.appUrl}/mi-cuenta?pago=aprobado`,
        pending: `${params.appUrl}/mi-cuenta?pago=pendiente`,
        failure: `${params.appUrl}/reservar?pago=rechazado`,
      },
      auto_return: "approved",
      notification_url: `${params.appUrl}/api/webhooks/mercadopago`,
      expires: true,
      expiration_date_from: now.toISOString(),
      expiration_date_to: expiresAt.toISOString(),
    },
  });
}

export async function fetchMpPaymentById(paymentId: string) {
  const mpClient = new MercadoPagoConfig({
    accessToken: requireMercadoPagoToken()!,
  });
  const paymentApi = new Payment(mpClient);
  return await paymentApi.get({ id: paymentId });
}

/**
 * Crea un mandato de Suscripción (Preapproval API oficial de MercadoPago Argentina)
 * cuyo `start_date` recurrente queda fijado en `scheduledBillingAtUtc` (8 a 10 días antes
 * del fin del ciclo vigente), desacoplando el cobro del inicio del mes operativo.
 */
export async function createMpPreapprovalMandate(params: {
  subscriptionId: string;
  payerEmail: string;
  reason: string;
  recurringAmountArs: number;
  nextBillingDateUtc: Date;
  appUrl: string;
}): Promise<{ id: string; init_point: string; status: string }> {
  const res = await fetch("https://api.mercadopago.com/preapproval", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${requireMercadoPagoToken()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      external_reference: params.subscriptionId,
      payer_email: params.payerEmail,
      reason: params.reason,
      auto_recurring: {
        frequency: 1,
        frequency_type: "months",
        transaction_amount: params.recurringAmountArs,
        currency_id: "ARS",
        start_date: params.nextBillingDateUtc.toISOString(),
      },
      back_url: `${params.appUrl}/mi-cuenta?suscripcion=activa`,
      status: "pending",
    }),
  });

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`MercadoPago Preapproval error: ${errBody}`);
  }

  return (await res.json()) as { id: string; init_point: string; status: string };
}

export async function cancelMpPreapprovalMandate(preapprovalId: string): Promise<void> {
  if (canSimulateFixedEnrollment() && preapprovalId.startsWith("SANDBOX-")) return;
  if (!hasRealMercadoPagoToken()) throw new Error("No se pudo confirmar la baja con Mercado Pago.");

  const signal = AbortSignal.timeout(5_000);
  const res = await fetch(
    `https://api.mercadopago.com/preapproval/${encodeURIComponent(preapprovalId)}`,
    {
      method: "PUT",
      signal,
      headers: {
        Authorization: `Bearer ${requireMercadoPagoToken()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "cancelled" }),
    }
  );

  if (!res.ok) {
    const current = await getMpMandate(preapprovalId, signal);
    if (current.status !== "cancelled") throw new Error("Mercado Pago todavía no confirmó la baja. Volvé a intentarlo.");
  }
}

export async function updateMpPreapprovalCardToken(params: {
  preapprovalId: string;
  cardTokenId: string;
}): Promise<void> {
  if (canSimulateFixedEnrollment() && params.preapprovalId.startsWith("SANDBOX-")) return;
  if (!hasRealMercadoPagoToken()) throw new Error("No se pudo actualizar el medio de pago en Mercado Pago.");

  const res = await fetch(
    `https://api.mercadopago.com/preapproval/${encodeURIComponent(params.preapprovalId)}`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${requireMercadoPagoToken()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ card_token_id: params.cardTokenId }),
    }
  );

  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`No se pudo actualizar la tarjeta en MercadoPago: ${txt}`);
  }
}

export async function fetchMpAuthorizedPayment(id: string): Promise<{
  id: string;
  preapproval_id: string;
  external_reference?: string;
  status: string;
  payment?: { id?: string | number; status?: string };
}> {
  const res = await fetch(
    `https://api.mercadopago.com/authorized_payments/${encodeURIComponent(id)}`,
    {
      headers: {
        Authorization: `Bearer ${requireMercadoPagoToken()}`,
      },
    }
  );
  if (!res.ok) {
    throw new Error(`No se pudo consultar authorized_payment ${id}`);
  }
  return await res.json();
}