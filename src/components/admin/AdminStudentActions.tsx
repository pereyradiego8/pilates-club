"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { TermsAcceptanceCheckbox } from "@/components/legal/TermsAcceptanceCheckbox";
import { adminExceptionalBookingAction, adminManualSessionAdjustmentAction } from "@/server/actions/bookings";

export function AdminStudentActions({ userId, sessions, packs, terms }: {
  userId: string;
  sessions: { id: string; label: string }[];
  packs: { id: string; name: string; remaining: number }[];
  terms: { versionNumber: number; title: string; contentMarkdown: string } | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [acceptance, setAcceptance] = useState("");
  const acceptanceKey = `${sessionId}:${terms?.versionNumber}`;
  const accepted = Boolean(sessionId && terms && acceptance === acceptanceKey);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <form className="space-y-3" onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        startTransition(async () => {
          const result = await adminManualSessionAdjustmentAction({
            userId, packId: form.get("pack") || undefined,
            deltaSessions: form.get("delta"), reason: form.get("reason"),
          });
          setFeedback(result.ok ? "Ajuste registrado." : result.error);
          if (result.ok) router.refresh();
        });
      }}>
        <h3 className="font-semibold">Ajuste excepcional</h3>
        {packs.length > 0 && <label className="block">Pack a ajustar
          <select name="pack" className="block w-full rounded border p-2" required>
            {packs.map((pack) => <option key={pack.id} value={pack.id}>{pack.name} · {pack.remaining} sesiones</option>)}
          </select>
        </label>}
        <label className="block">Sesiones a sumar o descontar
          <input className="block w-full rounded border p-2" name="delta" type="number" step={1} required />
        </label>
        <label className="block">Motivo del ajuste
          <input className="block w-full rounded border p-2" name="reason" minLength={5} maxLength={500} required />
        </label>
        <button type="submit" className="btn-secondary" disabled={pending}>Aplicar ajuste auditado</button>
      </form>
      <form className="space-y-3" onSubmit={(event) => {
        event.preventDefault();
        if (!terms || !accepted) return;
        const form = new FormData(event.currentTarget);
        startTransition(async () => {
          const result = await adminExceptionalBookingAction({
            userId, classSessionId: sessionId, reason: form.get("reason"),
            acceptedTermsVersion: terms.versionNumber, consentConfirmed: accepted,
          });
          setAcceptance("");
          setFeedback(result.ok ? "Reserva excepcional confirmada." : result.error);
          router.refresh();
        });
      }}>
        <h3 className="font-semibold">Reserva excepcional con pack</h3>
        <label className="block">Turno de la fecha elegida en Operación
          <select required className="block w-full rounded border p-2" value={sessionId}
            onChange={(event) => { setSessionId(event.target.value); setAcceptance(""); }}>
            <option value="">Seleccioná un turno</option>
            {sessions.map((session) => <option key={session.id} value={session.id}>{session.label}</option>)}
          </select>
        </label>
        <label className="block">Motivo de la reserva
          <input className="block w-full rounded border p-2" name="reason" minLength={5} maxLength={500} required />
        </label>
        {terms && <TermsAcceptanceCheckbox {...terms} purpose="la reserva" staffAttestation checked={accepted}
          onCheckedChange={(checked) => setAcceptance(checked ? acceptanceKey : "")} />}
        <button type="submit" className="btn-secondary" disabled={pending || !accepted}>Confirmar reserva excepcional</button>
      </form>
      {feedback && <p role="status" className="md:col-span-2">{feedback}</p>}
    </div>
  );
}
