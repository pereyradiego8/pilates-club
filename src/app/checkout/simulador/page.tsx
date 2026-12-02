"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, CreditCard, ShieldCheck, Sparkles } from "lucide-react";
import { formatCurrencyARS } from "@/lib/timezone";
import { useBookingCartStore } from "@/store/booking-cart";

function SimuladorContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const clearClasses = useBookingCartStore((s) => s.clearClasses);

  const orderId = searchParams.get("orderId");
  const packId = searchParams.get("packId") ?? "pack-8";
  const packName = searchParams.get("packName") ?? "Pack Pilates Club ®";
  const totalArs = Number(searchParams.get("totalArs") ?? "0");
  const discountArs = Number(searchParams.get("discountArs") ?? "0");
  const termsVersion = Number(searchParams.get("termsVersion") ?? "1");
  const bookingTermsVersion = Number(searchParams.get("bookingTerms"));
  const cartParam = searchParams.get("cart");
  const addonsParam = searchParams.get("addons");
  const fixedSlotsParam = searchParams.get("fixedSlots");

  const cartSessionIds = cartParam ? cartParam.split(",").filter(Boolean) : [];
  const fixedSlotIds = fixedSlotsParam
    ? fixedSlotsParam.split(",").filter(Boolean)
    : [];

  let addonsSelected: Array<{ addonId: string; quantity: number }> = [];
  if (addonsParam) {
    try {
      addonsSelected = JSON.parse(decodeURIComponent(addonsParam));
    } catch {
      addonsSelected = [];
    }
  }

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleApprovePayment = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/checkout/create-session", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId,
          packPlanId: packId,
          cartSessionIds,
          addonsSelected,
          fixedSlotIds,
          discountArs,
          termsVersion,
          bookingTermsVersion,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "No se pudo simular el pago.");
        setLoading(false);
        return;
      }
      clearClasses();
      router.push(
        fixedSlotIds.length > 0
          ? "/mi-cuenta?suscripcion=activa"
          : "/mi-cuenta?pago=aprobado"
      );
      router.refresh();
    } catch {
      setError("Error de red al simular acreditación.");
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-lg card-editorial p-7 sm:p-9 space-y-6">
      <div className="flex items-center justify-between border-b border-border pb-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.18em] text-status-waitlist font-semibold">
            Sandbox de Desarrollo Local
          </p>
          <h1 className="text-2xl sm:text-3xl font-serif mt-0.5">
            Simulador Checkout MercadoPago
          </h1>
        </div>
        <CreditCard className="h-7 w-7 text-ink-muted" />
      </div>

      <div className="rounded-editorial bg-canvas/80 border border-border p-4 space-y-2 text-sm">
        <div className="flex justify-between">
          <span className="text-ink-muted">Plan elegido</span>
          <span className="font-medium text-ink">{packName}</span>
        </div>

        {fixedSlotIds.length > 0 && (
          <div className="flex justify-between text-xs">
            <span className="text-ink-muted">Modalidad</span>
            <span className="font-medium text-ink">
              Horario Fijo + Débito Automático (-10 días)
            </span>
          </div>
        )}

        {cartSessionIds.length > 0 && (
          <div className="flex justify-between text-xs">
            <span className="text-ink-muted">Turnos bloqueados (hold 10 min)</span>
            <span className="font-medium text-status-available">
              {cartSessionIds.length} clases listas para confirmar
            </span>
          </div>
        )}

        {addonsSelected.length > 0 && (
          <div className="flex justify-between text-xs">
            <span className="text-ink-muted inline-flex items-center gap-1">
              <Sparkles className="h-3 w-3 text-status-waitlist" />
              Extras Spa sumados al pago
            </span>
            <span className="font-medium text-ink">
              {addonsSelected.reduce((s, a) => s + a.quantity, 0)} voucher(s)
            </span>
          </div>
        )}

        <div className="flex justify-between pt-2 border-t border-border text-base font-semibold">
          <span>Total unificado en ARS</span>
          <span>{formatCurrencyARS(totalArs)}</span>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-status-soldoutBg border border-status-soldout/30 px-4 py-3 text-xs text-status-soldout">
          {error}
        </div>
      )}

      <div className="space-y-2.5">
        <button
          type="button"
          disabled={loading}
          onClick={handleApprovePayment}
          className="btn-primary w-full gap-2"
        >
          <CheckCircle2 className="h-4 w-4" />
          {loading
            ? "Acreditando pack, vouchers y avisos..."
            : "Simular Pago Aprobado (Webhook MP)"}
        </button>

        <Link href="/reservar" className="btn-secondary w-full text-center">
          Volver sin pagar
        </Link>
      </div>

      <div className="flex items-center gap-2 text-[11px] text-ink-muted pt-1">
        <ShieldCheck className="h-4 w-4 shrink-0 text-status-available" />
        <span>
          Al aprobar dispara confirmación + regla 6 hs, genera vouchers únicos y notifica al Spa aliado.
        </span>
      </div>
    </div>
  );
}

export default function SimuladorCheckoutPage() {
  return (
    <main className="min-h-dvh flex items-center justify-center px-4 py-12 bg-canvas">
      <Suspense
        fallback={<div className="card-editorial p-8 text-sm">Cargando checkout...</div>}
      >
        <SimuladorContent />
      </Suspense>
    </main>
  );
}