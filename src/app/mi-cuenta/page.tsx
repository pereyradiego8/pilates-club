import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AlumnaPortalClient } from "@/components/portal/AlumnaPortalClient";
import { getAlumnaPortalData } from "@/server/queries/booking-portal";

export const dynamic = "force-dynamic";

export default async function MiCuentaPage({
  searchParams,
}: {
  searchParams: Promise<{
    pago?: string;
    reservadas?: string;
    suscripcion?: string;
  }>;
}) {
  const params = await searchParams;
  const portalData = await getAlumnaPortalData();

  if (!portalData) {
    redirect("/ingresar?next=/mi-cuenta");
  }

  let initialBanner: string | null = null;
  let initialTab: "RESERVAS" | "PACKS" | "FIJO" | "COMPRAS" | "WHATSAPP" =
    "RESERVAS";

  if (params.suscripcion === "activa") {
    initialBanner =
      "¡Tu Horario Fijo semanal quedó activado con éxito! El próximo débito automático quedó programado 10 días antes del cierre de tu ciclo.";
    initialTab = "FIJO";
  } else if (params.pago === "aprobado") {
    initialBanner =
      "¡Pago acreditado automáticamente! Tus sesiones y vouchers adicionales ya están listos para usar.";
    initialTab = portalData.vouchers.length > 0 ? "COMPRAS" : "RESERVAS";
  } else if (params.pago === "revision") {
    initialBanner =
      "Recibimos tu aviso de transferencia. Al validarse en administración se acreditarán tus sesiones automáticamente.";
    initialTab = "COMPRAS";
  } else if (params.reservadas) {
    initialBanner = `¡Listo! Confirmamos tus ${params.reservadas} turnos seleccionados.`;
  }

  return (
    <div className="min-h-dvh bg-canvas flex flex-col">
      <header className="bg-surface border-b border-border sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs sm:text-sm text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" />
            Inicio
          </Link>
          <Link href="/" className="font-serif text-2xl text-ink">
            Pilates Club ®
          </Link>
          <Link
            href="/reservar"
            className="text-xs font-medium text-ink underline"
          >
            Ir a agenda
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-8 py-8">
        <AlumnaPortalClient
          data={portalData}
          initialBanner={initialBanner}
          initialTab={initialTab}
        />
      </main>
    </div>
  );
}