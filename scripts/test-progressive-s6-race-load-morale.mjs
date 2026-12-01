// In-memory PostgreSQL only. No environment file, Supabase client or network access.
// Usage: node scripts/test-progressive-s6-race-load-morale.mjs /absolute/path/to/@electric-sql/pglite/dist/index.js
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";

const modulePath = process.argv[2] ?? "";
if (!isAbsolute(modulePath) || !modulePath.replaceAll("\\", "/").endsWith("/@electric-sql/pglite/dist/index.js")) {
  throw new Error("Pass the absolute path to a local @electric-sql/pglite dist/index.js module.");
}
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const read = name => readFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8").replaceAll("\r", "");
const migration = read("20261201173041_progressive_s6_race_load_morale");
const moraleSource = read("20260927233500_reapply_persistent_rider_morale");
const engineStart = moraleSource.indexOf("create or replace function public.apply_rider_morale_event(");
assert.ok(engineStart >= 0, "Use the real persistent morale engine");
const moraleEngine = moraleSource.slice(engineStart, moraleSource.indexOf("$$;", engineStart) + 3);
let sequence = 0, checks = 0;
const id = () => `00000000-0000-4000-8000-${String(++sequence).padStart(12, "0")}`;
const rows = async (sql, args = []) => (await db.query(sql, args)).rows;
const scalar = async (sql, args = []) => Object.values((await rows(sql, args))[0])[0];
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks++; };
const ok = (value, message) => { assert.ok(value, message); checks++; };
async function scenario(name, run) {
  const before = checks;
  try { await run(); }
  catch (error) { error.message = `${name}: ${error.message}`; throw error; }
  console.log(`PASS ${name} (${checks - before} assertions)`);
}

const seasons = new Map();
async function createSeason(year, status) {
  const season = { id: id(), year, edition: id(), days: [], stages: [] };
  seasons.set(year, season);
  await db.query("insert into seasons values($1,$2,$3,25)", [season.id, year, status]);
  for (let n = 1; n <= 40; n++) season.days.push(id());
  await db.query("insert into season_days select day_id,$1,n::integer from unnest($2::uuid[]) with ordinality as d(day_id,n)", [season.id, season.days]);
  season.currentDay = season.days[24];
  await db.query("insert into race_editions values($1,$2)", [season.edition, season.id]);
  for (let n = 1; n <= 80; n++) season.stages.push(id());
  // Two starts on each calendar day still count twice. Talent eligibility uses
  // the actual departure instant, independently of the settlement day.
  await db.query(`insert into stages
    select stage_id,$1,($3::uuid[])[((n+1)/2)::integer],
      case when n<=35 then '2026-12-01T12:00:00Z' else '2026-12-02T12:00:00Z' end::timestamptz
    from unnest($2::uuid[]) with ordinality as s(stage_id,n)`, [season.edition, season.stages, season.days]);
  return season;
}
async function createRider(year = 6, morale = 100) {
  const season = seasons.get(year);
  const rider = { id: id(), roster: id(), season };
  await db.query("insert into riders values($1);", [rider.id]);
  await db.query("insert into race_rosters values($1,$2)", [rider.roster, rider.id]);
  await db.query("insert into rider_season_ratings(rider_id,season_id) values($1,$2)", [rider.id, season.id]);
  await db.query("insert into rider_condition_states(rider_id,season_day_id,morale) values($1,$2,$3)", [rider.id, season.currentDay, morale]);
  return rider;
}
async function insert(rider, first, last = first, status = "finished") {
  await db.query(`insert into stage_results(stage_id,race_roster_id,status,rank)
    select stage_id,$1,$2,20 from unnest($3::uuid[]) with ordinality as s(stage_id,n) order by n`,
  [rider.roster, status, rider.season.stages.slice(first - 1, last)]);
}
const remove = (rider, stage) => db.query("delete from stage_results where race_roster_id=$1 and stage_id=$2", [rider.roster, rider.season.stages[stage - 1]]);
const setMorale = (rider, morale) => db.query("update rider_condition_states set morale=$1 where rider_id=$2 and season_day_id=$3", [morale, rider.id, rider.season.currentDay]);
const grantTalent = (rider, unlockedAt) => db.query("insert into rider_special_abilities values($1,'etapovore',$2)", [rider.id, unlockedAt]);
async function snap(rider) {
  const [state] = await rows(`select season_race_days as days,race_load_morale_debit::float8 as debit,
    (select morale::float8 from rider_condition_states where rider_id=$1 and season_day_id=$3) as morale,
    (select count(*)::integer from rider_morale_events where rider_id=$1 and source_type='race_load') as events
    from rider_season_ratings where rider_id=$1 and season_id=$2`, [rider.id, rider.season.id, rider.season.currentDay]);
  return state;
}
async function check(rider, days, morale, debit, label) {
  const state = await snap(rider);
  eq({ days: state.days, morale: state.morale, debit: state.debit }, { days, morale, debit }, label);
  return state;
}
async function ledger(rider) {
  return rows(`select stage_result_id,slot_order::float8 as ordinal,is_bonus,nominal_delta::float8 as nominal,applied_delta::float8 as applied
    from private.rider_s6_race_load_slots where rider_id=$1 and season_id=$2 order by slot_order`, [rider.id, rider.season.id]);
}
const ledgerEffects = slots => slots.map(({ stage_result_id: _resultId, ...effect }) => effect);
async function stagePayload(rider, stage) {
  return rows(`select race_roster_id,status,rank,elapsed_time_ms,gap_to_winner_ms,mountain_points,sprint_points,
    time_bonus_seconds,time_penalty_seconds,abandonment_reason,injury_id,equipment_snapshot,updated_at
    from public.stage_results where stage_id=$1 order by race_roster_id`, [rider.season.stages[stage - 1]]);
}
const replaceStage = (rider, stage, payload) => db.query("select public.replace_official_stage_results($1,$2::jsonb)", [rider.season.stages[stage - 1], JSON.stringify(payload)]);
// Independent rule oracle, intentionally unrelated to the SQL implementation.
const marginal = count => count <= 30 ? 0 : count <= 35 ? 1 : count <= 40 ? 2 : count <= 45 ? 3 : count <= 50 ? 4 : 5;
const nominal = (starts, base) => starts.reduce((state, start, index) => {
  const delta = index < 30 ? 0 : start.bonus ? 0.5 : -marginal(index + 1);
  state.morale += delta;
  state.debit += Math.max(0, -delta);
  return state;
}, { morale: base, debit: 0 });
async function checkModel(rider, starts, base, label) {
  const expected = nominal(starts, base);
  await check(rider, starts.length, expected.morale, expected.debit, label);
  const slots = await ledger(rider);
  eq(slots.map(slot => slot.nominal), starts.map((start, index) => index < 30 ? 0 : start.bonus ? 0.5 : -marginal(index + 1)), `${label}: surviving slots keep the correct ordinal rate`);
}

try {
  await db.exec(`
    create schema private; create role anon; create role authenticated; create role service_role;
    create table seasons(id uuid primary key,game_year integer,status text,current_day_number integer);
    create table season_days(id uuid primary key,season_id uuid,day_number integer,unique(season_id,day_number));
    create table riders(id uuid primary key);
    create table rider_season_ratings(rider_id uuid,season_id uuid,primary key(rider_id,season_id));
    create table race_editions(id uuid primary key,season_id uuid);
    create table stages(id uuid primary key,race_edition_id uuid,season_day_id uuid,departure_at timestamptz);
    create table rider_special_abilities(rider_id uuid,ability_code text,unlocked_at timestamptz,primary key(rider_id,ability_code));
    create table race_rosters(id uuid primary key,rider_id uuid);
    create table stage_results(id uuid primary key default gen_random_uuid(),stage_id uuid not null,race_roster_id uuid not null,status text not null,
      rank integer,elapsed_time_ms bigint,gap_to_winner_ms bigint,mountain_points integer default 0,sprint_points integer default 0,
      time_bonus_seconds smallint default 0,time_penalty_seconds smallint default 0,abandonment_reason text,injury_id uuid,updated_at timestamptz default now(),
      unique(stage_id,race_roster_id),check(status in('finished','did_not_start','did_not_finish','disqualified','outside_time_limit')));
    create table rider_condition_states(id uuid primary key default gen_random_uuid(),rider_id uuid,season_day_id uuid,
      form numeric default 75,fatigue integer default 0,morale numeric default 60,source text,updated_at timestamptz default now(),
      unique(rider_id,season_day_id),check(morale between 0 and 100));
    create table rider_morale_events(id uuid primary key default gen_random_uuid(),rider_id uuid,season_day_id uuid,source_type text,
      source_reference text,requested_delta numeric,applied_delta numeric,morale_before numeric,morale_after numeric,description text,
      metadata jsonb,occurred_at timestamptz default now(),unique(rider_id,source_type,source_reference),
      constraint rider_morale_events_source_allowed check(source_type in('social_integration','team_tenure','stage_result','race_result','favorite_race',
        'injury','training_overload','mixed_zone_interview','academy_promotion','manual_adjustment')));
  `);
  await db.exec(moraleEngine);
  await db.exec(read("20260827140000_serialize_official_stage_result_replacement"));
  // Apply the real equipment projection patch, excluding the unrelated
  // equipment-reader functions and their large catalogue prerequisites.
  const equipmentSource = read("20261009120000_snapshot_stage_equipment_changes");
  const equipmentEnd = equipmentSource.indexOf("-- Add display-only provenance");
  assert.ok(equipmentEnd > 0, "Locate the official writer's equipment patch");
  await db.exec(`${equipmentSource.slice(0, equipmentEnd)}commit;`);
  await db.exec(`revoke all on function public.apply_rider_morale_event(uuid,uuid,text,text,numeric,text,jsonb) from public,anon,authenticated;
    grant execute on function public.apply_rider_morale_event(uuid,uuid,text,text,numeric,text,jsonb) to service_role;`);
  await db.exec(read("20261102150000_add_season_race_load_morale"));
  await db.exec(read("20261109162000_apply_etapovore_race_load_morale"));
  for (const [year, status] of [[4, "completed"], [5, "active"], [6, "planned"], [7, "planned"]]) await createSeason(year, status);
  const s5 = await createRider(5);
  await insert(s5, 1, 45);
  const s5Before = await snap(s5);
  const engineBefore = await scalar("select pg_get_functiondef('public.apply_rider_morale_event(uuid,uuid,text,text,numeric,text,jsonb)'::regprocedure)");
  const aclBefore = await scalar("select proacl::text from pg_proc where oid='public.apply_rider_morale_event(uuid,uuid,text,text,numeric,text,jsonb)'::regprocedure");
  const writerAttributes = await rows("select proacl::text,prosecdef,proconfig from pg_proc where oid='public.replace_official_stage_results(uuid,jsonb)'::regprocedure");
  const writerBefore = await scalar("select pg_get_functiondef('public.replace_official_stage_results(uuid,jsonb)'::regprocedure)");
  const s5HelperBefore = await scalar("select pg_get_functiondef('private.adjust_rider_season_race_load(uuid,uuid,uuid,uuid,integer)'::regprocedure)");

  await scenario("Installation refuses existing S6 starts atomically", async () => {
    const historical = await createRider();
    await insert(historical, 1, 3);
    const before = await snap(historical);
    const adjustBefore = await scalar("select pg_get_functiondef('private.adjust_rider_season_race_load(uuid,uuid,uuid,uuid,integer)'::regprocedure)");
    let rejected = false;
    try { await db.exec(migration); }
    catch (error) {
      rejected = true;
      ok(/S6|race|course|start|JDC|already|exist|histor|incompatible/i.test(error.message), "Failure identifies incompatible S6 history");
      await db.exec("rollback");
    }
    ok(rejected, "Migration must reject S6 history rather than silently reinterpret it");
    eq(await scalar("select to_regclass('private.rider_s6_race_load_slots')::text"), null, "Rejected install creates no ledger");
    eq(await snap(historical), before, "Rejected install preserves rider state");
    eq(await snap(s5), s5Before, "Rejected install preserves S5");
    eq(await scalar("select pg_get_functiondef('private.adjust_rider_season_race_load(uuid,uuid,uuid,uuid,integer)'::regprocedure)"), adjustBefore, "Rejected install preserves the existing trigger helper");
    await db.query("delete from stage_results where race_roster_id=$1", [historical.roster]);
  });

  await scenario("Installation preserves S5, the morale engine and privileges", async () => {
    await db.exec(migration);
    eq(await snap(s5), s5Before, "No retroactive S5 debit or event");
    eq(await scalar("select pg_get_functiondef('public.apply_rider_morale_event(uuid,uuid,text,text,numeric,text,jsonb)'::regprocedure)"), engineBefore, "Canonical morale engine stays unchanged");
    eq(await scalar("select proacl::text from pg_proc where oid='public.apply_rider_morale_event(uuid,uuid,text,text,numeric,text,jsonb)'::regprocedure"), aclBefore, "Canonical morale privileges stay unchanged");
    eq(await rows("select proacl::text,prosecdef,proconfig from pg_proc where oid='public.replace_official_stage_results(uuid,jsonb)'::regprocedure"), writerAttributes, "Official writer privileges and security settings stay unchanged");
    const writerAfter = await scalar("select pg_get_functiondef('public.replace_official_stage_results(uuid,jsonb)'::regprocedure)");
    eq(writerAfter.replace("  perform private.prepare_s6_race_load_replacement(p_stage_id,p_rows);\n\n", "")
      .replace("  perform private.finish_s6_race_load_replacement(p_stage_id);\n", ""), writerBefore, "Apart from the two hooks, the official writer is preserved byte for byte");
    eq((await scalar("select pg_get_functiondef('private.adjust_rider_season_race_load_s5(uuid,uuid,uuid,uuid,integer)'::regprocedure)"))
      .replace("private.adjust_rider_season_race_load_s5(", "private.adjust_rider_season_race_load("), s5HelperBefore, "The delegated S5 helper is preserved byte for byte");
    for (const role of ["anon", "authenticated", "service_role"]) {
      eq(await scalar("select has_table_privilege($1,'private.rider_s6_race_load_slots','select')", [role]), false, `${role} cannot read the private ledger`);
      eq(await scalar("select has_table_privilege($1,'private.s6_race_load_replacement_starts','select')", [role]), false, `${role} cannot read private replacement context`);
      eq(await scalar("select has_function_privilege($1,'private.adjust_rider_season_race_load(uuid,uuid,uuid,uuid,integer)','execute')", [role]), false, `${role} cannot invoke the private adjustment`);
      for (const helper of ["private.prepare_s6_race_load_replacement(uuid,jsonb)", "private.finish_s6_race_load_replacement(uuid)"]) {
        eq(await scalar("select has_function_privilege($1,$2,'execute')", [role, helper]), false, `${role} cannot invoke private replacement helpers`);
      }
    }
    await insert(s5, 46, 51);
    await check(s5, 51, 79, 21, "S5 still charges exactly -1 after 30 starts");
    const s4 = await createRider(4, 60);
    await insert(s4, 1, 51);
    await check(s4, 0, 60, 0, "S4 remains unaffected");
    await db.query("update seasons set status='active' where game_year in(6,7)");
  });

  let ordinary;
  await scenario("S6 and later seasons use every progressive boundary", async () => {
    ordinary = await createRider();
    await insert(ordinary, 1, 30);
    eq((await check(ordinary, 30, 100, 0, "30 starts are free")).events, 0, "Free starts create no morale events");
    let previous = 30;
    for (const [days, cost] of [[31, 1], [35, 5], [36, 7], [40, 15], [41, 18], [45, 30], [46, 34], [50, 50], [51, 55]]) {
      await insert(ordinary, previous + 1, days);
      await check(ordinary, days, 100 - cost, cost, `Cumulative penalty at ${days}`);
      previous = days;
    }
    const later = await createRider(7);
    await insert(later, 1, 36);
    await check(later, 36, 93, 7, "S7 retains the S6 schedule");
    const after = await snap(ordinary);
    await db.query(`insert into stage_results(stage_id,race_roster_id,status,rank)
      select stage_id,$1,'finished',1 from unnest($2::uuid[]) stage_id
      on conflict(stage_id,race_roster_id) do update set rank=excluded.rank,status=excluded.status`, [ordinary.roster, ordinary.season.stages.slice(0, 51)]);
    eq(await snap(ordinary), after, "Reimporting every result does not debit twice");
    eq((await ledger(ordinary)).length, 51, "Exactly one ledger entry per official start");
  });

  await scenario("Non-LIFO deletions reprice all affected ordinal boundaries", async () => {
    let starts = Array.from({ length: 51 }, (_, n) => ({ stage: n + 1, bonus: false }));
    for (const stage of [1, 36, 45, 31, 50, 2, 40, 12]) {
      await remove(ordinary, stage);
      starts = starts.filter(start => start.stage !== stage);
      await checkModel(ordinary, starts, 100, `Delete original stage ${stage}`);
    }
    // A replay can change result UUIDs and import order. The sporting total is
    // still neutral when morale is not clipped by unrelated events.
    await db.query("delete from stage_results where race_roster_id=$1", [ordinary.roster]);
    await check(ordinary, 0, 100, 0, "Deleting every result restores the actual total");
    await insert(ordinary, 1, 51);
    await check(ordinary, 51, 45, 55, "Complete sporting replay is neutral");
  });

  await scenario("Official DELETE/INSERT reimports preserve effects and stable participation order", async () => {
    await createSeason(8, "active");
    const rider = await createRider(8);
    await insert(rider, 1, 36);
    await setMorale(rider, 100);
    const before = await snap(rider);
    const slotsBefore = await ledger(rider);
    let oldResult = await scalar("select id from stage_results where race_roster_id=$1 and stage_id=$2", [rider.roster, rider.season.stages[35]]);
    for (const status of ["finished", "did_not_finish", "outside_time_limit"]) {
      const payload = (await stagePayload(rider, 36)).map(row => ({ ...row, status, rank: 1, equipment_snapshot: { marker: "preserved-writer-projection" } }));
      await replaceStage(rider, 36, payload);
      eq(await snap(rider), before, `Official ${status} reimport does not debit morale at 100`);
      const result = (await rows("select id,equipment_snapshot from stage_results where race_roster_id=$1 and stage_id=$2", [rider.roster, rider.season.stages[35]]))[0];
      ok(result.id !== oldResult, "The real official writer replaced the result UUID");
      eq(result.equipment_snapshot, { marker: "preserved-writer-projection" }, "Equipment JSON still passes through the official writer");
      eq(ledgerEffects(await ledger(rider)), ledgerEffects(slotsBefore), "Replacement retains the same slot order, talent eligibility and applied effects");
      eq((await ledger(rider)).at(-1).stage_result_id, result.id, "The ledger follows the replacement result UUID");
      oldResult = result.id;
    }
    const dns = (await stagePayload(rider, 36)).map(row => ({ ...row, status: "did_not_start", rank: null }));
    await replaceStage(rider, 36, dns);
    await check(rider, 35, 100, 5, "Official DNS correction removes a start and consumes a clipped refund");
    const dnsState = await snap(rider);
    await replaceStage(rider, 36, dns);
    eq(await snap(rider), dnsState, "Reimporting DNS is neutral");
    await replaceStage(rider, 36, dns.map(row => ({ ...row, status: "did_not_finish" })));
    await check(rider, 36, 98, 7, "An official DNS-to-DNF correction adds exactly one start");

    const mixed = await createRider(8, 60);
    await insert(mixed, 1, 35);
    await grantTalent(mixed, "2026-12-02T00:00:00Z");
    await insert(mixed, 36, 40);
    const mixedBefore = await snap(mixed);
    const mixedSlots = ledgerEffects(await ledger(mixed));
    for (const stage of [1, 31, 36]) {
      await replaceStage(mixed, stage, await stagePayload(mixed, stage));
      eq(await snap(mixed), mixedBefore, `Reimporting mixed stage ${stage} preserves the original paid effects`);
      eq(ledgerEffects(await ledger(mixed)), mixedSlots, `Reimporting mixed stage ${stage} cannot move an early start into a later tier`);
    }
    const payloadBeforeFailure = await stagePayload(mixed, 36);
    const idsBeforeFailure = await rows("select id from stage_results where stage_id=$1 order by race_roster_id", [mixed.season.stages[35]]);
    await assert.rejects(replaceStage(mixed, 36, payloadBeforeFailure.map(row => ({ ...row, status: "invalid-fixture-status" })))); checks++;
    eq(await snap(mixed), mixedBefore, "A rejected replacement rolls back morale and counters");
    eq(ledgerEffects(await ledger(mixed)), mixedSlots, "A rejected replacement rolls back ledger effects");
    eq(await rows("select id from stage_results where stage_id=$1 order by race_roster_id", [mixed.season.stages[35]]), idsBeforeFailure, "A rejected replacement restores original result identities");
    await replaceStage(mixed, 36, payloadBeforeFailure);
    eq(await snap(mixed), mixedBefore, "The next valid replacement is unaffected by a rolled-back context");

    const newRoster = id();
    await db.query("insert into race_rosters values($1,$2)", [newRoster, mixed.id]);
    await replaceStage(mixed, 31, (await stagePayload(mixed, 31)).map(row => row.race_roster_id === mixed.roster ? { ...row, race_roster_id: newRoster } : row));
    eq(await snap(mixed), mixedBefore, "Official roster remapping for the same rider keeps one counter");
    eq(ledgerEffects(await ledger(mixed)), mixedSlots, "Official roster remapping preserves paid effects and order");

    for (const initialMorale of [100, 99.75]) {
      const bonus = await createRider(8, initialMorale);
      await grantTalent(bonus, "2026-11-30T12:00:00Z");
      await insert(bonus, 1, 31);
      await setMorale(bonus, 0);
      const bonusBefore = await snap(bonus);
      const bonusSlots = ledgerEffects(await ledger(bonus));
      await replaceStage(bonus, 31, await stagePayload(bonus, 31));
      eq(await snap(bonus), bonusBefore, `Reimport cannot manufacture a new bonus after clipping at ${initialMorale}`);
      eq(ledgerEffects(await ledger(bonus)), bonusSlots, "Clipped bonus receipts survive an official reimport");
    }
    const newcomer = await createRider(8);
    await insert(newcomer, 1, 35);
    await replaceStage(newcomer, 36, [...await stagePayload(newcomer, 36), { race_roster_id: newcomer.roster, status: "did_not_finish", rank: null }]);
    await check(newcomer, 36, 93, 7, "An official replacement charges an actual new participant");
    await replaceStage(newcomer, 36, (await stagePayload(newcomer, 36)).filter(row => row.race_roster_id !== newcomer.roster));
    await check(newcomer, 35, 95, 5, "An official replacement refunds an actual removed participant");
    eq(await scalar("select count(*)::integer from private.s6_race_load_replacement_starts"), 0, "Successful and failed replacements leave no private context behind");
  });

  await scenario("Registration, DNS, DNF, OTL and disqualification count starts correctly", async () => {
    const rider = await createRider();
    await check(rider, 0, 100, 0, "Registration without a result is not a start");
    await insert(rider, 1, 30);
    await insert(rider, 31, 31, "did_not_start");
    await check(rider, 30, 100, 0, "DNS is excluded");
    eq((await ledger(rider)).length, 30, "DNS has no ledger entry");
    await db.query("update stage_results set status='did_not_finish' where race_roster_id=$1 and stage_id=$2", [rider.roster, rider.season.stages[30]]);
    await check(rider, 31, 99, 1, "DNF still represents a start");
    const started = await snap(rider);
    for (const status of ["outside_time_limit", "disqualified", "finished"]) {
      await db.query("update stage_results set status=$1 where race_roster_id=$2 and stage_id=$3", [status, rider.roster, rider.season.stages[30]]);
      eq(await snap(rider), started, `${status} does not add another start`);
    }
    await db.query("update stage_results set status='did_not_start' where race_roster_id=$1 and stage_id=$2", [rider.roster, rider.season.stages[0]]);
    await check(rider, 30, 100, 0, "Correcting an early start to DNS reprices the threshold");
    await db.query("update stage_results set status='did_not_finish' where race_roster_id=$1 and stage_id=$2", [rider.roster, rider.season.stages[0]]);
    await check(rider, 31, 99, 1, "Restored start is charged once");
  });

  await scenario("Transfers retain a single rider-season counter", async () => {
    const rider = await createRider();
    await insert(rider, 1, 36);
    const otherRoster = id();
    await db.query("insert into race_rosters values($1,$2)", [otherRoster, rider.id]);
    const before = await snap(rider);
    const slotsBefore = await ledger(rider);
    await db.query("update stage_results set race_roster_id=$1 where stage_id=$2 and race_roster_id=$3", [otherRoster, rider.season.stages[35], rider.roster]);
    eq(await snap(rider), before, "Roster remapping does not refund and debit the rider");
    eq(await ledger(rider), slotsBefore, "Roster remapping preserves the result ledger");
    await setMorale(rider, 100);
    await db.query("update stage_results set race_roster_id=$1 where stage_id=$2 and race_roster_id=$3", [rider.roster, rider.season.stages[35], otherRoster]);
    await check(rider, 36, 100, 7, "A remap at the morale ceiling remains neutral");
    rider.roster = otherRoster;
    await insert(rider, 37);
    await check(rider, 37, 98, 9, "The new team continues the same counter");
  });

  await scenario("Ordinary penalties and refunds consume only actual clipped effects", async () => {
    const zero = await createRider(6, 0);
    await insert(zero, 1, 31);
    await check(zero, 31, 0, 0, "Fully clipped loss is not recorded as debt");
    await setMorale(zero, 10);
    await remove(zero, 1);
    await check(zero, 30, 10, 0, "Deleting a free start cannot invent a refund for a clipped penalty");
    const partial = await createRider();
    await insert(partial, 1, 35);
    await setMorale(partial, 0.75);
    await insert(partial, 36);
    await check(partial, 36, 0, 5.75, "The -2 tier records only the 0.75 actually lost");
    await remove(partial, 36);
    await check(partial, 35, 0.75, 5, "Deleting the partial loss returns only 0.75");
    await remove(partial, 1);
    await check(partial, 34, 1.75, 4, "An early deletion then returns the remaining actual unit");
    const ceiling = await createRider();
    await insert(ceiling, 1, 36);
    await setMorale(ceiling, 100);
    await remove(ceiling, 36);
    await check(ceiling, 35, 100, 5, "Refund clipped at 100 is consumed");
    await setMorale(ceiling, 90);
    await remove(ceiling, 31);
    await check(ceiling, 34, 91, 4, "A later correction cannot recover the already consumed refund");
    const clippedTier = await createRider();
    await insert(clippedTier, 1, 50);
    await setMorale(clippedTier, 2);
    await insert(clippedTier, 51);
    await check(clippedTier, 51, 0, 52, "The -5 tier records its actual -2 loss");
    await remove(clippedTier, 50);
    await check(clippedTier, 50, 4, 48, "A -5 to -4 boundary shift cannot refund a point that was already clipped");
    let tail = (await ledger(clippedTier)).at(-1);
    eq({ nominal: tail.nominal, applied: tail.applied }, { nominal: -4, applied: -2 }, "Partial debt remains -2 while its nominal rate exceeds 2");
    for (let stage = 49; stage >= 36; stage--) await remove(clippedTier, stage);
    await check(clippedTier, 36, 45, 7, "The partial tail reaches the -2 tier without artificial refunds");
    await remove(clippedTier, 35);
    await check(clippedTier, 35, 47, 5, "Crossing into the -1 tier now releases the remaining actual point");
    tail = (await ledger(clippedTier)).at(-1);
    eq({ nominal: tail.nominal, applied: tail.applied }, { nominal: -1, applied: -1 }, "Partial debt converges to the new nominal tier");
  });

  await scenario("Étapovore replaces every tier with +0.5 when held at departure", async () => {
    const rider = await createRider(6, 60);
    await grantTalent(rider, "2026-11-30T12:00:00Z");
    await insert(rider, 1, 30);
    await check(rider, 30, 60, 0, "Talent leaves the first 30 starts free");
    await insert(rider, 31, 51);
    await check(rider, 51, 70.5, 0, "21 excess starts grant 10.5, replacing all penalties");
    await remove(rider, 1);
    await check(rider, 50, 70, 0, "Removing an early start cancels one excess talent bonus");
    await remove(rider, 36);
    await check(rider, 49, 69.5, 0, "Non-LIFO talent deletion reverses only its own bonus");
    const mixed = await createRider(6, 60);
    await insert(mixed, 1, 35);
    await check(mixed, 35, 55, 5, "Ordinary pre-acquisition starts remain penalized");
    await grantTalent(mixed, "2026-12-02T00:00:00Z");
    await check(mixed, 35, 55, 5, "Acquisition does not rewrite settled history");
    await insert(mixed, 36, 51);
    let starts = Array.from({ length: 51 }, (_, n) => ({ stage: n + 1, bonus: n >= 35 }));
    await checkModel(mixed, starts, 60, "Midseason talent begins on subsequent eligible departures");
    for (const stage of [2, 33, 51, 1, 35, 30, 36]) {
      await remove(mixed, stage);
      starts = starts.filter(start => start.stage !== stage);
      await checkModel(mixed, starts, 60, `Mixed non-LIFO removal ${stage}`);
    }
    const delayed = await createRider(6, 60);
    // Talent is owned at import time, but the first 35 starts departed before
    // its unlock. This guards against checking merely the current ability.
    await grantTalent(delayed, "2026-12-02T00:00:00Z");
    await insert(delayed, 1, 36);
    await check(delayed, 36, 55.5, 5, "Departure eligibility prevents retroactive bonuses during delayed imports");
    const undated = await createRider(6, 60);
    await grantTalent(undated, "2026-11-30T12:00:00Z");
    await insert(undated, 1, 30);
    await db.query("update stages set departure_at=null where id=$1", [undated.season.stages[79]]);
    await insert(undated, 80);
    await check(undated, 31, 59, 1, "An undated stage cannot prove talent eligibility");
  });

  await scenario("Étapovore clipping at 100 reverses only applied bonuses", async () => {
    const partial = await createRider(6, 99.75);
    await grantTalent(partial, "2026-11-30T12:00:00Z");
    await insert(partial, 1, 32);
    await check(partial, 32, 100, 0, "First bonus is partial and the following bonus is fully clipped");
    await setMorale(partial, 90);
    await remove(partial, 31);
    await check(partial, 31, 89.75, 0, "Removing the partial bonus retracts 0.25");
    await remove(partial, 1);
    await check(partial, 30, 89.75, 0, "Removing a free start consumes the fully clipped bonus without loss");
    const full = await createRider();
    await grantTalent(full, "2026-11-30T12:00:00Z");
    await insert(full, 1, 31);
    await setMorale(full, 90);
    await remove(full, 31);
    await check(full, 30, 90, 0, "A bonus clipped to zero creates no future loss");
  });

  await scenario("Mixed corrections clip one net delta at both morale limits", async () => {
    for (const limit of [0, 100]) {
      const rider = await createRider(6, 60);
      await grantTalent(rider, "2026-12-02T00:00:00Z");
      await insert(rider, 1, 30);
      await insert(rider, 36); // Eligible bonus in slot 31.
      await insert(rider, 31, 35); // Delayed pre-unlock starts in slots 32–36.
      await check(rider, 36, 54.5, 6, "Mixed fixture has one +0.5 bonus and six actual penalty points");
      await setMorale(rider, limit);
      const before = await snap(rider);
      await remove(rider, 36); // Remove 0.5; slot 36 becomes 35 and refunds 1.
      const after = await check(rider, 35, Math.min(100, limit + 0.5), 5, `Net +0.5 is clipped once at morale ${limit}`);
      eq(after.events - before.events, 1, "A mixed correction records a single audited morale event");
    }
  });

  await scenario("Deterministic mixed reimports and arbitrary corrections match the rule model", async () => {
    const rider = await createRider(6, 60);
    await grantTalent(rider, "2026-12-02T00:00:00Z");
    await insert(rider, 1, 51);
    let starts = Array.from({ length: 51 }, (_, n) => ({ stage: n + 1, bonus: n >= 35 }));
    let seed = 0x6a09e667;
    const next = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed; };
    for (let turn = 0; turn < 40; turn++) {
      if (turn % 3 !== 2 && starts.length > 30) {
        const index = next() % starts.length;
        await remove(rider, starts[index].stage);
        starts.splice(index, 1);
      } else {
        const present = new Set(starts.map(start => start.stage));
        const absent = Array.from({ length: 70 }, (_, n) => n + 1).filter(stage => !present.has(stage));
        const stage = absent[next() % absent.length];
        await insert(rider, stage);
        starts.push({ stage, bonus: stage > 35 });
      }
      await checkModel(rider, starts, 60, `Deterministic correction ${turn + 1}`);
    }
  });

  await scenario("Closed-season corrections never alter old or current morale", async () => {
    const rider = await createRider();
    await insert(rider, 1, 36);
    await db.query("insert into rider_season_ratings(rider_id,season_id) values($1,$2)", [rider.id, seasons.get(7).id]);
    await db.query("insert into rider_condition_states(rider_id,season_day_id,morale) values($1,$2,75)", [rider.id, seasons.get(7).currentDay]);
    const nextSeason = { ...rider, season: seasons.get(7) };
    await db.query("update seasons set status='completed' where id=$1", [rider.season.id]);
    const before = await snap(rider);
    const nextBefore = await snap(nextSeason);
    await remove(rider, 1);
    const after = await snap(rider);
    eq(after.days, 35, "Closed-season count still accepts a sporting correction");
    eq(after.morale, before.morale, "Closed-season morale is sealed");
    eq(after.events, before.events, "Closed-season correction emits no morale event");
    eq(await snap(nextSeason), nextBefore, "Old-season corrections leave the new season untouched");
    await insert(rider, 37);
    const readded = await snap(rider);
    eq(readded.days, 36, "A late closed-season result can still be saved");
    eq(readded.morale, before.morale, "A late closed-season result cannot alter morale");
    eq(readded.events, before.events, "A late closed-season result emits no morale event");
    await db.query("update seasons set status='active' where id=$1", [rider.season.id]);
    const archived = await createRider();
    await db.query("delete from rider_season_ratings where rider_id=$1", [archived.id]);
    await insert(archived, 1);
    eq(await scalar("select count(*)::integer from stage_results where race_roster_id=$1", [archived.roster]), 1, "Missing archived ratings do not prevent persistence");
  });

  await scenario("Incremental settlement never reads the stage-result history", async () => {
    const rider = await createRider();
    await insert(rider, 1, 51);
    // Seed unrelated historical results without executing gameplay triggers.
    // This is an isolated in-memory database; no application data is touched.
    await db.exec("alter table stage_results disable trigger zz_stage_results_season_race_load");
    await db.exec(`insert into stage_results(stage_id,race_roster_id,status,rank)
      select gen_random_uuid(),gen_random_uuid(),'finished',20 from generate_series(1,30000)`);
    await db.exec("alter table stage_results enable trigger zz_stage_results_season_race_load");
    const indexes = await rows("select indexdef from pg_indexes where schemaname='private' and tablename='rider_s6_race_load_slots'");
    ok(indexes.some(index => /\(rider_id, season_id, slot_order\)/.test(index.indexdef)), "Slot boundary lookup has a rider-season-order index");
    // The trigger remains attached to the renamed physical table. Every read
    // of public.stage_results now throws, proving that both adding a result
    // and repricing a non-LIFO deletion use incremental state, not a rescan.
    await db.exec(`alter table public.stage_results rename to test_stage_results_storage;
      create function private.forbid_stage_history_scan() returns boolean language plpgsql volatile as $$
      begin raise exception 'Unexpected stage-result history scan'; end $$;
      create view public.stage_results as select * from public.test_stage_results_storage where private.forbid_stage_history_scan();`);
    await assert.rejects(db.query("select count(*) from public.stage_results"), /Unexpected stage-result history scan/); checks++;
    const started = performance.now();
    await db.query("insert into test_stage_results_storage(stage_id,race_roster_id,status,rank) values($1,$2,'finished',20)", [rider.season.stages[51], rider.roster]);
    await check(rider, 52, 40, 60, "The 52nd start persists without reading historical results");
    await db.query("delete from test_stage_results_storage where stage_id=$1 and race_roster_id=$2", [rider.season.stages[0], rider.roster]);
    await check(rider, 51, 45, 55, "Deleting an early start reprices boundaries without historical result scans");
    console.log(`  Incremental insert + non-LIFO delete with 30,000 unrelated results: ${Math.round(performance.now() - started)} ms (timing informational).`);
    await db.exec("drop view public.stage_results; alter table public.test_stage_results_storage rename to stage_results; drop function private.forbid_stage_history_scan()");
  });

  console.log(`PASS ${checks} isolated SQL assertions for progressive S6 race-load morale.`);
} catch (error) {
  console.error("FAIL:", error.message, error.where ?? "");
  process.exitCode = 1;
} finally {
  await db.close();
}
