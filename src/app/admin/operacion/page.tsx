import { AdminStudentDirectory } from "@/components/admin/AdminStudentDirectory";
import { getAdminStudentsData } from "@/server/queries/admin-students";
import { getCurrentTermsVersion } from "@/server/actions/terms";
import { formatTimeAR } from "@/lib/timezone";
import { AdminOperationsClient } from "@/components/admin/AdminOperationsClient";
import { getAdminDailyOperationsData } from "@/server/queries/booking-portal";

export const dynamic = "force-dynamic";

export default async function AdminOperacionPage({
  searchParams,
}: {
  searchParams: Promise<{ fecha?: string; buscar?: string; pagina?: string; alumna?: string }>;
}) {
  const params = await searchParams;
  const data = await getAdminDailyOperationsData(params.fecha);
  const directory = data.isLiveDb ? await getAdminStudentsData(params) : null;
  const terms = directory?.student ? await getCurrentTermsVersion() : null;

  return (
    <>
      <AdminOperationsClient
        selectedDateAR={data.selectedDateAR}
        sessions={data.sessions}
        vouchers={data.vouchers}
        paymentsInReview={data.paymentsInReview}
        pendingTransferOrders={data.pendingTransferOrders}
      />
      {directory && <div className="mt-8">
        <AdminStudentDirectory directory={directory} date={data.selectedDateAR} terms={terms && {
          versionNumber: terms.versionNumber, title: terms.title, contentMarkdown: terms.contentMarkdown,
        }} sessions={data.sessions.filter((session) => session.status === "SCHEDULED" &&
          session.seatsOccupied < session.capacityTotal && new Date(session.startsAtIso) > new Date())
          .map((session) => ({
            id: session.id, label: `${formatTimeAR(session.startsAtIso)} · ${session.disciplineName} · ${session.coachName}`,
          }))} />
      </div>}
    </>
  );
}