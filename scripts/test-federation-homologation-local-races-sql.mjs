import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const modulePath = process.env.FEDERATION_WORKSHOP_PGLITE_MODULE ??
  "C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js";
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const migration = (name) => readFileSync(`supabase/migrations/${name}.sql`, "utf8").replaceAll("\r\n", "\n");
const baseline = migration("20260918170000_refresh_federation_objective_score");
const scoreWrapper = migration("20261116184000_add_organization_prestige_to_race_homologation");
const exclusion = migration("20261209160000_exclude_local_races_from_federation_homologation");
const baseDefinition = baseline.slice(baseline.indexOf("create or replace function"), baseline.indexOf("\nnotify pgrst"));
const id = (number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;

const score = async (country, year = 6) => (await db.query(
  "select public.get_national_federation_race_creation_score($1, $2) as score", [id(country), id(year)],
)).rows[0].score;

try {
  await db.exec(`
    create role anon;
    create role service_role;
    create schema private;
    create table seasons(id uuid primary key, game_year integer, status text, starts_on date, ends_on date);
    create table countries(id uuid primary key, iso_alpha2 text, is_active boolean);
    create table races(id integer primary key, country_id uuid, competition_type text, status text);
    create table race_categories(id integer primary key, code text);
    create table race_editions(id integer generated always as identity primary key, race_id integer,
      season_id uuid, race_category_id integer, status text, unique(race_id, season_id));
    create table team_seasons(season_id uuid, registration_country_id uuid, status text, points int, display_name text, team_id uuid);
    create table rider_naturalizations(season_id uuid, to_country_id uuid);
    create table national_federation_selection_lists(season_id uuid, country_id uuid, manually_submitted_at timestamptz, status text);
    create table race_results(race_edition_id integer, race_roster_id uuid, final_rank integer, status text);
    create table race_rosters(id uuid, rider_id uuid);
    create table riders(id uuid, country_id uuid, first_name text, last_name text);
    create table rider_season_summaries(season_id uuid, rider_id uuid, points integer);
    create function public.get_national_championship_country_rankings(uuid)
      returns table(country_id uuid, uci_points bigint) language sql stable as $$
        select id, case when iso_alpha2 = 'AA' then 5 else 3 end::bigint from public.countries
      $$;
    create function public.get_national_federation_nations_cup_standings(uuid)
      returns table(country_id uuid, group_code text, division text, division_rank integer,
        group_rank integer, overall_rank integer, events_count integer)
      language sql stable as $$select null::uuid, null::text, null::text, 0, 0, 0, 0 where false$$;
    create function public.get_national_federation_race_organization_effects(uuid)
      returns table(calendar_penalty_per_existing_race integer, regional_national_homologation_threshold integer)
      language sql stable as $$select 10, 60$$;
    create function private.get_national_federation_organization_prestige(uuid,integer)
      returns integer language sql stable as $$select 0$$;
    create function public.submit_national_federation_race_vote(text,uuid)
      returns uuid language plpgsql as $$
        begin
          raise exception 'L’ouverture des votes est close depuis J27 à 12 h (heure de Paris).';
        end
      $$;

    insert into seasons values
      ('${id(5)}',5,'completed','2026-11-06','2026-12-03'),
      ('${id(6)}',6,'active','2026-12-04','2026-12-31'),
      ('${id(7)}',7,'planned','2027-01-01','2027-02-04');
    insert into countries values ('${id(100)}','AA',true),('${id(101)}','BB',true);
    insert into team_seasons(season_id, registration_country_id, status) values ('${id(6)}','${id(100)}','active');
    insert into national_federation_selection_lists
      select '${id(6)}', '${id(100)}', now(), 'finalized' from generate_series(1,5);
    insert into race_categories values (1,'local'),(2,'regional'),(3,'national'),(4,'elite');
    insert into races
      select index, '${id(100)}', 'standard', 'active' from generate_series(1,6) index;
    insert into race_editions(race_id, season_id, race_category_id, status)
      select index, '${id(6)}', 1, 'completed' from generate_series(1,5) index;
    insert into race_editions(race_id, season_id, race_category_id, status)
      values (6,'${id(5)}',1,'completed');
    insert into races values (7,'${id(100)}','national_road','active'),(8,'${id(100)}','standard','inactive');
    insert into race_editions(race_id, season_id, race_category_id, status)
      values (7,'${id(6)}',3,'completed'), (8,'${id(6)}',3,'completed');

    insert into races
      select index, '${id(101)}', 'standard', 'active' from generate_series(10,16) index;
    insert into race_editions(race_id, season_id, race_category_id, status) values
      (10,'${id(5)}',1,'completed'), (10,'${id(6)}',2,'completed'),
      (11,'${id(5)}',2,'completed'), (11,'${id(6)}',1,'cancelled'),
      (12,'${id(7)}',4,'planned'),
      (13,'${id(5)}',2,'completed'), (13,'${id(7)}',1,'planned'),
      (14,'${id(5)}',1,'completed'), (14,'${id(7)}',2,'planned'),
      (16,'${id(7)}',1,'planned');
  `);
  await db.exec(baseDefinition);
  await db.exec(scoreWrapper);
  await db.exec(`
    revoke all on function public.get_national_federation_race_creation_score_base(uuid,uuid) from public;
    grant execute on function public.get_national_federation_race_creation_score_base(uuid,uuid) to service_role;
  `);

  const before = await score(100);
  assert.equal(before.existingRaceCount, 6);
  assert.equal(before.calendarPenalty, 60);
  assert.equal(before.eligible, false);

  await db.exec(exclusion);

  const after = await score(100);
  assert.deepEqual(after, { ...before, existingRaceCount: 0, calendarPenalty: 0, total: 70, eligible: true });
  assert.equal((await score(101)).existingRaceCount, 4, "Promotion, inactive season and future races use the applicable category");
  assert.equal((await score(101)).calendarPenalty, 40);
  await db.exec("update races set status = 'inactive' where id = 11");
  assert.equal((await score(101, 5)).existingRaceCount, 3, "The historical season keeps its own classification");
  const grants = (await db.query(`select
    has_function_privilege('anon','public.get_national_federation_race_creation_score_base(uuid,uuid)','execute') as anon,
    has_function_privilege('service_role','public.get_national_federation_race_creation_score_base(uuid,uuid)','execute') as service`)).rows[0];
  assert.deepEqual(grants, { anon: false, service: true });
  await assert.rejects(db.query("select public.submit_national_federation_race_vote('AA', $1)", [id(21)]),
    /La période d’ouverture des votes est terminée\./);

  console.log("Homologation excludes local races, respects edition categories and retains score inputs and permissions.");
} finally {
  await db.close();
}
