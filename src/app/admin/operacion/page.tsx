import { AdminOperationsClient } from "@/components/admin/AdminOperationsClient";
import { getAdminDailyOperationsData } from "@/server/queries/booking-portal";

export const dynamic = "force-dynamic";

export default async function AdminOperacionPage({
  searchParams,
}: {
  searchParams: Promise<{ fecha?: string }>;
}) {
  const params = await searchParams;
  const data = await getAdminDailyOperationsData(params.fecha);

  return (
    <AdminOperationsClient
      selectedDateAR={data.selectedDateAR}
      sessions={data.sessions}
      students={data.students}
      vouchers={data.vouchers}
      couponPaymentsInReview={data.couponPaymentsInReview}
      pendingTransferOrders={data.pendingTransferOrders}
    />
  );
}