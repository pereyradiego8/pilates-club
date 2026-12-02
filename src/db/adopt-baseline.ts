import "dotenv/config";
import { config } from "dotenv";
import { randomBytes } from "node:crypto";
import { readMigrationFiles } from "drizzle-orm/migrator";
import postgres from "postgres";

config({ path: ".env.local" });

const url = process.env.DIRECT_DATABASE_URL;
if (!url) throw new Error("Configurá DIRECT_DATABASE_URL para la copia aislada.");
if (process.env.PILATES_ADOPT_BASELINE !== "1") {
  throw new Error("Confirmá la adopción explícitamente con PILATES_ADOPT_BASELINE=1.");
}

const db = postgres(url, { max: 1 });
const [baseline] = readMigrationFiles({ migrationsFolder: "supabase/drizzle" });

async function adopt() {
  await db.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext('pilates-drizzle-baseline'))`;
    const [journal] = await tx`select to_regclass('drizzle.__drizzle_migrations') is not null as exists`;
    if (journal.exists) {
      const history = await tx`select hash, created_at from drizzle.__drizzle_migrations`;
      if (history.some(row => row.hash === baseline.hash && Number(row.created_at) === baseline.folderMillis)) return;
      if (history.length) throw new Error("El historial de Drizzle ya existe y pertenece a otra línea base.");
    }

    const shadow = `pilates_baseline_${randomBytes(6).toString("hex")}`;
    await tx`create schema ${tx(shadow)}`;
    await tx`select set_config('search_path', ${shadow + ', pg_catalog'}, true)`;
    for (const statement of baseline.sql) {
      if (statement.trim()) await tx.unsafe(statement.replaceAll('"public".', `"${shadow}".`));
    }
    await tx`set local search_path to pg_catalog`;

    // Compare el catálogo de la copia con el de la línea base ejecutada en PostgreSQL.
    async function signature(schema: string) {
      const rows = await tx<{ key: string; definition: string }[]>`
        WITH tables AS (
          SELECT c.oid, c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname=${schema} AND c.relkind IN ('r', 'p')
        )
        SELECT concat('column:', t.relname, '.', a.attname) AS key,
          concat_ws('|', format_type(a.atttypid,a.atttypmod), a.attnotnull, a.attidentity,
            a.attgenerated, coalesce(pg_get_expr(d.adbin,d.adrelid),' ')) AS definition
        FROM tables t JOIN pg_attribute a ON a.attrelid=t.oid
        LEFT JOIN pg_attrdef d ON d.adrelid=t.oid AND d.adnum=a.attnum
        WHERE a.attnum>0 AND NOT a.attisdropped
        UNION ALL
        SELECT concat('constraint:', t.relname, '.', c.conname),
          concat_ws('|', pg_get_constraintdef(c.oid), c.convalidated)
        FROM tables t JOIN pg_constraint c ON c.conrelid=t.oid
        UNION ALL
        SELECT concat('index:', t.relname, '.', c.relname), concat_ws('|', pg_get_indexdef(c.oid), i.indisvalid)
        FROM tables t JOIN pg_index i ON i.indrelid=t.oid JOIN pg_class c ON c.oid=i.indexrelid
        UNION ALL
        SELECT concat('enum:', t.typname), string_agg(e.enumlabel, '|' ORDER BY e.enumsortorder)
        FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace JOIN pg_enum e ON e.enumtypid=t.oid
        WHERE n.nspname=${schema} GROUP BY t.typname
      `;
      return new Map(rows.map(({ key, definition }) => [
        key, definition.replaceAll(`${schema}.`, "app."),
      ]));
    }

    const expected = await signature(shadow);
    const actual = await signature("public");
    const differences = [...expected].filter(([key, definition]) => actual.get(key) !== definition);
    if (differences.length) {
      throw new Error(`La copia difiere de la línea base: ${differences.map(([key]) => key).join(", ")}`);
    }

    await tx`drop schema ${tx(shadow)} cascade`;
    await tx`create schema if not exists drizzle`;
    await tx`create table if not exists drizzle.__drizzle_migrations (
      id serial primary key, hash text not null, created_at bigint
    )`;
    await tx`insert into drizzle.__drizzle_migrations(hash,created_at) values(${baseline.hash},${baseline.folderMillis})`;
  });
  console.log("Línea base verificada y registrada. Ejecutá npm run db:migrate.");
}

adopt().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}).finally(() => db.end());
