// Usage: node scripts/test-bounded-training-sql.mjs <pglite/dist/index.js> <pre-migration-pg_get_functiondef.sql>
// Local PostgreSQL only. No environment, database credentials or network clients.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const { PGlite } = await import(pathToFileURL(process.argv[2]).href);
const read = file => readFileSync(file, "utf8").replaceAll("\r", "");
const migration = name => read(`supabase/migrations/${name}.sql`);
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const stats = ["mountain","hills","flat","time_trial","cobbles","sprint","acceleration","downhill","endurance","resistance","recovery","breakaway","prologue"];
const source = read(process.argv[3]);
const original = source.match(/^create or replace function public\.settle_due_training_sessions\(\)[\s\S]*?^\$function\$/im)?.[0];
assert.ok(original, "Expected pg_get_functiondef for the original club training routine");
const patch = migration("20261220140000_bound_recurring_game_work");
const head = patch.indexOf("do $patch$");
const begin = patch.indexOf("\nbegin\n", head);
const change = patch.indexOf("  body := replace(pg_get_functiondef('public.settle_due_training_sessions()");
assert.ok(head >= 0 && begin > head && change > begin);
const trainingPatch = patch.slice(head, begin) + "\nbegin\n" + patch.slice(change, patch.indexOf("$patch$;", change) + 8);

const db = new PGlite();
const query = async sql => (await db.query(sql)).rows;
const one = async sql => (await query(sql))[0];
const definition = async () => (await one("select pg_get_functiondef('public.settle_due_training_sessions()'::regprocedure) as body")).body;
const attrs = () => one("select proacl, prosecdef, proconfig from pg_proc where oid='public.settle_due_training_sessions()'::regprocedure");

async function setup() {
  // Reuse the synthetic game tables without executing other tests.
  const harness = read("scripts/test-training-potential-stat-caps-sql.mjs");
  const marker = "await db.exec(`";
  const start = harness.indexOf(marker) + marker.length;
  const end = harness.indexOf("`);", start);
  assert.ok(start >= marker.length && end > start);
  await db.exec(Function("id", "stats", `return \`${harness.slice(start, end)}\``)(id, stats));
  await db.exec(`
    create schema private;
    alter table rider_contracts add column id uuid default gen_random_uuid();
    alter table riders add column personality_key text;
    alter table rider_training_sessions add column personality_bonus_percentage int;
    create table daily_reward_active_effects(
      id uuid primary key,team_id uuid,season_id uuid,effect_kind text,effect_payload jsonb,
      starts_day_number int,ends_day_number int,consumed_day_number int,status text,activated_at timestamptz default now());
    create table calls(name text);
    create function mark_call(text,numeric) returns numeric language plpgsql as $$
      begin insert into calls values($1); return $2; end $$;
    create function is_rider_contract_training_eligible(uuid,uuid) returns boolean language sql as $$ select $1 <> '${id(999)}'::uuid $$;
    create function get_staff_contract_nationality_multiplier(uuid,uuid) returns numeric language sql as $$ select 1.1::numeric $$;
    create function apply_three_lungs_form_delta(uuid,numeric) returns numeric language sql as $$ select $2 $$;
    create function get_rider_physio_form_protection(uuid,uuid,text) returns integer language sql as $$ select 0 $$;
    create function get_team_training_center_progress_multiplier(uuid) returns numeric language sql as $$
      select mark_call('center',case when $1='${id(2)}' then 1.085 else 1 end) $$;
    create function get_team_training_center_specialization_progress_multiplier(uuid,text,integer,boolean) returns numeric language sql as $$
      select mark_call('specialization',case when $2='sprint' and $3<90 then 1.1 else 1 end) $$;
    create function get_team_national_performance_multiplier(uuid,text) returns numeric language sql as $$
      select case when $2='cobbles' then 1.074 else 1 end $$;
    create function get_trainer_talent_progress_multiplier(uuid,uuid,text) returns numeric language sql as $$
      select case when $1 is not null and $3='mountain' then 1.25 else 1 end $$;
    create function get_staff_contract_federal_institute_multiplier(uuid) returns numeric language sql as $$
      select mark_call('staff',case when $1 is null then 1 else 1.0625 end) $$;
  `);
  for (const [file, name] of [
    ["20260726113000_add_exponential_rider_decline","public.get_rider_season_decline_points"],
    ["20260727090000_add_first_in_class_special_ability","public.get_rider_training_progress_multiplier"],
    ["20260918150000_add_intermediate_professional_training_rating_tiers","public.get_pro_training_rating_progress_factor"],
    ["20261011133000_enforce_training_potential_stat_caps","public.get_rider_potential_stat_cap"],
    ["20261023120000_prepare_season_four_gala_rewards","public.get_daily_reward_training_multiplier_for_session"],
    ["20261206120100_prepare_35_day_season_clock","private.game_season_day_count"],
  ]) {
    const sql = migration(file);
    const start = sql.search(new RegExp(`create (?:or replace )?function ${name}\\(`, "i"));
    assert.ok(start >= 0, name);
    await db.exec(sql.slice(start, sql.indexOf("$$;", start) + 3));
  }
  for (const [counter, name, args] of [
    ["reward","get_daily_reward_training_multiplier_for_session","uuid,uuid"],
    ["decline","get_rider_season_decline_points","integer,numeric,boolean"],
    ["rider","get_rider_training_progress_multiplier","uuid"],
  ]) {
    const params = args.split(",").map((_, i) => "$" + (i + 1)).join(",");
    await db.exec(`
      alter function ${name}(${args}) rename to underlying_${name};
      create function ${name}(${args}) returns numeric language sql as $$
        select mark_call('${counter}',underlying_${name}(${params})) $$;
    `);
  }
  await db.exec(original);
  await db.exec("revoke all on function settle_due_training_sessions() from public; grant execute on function settle_due_training_sessions() to service_role;");
}

async function seed(year) {
  await db.exec(`
    update seasons set game_year=${year}, current_day_number=2;
    insert into staff_members values('${id(20)}',5,'mountain',null,'trainer');
    insert into staff_contracts values('${id(21)}','${id(20)}','${id(2)}','active');
    insert into daily_reward_active_effects(id,team_id,season_id,effect_kind,effect_payload,starts_day_number,ends_day_number,status)
    values ('${id(30)}','${id(2)}','${id(1)}','training_multiplier','{"multiplier":1.5}',1,3,'active'),
           ('${id(31)}','${id(2)}','${id(1)}','training_multiplier','{"multiplier":1.25}',1,3,'active'),
           ('${id(32)}','${id(4)}','${id(1)}','training_multiplier','{"multiplier":1.5}',1,3,'active');
  `);
  for (const [n, age, domain, intensity, team] of [
    [100, 19, 'climber', 78, 2], [101, 28, 'northern_classics', 67, 2],
    [102, 39, 'stage_racer', 35, 2], [103, 39, 'stage_racer', 35, 2],
    [104, 35, 'breakaway', 40, 2], [105, 18, 'sprinter', 100, 2],
    [106, 36, 'puncheur', 80, 4], [107, 22, 'rouleur', 66, 4],
    [108, 40, 'sprinter', 80, 4], [109, 21, 'rouleur', 71, 5],
    [110, 21, 'sprinter', 50, 2], [111, 21, 'sprinter', 50, 2],
  ]) {
    const ratings = [58,59,61,65,68,70,72,76,79,80,85,90,95];
    await db.exec(`
      insert into riders(id,potential_steps,status,personality_key,decline_resistance_multiplier)
        values('${id(n)}',${n === 105 ? 1 : 8},'active',${n === 100 ? "'assidu'" : "null"},${n === 104 ? 0.73 : 1});
      insert into rider_contracts(id,rider_id,team_id,status,start_season_id,end_season_id)
        values('${id(n === 110 ? 999 : n + 1000)}','${id(n)}','${id(team)}','active','${id(1)}','${id(1)}');
      insert into rider_season_ratings(rider_id,season_id,age,${stats.join(",")})
        values('${id(n)}','${id(1)}',${age},${ratings.join(",")});
      insert into rider_training_stat_progress(rider_id,season_id,stat_code,initial_rating,balance_milli)
        values ${stats.map((s, i) => `('${id(n)}','${id(1)}','${s}',${ratings[i]},${age >= 32 ? -975 : 965})`).join(",")};
      insert into rider_training_plan_versions(rider_id,team_id,season_id,effective_from_day_number,intensity,domain,trainer_contract_id)
        values('${id(n)}','${id(team)}','${id(1)}',1,${intensity},'${domain}',${n === 100 ? `'${id(21)}'` : "null"});
    `);
  }
  await db.exec(`
    insert into rider_special_abilities values('${id(100)}','first_in_class'),('${id(104)}','iron_health');
    insert into halloween_rider_effects values('${id(103)}','immortality-pact',now()-interval '10 days',now()+interval '1 day');
    insert into rider_injuries values('${id(106)}','active',now()-interval '10 days',now()+interval '1 day');
    insert into rider_form_camps values('${id(107)}','${id(1)}','active',1,3);
    insert into rider_condition_states(rider_id,season_day_id,form) values('${id(108)}','${id(11)}',35);
    insert into free_agent_training_sessions(rider_id,season_id,season_day_id)
      values('${id(111)}','${id(1)}','${id(11)}'),('${id(111)}','${id(1)}','${id(12)}');
  `);
}

async function snapshot() {
  const result = {};
  for (const [table, order] of [
    ["rider_training_sessions","rider_id, season_day_id"],
    ["rider_training_stat_progress","rider_id, stat_code"],
    ["rider_season_ratings","rider_id"],
    ["rider_daily_condition_effects","rider_id, season_day_id"],
    ["rider_condition_states","rider_id, season_day_id"],
    ["daily_reward_active_effects","id"],
  ]) {
    const rows = await query(`select * from ${table} order by ${order}`);
    for (const row of rows) {
      delete row.updated_at;
      delete row.activated_at;
      if (table === "rider_training_sessions") delete row.id;
    }
    result[table] = rows;
  }
  return result;
}

const calls = async () => Object.fromEntries((await query("select name, count(*)::int as n from calls group by name")).map(row => [row.name, row.n]));
async function simulate(year, repetitions) {
  await db.exec("begin");
  await seed(year);
  const settle = () => one("select * from settle_due_training_sessions()");
  const result = await settle();
  assert.deepEqual(result, { processed_sessions: 20, completed_sessions: 14, current_day_number: 2 });
  const state = await snapshot();
  const day1 = n => state.rider_training_sessions.find(s => s.rider_id === id(n) && s.season_day_id === id(11));
  assert.equal(day1(100).personality_bonus_percentage, 5);
  assert.equal(day1(106).status, "skipped_injury");
  assert.equal(day1(107).status, "skipped_form_camp");
  assert.equal(day1(108).status, "skipped_low_form");
  assert.ok(!day1(110) && !day1(111));
  for (const session of state.rider_training_sessions) {
    for (const key of ["progress_milli", "decline_milli"]) {
      assert.deepEqual(Object.keys(session[key]).sort(), [...stats].sort());
    }
    if (session.status !== "completed") assert.ok(Object.values(session.progress_milli).every(n => n === 0));
  }
  assert.ok(Object.values(day1(100).progress_milli).every(n => n > 0));
  assert.ok(day1(100).rating_changes.mountain > 0);
  assert.equal(day1(105).progress_milli.sprint, 0);
  assert.ok(Object.values(day1(102).decline_milli).every(n => n > 0));
  assert.ok(Object.values(day1(103).decline_milli).every(n => n === 0));
  assert.ok(day1(102).rating_changes.prologue < 0);
  assert.ok(day1(104).decline_milli.mountain < day1(102).decline_milli.mountain);
  assert.ok(day1(108).decline_milli.mountain > 0);
  assert.deepEqual(state.daily_reward_active_effects.map(r => [r.consumed_day_number, r.status]), [
    [1, "consumed"], [2, "consumed"], [null, "active"],
  ]);
  const totals = await calls();
  assert.deepEqual(totals, {
    reward: 14 * repetitions, center: 14 * repetitions, staff: 14 * repetitions,
    rider: 14 * repetitions, decline: 20 * repetitions, specialization: 14 * 13,
  });
  assert.deepEqual(await settle(), { processed_sessions: 0, completed_sessions: 0, current_day_number: 2 });
  assert.deepEqual(await snapshot(), state, "retry changed saved values");
  assert.deepEqual(await calls(), totals, "retry repeated a calculation");
  await db.exec("rollback");
  return { state, totals };
}

try {
  await setup();
  const before = await attrs();
  const originalBody = await definition();
  assert.ok(!originalBody.includes("v_session_reward_factor"));
  const baseline = [await simulate(6, 13), await simulate(7, 13)];
  assert.ok(baseline[0].state.rider_training_sessions[0].progress_milli.mountain > baseline[1].state.rider_training_sessions[0].progress_milli.mountain);
  await db.exec(trainingPatch);
  const changed = await definition();
  assert.ok(changed.includes("v_session_reward_factor"));
  await db.exec(trainingPatch);
  assert.equal(await definition(), changed, "migration is not idempotent");
  assert.deepEqual(await attrs(), before, "grants, security or settings changed");
  for (const year of [6, 7]) {
    const after = await simulate(year, 1);
    assert.deepEqual(after.state, baseline[year - 6].state, "training results differ");
    console.log(JSON.stringify({ year, equal: true, stats: stats.length, sessions: after.state.rider_training_sessions.length,
      before: baseline[year - 6].totals, after: after.totals, retry: "unchanged" }));
  }
} finally {
  await db.close();
}
