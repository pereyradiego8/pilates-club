import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { formatDateAR } from "@/lib/timezone";
import { getPublicSiteData } from "@/server/queries/public-site";

export const dynamic = "force-dynamic";

export default async function TerminosPublicPage() {
  const { terms } = await getPublicSiteData();

  return (
    <main className="min-h-dvh py-12 px-5 sm:px-8 max-w-3xl mx-auto space-y-8">
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver al inicio
        </Link>
        <span className="rounded-pill bg-surface border border-border px-3 py-1 text-xs font-medium text-ink">
          {terms.versionNumber ? `Versión v${terms.versionNumber}` : "Pendiente de publicación"}
        </span>
      </div>

      <article className="card-editorial p-7 sm:p-10 space-y-6">
        <header className="space-y-2 border-b border-border pb-5">
          <p className="text-xs uppercase tracking-[0.2em] text-ink-muted">
            Pilates Club ® · Recoleta
          </p>
          <h1 className="text-3xl sm:text-4xl font-serif">{terms.title}</h1>
          {terms.publishedAt && <p className="text-xs text-ink-muted">
            Última actualización: {formatDateAR(terms.publishedAt, "d 'de' MMMM 'de' yyyy")}
          </p>}
        </header>

        <div className="whitespace-pre-line text-sm sm:text-base leading-relaxed text-ink">
          {terms.contentMarkdown}
        </div>
      </article>
    </main>
  );
}