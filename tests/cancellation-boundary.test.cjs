const { test } = require("node:test");
const assert = require("node:assert/strict");
const { evaluateSixHourCancellation } = require("../src/lib/timezone.ts");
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
