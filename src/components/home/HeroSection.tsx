import { EditorialImage } from "./EditorialImage";
import Link from "next/link";
import { MapPin, Sparkles } from "lucide-react";
import type { HeroCmsContent } from "@/lib/fallback-data";

export function HeroSection({ content }: { content: HeroCmsContent }) {
  return (
    <section className="relative overflow-hidden border-b border-border">
      <div className="relative min-h-[78dvh] sm:min-h-[82dvh] flex items-end sm:items-center">
        {content.heroVideoUrl ? (
          <video
            src={content.heroVideoUrl}
            poster={content.heroImageUrl}
            autoPlay
            loop
            muted
            playsInline
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <EditorialImage
            priority
            sizes="100vw"
            src={content.heroImageUrl}
            alt={content.brandName}
            className="object-cover object-center"
          />
        )}

        {/* Velo cálido editorial que preserva aire visual y legibilidad */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#262523]/80 via-[#262523]/45 to-[#262523]/25 sm:bg-gradient-to-r sm:from-[#262523]/80 sm:via-[#262523]/45 sm:to-transparent" />

        <div className="relative z-10 max-w-6xl mx-auto w-full px-5 sm:px-8 py-14 sm:py-24">
          <div className="max-w-2xl space-y-5 text-[#F5F4F0]">
            <div className="inline-flex items-center gap-2 rounded-pill bg-surface/15 backdrop-blur-md border border-surface/25 px-3.5 py-1.5 text-xs tracking-wide">
              <MapPin className="h-3.5 w-3.5 text-brand" />
              <span>{content.eyebrow}</span>
            </div>

            <h1 className="text-4xl sm:text-6xl lg:text-[64px] font-serif font-normal text-[#F5F4F0] leading-[1.06]">
              {content.slogan}
            </h1>

            <p className="text-sm sm:text-lg text-[#F5F4F0]/90 leading-relaxed max-w-xl">
              {content.subtitle}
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

            <div className="pt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#F5F4F0]/80">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-brand" />
                Clases de 60 min en camas Reformer
              </span>
              <span>· Reservá varios turnos de corrido</span>
              <span>· Elegí tu Coach favorita</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}