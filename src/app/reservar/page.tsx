import Link from "next/link";
import { ArrowLeft, User } from "lucide-react";
import { BookingExplorerClient } from "@/components/booking/BookingExplorerClient";
import { getBookingExplorerData } from "@/server/queries/booking-portal";

export const dynamic = "force-dynamic";

export default async function ReservarPage({
  searchParams,
}: {
  searchParams: Promise<{
    modo?: string;
    coach?: string;
    disciplina?: string;
    pack?: string;
  }>;
}) {
  const params = await searchParams;
  const explorerData = await getBookingExplorerData();

  return (
    <div className="min-h-dvh bg-canvas flex flex-col">
      <header className="sticky top-0 z-30 bg-canvas/90 backdrop-blur-md border-b border-border">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs sm:text-sm text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" />
            Volver al inicio
          </Link>

          <Link href="/" className="font-serif text-2xl text-ink">
            Pilates Club ®
          </Link>

          <Link
            href="/mi-cuenta"
            className="inline-flex items-center gap-1.5 rounded-pill border border-border bg-surface px-3.5 py-1.5 text-xs font-medium text-ink hover:border-ink/40"
          >
            <User className="h-3.5 w-3.5" />
            Mi cuenta ({explorerData.usableCredits})
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-8">
        <BookingExplorerClient
          initialMode={params.modo === "coach" ? "COACH" : "DISCIPLINE"}
          initialDisciplineSlug={params.disciplina ?? null}
          initialCoachSlug={params.coach ?? null}
          initialPackId={params.pack ?? null}
          isLiveDb={explorerData.isLiveDb}
          isAuthenticated={explorerData.isAuthenticated}
          usableCredits={explorerData.usableCredits}
          disciplines={explorerData.disciplines}
          coaches={explorerData.coaches}
          packs={explorerData.packs}
          addons={explorerData.addons}
          terms={explorerData.terms}
          sessions={explorerData.sessions}
        />
      </main>
    </div>
  );
}