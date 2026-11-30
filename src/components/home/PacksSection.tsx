import Link from "next/link";
import { Check, Repeat } from "lucide-react";
import { formatCurrencyARS } from "@/lib/timezone";

export interface PublicPackPlan {
  id: string;
  name: string;
  sessionsCount: number;
  priceArs: number;
  validityDays: number;
  activationTrigger: "ON_PURCHASE" | "ON_FIRST_BOOKING";
  isSingleClass: boolean;
  supportsFixedSchedule: boolean;
  fixedWeeklySlots: number | null;
  badgeText: string | null;
}

export function PacksSection({ packs }: { packs: PublicPackPlan[] }) {
  return (
    <section
      id="packs"
      className="py-16 sm:py-24 bg-surface/75 border-y border-border"
    >
      <div className="max-w-6xl mx-auto px-5 sm:px-8 space-y-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs uppercase tracking-[0.2em] text-ink-muted">
              Packs & Abonos Mensuales
            </p>
            <h2 className="text-3xl sm:text-5xl font-serif">
              Elegí tu pack y entrená a tu ritmo
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-ink-muted max-w-sm">
            Tenés un código promocional o querés sumar un extra de bienestar de nuestro spa aliado? Podés aplicarlo justo antes de pagar.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {packs.map((pack) => {
            const isHighlighted = pack.sessionsCount === 8;
            const perSession = Math.round(pack.priceArs / pack.sessionsCount);
            const validityCopy =
              pack.activationTrigger === "ON_PURCHASE"
                ? `Válido por ${pack.validityDays} días desde la fecha de compra`
                : `Válido por ${pack.validityDays} días desde tu primera reserva`;

            return (
              <article
                key={pack.id}
                className={`rounded-editorial p-6 flex flex-col justify-between transition-all ${
                  isHighlighted
                    ? "bg-ink text-[#F5F4F0] border border-ink shadow-floating"
                    : "bg-surface text-ink border border-border shadow-card"
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2 min-h-[24px]">
                    <span
                      className={`text-xs uppercase tracking-wider font-medium ${
                        isHighlighted ? "text-brand" : "text-ink-muted"
                      }`}
                    >
                      {pack.sessionsCount}{" "}
                      {pack.sessionsCount === 1 ? "sesión" : "sesiones"}
                    </span>
                    {pack.badgeText && (
                      <span
                        className={`rounded-pill px-2.5 py-0.5 text-[11px] font-medium ${
                          isHighlighted
                            ? "bg-brand text-ink"
                            : "bg-canvas text-ink border border-border"
                        }`}
                      >
                        {pack.badgeText}
                      </span>
                    )}
                  </div>

                  <div>
                    <h3
                      className={`text-2xl font-serif ${
                        isHighlighted ? "text-[#F5F4F0]" : "text-ink"
                      }`}
                    >
                      {pack.name}
                    </h3>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-3xl font-semibold tracking-tight">
                        {formatCurrencyARS(pack.priceArs)}
                      </span>
                    </div>
                    {pack.sessionsCount > 1 && (
                      <p
                        className={`text-xs mt-1 ${
                          isHighlighted ? "text-[#F5F4F0]/70" : "text-ink-muted"
                        }`}
                      >
                        {formatCurrencyARS(perSession)} por sesión
                      </p>
                    )}
                  </div>

                  <ul
                    className={`space-y-2 pt-3 border-t text-xs leading-relaxed ${
                      isHighlighted
                        ? "border-[#F5F4F0]/15 text-[#F5F4F0]/90"
                        : "border-border text-ink-muted"
                    }`}
                  >
                    <li className="flex items-start gap-2">
                      <Check className="h-3.5 w-3.5 mt-0.5 shrink-0 text-brand" />
                      <span>{validityCopy}</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check className="h-3.5 w-3.5 mt-0.5 shrink-0 text-brand" />
                      <span>Válido para todas las disciplinas reservables</span>
                    </li>
                    {pack.supportsFixedSchedule && (
                      <li className="flex items-start gap-2">
                        <Repeat className="h-3.5 w-3.5 mt-0.5 shrink-0 text-brand" />
                        <span>
                          Apto horario fijo ({pack.fixedWeeklySlots}x/sem) con débito automático
                        </span>
                      </li>
                    )}
                  </ul>
                </div>

                <div className="pt-6 space-y-2">
                  <Link
                    href={`/reservar?pack=${pack.id}`}
                    className={
                      isHighlighted
                        ? "btn-primary w-full text-center"
                        : "btn-secondary w-full text-center hover:!bg-brand hover:!border-brand"
                    }
                  >
                    Comprar pack
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}