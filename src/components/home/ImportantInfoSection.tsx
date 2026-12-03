import Link from "next/link";
import { AlertCircle, CalendarClock, ShieldCheck } from "lucide-react";
import type { ImportantInfoCmsContent } from "@/lib/fallback-data";

const ICONS = [AlertCircle, CalendarClock, ShieldCheck];

export function ImportantInfoSection({
  content,
}: {
  content: ImportantInfoCmsContent;
}) {
  return (
    <section
      id="info-importante"
      className="py-16 sm:py-24 bg-[#ECE9DF] border-y border-border"
    >
      <div className="max-w-6xl mx-auto px-5 sm:px-8 space-y-10">
        <div className="max-w-2xl space-y-3">
          <span className="inline-block rounded-pill bg-surface px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-ink border border-border">
            Lectura obligatoria
          </span>
          <h2 className="text-3xl sm:text-5xl font-serif">{content.title}</h2>
          <p className="text-sm sm:text-base text-ink-muted leading-relaxed">
            {content.subtitle}
          </p>
        </div>

        <div className="grid gap-3 lg:grid-cols-3">
          {content.items.map((item, index) => {
            const Icon = ICONS[index % ICONS.length];
            return (
              <details key={index} className="card-editorial p-4 sm:p-5">
                <summary className="cursor-pointer font-medium">
                  <Icon aria-hidden="true" className="mr-2 inline h-4 w-4" />
                  {item.heading}
                  {item.highlight && <span className="ml-2 text-xs text-ink-muted">· {item.highlight}</span>}
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-ink-muted">{item.body}</p>
              </details>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 text-xs text-ink-muted">
          <p>
            Al comprar cualquier pack o confirmar una reserva se registra tu conformidad con la versión vigente de nuestras normas.
          </p>
          <Link
            href="/terminos"
            className="font-medium text-ink underline underline-offset-4 hover:text-ink-muted shrink-0"
          >
            Leer Términos y Condiciones completos →
          </Link>
        </div>
      </div>
    </section>
  );
}