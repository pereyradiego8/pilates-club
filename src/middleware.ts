import { readStagingSession, stagingAuthRequested, stagingCookie } from "@/lib/staging-auth";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const pathname = request.nextUrl.pathname;
  const isProtectedRoute =
    pathname.startsWith("/mi-cuenta") || pathname.startsWith("/admin");

  if (stagingAuthRequested()) {
    const user = await readStagingSession(request.cookies.get(stagingCookie)?.value);
    if (isProtectedRoute && !user) {
      const loginUrl = new URL("/ingresar", request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    if (pathname.startsWith("/admin") && user?.role === "ALUMNA") {
      return NextResponse.redirect(new URL("/mi-cuenta", request.url));
    }
    return supabaseResponse;
  }

  const isPlaceholderEnv =
    !supabaseUrl ||
    !supabaseAnonKey ||
    supabaseUrl.includes("xxxx.supabase.co");

  if (isPlaceholderEnv) {
    // En producción jamás permitir acceso sin credenciales configuradas
    if (process.env.NODE_ENV === "production" && isProtectedRoute) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/ingresar";
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    // En desarrollo local permite inspeccionar la UI editorial y el CMS en modo vista previa
    return supabaseResponse;
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (isProtectedRoute && !user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/ingresar";
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (pathname.startsWith("/admin") && user) {
    const { data: profile } = await supabase
      .from("users")
      .select("role")
      .eq("id", user.id)
      .single();

    if (!profile || !["ADMIN", "STAFF"].includes(profile.role)) {
      return NextResponse.redirect(new URL("/mi-cuenta", request.url));
    }
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/webhooks|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};