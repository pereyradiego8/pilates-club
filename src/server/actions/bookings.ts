"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import {
  bookings,
  packPlans,
  sessionLedger,
  userPacks,
  users,
  waitlistEntries,
} from "@/db/schema";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  demoCancelBooking,
  demoConfirmBookingsWithPacks,
  getDemoState,
} from "@/server/demo/local-demo-store";
import { isDatabaseConfigured } from "@/server/queries/public-site";
import {
  confirmMultiClassBookingBatchWithPack,
  executeSixHourCancellationTx,
} from "@/server/services/booking-engine";
import { TermsVersionChangedError } from "@/server/services/terms-version-error";
import { requireAdminOrStaff } from "./admin-guard";

const confirmBatchSchema = z.object({
  classSessionIds: z.array(z.string().min(1)).min(1, "Elegí al menos una clase."),
  acceptedTermsVersion: z.number().int().positive(),
});

export async function confirmBookingBatchAction(rawInput: unknown) {
  try {
    const parsed = confirmBatchSchema.parse(rawInput);

    if (!isDatabaseConfigured()) {
      const res = demoConfirmBookingsWithPacks({
        classSessionIds: parsed.classSessionIds,
        termsVersion: parsed.acceptedTermsVersion,
      });
      revalidatePath("/reservar");
      revalidatePath("/mi-cuenta");
      revalidatePath("/admin/operacion");
      return res;
    }

    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        ok: false as const,
        authenticationRequired: true as const,
        error: "Ingresá con tu email para confirmar tus reservas.",
      };
    }

    const result = await confirmMultiClassBookingBatchWithPack({
      userId: user.id,
      classSessionIds: parsed.classSessionIds,
      acceptedTermsVersion: parsed.acceptedTermsVersion,
    });

    revalidatePath("/reservar");
    revalidatePath("/mi-cuenta");
    revalidatePath("/admin/operacion");

    return { ok: true as const, bookedCount: result.bookedCount };
  } catch (err) {
    return {
      ok: false as const,
      code: err instanceof TermsVersionChangedError ? "TERMS_CHANGED" as const : undefined,
      error: err instanceof Error ? err.message : "No pudimos confirmar tu reserva.",
    };
  }
}

export async function cancelBookingAction(bookingId: string) {
  try {
    if (!isDatabaseConfigured()) {
      const res = demoCancelBooking(bookingId);
      revalidatePath("/reservar");
      revalidatePath("/mi-cuenta");
      revalidatePath("/admin/operacion");
      return res;
    }

    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { ok: false as const, error: "Sesión expirada." };
    }

    const result = await executeSixHourCancellationTx({
      userId: user.id,
      bookingId,
    });

    revalidatePath("/reservar");
    revalidatePath("/mi-cuenta");
    revalidatePath("/admin/operacion");

    return { ok: true as const, ...result };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "No pudimos procesar la cancelación.",
    };
  }
}

export async function joinClassWaitlistAction(classSessionId: string) {
  try {
    if (!isDatabaseConfigured()) {
      const demo = getDemoState();
      demo.waitlistSessionIds.add(classSessionId);
      const sess = demo.sessions.find((s) => s.id === classSessionId);
      if (sess) sess.waitlistCount += 1;
      revalidatePath("/reservar");
      return { ok: true as const };
    }

    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        ok: false as const,
        error: "Ingresá a tu cuenta para recibir el aviso automático cuando se libere una cama.",
      };
    }

    await db
      .insert(waitlistEntries)
      .values({
        classSessionId,
        userId: user.id,
        entryMode: "WAITLIST",
        status: "WAITING",
      })
      .onConflictDoNothing();

    revalidatePath("/reservar");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "No pudimos anotarte en la lista de espera.",
    };
  }
}

const preferencesSchema = z.object({
  fullName: z.string().trim().min(2, "Ingresá tu nombre."),
  phoneE164: z.string().trim().optional(),
  whatsappOptIn: z.boolean(),
  emergencyNotes: z.string().trim().max(500).optional(),
});

export async function updateAlumnaPreferencesAction(rawInput: unknown) {
  try {
    const data = preferencesSchema.parse(rawInput);

    if (!isDatabaseConfigured()) {
      const demo = getDemoState();
      demo.profile.fullName = data.fullName;
      demo.profile.phoneE164 = data.phoneE164 ?? "";
      demo.profile.whatsappOptIn = data.whatsappOptIn;
      demo.profile.emergencyNotes = data.emergencyNotes ?? "";
      revalidatePath("/mi-cuenta");
      return { ok: true as const };
    }

    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { ok: false as const, error: "Sesión expirada." };

    await db
      .update(users)
      .set({
        fullName: data.fullName,
        phoneE164: data.phoneE164 || null,
        whatsappOptIn: data.whatsappOptIn,
        whatsappOptInAt: data.whatsappOptIn ? new Date() : null,
        emergencyNotes: data.emergencyNotes || null,
      })
      .where(eq(users.id, user.id));

    revalidatePath("/mi-cuenta");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "No pudimos actualizar tus preferencias.",
    };
  }
}

// ACCIONES DE OPERACIÓN DIARIA (ADMIN)
export async function markBookingAttendanceAction(
  bookingId: string,
  status: "ATTENDED" | "NO_SHOW"
) {
  try {
    if (!isDatabaseConfigured()) {
      const demo = getDemoState();
      const target = demo.bookings.find((b) => b.id === bookingId);
      if (target) target.status = status;
      revalidatePath("/admin/operacion");
      return { ok: true as const };
    }

    await requireAdminOrStaff();
    await db
      .update(bookings)
      .set({ status })
      .where(eq(bookings.id, bookingId));

    revalidatePath("/admin/operacion");
    revalidatePath("/mi-cuenta");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Error al marcar asistencia.",
    };
  }
}

const manualAdjustSchema = z.object({
  userId: z.string().min(1),
  deltaSessions: z.coerce.number().int().refine((n) => n !== 0, "El ajuste no puede ser 0."),
  reason: z.string().trim().min(5, "Detallá el motivo del ajuste para el libro de auditoría."),
});

export async function adminManualSessionAdjustmentAction(rawInput: unknown) {
  try {
    const parsed = manualAdjustSchema.parse(rawInput);

    if (!isDatabaseConfigured()) {
      const demo = getDemoState();
      const pack = demo.userPacks[0];
      if (!pack) return { ok: false as const, error: "La alumna no tiene packs." };
      pack.sessionsRemaining = Math.max(0, pack.sessionsRemaining + parsed.deltaSessions);
      demo.ledger.unshift({
        id: `demo-adj-${Date.now()}`,
        createdAt: new Date(),
        movementType: "ADMIN_ADJUSTMENT",
        packName: pack.packName,
        delta: parsed.deltaSessions,
        balanceAfter: pack.sessionsRemaining,
        notes: `Ajuste manual Admin: ${parsed.reason}`,
      });
      revalidatePath("/admin/operacion");
      revalidatePath("/mi-cuenta");
      return { ok: true as const };
    }

    const admin = await requireAdminOrStaff();

    await db.transaction(async (tx) => {
      const [existingPack] = await tx
        .select()
        .from(userPacks)
        .where(
          and(
            eq(userPacks.userId, parsed.userId),
            eq(userPacks.status, "ACTIVE")
          )
        )
        .limit(1)
        .for("update");

      if (existingPack) {
        const nextRem = Math.max(0, existingPack.sessionsRemaining + parsed.deltaSessions);
        await tx
          .update(userPacks)
          .set({
            sessionsRemaining: nextRem,
            status: nextRem === 0 ? "EXHAUSTED" : "ACTIVE",
          })
          .where(eq(userPacks.id, existingPack.id));

        await tx.insert(sessionLedger).values({
          userId: parsed.userId,
          userPackId: existingPack.id,
          movementType: "ADMIN_ADJUSTMENT",
          delta: parsed.deltaSessions,
          balanceAfter: nextRem,
          notes: parsed.reason,
          performedBy: admin.id,
        });
      } else {
        if (parsed.deltaSessions < 0) {
          throw new Error("La alumna no posee un pack activo sobre el cual descontar sesiones.");
        }
        const [firstPlan] = await tx.select().from(packPlans).limit(1);
        if (!firstPlan) throw new Error("No hay planes configurados.");

        const [created] = await tx
          .insert(userPacks)
          .values({
            userId: parsed.userId,
            packPlanId: firstPlan.id,
            sessionsInitial: parsed.deltaSessions,
            sessionsRemaining: parsed.deltaSessions,
            activationTrigger: "ON_FIRST_BOOKING",
            validityDays: 30,
            status: "PENDING_FIRST_USE",
          })
          .returning();

        await tx.insert(sessionLedger).values({
          userId: parsed.userId,
          userPackId: created.id,
          movementType: "ADMIN_ADJUSTMENT",
          delta: parsed.deltaSessions,
          balanceAfter: parsed.deltaSessions,
          notes: parsed.reason,
          performedBy: admin.id,
        });
      }
    });

    revalidatePath("/admin/operacion");
    revalidatePath("/mi-cuenta");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "No se pudo aplicar el ajuste.",
    };
  }
}