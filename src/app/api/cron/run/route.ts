import { runEmailDeliveryChecks, runNotificationQueueJob } from "@/server/services/notifications";
import { schedulerMode } from "@/lib/integration-env";
import { isDatabaseConfigured } from "@/server/queries/public-site";
import { NextResponse } from "next/server";
import {
  runAllDailyJobsBundle,
  runReleaseCheckoutHoldsJob,
  runPreBilling48hNoticeJob,
  runUpcomingClassRemindersJob,
} from "@/server/services/automation-jobs";

function cronAuthorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  return Boolean(secret && secret.length >= 32 &&
    secret !== "pc_cron_secret_change_in_prod" && !secret.toLowerCase().includes("replace_") &&
    request.headers.get("authorization") === `Bearer ${secret}`);
}

export function GET(request: Request) {
  return trigger(request, "vercel");
}

export function POST(request: Request) {
  return trigger(request, "manual");
}

async function trigger(request: Request, mode: "vercel" | "manual") {
  if (schedulerMode() !== mode || !cronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized cron trigger" }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Cron sin base configurada." }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const scope = searchParams.get("scope") ?? "daily";

  if (scope !== "daily" && scope !== "frequent") {
    return NextResponse.json({ error: "Tarea desconocida." }, { status: 400 });
  }

  if (scope === "frequent") {
    const [holds, reminders, debitNotices] = await Promise.all([
      runReleaseCheckoutHoldsJob(),
      runUpcomingClassRemindersJob(),
      runPreBilling48hNoticeJob(),
    ]);
    const queue = await runNotificationQueueJob();
    await runEmailDeliveryChecks();
    return NextResponse.json({ ok: true, scope, holds, reminders, debitNotices, queue });
  }

  const summary = await runAllDailyJobsBundle();
  return NextResponse.json({ ok: true, scope, summary });
}