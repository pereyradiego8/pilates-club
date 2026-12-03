import { z } from "zod";
import type { ExplorerClassCard } from "@/server/queries/booking-portal";

const prefix = "pilates.checkout.v1.";
const day = 24 * 60 * 60 * 1000;
const schema = z.object({
  mode: z.enum(["BUY_PACK", "USE_CREDITS"]),
  packId: z.string(),
  sessionIds: z.array(z.string()),
  extras: z.record(z.number().int().positive()),
  coupon: z.string(),
  payment: z.enum(["MERCADOPAGO", "BANK_TRANSFER"]),
});
export type CheckoutDraft = z.infer<typeof schema>;

export function saveCheckoutDraft(draft: CheckoutDraft, transferRef: string) {
  const id = crypto.randomUUID();
  const key = prefix + id;
  try {
    const storage = window.localStorage;
    for (const item of Object.keys(storage).filter((name) =>
      name.startsWith(prefix),
    )) {
      const prior = storage.getItem(item);
      try {
        if (prior && JSON.parse(prior).until > Date.now()) continue;
      } catch {
        /* descartar un borrador ilegible */
      }
      storage.removeItem(item);
      window.sessionStorage.removeItem(item + ".ref");
    }
    storage.setItem(key, JSON.stringify({ until: Date.now() + day, draft }));
    if (transferRef && draft.payment === "BANK_TRANSFER")
      window.sessionStorage.setItem(key + ".ref", transferRef);
  } catch {
    // Si el navegador bloquea el almacenamiento, el retorno conserva al menos el pack.
  }
  return (
    "/reservar?" +
    new URLSearchParams({
      retomar: id,
      ...(draft.mode === "BUY_PACK" && draft.packId
        ? { pack: draft.packId }
        : {}),
    })
  );
}

export function forgetCheckoutDraft(id: string | null) {
  if (!id) return;
  const key = prefix + id;
  try {
    window.localStorage.removeItem(key);
    window.sessionStorage.removeItem(key);
    window.sessionStorage.removeItem(key + ".ref");
  } catch {
    /* el flujo también funciona con almacenamiento bloqueado */
  }
}

export function rememberCheckoutInTab(
  id: string,
  draft: CheckoutDraft,
  transferRef: string,
) {
  const key = prefix + id;
  try {
    window.sessionStorage.setItem(
      key,
      JSON.stringify({ until: Date.now() + day, draft }),
    );
    if (draft.payment === "BANK_TRANSFER" && transferRef)
      window.sessionStorage.setItem(key + ".ref", transferRef);
    else window.sessionStorage.removeItem(key + ".ref");
  } catch {
    /* el resumen sigue disponible en memoria */
  }
}

export function readCheckoutDraft(id: string) {
  if (!z.string().uuid().safeParse(id).success) return null;
  const key = prefix + id;
  try {
    const raw =
      window.sessionStorage.getItem(key) ?? window.localStorage.getItem(key);
    if (!raw) return null;
    const { until, draft } = JSON.parse(raw);
    if (!(until > Date.now())) {
      forgetCheckoutDraft(id);
      return null;
    }
    const verified = schema.parse(draft);
    const transferRef = window.sessionStorage.getItem(key + ".ref") ?? "";
    window.sessionStorage.setItem(key, raw);
    window.localStorage.removeItem(key);
    return { draft: verified, transferRef };
  } catch {
    return null;
  }
}

export function classForCart(s: ExplorerClassCard) {
  return {
    classSessionId: s.id,
    disciplineSlug: s.disciplineSlug,
    disciplineName: s.disciplineName,
    coachSlug: s.coachSlug,
    coachName: s.coachName,
    startsAtIso: s.startsAtIso,
    endsAtIso: s.endsAtIso,
    durationMinutes: s.durationMinutes,
  };
}

export function reconcileCheckoutDraft(
  draft: CheckoutDraft,
  sessions: ExplorerClassCard[],
  addons: Array<{ id: string; maxQtyPerOrder: number }>,
) {
  const ids = new Set(draft.sessionIds);
  const items = sessions
    .filter(
      (s) =>
        ids.has(s.id) &&
        s.seatsAvailable > 0 &&
        !s.alreadyBookedByMe &&
        new Date(s.startsAtIso).getTime() > Date.now(),
    )
    .map(classForCart);
  const extras: Record<string, number> = {};
  for (const addon of addons) {
    const qty = Math.min(draft.extras[addon.id] ?? 0, addon.maxQtyPerOrder);
    if (qty > 0) extras[addon.id] = qty;
  }
  return {
    items,
    extras,
    changed:
      items.length !== ids.size ||
      Object.entries(draft.extras).some(([id, qty]) => extras[id] !== qty),
  };
}
