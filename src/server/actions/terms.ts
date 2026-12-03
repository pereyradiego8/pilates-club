"use server";

import { TermsVersionChangedError } from "@/server/services/terms-version-error";
import { createHash } from "crypto";
import { desc, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { db, type DbTransaction } from "@/db";
import { termsAcceptances, termsVersions, users } from "@/db/schema";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function getCurrentTermsVersion() {
  const [current] = await db
    .select()
    .from(termsVersions)
    .where(eq(termsVersions.isCurrent, true))
    .limit(1);

  return current ?? null;
}

const publishTermsSchema = z.object({
  title: z.string().trim().min(5),
  contentMarkdown: z.string().trim().min(50, "El texto legal es demasiado breve."),
});

/**
 * Acción exclusiva de Admin: guarda cambios en los Términos y Condiciones,
 * calcula su hash SHA-256 e incrementa automáticamente `version_number`.
 */
export async function publishTermsVersionFromAdminAction(rawInput: unknown) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false as const, error: "No autenticado." };

  const [adminUser] = await db
    .select({ role: users.role })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  if (!adminUser || adminUser.role !== "ADMIN") {
    return { ok: false as const, error: "Permisos insuficientes." };
  }

  const parsed = publishTermsSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0].message };
  }

  const sha256 = createHash("sha256")
    .update(parsed.data.contentMarkdown, "utf8")
    .digest("hex");

  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('pilates.terms.publish'))`);
    const [latest] = await tx
      .select()
      .from(termsVersions)
      .orderBy(desc(termsVersions.versionNumber))
      .limit(1);

    if (latest && latest.contentSha256 === sha256 && latest.title === parsed.data.title) {
      return { unchanged: true, version: latest };
    }

    const nextVersionNumber = (latest?.versionNumber ?? 0) + 1;

    await tx
      .update(termsVersions)
      .set({ isCurrent: false })
      .where(eq(termsVersions.isCurrent, true));

    const [inserted] = await tx
      .insert(termsVersions)
      .values({
        versionNumber: nextVersionNumber,
        title: parsed.data.title,
        contentMarkdown: parsed.data.contentMarkdown,
        contentSha256: sha256,
        isCurrent: true,
        publishedBy: user.id,
      })
      .returning();

    return { unchanged: false, version: inserted };
  });

  if (!result.unchanged) {
    revalidatePath("/terminos");
    revalidatePath("/");
    revalidatePath("/reservar");
  }
  return { ok: true as const, ...result };
}

/**
 * Helper transaccional invocado obligatoriamente dentro de:
 * 1) POST /api/checkout/create-session (compra de packs, clases, suscripciones y extras)
 * 2) confirmBookingBatchAction (confirmación de reservas de clases)
 */
export async function recordLegalTermsAcceptance(
  tx: DbTransaction,
  params: {
    userId: string;
    acceptedTermsVersionNumber: number;
    contextType: "ORDER_CHECKOUT" | "BOOKING_CONFIRM" | "STAFF_BOOKING_CONFIRM";
    referenceId: string;
  }
) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock_shared(hashtext('pilates.terms.publish'))`);
  const [currentTerms] = await tx
    .select()
    .from(termsVersions)
    .where(eq(termsVersions.isCurrent, true))
    .limit(1)
    .for("share");

  if (!currentTerms) {
    throw new Error("Configuración incompleta: no existe versión vigente de Términos.");
  }

  if (currentTerms.versionNumber !== params.acceptedTermsVersionNumber) {
    throw new TermsVersionChangedError();
  }

  const reqHeaders = await headers();
  const forwardedFor = reqHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const userAgent = reqHeaders.get("user-agent") ?? null;
  const acceptedAt = new Date();

  await tx.insert(termsAcceptances).values({
    userId: params.userId,
    termsVersionId: currentTerms.id,
    termsVersion: currentTerms.versionNumber,
    contextType: params.contextType,
    referenceId: params.referenceId,
    acceptedAt,
    ipAddress: forwardedFor,
    userAgent,
  });

  return {
    termsVersionId: currentTerms.id,
    termsVersion: currentTerms.versionNumber,
    termsAcceptedAt: acceptedAt,
  };
}