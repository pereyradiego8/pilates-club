import { databaseUrl, isStaging } from "./integration-env";

export const stagingCookie = "pc_qa_session";
export const stagingSessionSeconds = 8 * 60 * 60;
export const stagingFixtures = ["ALUMNA", "STAFF", "ADMIN"].map((role, index) => ({
  id: `a7a91800-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
  role,
  email: `${role.toLowerCase()}@pilates-staging.invalid`,
}));

export function stagingAuthRequested() {
  return isStaging() && process.env.PILATES_STAGING_AUTH_MODE === "mock";
}

export function stagingAuthEnabled() {
  return stagingAuthRequested() &&
    Boolean(databaseUrl() && /^[a-f0-9]{40,}$/i.test(process.env.PILATES_STAGING_AUTH_SECRET ?? ""));
}

const encoder = new TextEncoder();

async function sessionKey() {
  return crypto.subtle.importKey(
    "raw", encoder.encode(process.env.PILATES_STAGING_AUTH_SECRET), { name: "HMAC", hash: "SHA-256" },
    false, ["sign", "verify"],
  );
}

export async function makeStagingSession(email: string) {
  if (!stagingAuthEnabled() || !stagingFixtures.some((user) => user.email === email)) return null;
  const data = `${email}:${Math.floor(Date.now() / 1000) + stagingSessionSeconds}`;
  const signature = await crypto.subtle.sign("HMAC", await sessionKey(), encoder.encode(data));
  const hex = Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${data}:${hex}`;
}

export async function readStagingSession(cookie?: string) {
  if (!stagingAuthEnabled() || !cookie) return null;
  const match = /^([a-z]+@pilates-staging\.invalid):(\d{10}):([a-f0-9]{64})$/.exec(cookie);
  if (!match) return null;
  const [, email, expiry, hex] = match;
  const fixture = stagingFixtures.find((user) => user.email === email);
  if (!fixture || Number(expiry) <= Math.floor(Date.now() / 1000)) return null;
  const bytes = Uint8Array.from(hex.match(/../g)!, (value) => Number.parseInt(value, 16));
  return await crypto.subtle.verify("HMAC", await sessionKey(), bytes, encoder.encode(`${email}:${expiry}`))
    ? fixture : null;
}
