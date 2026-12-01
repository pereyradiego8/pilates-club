import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getAdminWorkspaceData } from "@/server/queries/public-site";

export default async function AdminOverviewPage() {
  const data = await getAdminWorkspaceData();

  const stats = [
    {
      label: "Disciplinas en catálogo",
      value: data.allDisciplines.length,
      href: "/admin/estudio",
    },
    {
      label: "Coaches del estudio",
      value: data.allCoaches.length,
      href: "/admin/estudio",
    },
    {
      label: "Packs configurados",
      value: data.allPacks.length,
      href: "/admin/comercial",
    },
    {
      label: "Eventos / Workshops",
      value: data.allEvents.length,
      href: "/admin/comercial",
    },
  ];

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-3xl sm:text-4xl font-serif">
          Panel de Gestión · Pilates Club ®
        </h1>
        <p className="text-sm text-ink-muted">
          Administrá el contenido editorial del sitio, tus Coaches, disciplinas, grilla semanal, packs y términos vigentes sin depender de código.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((st) => (
          <Link
            key={st.label}
            href={st.href}
            className="card-editorial p-6 space-y-2 hover:border-ink/40 transition-colors group"
          >
            <p className="text-xs uppercase tracking-wider text-ink-muted">
              {st.label}
            </p>
            <div className="flex items-end justify-between">
              <span className="text-4xl font-serif text-ink">{st.value}</span>
              <ArrowRight className="h-4 w-4 text-ink-muted group-hover:translate-x-0.5 transition-transform" />
            </div>
          </Link>
        ))}
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <div className="card-editorial p-6 space-y-3">
          <h2 className="text-2xl font-serif">CMS Editorial & Reglas visibles</h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            Editá el slogan y foto/video del Hero, la sección fija de <strong>Información Importante</strong> (política de 6 horas, vencimientos y débito anticipado), galería multimedia, FAQs y testimonios.
          </p>
          <Link href="/admin/contenido" className="btn-primary !min-h-[40px] text-xs">
            Editar contenido web
          </Link>
        </div>

        <div className="card-editorial p-6 space-y-3">
          <h2 className="text-2xl font-serif">Versión Legal Activa: v{data.terms.versionNumber}</h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            Cada cambio que guardás en los Términos y Condiciones incrementa automáticamente el número de versión y genera un hash SHA-256 para respaldar cada compra y reserva.
          </p>
          <Link href="/admin/terminos" className="btn-secondary !min-h-[40px] text-xs">
            Gestionar Términos y Condiciones
          </Link>
        </div>
      </div>
    </div>
  );
}

export const dynamic = "force-dynamic";
