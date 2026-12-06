// Isolated PostgreSQL/WASM check. The captured catalog is read from disk.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const catalogDir = process.argv[2] ?? "C:/Dev/artifacts/season-7-35day-20261206";
const pgliteModule = process.argv[3] ?? "C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js";
const { PGlite } = await import(pathToFileURL(pgliteModule).href);
const db = new PGlite();
const read = (file) => readFileSync(path.join(catalogDir, file), "utf8");
const migration = readFileSync(new URL("../supabase/migrations/20261206120100_prepare_35_day_season_clock.sql", import.meta.url), "utf8").replaceAll("\r", "");
const constraints = new Map(JSON.parse(read("constraints.json")).map((constraint) => [constraint.name, constraint.definition]));
const signatures = new Map(readdirSync(catalogDir).filter((file) => /^defs-.*\.json$/u.test(file)).flatMap((file) => JSON.parse(read(file)))
  .map(({ schema, signature, definition }) => [signature.startsWith(schema + ".") ? signature : schema + "." + signature, definition.replaceAll("\r", "")]));
const s6 = "00000000-0000-4000-8000-000000000006";
const s7 = "00000000-0000-4000-8000-000000000007";
const s8 = "00000000-0000-4000-8000-000000000008";
const readRows = async (sql, params) => (await db.query(sql, params)).rows;
const scalar = async (sql, params) => Object.values((await readRows(sql, params))[0])[0];
const identifier = (name) => '"' + name.replaceAll('"', '""') + '"';

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema private;
    create table public.seasons (
      id uuid primary key default gen_random_uuid(), game_year integer unique, name text,
      starts_on date not null, ends_on date not null, status text, current_day_number smallint,
      constraint seasons_duration_28_days check (ends_on = starts_on + 27),
      constraint seasons_current_day_allowed check (current_day_number is null or current_day_number between 1 and 28)
    );
    create table public.season_days (
      id uuid primary key default gen_random_uuid(), season_id uuid references public.seasons(id),
      day_number smallint, calendar_date date, label text,
      constraint season_days_number_allowed check (day_number between 1 and 28),
      unique (season_id, day_number), unique (season_id, calendar_date)
    );
    create table public.race_editions (id uuid primary key default gen_random_uuid(), season_id uuid);
    create table public.season_draft_editions (game_year integer);
    set check_function_bodies = off;
  `);

  // Use real CHECK expressions in simplified tables, and real function
  // definitions. Unrelated dependencies are unnecessary to test the clock.
  constraints.set("rider_training_plans_day_range", "CHECK (((effective_from_day_number >= 1) AND (effective_from_day_number <= 29)))");
  constraints.set("team_training_settings_day_range", constraints.get("rider_training_plans_day_range"));
  constraints.set("youth_academy_riders_pending_training_mode_consistent",
    "CHECK (((pending_training_mode_after_day_number IS NULL) OR ((pending_training_mode_after_day_number >= 1) AND (pending_training_mode_after_day_number <= 29))))");
  for (const [, table, name] of migration.matchAll(/^    \('([a-z_]+)', '([a-z_]+)', (?:28|29)\)/gmu)) {
    if (table === "season_days") continue;
    const definition = constraints.get(name);
    assert(definition, "Missing constraint source: " + name);
    await db.exec(`create table if not exists public.${identifier(table)} (id uuid primary key default gen_random_uuid(), season_id uuid);`);
    const variables = [...new Set(definition.replaceAll(/'[^']*'/gu, "").match(/\b[a-z][a-z_]+\b/gu) ?? [])].filter((value) => value !== "text");
    for (const variable of variables) {
      const type = variable.endsWith("_id") ? "uuid"
        : ["training_mode", "evaluation_timing"].includes(variable) ? "text" : "integer";
      await db.exec(`alter table public.${identifier(table)} add column if not exists ${identifier(variable)} ${type};`);
    }
    await db.exec(`alter table public.${identifier(table)} add constraint ${identifier(name)} ${definition};`);
  }
  const updatedFunctions = new Set([...migration.matchAll(/^    \('((?:private|public)\.[^']+\([^']*\))',/gmu)].map((match) => match[1]));
  for (const signature of updatedFunctions) {
    const definition = signatures.get(signature);
    assert(definition, "Missing function source: " + signature);
    await db.exec(definition);
  }
  await db.exec(`
    create function public.settle_due_season_rollovers() returns jsonb language sql as $$ select '[]'::jsonb; $$;
    create function public.provision_season_race_calendar(uuid, uuid) returns integer
    language sql as $$ with new_race as (insert into public.race_editions(season_id) values ($2) returning 1)
      select * from new_race; $$;
    insert into public.seasons values
      ('${s6}',6,'Saison 6','2026-12-04','2026-12-31','active',3),
      ('${s7}',7,'Saison 7','2027-01-01','2027-01-28','planned',1),
      ('${s8}',8,'Saison 8','2027-01-29','2027-02-25','planned',1);
    insert into public.season_days (season_id, day_number, calendar_date, label)
    select id, day, starts_on + day - 1, 'Jour ' || day
    from public.seasons cross join generate_series(1,28) day where game_year in (6,7);
    insert into public.race_editions (season_id) values ('${s7}');
  `);
  const sourceBefore = await readRows("select * from public.seasons where id=$1", [s6]);
  const daysBefore = await readRows("select * from public.season_days where season_id=$1 order by day_number", [s6]);
  const s7OrigIds = await readRows("select id from public.season_days where season_id=$1 order by day_number", [s7]);
  await db.exec(migration);
  assert.equal(await scalar("select ends_on::text from public.seasons where id=$1", [s7]), "2027-01-28");
  assert.equal(await scalar("select private.game_season_calendar_complete($1)", [s7]), false);
  assert.deepEqual(await readRows("select * from public.seasons where id=$1", [s6]), sourceBefore);

  const clock = await readRows(`
    select game_year, private.game_season_day_count(game_year) as days,
      private.game_season_day_base(game_year) as first_day_index
    from generate_series(6,9) game_year
  `);
  assert.deepEqual(clock, [
    { game_year: 6, days: 28, first_day_index: 168 },
    { game_year: 7, days: 35, first_day_index: 196 },
    { game_year: 8, days: 35, first_day_index: 231 },
    { game_year: 9, days: 35, first_day_index: 266 },
  ]);
  assert.deepEqual(await readRows("select private.game_year_from_day_index(i) as year from unnest(array[195,196,230,231,265,266]) i"),
    [{ year: 6 }, { year: 7 }, { year: 7 }, { year: 8 }, { year: 8 }, { year: 9 }]);
  assert.equal(await scalar("select private.align_35_day_planned_seasons()"), 2);
  assert.deepEqual(await readRows("select game_year, starts_on::text, ends_on::text from public.seasons where game_year >= 7 order by game_year"),
    [
      { game_year: 7, starts_on: "2027-01-01", ends_on: "2027-02-04" },
      { game_year: 8, starts_on: "2027-02-05", ends_on: "2027-03-11" },
    ]);
  assert.deepEqual(await readRows("select id from public.season_days where season_id=$1 and day_number<=28 order by day_number", [s7]), s7OrigIds);
  assert.deepEqual(await readRows("select * from public.season_days where season_id=$1 order by day_number", [s6]), daysBefore);
  assert.equal(await scalar("select count(*)::integer from public.season_days where season_id=$1", [s8]), 0);
  assert.equal(await scalar("select private.align_35_day_planned_seasons()"), 0);
  assert.equal(await scalar("select public.ensure_transfer_next_season($1)", [s7]), s8);
  assert.equal(await scalar("select private.game_season_calendar_complete($1)", [s8]), true);
  assert.equal(await scalar("select public.get_game_day_ordinal($1, 35)", [s7]), 231);
  assert.equal(await scalar("select public.get_game_day_ordinal($1, 1)", [s8]), 232);
  assert.equal(await scalar("select public.get_game_day_ordinal($1, 35)", [s6]), 196);
  assert.equal(await scalar("select private.game_season_day_count($1::uuid)", [s8]), 35);
  const s9 = await scalar("select public.ensure_transfer_next_season($1)", [s8]);
  assert.equal(await scalar("select private.game_season_calendar_complete($1)", [s9]), true);
  assert.equal(await scalar("select starts_on::text from public.seasons where game_year=9"), "2027-03-12");
  await assert.rejects(() => db.query("update public.seasons set current_day_number=29 where id=$1", [s6]), /seasons_current_day_allowed/);
  await assert.rejects(() => db.query("update public.seasons set current_day_number=36 where id=$1", [s7]), /seasons_current_day_allowed/);
  await db.query("update public.seasons set current_day_number=35 where id=$1", [s7]);
  await db.query("insert into public.rider_training_plan_versions (effective_from_day_number) values (36)");
  await assert.rejects(() => db.query("insert into public.rider_training_plan_versions (effective_from_day_number) values (37)"), /rider_training_plans_day_range/);
  assert.equal(await scalar("select private.game_season_calendar_complete($1)", [s7]), true);
  await db.query("update public.season_days set calendar_date='2027-02-05' where season_id=$1 and day_number=35", [s7]);
  assert.equal(await scalar("select private.game_season_calendar_complete($1)", [s7]), false);
  await assert.rejects(() => db.query("select private.align_35_day_planned_seasons()"), /Existing season dates do not align/);
  assert.equal(await scalar("select has_function_privilege('authenticated', 'private.align_35_day_planned_seasons()', 'execute')"), false);
  assert.equal(await scalar("select has_function_privilege('service_role', 'private.align_35_day_planned_seasons()', 'execute')"), false);
  await db.query("update public.seasons set status='completed', current_day_number=28 where id=$1", [s6]);
  await db.query(`update public.seasons set status='active', current_day_number=33,
    starts_on=(now() at time zone 'Europe/Paris')::date-35,
    ends_on=(now() at time zone 'Europe/Paris')::date-1
    where id=$1`, [s7]);
  await db.query(`update public.season_days
    set calendar_date=(now() at time zone 'Europe/Paris')::date-1
    where season_id=$1 and day_number=35`, [s7]);
  assert.equal(await scalar("select public.sync_active_season_day()"), 35);
  assert.equal(await scalar("select public.get_training_effective_day_number($1)", [s7]), 36);
  await assert.rejects(() => db.query("select private.align_35_day_planned_seasons()"), /expected a planned S7/);
  console.log(`Verified ${updatedFunctions.size} function patches, S6 unchanged, 35-day activation, S8/S9 auto-provisioning and ordinal boundaries.`);
} catch (error) {
  console.error(error.message, error.where ?? "", error.detail ?? "");
  process.exitCode = 1;
} finally {
  await db.close();
}
