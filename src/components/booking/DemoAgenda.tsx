"use client";

import { useState } from "react";
import { formatCurrencyARS, formatDateAR, formatTimeAR } from "@/lib/timezone";

interface DemoClass {
  id: string;
  discipline: string;
  disciplineSlug: string;
  coach: string;
  coachSlug: string;
  start: string;
  free: number;
}

export function DemoAgenda({
  sessions,
  initialCoach,
  initialDiscipline,
  pack,
}: {
  pack?: { name: string; price: number; credits: number };
  sessions: DemoClass[];
  initialCoach?: string;
  initialDiscipline?: string;
}) {
  const [coach, setCoach] = useState(initialCoach ?? "");
  const [discipline, setDiscipline] = useState(initialDiscipline ?? "");
  const [day, setDay] = useState("");
  const [selection, setSelection] = useState<string[]>([]);
  const [accepted, setAccepted] = useState(false);
  const [purchaseAccepted, setPurchaseAccepted] = useState(false);
  const [message, setMessage] = useState("");
  const coaches = new Map(sessions.map((s) => [s.coachSlug, s.coach]));
  const disciplines = new Map(
    sessions.map((s) => [s.disciplineSlug, s.discipline]),
  );
  const matches = sessions.filter(
    (s) =>
      (!coach || s.coachSlug === coach) &&
      (!discipline || s.disciplineSlug === discipline),
  );
  const dates = new Map(
    matches.map((s) => [
      formatDateAR(s.start, "yyyy-MM-dd"),
      formatDateAR(s.start),
    ]),
  );
  const selectedDay = dates.has(day) ? day : dates.keys().next().value;
  const selected = sessions.filter((s) => selection.includes(s.id));

  function toggle(id: string) {
    setSelection((items) =>
      items.includes(id) ? items.filter((item) => item !== id) : [...items, id],
    );
    setAccepted(false);
    setMessage("");
  }

  return (
    <section className="mx-auto max-w-3xl space-y-5">
      <h1 className="font-serif text-3xl">Agenda de ejemplo</h1>
      <p className="text-sm text-ink-muted">
        Explorá horarios ficticios y probá una reserva. Esta demo no ocupa cupos
        ni realiza cobros.
      </p>
      {pack && (
        <p className="card-editorial p-3 text-sm">
          Pack de ejemplo · {pack.name} · {formatCurrencyARS(pack.price)}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm">
          Disciplina
          <select
            className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-surface px-2"
            aria-label="Disciplina"
            value={discipline}
            onChange={(e) => setDiscipline(e.target.value)}
          >
            <option value="">Todas</option>
            {Array.from(disciplines, ([slug, name]) => (
              <option key={slug} value={slug}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Coach
          <select
            className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-surface px-2"
            aria-label="Coach"
            value={coach}
            onChange={(e) => setCoach(e.target.value)}
          >
            <option value="">Todas</option>
            {Array.from(coaches, ([slug, name]) => (
              <option key={slug} value={slug}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Fecha
          <select
            className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-surface px-2"
            aria-label="Fecha"
            value={selectedDay ?? ""}
            onChange={(e) => setDay(e.target.value)}
          >
            {Array.from(dates, ([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ul className="grid gap-2">
        {matches
          .filter((s) => formatDateAR(s.start, "yyyy-MM-dd") === selectedDay)
          .map((s) => (
            <li
              key={s.id}
              className="card-editorial p-4 flex items-center justify-between gap-3"
            >
              <div>
                <strong>
                  {formatTimeAR(s.start)} · {s.discipline}
                </strong>
                <p className="text-sm text-ink-muted">
                  Coach {s.coach} ·{" "}
                  {s.free ? `${s.free} cupos de ejemplo` : "Clase completa"}
                </p>
              </div>
              {s.free > 0 && (
                <button
                  type="button"
                  aria-pressed={selection.includes(s.id)}
                  className="btn-secondary"
                  onClick={() => toggle(s.id)}
                >
                  {selection.includes(s.id) ? "Quitar" : "Sumar"}
                </button>
              )}
            </li>
          ))}
      </ul>
      {!matches.length && <p>Probá con otra disciplina o Coach.</p>}
      {(selected.length > 0 || pack) && (
        <div className="card-editorial space-y-3 p-4">
          <h2 className="font-serif text-xl">Tu selección de ejemplo</h2>
          <ul>
            {selected.map((s) => (
              <li
                key={s.id}
                className="flex items-center justify-between gap-2 text-sm"
              >
                <span>
                  {formatDateAR(s.start, "EEE d MMM")} · {formatTimeAR(s.start)}{" "}
                  · {s.discipline}
                </span>
                <button
                  type="button"
                  className="min-h-11 underline"
                  onClick={() => toggle(s.id)}
                >
                  Quitar
                </button>
              </li>
            ))}
          </ul>
          <details className="text-sm">
            <summary className="cursor-pointer py-2">
              Leer las condiciones de la demo
            </summary>
            La selección se guarda solo en esta pantalla. Podés volver a empezar
            al confirmarla.
          </details>
          {pack && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={purchaseAccepted}
                onChange={(e) => setPurchaseAccepted(e.target.checked)}
              />
              Acepto la compra de ejemplo
            </label>
          )}
          {selected.length > 0 && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)}
              />
              Acepto las condiciones de la reserva de ejemplo
            </label>
          )}
          {pack && selected.length > pack.credits && (
            <p className="text-sm">
              El pack incluye {pack.credits} sesiones. Quitá un turno para
              continuar.
            </p>
          )}
          <button
            type="button"
            className="btn-primary"
            disabled={
              (selected.length > 0 && !accepted) ||
              (pack && (!purchaseAccepted || selected.length > pack.credits))
            }
            onClick={() => {
              setMessage(
                selected.length
                  ? `Simulación completada para ${selected.length} ${selected.length === 1 ? "clase" : "clases"}.`
                  : "Compra de ejemplo completada.",
              );
              setPurchaseAccepted(false);
              setSelection([]);
              setAccepted(false);
            }}
          >
            {pack ? "Simular compra" : "Simular reserva"}
          </button>
        </div>
      )}
      <p role="status" className="text-sm font-medium">
        {message}
      </p>
    </section>
  );
}
