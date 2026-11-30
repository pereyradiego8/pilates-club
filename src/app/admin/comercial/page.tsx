import { AdminCommercialManager } from "@/components/admin/AdminCommercialManager";
import { getAdminWorkspaceData } from "@/server/queries/public-site";

export const dynamic = "force-dynamic";

export default async function AdminComercialPage() {
  const data = await getAdminWorkspaceData();

  return (
    <AdminCommercialManager
      packs={data.allPacks}
      addons={data.allAddons}
      coupons={data.allCoupons}
      events={data.allEvents}
      coaches={data.allCoaches}
    />
  );
}