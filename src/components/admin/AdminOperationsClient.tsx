"use client";

import { voucherStatusLabel } from "@/lib/vouchers";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Gift, Search, UserX } from "lucide-react";
import { formatCurrencyARS, formatDateAR, formatTimeAR } from "@/lib/timezone";
import {
  adminManualSessionAdjustmentAction,
  markBookingAttendanceAction,
} from "@/server/actions/bookings";
import {
  approveBankTransferOrderAction,
  rejectBankTransferOrderAction,
  markVoucherRedeemedAction,
  reconcileReviewedPaymentRefundAction,
} from "@/server/actions/module4";

interface AdminOperationsProps {
  selectedDateAR: string;
  sessions: Array<{
    id: string;
    disciplineName: string;
    coachName: string;
    startsAtIso: string;
    capacityTotal: number;
    seatsOccupied: number;
    attendees: Array<{
      bookingId: string;
      fullName: string;
      email: string;
      status: string;
    }>;
  }>;
  students: Array<{
    id: string;
    fullName: string;
    email: string;
    phoneE164: string;
    activeSessionsRemaining: number;
  }>;
  vouchers: Array<{
    id: string;
    voucherCode: string;
    addonTitle: string;
    partnerName: string;
    studentName: string;
    status: string;
    expiresAtIso: string;
  }>;
  paymentsInReview: Array<{
    id: string; orderNumber: number; studentName: string; totalArs: number; mpPaymentId: string | null; paymentStatus: string;
  }>;
  pendingTransferOrders: Array<{
    id: string;
    orderNumber: number;
    studentName: string;
    totalArs: number;
    transferReference: string;
  }>;
}

export function AdminOperationsClient({
  selectedDateAR,
  sessions,
  students,
  vouchers,
  pendingTransferOrders,
  paymentsInReview,
}: AdminOperationsProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [adjustUserId, setAdjustUserId] = useState(students[0]?.id ?? "");
  const [adjustDelta, setAdjustDelta] = useState(1);
  const [adjustReason, setAdjustReason] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const filteredStudents = students.filter(
    (s) =>
      s.fullName.toLowerCase().includes(query.toLowerCase()) ||
      s.email.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-serif">
            Operación Diaria, Asistencia y Vouchers
          </h1>
          <p className="text-sm text-ink-muted">
            Consultá las inscriptas por cada turno, controlá los vouchers de extras vendidos y buscá alumnas.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs text-ink-muted font-medium">Fecha AR:</label>
          <input
            type="date"
            value={selectedDateAR}
            onChange={(e) =>
              router.push(`/admin/operacion?fecha=${e.target.value}`)
            }
            className="rounded-xl border border-border bg-surface px-3.5 py-2 text-xs"
          />
        </div>
      </div>

      {feedback && (
        <div className="rounded-editorial border border-border bg-surface px-4 py-3 text-sm text-ink shadow-card">
          {feedback}
        </div>
      )}

      {paymentsInReview.length > 0 && (
        <section className="card-editorial space-y-3 p-6">
          <h2 className="text-xl font-serif">Pagos tardíos en revisión</h2>
          <p className="text-sm">Buscá el pago por su ID en Mercado Pago, realizá la devolución total y verificála acá.</p>
          <ul className="space-y-2">
            {paymentsInReview.map((order) => (
              <li key={order.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3">
                <div className="text-sm">
                  <p>Orden #{order.orderNumber} · {order.studentName} · {formatCurrencyARS(order.totalArs)}</p>
                  <p>{order.paymentStatus === "FIXED_PAYMENT_REVIEW" ? "Renovación de abono dado de baja o vencido" : "Cupón sin usos disponibles"}</p>
                  <p>Pago Mercado Pago #{order.mpPaymentId}</p>
                </div>
                <button type="button" className="btn-secondary" disabled={isPending} onClick={() =>
                  startTransition(async () => {
                    const result = await reconcileReviewedPaymentRefundAction(order.id);
                    setFeedback(result.ok ? "Devolución verificada." : result.error);
                    if (result.ok) router.refresh();
                  })
                }>Verificar devolución</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* TRANSFERENCIAS EXCEPCIONALES PENDIENTES (SOLO SI SE HABILITÓ EN ALGÚN PACK) */}
      {pendingTransferOrders.length > 0 && (
        <section className="card-editorial p-6 space-y-3 border-l-4 border-l-status-waitlist">
          <h2 className="text-xl font-serif">
            Transferencias pendientes de aprobación ({pendingTransferOrders.length})
          </h2>
          <div className="space-y-2 text-xs">
            {pendingTransferOrders.map((ord) => (
              <div
                key={ord.id}
                className="rounded-xl border border-border bg-canvas/50 p-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <strong>Orden #{ord.orderNumber}</strong> · {ord.studentName} ·{" "}
                  {formatCurrencyARS(ord.totalArs)} · Ref:{" "}
                  <code>{ord.transferReference}</code>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => startTransition(async () => {
                      const result = await rejectBankTransferOrderAction(ord.id);
                      setFeedback(result.ok ? `Transferencia #${ord.orderNumber} rechazada.` : result.error);
                      if (result.ok) router.refresh();
                    })}
                    className="btn-secondary !min-h-[34px] !px-4 text-xs"
                  >
                    Rechazar transferencia
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      startTransition(async () => {
                        const res = await approveBankTransferOrderAction(ord.id);
                        setFeedback(
                          res.ok
                            ? `Orden #${ord.orderNumber} aprobada y sesiones acreditadas.`
                            : res.error
                        );
                        if (res.ok) router.refresh();
                      })
                    }
                    className="btn-primary !min-h-[34px] !px-4 text-xs"
                  >
                    Aprobar y acreditar pack
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 1. AGENDA DIARIA */}
      <section className="space-y-4">
        <h2 className="text-2xl font-serif">
          Turnos del día ({sessions.length})
        </h2>
        {sessions.length === 0 ? (
          <div className="card-editorial p-7 text-xs text-ink-muted">
            No hay turnos generados para esta fecha.
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {sessions.map((s) => (
              <article key={s.id} className="card-editorial p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <div>
                    <span className="text-xs font-semibold text-ink">
                      {formatTimeAR(s.startsAtIso)}
                    </span>
                    <h3 className="text-xl font-serif">{s.disciplineName}</h3>
                    <p className="text-xs text-ink-muted">
                      Coach {s.coachName}
                    </p>
                  </div>
                  <span className="rounded-pill bg-canvas border border-border px-3 py-1 text-xs font-semibold">
                    {s.seatsOccupied}/{s.capacityTotal} camas
                  </span>
                </div>

                {s.attendees.length === 0 ? (
                  <p className="text-xs text-ink-muted">
                    Sin alumnas inscriptas aún.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {s.attendees.map((att) => (
                      <div
                        key={att.bookingId}
                        className="rounded-xl bg-canvas/50 border border-border px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <p className="font-medium text-ink">{att.fullName}</p>
                          <p className="text-[11px] text-ink-muted">
                            {att.email}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() =>
                              startTransition(async () => {
                                await markBookingAttendanceAction(
                                  att.bookingId,
                                  "ATTENDED"
                                );
                              })
                            }
                            className={`px-2.5 py-1 rounded-pill text-[11px] font-medium inline-flex items-center gap-1 ${
                              att.status === "ATTENDED"
                                ? "bg-status-available text-white"
                                : "bg-surface border border-border text-ink-muted hover:text-ink"
                            }`}
                          >
                            <Check className="h-3 w-3" />
                            Presente
                          </button>

                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() =>
                              startTransition(async () => {
                                await markBookingAttendanceAction(
                                  att.bookingId,
                                  "NO_SHOW"
                                );
                              })
                            }
                            className={`px-2.5 py-1 rounded-pill text-[11px] font-medium inline-flex items-center gap-1 ${
                              att.status === "NO_SHOW"
                                ? "bg-status-soldout text-white"
                                : "bg-surface border border-border text-ink-muted hover:text-ink"
                            }`}
                          >
                            <UserX className="h-3 w-3" />
                            Ausente
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {/* 2. VOUCHERS DE EXTRAS / UPSELLS VENDIDOS */}
      <section className="card-editorial p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Gift className="h-5 w-5 text-status-waitlist" />
          <h2 className="text-2xl font-serif">
            Extras & Vouchers Vendidos ({vouchers.length})
          </h2>
        </div>

        {vouchers.length === 0 ? (
          <p className="text-xs text-ink-muted">
            Cuando una alumna sume una limpieza facial o masaje en el checkout, el voucher aparecerá listado acá automáticamente.
          </p>
        ) : (
          <div className="divide-y divide-border text-xs">
            {vouchers.map((v) => (
              <div
                key={v.id}
                className="py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <span className="font-mono font-bold text-ink">
                    {v.voucherCode}
                  </span>{" "}
                  · <strong>{v.addonTitle}</strong> ({v.partnerName})
                  <p className="text-ink-muted">
                    Alumna: {v.studentName} · Vence{" "}
                    {formatDateAR(v.expiresAtIso, "d MMM yyyy")}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Link
                    href={`/voucher/${v.voucherCode}`}
                    target="_blank"
                    className="underline text-ink-muted hover:text-ink"
                  >
                    Ver comprobante
                  </Link>
                  {voucherStatusLabel(v.status, v.expiresAtIso) !== "Disponible" ? (
                    <span className="rounded-pill bg-canvas border border-border px-3 py-1 font-semibold text-ink-muted">
                      {voucherStatusLabel(v.status, v.expiresAtIso)}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          const result = await markVoucherRedeemedAction(v.id);
                          setFeedback(result.ok ? `Voucher ${v.voucherCode} canjeado.` : result.error);
                        })
                      }
                      className="btn-secondary !min-h-[34px] !px-3.5 text-xs"
                    >
                      Marcar canjeado
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. DIRECTORIO Y AJUSTES */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="lg:col-span-7 card-editorial p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-2xl font-serif">Directorio de Alumnas</h2>
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar por nombre o email..."
                className="rounded-pill border border-border bg-canvas/50 pl-8 pr-3.5 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="divide-y divide-border max-h-72 overflow-y-auto text-xs">
            {filteredStudents.map((st) => (
              <div
                key={st.id}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="font-semibold text-ink">{st.fullName}</p>
                  <p className="text-ink-muted">
                    {st.email} {st.phoneE164 ? `· ${st.phoneE164}` : ""}
                  </p>
                </div>
                <span className="rounded-pill bg-status-availableBg text-status-available px-3 py-1 font-semibold">
                  {st.activeSessionsRemaining} sesiones a favor
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-5 card-editorial p-6 space-y-4">
          <h2 className="text-2xl font-serif">
            Ajuste Excepcional de Sesiones
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              startTransition(async () => {
                const res = await adminManualSessionAdjustmentAction({
                  userId: adjustUserId,
                  deltaSessions: adjustDelta,
                  reason: adjustReason,
                });
                if (res.ok) setAdjustReason("");
                setFeedback(
                  res.ok
                    ? "Ajuste registrado en el libro mayor de sesiones."
                    : res.error
                );
              });
            }}
            className="space-y-3"
          >
            <select
              value={adjustUserId}
              onChange={(e) => setAdjustUserId(e.target.value)}
              className="w-full rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.email})
                </option>
              ))}
            </select>

            <input
              type="number"
              value={adjustDelta}
              onChange={(e) => setAdjustDelta(Number(e.target.value))}
              className="w-full rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
            />

            <input
              required
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              placeholder="Motivo obligatorio (ej. Cortesía certificado médico)"
              className="w-full rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
            />

            <button
              type="submit"
              disabled={isPending}
              className="btn-secondary w-full !min-h-[40px] text-xs"
            >
              Aplicar ajuste auditado
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}