// Standalone in-memory PostgreSQL. Pass a local @electric-sql/pglite/dist/index.js
// as the first argument when PGlite is not installed in the current workspace.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const modulePath = process.argv[2] ?? process.env.TRAINING_SQL_TEST_MODULE;
const { PGlite } = await import(modulePath ? pathToFileURL(modulePath).href : "@electric-sql/pglite");
const db = new PGlite();
const migration = name => readFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8").replaceAll("\r", "");
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const one = async (sql, args = []) => (await db.query(sql, args)).rows[0];
const scalar = async (sql, args) => (await one(sql, args)).value;
const save = (rider, priority, mode) =>
  db.query("select public.save_current_youth_training_settings($1,$2,$3)", [id(rider), priority, mode]);
const change = (rider, trainingPriority, trainingMode) => ({ academyRiderId: id(rider), trainingPriority, trainingMode });
const saveBulk = changes => scalar("select public.save_current_youth_training_settings_bulk($1::jsonb) as value", [JSON.stringify(changes)]);
const settings = rider => one(`select training_priority, training_mode, automatic_since_season_id, automatic_since_day_number
  from public.youth_academy_riders where id = $1`, [id(rider)]);
const weights = {
  recovery: 1, endurance: 1, timeTrial: 1,
  mountain: 0.55, hills: 0.55, resistance: 0.55, prologue: 0.55,
  flat: 0.1, cobbles: 0.1, sprint: 0.1, acceleration: 0.1, downhill: 0.1, breakaway: 0.1,
};
const domainWeights = domain => scalar(`select jsonb_object_agg(stat, public.get_youth_training_domain_weight($1, stat)) as value
  from unnest($2::text[]) as stat`, [domain, Object.keys(weights)]);
const oldDomains = ["climber", "puncheur", "northern_classics", "rouleur", "breakaway", "sprinter"];
const oldWeights = new Map();
const base = migration("20260722090000_create_youth_development_center");
function extract(source, start, end) {
  const first = source.indexOf(start);
  const last = source.indexOf(end, first);
  assert.ok(first >= 0 && last > first, start);
  return source.slice(first, last + end.length);
}

try {
  // Only dependencies outside the academy (authentication, season, contracts)
  // are fixtures. The constraints, triggers, RPCs and training engine are real.
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql as $$ select '${id(1)}'::uuid $$;
    create function public.sync_active_season_day() returns void language sql as $$ select $$;
    create table public.sporting_directors(id uuid primary key, auth_user_id uuid, status text);
    create table public.team_manager_assignments(sporting_director_id uuid, team_id uuid, role text, status text);
    create table public.teams(id uuid primary key);
    create table public.seasons(id uuid primary key, current_day_number smallint, status text);
    create table public.season_days(id uuid primary key, season_id uuid, day_number smallint);
    create table public.countries(id uuid primary key);
    create table public.riders(id uuid primary key);
    create table public.youth_scouting_candidates(id uuid primary key);
    insert into public.sporting_directors values ('${id(2)}','${id(1)}','active');
    insert into public.team_manager_assignments values ('${id(2)}','${id(3)}','general_manager','active');
    insert into public.teams values ('${id(3)}'), ('${id(4)}');
    insert into public.seasons values ('${id(5)}',3,'active');
    insert into public.season_days values ('${id(6)}','${id(5)}',3);
    insert into public.countries values ('${id(7)}');
    insert into public.youth_scouting_candidates values ('${id(10)}'), ('${id(11)}'), ('${id(12)}');
    ${extract(base, "create table public.youth_academy_riders (", "\n);")}
    ${extract(base, "create table public.youth_academy_training_sessions (", "\n);")}
    ${extract(base, "create or replace function public.current_user_manages_team(", "\n$$;")}
    ${extract(base, "create or replace function public.save_current_youth_training_priority(", "\n$$;")}
  `);
  for (const name of [
    "20260727143000_create_manual_youth_training",
    "20260728100000_schedule_youth_training_mode_changes",
    "20260801090000_expand_youth_training_minigames",
    "20260824130000_recalibrate_youth_progression",
    "20260824142000_optimize_bulk_youth_training_settings",
    "20260906120000_taper_youth_training_progression",
    "20260908070000_buff_youth_potential_training_multiplier",
  ]) await db.exec(migration(name));
  await db.exec(extract(migration("20260926123000_remove_interactive_lock_hotspots"),
    "alter function public.save_current_youth_training_settings_bulk(jsonb)", "set statement_timeout = '12s';"));
  const bulkConfig = () => scalar("select proconfig as value from pg_proc where oid = 'public.save_current_youth_training_settings_bulk(jsonb)'::regprocedure");
  const previousConfig = await bulkConfig();
  for (const domain of oldDomains) oldWeights.set(domain, await domainWeights(domain));

  const insertRider = (rider, team, priority, mode) => db.query(`
    insert into public.youth_academy_riders (id,candidate_id,team_id,joined_season_id,joined_day_number,
      country_id,first_name,last_name,birth_game_year,archetype,potential_steps,avatar_profile_key,avatar_seed,
      mountain,hills,flat,time_trial,cobbles,sprint,acceleration,downhill,endurance,resistance,recovery,breakaway,
      prologue,tuition_per_season,training_priority,training_mode)
    values ($1,$1,$2,$3,1,$4,'Test','Junior',1,'stage_racer',7,'fixture',9,
      3,3,3,3,3,3,3,3,3,3,3,3,3,1000,$5,$6)`, [id(rider), id(team), id(5), id(7), priority, mode]);
  // Reproduce the original silent replacement and rejection before the migration.
  await insertRider(10, 3, "stage_racer", "automatic");
  assert.equal((await settings(10)).training_priority, "rouleur");
  await assert.rejects(save(10, "stage_racer", "automatic"), /priorité/);
  await assert.rejects(saveBulk([change(10, "stage_racer", "automatic")]), /réglage/);

  await db.exec(migration("20261219140000_enable_youth_stage_racer_training"));
  assert.deepEqual(await bulkConfig(), previousConfig);
  for (const domain of oldDomains) assert.deepEqual(await domainWeights(domain), oldWeights.get(domain), domain);
  assert.deepEqual(await domainWeights("stage_racer"), weights);
  assert.equal((await settings(10)).training_priority, "rouleur", "no retroactive changes");
  await save(10, "stage_racer", "automatic");
  assert.deepEqual(await settings(10), {
    training_priority: "stage_racer", training_mode: "automatic",
    automatic_since_season_id: id(5), automatic_since_day_number: 1,
  });
  await insertRider(11, 3, "stage_racer", "manual");
  await insertRider(12, 4, "stage_racer", "automatic");
  assert.equal((await settings(11)).training_priority, "stage_racer");
  await save(11, "climber", "manual");
  assert.equal(await saveBulk([change(10, "sprinter", "automatic"), change(11, "stage_racer", "manual")]), 2);
  assert.equal((await settings(10)).training_priority, "sprinter");
  assert.deepEqual(await settings(11), {
    training_priority: "stage_racer", training_mode: "manual",
    automatic_since_season_id: null, automatic_since_day_number: null,
  });
  await assert.rejects(save(11, "unknown", "manual"), /priorité/);
  await assert.rejects(saveBulk([change(10, "stage_racer", "automatic"), change(11, "unknown", "manual")]), /réglage/);
  await assert.rejects(saveBulk([change(12, "stage_racer", "automatic")]), /école/);
  assert.equal((await settings(10)).training_priority, "sprinter", "invalid batches are atomic");
  await assert.rejects(db.query("update public.youth_academy_riders set training_priority='unknown' where id=$1", [id(10)]),
    { code: "23514", constraint: "youth_academy_riders_training_allowed" });

  // Keep the Paris manual slot fixed, even if the test runs across noon.
  await db.exec("begin");
  const attempt = await scalar("select public.start_current_youth_training_attempt($1) as value", [id(11)]);
  assert.equal(attempt.gameType, "time_trial");
  await db.query("update public.youth_academy_training_attempts set started_at=now()-interval '31 seconds' where id=$1", [attempt.attemptId]);
  const result = await scalar("select public.complete_current_youth_training_attempt($1,1000) as value", [attempt.attemptId]);
  assert.equal(result.trainingPriority, "stage_racer");
  assert.ok(result.ratingChanges.timeTrial > result.ratingChanges.mountain);
  assert.ok(result.ratingChanges.mountain > result.ratingChanges.sprint);
  assert.equal(result.ratingChanges.timeTrial, result.ratingChanges.endurance);
  assert.equal(result.ratingChanges.timeTrial, result.ratingChanges.recovery);
  await db.exec("commit");
  await assert.rejects(db.query("update public.youth_academy_training_attempts set training_priority='unknown' where id=$1", [attempt.attemptId]),
    { code: "23514", constraint: "youth_academy_training_attempts_priority_allowed" });
  console.log("Youth stage racer training OK: 13 weights, 6 unchanged domains, trigger, constraints, RPCs and manual session.");
} finally {
  await db.close();
}
