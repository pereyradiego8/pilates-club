import { readStagingSession, stagingAuthRequested, stagingCookie } from "@/lib/staging-auth";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

type CookieToSet = {
  name: string;
  value: string;
  options?: Record<string, unknown>;
};

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: CookieToSet[]) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Invocado desde un Server Component puro; el middleware refresca la sesión.
          }
        },
      },
    }
  );
}

export async function getSessionUser() {
  if (stagingAuthRequested()) return readStagingSession((await cookies()).get(stagingCookie)?.value);
  const supabase = await createSupabaseServerClient();
  return (await supabase.auth.getUser()).data.user;
}
