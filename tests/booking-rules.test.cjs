const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  firstFixedCycleEndUtc,
  computeNextFixedSubscriptionWindow,
  evaluateSixHourCancellation,
} = require("../src/lib/timezone.ts");
const { voucherStatusLabel } = require("../src/lib/vouchers.ts");

test("el límite de cancelación incluye exactamente seis horas", () => {
  const start = new Date("2026-12-02T01:00:00Z");
  const threshold = start.getTime() - 6 * 3_600_000;
  for (const [offset, expected] of [
    [-1000, true],
    [-1, true],
    [0, true],
    [1, false],
    [1000, false],
  ]) {
    assert.equal(
      evaluateSixHourCancellation(start, new Date(threshold + offset))
        .recoversSession,
      expected,
    );
  }
});

test("un alta del 30/12 cierra el 30/01 a la noche argentina", () => {
  const end = firstFixedCycleEndUtc(new Date("2026-12-30T15:00:00Z"));
  assert.equal(end.toISOString(), "2027-01-31T02:59:59.999Z");
  const window = computeNextFixedSubscriptionWindow({
    currentPeriodEndUtc: end,
    anchorDayOfMonth: 30,
  });
  assert.equal(
    window.scheduledBillingAtUtc.toISOString(),
    "2027-01-20T13:00:00.000Z",
  );
  assert.equal(
    window.preBillingNoticeAtUtc.toISOString(),
    "2027-01-18T13:00:00.000Z",
  );
  assert.equal(
    window.nextServiceEndUtc.toISOString(),
    "2027-03-01T02:59:59.999Z",
  );
});

test("el cierre del 31 respeta febrero bisiesto y vuelve al ancla en marzo", () => {
  const feb = firstFixedCycleEndUtc(new Date("2028-01-31T14:00:00Z"));
  assert.equal(feb.toISOString(), "2028-03-01T02:59:59.999Z");
  assert.equal(
    computeNextFixedSubscriptionWindow({
      currentPeriodEndUtc: feb,
      anchorDayOfMonth: 31,
    }).nextServiceEndUtc.toISOString(),
    "2028-04-01T02:59:59.999Z",
  );
});

test("la vigencia del voucher requiere emisión y fecha futura", () => {
  const past = new Date(0);
  const future = new Date(Date.now() + 60_000);
  assert.equal(voucherStatusLabel("ISSUED", past), "Vencido");
  assert.equal(voucherStatusLabel("REDEEMED", past), "Canjeado");
  assert.equal(voucherStatusLabel("ISSUED", future), "Disponible");
  assert.equal(voucherStatusLabel("CANCELLED", future), "No disponible");
});
