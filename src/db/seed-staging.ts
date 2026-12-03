import { config } from "dotenv";
import { createHash } from "node:crypto";
import postgres from "postgres";
import { INITIAL_TERMS_MARKDOWN, FALLBACK_COACHES } from "@/lib/fallback-data";
import { stagingFixtures } from "@/lib/staging-auth";

config({ path: ".env.local" });
config();

if (process.env.PILATES_SEED_STAGING !== "1" || process.env.VERCEL_ENV === "production") {
  throw new Error("Usá PILATES_SEED_STAGING=1 exclusivamente con una base aislada de staging.");
}

const url = process.env.DIRECT_DATABASE_URL;
if (!url) throw new Error("Configurá DIRECT_DATABASE_URL para staging.");
const db = postgres(url, { max: 1 });
const fixture = (n: number) => `a7a91800-0000-4000-8000-${String(n).padStart(12, "0")}`;

async function seed() {
  await db.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext('pilates-staging-fixtures'))`;
    const [auth] = await tx`select to_regclass('auth.users') is not null as available`;
    const identities: string[] = [];
    const mockAuth = process.env.PILATES_STAGING_AUTH_MODE === "mock";

    for (const identity of stagingFixtures) {
      const { role } = identity;
      const email = (mockAuth ? identity.email : process.env[`PILATES_STAGING_${role}_EMAIL`] ?? identity.email)
        .trim().toLowerCase();
      const [authUser] = auth.available && !mockAuth
        ? await tx`select id from auth.users where lower(email)=${email}`
        : [];
      if (auth.available && !mockAuth && !authUser) {
        throw new Error(`Creá primero la identidad de test para ${role} en Supabase Auth y configurá PILATES_STAGING_${role}_EMAIL.`);
      }
      const id = authUser?.id ?? identity.id;
      if (identities.includes(id)) throw new Error("Cada rol requiere una identidad distinta.");
      await tx`insert into public.users (id,email,full_name,role)
        values (${id},${email},${`QA ${role}`},${role})
        on conflict (id) do update set role = excluded.role where public.users.email = excluded.email`;
      identities.push(id);
    }
    const [student, , admin] = identities;
    const hash = createHash("sha256").update(INITIAL_TERMS_MARKDOWN).digest("hex");
    await tx`insert into terms_versions (id,version_number,title,content_markdown,content_sha256,is_current,published_by)
      select ${fixture(10)},coalesce(max(version_number),0)+1,'Términos de prueba',${INITIAL_TERMS_MARKDOWN},${hash},true,${admin}
      from terms_versions having count(*) filter (where is_current)=0 on conflict do nothing`;
    const [terms] = await tx`select id,version_number from terms_versions where is_current`;

    await tx`insert into disciplines (id,slug,name,short_description,full_description)
      values (${fixture(11)},'qa-reformer','Reformer QA','Clase ficticia','Clase ficticia de staging')
      on conflict (id) do nothing`;
    await tx`insert into coaches (id,slug,name,bio,photo_url)
      values (${fixture(12)},'qa-coach','Coach QA','Perfil ficticio',${FALLBACK_COACHES[0].photoUrl})
      on conflict (id) do nothing`;
    await tx`insert into pack_plans (id,name,sessions_count,price_ars,activation_trigger,allow_bank_transfer)
      values (${fixture(13)},'Pack QA · 4 sesiones',4,72000,'ON_FIRST_BOOKING',true)
      on conflict (id) do nothing`;
    await tx`insert into checkout_addons (id,title,description,conditions_text,price_ars,partner_name)
      values (${fixture(14)},'Limpieza facial QA','Extra ficticio','Solo staging',20000,'Spa QA')
      on conflict (id) do nothing`;

    await tx`insert into class_sessions (id,discipline_id,coach_id,starts_at,ends_at,capacity_total)
      select ids.id,${fixture(11)},${fixture(12)},
        slot.starts_at, slot.starts_at + interval '1 hour', 2
      from (values (${fixture(15)}::uuid,1),(${fixture(16)}::uuid,2)) ids(id,offset_days)
      cross join lateral (select case when ids.offset_days=1 then now()+interval '18 hours'
        else ((now() at time zone 'America/Argentina/Buenos_Aires')::date + ids.offset_days + time '18:00')
          at time zone 'America/Argentina/Buenos_Aires' end as starts_at) slot where true
      on conflict (id) do nothing`;

    await tx`insert into events (id,slug,title,event_type,description,starts_at,ends_at,price_ars,capacity_total)
      values (${fixture(25)},'qa-workshop','Workshop QA','WORKSHOP','Evento ficticio de staging',now()+interval '7 days',now()+interval '7 days 1 hour',29000,6)
      on conflict (id) do nothing`;
    await tx`update users set phone_e164='+12025550118',whatsapp_opt_in=true,whatsapp_opt_in_at=now()
      where id=${student} and phone_e164 is null and ${mockAuth}`;

    if (mockAuth) {
      await tx`insert into cms_sections(section_key,content,updated_by)
        values ('contact_footer', ${tx.json({
          whatsappLink: "https://wa.me/12025550118",
          whatsappDisplay: "+1 202 555 0118",
          email: "estudio@pilates-staging.invalid",
        })}, ${admin}) on conflict (section_key) do nothing`;
    }

    const order = fixture(20);
    const pack = fixture(22);
    await tx`insert into orders (id,user_id,subtotal_ars,total_ars,payment_status,terms_version_id,terms_version,terms_accepted_at,paid_at)
      values (${order},${student},72000,72000,'APPROVED',${terms.id},${terms.version_number},now(),now())
      on conflict (id) do nothing`;
    await tx`insert into order_items (id,order_id,item_type,reference_id,title_snapshot,quantity,unit_price_ars,line_total_ars)
      values (${fixture(21)},${order},'PACK_PLAN',${fixture(13)},'Pack QA · 4 sesiones',1,72000,72000)
      on conflict (id) do nothing`;
    await tx`insert into user_packs (id,user_id,pack_plan_id,order_id,sessions_initial,sessions_remaining,activation_trigger,validity_days,status)
      values (${pack},${student},${fixture(13)},${order},4,4,'ON_FIRST_BOOKING',30,'PENDING_FIRST_USE')
      on conflict (id) do nothing`;
    await tx`insert into session_ledger (id,user_id,user_pack_id,order_id,movement_type,delta,balance_after,notes)
      values (${fixture(23)},${student},${pack},${order},'PURCHASE_CREDIT',4,4,'Orden ficticia de staging')
      on conflict (id) do nothing`;
    await tx`insert into terms_acceptances (id,user_id,terms_version_id,terms_version,context_type,reference_id,accepted_at)
      select ${fixture(24)},user_id,terms_version_id,terms_version,'ORDER_CHECKOUT',id,terms_accepted_at
      from orders where id=${order} on conflict (id) do nothing`;
  });
  console.log("Fixtures de staging preparados. Orden QA con cuatro sesiones disponibles.");
}

seed().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}).finally(() => db.end());
