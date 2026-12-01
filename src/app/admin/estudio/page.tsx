import { AdminStudioManager } from "@/components/admin/AdminStudioManager";
import { getAdminWorkspaceData } from "@/server/queries/public-site";

export default async function AdminEstudioPage() {
  const data = await getAdminWorkspaceData();

  return (
    <AdminStudioManager
      disciplines={data.allDisciplines}
      coaches={data.allCoaches}
      weeklySchedules={data.weeklySchedules}
      scheduleExceptions={data.scheduleExceptions}
    />
  );
}

export const dynamic = "force-dynamic";
