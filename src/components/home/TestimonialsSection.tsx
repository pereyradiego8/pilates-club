export interface PublicTestimonial {
  id: string;
  authorName: string;
  quote: string;
}

export function TestimonialsSection({
  testimonials,
}: {
  testimonials: PublicTestimonial[];
}) {
  if (testimonials.length === 0) return null;

  return (
    <section className="py-16 sm:py-24 px-5 sm:px-8 max-w-6xl mx-auto space-y-10">
      <div className="space-y-2 max-w-xl">
        <p className="text-xs uppercase tracking-[0.2em] text-ink-muted">
          Comunidad Pilates Club ®
        </p>
        <h2 className="text-3xl sm:text-5xl font-serif">
          Lo que dicen nuestras alumnas
        </h2>
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        {testimonials.map((t) => (
          <blockquote
            key={t.id}
            className="card-editorial p-7 flex flex-col justify-between space-y-5"
          >
            <p className="text-base font-serif italic text-ink leading-relaxed text-[19px]">
              “{t.quote}”
            </p>
            <footer className="text-xs uppercase tracking-widest text-ink-muted font-medium pt-3 border-t border-border/60">
              — {t.authorName}
            </footer>
          </blockquote>
        ))}
      </div>
    </section>
  );
}