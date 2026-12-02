"use server";

import { authReturnPath } from "@/lib/auth-return";
import { headers } from "next/headers";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const requestOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email("Ingresá un email válido."),
  next: z.string().optional(),
  fullName: z.string().trim().min(2, "Ingresá tu nombre.").optional(),
});

const verifyOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  token: z.string().trim().length(6, "El código debe tener 6 dígitos."),
});

export async function requestEmailOtpAction(rawInput: unknown) {
  const parsed = requestOtpSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0].message };
  }

  const supabase = await createSupabaseServerClient();
  const previewOrigins = process.env.VERCEL_ENV === "preview" ?
    [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL].filter(Boolean).map((host) => `https://${host}`) : [];
  const allowed = [...previewOrigins, process.env.NEXT_PUBLIC_APP_URL].filter((url): url is string => Boolean(url));
  const origin = (await headers()).get("origin");
  const appOrigin = allowed.find((url) => new URL(url).origin === origin) ?? allowed[0];
  const callback = appOrigin ? new URL("/auth/callback", appOrigin) : undefined;
  callback?.searchParams.set("next", authReturnPath(parsed.data.next));
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    options: {
      shouldCreateUser: true,
      emailRedirectTo: callback?.toString(),
      data: parsed.data.fullName ? { full_name: parsed.data.fullName } : undefined,
    },
  });

  if (error) {
    return {
      ok: false as const,
      error: "No pudimos enviar el código en este momento. Revisá tu configuración de Supabase Auth o intentá nuevamente.",
    };
  }

  return {
    ok: true as const,
    message: "Te enviamos un código de 6 dígitos a tu correo para que ingreses sin contraseña.",
  };
}

export async function verifyEmailOtpAction(rawInput: unknown) {
  const parsed = verifyOtpSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0].message };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({
    email: parsed.data.email,
    token: parsed.data.token,
    type: "email",
  });

  if (error) {
    return { ok: false as const, error: "El código ingresado es inválido o venció." };
  }

  return { ok: true as const };
}