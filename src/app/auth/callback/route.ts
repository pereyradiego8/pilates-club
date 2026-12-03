import { stagingAuthRequested } from "@/lib/staging-auth";
import { authReturnPath, loginUrl } from "@/lib/auth-return";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const next = authReturnPath(searchParams.get("next"));

  if (code && !stagingAuthRequested()) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return new Response(null, {
        status: 303,
        headers: { Location: next, "Cache-Control": "no-store" },
      });
    }
  }

  return new Response(null, {
    status: 303,
    headers: {
      Location: loginUrl(next) + "&error=auth_callback",
      "Cache-Control": "no-store",
    },
  });
}
