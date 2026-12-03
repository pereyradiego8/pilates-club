import { eq, sql } from "drizzle-orm";
import { db, type DbTransaction } from "@/db";
import { scheduleExceptions } from "@/db/schema";
import { AR_TIMEZONE } from "@/lib/timezone";

async function lockSchedule(tx: DbTransaction) {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext('pilates.class_schedule'))`,
  );
}

export async function generateClassSessionsTx(
  tx: DbTransaction,
  daysAhead = 42,
) {
  if (!Number.isInteger(daysAhead) || daysAhead < 1 || daysAhead > 90) {
    throw new Error("Elegí un plazo de entre 1 y 90 días.");
  }
  await lockSchedule(tx);
  const result = await tx.execute(sql`
    WITH dates AS (
      SELECT (now() AT TIME ZONE ${AR_TIMEZONE})::date + n AS day
      FROM generate_series(0, ${daysAhead}::int - 1) AS n
    ), candidates AS (
      SELECT w.*, d.day, (d.day + w.start_time) AT TIME ZONE ${AR_TIMEZONE} AS start_utc
      FROM dates d
      JOIN weekly_schedules w ON w.day_of_week = extract(dow FROM d.day) AND w.is_active
      JOIN disciplines ds ON ds.id = w.discipline_id AND ds.is_active
      JOIN coaches c ON c.id = w.coach_id AND c.is_active
      WHERE NOT EXISTS (
        SELECT 1 FROM schedule_exceptions e WHERE e.is_cancelled AND e.exception_date = d.day
          AND (e.weekly_schedule_id IS NULL OR e.weekly_schedule_id = w.id)
      )
    )
    INSERT INTO class_sessions (weekly_schedule_id, discipline_id, coach_id, starts_at, ends_at, capacity_total)
    SELECT w.id, w.discipline_id, COALESCE((
      SELECT e.override_coach_id FROM schedule_exceptions e
      WHERE e.weekly_schedule_id = w.id AND e.exception_date = w.day
        AND NOT e.is_cancelled AND e.override_coach_id IS NOT NULL
      ORDER BY e.created_at DESC, e.id LIMIT 1
    ), w.coach_id), w.start_utc, w.start_utc + w.duration_minutes * interval '1 minute', w.capacity
    FROM candidates w
    WHERE w.start_utc > now() AND NOT EXISTS (
      SELECT 1 FROM class_sessions s WHERE s.weekly_schedule_id = w.id AND s.starts_at = w.start_utc
    )
  `);
  return { createdCount: result.count };
}

export function generateUpcomingClassSessions(daysAhead = 42) {
  return db.transaction((tx) => generateClassSessionsTx(tx, daysAhead));
}

// La marca distingue el cierre por excepción de una cancelación manual anterior.
const holidayMarker = "schedule_exception";
export const holidayClosedStatus = "HOLIDAY_CLOSED";

export async function closeStudioDay(date: string, reason: string) {
  return db.transaction(async (tx) => {
    await lockSchedule(tx);
    const sessions = await tx.execute<{ seats_occupied: number }>(sql`
      SELECT seats_occupied FROM class_sessions WHERE status = 'SCHEDULED' AND starts_at > now()
        AND (starts_at AT TIME ZONE ${AR_TIMEZONE})::date = ${date}::date ORDER BY id FOR UPDATE
    `);
    const occupiedSessions = sessions.filter((session) => session.seats_occupied > 0).length;
    await tx.execute(sql`
      INSERT INTO schedule_exceptions (exception_date, is_cancelled, reason)
      SELECT ${date}::date, true, ${reason} WHERE NOT EXISTS (
        SELECT 1 FROM schedule_exceptions WHERE exception_date = ${date}::date
          AND weekly_schedule_id IS NULL AND is_cancelled
      )
    `);
    await tx.execute(sql`
      UPDATE class_sessions SET
        status = CASE WHEN seats_occupied > 0 THEN ${holidayClosedStatus} ELSE 'CANCELLED' END,
        cancel_reason = ${holidayMarker}, lock_version = lock_version + 1
      WHERE status = 'SCHEDULED' AND starts_at > now()
        AND (starts_at AT TIME ZONE ${AR_TIMEZONE})::date = ${date}::date
    `);
    return { occupiedSessions };
  });
}

export async function reopenScheduleException(id: string) {
  return db.transaction(async (tx) => {
    await lockSchedule(tx);
    const [removed] = await tx
      .delete(scheduleExceptions)
      .where(eq(scheduleExceptions.id, id))
      .returning();
    if (!removed) return;
    await tx.execute(sql`
      UPDATE class_sessions s SET status = 'SCHEDULED', cancel_reason = NULL, lock_version = lock_version + 1
      WHERE s.cancel_reason = ${holidayMarker} AND s.status IN ('CANCELLED', ${holidayClosedStatus}) AND s.starts_at > now()
        AND (s.starts_at AT TIME ZONE ${AR_TIMEZONE})::date = ${removed.exceptionDate}::date
        AND (s.weekly_schedule_id IS NULL OR EXISTS (SELECT 1 FROM weekly_schedules w WHERE w.id = s.weekly_schedule_id AND w.is_active))
        AND NOT EXISTS (SELECT 1 FROM schedule_exceptions e WHERE e.is_cancelled AND e.exception_date = ${removed.exceptionDate}::date
          AND (e.weekly_schedule_id IS NULL OR e.weekly_schedule_id = s.weekly_schedule_id))
    `);
    await generateClassSessionsTx(tx);
  });
}
