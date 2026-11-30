import Link from "next/link";
import {
  BellRing,
  BookOpenCheck,
  CalendarRange,
  ClipboardCheck,
  ExternalLink,
  FileText,
  LayoutDashboard,
  Package,
} from "lucide-react";
import { isDatabaseConfigured } from "@/server/queries/public-site";

const ADMIN_NAV = [
  { href: "/admin", label: "Resumen", icon: LayoutDashboard },
  { href: "/admin/operacion", label: "Operación, Asistencia & Vouchers", icon: ClipboardCheck },
  { href: "/admin/comercial", label: "Packs, Extras Spa & Cupones", icon: Package },
  { href: "/admin/automatizaciones", label: "Horarios Fijos & WhatsApp", icon: BellRing },
  { href: "/admin/estudio", label: "Disciplinas, Coaches & Grilla", icon: CalendarRange },
  { href: "/admin/contenido", label: "CMS & Contenido Web", icon: FileText },
  { href: "/admin/terminos", label: "Términos Legales", icon: BookOpenCheck },
];

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const liveDb = isDatabaseConfigured();

  return (
    <div className="min-h-dvh bg-canvas flex flex-col">
      {!liveDb && (
        <div className="bg-status-waitlistBg border-b border-status-waitlist/30 px-4 py-2.5 text-center text-xs text-ink">
          <strong className="font-semibold">Modo Vista Previa Local:</strong> Todos los módulos (Reservas, Upsells Spa, Cupones, Horarios Fijos -10d y Logs de WhatsApp) funcionan en memoria local. Configurá <code>DATABASE_URL</code> en <code>.env.local</code> para persistencia PostgreSQL.
        </div>
      )}

      <header className="bg-surface border-b border-border sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link href="/admin" className="font-serif text-2xl text-ink">
              Pilates Club ®
            </Link>
            <span className="rounded-pill bg-canvas border border-border px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
              Admin Autogestionable
            </span>
          </div>

          <Link
            href="/"
            target="_blank"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink"
          >
            Ver sitio público
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>

        <nav className="max-w-7xl mx-auto px-4 sm:px-8 flex items-center gap-1 overflow-x-auto border-t border-border/60 py-2">
          {ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-pill text-xs font-medium text-ink-muted hover:text-ink hover:bg-canvas whitespace-nowrap transition-colors"
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-8">
        {children}
      </main>
    </div>
  );
}