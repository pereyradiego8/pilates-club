"use server";

import { TZDate } from "@date-fns/tz";
import { addDays, format } from "date-fns";
import { and, eq, gte, lte } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import {
  classSessions,
  coaches,
  disciplines,
  events,
  packPlans,
  scheduleExceptions,
  weeklySchedules,
} from "@/db/schema";
import { AR_TIMEZONE, toArgentinaTime } from "@/lib/timezone";
import { requireAdminOrStaff } from "./admin-guard";

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

// 1. DISCIPLINAS
const disciplineSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2, "Ingresá el nombre de la disciplina."),
  shortDescription: z.string().trim().min(10, "Ingresá una descripción breve."),
  fullDescription: z.string().trim().min(20, "Ingresá la descripción completa para 'Más info'."),
  intensityLevel: z.string().trim().default("Todos los niveles"),
  durationMinutes: z.coerce.number().int().min(30).max(180).default(60),
  defaultCapacity: z.coerce.number().int().min(1).max(30).default(8),
  coverImageUrl: z.string().trim().optional(),
  sortOrder: z.coerce.number().int().default(0),
});

export async function saveDisciplineAction(rawInput: unknown) {
  try {
    await requireAdminOrStaff();
    const data = disciplineSchema.parse(rawInput);
    const slug = slugify(data.name);

    if (data.id) {
      await db
        .update(disciplines)
        .set({
          name: data.name,
          shortDescription: data.shortDescription,
          fullDescription: data.fullDescription,
          intensityLevel: data.intensityLevel,
          durationMinutes: data.durationMinutes,
          defaultCapacity: data.defaultCapacity,
          coverImageUrl: data.coverImageUrl || null,
          sortOrder: data.sortOrder,
        })
        .where(eq(disciplines.id, data.id));
    } else {
      await db.insert(disciplines).values({
        slug: `${slug}-${Date.now().toString(36).slice(-4)}`,
        name: data.name,
        shortDescription: data.shortDescription,
        fullDescription: data.fullDescription,
        intensityLevel: data.intensityLevel,
        durationMinutes: data.durationMinutes,
        defaultCapacity: data.defaultCapacity,
        coverImageUrl: data.coverImageUrl || null,
        sortOrder: data.sortOrder,
        isActive: true,
      });
    }

    revalidatePath("/");
    revalidatePath("/admin/estudio");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "No se pudo guardar la disciplina.",
    };
  }
}

export async function toggleDisciplineActiveAction(id: string, isActive: boolean) {
  try {
    await requireAdminOrStaff();
    await db.update(disciplines).set({ isActive }).where(eq(disciplines.id, id));
    revalidatePath("/");
    revalidatePath("/admin/estudio");
    return { ok: true as const };
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : "Error al actualizar." };
  }
}

// 2. COACHES
const coachSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2, "Ingresá el nombre de la Coach."),
  bio: z.string().trim().min(15, "Ingresá la bio de la Coach."),
  photoUrl: z.string().url("Ingresá una URL de foto válida."),
  specialtiesCsv: z.string().trim().default(""),
  instagramHandle: z.string().trim().optional(),
  sortOrder: z.coerce.number().int().default(0),
});

export async function saveCoachAction(rawInput: unknown) {
  try {
    await requireAdminOrStaff();
    const data = coachSchema.parse(rawInput);
    const specialties = data.specialtiesCsv
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    if (data.id) {
      await db
        .update(coaches)
        .set({
          name: data.name,
          bio: data.bio,
          photoUrl: data.photoUrl,
          specialties,
          instagramHandle: data.instagramHandle || null,
          sortOrder: data.sortOrder,
        })
        .where(eq(coaches.id, data.id));
    } else {
      await db.insert(coaches).values({
        slug: `${slugify(data.name)}-${Date.now().toString(36).slice(-4)}`,
        name: data.name,
        bio: data.bio,
        photoUrl: data.photoUrl,
        specialties,
        instagramHandle: data.instagramHandle || null,
        sortOrder: data.sortOrder,
        isActive: true,
      });
    }

    revalidatePath("/");
    revalidatePath("/admin/estudio");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "No se pudo guardar la Coach.",
    };
  }
}

export async function toggleCoachActiveAction(id: string, isActive: boolean) {
  try {
    await requireAdminOrStaff();
    await db.update(coaches).set({ isActive }).where(eq(coaches.id, id));
    revalidatePath("/");
    revalidatePath("/admin/estudio");
    return { ok: true as const };
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : "Error al actualizar." };
  }
}

// 3. GRILLA HORARIA SEMANAL Y FERIADOS / SUPLENCIAS
const weeklyScheduleSchema = z.object({
  dayOfWeek: z.coerce.number().int().min(0).max(6),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, "Formato HH:MM inválido."),
  durationMinutes: z.coerce.number().int().min(30).max(120).default(60),
  disciplineId: z.string().uuid("Elegí una disciplina."),
  coachId: z.string().uuid("Elegí una Coach."),
  capacity: z.coerce.number().int().min(1).max(30).default(8),
  allowsFixedSlot: z.boolean().default(true),
});

export async function createWeeklyScheduleAction(rawInput: unknown) {
  try {
    await requireAdminOrStaff();
    const data = weeklyScheduleSchema.parse(rawInput);

    await db.insert(weeklySchedules).values({
      dayOfWeek: data.dayOfWeek,
      startTime: `${data.startTime}:00`,
      durationMinutes: data.durationMinutes,
      disciplineId: data.disciplineId,
      coachId: data.coachId,
      capacity: data.capacity,
      allowsFixedSlot: data.allowsFixedSlot,
      isActive: true,
    });

    revalidatePath("/admin/estudio");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "No se pudo agregar el horario semanal.",
    };
  }
}

export async function deleteWeeklyScheduleAction(id: string) {
  try {
    await requireAdminOrStaff();
    await db.delete(weeklySchedules).where(eq(weeklySchedules.id, id));
    revalidatePath("/admin/estudio");
    return { ok: true as const };
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : "Error al eliminar horario." };
  }
}

const exceptionSchema = z.object({
  exceptionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida."),
  reason: z.string().trim().min(2, "Indicá el motivo (ej. Feriado Nacional)."),
});

export async function createHolidayBlockAction(rawInput: unknown) {
  try {
    await requireAdminOrStaff();
    const data = exceptionSchema.parse(rawInput);

    await db.insert(scheduleExceptions).values({
      exceptionDate: data.exceptionDate,
      weeklyScheduleId: null, // Cierra toda la jornada
      isCancelled: true,
      reason: data.reason,
    });

    revalidatePath("/admin/estudio");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "No se pudo bloquear el feriado.",
    };
  }
}

export async function deleteScheduleExceptionAction(id: string) {
  try {
    await requireAdminOrStaff();
    await db.delete(scheduleExceptions).where(eq(scheduleExceptions.id, id));
    revalidatePath("/admin/estudio");
    return { ok: true as const };
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : "Error al eliminar excepción." };
  }
}

/**
 * Materializa de forma idempotente las `class_sessions` de los próximos `daysAhead` días
 * en huso horario `America/Argentina/Buenos_Aires`, omitiendo días feriados bloqueados.
 */
export async function generateUpcomingClassSessionsAction(daysAhead = 42) {
  try {
    await requireAdminOrStaff();

    const activeSchedules = await db
      .select()
      .from(weeklySchedules)
      .where(eq(weeklySchedules.isActive, true));

    if (activeSchedules.length === 0) {
      return {
        ok: false as const,
        error: "Primero cargá al menos un turno en la grilla horaria semanal.",
      };
    }

    const nowAR = toArgentinaTime(new Date());
    const startWindowUtc = new Date();
    const endWindowAR = addDays(nowAR, daysAhead);

    const [existingSessions, exceptions] = await Promise.all([
      db
        .select({
          weeklyScheduleId: classSessions.weeklyScheduleId,
          startsAt: classSessions.startsAt,
        })
        .from(classSessions)
        .where(
          and(
            gte(classSessions.startsAt, startWindowUtc),
            lte(classSessions.startsAt, new Date(endWindowAR.getTime()))
          )
        ),
      db
        .select()
        .from(scheduleExceptions)
        .where(gte(scheduleExceptions.exceptionDate, format(nowAR, "yyyy-MM-dd"))),
    ]);

    const existingKeys = new Set(
      existingSessions.map((s) => `${s.weeklyScheduleId ?? "manual"}_${s.startsAt.toISOString()}`)
    );

    const fullDayCancelledSet = new Set(
      exceptions
        .filter((ex) => ex.isCancelled && !ex.weeklyScheduleId)
        .map((ex) => ex.exceptionDate)
    );

    const toInsert: Array<typeof classSessions.$inferInsert> = [];

    for (let offset = 0; offset <= daysAhead; offset++) {
      const targetDayAR = addDays(nowAR, offset);
      const dateStr = format(targetDayAR, "yyyy-MM-dd");
      if (fullDayCancelledSet.has(dateStr)) continue;

      const dayOfWeek = targetDayAR.getDay();
      const matchingSlots = activeSchedules.filter((s) => s.dayOfWeek === dayOfWeek);

      for (const slot of matchingSlots) {
        const [hourStr, minuteStr] = slot.startTime.split(":");
        const startsAtAR = new TZDate(
          targetDayAR.getFullYear(),
          targetDayAR.getMonth(),
          targetDayAR.getDate(),
          Number(hourStr),
          Number(minuteStr),
          0,
          0,
          AR_TIMEZONE
        );

        const startsAtUtc = new Date(startsAtAR.getTime());
        if (startsAtUtc <= startWindowUtc) continue;

        const key = `${slot.id}_${startsAtUtc.toISOString()}`;
        if (existingKeys.has(key)) continue;

        const endsAtUtc = new Date(startsAtUtc.getTime() + slot.durationMinutes * 60 * 1000);

        toInsert.push({
          weeklyScheduleId: slot.id,
          disciplineId: slot.disciplineId,
          coachId: slot.coachId,
          startsAt: startsAtUtc,
          endsAt: endsAtUtc,
          capacityTotal: slot.capacity,
          seatsOccupied: 0,
          status: "SCHEDULED",
        });
      }
    }

    if (toInsert.length > 0) {
      await db.insert(classSessions).values(toInsert);
    }

    revalidatePath("/reservar");
    revalidatePath("/admin");
    revalidatePath("/admin/estudio");

    return { ok: true as const, createdCount: toInsert.length };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "No se pudieron generar los turnos.",
    };
  }
}

// 4. PACKS Y ABONOS
const packSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2),
  sessionsCount: z.coerce.number().int().min(1),
  priceArs: z.coerce.number().int().min(0),
  validityDays: z.coerce.number().int().min(1).default(30),
  activationTrigger: z.enum(["ON_PURCHASE", "ON_FIRST_BOOKING"]),
  supportsFixedSchedule: z.boolean().default(false),
  fixedWeeklySlots: z.coerce.number().int().optional(),
  allowBankTransfer: z.boolean().default(false),
  badgeText: z.string().trim().optional(),
});

export async function savePackPlanAction(rawInput: unknown) {
  try {
    await requireAdminOrStaff();
    const data = packSchema.parse(rawInput);

    const payload = {
      name: data.name,
      sessionsCount: data.sessionsCount,
      priceArs: data.priceArs,
      validityDays: data.validityDays,
      activationTrigger: data.activationTrigger,
      isSingleClass: data.sessionsCount === 1,
      supportsFixedSchedule: data.supportsFixedSchedule,
      fixedWeeklySlots: data.supportsFixedSchedule ? data.fixedWeeklySlots ?? 1 : null,
      allowBankTransfer: data.allowBankTransfer,
      badgeText: data.badgeText || null,
    };

    if (data.id) {
      await db.update(packPlans).set(payload).where(eq(packPlans.id, data.id));
    } else {
      await db.insert(packPlans).values({ ...payload, isActive: true });
    }

    revalidatePath("/");
    revalidatePath("/admin/comercial");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "No se pudo guardar el pack.",
    };
  }
}

export async function togglePackPlanActiveAction(id: string, isActive: boolean) {
  try {
    await requireAdminOrStaff();
    await db.update(packPlans).set({ isActive }).where(eq(packPlans.id, id));
    revalidatePath("/");
    revalidatePath("/admin/comercial");
    return { ok: true as const };
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : "Error al actualizar pack." };
  }
}

// 5. EVENTOS / WORKSHOPS / CLASES ABIERTAS / INSTRUCTORADO
const eventSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(4),
  eventType: z.enum(["WORKSHOP", "OPEN_CLASS", "INSTRUCTOR_COURSE", "SPECIAL"]),
  description: z.string().trim().min(10),
  coachId: z.string().uuid().optional().or(z.literal("")),
  dateAR: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTimeAR: z.string().regex(/^\d{2}:\d{2}$/),
  durationMinutes: z.coerce.number().int().min(30).max(600).default(90),
  priceArs: z.coerce.number().int().min(0),
  capacityTotal: z.coerce.number().int().min(1).max(100),
  seatsSold: z.coerce.number().int().min(0).default(0),
  coverImageUrl: z.string().trim().optional(),
});

export async function saveEventAction(rawInput: unknown) {
  try {
    await requireAdminOrStaff();
    const data = eventSchema.parse(rawInput);

    const [y, m, d] = data.dateAR.split("-").map(Number);
    const [hh, mm] = data.startTimeAR.split(":").map(Number);

    const startsAtAR = new TZDate(y, m - 1, d, hh, mm, 0, 0, AR_TIMEZONE);
    const startsAtUtc = new Date(startsAtAR.getTime());
    const endsAtUtc = new Date(startsAtUtc.getTime() + data.durationMinutes * 60 * 1000);

    if (data.seatsSold > data.capacityTotal) {
      return { ok: false as const, error: "Los cupos vendidos no pueden superar el cupo total." };
    }

    if (data.id) {
      await db
        .update(events)
        .set({
          title: data.title,
          eventType: data.eventType,
          description: data.description,
          coachId: data.coachId || null,
          startsAt: startsAtUtc,
          endsAt: endsAtUtc,
          priceArs: data.priceArs,
          capacityTotal: data.capacityTotal,
          seatsSold: data.seatsSold,
          coverImageUrl: data.coverImageUrl || null,
        })
        .where(eq(events.id, data.id));
    } else {
      await db.insert(events).values({
        slug: `${slugify(data.title)}-${Date.now().toString(36).slice(-4)}`,
        title: data.title,
        eventType: data.eventType,
        description: data.description,
        coachId: data.coachId || null,
        startsAt: startsAtUtc,
        endsAt: endsAtUtc,
        priceArs: data.priceArs,
        capacityTotal: data.capacityTotal,
        seatsSold: data.seatsSold,
        coverImageUrl: data.coverImageUrl || null,
        isPublished: true,
      });
    }

    revalidatePath("/");
    revalidatePath("/admin/comercial");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "No se pudo guardar el evento.",
    };
  }
}

export async function toggleEventPublishedAction(id: string, isPublished: boolean) {
  try {
    await requireAdminOrStaff();
    await db.update(events).set({ isPublished }).where(eq(events.id, id));
    revalidatePath("/");
    revalidatePath("/admin/comercial");
    return { ok: true as const };
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : "Error al actualizar evento." };
  }
}