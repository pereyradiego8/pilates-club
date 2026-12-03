"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

export default function SiteError({ reset }: { reset: () => void }) {
  const router = useRouter();
  return (
    <main className="mx-auto max-w-xl space-y-4 px-5 py-16">
      <h1 className="font-serif text-3xl">No pudimos cargar esta página</h1>
      <p className="text-sm text-ink-muted">La información no está disponible en este momento. Volvé a intentar en unos instantes.</p>
      <div className="flex flex-wrap gap-3">
        <button className="btn-primary" onClick={() => { router.refresh(); reset(); }}>Volver a intentar</button>
        <Link href="/" className="btn-secondary">Ir al inicio</Link>
      </div>
    </main>
  );
}
