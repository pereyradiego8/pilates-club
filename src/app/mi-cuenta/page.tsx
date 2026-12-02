import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { canSimulateFixedEnrollment } from "@/lib/mercadopago";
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
      "Consultá acá el estado de tu horario fijo y la fecha de tu próximo débito.";
    initialTab = "FIJO";
  } else if (params.pago === "aprobado") {
    initialBanner =
      "Consultá el estado de tu pago en Mis compras. Tus sesiones se acreditan cuando Mercado Pago confirma el cobro.";
    initialTab = "COMPRAS";
  } else if (params.pago === "revision") {
    initialBanner =
      "Consultá en Mis compras si tu transferencia está en revisión o acreditada.";
    initialTab = "COMPRAS";
  } else if (params.reservadas) {
    initialBanner = "Tus turnos confirmados aparecen en Mis reservas.";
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
          canSimulateFixedEnrollment={canSimulateFixedEnrollment()}
          initialBanner={initialBanner}
          initialTab={initialTab}
        />
      </main>
    </div>
  );
}