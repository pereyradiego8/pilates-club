import Link from "next/link";
import { EditorialImage } from "./EditorialImage";
import { MapPin } from "lucide-react";
import type { HeroCmsContent } from "@/lib/fallback-data";

import { formatCurrencyARS } from "@/lib/timezone";

export function HeroSection({
  content,
  startingPack,
  showSampleLabel,
}: {
  content: HeroCmsContent;
  startingPack?: { priceArs: number; sessionsCount: number };
  showSampleLabel: boolean;
}) {
  return (
    <section className="relative overflow-hidden border-b border-border">
      <div className="relative min-h-[54dvh] sm:min-h-[58dvh] flex items-end sm:items-center">
        {content.heroImageUrl && (
          <EditorialImage
            src={content.heroImageUrl}
            alt={showSampleLabel ? "Foto ilustrativa" : content.brandName}
            sizes="100vw"
            priority
            className="object-cover object-center"
          />
        )}
        {content.heroVideoUrl && (
          <video
            src={content.heroVideoUrl}
            autoPlay
            loop
            muted
            playsInline
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}

        {/* Velo cálido editorial que preserva aire visual y legibilidad */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#262523]/80 via-[#262523]/45 to-[#262523]/25 sm:bg-gradient-to-r sm:from-[#262523]/80 sm:via-[#262523]/45 sm:to-transparent" />

        <div className="relative z-10 max-w-6xl mx-auto w-full px-5 sm:px-8 py-9 sm:py-14">
          <div className="max-w-2xl space-y-5 text-[#F5F4F0]">
            <div className="inline-flex items-center gap-2 rounded-pill bg-surface/15 backdrop-blur-md border border-surface/25 px-3.5 py-1.5 text-xs tracking-wide">
              <MapPin className="h-3.5 w-3.5 text-brand" />
              <span>{content.eyebrow}</span>
            </div>

            {showSampleLabel && <p className="text-xs text-white">Imagen de muestra</p>}

            <h1 className="text-4xl sm:text-6xl lg:text-[64px] font-serif font-normal text-[#F5F4F0] leading-[1.06]">
              {content.slogan}
            </h1>

            <p className="text-sm sm:text-lg text-[#F5F4F0]/90 leading-relaxed max-w-xl">
              {content.subtitle}
            </p>

            <p className="text-lg font-semibold text-white">
              {startingPack
                ? `${startingPack.sessionsCount === 1 ? "Clase suelta" : "Packs desde"} ${formatCurrencyARS(startingPack.priceArs)}`
                : "Todavía no hay packs disponibles."}
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
              <Link href="/reservar" className="btn-primary text-center">
                {content.primaryCta}
              </Link>
              <a
                href="#packs"
                className="inline-flex items-center justify-center min-h-[46px] px-6 py-3 rounded-pill bg-surface/95 text-ink font-medium text-sm tracking-wide hover:bg-surface transition-colors text-center"
              >
                {content.secondaryCta}
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
