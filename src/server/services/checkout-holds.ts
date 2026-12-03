import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db, type DbTransaction } from "@/db";
import { classSessions, coaches, disciplines, notificationLogs, users, waitlistEntries, webhookEvents } from "@/db/schema";
import { sendWaitlistSpotReleasedAlert } from "./notifications";

const alertTopic = "expired_checkout_waitlist";

export async function releaseExpiredCheckoutHolds(tx: DbTransaction) {
  const [result] = await tx.execute<{ count: number }>(sql`
    WITH expired AS (
      SELECT b.id FROM bookings b
      LEFT JOIN booking_batches bb ON bb.id = b.batch_id
      LEFT JOIN orders o ON o.id = bb.order_id
      WHERE b.status = 'PENDING_PAYMENT_HOLD' AND b.hold_expires_at < now()
        AND (o.id IS NULL OR o.payment_status <> 'APPROVED')
      FOR UPDATE OF b SKIP LOCKED
    ), released AS (
      UPDATE bookings b SET status = 'CANCELLED_EARLY_RECOVERED', cancelled_at = now()
      FROM expired WHERE b.id = expired.id RETURNING b.class_session_id
    ), released_counts AS (
      SELECT class_session_id, count(*)::int AS seats FROM released GROUP BY class_session_id
    ), reopened AS (
      UPDATE class_sessions c
      SET seats_occupied = GREATEST(0, c.seats_occupied - r.seats), lock_version = c.lock_version + r.seats
      FROM released_counts r WHERE c.id = r.class_session_id
      RETURNING c.id, c.status, c.starts_at
    ), queued AS (
      INSERT INTO webhook_events (provider, external_event_id, event_topic, resource_id, signature_valid, payload, status)
      SELECT 'INTERNAL', 'expired-checkout-waitlist:' || w.id, ${alertTopic}, w.id::text,
        false, '{}'::jsonb, 'PENDING'
      FROM reopened c JOIN waitlist_entries w ON w.class_session_id = c.id
      WHERE w.status = 'WAITING' AND c.status = 'SCHEDULED' AND c.starts_at > now()
      ON CONFLICT (external_event_id) DO NOTHING
    )
    SELECT count(*)::int AS count FROM released
  `);
  return result.count;
}

export async function notifyExpiredCheckoutWaitlist() {
  const pending = and(eq(webhookEvents.provider, "INTERNAL"),
    eq(webhookEvents.eventTopic, alertTopic), inArray(webhookEvents.status, ["PENDING", "FAILED"]));
  const tasks = await db.select({ id: webhookEvents.id }).from(webhookEvents)
    .where(pending).orderBy(asc(webhookEvents.processedAt)).limit(25);

  let notifiedCount = 0;
  for (const task of tasks) {
    await db.transaction(async (tx) => {
      const [claimed] = await tx.select({ entryId: webhookEvents.resourceId }).from(webhookEvents)
        .where(and(eq(webhookEvents.id, task.id), pending)).for("update", { skipLocked: true });
      if (!claimed) return;

      const [entry] = await tx.select({
        waitlistEntryId: waitlistEntries.id, userId: users.id, fullName: users.fullName,
        email: users.email, phoneE164: users.phoneE164, whatsappOptIn: users.whatsappOptIn,
        disciplineName: disciplines.name, coachName: coaches.name, startsAt: classSessions.startsAt,
        sessionStatus: classSessions.status,
        seatsOccupied: classSessions.seatsOccupied, capacityTotal: classSessions.capacityTotal,
      }).from(waitlistEntries)
        .innerJoin(users, eq(users.id, waitlistEntries.userId))
        .innerJoin(classSessions, eq(classSessions.id, waitlistEntries.classSessionId))
        .innerJoin(disciplines, eq(disciplines.id, classSessions.disciplineId))
        .innerJoin(coaches, eq(coaches.id, classSessions.coachId))
        .where(and(eq(waitlistEntries.id, claimed.entryId), eq(waitlistEntries.status, "WAITING")))
        .for("update", { of: waitlistEntries });

      let errorMessage: string | null = null;
      const now = new Date();
      if (entry && entry.sessionStatus === "SCHEDULED" && entry.startsAt > now) {
        if (entry.seatsOccupied >= entry.capacityTotal) {
          await tx.update(webhookEvents).set({ processedAt: now }).where(eq(webhookEvents.id, task.id));
          return;
        }
        try {
          const [sent] = await tx.select({ id: notificationLogs.id }).from(notificationLogs)
            .where(eq(notificationLogs.dedupKey, `waitlist_spot:${entry.waitlistEntryId}`));
          if (!sent) {
            const result = await sendWaitlistSpotReleasedAlert({ ...entry, requireProviderDelivery: true });
            if (!result.sent && result.channelUsed !== "DUPLICATE") throw new Error("Entrega de aviso sin confirmar.");
            if (result.sent) notifiedCount++;
          }
          await tx.update(waitlistEntries).set({ status: "NOTIFIED", notifiedAt: now })
            .where(eq(waitlistEntries.id, entry.waitlistEntryId));
        } catch (error) {
          errorMessage = error instanceof Error ? error.message.slice(0, 500) : "No se pudo enviar el aviso.";
        }
      }
      await tx.update(webhookEvents).set({
        status: errorMessage === null ? "PROCESSED" : "FAILED", errorMessage, processedAt: now,
      }).where(eq(webhookEvents.id, task.id));
    });
  }
  return notifiedCount;
}
