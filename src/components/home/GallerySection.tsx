import { DeferredEditorialImage } from "./EditorialImage";
export interface PublicGalleryItem {
  id: string;
  mediaType: string;
  mediaUrl: string;
  caption: string | null;
}

export function GallerySection({ items }: { items: PublicGalleryItem[] }) {
  if (items.length === 0) return null;

  return (
    <section className="py-16 sm:py-24 bg-surface/50 border-t border-border">
      <div className="max-w-6xl mx-auto px-5 sm:px-8 space-y-10">
        <div className="space-y-2 max-w-xl">
          <p className="text-xs uppercase tracking-[0.2em] text-ink-muted">
            Nuestro Espacio
          </p>
          <h2 className="text-3xl sm:text-5xl font-serif">
            Luz calma en el corazón de Recoleta
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((item, idx) => (
            <figure
              key={item.id}
              className={`group relative overflow-hidden rounded-editorial border border-border bg-canvas ${
                idx === 0 ? "sm:col-span-2 sm:row-span-2 aspect-[4/3] sm:aspect-auto" : "aspect-[4/5]"
              }`}
            >
              {item.mediaType === "VIDEO" ? (
                <video
                  src={item.mediaUrl}
                  controls
                  muted
                  playsInline
                  className="h-full w-full object-cover"
                />
              ) : (
                <DeferredEditorialImage
                  sizes="(min-width: 768px) 33vw, 100vw"
                  src={item.mediaUrl}
                  alt={item.caption ?? "Espacio Pilates Club"}
                  className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                />
              )}
              {item.caption && (
                <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/75 via-ink/35 to-transparent p-4 text-xs text-[#F5F4F0]">
                  {item.caption}
                </figcaption>
              )}
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}