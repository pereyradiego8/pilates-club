import { AdminContentManager } from "@/components/admin/AdminContentManager";
import { getAdminWorkspaceData } from "@/server/queries/public-site";

export default async function AdminContenidoPage() {
  const data = await getAdminWorkspaceData();

  return (
    <AdminContentManager
      hero={data.hero}
      importantInfo={data.importantInfo}
      contactFooter={data.contactFooter}
      faqs={data.faqs}
      testimonials={data.testimonials}
      gallery={data.gallery}
    />
  );
}

export const dynamic = "force-dynamic";
