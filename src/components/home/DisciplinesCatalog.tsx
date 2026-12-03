"use client";

import { DeferredEditorialImage, EditorialImage } from "./EditorialImage";
import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Clock, Users, X } from "lucide-react";

export interface PublicDiscipline {
  id: string;
  slug: string;
  name: string;
  shortDescription: string;
  fullDescription: string;
  intensityLevel: string | null;
  durationMinutes: number;
  defaultCapacity: number;
  coverImageUrl: string | null;
}

export function DisciplinesCatalog({
  disciplines,
}: {
  disciplines: PublicDiscipline[];
}) {
  const [selected, setSelected] = useState<PublicDiscipline | null>(null);

  return (
    <section
      id="disciplinas"
      className="py-16 sm:py-24 bg-surface/60 border-y border-border"
    >
      <div className="max-w-6xl mx-auto px-5 sm:px-8 space-y-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-2 max-w-xl">
            <p className="text-xs uppercase tracking-[0.2em] text-ink-muted">
              Catálogo de Prácticas
            </p>
            <h2 className="text-3xl sm:text-5xl font-serif">
              Elegí cómo querés moverte hoy
            </h2>
          </div>
          <p className="text-sm text-ink-muted max-w-sm">
            Todas las clases duran 60 minutos y tienen cupo estrictamente limitado por cantidad de reformers.
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {disciplines.map((disc) => (
            <article
              key={disc.id}
              className="card-editorial overflow-hidden flex flex-col justify-between group"
            >
              <div>
                <div className="relative h-52 overflow-hidden bg-canvas">
                  {disc.coverImageUrl && (
                    <DeferredEditorialImage
                      src={disc.coverImageUrl}
                      sizes="(min-width: 1152px) 360px, (min-width: 1024px) 33vw, (min-width: 640px) 50vw, calc(100vw - 40px)"
                      alt={disc.name}
                      className="object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  )}
                  {disc.intensityLevel && (
                    <span className="absolute top-3 left-3 rounded-pill bg-surface/90 backdrop-blur-sm px-3 py-1 text-xs font-medium text-ink">
                      {disc.intensityLevel}
                    </span>
                  )}
                </div>

                <div className="p-6 space-y-3">
                  <div className="flex items-center gap-4 text-xs text-ink-muted">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {disc.durationMinutes} min
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      Máx. {disc.defaultCapacity} camas
                    </span>
                  </div>

                  <h3 className="text-2xl font-serif">{disc.name}</h3>
                </div>
              </div>

              <div className="px-6 pb-6 pt-2 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setSelected(disc)}
                  className="btn-secondary flex-1 !min-h-[42px] !px-4 text-xs"
                >
                  Más info
                </button>
                <Link
                  href={`/reservar?disciplina=${disc.slug}`}
                  className="btn-primary flex-1 !min-h-[42px] !px-4 text-xs gap-1"
                >
                  Reservar
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      </div>

      {/* Modal / Drawer Mobile-First de "Más info" */}
      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/50 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-editorial bg-surface border border-border shadow-floating overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {selected.coverImageUrl && (
              <div className="relative h-48 w-full">
                <EditorialImage
                  src={selected.coverImageUrl}
                  sizes="(min-width: 640px) 512px, 100vw"
                  alt={selected.name}
                  className="object-cover"
                />
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  aria-label="Cerrar detalle"
                  className="absolute top-3 right-3 rounded-full bg-surface/90 p-2 text-ink shadow"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            <div className="p-6 space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                {selected.intensityLevel && (
                  <span className="rounded-pill bg-canvas px-3 py-1 font-medium text-ink border border-border">
                    {selected.intensityLevel}
                  </span>
                )}
                <span>· {selected.durationMinutes} minutos</span>
                <span>· Cupo reducido ({selected.defaultCapacity} camas)</span>
              </div>

              <h3 className="text-3xl font-serif">{selected.name}</h3>
              {selected.shortDescription && selected.shortDescription !== selected.fullDescription && (
                <p className="text-sm leading-relaxed text-ink-muted">{selected.shortDescription}</p>
              )}
              <p className="text-sm leading-relaxed text-ink-muted">{selected.fullDescription}</p>

              <div className="pt-3 flex flex-col sm:flex-row gap-2.5">
                <Link
                  href={`/reservar?disciplina=${selected.slug}`}
                  className="btn-primary flex-1 text-center"
                >
                  Ver horarios de {selected.name}
                </Link>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="btn-secondary"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}