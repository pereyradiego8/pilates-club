import { runEmailDeliveryChecks, runNotificationQueueJob } from "@/server/services/notifications";
import { inngest } from "./client";
import {
  runExpireUserPacksJob,
  runGenerateClassSessionsJob,
  runPackExpiryRemindersJob,
  runPreBilling48hNoticeJob,
  runReleaseCheckoutHoldsJob,
  runUpcomingClassRemindersJob,
} from "@/server/services/automation-jobs";
import { runFixedSubscriptionsCutoffSweep } from "@/server/services/fixed-subscriptions-engine";

export const releaseCheckoutHoldDelayedFn = inngest.createFunction(
  { id: "release-checkout-hold-delayed" },
  { event: "pilates/checkout.hold.created" },
  async ({ step }) => {
    await step.sleep("wait-10-min-hold-window", "10m");
    return await step.run("release-expired-holds", async () => {
      return await runReleaseCheckoutHoldsJob();
    });
  }
);

export const expirePacksCronFn = inngest.createFunction(
  { id: "cron-expire-user-packs" },
  { cron: "TZ=America/Argentina/Buenos_Aires 5 0 * * *" },
  async ({ step }) => {
    await step.run("generate-upcoming-classes", runGenerateClassSessionsJob);
    return await step.run("expire-packs", async () => {
      return await runExpireUserPacksJob();
    });
  }
);

export const subscriptionsCutoffCronFn = inngest.createFunction(
  { id: "cron-subscriptions-cutoff" },
  { cron: "TZ=America/Argentina/Buenos_Aires 10 0 * * *" },
  async ({ step }) => {
    return await step.run("cutoff-unpaid-or-cancelled-fixed-slots", async () => {
      return await runFixedSubscriptionsCutoffSweep();
    });
  }
);

export const morningRemindersCronFn = inngest.createFunction(
  { id: "cron-morning-pack-and-debit-reminders" },
  { cron: "TZ=America/Argentina/Buenos_Aires 0 10 * * *" },
  async ({ step }) => {
    const packReminders = await step.run("pack-7d-3d-warnings", async () => {
      return await runPackExpiryRemindersJob();
    });
    const debitReminders = await step.run("debit-48h-notices", async () => {
      return await runPreBilling48hNoticeJob();
    });
    return { packReminders, debitReminders };
  }
);

export const upcomingClassesCronFn = inngest.createFunction(
  { id: "cron-upcoming-class-reminders" },
  { cron: "TZ=America/Argentina/Buenos_Aires */30 * * * *" },
  async ({ step }) => {
    await step.run("sweep-holds", async () => runReleaseCheckoutHoldsJob());
    const reminders = await step.run("send-18h-class-reminders", runUpcomingClassRemindersJob);
    const queue = await step.run("retry-notifications", runNotificationQueueJob);
    await step.run("check-email-delivery", runEmailDeliveryChecks);
    return { reminders, queue };
  }
);

export const inngestFunctions = [
  releaseCheckoutHoldDelayedFn,
  expirePacksCronFn,
  subscriptionsCutoffCronFn,
  morningRemindersCronFn,
  upcomingClassesCronFn,
];