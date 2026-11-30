import { AdminAutomationsClient } from "@/components/admin/AdminAutomationsClient";
import { getAdminAutomationsMonitorData } from "@/server/queries/booking-portal";

export const dynamic = "force-dynamic";

export default async function AdminAutomatizacionesPage() {
  const data = await getAdminAutomationsMonitorData();

  return (
    <AdminAutomationsClient
      subscriptions={data.subscriptions}
      notifications={data.notifications}
    />
  );
}