import { DeferredEditorialImage } from "./EditorialImage";
import Link from "next/link";
import { CalendarDays } from "lucide-react";

export interface PublicCoach {
  id: string;
  slug: string;
  name: string;
  bio: string;
  photoUrl: string;
  specialties: string[];
  instagramHandle: string | null;
}

export function CoachesSection({ coaches }: { coaches: PublicCoach[] }) {
  return (
    <section
      id="coaches"
      className="py-16 sm:py-24 px-5 sm:px-8 max-w-6xl mx-auto space-y-10"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-2 max-w-xl">
          <p className="text-xs uppercase tracking-[0.2em] text-ink-muted">
            Nuestro Equipo
          </p>
          <h2 className="text-3xl sm:text-5xl font-serif">Elegí tu Coach</h2>
        </div>
        <p className="text-sm text-ink-muted max-w-md">
          Conocé a cada Coach del estudio y accedé directo a los días y horarios
          en los que dicta clases.
        </p>
      </div>

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {coaches.map((coach) => (
          <article
            key={coach.id}
            className="card-editorial overflow-hidden flex flex-col justify-between"
          >
            <div>
              <div className="relative aspect-[4/5] overflow-hidden bg-canvas">
                <DeferredEditorialImage
                  sizes="(min-width: 1152px) 270px, (min-width: 1024px) 25vw, (min-width: 640px) 50vw, calc(100vw - 40px)"
                  src={coach.photoUrl}
                  alt={`Coach ${coach.name}`}
                  className="object-cover"
                />
              </div>

              <div className="p-5 space-y-3">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.16em] text-ink-muted">
                    Coach · Pilates Club ®
                  </p>
                  <h3 className="text-2xl font-serif mt-0.5">{coach.name}</h3>
                </div>

                <details className="text-sm">
                  <summary className="cursor-pointer py-2 font-medium">
                    Ver info
                  </summary>
                  {coach.specialties.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {coach.specialties.map((sp) => (
                        <span
                          key={sp}
                          className="rounded-pill bg-canvas border border-border px-2.5 py-0.5 text-[11px] text-ink-muted"
                        >
                          {sp}
                        </span>
                      ))}
                    </div>
                  )}

                  <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
                    {coach.bio}
                  </p>
                </details>
              </div>
            </div>

            <div className="px-5 pb-5 pt-1">
              <Link
                href={`/reservar?modo=coach&coach=${coach.slug}`}
                className="btn-secondary w-full !min-h-[42px] !px-4 text-xs gap-2"
              >
                <CalendarDays className="h-3.5 w-3.5" />
                Ver horarios de {coach.name.split(" ")[0]}
              </Link>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
