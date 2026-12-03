"use client";

import { Suspense, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { authReturnPath } from "@/lib/auth-return";
import { requestEmailOtpAction, verifyEmailOtpAction } from "@/server/actions/auth";

function IngresarFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = authReturnPath(searchParams.get("next"));

  const [step, setStep] = useState<"EMAIL" | "OTP">("EMAIL");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [token, setToken] = useState("");
  const [simulated, setSimulated] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(searchParams.get("error") === "auth_callback" ? "El enlace ya no está disponible. Pedí un nuevo código para continuar." : null);
  const [isPending, startTransition] = useTransition();

  const handleRequestOtp = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    startTransition(async () => {
      const res = await requestEmailOtpAction({
        email,
        next: nextPath,
        fullName: fullName.trim() || undefined,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setSimulated(res.simulated);
      setFeedback(res.message);
      setStep("OTP");
    });
  };

  const handleVerifyOtp = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    startTransition(async () => {
      const res = await verifyEmailOtpAction({ email, token });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.replace(nextPath);
      router.refresh();
    });
  };

  return (
    <div className="w-full max-w-md card-editorial p-7 sm:p-9 space-y-6">
      <div className="space-y-2 text-center">
        <Link href="/" className="font-serif text-2xl text-ink inline-block">
          Pilates Club ®
        </Link>
        <h1 className="text-3xl font-serif">Ingresá a tu cuenta</h1>
        <p className="text-sm text-ink-muted">
          {simulated ? "Acceso con una cuenta ficticia de staging."
            : "Ingresá con un código para reservar y gestionar tus packs."}
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-status-soldout/40 bg-status-soldoutBg px-4 py-3 text-sm text-status-soldout">
          {error}
        </div>
      )}

      {feedback && (
        <div className="rounded-xl border border-status-available/30 bg-status-availableBg px-4 py-3 text-sm text-status-available">
          {feedback}
        </div>
      )}

      {step === "EMAIL" ? (
        <form onSubmit={handleRequestOtp} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="email" className="text-xs font-medium uppercase tracking-wider text-ink-muted">
              Tu email
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nombre@ejemplo.com"
              className="w-full rounded-xl border border-border bg-canvas/60 px-4 py-3 text-sm text-ink outline-none focus:border-ink"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="fullName" className="text-xs font-medium uppercase tracking-wider text-ink-muted">
              Nombre y apellido (si es tu primera vez)
            </label>
            <input
              id="fullName"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Ej. Valentina Gómez"
              className="w-full rounded-xl border border-border bg-canvas/60 px-4 py-3 text-sm text-ink outline-none focus:border-ink"
            />
          </div>

          <button type="submit" disabled={isPending} className="btn-primary w-full">
            {isPending ? "Enviando código..." : "Recibir código de acceso"}
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="otp" className="text-xs font-medium uppercase tracking-wider text-ink-muted">
              {simulated ? "Código de prueba" : "Código de 6 dígitos"}
            </label>
            <input
              id="otp"
              type="text"
              inputMode={simulated ? "text" : "numeric"}
              maxLength={simulated ? 24 : 6}
              required
              value={token}
              onChange={(e) => setToken(simulated ? e.target.value.toLowerCase().replace(/[^a-f0-9]/g, "") : e.target.value.replace(/\D/g, ""))}
              placeholder={simulated ? "Código de staging" : "000000"}
              className="w-full rounded-xl border border-border bg-canvas/60 px-4 py-3 text-center text-xl tracking-[0.4em] font-medium text-ink outline-none focus:border-ink"
            />
          </div>

          <button type="submit" disabled={isPending || token.length !== (simulated ? 24 : 6)} className="btn-primary w-full">
            {isPending ? "Verificando..." : "Confirmar e ingresar"}
          </button>

          <button
            type="button"
            onClick={() => {
              setStep("EMAIL");
              setToken("");
              setFeedback(null);
            }}
            className="btn-secondary w-full"
          >
            Cambiar email
          </button>
        </form>
      )}
    </div>
  );
}

export default function IngresarPage() {
  return (
    <main className="min-h-dvh flex items-center justify-center px-4 py-12">
      <Suspense fallback={<div className="card-editorial p-8 text-sm text-ink-muted">Cargando acceso...</div>}>
        <IngresarFormContent />
      </Suspense>
    </main>
  );
}