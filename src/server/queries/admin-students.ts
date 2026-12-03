import "server-only";

import { and, asc, desc, eq, gt, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { bookings, classSessions, disciplines, fixedSubscriptions, orders, packPlans, sessionLedger, userPacks, users } from "@/db/schema";
import { requireAdminOrStaff } from "@/server/actions/admin-guard";

const pageSize = 25;

export async function getAdminStudentsData(input: { buscar?: string; pagina?: string; alumna?: string }) {
  const query = (typeof input.buscar === "string" ? input.buscar : "").trim().slice(0, 120);
  const page = Math.max(1, Math.min(100_000, parseInt(input.pagina ?? "", 10) || 1));
  const studentId = z.string().uuid().safeParse(input.alumna);

  await requireAdminOrStaff();
  const profileFields = { id: users.id, fullName: users.fullName, email: users.email, phone: users.phoneE164 };
  const matches = and(eq(users.role, "ALUMNA"), query ? or(
    sql`strpos(lower(${users.fullName}), lower(${query})) > 0`,
    sql`strpos(lower(${users.email}), lower(${query})) > 0`,
  ) : undefined);
  const [rows, [profile]] = await Promise.all([
    db.select(profileFields).from(users).where(matches).orderBy(asc(users.fullName), asc(users.id))
      .offset((page - 1) * pageSize).limit(pageSize + 1),
    studentId.success
      ? db.select(profileFields).from(users).where(and(eq(users.id, studentId.data), eq(users.role, "ALUMNA"))).limit(1)
      : Promise.resolve([]),
  ]);

  const directory = { query, page, hasNext: rows.length > pageSize, students: rows.slice(0, pageSize) };
  if (!profile) return { ...directory, student: null };

  const now = new Date();
  const [packs, reservations, purchases, movements, subscriptions] = await Promise.all([
    db.select({
      id: userPacks.id, name: packPlans.name, status: userPacks.status,
      remaining: userPacks.sessionsRemaining, initial: userPacks.sessionsInitial, expiresAt: userPacks.expiresAt,
      usable: sql<boolean>`coalesce(${and(
        sql`${userPacks.status} IN ('ACTIVE', 'PENDING_FIRST_USE')`,
        or(isNull(userPacks.activatedAt), lte(userPacks.activatedAt, now)),
        or(isNull(userPacks.expiresAt), gt(userPacks.expiresAt, now)),
      )}, false)`,
    }).from(userPacks).innerJoin(packPlans, eq(packPlans.id, userPacks.packPlanId))
      .where(eq(userPacks.userId, profile.id)).orderBy(desc(userPacks.purchasedAt)),
    db.select({ id: bookings.id, name: disciplines.name, startsAt: classSessions.startsAt, status: bookings.status })
      .from(bookings).innerJoin(classSessions, eq(classSessions.id, bookings.classSessionId))
      .innerJoin(disciplines, eq(disciplines.id, classSessions.disciplineId))
      .where(eq(bookings.userId, profile.id)).orderBy(desc(classSessions.startsAt)).limit(20),
    db.select({ id: orders.id, number: orders.orderNumber, status: orders.paymentStatus,
      total: orders.totalArs, date: orders.createdAt })
      .from(orders).where(eq(orders.userId, profile.id)).orderBy(desc(orders.createdAt)).limit(20),
    db.select({ id: sessionLedger.id, kind: sessionLedger.movementType, delta: sessionLedger.delta,
      balance: sessionLedger.balanceAfter, notes: sessionLedger.notes, date: sessionLedger.createdAt,
      actor: users.fullName })
      .from(sessionLedger).leftJoin(users, eq(users.id, sessionLedger.performedBy))
      .where(eq(sessionLedger.userId, profile.id)).orderBy(desc(sessionLedger.createdAt)).limit(20),
    db.select({ id: fixedSubscriptions.id, name: packPlans.name, status: fixedSubscriptions.status,
      end: fixedSubscriptions.currentServiceEnd, nextBilling: fixedSubscriptions.nextBillingDate })
      .from(fixedSubscriptions).innerJoin(packPlans, eq(packPlans.id, fixedSubscriptions.packPlanId))
      .where(eq(fixedSubscriptions.userId, profile.id)).orderBy(desc(fixedSubscriptions.createdAt)).limit(20),
  ]);

  return { ...directory, student: { profile, packs, reservations, purchases, movements, subscriptions } };
}
