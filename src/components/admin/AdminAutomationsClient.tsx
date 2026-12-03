"use client";

import { notificationStatusLabel } from "@/lib/notification-status";
import { useState, useTransition } from "react";
import { BellRing, Play, Repeat } from "lucide-react";
import { formatCurrencyARS, formatDateAR } from "@/lib/timezone";
import { simulateSubscriptionLifecycleEventAction } from "@/server/actions/module4";

export function AdminAutomationsClient({
  subscriptions,
  notifications,
}: {
  subscriptions: Array<{
    id: string;
    studentName: string;
    studentEmail: string;
    packName: string;
    recurringAmountArs: number;
    billingLeadDays: number;
    status: string;
    currentServiceEndIso: string | null;
    nextBillingDateIso: string | null;
  }>;
  notifications: Array<{
    id: string;
    channel: "WHATSAPP" | "EMAIL";
    templateKey: string;
    dedupKey: string;
    recipient: string;
    previewText: string;
    status: string;
    sentAtIso: string;
    attempts?: number;
    nextAttemptAt?: string;
  }>;
}) {
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<string | null>(null);

  return (
    <div className="space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-serif">
            Horarios Fijos (-10d) & Automatizaciones WhatsApp
          </h1>
          <p className="text-sm text-ink-muted">
            Monitoreo sin intervención manual de suscripciones pre-facturadas y registro auditable de envíos omnicanal.
          </p>
        </div>

        <button
          type="button"
          disabled={isPending}
          onClick={() =>
            startTransition(async () => {
              const res =
                await simulateSubscriptionLifecycleEventAction("RUN_ALL_CRONS");
              setFeedback(res.ok ? res.message : res.error);
            })
          }
          className="btn-primary !min-h-[42px] text-xs gap-2 shrink-0"
        >
          <Play className="h-3.5 w-3.5" />
          Ejecutar barrido de Cron Jobs ahora
        </button>
      </div>

      {feedback && (
        <div className="rounded-editorial border border-border bg-surface px-4 py-3 text-sm text-ink shadow-card">
          {feedback}
        </div>
      )}

      {/* 1. SUSCRIPCIONES DE HORARIO FIJO */}
      <section className="card-editorial p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Repeat className="h-5 w-5 text-ink" />
          <h2 className="text-2xl font-serif">
            Suscripciones de Horario Fijo ({subscriptions.length})
          </h2>
        </div>

        {subscriptions.length === 0 ? (
          <p className="text-xs text-ink-muted">
            Aún no hay suscripciones activas. Podés dar de alta una de prueba desde{" "}
            <strong>Mi Cuenta → Mi horario fijo</strong>.
          </p>
        ) : (
          <div className="divide-y divide-border text-xs">
            {subscriptions.map((s) => (
              <div
                key={s.id}
                className="py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <p className="font-semibold text-ink">
                    {s.studentName} ({s.studentEmail}) · {s.packName}
                  </p>
                  <p className="text-ink-muted">
                    Fin ciclo pago:{" "}
                    {s.currentServiceEndIso
                      ? formatDateAR(s.currentServiceEndIso, "d MMM yyyy")
                      : "-"}{" "}
                    · Próximo débito (-{s.billingLeadDays}d):{" "}
                    <strong>
                      {s.nextBillingDateIso
                        ? formatDateAR(s.nextBillingDateIso, "d MMM yyyy")
                        : "-"}
                    </strong>{" "}
                    ({formatCurrencyARS(s.recurringAmountArs)})
                  </p>
                </div>

                <span
                  className={`rounded-pill px-3 py-1 font-semibold ${
                    s.status === "ACTIVE"
                      ? "bg-status-availableBg text-status-available"
                      : s.status === "PAST_DUE_GRACE"
                      ? "bg-status-soldoutBg text-status-soldout"
                      : "bg-status-waitlistBg text-status-waitlist"
                  }`}
                >
                  {s.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 2. BANDEJA AUDITABLE DE MENSAJES ENVIADOS (WHATSAPP CLOUD API + EMAIL FALLBACK) */}
      <section className="card-editorial p-6 space-y-4">
        <div className="flex items-center gap-2">
          <BellRing className="h-5 w-5 text-status-available" />
          <h2 className="text-2xl font-serif">
            Historial de Notificaciones Automáticas ({notifications.length})
          </h2>
        </div>

        {notifications.length === 0 ? (
          <p className="text-xs text-ink-muted">
            Todavía no se dispararon notificaciones en esta sesión. Comprá un pack en el simulador o hacé clic arriba en <strong>“Ejecutar barrido de Cron Jobs ahora”</strong> para ver las plantillas reales generadas.
          </p>
        ) : (
          <div className="space-y-3">
            {notifications.map((n) => (
              <div
                key={n.id}
                className="rounded-xl border border-border bg-canvas/40 p-4 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-pill px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        n.channel === "WHATSAPP"
                          ? "bg-status-availableBg text-status-available"
                          : "bg-surface border border-border text-ink"
                      }`}
                    >
                      {n.channel}
                    </span>
                    <strong className="text-ink">{n.templateKey}</strong>
                    <span className="text-ink-muted">→ {n.recipient}</span>
                  </div>
                  <span className="text-[11px] text-ink-muted">
                    {formatDateAR(n.sentAtIso, "d MMM HH:mm:ss")}
                  </span>
                </div>

                <p className="text-ink">
                  {notificationStatusLabel[n.status] ?? n.status}
                  {n.attempts ? ` · Intentos: ${n.attempts}` : ""}
                  {n.nextAttemptAt && ` · Próximo intento desde ${formatDateAR(n.nextAttemptAt, "d MMM HH:mm")}`}
                </p>
                <p className="whitespace-pre-line text-ink-muted leading-relaxed bg-surface rounded-lg border border-border/70 p-3">
                  {n.previewText}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}