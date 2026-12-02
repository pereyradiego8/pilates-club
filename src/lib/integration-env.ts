export function isStaging() {
  return process.env.PILATES_ENV === "staging" && (
    process.env.VERCEL_ENV === "preview" ||
    (!process.env.VERCEL_ENV && process.env.NODE_ENV !== "production")
  );
}

function isLocal() {
  return !process.env.VERCEL_ENV && process.env.NODE_ENV !== "production";
}

export function canShowCatalogFixtures() {
  return (isLocal() && process.env.PILATES_ENV === "demo") ||
    (isStaging() && integrationMode("MP") === "mock");
}

export function databaseUrl() {
  if (isStaging()) return process.env.PILATES_STAGING_DATABASE_URL;
  return process.env.VERCEL_ENV === "preview" ? undefined : process.env.DATABASE_URL;
}

export function integrationMode(integration: "MP" | "WHATSAPP" | "EMAIL") {
  const selected = process.env[`PILATES_${integration}_MODE`];
  if (isStaging()) return selected === "test" || selected === "mock" ? selected : "disabled";
  if (process.env.VERCEL_ENV === "preview") return "disabled";
  if (isLocal() && (selected === "mock" || !selected)) return "mock";
  return !selected || selected === "live" ? "live" : "disabled";
}

export function providerSetting(integration: "MP" | "WHATSAPP" | "EMAIL", variable: string) {
  const mode = integrationMode(integration);
  const value = mode === "test" ? process.env[`PILATES_TEST_${variable}`]
    : mode === "live" ? process.env[variable] : undefined;
  return value && !value.includes("...") && !value.startsWith("replace_") ? value : undefined;
}

export function schedulerMode() {
  if (process.env.VERCEL_ENV === "preview" && !isStaging()) return "disabled";
  const selected = process.env.PILATES_SCHEDULER;
  if (selected === "vercel" || selected === "inngest") return selected;
  if (selected === "manual" && (isStaging() || isLocal())) return selected;
  return selected || isStaging() ? "disabled" : "vercel";
}
