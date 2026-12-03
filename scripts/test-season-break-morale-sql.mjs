// Isolated PostgreSQL only. Pass the path to the PGlite module as the first argument.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const { PGlite } = await import(pathToFileURL(process.argv[2]).href);
const db = new PGlite();
const id = (number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const migration = (name) => readFile(`supabase/migrations/${name}.sql`, "utf8");
const recovery = "public.apply_season_break_recovery(uuid,uuid)";

try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table seasons (id uuid primary key, game_year integer);
    create table season_days (id uuid primary key, season_id uuid, day_number integer);
    create table rider_season_ratings (rider_id uuid, season_id uuid, primary key (rider_id, season_id));
    create table rider_condition_states (
      rider_id uuid, season_day_id uuid, form numeric default 75, fatigue numeric default 0,
      morale numeric(5,2) not null default 60 check (morale between 0 and 100),
      source text default 'initialization', updated_at timestamptz default now(),
      primary key (rider_id, season_day_id)
    );
    create table rider_injuries (rider_id uuid, status text, recovered_at timestamptz, updated_at timestamptz);
    create table rider_morale_events (
      rider_id uuid, season_day_id uuid, source_type text, source_reference text,
      requested_delta numeric, applied_delta numeric, morale_before numeric,
      morale_after numeric, description text, unique (rider_id, source_type, source_reference),
      constraint rider_morale_events_source_allowed check (source_type in ('manual_adjustment', 'academy_promotion'))
    );
  `);
  const moraleSql = await migration("20260927233500_reapply_persistent_rider_morale");
  await db.exec(moraleSql.slice(
    moraleSql.indexOf("create or replace function public.inherit_persistent_rider_morale"),
    moraleSql.indexOf("create table public.rider_morale_events"),
  ));
  const originalRecovery = await migration("20260814080000_repair_season_break_health_state");
  await db.exec(originalRecovery.slice(originalRecovery.indexOf("create or replace function"), originalRecovery.indexOf("$$;") + 3));
  await db.exec(`revoke all on function ${recovery} from public, anon, authenticated;
    grant execute on function ${recovery} to service_role;`);

  await db.exec(`
    insert into seasons values ('${id(50)}',5), ('${id(60)}',6);
    insert into season_days values
      ('${id(527)}','${id(50)}',27),('${id(528)}','${id(50)}',28),
      ('${id(601)}','${id(60)}',1),('${id(602)}','${id(60)}',2);
    insert into rider_season_ratings select rider_id,'${id(60)}'
    from (values ('${id(1)}'::uuid),('${id(2)}'),('${id(3)}'),('${id(4)}'),('${id(5)}')) as eligible(rider_id);
    insert into rider_condition_states (rider_id, season_day_id, form, fatigue, morale, source) values
      ('${id(1)}','${id(527)}',30,20,20,'race'),('${id(1)}','${id(528)}',40,50,65.25,'race'),
      ('${id(2)}','${id(528)}',78,30,96.5,'race'),('${id(3)}','${id(528)}',100,0,100,'race'),
      ('${id(4)}','${id(601)}',75,0,83,'academy_promotion'),('${id(6)}','${id(528)}',50,10,50,'race');
    update rider_condition_states set morale=65.25 where rider_id='${id(1)}' and season_day_id='${id(528)}';
    insert into rider_injuries (rider_id,status) values ('${id(1)}','active'),('${id(6)}','active');
  `);

  const change = await migration("20261203200000_recover_rider_morale_during_season_break");
  await db.exec(change);
  const settle = async () => (await db.query("select apply_season_break_recovery($1,$2) as result", [id(50), id(60)])).rows[0].result;
  assert.deepEqual(await settle(), { recoveredRiderCount: 5, healedInjuryCount: 1 });
  const opening = async () => (await db.query(`select morale::float8,form::float8,fatigue::float8
    from rider_condition_states where season_day_id=$1 order by rider_id`, [id(601)])).rows;
  assert.deepEqual(await opening(), [
    { morale: 75.25, form: 70, fatigue: 0 },
    { morale: 100, form: 89, fatigue: 0 },
    { morale: 100, form: 100, fatigue: 0 },
    { morale: 93, form: 87.5, fatigue: 0 },
    { morale: 70, form: 87.5, fatigue: 0 },
  ]);
  const events = async () => (await db.query(`select requested_delta::float8,applied_delta::float8
    from rider_morale_events where source_type='season_break' and source_reference=$1 order by rider_id`, [id(60)])).rows;
  const firstEvents = await events();
  assert.deepEqual(firstEvents.map(row => row.applied_delta), [10, 3.5, 0, 10, 10]);
  assert(firstEvents.every(row => row.requested_delta === 10));
  assert.deepEqual((await db.query("select status from rider_injuries order by rider_id")).rows,
    [{ status: "recovered" }, { status: "active" }]);

  await db.exec(change);
  await db.query("update rider_condition_states set morale=95 where rider_id=$1 and season_day_id=$2", [id(3), id(601)]);
  assert.deepEqual(await settle(), { recoveredRiderCount: 5, healedInjuryCount: 0 });
  assert.deepEqual((await opening()).map(row => row.morale), [75.25, 100, 95, 93, 70]);
  assert.deepEqual(await events(), firstEvents);
  const nextDay = await db.query("insert into rider_condition_states (rider_id,season_day_id) values ($1,$2) returning morale::float8", [id(1), id(602)]);
  assert.deepEqual(nextDay.rows, [{ morale: 75.25 }]);
  const privileges = await db.query(`select has_function_privilege('service_role','${recovery}','execute') as job,
    has_function_privilege('authenticated','${recovery}','execute') as player`);
  assert.deepEqual(privileges.rows, [{ job: true, player: false }]);
  console.log("PASS: capped opening morale, promotion, new riders, traceability, replay, health and permissions");
} finally {
  await db.close();
}
