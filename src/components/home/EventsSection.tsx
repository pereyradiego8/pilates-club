import { DeferredEditorialImage } from "./EditorialImage";
import { Calendar } from "lucide-react";
import { formatCurrencyARS, formatDateAR, formatTimeAR } from "@/lib/timezone";

export interface PublicEventItem {
  id: string;
  slug: string;
  title: string;
  eventType: string;
  description: string;
  coachName: string;
  startsAt: Date | string;
  endsAt: Date | string;
  priceArs: number;
  capacityTotal: number;
  seatsSold: number;
  coverImageUrl: string | null;
}

const EVENT_TYPE_LABEL: Record<string, string> = {
  WORKSHOP: "Workshop",
  OPEN_CLASS: "Clase abierta",
  INSTRUCTOR_COURSE: "Instructorado",
  SPECIAL: "Experiencia especial",
};

export function EventsSection({ events, whatsappLink, isDemo }: {
  events: PublicEventItem[];
  whatsappLink: string;
  isDemo: boolean;
}) {
  let contactUrl: URL | undefined;
  try {
    const url = new URL(whatsappLink);
    if (url.protocol === "https:" && ["wa.me", "api.whatsapp.com"].includes(url.hostname)) contactUrl = url;
  } catch {
    // El contacto se puede editar o dejar vacío desde el CMS.
  }
  if (events.length === 0) return null;

  return (
    <section id="eventos" className="py-16 sm:py-24 px-5 sm:px-8 max-w-6xl mx-auto space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs uppercase tracking-[0.2em] text-ink-muted">
            Experiencias & Formación
          </p>
          <h2 className="text-3xl sm:text-5xl font-serif">
            Workshops, Clases Abiertas e Instructorado
          </h2>
        </div>
        <p className="text-sm text-ink-muted max-w-sm">
          Encuentros especiales con cupo estrictamente limitado en nuestro estudio de Recoleta.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {events.map((ev) => {
          const remaining = Math.max(0, ev.capacityTotal - ev.seatsSold);
          const isSoldOut = remaining === 0;

          const inquiry = contactUrl && new URL(contactUrl);
          inquiry?.searchParams.set("text", `Hola, quiero consultar por ${ev.title} del ${formatDateAR(ev.startsAt)} a las ${formatTimeAR(ev.startsAt)}.`);

          return (
            <article
              key={ev.id}
              className="card-editorial overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="relative h-52 bg-canvas overflow-hidden">
                  {ev.coverImageUrl && (
                    <DeferredEditorialImage
                      src={ev.coverImageUrl}
                      sizes="(min-width: 1152px) 360px, (min-width: 1024px) 33vw, calc(100vw - 40px)"
                      alt={ev.title}
                      className={`object-cover ${
                        isSoldOut ? "grayscale-[35%] opacity-85" : ""
                      }`}
                    />
                  )}

                  <div className="absolute top-3 left-3 flex items-center gap-2">
                    <span className="rounded-pill bg-surface/95 px-3 py-1 text-xs font-medium text-ink">
                      {EVENT_TYPE_LABEL[ev.eventType] ?? ev.eventType}
                    </span>
                  </div>

                  {isSoldOut ? (
                    <span className="absolute top-3 right-3 rounded-pill bg-status-soldout text-white px-3 py-1 text-xs font-semibold uppercase tracking-wider shadow">
                      Agotado / Sold out
                    </span>
                  ) : remaining <= 3 ? (
                    <span className="absolute top-3 right-3 rounded-pill bg-status-waitlistBg text-status-waitlist border border-status-waitlist/30 px-3 py-1 text-xs font-medium">
                      Últimos {remaining} lugares
                    </span>
                  ) : (
                    <span className="absolute top-3 right-3 rounded-pill bg-status-availableBg text-status-available px-3 py-1 text-xs font-medium">
                      {remaining} cupos disponibles
                    </span>
                  )}
                </div>

                <div className="p-6 space-y-3">
                  <div className="flex items-center gap-2 text-xs text-ink-muted capitalize">
                    <Calendar className="h-3.5 w-3.5 text-ink" />
                    <span>
                      {formatDateAR(ev.startsAt)} · {formatTimeAR(ev.startsAt)}
                    </span>
                  </div>

                  <h3 className="text-2xl font-serif leading-snug">{ev.title}</h3>
                  <p className="text-xs font-medium text-ink-muted">
                    Coach: <span className="text-ink">{ev.coachName}</span>
                  </p>
                  <p className="text-sm text-ink-muted leading-relaxed">
                    {ev.description}
                  </p>
                </div>
              </div>

              <div className="px-6 pb-6 pt-3 border-t border-border/60 flex items-center justify-between gap-4">
                <div>
                  <span className="text-xs text-ink-muted block">Valor</span>
                  <span className="text-lg font-semibold text-ink">
                    {formatCurrencyARS(ev.priceArs)}
                  </span>
                </div>

                {isSoldOut ? (
                  <span className="inline-flex items-center justify-center min-h-[42px] px-5 rounded-pill bg-status-soldoutBg text-status-soldout text-xs font-semibold cursor-not-allowed">
                    Cupo completo
                  </span>
                ) : inquiry && !isDemo ? (
                  <a
                    href={inquiry.toString()}
                    className="btn-primary !min-h-[42px] !px-5 text-xs"
                  >
                    Consultar inscripción
                  </a>
                ) : isDemo ? <span className="text-xs text-ink-muted">Evento de ejemplo</span> : null}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}