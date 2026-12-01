import { AdminTermsManager } from "@/components/admin/AdminTermsManager";
import { getAdminWorkspaceData } from "@/server/queries/public-site";

export default async function AdminTerminosPage() {
  const data = await getAdminWorkspaceData();

  return (
    <AdminTermsManager
      currentVersionNumber={data.terms.versionNumber}
      currentTitle={data.terms.title}
      currentContent={data.terms.contentMarkdown}
      history={data.termsHistory}
    />
  );
}

export const dynamic = "force-dynamic";
