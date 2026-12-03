import { databaseUrl, isStaging } from "@/lib/integration-env";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const connectionString = databaseUrl()!;

// `prepare: false` es requerido para compatibilidad con PgBouncer (Transaction Mode en Supabase)
const queryClient = postgres(connectionString, {
  prepare: false,
  ...(isStaging() ? { max: 3, idle_timeout: 5, connect_timeout: 10 } : {}),
});

export const db = drizzle(queryClient, { schema });
export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];