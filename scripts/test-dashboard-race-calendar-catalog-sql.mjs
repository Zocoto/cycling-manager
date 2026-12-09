import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";

const modulePath = process.argv[2];
if (!modulePath || !isAbsolute(modulePath) || !modulePath.replaceAll("\\", "/").endsWith("/@electric-sql/pglite/dist/index.js")) {
  throw new Error("An absolute isolated PGlite module is required.");
}
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const season = "00000000-0000-4000-8000-000000000001";
const previous = "00000000-0000-4000-8000-000000000002";

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create table public.race_editions (
      id integer primary key, season_id uuid, race_id integer, host_country_id integer,
      race_category_id integer, display_name text, status text, registration_closes_at timestamptz,
      wildcard_closes_at timestamptz, withdrawal_closes_at timestamptz,
      minimum_reputation integer, registration_policy text
    );
    create table public.races (
      id integer primary key, country_id integer, name text, short_name text,
      race_format text, slug text, competition_type text, is_grand_tour boolean, is_monument boolean
    );
    create table public.race_categories (
      id integer primary key, code text, name text, prestige_rank integer,
      minimum_roster_size integer, maximum_roster_size integer
    );
    create table public.stages (
      id integer primary key, race_edition_id integer, season_day_id integer, stage_number integer,
      name text, stage_type text, status text, profile_type text, profile_variant text,
      distance_km numeric, day_slot text, departure_at timestamptz
    );
    create table public.season_days (id integer primary key, season_id uuid, day_number integer, calendar_date date, label text);
    create table public.countries (id integer primary key, name text, iso_alpha2 text, continent_code text);
    create table public.visible_editions (id integer primary key);
    create function public.get_current_team_visible_calendar_edition_ids(uuid)
    returns table (race_edition_id integer)
    language sql stable security definer set search_path = ''
    as $function$ select id from public.visible_editions $function$;
    grant select on public.race_editions, public.races, public.race_categories, public.stages, public.season_days, public.countries to authenticated;
    alter table public.stages enable row level security;
    create policy readable_stages on public.stages for select to authenticated using (name <> 'Hidden stage');

    insert into public.countries values (1,'Origin','DE','EU'), (2,'Host','FR','EU'), (3,'Unrelated','CM','AF');
    insert into public.race_categories values (1,'world','World',1,5,8), (2,'local','Local',5,4,5);
    insert into public.races values (1,1,'Race','Short race','classic','race','standard',false,false),
      (2,3,'Out of scope',null,'classic','outside','standard',false,false);
    insert into public.visible_editions select generate_series(1,1202);
    insert into public.stages
      select n,n,2,1,'Stage '||n,'road','planned','cobbles','selective_cobbles',120,'early',null from generate_series(1,1200) n;
    insert into public.stages values
      (2001,1,2,2,'Cancelled stage','road','cancelled','flat',null,100,'early',null),
      (2002,1,2,3,'Hidden stage','road','planned','flat',null,100,'early',null),
      (2003,1202,3,1,'Old stage','road','planned','flat',null,100,'early',null);
  `);
  await db.query(`
    insert into public.race_editions
    select n,$1,1,case when n = 1 then 2 end,1,'Edition '||n,'registration_open',now(),null,null,0,'open'
    from generate_series(1,1200) n`, [season]);
  await db.query(`
    insert into public.race_editions values
    (1201,$1,2,null,2,'Completed','completed',null,null,null,null,'open'),
    (1202,$2,2,null,2,'Previous','planned',null,null,null,null,'open'),
    (1203,$1,2,null,2,'Invisible','planned',null,null,null,null,'open')`, [season, previous]);
  await db.query("insert into public.season_days values (1,$1,2,'2026-12-10',null), (2,$1,1,'2026-12-09',null), (3,$2,1,'2026-11-09',null)", [season, previous]);
  await db.exec(readFileSync(new URL("../supabase/migrations/20261209141200_batch_dashboard_race_calendar_catalog.sql", import.meta.url), "utf8"));

  const loadCatalog = async () => (await db.query("select public.get_current_dashboard_race_calendar_catalog($1) as catalog", [season])).rows[0].catalog;
  await db.exec("set role authenticated");
  const catalog = await loadCatalog();
  assert.equal(catalog.editions.length, 1200);
  assert.equal(catalog.stages.length, 1200);
  assert.deepEqual(catalog.races.map(({ id }) => id), [1]);
  assert.deepEqual(catalog.categories.map(({ id }) => id), [1]);
  assert.deepEqual(catalog.countries.map(({ id }) => id).sort(), [1, 2]);
  assert.deepEqual(catalog.days.map(({ day_number }) => day_number), [1, 2]);
  assert.equal(catalog.stages[0].profile_variant, "selective_cobbles");
  assert.equal(catalog.editions[0].host_country_id, 2);
  assert.equal(catalog.stages.every(({ name }) => name.startsWith("Stage ")), true);
  await db.exec("reset role; set role anon");
  await assert.rejects(loadCatalog(), /permission denied/);
  await db.exec("reset role; delete from public.visible_editions; set role authenticated");
  const empty = await loadCatalog();
  assert.deepEqual([empty.editions, empty.races, empty.stages, empty.categories, empty.countries], [[], [], [], [], []]);
  assert.equal(empty.days.length, 2);
  console.log("Dashboard race catalog preserves calendar visibility and RLS, and returns all 1,200 scoped stages in one result.");
} finally {
  await db.close();
}
