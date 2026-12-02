"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { RefreshCw, Trash2 } from "lucide-react";
import {
  createHolidayBlockAction,
  createWeeklyScheduleAction,
  deleteScheduleExceptionAction,
  deleteWeeklyScheduleAction,
  generateUpcomingClassSessionsAction,
  saveCoachAction,
  saveDisciplineAction,
  toggleCoachActiveAction,
  toggleDisciplineActiveAction,
} from "@/server/actions/admin-studio";

const DAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

export function AdminStudioManager({
  disciplines,
  coaches,
  weeklySchedules,
  scheduleExceptions,
}: {
  disciplines: Array<{
    id: string;
    name: string;
    shortDescription: string;
    fullDescription: string;
    coverImageUrl: string | null;
    sortOrder: number;
    intensityLevel: string | null;
    durationMinutes: number;
    defaultCapacity: number;
    isActive: boolean;
  }>;
  coaches: Array<{
    id: string;
    name: string;
    bio: string;
    photoUrl: string;
    specialties: string[];
    sortOrder: number;
    instagramHandle?: string | null;
    isActive: boolean;
  }>;
  weeklySchedules: Array<{
    id: string;
    dayOfWeek: number;
    startTime: string;
    disciplineId: string;
    coachId: string;
    capacity: number;
  }>;
  scheduleExceptions: Array<{
    id: string;
    exceptionDate: string;
    reason: string | null;
    occupiedSessions?: number;
  }>;
}) {
  const [isPending, startTransition] = useTransition();
  const [disciplineEditing, setDisciplineEditing] = useState<{ id: string; sortOrder: number }>();
  const [coachEditing, setCoachEditing] = useState<{ id: string; sortOrder: number; instagramHandle?: string | null }>();
  const [discDuration, setDiscDuration] = useState(60);
  const [message, setMessage] = useState<string | null>(null);

  // Nueva disciplina
  const [discName, setDiscName] = useState("");
  const [discShort, setDiscShort] = useState("");
  const [discFull, setDiscFull] = useState("");
  const [discLevel, setDiscLevel] = useState("Todos los niveles");
  const [discCap, setDiscCap] = useState(8);
  const [discImg, setDiscImg] = useState("");

  // Nueva Coach
  const [coachName, setCoachName] = useState("");
  const [coachBio, setCoachBio] = useState("");
  const [coachPhoto, setCoachPhoto] = useState("");
  const [coachSpecs, setCoachSpecs] = useState("Pilates Reformer, Reformer Flow");

  // Nuevo turno semanal
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [startTime, setStartTime] = useState("09:00");
  const [slotDisciplineId, setSlotDisciplineId] = useState(disciplines[0]?.id ?? "");
  const [slotCoachId, setSlotCoachId] = useState(coaches[0]?.id ?? "");
  const [slotCapacity, setSlotCapacity] = useState(8);

  // Feriado
  const [holidayDate, setHolidayDate] = useState("");
  const [holidayReason, setHolidayReason] = useState("");

  const discMap = new Map(disciplines.map((d) => [d.id, d.name]));
  const coachMap = new Map(coaches.map((c) => [c.id, c.name]));

  return (
    <div className="space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-serif">Gestión del Estudio</h1>
          <p className="text-sm text-ink-muted">
            Administrá disciplinas (ej. Pilates Mat, Cardio Pilates, Media Torre), tu equipo de Coaches, camas por turno y feriados.
          </p>
        </div>

        <button
          type="button"
          disabled={isPending}
          onClick={() =>
            startTransition(async () => {
              const res = await generateUpcomingClassSessionsAction(42);
              setMessage(
                res.ok
                  ? `Grilla sincronizada: ${res.createdCount} nuevos turnos generados para las próximas 6 semanas.`
                  : res.error
              );
            })
          }
          className="btn-primary !min-h-[42px] text-xs gap-2 shrink-0"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Generar turnos próximas 6 semanas
        </button>
      </div>

      {message && (
        <div className="rounded-editorial border border-border bg-surface px-4 py-3 text-sm text-ink shadow-card">
          {message}
        </div>
      )}

      {/* 1. DISCIPLINAS */}
      <section className="card-editorial p-6 space-y-5">
        <h2 className="text-2xl font-serif">1. Catálogo de Disciplinas</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {disciplines.map((d) => (
            <div key={d.id} className="rounded-xl border border-border p-4 space-y-2 bg-canvas/30">
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-xl">{d.name}</h3>
                <button type="button" className="btn-secondary text-xs" aria-label={`Editar ${d.name}`} onClick={() => {
                    setDisciplineEditing(d);
                    setDiscName(d.name); setDiscShort(d.shortDescription); setDiscFull(d.fullDescription);
                    setDiscLevel(d.intensityLevel ?? ""); setDiscCap(d.defaultCapacity); setDiscImg(d.coverImageUrl ?? "");
                    setDiscDuration(d.durationMinutes);
                    document.getElementById("discipline-editor")?.scrollIntoView({ block: "center" });
                }}>Editar</button>
                <button
                  type="button"
                  onClick={() =>
                    startTransition(async () => {
                      const res = await toggleDisciplineActiveAction(d.id, !d.isActive);
                      if (!res.ok) setMessage(res.error);
                    })
                  }
                  className={`rounded-pill px-2.5 py-0.5 text-[11px] font-medium ${
                    d.isActive
                      ? "bg-status-availableBg text-status-available"
                      : "bg-status-soldoutBg text-status-soldout"
                  }`}
                >
                  {d.isActive ? "Activa" : "Pausada"}
                </button>
              </div>
              <p className="text-xs text-ink-muted">{d.shortDescription}</p>
              <p className="text-[11px] text-ink-muted">
                {d.durationMinutes} min · Cupo base: {d.defaultCapacity} camas
              </p>
            </div>
          ))}
        </div>

        <form id="discipline-editor"
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const res = await saveDisciplineAction({
                id: disciplineEditing?.id,
                name: discName,
                shortDescription: discShort,
                fullDescription: discFull,
                intensityLevel: discLevel,
                durationMinutes: discDuration,
                defaultCapacity: discCap,
                coverImageUrl: discImg,
                sortOrder: disciplineEditing?.sortOrder ?? disciplines.length + 1,
              });
              if (res.ok) {
                setDisciplineEditing(undefined);
                setDiscName("");
                setDiscShort("");
                setDiscFull("");
                setDiscImg("");
              }
              setMessage(res.ok ? "Disciplina guardada." : res.error);
            });
          }}
          className="grid gap-3 sm:grid-cols-3 pt-4 border-t border-border"
        >
          <input
            required
            value={discName}
            onChange={(e) => setDiscName(e.target.value)}
            placeholder="Nueva disciplina (ej. Pilates Mat o Media Torre)"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          />
          <input
            value={discLevel}
            onChange={(e) => setDiscLevel(e.target.value)}
            placeholder="Nivel (ej. Todos los niveles)"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          />
          <input
            type="number"
            min={1}
            max={30}
            value={discCap}
            onChange={(e) => setDiscCap(Number(e.target.value))}
            placeholder="Camas por clase"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          />
          <input
            required
            value={discShort}
            onChange={(e) => setDiscShort(e.target.value)}
            placeholder="Resumen corto para la tarjeta"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs sm:col-span-2"
          />
          <input
            value={discImg}
            onChange={(e) => setDiscImg(e.target.value)}
            placeholder="URL de foto (opcional)"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          />
          <textarea
            required
            rows={2}
            value={discFull}
            onChange={(e) => setDiscFull(e.target.value)}
            placeholder="Descripción completa para el drawer 'Más info'"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs sm:col-span-3"
          />
          <label className="text-xs">Duración (minutos)
            <input type="number" min={30} value={discDuration} onChange={(e) => setDiscDuration(Number(e.target.value))}
              className="block w-full rounded-xl border border-border px-3 py-2 text-xs" />
          </label>
          {disciplineEditing && <button type="button" className="btn-secondary text-xs" onClick={() => {
            setDisciplineEditing(undefined); setDiscName(""); setDiscShort(""); setDiscFull(""); setDiscImg(""); setDiscDuration(60);
          }}>Cancelar edición</button>}
          <button
            type="submit" disabled={isPending} className="btn-secondary !min-h-[40px] text-xs"
          >

            {disciplineEditing ? "Guardar cambios" : "Agregar disciplina"}
          </button>
        </form>
      </section>

      {/* 2. COACHES */}
      <section className="card-editorial p-6 space-y-5">
        <h2 className="text-2xl font-serif">2. Equipo de Coaches</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {coaches.map((c) => (
            <div key={c.id} className="rounded-xl border border-border p-4 space-y-2 bg-canvas/30">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-serif text-xl">{c.name}</h3>
                <button type="button" className="btn-secondary text-xs" aria-label={`Editar ${c.name}`} onClick={() => {
                    setCoachEditing(c);
                    setCoachName(c.name); setCoachBio(c.bio); setCoachPhoto(c.photoUrl);
                    setCoachSpecs(c.specialties.join(", "));
                    document.getElementById("coach-editor")?.scrollIntoView({ block: "center" });
                }}>Editar</button>
                <button
                  type="button"
                  onClick={() =>
                    startTransition(async () => {
                      const res = await toggleCoachActiveAction(c.id, !c.isActive);
                      if (!res.ok) setMessage(res.error);
                    })
                  }
                  className={`rounded-pill px-2.5 py-0.5 text-[11px] font-medium ${
                    c.isActive
                      ? "bg-status-availableBg text-status-available"
                      : "bg-status-soldoutBg text-status-soldout"
                  }`}
                >
                  {c.isActive ? "Activa" : "Oculta"}
                </button>
              </div>
              <p className="text-xs text-ink-muted line-clamp-3">{c.bio}</p>
            </div>
          ))}
        </div>

        <form id="coach-editor"
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const res = await saveCoachAction({
                id: coachEditing?.id,
                name: coachName,
                bio: coachBio,
                photoUrl: coachPhoto,
                specialtiesCsv: coachSpecs,
                sortOrder: coachEditing?.sortOrder ?? coaches.length + 1,
                instagramHandle: coachEditing?.instagramHandle ?? undefined,
              });
              if (res.ok) {
                setCoachEditing(undefined);
                setCoachName("");
                setCoachBio("");
                setCoachPhoto("");
              }
              setMessage(res.ok ? "Coach guardada." : res.error);
            });
          }}
          className="grid gap-3 sm:grid-cols-3 pt-4 border-t border-border"
        >
          <input
            required
            value={coachName}
            onChange={(e) => setCoachName(e.target.value)}
            placeholder="Nombre y apellido de la Coach"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          />
          <input
            required
            value={coachPhoto}
            onChange={(e) => setCoachPhoto(e.target.value)}
            placeholder="URL de foto retrato"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          />
          <input
            value={coachSpecs}
            onChange={(e) => setCoachSpecs(e.target.value)}
            placeholder="Especialidades separadas por coma"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          />
          <textarea
            rows={2}
            value={coachBio}
            onChange={(e) => setCoachBio(e.target.value)}
            placeholder="Bio cercana y enfoque de sus clases"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs sm:col-span-3"
          />
          {coachEditing && <button type="button" className="btn-secondary text-xs" onClick={() => {
            setCoachEditing(undefined); setCoachName(""); setCoachBio(""); setCoachPhoto("");
          }}>Cancelar edición</button>}
          <button
            type="submit" disabled={isPending} className="btn-secondary !min-h-[40px] text-xs"
          >

            {coachEditing ? "Guardar cambios" : "Sumar Coach"}
          </button>
        </form>
      </section>

      {/* 3. GRILLA SEMANAL & FERIADOS */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="lg:col-span-7 card-editorial p-6 space-y-4">
          <h2 className="text-2xl font-serif">3. Grilla Horaria Semanal Base</h2>
          {weeklySchedules.length === 0 ? (
            <p className="text-xs text-ink-muted">
              Aún no hay turnos semanales cargados en base de datos (ejecutá <code>npm run db:seed</code> o agregá uno abajo).
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {weeklySchedules.map((slot) => (
                <div
                  key={slot.id}
                  className="rounded-xl border border-border px-3.5 py-2.5 flex items-center justify-between text-xs"
                >
                  <div>
                    <span className="font-semibold text-ink">
                      {DAYS[slot.dayOfWeek]} {slot.startTime.slice(0, 5)} hs
                    </span>{" "}
                    · {discMap.get(slot.disciplineId) ?? "Disciplina"} · Coach{" "}
                    {coachMap.get(slot.coachId) ?? ""} ({slot.capacity} camas)
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      startTransition(async () => {
                        const res = await deleteWeeklyScheduleAction(slot.id);
                        if (!res.ok) setMessage(res.error);
                      })
                    }
                    className="text-status-soldout"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              startTransition(async () => {
                const res = await createWeeklyScheduleAction({
                  dayOfWeek,
                  startTime,
                  durationMinutes: 60,
                  disciplineId: slotDisciplineId,
                  coachId: slotCoachId,
                  capacity: slotCapacity,
                  allowsFixedSlot: true,
                });
                setMessage(res.ok ? "Horario semanal agregado." : res.error);
              });
            }}
            className="grid gap-2.5 sm:grid-cols-3 pt-3 border-t border-border"
          >
            <select
              value={dayOfWeek}
              onChange={(e) => setDayOfWeek(Number(e.target.value))}
              className="rounded-xl border border-border bg-canvas/50 px-3 py-2 text-xs"
            >
              {DAYS.map((d, idx) => (
                <option key={d} value={idx}>
                  {d}
                </option>
              ))}
            </select>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="rounded-xl border border-border bg-canvas/50 px-3 py-2 text-xs"
            />
            <input
              type="number"
              min={1}
              max={20}
              value={slotCapacity}
              onChange={(e) => setSlotCapacity(Number(e.target.value))}
              placeholder="Camas"
              className="rounded-xl border border-border bg-canvas/50 px-3 py-2 text-xs"
            />
            <select
              value={slotDisciplineId}
              onChange={(e) => setSlotDisciplineId(e.target.value)}
              className="rounded-xl border border-border bg-canvas/50 px-3 py-2 text-xs"
            >
              {disciplines.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <select
              value={slotCoachId}
              onChange={(e) => setSlotCoachId(e.target.value)}
              className="rounded-xl border border-border bg-canvas/50 px-3 py-2 text-xs"
            >
              {coaches.map((c) => (
                <option key={c.id} value={c.id}>
                  Coach {c.name}
                </option>
              ))}
            </select>
            <button type="submit" disabled={isPending} className="btn-secondary !min-h-[38px] text-xs">
              Sumar horario
            </button>
          </form>
        </section>

        <section className="lg:col-span-5 card-editorial p-6 space-y-4">
          <h2 className="text-2xl font-serif">4. Bloqueo de Feriados</h2>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {scheduleExceptions.map((ex) => (
              <div
                key={ex.id}
                className="rounded-xl border border-border px-3.5 py-2 flex items-center justify-between text-xs"
              >
                <span>
                  <strong>{ex.exceptionDate}</strong> · {ex.reason}
                  {!!ex.occupiedSessions && (
                    <Link href={`/admin/operacion?fecha=${ex.exceptionDate}`} className="mt-1 block font-semibold text-ink underline">
                      Revisá {ex.occupiedSessions} {ex.occupiedSessions === 1 ? "turno con reservas" : "turnos con reservas"} en Operación
                    </Link>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    startTransition(async () => {
                      await deleteScheduleExceptionAction(ex.id);
                    })
                  }
                  className="text-status-soldout"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              startTransition(async () => {
                const res = await createHolidayBlockAction({
                  exceptionDate: holidayDate,
                  reason: holidayReason,
                });
                if (res.ok) {
                  setHolidayDate("");
                  setHolidayReason("");
                }
                setMessage(res.ok
                  ? res.occupiedSessions > 0
                    ? "Feriado bloqueado para nuevas reservas. Hay turnos ocupados que requieren revisión en Operación."
                    : "Feriado bloqueado correctamente."
                  : res.error);
              });
            }}
            className="space-y-2.5 pt-3 border-t border-border"
          >
            <input
              type="date"
              required
              value={holidayDate}
              onChange={(e) => setHolidayDate(e.target.value)}
              className="w-full rounded-xl border border-border bg-canvas/50 px-3 py-2 text-xs"
            />
            <input
              required
              value={holidayReason}
              onChange={(e) => setHolidayReason(e.target.value)}
              placeholder="Motivo (ej. Feriado Nacional)"
              className="w-full rounded-xl border border-border bg-canvas/50 px-3 py-2 text-xs"
            />
            <button type="submit" disabled={isPending} className="btn-secondary w-full !min-h-[38px] text-xs">
              Bloquear día completo
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}