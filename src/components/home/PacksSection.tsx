import Link from "next/link";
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

export function PacksSection({
  packs,
  preview,
}: {
  packs: PublicPackPlan[];
  preview: boolean;
}) {
  return (
    <section
      id="packs"
      className="scroll-mt-16 border-b border-border bg-surface/75 px-5 py-9 sm:py-14"
    >
      <div className="mx-auto max-w-6xl space-y-5">
        <h2 className="text-3xl font-serif sm:text-4xl">Packs y precios</h2>
        {packs.length === 0 && (
          <p className="text-sm text-ink-muted">
            Todavía no hay packs disponibles.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {packs.map((pack) => (
            <article
              key={pack.id}
              className="card-editorial flex flex-col items-start gap-2 p-4"
            >
              <h3 className="text-xl font-serif">
                {pack.sessionsCount}{" "}
                {pack.sessionsCount === 1 ? "sesión" : "sesiones"}
              </h3>
              <p className="text-lg font-semibold">
                {formatCurrencyARS(pack.priceArs)}
              </p>
              <p className="grow text-sm text-ink-muted">
                {pack.validityDays} días desde{" "}
                {pack.activationTrigger === "ON_PURCHASE"
                  ? "la compra"
                  : "tu primera reserva"}
                .
              </p>
              <Link
                href={`/reservar?pack=${pack.id}${preview ? "&demo=1" : ""}`}
                aria-label={`${preview ? "Probar" : "Comprar"} pack de ${pack.sessionsCount} ${pack.sessionsCount === 1 ? "sesión" : "sesiones"}`}
                className="btn-secondary mt-2 w-full"
              >
                {preview ? "Probar pack" : "Comprar pack"}
              </Link>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
