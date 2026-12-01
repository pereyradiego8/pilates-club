import { NextResponse } from "next/server";
import {
  runAllDailyJobsBundle,
  runReleaseCheckoutHoldsJob,
  runUpcomingClassRemindersJob,
} from "@/server/services/automation-jobs";

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  const expectedSecret = process.env.CRON_SECRET;
  const cronSecretIsStrong =
    Boolean(expectedSecret) &&
    (expectedSecret?.length ?? 0) >= 32 &&
    expectedSecret !== "pc_cron_secret_change_in_prod" &&
    !expectedSecret?.toLowerCase().includes("replace_");

  if (
    process.env.NODE_ENV === "production" &&
    (!cronSecretIsStrong || authHeader !== `Bearer ${expectedSecret}`)
  ) {
    return NextResponse.json({ error: "Unauthorized cron trigger" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const scope = searchParams.get("scope") ?? "daily";

  if (scope === "frequent") {
    const [holds, reminders] = await Promise.all([
      runReleaseCheckoutHoldsJob(),
      runUpcomingClassRemindersJob(),
    ]);
    return NextResponse.json({ ok: true, scope, holds, reminders });
  }

  const summary = await runAllDailyJobsBundle();
  return NextResponse.json({ ok: true, scope, summary });
}