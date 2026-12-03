import { isStaging } from "@/lib/integration-env";
import Link from "next/link";
import { DEFAULT_HERO_CONTENT } from "@/lib/fallback-data";
import { CoachesSection } from "@/components/home/CoachesSection";
import { DisciplinesCatalog } from "@/components/home/DisciplinesCatalog";
import { EventsSection } from "@/components/home/EventsSection";
import { FaqSection } from "@/components/home/FaqSection";
import { Footer } from "@/components/home/Footer";
import { HeroSection } from "@/components/home/HeroSection";
import { ImportantInfoSection } from "@/components/home/ImportantInfoSection";
import { Navbar } from "@/components/home/Navbar";
import { PacksSection } from "@/components/home/PacksSection";
import { getPublicSiteData } from "@/server/queries/public-site";

export const dynamic = "force-dynamic";

export default async function HomeEditorialPage() {
  const data = await getPublicSiteData();
  const startingPack = [...data.packs].sort((a, b) => a.priceArs - b.priceArs)[0];

  return (
    <div className="min-h-dvh flex flex-col bg-canvas">
      <Navbar brandName={data.hero.brandName} />

      <main className="flex-1">
        <HeroSection
          content={data.hero}
          startingPack={startingPack}
          showSampleLabel={isStaging() && !data.hero.heroVideoUrl && data.hero.heroImageUrl === DEFAULT_HERO_CONTENT.heroImageUrl}
        />
        <PacksSection packs={data.packs} preview={!data.isLiveDb && isStaging()} />
        <DisciplinesCatalog disciplines={data.disciplines} />
        <CoachesSection coaches={data.coaches} />
        <EventsSection events={data.events} whatsappLink={data.contactFooter.whatsappLink} isDemo={!data.isLiveDb} />
        <ImportantInfoSection content={data.importantInfo} />
        <FaqSection faqs={data.faqs} />
      </main>

      <Footer
        contact={data.contactFooter}
        termsVersionNumber={data.terms.versionNumber}
      />

      {/* Barra fija Mobile-First para conversión directa (85%+ tráfico celular) */}
      <div className="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-surface/95 backdrop-blur-md border-t border-border px-4 py-2.5 flex items-center gap-2.5 shadow-floating">
        <a href="#packs" className="btn-secondary flex-1 !min-h-[42px] !py-2 text-xs text-center">
          Ver precios
        </a>
        <Link href="/reservar" className="btn-primary flex-1 !min-h-[42px] !py-2 text-xs text-center">
          Reservar clase
        </Link>
      </div>
    </div>
  );
}