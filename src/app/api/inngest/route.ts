import { schedulerMode } from "@/lib/integration-env";
import { isDatabaseConfigured } from "@/server/queries/public-site";
import { serve } from "inngest/next";
import { inngest } from "@/inngest/client";
import { inngestFunctions } from "@/inngest/functions";

const handlers = serve({
  client: inngest,
  functions: inngestFunctions,
});
function enabled() {
  return schedulerMode() === "inngest" && isDatabaseConfigured() &&
    Boolean(process.env.INNGEST_SIGNING_KEY && process.env.INNGEST_EVENT_KEY);
}

export const GET: typeof handlers.GET = (...args) =>
  enabled() ? handlers.GET(...args) : Promise.resolve(new Response(null, { status: 503 }));
export const POST: typeof handlers.POST = (...args) =>
  enabled() ? handlers.POST(...args) : Promise.resolve(new Response(null, { status: 503 }));
export const PUT: typeof handlers.PUT = (...args) =>
  enabled() ? handlers.PUT(...args) : Promise.resolve(new Response(null, { status: 503 }));
