import Link from "next/link";
import { AdminStudentActions } from "./AdminStudentActions";
import { formatCurrencyARS, formatDateAR, formatTimeAR } from "@/lib/timezone";
import type { getAdminStudentsData } from "@/server/queries/admin-students";

type Directory = Awaited<ReturnType<typeof getAdminStudentsData>>;

export function AdminStudentDirectory({ directory, date, sessions, terms }: {
  directory: Directory;
  date: string;
  sessions: { id: string; label: string }[];
  terms: { versionNumber: number; title: string; contentMarkdown: string } | null;
}) {
  const { query, page, hasNext, students, student } = directory;
  function directoryLink(next: number, id?: string) {
    const params = new URLSearchParams({ fecha: date, pagina: String(next) });
    if (query) params.set("buscar", query);
    if (id) params.set("alumna", id);
    return `/admin/operacion?${params}#directorio`;
  }

  return (
    <section id="directorio" className="card-editorial scroll-mt-24 space-y-4 p-6">
      <h2 className="font-serif text-2xl">Directorio de alumnas</h2>
      <form action="/admin/operacion#directorio" className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="fecha" value={date} />
        <label className="text-sm">Nombre o correo
          <input name="buscar" type="search" defaultValue={query} maxLength={120}
            className="block rounded border p-2" />
        </label>
        <button className="btn-secondary" type="submit">Buscar</button>
      </form>
      {students.length === 0 ? <p>No se encontraron alumnas.</p> : (
        <ul className="divide-y divide-border">
          {students.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <div><strong>{row.fullName}</strong> · {row.email}</div>
              <Link className="underline" href={directoryLink(page, row.id)}>Ver ficha de {row.fullName}</Link>
            </li>
          ))}
        </ul>
      )}
      <nav aria-label="Páginas de alumnas" className="flex gap-4 text-sm">
        {page > 1 && <Link className="underline" href={directoryLink(page - 1)}>Anterior</Link>}
        <span>Página {page}</span>
        {hasNext && <Link className="underline" href={directoryLink(page + 1)}>Siguiente</Link>}
      </nav>
      {student && (
        <article className="space-y-5 border-t pt-5">
          <h3 className="font-serif text-2xl">{student.profile.fullName}</h3>
          <p>{student.profile.email}{student.profile.phone && ` · ${student.profile.phone}`}</p>
          <div className="grid gap-5 text-sm md:grid-cols-2">
            <section>
              <h4 className="font-semibold">Packs</h4>
              {student.packs.length ? <ul>{student.packs.map((pack) => (
                <li key={pack.id}>{pack.name} · {pack.remaining}/{pack.initial} sesiones · {pack.status}
                  {pack.expiresAt && ` · vence ${formatDateAR(pack.expiresAt, "dd/MM/yyyy")}`}</li>
              ))}</ul> : <p>Sin packs.</p>}
            </section>
            <section>
              <h4 className="font-semibold">Suscripciones</h4>
              {student.subscriptions.length ? <ul>{student.subscriptions.map((sub) => (
                <li key={sub.id}>{sub.name} · {sub.status}
                  {sub.end && ` · período hasta ${formatDateAR(sub.end, "dd/MM/yyyy")}`}
                  {sub.nextBilling && ` · próximo débito ${formatDateAR(sub.nextBilling, "dd/MM/yyyy")}`}</li>
              ))}</ul> : <p>Sin suscripciones.</p>}
            </section>
            <section>
              <h4 className="font-semibold">Últimas reservas</h4>
              {student.reservations.length ? <ul>{student.reservations.map((booking) => (
                <li key={booking.id}>{booking.name} · {formatDateAR(booking.startsAt, "dd/MM/yyyy")} {formatTimeAR(booking.startsAt)} · {booking.status}</li>
              ))}</ul> : <p>Sin reservas.</p>}
            </section>
            <section>
              <h4 className="font-semibold">Últimas compras</h4>
              {student.purchases.length ? <ul>{student.purchases.map((order) => (
                <li key={order.id}>#{order.number} · {formatDateAR(order.date, "dd/MM/yyyy")} · {formatCurrencyARS(order.total)} · {order.status}</li>
              ))}</ul> : <p>Sin compras.</p>}
            </section>
            <section className="md:col-span-2">
              <h4 className="font-semibold">Últimos movimientos de sesiones</h4>
              {student.movements.length ? <ul>{student.movements.map((movement) => (
                <li key={movement.id}>{formatDateAR(movement.date, "dd/MM/yyyy")} {formatTimeAR(movement.date)} · {movement.kind}
                  {" · "}{movement.delta > 0 && "+"}{movement.delta} · saldo {movement.balance}
                  {movement.actor && ` · ${movement.actor}`}{movement.notes && ` · ${movement.notes}`}</li>
              ))}</ul> : <p>Sin movimientos.</p>}
            </section>
          </div>
          <AdminStudentActions key={student.profile.id} userId={student.profile.id} sessions={sessions}
            packs={student.packs.filter((pack) => pack.usable)} terms={terms} />
        </article>
      )}
    </section>
  );
}
