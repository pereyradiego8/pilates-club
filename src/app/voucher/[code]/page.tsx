import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2, Sparkles } from "lucide-react";
import { formatDateAR } from "@/lib/timezone";
import { getVoucherByCode } from "@/server/queries/booking-portal";

export const dynamic = "force-dynamic";

export default async function VoucherDetailPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const voucher = await getVoucherByCode(code);

  if (!voucher) {
    notFound();
  }

  const isRedeemed = voucher.status === "REDEEMED";

  return (
    <main className="min-h-dvh bg-canvas flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg space-y-5">
        <Link
          href="/mi-cuenta"
          className="inline-flex items-center gap-2 text-xs text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Ir a Mi Cuenta
        </Link>

        <article className="card-editorial overflow-hidden border-2 border-border">
          <div className="bg-ink text-[#F5F4F0] p-7 text-center space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-pill bg-[#F5F4F0]/10 px-3 py-1 text-[11px] uppercase tracking-[0.18em] text-brand">
              <Sparkles className="h-3.5 w-3.5" />
              Voucher Alianza Bienestar
            </div>
            <h1 className="text-3xl font-serif">Pilates Club ®</h1>
            <p className="text-xs text-[#F5F4F0]/75">{voucher.partnerName}</p>
          </div>

          <div className="p-7 sm:p-8 space-y-6 bg-surface">
            <div className="text-center space-y-1.5">
              <p className="text-xs uppercase tracking-widest text-ink-muted">
                Servicio acreditado
              </p>
              <h2 className="text-2xl sm:text-3xl font-serif text-ink">
                {voucher.addonTitle}
              </h2>
            </div>

            <div className="rounded-editorial bg-canvas border border-dashed border-ink/30 p-5 text-center space-y-1">
              <span className="text-[11px] uppercase tracking-widest text-ink-muted block">
                Código único de canje
              </span>
              <span className="font-mono text-2xl font-bold tracking-wider text-ink">
                {voucher.voucherCode}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs border-y border-border py-4">
              <div>
                <span className="text-ink-muted block">Titular</span>
                <strong className="text-ink">{voucher.studentName}</strong>
              </div>
              <div>
                <span className="text-ink-muted block">Estado</span>
                {isRedeemed ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-ink-muted">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Canjeado
                  </span>
                ) : (
                  <span className="font-semibold text-status-available">
                    Vigente para usar
                  </span>
                )}
              </div>
              <div className="col-span-2">
                <span className="text-ink-muted block">Válido hasta</span>
                <strong className="text-ink capitalize">
                  {formatDateAR(voucher.expiresAtIso, "EEEE d 'de' MMMM 'de' yyyy")}
                </strong>
              </div>
            </div>

            <div className="space-y-1 text-xs text-ink-muted leading-relaxed">
              <p className="font-semibold text-ink">Condiciones de uso:</p>
              <p>{voucher.conditionsText}</p>
            </div>
          </div>
        </article>
      </div>
    </main>
  );
}