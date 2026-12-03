"use client";

import { useState, useTransition } from "react";
import { Gift, Tag } from "lucide-react";
import { formatDateAR, formatCurrencyARS } from "@/lib/timezone";
import {
  saveEventAction,
  savePackPlanAction,
  toggleEventPublishedAction,
  togglePackPlanActiveAction,
} from "@/server/actions/admin-studio";
import {
  saveCheckoutAddonAction,
  saveDiscountCouponAction,
  toggleCheckoutAddonActiveAction,
  toggleCouponActiveAction,
} from "@/server/actions/module4";

export function AdminCommercialManager({
  packs,
  addons,
  coupons,
  events,
  coaches,
}: {
  packs: Array<{
    id: string;
    name: string;
    sessionsCount: number;
    priceArs: number;
    validityDays: number;
    activationTrigger: "ON_PURCHASE" | "ON_FIRST_BOOKING";
    supportsFixedSchedule: boolean;
    fixedWeeklySlots: number | null;
    allowBankTransfer?: boolean;
    isActive: boolean;
  }>;
  addons: Array<{
    id: string;
    title: string;
    partnerName: string;
    priceArs: number;
    voucherValidityDays: number;
    description: string;
    conditionsText: string;
    imageUrl: string | null;
    partnerNotifyEmail?: string | null;
    isActive: boolean;
  }>;
  coupons: Array<{
    id: string;
    code: string;
    discountType: string;
    discountValue: number;
    minOrderArs: number;
    usesCount: number;
    maxUsesTotal: number | null;
    isActive: boolean;
  }>;
  events: Array<{
    id: string;
    title: string;
    eventType: string;
    coachName?: string;
    coachId?: string | null;
    description: string;
    startsAt: Date | string;
    endsAt: Date | string;
    coverImageUrl: string | null;
    priceArs: number;
    capacityTotal: number;
    seatsSold: number;
    isPublished: boolean;
  }>;
  coaches: Array<{ id: string; name: string }>;
}) {
  const [isPending, startTransition] = useTransition();
  const [packEditing, setPackEditing] = useState<{ id: string; fixedWeeklySlots: number | null }>();
  const [addonEditing, setAddonEditing] = useState<{ id: string }>();
  const [eventEditing, setEventEditing] = useState<{ id: string; seatsSold: number }>();
  const [packValidity, setPackValidity] = useState(30);
  const [packSlots, setPackSlots] = useState<number>();
  const [addonValidity, setAddonValidity] = useState(45);
  const [evDuration, setEvDuration] = useState(90);
  const [evImage, setEvImage] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  // Pack form
  const [packName, setPackName] = useState("");
  const [packSessions, setPackSessions] = useState(8);
  const [packPrice, setPackPrice] = useState(98000);
  const [packTrigger, setPackTrigger] = useState<
    "ON_PURCHASE" | "ON_FIRST_BOOKING"
  >("ON_FIRST_BOOKING");
  const [packFixed, setPackFixed] = useState(false);
  const [packTransfer, setPackTransfer] = useState(false);

  // Addon (Upsell Spa) form
  const [addonTitle, setAddonTitle] = useState("");
  const [addonPartner, setAddonPartner] = useState("Maison Spa Recoleta");
  const [addonPrice, setAddonPrice] = useState(20000);
  const [addonDesc, setAddonDesc] = useState("");
  const [addonCond, setAddonCond] = useState(
    "Válido por 45 días corridos presentando el código de voucher."
  );
  const [addonEmail, setAddonEmail] = useState("pilatesclubb@gmail.com");
  const [addonImg, setAddonImg] = useState("");

  // Coupon form
  const [couponCode, setCouponCode] = useState("");
  const [couponType, setCouponType] = useState<"PERCENTAGE" | "FIXED_ARS">(
    "PERCENTAGE"
  );
  const [couponVal, setCouponVal] = useState(10);
  const [couponMin, setCouponMin] = useState(0);
  const [couponMaxUses, setCouponMaxUses] = useState("50");
  const [couponStart, setCouponStart] = useState("");
  const [couponEnd, setCouponEnd] = useState("");

  // Event form
  const [evTitle, setEvTitle] = useState("");
  const [evType, setEvType] = useState<
    "WORKSHOP" | "OPEN_CLASS" | "INSTRUCTOR_COURSE" | "SPECIAL"
  >("WORKSHOP");
  const [evDesc, setEvDesc] = useState("");
  const [evCoachId, setEvCoachId] = useState("");
  const [evDate, setEvDate] = useState("");
  const [evTime, setEvTime] = useState("11:00");
  const [evPrice, setEvPrice] = useState(32000);
  const [evCap, setEvCap] = useState(8);
  const [evSeatsSold, setEvSeatsSold] = useState(0);

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-3xl font-serif">
          Comercial, Alianzas Spa, Cupones y Eventos
        </h1>
        <p className="text-sm text-ink-muted">
          Administrá tus packs, los servicios extra sugeridos en el checkout (estilo PedidosYa), códigos promocionales y workshops.
        </p>
      </div>

      {message && (
        <div className="rounded-editorial border border-border bg-surface px-4 py-3 text-sm text-ink shadow-card">
          {message}
        </div>
      )}

      {/* 1. EXTRAS / UPSELLS DEL CHECKOUT (ALIANZAS SPA) */}
      <section className="card-editorial p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Gift className="h-5 w-5 text-status-waitlist" />
          <h2 className="text-2xl font-serif">
            1. Extras / Upsells en el Checkout (Alianzas Spa & Promos)
          </h2>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {addons.map((a) => (
            <div
              key={a.id}
              className="rounded-xl border border-border p-4 space-y-2 bg-canvas/30"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] uppercase tracking-wider text-ink-muted">
                  {a.partnerName}
                </span>
                <button type="button" className="btn-secondary text-xs" aria-label={`Editar ${a.title}`} onClick={() => {
                    setAddonEditing(a);
                    setAddonTitle(a.title); setAddonPartner(a.partnerName); setAddonPrice(a.priceArs);
                    setAddonDesc(a.description); setAddonCond(a.conditionsText); setAddonImg(a.imageUrl ?? "");
                    setAddonEmail(a.partnerNotifyEmail ?? ""); setAddonValidity(a.voucherValidityDays);
                    document.getElementById("addon-editor")?.scrollIntoView({ block: "center" });
                }}>Editar</button>
                <button
                  type="button"
                  onClick={() =>
                    startTransition(async () => {
                      const res = await toggleCheckoutAddonActiveAction(
                        a.id,
                        !a.isActive
                      );
                      if (!res.ok) setMessage(res.error);
                    })
                  }
                  className={`rounded-pill px-2.5 py-0.5 text-[11px] font-medium ${
                    a.isActive
                      ? "bg-status-availableBg text-status-available"
                      : "bg-status-soldoutBg text-status-soldout"
                  }`}
                >
                  {a.isActive ? "Activo en Checkout" : "Pausado"}
                </button>
              </div>
              <h3 className="font-serif text-xl">{a.title}</h3>
              <p className="text-base font-semibold text-ink">
                +{formatCurrencyARS(a.priceArs)}
              </p>
              <p className="text-[11px] text-ink-muted">
                Vigencia voucher: {a.voucherValidityDays} días
              </p>
            </div>
          ))}
        </div>

        <form id="addon-editor"
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const res = await saveCheckoutAddonAction({
                id: addonEditing?.id,
                title: addonTitle,
                partnerName: addonPartner,
                priceArs: addonPrice,
                description: addonDesc,
                conditionsText: addonCond,
                partnerNotifyEmail: addonEmail,
                imageUrl: addonImg,
                voucherValidityDays: addonValidity,
              });
              if (res.ok) {
                setAddonEditing(undefined);
                setAddonTitle("");
                setAddonDesc("");
                setAddonImg("");
              }
              setMessage(
                res.ok
                  ? "Extra guardado correctamente."
                  : res.error
              );
            });
          }}
          className="grid gap-3 sm:grid-cols-3 pt-4 border-t border-border"
        >
          <input
            required
            value={addonTitle}
            onChange={(e) => setAddonTitle(e.target.value)}
            placeholder="Título (ej. Limpieza Facial Profunda)"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          />
          <input
            required
            value={addonPartner}
            onChange={(e) => setAddonPartner(e.target.value)}
            placeholder="Nombre del Spa / Aliado"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          />
          <input
            type="number"
            min={1000}
            required
            value={addonPrice}
            onChange={(e) => setAddonPrice(Number(e.target.value))}
            placeholder="Precio adicional ARS"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          />
          <input
            value={addonEmail}
            onChange={(e) => setAddonEmail(e.target.value)}
            placeholder="Email notificación al aliado"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          />
          <input
            value={addonImg}
            onChange={(e) => setAddonImg(e.target.value)}
            placeholder="URL Foto del servicio (opcional)"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs sm:col-span-2"
          />
          <input
            required
            value={addonDesc}
            onChange={(e) => setAddonDesc(e.target.value)}
            placeholder="Descripción breve para el checkout"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs sm:col-span-2"
          />
          <input
            required
            value={addonCond}
            onChange={(e) => setAddonCond(e.target.value)}
            placeholder="Condiciones impresas en el voucher"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          />
          <label className="text-xs">Vigencia del voucher (días)
            <input type="number" min={7} value={addonValidity} onChange={(e) => setAddonValidity(Number(e.target.value))}
              className="block w-full rounded-xl border border-border px-3 py-2 text-xs" />
          </label>
          {addonEditing && <button type="button" className="btn-secondary text-xs" onClick={() => {
            setAddonEditing(undefined); setAddonTitle(""); setAddonDesc(""); setAddonImg(""); setAddonValidity(45);
          }}>Cancelar edición</button>}
          <button
            type="submit"
            disabled={isPending}
            className="btn-primary !min-h-[40px] text-xs"
          >

            {addonEditing ? "Guardar cambios" : "Agregar Extra al Checkout"}
          </button>
        </form>
      </section>

      {/* 2. CUPONES DE DESCUENTO */}
      <section className="card-editorial p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Tag className="h-5 w-5 text-ink" />
          <h2 className="text-2xl font-serif">2. Códigos de Descuento</h2>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          {coupons.map((c) => (
            <div
              key={c.id}
              className="rounded-xl border border-border p-4 space-y-1.5 bg-canvas/30 flex items-center justify-between"
            >
              <div>
                <p className="font-mono text-sm font-bold text-ink">{c.code}</p>
                <p className="text-xs text-ink-muted">
                  {c.discountType === "PERCENTAGE"
                    ? `${c.discountValue}% OFF`
                    : `${formatCurrencyARS(c.discountValue)} OFF`}{" "}
                  · Usos: {c.usesCount}/{c.maxUsesTotal ?? "∞"}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  startTransition(async () => {
                    const res = await toggleCouponActiveAction(
                      c.id,
                      !c.isActive
                    );
                    if (!res.ok) setMessage(res.error);
                  })
                }
                className={`rounded-pill px-2.5 py-0.5 text-[11px] font-medium ${
                  c.isActive
                    ? "bg-status-availableBg text-status-available"
                    : "bg-status-soldoutBg text-status-soldout"
                }`}
              >
                {c.isActive ? "Activo" : "Inactivo"}
              </button>
            </div>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const res = await saveDiscountCouponAction({
                code: couponCode,
                discountType: couponType,
                discountValue: couponVal,
                minOrderArs: couponMin,
                maxUsesTotal: couponMaxUses || undefined,
                validFromDate: couponStart || undefined,
                validUntilDate: couponEnd || undefined,
              });
              if (res.ok) setCouponCode("");
              setMessage(
                res.ok ? "Cupón creado correctamente." : res.error
              );
            });
          }}
          className="grid gap-3 sm:grid-cols-5 pt-4 border-t border-border"
        >
          <input
            required
            value={couponCode}
            onChange={(e) => setCouponCode(e.target.value)}
            placeholder="CÓDIGO (ej. INVIERNO15)"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2 text-xs uppercase"
          />
          <select
            value={couponType}
            onChange={(e) =>
              setCouponType(e.target.value as "PERCENTAGE" | "FIXED_ARS")
            }
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2 text-xs"
          >
            <option value="PERCENTAGE">Porcentaje (%)</option>
            <option value="FIXED_ARS">Monto fijo ($ ARS)</option>
          </select>
          <input
            type="number"
            min={1}
            required
            value={couponVal}
            onChange={(e) => setCouponVal(Number(e.target.value))}
            placeholder="Valor descuento"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2 text-xs"
          />
          <input
            type="number"
            min={0}
            value={couponMin}
            onChange={(e) => setCouponMin(Number(e.target.value))}
            placeholder="Mínimo ARS"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2 text-xs"
          />
          <label className="text-xs">Vigente desde
            <input type="date" className="block w-full rounded border border-border p-2" value={couponStart} onChange={(e) => setCouponStart(e.target.value)} />
          </label>
          <label className="text-xs">Vigente hasta
            <input type="date" className="block w-full rounded border border-border p-2" min={couponStart || undefined} value={couponEnd} onChange={(e) => setCouponEnd(e.target.value)} />
          </label>
          <label className="text-xs">Tope total de usos
            <input type="number" min={1} className="block w-full rounded border border-border p-2" value={couponMaxUses} onChange={(e) => setCouponMaxUses(e.target.value)} />
          </label>
          <button
            type="submit"
            disabled={isPending}
            className="btn-secondary !min-h-[38px] text-xs"
          >
            Crear cupón
          </button>
        </form>
      </section>

      {/* 3. PACKS */}
      <section className="card-editorial p-6 space-y-5">
        <h2 className="text-2xl font-serif">3. Packs y Abonos</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {packs.map((p) => (
            <div
              key={p.id}
              className="rounded-xl border border-border p-4 space-y-2 bg-canvas/30"
            >
              <div className="flex items-center justify-between">
                <span className="font-serif text-xl">{p.name}</span>
                <button type="button" className="btn-secondary text-xs" aria-label={`Editar ${p.name}`} onClick={() => {
                    setPackEditing(p);
                    setPackName(p.name); setPackSessions(p.sessionsCount); setPackPrice(p.priceArs);
                    setPackTrigger(p.activationTrigger); setPackFixed(p.supportsFixedSchedule);
                    setPackTransfer(Boolean(p.allowBankTransfer)); setPackValidity(p.validityDays);
                    setPackSlots(p.fixedWeeklySlots ?? undefined);
                    document.getElementById("pack-editor")?.scrollIntoView({ block: "center" });
                }}>Editar</button>
                <button
                  type="button"
                  onClick={() =>
                    startTransition(async () => {
                      const res = await togglePackPlanActiveAction(
                        p.id,
                        !p.isActive
                      );
                      if (!res.ok) setMessage(res.error);
                    })
                  }
                  className={`rounded-pill px-2.5 py-0.5 text-[11px] font-medium ${
                    p.isActive
                      ? "bg-status-availableBg text-status-available"
                      : "bg-status-soldoutBg text-status-soldout"
                  }`}
                >
                  {p.isActive ? "Visible" : "Oculto"}
                </button>
              </div>
              <p className="text-lg font-semibold">
                {formatCurrencyARS(p.priceArs)}
              </p>
              <p className="text-[11px] text-ink-muted">
                {p.validityDays} días desde{" "}
                {p.activationTrigger === "ON_PURCHASE"
                  ? "la compra"
                  : "la 1ra reserva"}
                {p.allowBankTransfer ? " · Admite transferencia" : ""}
              </p>
            </div>
          ))}
        </div>

        <form id="pack-editor"
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const res = await savePackPlanAction({
                id: packEditing?.id,
                name: packName,
                sessionsCount: packSessions,
                priceArs: packPrice,
                validityDays: packValidity,
                activationTrigger: packTrigger,
                supportsFixedSchedule: packFixed,
                fixedWeeklySlots: packFixed
                  ? (packSlots ?? Math.max(1, Math.floor(packSessions / 4)))
                  : undefined,
                allowBankTransfer: packTransfer,
              });
              if (res.ok) { setPackEditing(undefined); setPackName(""); setPackValidity(30); setPackSlots(undefined); }
              setMessage(
                res.ok ? "Pack guardado correctamente." : res.error
              );
            });
          }}
          className="grid gap-3 sm:grid-cols-4 pt-4 border-t border-border"
        >
          <input
            required
            value={packName}
            onChange={(e) => setPackName(e.target.value)}
            placeholder="Nombre (ej. Pack 20 sesiones)"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          />
          <input
            type="number"
            min={1}
            required
            value={packSessions}
            onChange={(e) => setPackSessions(Number(e.target.value))}
            placeholder="Sesiones"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          />
          <input
            type="number"
            min={0}
            required
            value={packPrice}
            onChange={(e) => setPackPrice(Number(e.target.value))}
            placeholder="Precio ARS"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          />
          <select
            value={packTrigger}
            onChange={(e) =>
              setPackTrigger(
                e.target.value as "ON_PURCHASE" | "ON_FIRST_BOOKING"
              )
            }
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          >
            <option value="ON_FIRST_BOOKING">30 días desde 1ra reserva</option>
            <option value="ON_PURCHASE">30 días desde compra</option>
          </select>

          <label className="flex items-center gap-2 text-xs text-ink">
            <input
              type="checkbox"
              checked={packFixed}
              onChange={(e) => setPackFixed(e.target.checked)}
            />
            Apto horario fijo
          </label>

          <label className="flex items-center gap-2 text-xs text-ink sm:col-span-2">
            <input
              type="checkbox"
              checked={packTransfer}
              onChange={(e) => setPackTransfer(e.target.checked)}
            />
            Habilitar pago opcional por transferencia (con comprobante)
          </label>

          <label className="text-xs">Vigencia del pack (días)
            <input type="number" min={1} value={packValidity} onChange={(e) => setPackValidity(Number(e.target.value))}
              className="block w-full rounded-xl border border-border px-3 py-2 text-xs" />
          </label>
          {packFixed && <label className="text-xs">Horarios fijos por semana
            <input type="number" min={1} value={packSlots ?? Math.max(1, Math.floor(packSessions / 4))} onChange={(e) => setPackSlots(Number(e.target.value))}
              className="block w-full rounded-xl border border-border px-3 py-2 text-xs" />
          </label>}
          {packEditing && <button type="button" className="btn-secondary text-xs" onClick={() => {
            setPackEditing(undefined); setPackName(""); setPackValidity(30); setPackSlots(undefined);
          }}>Cancelar edición</button>}
          <button
            type="submit"
            disabled={isPending}
            className="btn-secondary !min-h-[40px] text-xs"
          >

            {packEditing ? "Guardar cambios" : "Crear nuevo pack"}
          </button>
        </form>
      </section>

      {/* 4. EVENTOS */}
      <section className="card-editorial p-6 space-y-5">
        <h2 className="text-2xl font-serif">
          4. Workshops, Clases Abiertas e Instructorado
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {events.map((ev) => {
            const soldOut = ev.seatsSold >= ev.capacityTotal;
            return (
              <div
                key={ev.id}
                className="rounded-xl border border-border p-4 space-y-2 bg-canvas/30"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] uppercase tracking-wider text-ink-muted">
                    {ev.eventType}
                  </span>
                <button type="button" className="btn-secondary text-xs" aria-label={`Editar ${ev.title}`} onClick={() => {
                    setEventEditing(ev);
                    setEvSeatsSold(ev.seatsSold);
                    setEvTitle(ev.title); setEvType(ev.eventType as typeof evType); setEvDesc(ev.description);
                    setEvCoachId(ev.coachId ?? ""); setEvDate(formatDateAR(ev.startsAt, "yyyy-MM-dd")); setEvTime(formatDateAR(ev.startsAt, "HH:mm"));
                    setEvPrice(ev.priceArs); setEvCap(ev.capacityTotal); setEvImage(ev.coverImageUrl ?? "");
                    setEvDuration(Math.round((new Date(ev.endsAt).getTime() - new Date(ev.startsAt).getTime()) / 60000));
                    document.getElementById("event-editor")?.scrollIntoView({ block: "center" });
                }}>Editar</button>
                  <span
                    className={`rounded-pill px-2.5 py-0.5 text-[11px] font-semibold ${
                      soldOut
                        ? "bg-status-soldout text-white"
                        : "bg-status-availableBg text-status-available"
                    }`}
                  >
                    {soldOut
                      ? "Agotado / Sold out"
                      : `${ev.seatsSold}/${ev.capacityTotal} inscriptas`}
                  </span>
                </div>
                <h3 className="font-serif text-xl">{ev.title}</h3>
                <p className="text-xs text-ink-muted">
                  Coach: {ev.coachName} · {formatCurrencyARS(ev.priceArs)}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    startTransition(async () => {
                      const res = await toggleEventPublishedAction(
                        ev.id,
                        !ev.isPublished
                      );
                      if (!res.ok) setMessage(res.error);
                    })
                  }
                  className="text-xs underline text-ink-muted hover:text-ink"
                >
                  {ev.isPublished ? "Ocultar del sitio" : "Volver a publicar"}
                </button>
              </div>
            );
          })}
        </div>

        <form id="event-editor"
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const res = await saveEventAction({
                id: eventEditing?.id,
                title: evTitle,
                eventType: evType,
                description: evDesc,
                coachId: evCoachId,
                dateAR: evDate,
                startTimeAR: evTime,
                durationMinutes: evDuration,
                coverImageUrl: evImage,
                priceArs: evPrice,
                capacityTotal: evCap,
                seatsSold: eventEditing && evSeatsSold !== eventEditing.seatsSold ? evSeatsSold : undefined,
                expectedSeatsSold: eventEditing?.seatsSold,
              });
              if (res.ok) {
                setEventEditing(undefined);
                setEvTitle("");
                setEvDesc("");
              }
              setMessage(
                res.ok ? "Evento guardado correctamente." : res.error
              );
            });
          }}
          className="grid gap-3 sm:grid-cols-3 pt-4 border-t border-border"
        >
          <input
            required
            value={evTitle}
            onChange={(e) => setEvTitle(e.target.value)}
            placeholder="Título del Workshop / Clase Abierta / Instructorado"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs sm:col-span-2"
          />
          <select
            value={evType}
            onChange={(e) =>
              setEvType(
                e.target.value as
                  | "WORKSHOP"
                  | "OPEN_CLASS"
                  | "INSTRUCTOR_COURSE"
                  | "SPECIAL"
              )
            }
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          >
            <option value="WORKSHOP">Workshop</option>
            <option value="OPEN_CLASS">Clase Abierta</option>
            <option value="INSTRUCTOR_COURSE">Instructorado</option>
            <option value="SPECIAL">Evento Especial</option>
          </select>
          <input
            type="date"
            required
            value={evDate}
            onChange={(e) => setEvDate(e.target.value)}
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          />
          <input
            type="time"
            required
            value={evTime}
            onChange={(e) => setEvTime(e.target.value)}
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          />
          <select
            value={evCoachId}
            onChange={(e) => setEvCoachId(e.target.value)}
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          >
            <option value="">Equipo Pilates Club ®</option>
            {coaches.map((c) => (
              <option key={c.id} value={c.id}>
                Coach {c.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={0}
            value={evPrice}
            onChange={(e) => setEvPrice(Number(e.target.value))}
            placeholder="Precio ARS"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          />
          <input
            type="number"
            min={1}
            value={evCap}
            onChange={(e) => setEvCap(Number(e.target.value))}
            placeholder="Cupo máximo"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs"
          />
          {eventEditing && (
            <label className="text-xs">
              Inscriptas confirmadas
              <input
                type="number"
                required
                min={0}
                max={evCap}
                step={1}
                value={evSeatsSold}
                onChange={(e) => setEvSeatsSold(Number(e.target.value))}
                className="block w-full rounded-xl border border-border px-3 py-2 text-xs"
              />
            </label>
          )}
          <textarea
            required
            rows={2}
            value={evDesc}
            onChange={(e) => setEvDesc(e.target.value)}
            placeholder="Descripción del encuentro"
            className="rounded-xl border border-border bg-canvas/50 px-3 py-2.5 text-xs sm:col-span-3"
          />
          <label className="text-xs">Duración (minutos)
            <input type="number" min={30} value={evDuration} onChange={(e) => setEvDuration(Number(e.target.value))}
              className="block w-full rounded-xl border border-border px-3 py-2 text-xs" />
          </label>
          <label className="text-xs">URL de la foto del evento
            <input type="text" value={evImage} onChange={(e) => setEvImage(e.target.value)}
              className="block w-full rounded-xl border border-border px-3 py-2 text-xs" />
          </label>
          {eventEditing && <button type="button" className="btn-secondary text-xs" onClick={() => {
            setEventEditing(undefined); setEvTitle(""); setEvDesc(""); setEvDuration(90); setEvImage("");
          }}>Cancelar edición</button>}
          <button
            type="submit"
            disabled={isPending}
            className="btn-secondary !min-h-[40px] text-xs"
          >

            {eventEditing ? "Guardar cambios" : "Publicar evento"}
          </button>
        </form>
      </section>
    </div>
  );
}