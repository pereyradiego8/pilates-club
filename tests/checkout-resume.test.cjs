const { test } = require("node:test");
const assert = require("node:assert/strict");
const { authReturnPath, loginUrl } = require("../src/lib/auth-return.ts");
const {
  saveCheckoutDraft,
  readCheckoutDraft,
  forgetCheckoutDraft,
  reconcileCheckoutDraft,
} = require("../src/lib/checkout-draft.ts");
const { packDiscountArs } = require("../src/lib/pack-coupon.ts");

function memoryStorage() {
  const items = new Map();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value),
    removeItem: (key) => items.delete(key),
  };
}

test("el retorno de acceso conserva el destino interno con su consulta", () => {
  const path = "/reservar?retomar=eleccion&pack=clase-suelta";
  const login = new URL(loginUrl(path), "https://example.test");
  assert.equal(authReturnPath(login.searchParams.get("next")), path);
  assert.equal(authReturnPath("/admin/estudio"), "/admin/estudio");
  assert.equal(authReturnPath("https://example.org"), "/mi-cuenta");
  assert.equal(authReturnPath(null), "/mi-cuenta");
});

test("el borrador se recupera desde otra pestaña del navegador", (t) => {
  const localStorage = memoryStorage();
  const previousWindow = globalThis.window;
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  });
  globalThis.window = { localStorage, sessionStorage: memoryStorage() };
  const draft = {
    mode: "BUY_PACK",
    packId: "pack-1",
    sessionIds: ["clase-1"],
    extras: { spa: 1 },
    coupon: "DEMO10",
    payment: "BANK_TRANSFER",
  };
  const returnTo = new URL(
    saveCheckoutDraft(draft, "Referencia de prueba"),
    "https://example.test",
  );
  const id = returnTo.searchParams.get("retomar");
  assert.equal(returnTo.searchParams.get("pack"), "pack-1");
  assert.equal([...returnTo.searchParams].length, 2);
  globalThis.window.sessionStorage = memoryStorage();
  assert.deepEqual(readCheckoutDraft(id), { draft, transferRef: "" });
  assert.deepEqual(readCheckoutDraft(id), { draft, transferRef: "" });
  forgetCheckoutDraft(id);
  assert.equal(readCheckoutDraft(id), null);
  assert.equal(readCheckoutDraft("inexistente"), null);
});

test("al volver solo conserva turnos reservables y cantidades disponibles", () => {
  const valid = {
    id: "libre",
    startsAtIso: new Date(Date.now() + 60_000).toISOString(),
    seatsAvailable: 1,
    alreadyBookedByMe: false,
  };
  const sessions = [
    valid,
    { ...valid, id: "llena", seatsAvailable: 0 },
    { ...valid, id: "mia", alreadyBookedByMe: true },
    { ...valid, id: "pasada", startsAtIso: new Date(0).toISOString() },
  ];
  const draft = {
    sessionIds: ["libre", "llena", "mia", "pasada", "retirada"],
    extras: { spa: 3, retirado: 1 },
  };
  const result = reconcileCheckoutDraft(draft, sessions, [
    { id: "spa", maxQtyPerOrder: 2 },
  ]);
  assert.deepEqual(
    result.items.map((s) => s.classSessionId),
    ["libre"],
  );
  assert.deepEqual(result.extras, { spa: 2 });
  assert.ok(result.changed);
});

test("el descuento se recalcula con vigencia, alcance y tope", () => {
  const now = new Date("2026-12-01T15:00:00Z");
  const coupon = {
    validFrom: now,
    validUntil: now,
    appliesTo: "PACKS",
    minOrderArs: 0,
    maxUsesTotal: 1,
    usesCount: 0,
    discountType: "PERCENTAGE",
    discountValue: 10,
  };
  assert.equal(packDiscountArs(coupon, 25000, now), 2500);
  assert.throws(
    () => packDiscountArs(coupon, 25000, new Date(now.getTime() - 1)),
    /todavía/,
  );
  assert.throws(
    () => packDiscountArs(coupon, 25000, new Date(now.getTime() + 1)),
    /venció/,
  );
  assert.throws(
    () => packDiscountArs({ ...coupon, usesCount: 1 }, 25000, now),
    /agotó/,
  );
  assert.throws(
    () => packDiscountArs({ ...coupon, appliesTo: "EVENTS" }, 25000, now),
    /aplica/,
  );
});
