import { DeferredEditorialImage } from "./EditorialImage";
import type { AboutCmsContent } from "@/lib/fallback-data";

export function AboutStudioSection({ content }: { content: AboutCmsContent }) {
  return (
    <section id="estudio" className="py-16 sm:py-24 px-5 sm:px-8 max-w-6xl mx-auto">
      <div className="grid lg:grid-cols-12 gap-10 lg:gap-14 items-center">
        <div className="lg:col-span-6 space-y-6">
          <p className="text-xs uppercase tracking-[0.2em] text-ink-muted">
            {content.eyebrow}
          </p>
          <h2 className="text-3xl sm:text-5xl font-serif leading-[1.12]">
            {content.title}
          </h2>
          <p className="text-base sm:text-lg text-ink leading-relaxed">
            {content.lead}
          </p>
          <p className="text-sm sm:text-base text-ink-muted leading-relaxed">
            {content.body}
          </p>

          <div className="grid gap-4 pt-3 border-t border-border">
            {content.pillars.map((pillar, idx) => (
              <div key={idx} className="flex items-start gap-3.5">
                <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand/35 text-xs font-medium text-ink">
                  0{idx + 1}
                </span>
                <div>
                  <h3 className="font-sans text-sm font-semibold text-ink">
                    {pillar.title}
                  </h3>
                  <p className="text-sm text-ink-muted leading-relaxed">
                    {pillar.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="relative overflow-hidden rounded-2xl border border-border shadow-card aspect-[4/5] sm:aspect-[5/5]">
            <DeferredEditorialImage
              sizes="(min-width: 768px) 50vw, 100vw"
              src={content.imageUrl}
              alt="Interior de Pilates Club en Recoleta"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
