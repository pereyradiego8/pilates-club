"use client";

import { transferReceiptPath } from "@/lib/transfer-receipt";
import { voucherStatusLabel } from "@/lib/vouchers";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Gift,
  MessageCircle,
  Package,
  Repeat,
  ShoppingBag,
  Sparkles,
  X,
} from "lucide-react";
import { TermsAcceptanceCheckbox } from "@/components/legal/TermsAcceptanceCheckbox";
import {
  CANCELLATION_WINDOW_HOURS,
  evaluateSixHourCancellation,
  formatCurrencyARS,
  formatDateAR,
  formatTimeAR,
} from "@/lib/timezone";
import {
  cancelBookingAction,
  updateAlumnaPreferencesAction,
} from "@/server/actions/bookings";
import {
  cancelMyFixedSubscriptionAction,
  simulateSubscriptionLifecycleEventAction,
  updateMySubscriptionCardAction,
} from "@/server/actions/module4";

const DAY_NAMES = [
  "Domingo",
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
];

interface PortalProps {
  canSimulateFixedEnrollment: boolean;
  initialBanner?: string | null;
  initialTab?: "RESERVAS" | "PACKS" | "FIJO" | "COMPRAS" | "WHATSAPP";
  data: {
    isLiveDb: boolean;
    profile: {
      fullName: string;
      email: string;
      phoneE164: string;
      whatsappOptIn: boolean;
      emergencyNotes: string;
    };
    bookings: Array<{
      id: string;
      disciplineName: string;
      coachName: string;
      startsAtIso: string;
      endsAtIso: string;
      status: string;
      hoursBeforeStartAtCancel: number | null;
      termsVersion: number;
    }>;
    packs: Array<{
      id: string;
      packName: string;
      sessionsInitial: number;
      sessionsRemaining: number;
      activationTrigger: "ON_PURCHASE" | "ON_FIRST_BOOKING";
      validityDays: number;
      purchasedAtIso: string;
      activatedAtIso: string | null;
      expiresAtIso: string | null;
      status: string;
    }>;
    ledger: Array<{
      id: string;
      createdAtIso: string;
      movementType: string;
      packName: string;
      delta: number;
      balanceAfter: number;
      notes: string;
    }>;
    orders: Array<{
      id: string;
      orderNumber: number;
      title: string;
      totalArs: number;
      paymentMethod?: string;
      paymentStatus: string;
      termsVersion: number;
      hasTransferReceipt?: boolean;
      createdAtIso: string;
    }>;
    vouchers: Array<{
      id: string;
      voucherCode: string;
      addonTitle: string;
      partnerName: string;
      status: string;
      expiresAtIso: string;
    }>;
    fixedSubscription: {
      id: string;
      packName: string;
      recurringAmountArs: number;
      billingLeadDays: number;
      status: string;
      currentServiceEndIso: string | null;
      nextBillingDateIso: string | null;
      cardLastFour: string;
      selectedSlots: Array<{
        id: string;
        dayOfWeek: number;
        startTime: string;
        disciplineName: string;
        coachName: string;
      }>;
    } | null;
    fixedEligiblePacks: Array<{
      id: string;
      name: string;
      sessionsCount: number;
      priceArs: number;
      fixedWeeklySlots: number | null;
    }>;
    weeklyFixedOptions: Array<{
      id: string;
      dayOfWeek: number;
      startTime: string;
      disciplineName: string;
      coachName: string;
      capacity: number;
    }>;
    terms: {
      versionNumber: number;
      title: string;
      contentMarkdown: string;
    };
  };
}

export function AlumnaPortalClient({
  data,
  canSimulateFixedEnrollment,
  initialBanner,
  initialTab = "RESERVAS",
}: PortalProps) {
  const router = useRouter();
  const [tab, setTab] = useState<
    "RESERVAS" | "PACKS" | "FIJO" | "COMPRAS" | "WHATSAPP"
  >(initialTab);
  const [confirmCancelBooking, setConfirmCancelBooking] = useState<
    PortalProps["data"]["bookings"][number] | null
  >(null);
  const [feedback, setFeedback] = useState<string | null>(
    initialBanner ?? null
  );
  const [isPending, startTransition] = useTransition();

  // Estado formulario Adhesión Horario Fijo
  const [fixedPackId, setFixedPackId] = useState(
    data.fixedEligiblePacks.find((p) => p.sessionsCount === 8)?.id ??
      data.fixedEligiblePacks[0]?.id ??
      ""
  );
  const [chosenFixedSlotIds, setChosenFixedSlotIds] = useState<string[]>([]);
  const [purchaseConsent, setPurchaseConsent] = useState("");
  const [slotConsent, setSlotConsent] = useState("");
  const fixedPurchaseKey = JSON.stringify([fixedPackId, data.terms.versionNumber]);
  const fixedBookingKey = JSON.stringify([fixedPackId, [...chosenFixedSlotIds].sort(), data.terms.versionNumber]);
  const fixedTermsAccepted = data.terms.versionNumber > 0 && purchaseConsent === fixedPurchaseKey;
  const fixedBookingAccepted = data.terms.versionNumber > 0 && slotConsent === fixedBookingKey;
  const [newCardInput, setNewCardInput] = useState("");

  // Estado formulario WhatsApp & perfil
  const [fullName, setFullName] = useState(data.profile.fullName);
  const [phone, setPhone] = useState(data.profile.phoneE164);
  const [optInChange, setOptInChange] = useState<boolean>();
  const [notes, setNotes] = useState(data.profile.emergencyNotes);

  const [cancellationTick, refreshCancellationClock] = useState(0);
  const now = new Date();
  const upcomingBookings = data.bookings.filter(
    (b) => b.status === "CONFIRMED" && new Date(b.startsAtIso) > now
  );
  const pastOrCancelledBookings = data.bookings.filter(
    (b) => !(b.status === "CONFIRMED" && new Date(b.startsAtIso) > now)
  );

  const nextCancellationChange = upcomingBookings.reduce((next, booking) => {
    const boundary = Date.parse(booking.startsAtIso) - CANCELLATION_WINDOW_HOURS * 3_600_000 + 1;
    return boundary > now.getTime() ? Math.min(next, boundary) : next;
  }, Infinity);

  useEffect(() => {
    if (!Number.isFinite(nextCancellationChange)) return;
    const timer = window.setTimeout(
      () => refreshCancellationClock((tick) => tick + 1),
      Math.min(2_147_483_647, Math.max(0, nextCancellationChange - Date.now())),
    );
    return () => window.clearTimeout(timer);
  }, [nextCancellationChange, cancellationTick]);

  const cancelPreview = confirmCancelBooking
    ? evaluateSixHourCancellation(new Date(confirmCancelBooking.startsAtIso), now)
    : null;

  const selectedFixedPackObj = data.fixedEligiblePacks.find(
    (p) => p.id === fixedPackId
  );
  const requiredWeeklySlots = selectedFixedPackObj?.fixedWeeklySlots ?? 2;

  const toggleFixedSlot = (slotId: string) => {
    setChosenFixedSlotIds((prev) => {
      if (prev.includes(slotId)) return prev.filter((id) => id !== slotId);
      if (prev.length >= requiredWeeklySlots) {
        return [...prev.slice(1), slotId];
      }
      return [...prev, slotId];
    });
  };

  const handleStartFixedSubscription = () => {
    if (!selectedFixedPackObj || !fixedTermsAccepted || !fixedBookingAccepted) return;
    startTransition(async () => {
      const res = await fetch("/api/checkout/create-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          packPlanId: selectedFixedPackObj.id,
          fixedSlotIds: chosenFixedSlotIds,
          paymentMethod: "MERCADOPAGO",
          acceptedTermsVersion: data.terms.versionNumber,
          acceptedBookingTermsVersion: data.terms.versionNumber,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (json.code === "TERMS_CHANGED") {
          setPurchaseConsent("");
          setSlotConsent("");
          router.refresh();
        }
        setFeedback(json.error ?? "No se pudo iniciar la suscripción.");
        return;
      }
      window.location.href = json.checkoutUrl;
    });
  };

  const sub = data.fixedSubscription;
  const hasActiveOrGraceSub =
    sub &&
    ["ACTIVE", "PAST_DUE_GRACE", "CANCEL_SCHEDULED"].includes(sub.status);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-ink-muted">
            Portal de la Alumna
          </p>
          <h1 className="text-3xl sm:text-4xl font-serif">
            Hola, {data.profile.fullName.split(" ")[0]}
          </h1>
        </div>
        <Link href="/reservar" className="btn-primary !min-h-[42px] text-xs">
          Reservar nuevas clases
        </Link>
      </div>

      {feedback && (
        <div className="rounded-editorial border border-status-available/35 bg-status-availableBg px-4 py-3 text-sm text-status-available flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {feedback}
          </span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* PESTAÑAS */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-border pb-2">
        {[
          { id: "RESERVAS", label: "Mis reservas", icon: Calendar },
          { id: "PACKS", label: "Mis packs", icon: Package },
          { id: "FIJO", label: "Mi horario fijo", icon: Repeat },
          {
            id: "COMPRAS",
            label: `Mis compras y extras (${data.vouchers.length})`,
            icon: ShoppingBag,
          },
          {
            id: "WHATSAPP",
            label: "Preferencias WhatsApp",
            icon: MessageCircle,
          },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-pill text-xs font-medium whitespace-nowrap transition-colors ${
                active
                  ? "bg-ink text-[#F5F4F0]"
                  : "bg-surface border border-border text-ink-muted hover:text-ink"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: MIS RESERVAS */}
      {tab === "RESERVAS" && (
        <div className="space-y-8">
          <section className="space-y-3">
            <h2 className="text-2xl font-serif">Próximas clases confirmadas</h2>
            {upcomingBookings.length === 0 ? (
              <div className="card-editorial p-7 text-center space-y-3">
                <p className="text-sm text-ink-muted">
                  No tenés clases próximas agendadas en este momento.
                </p>
                <Link
                  href="/reservar"
                  className="btn-primary !min-h-[40px] text-xs"
                >
                  Explorar horarios y Coaches
                </Link>
              </div>
            ) : (
              <div className="grid gap-3.5 md:grid-cols-2">
                {upcomingBookings.map((b) => {
                  const evalNow = evaluateSixHourCancellation(
                    new Date(b.startsAtIso),
                    now
                  );
                  return (
                    <article
                      key={b.id}
                      className="card-editorial p-5 flex items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <span
                          className={`inline-block rounded-pill px-2.5 py-0.5 text-[11px] font-medium ${
                            evalNow.recoversSession
                              ? "bg-status-availableBg text-status-available"
                              : "bg-status-waitlistBg text-status-waitlist"
                          }`}
                        >
                          {evalNow.recoversSession
                            ? "6 h o más: si cancelás, recuperás la sesión"
                            : "Menos de 6 h: si cancelás, perdés la sesión"}
                        </span>
                        <h3 className="text-2xl font-serif">
                          {b.disciplineName}
                        </h3>
                        <p className="text-xs text-ink-muted capitalize">
                          {formatDateAR(b.startsAtIso)} ·{" "}
                          {formatTimeAR(b.startsAtIso)} · Coach{" "}
                          <strong className="text-ink">{b.coachName}</strong>
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setConfirmCancelBooking(b)}
                        className="btn-secondary !min-h-[38px] !px-4 text-xs shrink-0 hover:!border-status-soldout hover:!text-status-soldout"
                      >
                        Cancelar
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {pastOrCancelledBookings.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xl font-serif text-ink-muted">
                Historial de reservas y cancelaciones
              </h2>
              <div className="space-y-2">
                {pastOrCancelledBookings.map((b) => (
                  <div
                    key={b.id}
                    className="rounded-editorial border border-border bg-surface/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <strong className="text-ink">{b.disciplineName}</strong> ·
                      Coach {b.coachName} ·{" "}
                      {formatDateAR(b.startsAtIso, "d MMM yyyy")}{" "}
                      {formatTimeAR(b.startsAtIso)}
                    </div>
                    <span className="rounded-pill bg-canvas border border-border px-2.5 py-0.5 text-[11px] text-ink-muted">
                      {b.status === "CANCELLED_EARLY_RECOVERED"
                        ? "Cancelada con 6 h o más (sesión recuperada)"
                        : b.status === "CANCELLED_LATE_FORFEITED"
                        ? "Cancelada con menos de 6 h (sesión consumida)"
                        : b.status === "ATTENDED"
                        ? "Asistió"
                        : b.status}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* TAB 2: MIS PACKS Y LEDGER */}
      {tab === "PACKS" && (
        <div className="space-y-8">
          <div className="grid gap-4 md:grid-cols-2">
            {data.packs.map((p) => (
              <article key={p.id} className="card-editorial p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-2xl font-serif">{p.packName}</h3>
                  <span className="rounded-pill bg-canvas border border-border px-3 py-1 text-xs font-semibold text-ink">
                    {p.sessionsRemaining} / {p.sessionsInitial} disponibles
                  </span>
                </div>
                <p className="text-xs text-ink-muted">
                  {p.status === "PENDING_FIRST_USE"
                    ? `Pendiente de primera reserva: tus ${p.validityDays} días comenzarán a correr cuando agendes tu primer turno.`
                    : p.expiresAtIso
                    ? `Vence el ${formatDateAR(
                        p.expiresAtIso,
                        "d 'de' MMMM 'de' yyyy"
                      )} a las 23:59 hs.`
                    : `Estado: ${p.status}`}
                </p>
              </article>
            ))}
          </div>

          <section className="card-editorial p-6 space-y-3">
            <h3 className="text-xl font-serif">
              Movimientos de sesiones (Trazabilidad completa)
            </h3>
            <div className="divide-y divide-border text-xs">
              {data.ledger.map((entry) => (
                <div
                  key={entry.id}
                  className="py-2.5 flex items-center justify-between gap-4"
                >
                  <div>
                    <p className="font-medium text-ink">
                      {entry.notes || entry.movementType}
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      {entry.packName} ·{" "}
                      {formatDateAR(entry.createdAtIso, "d MMM HH:mm")}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`font-semibold ${
                        entry.delta > 0
                          ? "text-status-available"
                          : entry.delta < 0
                          ? "text-ink"
                          : "text-status-soldout"
                      }`}
                    >
                      {entry.delta > 0 ? `+${entry.delta}` : entry.delta} ses.
                    </span>
                    <span className="block text-[11px] text-ink-muted">
                      Saldo: {entry.balanceAfter}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: MI HORARIO FIJO CON DÉBITO ANTICIPADO (-8 A -10 DÍAS) */}
      {tab === "FIJO" && (
        <div className="space-y-6">
          {hasActiveOrGraceSub && sub ? (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7 card-editorial p-6 sm:p-8 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs uppercase tracking-widest text-ink-muted">
                      Suscripción con Débito Anticipado (-{sub.billingLeadDays} días)
                    </p>
                    <h2 className="text-3xl font-serif mt-0.5">
                      {sub.packName}
                    </h2>
                  </div>

                  <span
                    className={`rounded-pill px-3 py-1 text-xs font-semibold ${
                      sub.status === "ACTIVE"
                        ? "bg-status-availableBg text-status-available"
                        : sub.status === "PAST_DUE_GRACE"
                        ? "bg-status-soldoutBg text-status-soldout"
                        : "bg-status-waitlistBg text-status-waitlist"
                    }`}
                  >
                    {sub.status === "ACTIVE"
                      ? "Débito automático al día"
                      : sub.status === "PAST_DUE_GRACE"
                      ? "Pago rechazado · Regularizá antes del cierre"
                      : "Baja programada al fin del ciclo pago"}
                  </span>
                </div>

                {sub.status === "PAST_DUE_GRACE" && (
                  <div className="rounded-xl bg-status-soldoutBg border border-status-soldout/40 p-4 text-xs text-status-soldout leading-relaxed">
                    <strong>Atención:</strong> El intento de débito anticipado fue rechazado. Tu reformer fijo sigue reservado hasta finalizar tu ciclo pago actual, pero si no regularizás el medio de pago antes de esa fecha el sistema liberará automáticamente tu lugar para el mes siguiente.
                  </div>
                )}

                <div className="grid sm:grid-cols-2 gap-4 rounded-editorial bg-canvas p-4 border border-border text-xs">
                  <div>
                    <span className="text-ink-muted block">
                      Fin de tu ciclo pago actual
                    </span>
                    <strong className="text-sm text-ink capitalize">
                      {sub.currentServiceEndIso
                        ? formatDateAR(
                            sub.currentServiceEndIso,
                            "d 'de' MMMM yyyy"
                          )
                        : "-"}
                    </strong>
                  </div>

                  <div>
                    <span className="text-ink-muted block">
                      {sub.status === "CANCEL_SCHEDULED"
                        ? "Próximos cargos"
                        : "Próximo débito anticipado (-10d)"}
                    </span>
                    <strong className="text-sm text-ink capitalize">
                      {sub.status === "CANCEL_SCHEDULED"
                        ? "Cancelados ($0)"
                        : sub.nextBillingDateIso
                        ? `${formatDateAR(
                            sub.nextBillingDateIso,
                            "d 'de' MMMM"
                          )} · ${formatCurrencyARS(sub.recurringAmountArs)}`
                        : "-"}
                    </strong>
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs uppercase tracking-wider text-ink-muted font-semibold">
                    Tus reformas fijos semanales asegurados
                  </h3>
                  <div className="grid sm:grid-cols-2 gap-2">
                    {sub.selectedSlots.map((slot) => (
                      <div
                        key={slot.id}
                        className="rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs"
                      >
                        <strong className="text-ink">
                          {DAY_NAMES[slot.dayOfWeek]} {slot.startTime} hs
                        </strong>
                        <p className="text-ink-muted">
                          {slot.disciplineName} · Coach {slot.coachName}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {sub.status !== "CANCEL_SCHEDULED" && (
                  <div className="pt-2 border-t border-border flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[11px] text-ink-muted max-w-sm">
                      Podés darte de baja antes de la fecha de próximo débito anticipado sin cargos futuros y conservando todas tus clases ya abonadas.
                    </p>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          const res = await cancelMyFixedSubscriptionAction(
                            sub.id
                          );
                          setFeedback(
                            res.ok
                              ? "Cancelamos tus próximos débitos automáticos. Seguís contando con tus turnos hasta el último día de tu ciclo ya abonado."
                              : res.error
                          );
                        })
                      }
                      className="btn-secondary !min-h-[38px] !px-4 text-xs hover:!border-status-soldout hover:!text-status-soldout"
                    >
                      Dar de baja mi horario fijo
                    </button>
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 space-y-4">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    startTransition(async () => {
                      const res = await updateMySubscriptionCardAction({
                        subscriptionId: sub.id,
                        cardTokenOrLastFour: newCardInput,
                      });
                      if (res.ok) setNewCardInput("");
                      setFeedback(
                        res.ok
                          ? "Medio de pago actualizado correctamente."
                          : res.error
                      );
                    });
                  }}
                  className="card-editorial p-6 space-y-3.5"
                >
                  <div className="flex items-center gap-2">
                    <CreditCard className="h-4 w-4 text-ink" />
                    <h3 className="text-xl font-serif">
                      Cambiar tarjeta / Regularizar
                    </h3>
                  </div>
                  <p className="text-xs text-ink-muted">
                    Tarjeta adherida actual: terminada en{" "}
                    <strong>•••• {sub.cardLastFour}</strong>
                  </p>
                  <input
                    required
                    value={newCardInput}
                    onChange={(e) => setNewCardInput(e.target.value)}
                    placeholder={
                      data.isLiveDb
                        ? "Token MercadoPago Bricks"
                        : "Últimos 4 dígitos nueva tarjeta (ej. 9921)"
                    }
                    className="w-full rounded-xl border border-border bg-canvas/50 px-3.5 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={isPending}
                    className="btn-secondary w-full !min-h-[38px] text-xs"
                  >
                    Actualizar tarjeta en débito automático
                  </button>
                </form>

                {!data.isLiveDb && (
                  <div className="rounded-editorial border border-status-waitlist/40 bg-status-waitlistBg p-5 space-y-2.5 text-xs">
                    <p className="font-semibold text-ink">
                      Laboratorio Local · Máquina de Estados (-10 días)
                    </p>
                    <p className="text-ink-muted">
                      Probá en un clic cada caso borde del débito anticipado:
                    </p>
                    <div className="grid gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          startTransition(async () => {
                            const r =
                              await simulateSubscriptionLifecycleEventAction(
                                "RENEW_DAY_MINUS_10_OK"
                              );
                            setFeedback(r.ok ? r.message : r.error);
                          })
                        }
                        className="rounded-lg bg-surface border border-border px-3 py-2 text-left font-medium hover:border-ink"
                      >
                        1. Simular Cobro Día -10 Aprobado (Extiende ciclo)
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          startTransition(async () => {
                            const r =
                              await simulateSubscriptionLifecycleEventAction(
                                "PAYMENT_REJECTED_GRACE"
                              );
                            setFeedback(r.ok ? r.message : r.error);
                          })
                        }
                        className="rounded-lg bg-surface border border-border px-3 py-2 text-left font-medium hover:border-ink"
                      >
                        2. Simular Rechazo en Día -10 (Pasa a PAST_DUE_GRACE)
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          startTransition(async () => {
                            const r =
                              await simulateSubscriptionLifecycleEventAction(
                                "CYCLE_END_CUTOFF"
                              );
                            setFeedback(r.ok ? r.message : r.error);
                          })
                        }
                        className="rounded-lg bg-surface border border-border px-3 py-2 text-left font-medium hover:border-ink"
                      >
                        3. Simular Fin de Ciclo Día 0 (Libera cama fija)
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : !canSimulateFixedEnrollment ? (
            <div className="card-editorial p-5 space-y-3">
              <h2 className="font-serif text-2xl">Mi horario fijo</h2>
              <p>Las nuevas adhesiones a débito automático todavía no están habilitadas.</p>
              <Link href="/reservar?demo=1" className="btn-secondary">Probar la agenda de ejemplo</Link>
            </div>
          ) : (
            <div className="card-editorial p-6 sm:p-8 space-y-6 max-w-3xl">
              <div className="space-y-2">
                <span className="inline-flex items-center gap-1.5 rounded-pill bg-canvas border border-border px-3 py-1 text-xs font-medium text-ink">
                  <Repeat className="h-3.5 w-3.5 text-status-available" />
                  Exclusivo con Débito Automático Anticipado
                </span>
                <h2 className="text-3xl font-serif">
                  Asegurá tu horario fijo todas las semanas
                </h2>
                <p className="text-sm text-ink-muted leading-relaxed">
                  Elegí tus días y horarios fijos semanales. El cobro de renovación de cada mes se programa entre <strong>8 y 10 días antes</strong> del cierre de tu ciclo vigente (con aviso previo 48 hs antes), garantizándote tu reformer sin interrupciones y permitiéndote darte de baja en esa ventana si el mes siguiente no continuás.
                </p>
              </div>

              <div className="space-y-2.5">
                <label className="text-xs uppercase tracking-wider text-ink-muted font-semibold">
                  1. Elegí tu abono mensual de horario fijo
                </label>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  {data.fixedEligiblePacks.map((p) => {
                    const active = p.id === fixedPackId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setFixedPackId(p.id);
                          setChosenFixedSlotIds([]);
                        }}
                        className={`rounded-xl border p-4 text-left transition-all ${
                          active
                            ? "border-ink bg-canvas ring-1 ring-ink"
                            : "border-border bg-surface"
                        }`}
                      >
                        <div className="flex justify-between items-baseline">
                          <span className="font-serif text-xl text-ink">
                            {p.name}
                          </span>
                          <span className="text-sm font-semibold text-ink">
                            {formatCurrencyARS(p.priceArs)}/mes
                          </span>
                        </div>
                        <p className="text-xs text-ink-muted mt-1">
                          Habilita {p.fixedWeeklySlots}{" "}
                          {p.fixedWeeklySlots === 1
                            ? "turno fijo por semana"
                            : "turnos fijos por semana"}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5">
                <label className="text-xs uppercase tracking-wider text-ink-muted font-semibold">
                  2. Seleccioná {requiredWeeklySlots}{" "}
                  {requiredWeeklySlots === 1
                    ? "horario semanal fijo"
                    : "horarios semanales fijos"}{" "}
                  ({chosenFixedSlotIds.length}/{requiredWeeklySlots})
                </label>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  {data.weeklyFixedOptions.map((slot) => {
                    const picked = chosenFixedSlotIds.includes(slot.id);
                    return (
                      <button
                        key={slot.id}
                        type="button"
                        onClick={() => toggleFixedSlot(slot.id)}
                        className={`rounded-xl border p-3.5 text-left text-xs transition-all ${
                          picked
                            ? "border-ink bg-ink text-[#F5F4F0]"
                            : "border-border bg-surface text-ink hover:border-ink/40"
                        }`}
                      >
                        <p className="font-semibold text-sm">
                          {DAY_NAMES[slot.dayOfWeek]} · {slot.startTime} hs
                        </p>
                        <p
                          className={
                            picked ? "text-[#F5F4F0]/80" : "text-ink-muted"
                          }
                        >
                          {slot.disciplineName} · Coach {slot.coachName}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <TermsAcceptanceCheckbox
                versionNumber={data.terms.versionNumber}
                title={data.terms.title}
                contentMarkdown={data.terms.contentMarkdown}
                purpose="la compra"
                checked={fixedTermsAccepted}
                onCheckedChange={(checked) => setPurchaseConsent(checked ? fixedPurchaseKey : "")}
              />
              <TermsAcceptanceCheckbox
                versionNumber={data.terms.versionNumber}
                title={data.terms.title}
                contentMarkdown={data.terms.contentMarkdown}
                purpose="la reserva"
                checked={fixedBookingAccepted}
                onCheckedChange={(checked) => setSlotConsent(checked ? fixedBookingKey : "")}
              />

              <button
                type="button"
                disabled={
                  isPending ||
                  !fixedTermsAccepted || !fixedBookingAccepted ||
                  chosenFixedSlotIds.length !== requiredWeeklySlots
                }
                onClick={handleStartFixedSubscription}
                className="btn-primary w-full gap-2"
              >
                <Sparkles className="h-4 w-4" />
                {isPending
                  ? "Conectando con MercadoPago Suscripciones..."
                  : `Adherirme a débito automático (${formatCurrencyARS(
                      selectedFixedPackObj?.priceArs ?? 0
                    )}/mes)`}
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: MIS COMPRAS Y VOUCHERS DE EXTRAS SPA */}
      {tab === "COMPRAS" && (
        <div className="space-y-8">
          {data.vouchers.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <Gift className="h-5 w-5 text-status-waitlist" />
                <h2 className="text-2xl font-serif">
                  Mis Vouchers de Bienestar & Spa
                </h2>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {data.vouchers.map((v) => (
                  <article
                    key={v.id}
                    className="card-editorial p-5 flex items-center justify-between gap-4 border-l-4 border-l-brand"
                  >
                    <div className="space-y-1">
                      <p className="text-[11px] uppercase tracking-wider text-ink-muted">
                        {v.partnerName}
                      </p>
                      <h3 className="text-xl font-serif text-ink">
                        {v.addonTitle}
                      </h3>
                      <p className="font-mono text-xs font-bold text-ink">
                        Código: {v.voucherCode}
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        Válido hasta {formatDateAR(v.expiresAtIso, "d MMM yyyy")} ·{" "}
                        {voucherStatusLabel(v.status, v.expiresAtIso)}
                      </p>
                    </div>
                    <Link
                      href={`/voucher/${v.voucherCode}`}
                      target="_blank"
                      className="btn-secondary !min-h-[38px] !px-4 text-xs gap-1.5 shrink-0"
                    >
                      Abrir voucher
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                  </article>
                ))}
              </div>
            </section>
          )}

          <section className="card-editorial p-6 space-y-4">
            <h2 className="text-2xl font-serif">Historial de órdenes</h2>
            {data.orders.length === 0 ? (
              <p className="text-xs text-ink-muted">
                Todavía no registrás compras.
              </p>
            ) : (
              <div className="divide-y divide-border text-xs">
                {data.orders.map((o) => (
                  <div
                    key={o.id}
                    className="py-3 flex items-center justify-between gap-4"
                  >
                    <div>
                      <p className="font-semibold text-ink">
                        Orden #{o.orderNumber} · {o.title}
                      </p>
                      <p className="text-ink-muted">
                        {formatDateAR(o.createdAtIso, "d 'de' MMMM yyyy")} · T&C
                        aceptados v{o.termsVersion}
                      </p>
                      {o.hasTransferReceipt && <a className="underline" href={transferReceiptPath(o.id)}>
                        Descargar comprobante
                      </a>}
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-sm text-ink">
                        {formatCurrencyARS(o.totalArs)}
                      </p>
                      <span
                        className={`rounded-pill px-2 py-0.5 text-[10px] font-semibold ${
                          o.paymentStatus === "APPROVED"
                            ? "bg-status-availableBg text-status-available"
                            : "bg-status-waitlistBg text-status-waitlist"
                        }`}
                      >
                        {o.paymentStatus === "UNDER_REVIEW"
                          ? "En revisión"
                          : ["COUPON_PAYMENT_REVIEW", "FIXED_PAYMENT_REVIEW"].includes(o.paymentStatus)
                            ? "Pago recibido · el estudio está revisando tu compra"
                            : o.paymentStatus === "REFUNDED" ? "Pago devuelto"
                            : o.paymentStatus === "TRANSFER_REJECTED" ? "Transferencia rechazada" : o.paymentStatus}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 5: PREFERENCIAS DE WHATSAPP */}
      {tab === "WHATSAPP" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const res = await updateAlumnaPreferencesAction({
                fullName,
                phoneE164: phone,
                whatsappOptIn: optInChange,
                emergencyNotes: notes,
              });
              if (res.ok) setOptInChange(undefined);
              setFeedback(
                res.ok
                  ? "Preferencias de WhatsApp y perfil guardadas."
                  : res.error
              );
            });
          }}
          className="card-editorial p-6 sm:p-8 space-y-5 max-w-xl"
        >
          <h2 className="text-2xl font-serif">
            Preferencias de WhatsApp y datos para tu Coach
          </h2>

          <div className="space-y-1.5">
            <label className="text-xs uppercase tracking-wider text-ink-muted font-medium">
              Nombre y apellido
            </label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border border-border bg-canvas/50 px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs uppercase tracking-wider text-ink-muted font-medium">
              Celular WhatsApp (formato internacional Argentina)
            </label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+54911..."
              className="w-full rounded-xl border border-border bg-canvas/50 px-3.5 py-2.5 text-sm"
            />
          </div>

          <label className="flex items-start gap-3 rounded-editorial border border-border bg-canvas/60 p-4 cursor-pointer">
            <input
              type="checkbox"
              checked={optInChange ?? data.profile.whatsappOptIn}
              onChange={(e) => setOptInChange(e.target.checked)}
              className="mt-0.5 h-5 w-5 accent-[#262523]"
            />
            <span className="text-xs sm:text-sm text-ink leading-relaxed">
              <strong>Quiero recibir avisos automáticos por WhatsApp</strong>{" "}
              (recordatorio de clase próxima, aviso de vencimiento de pack, aviso 48 hs antes del débito fijo y alertas de cupo liberado).
            </span>
          </label>

          <div className="space-y-1.5">
            <label className="text-xs uppercase tracking-wider text-ink-muted font-medium">
              Notas de salud o lesiones para tu Coach (opcional)
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Molestia lumbar leve, embarazo, rehabilitación de rodilla..."
              className="w-full rounded-xl border border-border bg-canvas/50 px-3.5 py-2.5 text-sm"
            />
          </div>

          <button type="submit" disabled={isPending} className="btn-primary">
            {isPending ? "Guardando..." : "Guardar preferencias"}
          </button>
        </form>
      )}

      {/* MODAL CANCELACIÓN (REGLA 6 HS) */}
      {confirmCancelBooking && cancelPreview && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/50 backdrop-blur-sm p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-editorial bg-surface border border-border p-6 space-y-4 shadow-floating">
            <div className="flex items-center gap-2.5">
              <AlertTriangle
                className={`h-5 w-5 ${
                  cancelPreview.recoversSession
                    ? "text-status-available"
                    : "text-status-soldout"
                }`}
              />
              <h3 className="text-2xl font-serif">Confirmar cancelación</h3>
            </div>

            <p className="text-xs text-ink-muted">
              Clase:{" "}
              <strong className="text-ink">
                {confirmCancelBooking.disciplineName}
              </strong>{" "}
              con Coach{" "}
              <strong className="text-ink">
                {confirmCancelBooking.coachName}
              </strong>{" "}
              ({formatDateAR(confirmCancelBooking.startsAtIso)} ·{" "}
              {formatTimeAR(confirmCancelBooking.startsAtIso)}).
            </p>

            {cancelPreview.recoversSession ? (
              <div className="rounded-xl bg-status-availableBg border border-status-available/30 p-4 text-xs text-status-available leading-relaxed">
                Faltan <strong>6 h o más</strong>. Si cancelás, recuperás la sesión en tu pack. No hay devolución de dinero.
              </div>
            ) : (
              <div className="rounded-xl bg-status-soldoutBg border border-status-soldout/40 p-4 text-xs text-status-soldout leading-relaxed">
                Faltan <strong>menos de 6 h</strong>. Si cancelás, perdés la sesión. No hay devolución de dinero.
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmCancelBooking(null)}
                className="btn-secondary flex-1"
              >
                Conservar mi turno
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() =>
                  startTransition(async () => {
                    const res = await cancelBookingAction(
                      confirmCancelBooking.id
                    );
                    setConfirmCancelBooking(null);
                    if (!res.ok) {
                      setFeedback(res.error);
                      return;
                    }
                    setFeedback(
                      res.recoveredSession
                        ? "Cancelaste con 6 h o más de anticipación. Recuperaste la sesión en tu pack."
                        : "Reserva cancelada con menos de 6 h. El lugar fue liberado y la sesión quedó consumida."
                    );
                  })
                }
                className="btn-primary flex-1 !bg-status-soldout !text-white hover:!opacity-90"
              >
                {isPending ? "Procesando..." : "Sí, cancelar turno"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}