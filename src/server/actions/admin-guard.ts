import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isDatabaseConfigured } from "@/server/queries/public-site";

export async function requireAdminOrStaff() {
  if (!isDatabaseConfigured()) {
    throw new Error(
      "Conectá tus variables DATABASE_URL y Supabase en .env.local para guardar cambios reales en PostgreSQL."
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Tu sesión expiró. Volvé a ingresar.");
  }

  const [profile] = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  if (!profile || !["ADMIN", "STAFF"].includes(profile.role)) {
    throw new Error("No tenés permisos de administración para realizar esta acción.");
  }

  return profile;
}