"use client";

import { maxTransferReceiptBytes, transferReceiptExtensions } from "@/lib/transfer-receipt";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { BookingDialog } from "./BookingDialog";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import {
  BellRing,
  Check,
  Clock,
  Gift,
  Info,
  Minus,
  Plus,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { loginUrl } from "@/lib/auth-return";
import {
  classForCart, forgetCheckoutDraft, readCheckoutDraft, reconcileCheckoutDraft,
  rememberCheckoutInTab, saveCheckoutDraft, type CheckoutDraft,
} from "@/lib/checkout-draft";
import { TermsAcceptanceCheckbox } from "@/components/legal/TermsAcceptanceCheckbox";
import {
  formatCurrencyARS,
  formatDateAR,
  formatTimeAR,
  toArgentinaTime,
} from "@/lib/timezone";
import {
  confirmBookingBatchAction,
  joinClassWaitlistAction,
} from "@/server/actions/bookings";
import type { ExplorerClassCard } from "@/server/queries/booking-portal";
import { useBookingCartStore } from "@/store/booking-cart";

interface CheckoutAddonItem {
  id: string;
  title: string;
  subtitle: string | null;
  description: string;
  conditionsText: string;
  imageUrl: string | null;
  priceArs: number;
  partnerName: string;
  maxQtyPerOrder: number;
}

interface BookingExplorerClientProps {
  initialMode: "DISCIPLINE" | "COACH";
  initialDisciplineSlug: string | null;
  initialCoachSlug: string | null;
  initialPackId: string | null;
  resumeId: string | null;
  isLiveDb: boolean;
  allowDemo: boolean;
  isAuthenticated: boolean;
  usableCredits: number;
  disciplines: Array<{ id: string; slug: string; name: string }>;
  coaches: Array<{
    id: string;
    slug: string;
    name: string;
    bio: string;
    photoUrl: string;
    specialties: string[];
  }>;
  packs: Array<{
    id: string;
    name: string;
    sessionsCount: number;
    priceArs: number;
    validityDays: number;
    activationTrigger: "ON_PURCHASE" | "ON_FIRST_BOOKING";
    allowBankTransfer?: boolean;
    badgeText: string | null;
  }>;
  addons: CheckoutAddonItem[];
  terms: {
    versionNumber: number;
    title: string;
    contentMarkdown: string;
  };
  sessions: ExplorerClassCard[];
}

export function BookingExplorerClient({
  initialMode,
  initialDisciplineSlug,
  initialCoachSlug,
  initialPackId,
  resumeId,
  isLiveDb,
  allowDemo,
  isAuthenticated,
  usableCredits,
  disciplines,
  coaches,
  packs,
  addons,
  terms,
  sessions,
}: BookingExplorerClientProps) {
  const router = useRouter();
  const [hydrated, setHydrated] = useState(false);
  const [isPending, startTransition] = useTransition();

  const {
    items: cartItems,
    selectedPackId,
    addOrRemoveClass,
    removeClass,
    replaceClasses,
    clearClasses,
    setSelectedPackId,
  } = useBookingCartStore();

  const [mode, setMode] = useState<"DISCIPLINE" | "COACH">(initialMode);
  const [selectedDiscipline, setSelectedDiscipline] = useState<string>(
    initialDisciplineSlug ?? "ALL"
  );
  const [selectedCoach, setSelectedCoach] = useState<string>(
    initialCoachSlug ?? coaches[0]?.slug ?? ""
  );

  const matchingSessions = useMemo(() => sessions.filter((session) =>
    mode === "COACH"
      ? !selectedCoach || session.coachSlug === selectedCoach
      : selectedDiscipline === "ALL" || session.disciplineSlug === selectedDiscipline,
  ), [sessions, mode, selectedCoach, selectedDiscipline]);

  const availableDays = useMemo(() => {
    const map = new Map<string, Date>();
    for (const s of matchingSessions) {
      const arDate = toArgentinaTime(s.startsAtIso);
      const key = format(arDate, "yyyy-MM-dd");
      if (!map.has(key)) map.set(key, arDate);
    }
    return Array.from(map.entries()).map(([key, arDate]) => ({
      key,
      dayLabel: format(arDate, "EEE", { locale: es }),
      dayNum: format(arDate, "d"),
      monthLabel: format(arDate, "MMM", { locale: es }),
    }));
  }, [matchingSessions]);

  const [preferredDateKey, setSelectedDateKey] = useState<string>(
    availableDays[0]?.key ?? ""
  );
  const selectedDateKey = availableDays.some((day) => day.key === preferredDateKey)
    ? preferredDateKey : availableDays[0]?.key ?? "";
  const [detailSession, setDetailSession] = useState<ExplorerClassCard | null>(
    null
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const checkoutTitleId = useId();
  const detailTitleId = useId();
  const checkoutButton = useRef<HTMLButtonElement>(null);
  const checkoutOpener = useRef<HTMLButtonElement | null>(null);
  const detailOpener = useRef<HTMLButtonElement | null>(null);
  const [acceptedPurchase, setAcceptedPurchase] = useState("");
  const [acceptedBooking, setAcceptedBooking] = useState("");

  // Estado de Cupón, Upsells Spa y Método de Pago
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountArs: number;
    label: string;
    packId: string;
    subtotal: number;
  } | null>(null);
  const [couponRequest, setCouponRequest] = useState<{ code: string } | null>(null);
  const [couponFeedback, setCouponFeedback] = useState<string | null>(null);
  const [addonQtyMap, setAddonQtyMap] = useState<Record<string, number>>({});
  const [paymentMethod, setPaymentMethod] = useState<
    "MERCADOPAGO" | "BANK_TRANSFER"
  >("MERCADOPAGO");
  const [transferReceipt, setTransferReceipt] = useState<File | null>(null);

  const [checkoutMode, setCheckoutMode] = useState<"USE_CREDITS" | "BUY_PACK">(
    usableCredits > 0 && !initialPackId ? "USE_CREDITS" : "BUY_PACK"
  );
  const [toast, setToast] = useState<{
    type: "ok" | "warn" | "err";
    text: string;
  } | null>(null);

  const activePackId =
    selectedPackId ??
    packs.find((p) => p.sessionsCount === 8)?.id ??
    packs[0]?.id ??
    "";
  const chosenPackObj = packs.find((p) => p.id === activePackId);
  const restoredId = useRef<string | null>(null);
  const openedPack = useRef<string | null>(null);
  const [resumedDraft, setResumedDraft] = useState<string | null>(null);
  const [reviewNotice, setReviewNotice] = useState("");

  useEffect(() => {
    setHydrated(true);
    if (resumeId && isAuthenticated) {
      if (restoredId.current === resumeId) return;
      restoredId.current = resumeId;
      setDrawerOpen(true);
      setAcceptedPurchase("");
      setAcceptedBooking("");
      const saved = readCheckoutDraft(resumeId);
      if (saved) {
        setResumedDraft(resumeId);
        const { draft } = saved;
        const { items, extras, changed } = reconcileCheckoutDraft(draft, sessions, addons);
        replaceClasses(items);
        setCheckoutMode(draft.mode);
        setSelectedPackId(draft.packId || null);
        setAddonQtyMap(extras);
        setCouponInput(draft.coupon);
        setCouponRequest(draft.coupon ? { code: draft.coupon } : null);
        const selectedPlan = packs.find((p) => p.id === draft.packId);
        const transferAllowed = isLiveDb && selectedPlan?.allowBankTransfer && items.length === 0;
        setPaymentMethod(transferAllowed ? draft.payment : "MERCADOPAGO");
        setTransferReceipt(null);
        const message = draft.mode === "BUY_PACK" && !selectedPlan ? "El pack que habías elegido ya no está disponible. Elegí otro para continuar."
          : changed ? "Actualizamos tu selección. Algunos turnos o extras ya no están disponibles en la cantidad elegida."
          : "Retomaste tu selección. Revisá el resumen antes de confirmar.";
        setReviewNotice(message);
      } else {
        if (initialPackId) {
          setCheckoutMode("BUY_PACK");
          setSelectedPackId(initialPackId);
        }
        setReviewNotice("No encontramos el borrador en este navegador. Revisá tu selección antes de continuar.");
      }
      return;
    }
    if (initialPackId && openedPack.current !== initialPackId) {
      openedPack.current = initialPackId;
      setSelectedPackId(initialPackId);
      setCheckoutMode("BUY_PACK");
      setDrawerOpen(true);
    }
  }, [resumeId, isAuthenticated, isLiveDb, initialPackId, sessions, addons, packs, replaceClasses, setSelectedPackId]);

  // Si cambia a un pack que no permite transferencia, forzamos MERCADOPAGO
  useEffect(() => {
    if ((!isLiveDb || !chosenPackObj?.allowBankTransfer || cartItems.length > 0) && paymentMethod === "BANK_TRANSFER") {
      setPaymentMethod("MERCADOPAGO");
      setTransferReceipt(null);
    }
  }, [chosenPackObj, isLiveDb, paymentMethod, cartItems.length]);

  const filteredSessions = matchingSessions.filter(
    (session) => format(toArgentinaTime(session.startsAtIso), "yyyy-MM-dd") === selectedDateKey,
  );

  const cartIds = useMemo(
    () => new Set(hydrated ? cartItems.map((c) => c.classSessionId) : []),
    [hydrated, cartItems]
  );

  // Cálculo de totales en vivo en el Checkout (Pack - Cupón + Extras Spa)
  const packPriceArs = chosenPackObj?.priceArs ?? 0;
  const currentCoupon = appliedCoupon?.packId === activePackId && appliedCoupon.subtotal === packPriceArs &&
    appliedCoupon.code === couponInput.trim().toUpperCase() ? appliedCoupon : null;
  const couponReady = !couponInput.trim() || Boolean(currentCoupon);
  const discountArs = currentCoupon ? Math.min(packPriceArs, currentCoupon.discountArs) : 0;
  const addonsTotalArs = addons.reduce((acc, addon) => {
    const qty = addonQtyMap[addon.id] ?? 0;
    return acc + addon.priceArs * qty;
  }, 0);
  const finalCheckoutTotalArs =
    Math.max(0, packPriceArs - discountArs) + addonsTotalArs;

  const bookingKey = JSON.stringify([terms.versionNumber, cartItems.map((item) => item.classSessionId).sort()]);
  const purchaseKey = JSON.stringify([terms.versionNumber, activePackId, addonQtyMap, currentCoupon?.code, paymentMethod, finalCheckoutTotalArs]);
  const bookingAccepted = terms.versionNumber > 0 && acceptedBooking === bookingKey;
  const purchaseAccepted = terms.versionNumber > 0 && acceptedPurchase === purchaseKey;

  useEffect(() => {
    if (!couponRequest || !chosenPackObj) return;
    const controller = new AbortController();
    const code = couponRequest.code;
    setAppliedCoupon(null);
    setCouponFeedback("Verificando el cupón…");
    async function validate() {
      try {
        const res = await fetch("/api/checkout/validate-coupon", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code, subtotalArs: packPriceArs }),
          signal: controller.signal,
        });
        const data = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok) {
          setCouponFeedback(data.error ?? "Cupón inválido.");
          return;
        }
        setAppliedCoupon({ code: data.code, discountArs: data.discountArs, label: data.label, packId: activePackId, subtotal: packPriceArs });
        setCouponFeedback(`Aplicado · ${data.label}`);
      } catch {
        if (!controller.signal.aborted) setCouponFeedback("No se pudo verificar el cupón. Volvé a aplicarlo.");
      }
    }
    void validate();
    return () => controller.abort();
  }, [couponRequest, activePackId, packPriceArs, chosenPackObj]);

  const checkoutDraft = useMemo<CheckoutDraft>(() => ({
    mode: checkoutMode,
    packId: activePackId,
    sessionIds: cartItems.map((item) => item.classSessionId),
    extras: addonQtyMap,
    coupon: couponInput.trim(),
    payment: paymentMethod,
  }), [checkoutMode, activePackId, cartItems, addonQtyMap, couponInput, paymentMethod]);

  useEffect(() => {
    if (drawerOpen && resumedDraft) rememberCheckoutInTab(resumedDraft, checkoutDraft, "");
  }, [resumedDraft, drawerOpen, checkoutDraft]);

  function closeCheckout() {
    setDrawerOpen(false);
    setTransferReceipt(null);
    if (resumedDraft) forgetCheckoutDraft(resumedDraft);
    setResumedDraft(null);
    setReviewNotice("");
    const url = new URL(window.location.href);
    url.searchParams.delete("retomar");
    url.searchParams.delete("pack");
    window.history.replaceState(window.history.state, "", url);
  }

  function continueAfterLogin() {
    router.push(loginUrl(saveCheckoutDraft(checkoutDraft, "")));
  }

  const updateAddonQty = (addonId: string, delta: number, maxQty: number) => {
    setAddonQtyMap((prev) => {
      const current = prev[addonId] ?? 0;
      const next = Math.max(0, Math.min(maxQty, current + delta));
      const copy = { ...prev };
      if (next === 0) delete copy[addonId];
      else copy[addonId] = next;
      return copy;
    });
  };

  const handleToggleClass = (session: ExplorerClassCard) => {
    setToast(null);
    const res = addOrRemoveClass(classForCart(session));

    if (res.action === "OVERLAP_ERROR") {
      setToast({
        type: "warn",
        text: `Ya tenés ${res.conflictWith} en ese mismo horario dentro de tu selección.`,
      });
    }
  };

  const handleJoinWaitlist = (sessionId: string) => {
    startTransition(async () => {
      const res = await joinClassWaitlistAction(sessionId);
      if (!res.ok) {
        setToast({ type: "err", text: res.error });
        return;
      }
      setToast({
        type: "ok",
        text: "Te sumamos a la lista de espera. Si se libera una cama te avisamos automáticamente.",
      });
    });
  };

  const refreshTerms = () => {
    setAcceptedBooking("");
    setAcceptedPurchase("");
    router.refresh();
  };

  const handleConfirmWithExistingPacks = () => {
    if (!bookingAccepted) return;
    setToast(null);

    startTransition(async () => {
      const res = await confirmBookingBatchAction({
        classSessionIds: cartItems.map((i) => i.classSessionId),
        acceptedTermsVersion: terms.versionNumber,
      });

      if (!res.ok) {
        if ("authenticationRequired" in res && res.authenticationRequired) {
          continueAfterLogin();
          return;
        }
        if ("code" in res && res.code === "TERMS_CHANGED") refreshTerms();
        setToast({ type: "err", text: res.error });
        return;
      }

      clearClasses();
      closeCheckout();
      router.push(`/mi-cuenta?reservadas=${res.bookedCount}`);
      router.refresh();
    });
  };

  const handleProceedToCheckout = async () => {
    if (!purchaseAccepted || !couponReady || (cartItems.length && !bookingAccepted) || !chosenPackObj) return;
    setToast(null);

    const addonsSelected = Object.entries(addonQtyMap)
      .filter(([, q]) => q > 0)
      .map(([addonId, quantity]) => ({ addonId, quantity }));

    startTransition(async () => {
      try {
        const checkout = JSON.stringify({
          packPlanId: activePackId,
          cartSessionIds: cartItems.map((c) => c.classSessionId),
          addonsSelected,
          couponCode: currentCoupon?.code,
          paymentMethod,
          expectedTotalArs: finalCheckoutTotalArs,
          acceptedTermsVersion: terms.versionNumber,
          acceptedBookingTermsVersion: cartItems.length && bookingAccepted ? terms.versionNumber : undefined,
        });
        let request: RequestInit = { method: "POST", headers: { "Content-Type": "application/json" }, body: checkout };
        if (paymentMethod === "BANK_TRANSFER") {
          if (!transferReceipt) return;
          const form = new FormData();
          form.set("checkout", checkout);
          form.set("receipt", transferReceipt);
          request = { method: "POST", body: form };
        }
        const res = await fetch("/api/checkout/create-session", request);
        const data = await res.json();
        if (!res.ok) {
          if (res.status === 401) {
            continueAfterLogin();
            return;
          }
          if (data.code === "TERMS_CHANGED") {
            refreshTerms();
          } else if (data.code === "QUOTE_CHANGED") {
            setAcceptedPurchase("");
            router.refresh();
          }
          setToast({
            type: "err",
            text: data.error ?? "No se pudo iniciar el checkout.",
          });
          return;
        }
        forgetCheckoutDraft(resumedDraft);
        window.location.href = data.checkoutUrl;
      } catch {
        setToast({ type: "err", text: "Error de conexión al iniciar el pago." });
      }
    });
  };

  const cartCount = hydrated ? cartItems.length : 0;

  return (
    <div className="space-y-8 pb-28">
      {!isLiveDb && (
        <div className="rounded-editorial border border-status-waitlist/35 bg-status-waitlistBg px-4 py-3 text-xs text-ink flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>Modo Interactivo Local:</strong> Probá sumar clases, agregar un <strong>Extra de Spa</strong> en el checkout, aplicar <code>BIENVENIDA10</code> o <code>RECOLETA15000</code> y ver el voucher generado.
          </span>
          <Link href="/mi-cuenta" className="underline font-semibold">
            Ir a Mi Cuenta ({usableCredits} ses. disponibles) →
          </Link>
        </div>
      )}

      {toast && !drawerOpen && (
        <div
          className={`rounded-editorial border px-4 py-3 text-sm flex items-center justify-between gap-3 ${
            toast.type === "ok"
              ? "bg-status-availableBg border-status-available/30 text-[#3C5B40]"
              : toast.type === "warn"
              ? "bg-status-waitlistBg border-status-waitlist/40 text-[#775400]"
              : "bg-status-soldoutBg border-status-soldout/40 text-[#7E4232]"
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* CABECERA Y SELECTOR DE DOBLE MODO */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
        <div className="space-y-2">
          <p className="text-xs uppercase tracking-[0.2em] text-ink-muted">
            Agenda en Tiempo Real · Huso Buenos Aires
          </p>
          <h1 className="text-3xl sm:text-5xl font-serif">
            Reservá tus clases de corrido
          </h1>
          <p className="text-sm text-ink-muted max-w-xl">
            Sumá distintos días, horarios y disciplinas a tu selección y confirmalos todos juntos en un solo paso.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto">
          <div className="inline-flex rounded-pill bg-surface border border-border p-1 shadow-card">
            <button
              type="button"
              onClick={() => setMode("DISCIPLINE")}
              className={`px-4 py-2 rounded-pill text-xs font-medium transition-colors ${
                mode === "DISCIPLINE"
                  ? "bg-ink text-[#F5F4F0]"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Por disciplina
            </button>
            <button
              type="button"
              onClick={() => setMode("COACH")}
              className={`px-4 py-2 rounded-pill text-xs font-medium transition-colors inline-flex items-center gap-1.5 ${
                mode === "COACH"
                  ? "bg-ink text-[#F5F4F0]"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" />
              Elegí tu Coach
            </button>
          </div>

          <button
            type="button"
            ref={checkoutButton}
            onClick={(event) => { checkoutOpener.current = event.currentTarget; setDrawerOpen(true); }}
            className="btn-primary !min-h-[40px] !px-4 text-xs gap-2"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span>Checkout ({cartCount})</span>
          </button>
        </div>
      </div>

      {/* FILTRO SEGÚN MODO */}
      {mode === "DISCIPLINE" ? (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedDiscipline("ALL")}
            className={`px-4 py-2 rounded-pill text-xs font-medium whitespace-nowrap border transition-colors ${
              selectedDiscipline === "ALL"
                ? "bg-brand border-brand text-ink"
                : "bg-surface border-border text-ink-muted hover:text-ink"
            }`}
          >
            Todas las disciplinas
          </button>
          {disciplines.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setSelectedDiscipline(d.slug)}
              className={`px-4 py-2 rounded-pill text-xs font-medium whitespace-nowrap border transition-colors ${
                selectedDiscipline === d.slug
                  ? "bg-brand border-brand text-ink"
                  : "bg-surface border-border text-ink-muted hover:text-ink"
              }`}
            >
              {d.name}
            </button>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {coaches.map((c) => {
            const active = selectedCoach === c.slug;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setSelectedCoach(c.slug);
                  setSelectedDateKey("");
                }}
                className={`text-left rounded-editorial p-3.5 border transition-all flex items-center gap-3 ${
                  active
                    ? "bg-surface border-ink ring-1 ring-ink shadow-card"
                    : "bg-surface/70 border-border hover:border-ink/40"
                }`}
              >
                <img
                  src={c.photoUrl}
                  alt={`Coach ${c.name}`}
                  className="h-12 w-12 rounded-full object-cover shrink-0 border border-border"
                />
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wider text-ink-muted">
                    Coach
                  </p>
                  <p className="font-serif text-lg leading-tight truncate text-ink">
                    {c.name}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* SELECTOR DE FECHAS */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {mode === "COACH" && (
          <button
            type="button"
            onClick={() => setSelectedDateKey("")}
            className={`px-4 py-2.5 rounded-editorial border text-xs font-medium whitespace-nowrap ${
              selectedDateKey === ""
                ? "bg-ink text-[#F5F4F0] border-ink"
                : "bg-surface border-border text-ink-muted"
            }`}
          >
            Próximos días
          </button>
        )}
        {availableDays.map((day) => {
          const active = selectedDateKey === day.key;
          return (
            <button
              key={day.key}
              type="button"
              onClick={() => setSelectedDateKey(day.key)}
              className={`min-w-[72px] px-3 py-2.5 rounded-editorial border text-center transition-colors shrink-0 ${
                active
                  ? "bg-ink text-[#F5F4F0] border-ink shadow-card"
                  : "bg-surface text-ink border-border hover:border-ink/40"
              }`}
            >
              <span className="block text-[10px] uppercase tracking-wider opacity-75">
                {day.dayLabel}
              </span>
              <span className="block text-lg font-serif font-semibold leading-tight">
                {day.dayNum}
              </span>
              <span className="block text-[10px] uppercase opacity-70">
                {day.monthLabel}
              </span>
            </button>
          );
        })}
      </div>

      {/* GRILLA DE TURNOS */}
      {filteredSessions.length === 0 ? (
        <div className="card-editorial p-10 text-center space-y-2">
          <p className="font-serif text-2xl text-ink">
            {sessions.length ? "No hay turnos con este filtro" : "Todavía no hay clases publicadas"}
          </p>
          <p className="text-xs text-ink-muted">
            {sessions.length
              ? "Elegí otra disciplina o Coach para ver fechas disponibles."
              : "Consultá al estudio cuándo se publica la próxima grilla."}
          </p>
          {!sessions.length && <div className="flex flex-wrap justify-center gap-2">
            <Link className="btn-secondary" href="/#contacto">Contactar al estudio</Link>
            {allowDemo && <Link className="btn-secondary" href="/reservar?demo=1">Ver agenda de ejemplo</Link>}
          </div>}
        </div>
      ) : (
        <div className="grid gap-3.5 md:grid-cols-2">
          {filteredSessions.map((sess) => {
            const inCart = cartIds.has(sess.id);
            const isFull = sess.seatsAvailable === 0;

            return (
              <article
                key={sess.id}
                className={`card-editorial p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all ${
                  inCart ? "ring-2 ring-ink border-ink bg-[#FAF9F5]" : ""
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-ink text-sm">
                      {formatTimeAR(sess.startsAtIso)}
                    </span>
                    <span className="text-ink-muted capitalize">
                      · {formatDateAR(sess.startsAtIso, "EEE d MMM")}
                    </span>
                    {sess.alreadyBookedByMe ? (
                      <span className="rounded-pill bg-status-availableBg text-[#3C5B40] px-2.5 py-0.5 text-[11px] font-semibold">
                        Ya reservada
                      </span>
                    ) : isFull ? (
                      <span className="rounded-pill bg-status-waitlistBg text-[#775400] px-2.5 py-0.5 text-[11px] font-semibold">
                        Completa · Lista de espera ({sess.waitlistCount})
                      </span>
                    ) : (
                      <span className="rounded-pill bg-status-availableBg text-[#3C5B40] px-2.5 py-0.5 text-[11px] font-medium">
                        {sess.seatsAvailable}{" "}
                        {sess.seatsAvailable === 1
                          ? "última cama"
                          : "camas disponibles"}
                      </span>
                    )}
                  </div>

                  <h3 className="text-2xl font-serif text-ink">
                    {sess.disciplineName}
                  </h3>

                  <div className="flex items-center gap-3 text-xs text-ink-muted">
                    <span>
                      Coach:{" "}
                      <strong className="text-ink font-medium">
                        {sess.coachName}
                      </strong>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {sess.durationMinutes} min
                    </span>
                    <button
                      type="button"
                      onClick={(event) => { detailOpener.current = event.currentTarget; setDetailSession(sess); }}
                      className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-ink"
                    >
                      <Info className="h-3 w-3" />
                      Más info
                    </button>
                  </div>
                </div>

                <div className="shrink-0">
                  {sess.alreadyBookedByMe ? (
                    <Link
                      href="/mi-cuenta"
                      className="btn-secondary !min-h-[40px] !px-4 text-xs w-full sm:w-auto"
                    >
                      Ver en Mi Cuenta
                    </Link>
                  ) : isFull ? (
                    <button
                      type="button"
                      disabled={isPending || sess.alreadyWaitlistedByMe}
                      onClick={() => handleJoinWaitlist(sess.id)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-pill border border-status-waitlist/50 bg-status-waitlistBg text-[#775400] text-xs font-semibold w-full sm:w-auto hover:bg-status-waitlist/15 disabled:opacity-60"
                    >
                      <BellRing className="h-3.5 w-3.5" />
                      {sess.alreadyWaitlistedByMe
                        ? "Alerta activa"
                        : "Crear alerta / Espera"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleToggleClass(sess)}
                      className={
                        inCart
                          ? "inline-flex items-center justify-center gap-1.5 min-h-[42px] px-5 rounded-pill bg-ink text-[#F5F4F0] text-xs font-medium w-full sm:w-auto"
                          : "btn-primary !min-h-[42px] !px-5 text-xs gap-1.5 w-full sm:w-auto"
                      }
                    >
                      {inCart ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-brand" />
                          En tu selección
                        </>
                      ) : (
                        <>
                          <Plus className="h-3.5 w-3.5" />
                          Sumar turno
                        </>
                      )}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* BARRA FLOTANTE MULTI-CLASE */}
      {cartCount > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-40 bg-ink text-[#F5F4F0] border-t border-ink shadow-floating px-4 py-3.5">
          <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs text-brand font-medium">
                Reserva multi-clase “de corrido”
              </p>
              <p className="text-sm font-medium truncate">
                Tenés {cartCount}{" "}
                {cartCount === 1 ? "turno elegido" : "turnos elegidos"} para confirmar juntos
              </p>
            </div>
            <button
              type="button"
              onClick={(event) => { checkoutOpener.current = event.currentTarget; setDrawerOpen(true); }}
              className="btn-primary !min-h-[42px] !px-5 text-xs shrink-0"
            >
              Revisar y confirmar →
            </button>
          </div>
        </div>
      )}

      {/* MODAL DETALLE DE CLASE */}
      {detailSession && (
        <BookingDialog
          labelledBy={detailTitleId}
          opener={detailOpener.current}
          onDismiss={() => setDetailSession(null)}
          className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85dvh] w-full max-w-none rounded-t-2xl bg-surface p-0 shadow-floating backdrop:bg-ink/50 sm:inset-0 sm:m-auto sm:max-w-md sm:rounded-editorial"
        >
          {(dismiss) => <div className="space-y-4 p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-ink-muted capitalize">
                  {formatDateAR(detailSession.startsAtIso)} ·{" "}
                  {formatTimeAR(detailSession.startsAtIso)}
                </p>
                <h3 id={detailTitleId} className="text-2xl font-serif mt-0.5">
                  {detailSession.disciplineName}
                </h3>
              </div>
              <button
                type="button"
                onClick={dismiss}
                aria-label="Cerrar detalle de clase"
                className="inline-grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-canvas focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-3 rounded-xl bg-canvas p-3 border border-border">
              <img
                src={detailSession.coachPhotoUrl}
                alt={detailSession.coachName}
                className="h-11 w-11 rounded-full object-cover"
              />
              <div>
                <p className="text-[11px] uppercase tracking-wider text-ink-muted">
                  Guiada por tu Coach
                </p>
                <p className="text-sm font-semibold text-ink">
                  {detailSession.coachName}
                </p>
              </div>
            </div>

            <p className="text-sm text-ink-muted leading-relaxed">
              {detailSession.fullDescription}
            </p>

            <button
              type="button"
              onClick={dismiss}
              className="btn-secondary w-full"
            >
              Cerrar
            </button>
          </div>}
        </BookingDialog>
      )}

      {/* DRAWER DE CHECKOUT COMPLETO CON UPSELLS SPA ESTILO PEDIDOSYA + CUPÓN */}
      {drawerOpen && (
        <BookingDialog
          labelledBy={checkoutTitleId}
          opener={checkoutOpener.current ?? checkoutButton.current}
          onDismiss={closeCheckout}
          className="fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-none w-full max-w-xl overflow-hidden border-l border-border bg-surface p-0 shadow-floating backdrop:bg-ink/50"
        >
          {(dismiss) => <div className="flex h-full flex-col justify-between">
            {reviewNotice && <p role="status" className="shrink-0 border-b border-border bg-canvas px-5 py-2 text-sm">{reviewNotice}</p>}
            <div className="flex items-center justify-between px-6 py-4 border-b border-border">
              <div>
                <h2 id={checkoutTitleId} className="text-2xl font-serif">Tu selección</h2>
                <p className="text-xs text-ink-muted">
                  Sesiones disponibles hoy: <strong>{usableCredits}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={dismiss}
                aria-label="Cerrar checkout"
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-canvas focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
              {/* 1. Turnos en carrito */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    Turnos seleccionados ({cartCount})
                  </h3>
                  {cartCount > 0 && (
                    <button
                      type="button"
                      onClick={clearClasses}
                      className="text-xs text-ink-muted underline hover:text-ink"
                    >
                      Vaciar selección
                    </button>
                  )}
                </div>

                {cartCount === 0 ? (
                  <p className="rounded-xl border border-border bg-canvas/50 p-3.5 text-xs text-ink-muted">
                    Podés comprar tu pack hoy mismo y elegir los horarios después (en packs de 4 a 16 sesiones los 30 días corren recién desde tu primera reserva).
                  </p>
                ) : (
                  <div className="space-y-2">
                    {cartItems.map((item) => (
                      <div
                        key={item.classSessionId}
                        className="rounded-xl border border-border bg-canvas/40 px-3.5 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div>
                          <p className="text-sm font-medium text-ink">
                            {item.disciplineName} ·{" "}
                            <span className="font-normal text-ink-muted">
                              Coach {item.coachName}
                            </span>
                          </p>
                          <p className="text-xs text-ink-muted capitalize">
                            {formatDateAR(item.startsAtIso, "EEEE d MMM")} ·{" "}
                            {formatTimeAR(item.startsAtIso)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeClass(item.classSessionId)}
                          className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#7E4232] focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink"
                          aria-label={`Quitar turno de ${item.disciplineName} del ${formatDateAR(item.startsAtIso)} a las ${formatTimeAR(item.startsAtIso)}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 2. Modalidad: Usar créditos vs Comprar Pack */}
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={cartCount === 0}
                    onClick={() => setCheckoutMode("USE_CREDITS")}
                    className={`rounded-xl border p-3 text-left text-xs transition-all disabled:opacity-45 ${
                      checkoutMode === "USE_CREDITS"
                        ? "border-ink bg-canvas font-semibold"
                        : "border-border bg-surface text-ink-muted"
                    }`}
                  >
                    <span className="block text-ink">Usar mi pack actual</span>
                    <span className="text-[11px] text-ink-muted">
                      Disponibles: {usableCredits} ses.
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCheckoutMode("BUY_PACK")}
                    className={`rounded-xl border p-3 text-left text-xs transition-all ${
                      checkoutMode === "BUY_PACK"
                        ? "border-ink bg-canvas font-semibold"
                        : "border-border bg-surface text-ink-muted"
                    }`}
                  >
                    <span className="block text-ink">Comprar Pack / Clase</span>
                    <span className="text-[11px] text-ink-muted">
                      MercadoPago ARS
                    </span>
                  </button>
                </div>

                {checkoutMode === "BUY_PACK" && (
                  <div className="space-y-5 pt-1">
                    {/* Selector de Pack */}
                    <div className="space-y-1.5">
                      <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                        1. Elegí tu Pack
                      </span>
                      <div className="grid gap-2 max-h-48 overflow-y-auto pr-1">
                        {packs.map((p) => {
                          const selected = p.id === activePackId;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                setSelectedPackId(p.id);
                                setAppliedCoupon(null);
                              }}
                              className={`rounded-xl border px-4 py-2.5 flex items-center justify-between text-left transition-all ${
                                selected
                                  ? "border-ink bg-canvas ring-1 ring-ink"
                                  : "border-border bg-surface hover:border-ink/40"
                              }`}
                            >
                              <div>
                                <p className="text-sm font-medium text-ink">
                                  {p.name}
                                </p>
                                <p className="text-[11px] text-ink-muted">
                                  30 días desde{" "}
                                  {p.activationTrigger === "ON_PURCHASE"
                                    ? "la compra"
                                    : "tu 1ra reserva"}
                                </p>
                              </div>
                              <span className="text-sm font-semibold text-ink">
                                {formatCurrencyARS(p.priceArs)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* BLOQUE UPSELL ESTILO PEDIDOSYA: "SUMÁ ESTO A TU COMPRA" */}
                    {addons.length > 0 && (
                      <div className="rounded-editorial border border-brand bg-[#F9F8F3] p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Gift className="h-4 w-4 text-status-waitlist" />
                            <h4 className="text-sm font-semibold text-ink">
                              Sumá bienestar a tu compra
                            </h4>
                          </div>
                          <span className="text-[10px] uppercase tracking-wider rounded-pill bg-surface border border-border px-2.5 py-0.5 text-ink-muted">
                            Alianza Exclusiva
                          </span>
                        </div>

                        <div className="space-y-2.5">
                          {addons.map((addon) => {
                            const qty = addonQtyMap[addon.id] ?? 0;
                            return (
                              <div
                                key={addon.id}
                                className={`rounded-xl border p-3 bg-surface flex flex-wrap items-center justify-between gap-3 transition-all ${
                                  qty > 0
                                    ? "border-ink ring-1 ring-ink"
                                    : "border-border"
                                }`}
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  {addon.imageUrl && (
                                    <img
                                      src={addon.imageUrl}
                                      alt={addon.title}
                                      className="h-14 w-14 rounded-lg object-cover shrink-0 border border-border"
                                    />
                                  )}
                                  <div className="min-w-0">
                                    <p className="text-[10px] uppercase tracking-wider text-ink-muted truncate">
                                      {addon.partnerName}
                                    </p>
                                    <p className="text-xs sm:text-sm font-medium text-ink leading-snug">
                                      {addon.title}
                                    </p>
                                    <p className="text-xs font-semibold text-status-available mt-0.5">
                                      Por +{formatCurrencyARS(addon.priceArs)}
                                    </p>
                                  </div>
                                </div>

                                <div className="inline-flex shrink-0 items-center gap-1 rounded-pill border border-ink bg-canvas">
                                  <button
                                    type="button"
                                    aria-label={`Quitar una unidad de ${addon.title}`}
                                    aria-disabled={qty === 0}
                                    onClick={() => { if (qty > 0) updateAddonQty(addon.id, -1, addon.maxQtyPerOrder); }}
                                    className="grid h-11 w-11 place-items-center rounded-full text-ink aria-disabled:text-ink-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink"
                                  >
                                    <Minus aria-hidden="true" className="h-4 w-4" />
                                  </button>
                                  <span role="status" aria-label={`Cantidad de ${addon.title}`} className="w-4 text-center text-xs font-semibold">
                                    {qty}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`Sumar una unidad de ${addon.title}`}
                                    aria-disabled={qty >= addon.maxQtyPerOrder}
                                    onClick={() => { if (qty < addon.maxQtyPerOrder) updateAddonQty(addon.id, 1, addon.maxQtyPerOrder); }}
                                    className="grid h-11 w-11 place-items-center rounded-full text-ink aria-disabled:text-ink-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink"
                                  >
                                    <Plus aria-hidden="true" className="h-4 w-4" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Cupón de descuento con validación instantánea */}
                    <div className="space-y-1.5">
                      <label htmlFor="checkout-coupon" className="text-[11px] uppercase tracking-wider text-ink-muted font-medium flex items-center gap-1">
                        <Tag className="h-3 w-3" />
                        Código de descuento (opcional)
                      </label>
                      <div className="flex gap-2">
                        <input
                          id="checkout-coupon"
                          value={couponInput}
                          onChange={(e) => {
                            setCouponInput(e.target.value);
                            setCouponRequest(null);
                            setAppliedCoupon(null);
                            setCouponFeedback(e.target.value.trim() ? "Aplicá el cupón para actualizar el total." : null);
                          }}
                          placeholder="Ej. BIENVENIDA10"
                          className="flex-1 rounded-xl border border-border bg-canvas/50 px-3.5 py-2 text-xs uppercase"
                        />
                        <button
                          type="button"
                          disabled={!couponInput.trim()}
                          onClick={() => setCouponRequest({ code: couponInput.trim() })}
                          className="btn-secondary !min-h-[36px] !px-4 !py-1.5 text-xs"
                        >
                          Aplicar
                        </button>
                      </div>
                      {couponFeedback && (
                        <p role="status" className="text-[11px] text-status-available font-medium">
                          {couponFeedback}
                        </p>
                      )}
                    </div>

                    {/* Opción secundaria de transferencia SOLO si la dueña la activó en este pack */}
                    {isLiveDb && chosenPackObj?.allowBankTransfer && cartItems.length === 0 && (
                      <div className="rounded-xl border border-border bg-canvas/40 p-3.5 space-y-2.5">
                        <p className="text-xs font-semibold text-ink">
                          Medio de pago habilitado para este pack
                        </p>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => { setPaymentMethod("MERCADOPAGO"); setTransferReceipt(null); }}
                            className={`rounded-lg border p-2 font-medium ${
                              paymentMethod === "MERCADOPAGO"
                                ? "border-ink bg-surface"
                                : "border-border text-ink-muted"
                            }`}
                          >
                            MercadoPago (Acreditación inmediata)
                          </button>
                          <button
                            type="button"
                            onClick={() => setPaymentMethod("BANK_TRANSFER")}
                            className={`rounded-lg border p-2 font-medium ${
                              paymentMethod === "BANK_TRANSFER"
                                ? "border-ink bg-surface"
                                : "border-border text-ink-muted"
                            }`}
                          >
                            Transferencia (Con revisión)
                          </button>
                        </div>
                        {paymentMethod === "BANK_TRANSFER" && (
                          <label className="block space-y-1">
                            <span>Comprobante de transferencia (PDF, JPG o PNG, hasta 2 MB)</span>
                            <input
                              type="file"
                              accept={Object.keys(transferReceiptExtensions).join(",")}
                              onChange={(event) => {
                                const file = event.target.files?.[0];
                                const valid = file && file.size > 0 && file.size <= maxTransferReceiptBytes &&
                                  Object.hasOwn(transferReceiptExtensions, file.type);
                                setTransferReceipt(valid ? file : null);
                                if (file && !valid) event.target.value = "";
                                setToast(file && !valid ? { type: "err", text: "Elegí un PDF, JPG o PNG de hasta 2 MB." } : null);
                              }}
                              className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-xs"
                            />
                            <span className="block text-ink-muted">Alias: PILATES.CLUB.CABA</span>
                          </label>
                        )}
                      </div>
                    )}

                    {/* Desglose transparente antes de pagar */}
                    <div className="rounded-xl bg-canvas/70 border border-border p-3.5 space-y-1.5 text-xs">
                      <div className="flex justify-between">
                        <span className="text-ink-muted">{chosenPackObj?.name}</span>
                        <span>{formatCurrencyARS(packPriceArs)}</span>
                      </div>
                      {discountArs > 0 && (
                        <div className="flex justify-between text-status-available font-medium">
                          <span>Descuento ({appliedCoupon?.code})</span>
                          <span>-{formatCurrencyARS(discountArs)}</span>
                        </div>
                      )}
                      {addonsTotalArs > 0 && (
                        <div className="flex justify-between text-ink">
                          <span>Extras Alianza Bienestar</span>
                          <span>+{formatCurrencyARS(addonsTotalArs)}</span>
                        </div>
                      )}
                      <div className="flex justify-between pt-2 border-t border-border text-sm font-semibold text-ink">
                        <span>Total a abonar</span>
                        <span>{formatCurrencyARS(finalCheckoutTotalArs)}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Aceptación obligatoria de Términos y Condiciones */}
              {checkoutMode === "BUY_PACK" && <TermsAcceptanceCheckbox
                purpose="la compra"
                versionNumber={terms.versionNumber}
                title={terms.title}
                contentMarkdown={terms.contentMarkdown}
                checked={purchaseAccepted}
                onCheckedChange={(checked) => setAcceptedPurchase(checked ? purchaseKey : "")}
              />}
              {(checkoutMode === "USE_CREDITS" || cartCount > 0) && <TermsAcceptanceCheckbox
                purpose="la reserva"
                versionNumber={terms.versionNumber}
                title={terms.title}
                contentMarkdown={terms.contentMarkdown}
                checked={bookingAccepted}
                onCheckedChange={(checked) => setAcceptedBooking(checked ? bookingKey : "")}
              />}
            </div>

            <div className="p-6 border-t border-border bg-canvas/60 space-y-2.5">
              {toast && <p role="alert" className="text-sm text-ink">{toast.text}</p>}
              {!isAuthenticated && isLiveDb ? (
                <button type="button"
                  onClick={continueAfterLogin}
                  className="btn-primary w-full text-center"
                >
                  Ingresá con tu email para finalizar
                </button>
              ) : checkoutMode === "USE_CREDITS" ? (
                <button
                  type="button"
                  disabled={
                    isPending ||
                    !bookingAccepted ||
                    cartCount === 0 ||
                    usableCredits < cartCount
                  }
                  onClick={handleConfirmWithExistingPacks}
                  className="btn-primary w-full"
                >
                  {isPending
                    ? "Confirmando tus reformers..."
                    : usableCredits < cartCount
                    ? `Te faltan ${cartCount - usableCredits} sesiones (elegí Comprar Pack)`
                    : `Confirmar ${cartCount} ${
                        cartCount === 1 ? "reserva" : "reservas"
                      } con mi pack`}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={
                    isPending ||
                    !purchaseAccepted || !couponReady ||
                    (cartCount > 0 && !bookingAccepted) ||
                    !chosenPackObj ||
                    (paymentMethod === "BANK_TRANSFER" && !transferReceipt)
                  }
                  onClick={handleProceedToCheckout}
                  className="btn-primary w-full gap-2"
                >
                  <Sparkles className="h-4 w-4" />
                  {isPending
                    ? "Generando orden segura..."
                    : paymentMethod === "BANK_TRANSFER"
                    ? `Informar transferencia (${formatCurrencyARS(
                        finalCheckoutTotalArs
                      )})`
                    : `Pagar ${formatCurrencyARS(
                        finalCheckoutTotalArs
                      )} en MercadoPago`}
                </button>
              )}
            </div>
          </div>}
        </BookingDialog>
      )}
    </div>
  );
}