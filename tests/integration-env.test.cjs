const { test } = require("node:test");
const assert = require("node:assert/strict");
const { databaseUrl, integrationMode, providerSetting, schedulerMode } = require("../src/lib/integration-env.ts");

test("la matriz aísla mocks y credenciales de prueba en Preview", () => {
  const original = process.env;
  try {
    process.env = {
      NODE_ENV: "production", VERCEL_ENV: "preview", PILATES_ENV: "staging",
      DATABASE_URL: "postgres://production", PILATES_STAGING_DATABASE_URL: "postgres://staging",
      MP_ACCESS_TOKEN: "production-token", PILATES_TEST_MP_ACCESS_TOKEN: "test-token",
      WHATSAPP_ACCESS_TOKEN: "production-whatsapp", PILATES_TEST_WHATSAPP_ACCESS_TOKEN: "test-whatsapp",
      RESEND_API_KEY: "production-email", PILATES_TEST_RESEND_API_KEY: "test-email",
      PILATES_SCHEDULER: "manual",
    };
    for (const [service, variable, expected] of [
      ["MP", "MP_ACCESS_TOKEN", "test-token"],
      ["WHATSAPP", "WHATSAPP_ACCESS_TOKEN", "test-whatsapp"],
      ["EMAIL", "RESEND_API_KEY", "test-email"],
    ]) {
      process.env[`PILATES_${service}_MODE`] = "mock";
      assert.equal(integrationMode(service), "mock");
      assert.equal(providerSetting(service, variable), undefined);
      process.env[`PILATES_${service}_MODE`] = "test";
      assert.equal(providerSetting(service, variable), expected);
    }
    assert.equal(databaseUrl(), "postgres://staging");
    assert.equal(schedulerMode(), "manual");
    delete process.env.PILATES_TEST_MP_ACCESS_TOKEN;
    assert.equal(providerSetting("MP", "MP_ACCESS_TOKEN"), undefined);

    delete process.env.PILATES_ENV;
    assert.equal(integrationMode("MP"), "disabled");
    assert.equal(databaseUrl(), undefined);
    assert.equal(schedulerMode(), "disabled");

    process.env.VERCEL_ENV = "production";
    process.env.PILATES_ENV = "staging";
    process.env.PILATES_MP_MODE = "mock";
    assert.equal(integrationMode("MP"), "disabled");
    assert.equal(integrationMode("WHATSAPP"), "disabled");
    assert.equal(integrationMode("EMAIL"), "disabled");
    assert.equal(providerSetting("MP", "MP_ACCESS_TOKEN"), undefined);
    assert.equal(databaseUrl(), "postgres://production");
    assert.equal(schedulerMode(), "disabled");
  } finally {
    process.env = original;
  }
});
