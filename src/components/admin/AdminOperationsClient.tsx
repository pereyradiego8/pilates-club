"use client";

import { transferReceiptPath } from "@/lib/transfer-receipt";
import { voucherStatusLabel } from "@/lib/vouchers";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Gift, UserX } from "lucide-react";
import { formatCurrencyARS, formatDateAR, formatTimeAR } from "@/lib/timezone";
import {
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
  vouchers,
  pendingTransferOrders,
  paymentsInReview,
}: AdminOperationsProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<string | null>(null);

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
            onChange={(e) => {
              const params = new URLSearchParams(window.location.search);
              params.set("fecha", e.target.value);
              router.push(`/admin/operacion?${params}`);
            }}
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
                  {formatCurrencyARS(ord.totalArs)}{" "}
                  {ord.transferReference === transferReceiptPath(ord.id) ? (
                    <a href={transferReceiptPath(ord.id)} className="underline">Descargar comprobante</a>
                  ) : ord.transferReference && <code>Ref: {ord.transferReference}</code>}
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

    </div>
  );
}
