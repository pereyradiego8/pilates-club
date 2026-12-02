import { TZDate } from "@date-fns/tz";
import { addDays, format } from "date-fns";
import { es } from "date-fns/locale";

export const AR_TIMEZONE = "America/Argentina/Buenos_Aires" as const;
export const CANCELLATION_WINDOW_HOURS = 6 as const;

/**
 * Convierte cualquier Date UTC en una instancia TZDate anclada a Buenos Aires.
 */
export function toArgentinaTime(dateUtc: Date | string): TZDate {
  const parsed = typeof dateUtc === "string" ? new Date(dateUtc) : dateUtc;
  return new TZDate(parsed.getTime(), AR_TIMEZONE);
}

/**
 * Devuelve un Date UTC equivalente a las 23:59:59.999 hora Argentina
 * luego de sumar `validityDays` días calendario a partir de `anchorUtc`.
 * Usado en:
 * - Pack 1 sesión: anchorUtc = purchased_at (+30 días)
 * - Packs 4..16 sesiones: anchorUtc = momento de la primera reserva (+30 días)
 */
export function computePackExpirationUtc(
  anchorUtc: Date,
  validityDays = 30
): Date {
  const anchorAR = toArgentinaTime(anchorUtc);
  const targetDayAR = addDays(anchorAR, validityDays);

  const endOfDayAR = new TZDate(
    targetDayAR.getFullYear(),
    targetDayAR.getMonth(),
    targetDayAR.getDate(),
    23,
    59,
    59,
    999,
    AR_TIMEZONE
  );

  return new Date(endOfDayAR.getTime());
}

/**
 * Evalúa de forma determinística la regla de cancelación de 6 horas.
 * - >= 6.00 hs antes del inicio: recupera la sesión a favor en su pack (`recoversSession: true`).
 * - < 6.00 hs antes del inicio: pierde la sesión automáticamente (`recoversSession: false`).
 * Nunca habilita devolución monetaria.
 */
export function evaluateSixHourCancellation(
  classStartsAtUtc: Date,
  cancelledAtUtc: Date = new Date()
): {
  recoversSession: boolean;
  hoursBeforeStart: number;
  isAlreadyStarted: boolean;
} {
  const diffMs = classStartsAtUtc.getTime() - cancelledAtUtc.getTime();
  const rawHours = diffMs / (1000 * 60 * 60);
  const hoursBeforeStart = Math.round(rawHours * 100) / 100;

  return {
    isAlreadyStarted: diffMs <= 0,
    hoursBeforeStart,
    recoversSession: diffMs >= CANCELLATION_WINDOW_HOURS * 60 * 60 * 1000,
  };
}

export function firstFixedCycleEndUtc(startUtc: Date, anchor = toArgentinaTime(startUtc).getDate()) {
  return computeNextFixedSubscriptionWindow({
    currentPeriodEndUtc: startUtc,
    anchorDayOfMonth: anchor,
  }).nextServiceEndUtc;
}

/**
 * Calcula el próximo ciclo mensual de horario fijo con clamping seguro (días 29/30/31 en febrero)
 * y programa el débito automático entre 8 y 10 días ANTES del vencimiento del ciclo vigente.
 */
export function computeNextFixedSubscriptionWindow(params: {
  currentPeriodEndUtc: Date;
  anchorDayOfMonth: number; // 1..31
  billingLeadDays?: number; // 8..10 (default 10)
}): {
  nextServiceStartUtc: Date;
  nextServiceEndUtc: Date;
  scheduledBillingAtUtc: Date; // currentPeriodEnd - billingLeadDays (10:00 AR)
  preBillingNoticeAtUtc: Date; // 48 hs antes del intento de débito
} {
  const leadDays = params.billingLeadDays ?? 10;
  if (leadDays < 8 || leadDays > 10) {
    throw new Error("billingLeadDays debe estar entre 8 y 10 días.");
  }

  const currentEndAR = toArgentinaTime(params.currentPeriodEndUtc);

  // Inicio del nuevo ciclo = 1 milisegundo después del cierre 23:59:59.999 AR del ciclo actual
  const nextServiceStartUtc = new Date(params.currentPeriodEndUtc.getTime() + 1);

  // Mes siguiente en calendario argentino con clamping al último día real del mes destino
  const targetYear =
    currentEndAR.getMonth() === 11
      ? currentEndAR.getFullYear() + 1
      : currentEndAR.getFullYear();
  const targetMonthIndex = (currentEndAR.getMonth() + 1) % 12;
  const maxDaysInTargetMonth = new Date(
    Date.UTC(targetYear, targetMonthIndex + 1, 0)
  ).getUTCDate();

  const clampedDay = Math.min(params.anchorDayOfMonth, maxDaysInTargetMonth);

  const nextEndAR = new TZDate(
    targetYear,
    targetMonthIndex,
    clampedDay,
    23,
    59,
    59,
    999,
    AR_TIMEZONE
  );

  // El cobro del próximo ciclo ocurre `leadDays` ANTES de que venza el ciclo actual (a las 10:00 AR)
  const billingDayAR = addDays(currentEndAR, -leadDays);
  const scheduledBillingAR = new TZDate(
    billingDayAR.getFullYear(),
    billingDayAR.getMonth(),
    billingDayAR.getDate(),
    10,
    0,
    0,
    0,
    AR_TIMEZONE
  );

  const preBillingNoticeUtc = new Date(
    scheduledBillingAR.getTime() - 48 * 60 * 60 * 1000
  );

  return {
    nextServiceStartUtc,
    nextServiceEndUtc: new Date(nextEndAR.getTime()),
    scheduledBillingAtUtc: new Date(scheduledBillingAR.getTime()),
    preBillingNoticeAtUtc: preBillingNoticeUtc,
  };
}

/**
 * Formateadores estándar para interfaz y notificaciones en español rioplatense.
 */
export function formatDateAR(
  dateUtc: Date | string,
  pattern = "EEEE d 'de' MMMM"
): string {
  return format(toArgentinaTime(dateUtc), pattern, { locale: es });
}

export function formatTimeAR(dateUtc: Date | string): string {
  return format(toArgentinaTime(dateUtc), "HH:mm 'hs'", { locale: es });
}

export function formatCurrencyARS(amountArs: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(amountArs);
}