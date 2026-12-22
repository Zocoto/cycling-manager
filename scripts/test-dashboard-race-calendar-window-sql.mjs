import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";

const modulePath = process.argv[2];
if (!modulePath || !isAbsolute(modulePath) || !modulePath.replaceAll("\\", "/").endsWith("/@electric-sql/pglite/dist/index.js")) {
  throw new Error("An absolute isolated PGlite module is required.");
}
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const id = (prefix, number) => createHash("md5").update(`${prefix}${number}`).digest("hex")
  .replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, "$1-$2-$3-$4-$5");
const season = id("season", 1);
const manager = id("manager", 1);
const migration = (name) => readFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8");

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $function$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $function$;
    create function public.fixture_id(prefix text, number integer) returns uuid language sql immutable as $function$
      select md5(prefix || number)::uuid
    $function$;
    create table public.seasons (id uuid primary key, status text, game_year integer not null);
    create table public.sporting_directors (id uuid primary key, auth_user_id uuid, status text);
    create table public.team_manager_assignments (sporting_director_id uuid, team_id uuid, role text, status text);
    create table public.team_sponsor_contracts (team_id uuid, sponsor_offer_id uuid, role text, status text);
    create table public.sponsor_objectives (id uuid primary key, sponsor_offer_id uuid, season_id uuid, objective_type text, status text, target_details jsonb);
    create table public.race_result_objectives (objective_id uuid, race_edition_id uuid);
    create table public.race_editions (
      id uuid primary key, season_id uuid, race_id uuid, host_country_id integer, race_category_id integer,
      display_name text, status text, registration_closes_at timestamptz, wildcard_closes_at timestamptz,
      withdrawal_closes_at timestamptz, minimum_reputation integer, registration_policy text
    );
    create table public.races (
      id uuid primary key, country_id integer, name text, short_name text, race_format text, slug text,
      competition_type text, is_grand_tour boolean, is_monument boolean
    );
    create table public.race_categories (
      id integer primary key, code text, name text, prestige_rank integer, minimum_roster_size integer, maximum_roster_size integer
    );
    create table public.stages (
      id integer primary key, race_edition_id uuid, season_day_id integer, stage_number integer, name text, stage_type text,
      status text, profile_type text, profile_variant text, distance_km numeric, day_slot text, departure_at timestamptz
    );
    create index stages_edition_idx on public.stages (race_edition_id);
    create index stages_day_idx on public.stages (season_day_id);
    create table public.season_days (id integer primary key, season_id uuid, day_number integer, calendar_date date, label text);
    create table public.countries (id integer primary key, name text, iso_alpha2 text, continent_code text);
    create table public.visible_editions (id uuid primary key);
    create table public.registrations (race_edition_id uuid, registration_status text, roster_count integer);
    create function public.get_current_team_visible_calendar_edition_ids(uuid)
    returns table (race_edition_id uuid) language sql stable security definer set search_path = '' as $function$
      select id from public.visible_editions where auth.uid() = public.fixture_id('manager', 1)
    $function$;
    create function public.get_current_team_calendar_registrations()
    returns table (race_edition_id uuid, registration_status text, roster_count integer) language sql stable security definer
    set search_path = '' as $function$ select * from public.registrations where auth.uid() = public.fixture_id('manager', 1) $function$;
    create function public.get_current_team_race_access_context()
    returns table (team_country_code text, team_continent_code text, is_amateur boolean) language sql stable security definer
    set search_path = '' as $function$ select 'FR'::text, 'EU'::text, true where auth.uid() = public.fixture_id('manager', 1) $function$;
    create function public.get_current_team_sponsor_objective_races()
    returns table (race_edition_id uuid) language sql stable as $function$ select null::uuid where false $function$;
    revoke all on function public.get_current_team_sponsor_objective_races() from public, anon;
    grant execute on function public.get_current_team_sponsor_objective_races() to authenticated, service_role;
    create function public.get_current_team_calendar_sponsor_objective_races()
    returns table (race_edition_id uuid, sponsor_role text) language sql stable as $function$
      select race_edition_id, 'principal'::text from public.get_current_team_sponsor_objective_races()
      union all select public.fixture_id('edition', 1206), 'secondary' where exists (select 1 from public.get_current_team_race_access_context())
    $function$;
    grant select on public.race_editions, public.races, public.race_categories, public.stages, public.season_days, public.countries, public.seasons to authenticated;
    alter table public.stages enable row level security;
    create policy readable_stages on public.stages for select to authenticated using (name <> 'Hidden stage');

    insert into public.seasons values (fixture_id('season', 1), 'active', 7), (fixture_id('season', 2), 'completed', 6);
    insert into public.sporting_directors values (fixture_id('director', 1), fixture_id('manager', 1), 'active');
    insert into public.team_manager_assignments values (fixture_id('director', 1), fixture_id('team', 1), 'general_manager', 'active');
    insert into public.team_sponsor_contracts values (fixture_id('team', 1), fixture_id('offer', 1), 'principal', 'active');
    insert into public.sponsor_objectives
      select fixture_id('objective', n), fixture_id('offer', 1), fixture_id('season', 1), 'race_result', 'active', details
      from (values (1, jsonb_build_object('raceId', fixture_id('race', 1205))),
        (2, jsonb_build_object('raceEditionId', fixture_id('edition', 1207))),
        (3, '{"raceId":"legacy invalid"}'::jsonb), (4, '{}'::jsonb)) as target(n, details);
    insert into public.race_result_objectives values (fixture_id('objective', 4), fixture_id('edition', 1211));
    insert into public.countries values (1,'Origin','DE','EU'), (2,'Host','FR','EU');
    insert into public.race_categories values (1,'national','National',1,5,8), (2,'elite','Elite',5,4,5);
    insert into public.season_days
      select n,fixture_id('season',1),n,date '2031-12-01'+(n-1),null from generate_series(1,35) n;
    insert into public.season_days
      select 87+n,fixture_id('season',2),n,date '2030-12-01'+(n-1),null from generate_series(1,28) n;
    insert into public.races
      select fixture_id('race', n),1,'Race '||n,null,'classic','race-'||n,'standard',false,false from generate_series(1,1216) n;
    insert into public.race_editions
      select fixture_id('edition',n),fixture_id('season',case when n = 1214 then 2 else 1 end),fixture_id('race',n),
        case when n=1201 then 2 end,case when n=1208 then 2 else 1 end,'Edition '||n,
        case when n=1213 then 'completed' else 'registration_open' end,
        case when n=1210 then null else now() + interval '10 days' end,
        case when n=1208 then now() - interval '1 minute' end,null,case when n between 1208 and 1210 then 10 else 40 end,'open'
      from generate_series(1,1216) n;
    insert into public.visible_editions select fixture_id('edition',n) from generate_series(1,1216) n where n <> 1211;
    insert into public.registrations values (fixture_id('edition',1203),'accepted',3),
      (fixture_id('edition',1204),'accepted',5), (fixture_id('edition',1209),'rejected',0), (fixture_id('edition',1211),'accepted',3);
    insert into public.stages
      select n,fixture_id('edition',n),1+((n-1)%35),1,'Stage '||n,'road','planned','cobbles','selective_cobbles',120,'early',null
      from generate_series(1,1200) n;
    insert into public.stages
      select n,fixture_id('edition',n),d,1,name,'road',status,'flat',null,100,slot,null from (values
        (1201,14,'Last day in window','planned','early'), (1202,9,'Started yesterday','planned','early'),
        (1203,18,'Short roster','planned','early'), (1204,18,'Full roster','planned','early'),
        (1205,19,'Legacy sponsor race','planned','early'), (1206,20,'Secondary sponsor race','planned','early'),
        (1207,20,'Legacy sponsor edition','planned','early'), (1208,21,'Expired elite wildcard','planned','early'),
        (1209,21,'Rejected registration','planned','early'), (1210,22,'Open without deadline','planned','early'),
        (1211,11,'Invisible edition','planned','early'), (1212,9,'Hidden stage','planned','early'),
        (1213,11,'Completed edition','planned','early'), (1214,101,'Previous season','planned','early'),
        (1215,9,'Invalid slot','planned','unknown'), (1216,11,'Cancelled stage','cancelled','early')
      ) as stage(n,d,name,status,slot);
    insert into public.stages
      select n,fixture_id('edition',edition),d,k,name,'road',status,'flat',null,100,'late',null from (values
        (1301,1201,19,3,'Near tour final stage','planned'), (1302,1202,10,2,'Yesterday tour continues','planned'),
        (1303,1203,19,3,'Far tour intermediate stage','planned'), (1304,1203,20,4,'Far tour final stage','planned'),
        (1305,1212,10,2,'Visible after hidden','planned'), (1306,1215,11,2,'Visible after invalid','planned'),
        (1307,1201,13,1,'Cancelled near opening stage','cancelled'), (1308,1201,15,2,'Near tour intermediate stage','planned')
      ) as stage(n,edition,d,k,name,status);
  `);
  await db.exec(migration("20261209141200_batch_dashboard_race_calendar_catalog"));
  await db.exec(migration("20261209145000_bound_dashboard_race_calendar_window"));

  const full = async () => (await db.query("select public.get_current_dashboard_race_calendar_catalog($1) as catalog", [season])).rows[0].catalog;
  const window = async (reputation, seasonId = season) => (await db.query(
    "select public.get_current_dashboard_race_calendar_window($1, 10, 4, $2) as catalog", [seasonId, reputation],
  )).rows[0].catalog;
  await db.exec(`set request.jwt.claim.sub = '${manager}'; set role authenticated`);
  const before = await window(55);
  await db.exec("reset role");
  await db.exec(migration("20261222101000_return_dashboard_calendar_game_year"));
  await db.exec("set role authenticated");
  const previous = await window(55, id("season", 2));
  assert.equal(previous.gameYear, 6);
  assert.equal(previous.days.length, 28);
  const original = await full();
  const pro = await window(55);
  assert.deepEqual(pro, { ...before, gameYear: 7 }, "Only the game year is added to the dashboard payload");
  const rookie = await window(20);
  const expectedInWindow = original.editions.filter((edition) => {
    const days = original.stages.filter((stage) => stage.race_edition_id === edition.id && ["early", "late"].includes(stage.day_slot))
      .map((stage) => original.days.find((day) => day.id === stage.season_day_id).day_number);
    const first = Math.min(...days);
    return first >= 10 && first <= 14;
  });
  const exceptions = [1203, 1205, 1206, 1207].map((number) => id("edition", number));
  assert.deepEqual(pro.editions.map((row) => row.id).sort(), [...expectedInWindow.map((row) => row.id), ...exceptions].sort());
  assert.deepEqual(rookie.editions.map((row) => row.id).sort(), [...pro.editions.map((row) => row.id), id("edition", 1210)].sort());
  const stageIds = (catalog, number) => catalog.stages.filter((stage) => stage.race_edition_id === id("edition", number)).map((stage) => stage.id);
  assert.deepEqual(stageIds(pro, 1201), [1201, 1308, 1301]);
  assert.deepEqual(stageIds(pro, 1203), [1203, 1304]);
  assert.deepEqual(stageIds(pro, 1212), [1305]);
  assert.deepEqual(stageIds(pro, 1215), [1306]);
  assert.deepEqual(pro.registrations, [{ race_edition_id: id("edition", 1203), registration_status: "accepted", roster_count: 3 }]);
  assert.deepEqual(pro.sponsorObjectives.map((row) => row.race_edition_id).sort(), [1205, 1206, 1207].map((number) => id("edition", number)).sort());
  assert.deepEqual(pro.regionalRaceContext, [{ team_country_code: "FR", team_continent_code: "EU", is_amateur: true }]);
  assert.equal(pro.days.length, 35);
  assert.equal(pro.editions.find((row) => row.id === id("edition", 1201)).host_country_id, 2);
  assert.equal(pro.stages.some((row) => row.profile_variant === "selective_cobbles"), true);
  const bytes = (catalog) => Buffer.byteLength(JSON.stringify(catalog));
  assert.ok(bytes(pro) < bytes(original) / 4);

  await db.exec("reset role; set role anon");
  await assert.rejects(window(20), /permission denied/);
  await db.exec("reset role; set role authenticated; set request.jwt.claim.sub = ''");
  const anonymousManager = await window(20);
  assert.deepEqual([anonymousManager.editions, anonymousManager.stages, anonymousManager.registrations,
    anonymousManager.sponsorObjectives, anonymousManager.regionalRaceContext], [[], [], [], [], []]);
  console.log(`Dashboard window preserves eligible races and distant exceptions, ${original.stages.length} → ${pro.stages.length} stages and ${bytes(original)} → ${bytes(pro)} bytes in an isolated season.`);
} finally {
  await db.close();
}
