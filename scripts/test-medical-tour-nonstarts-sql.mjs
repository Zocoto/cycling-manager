// Isolated PostgreSQL fixtures only. No Supabase connection or live mutation.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const { PGlite } = await import(pathToFileURL(
  process.argv[2] ?? 'C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js',
).href);
const db = new PGlite();
const migration = readFileSync(new URL(
  '../supabase/migrations/20261206093000_record_medical_nonstarts_after_finished_stages.sql',
  import.meta.url,
), 'utf8');
const ids = {
  season: 'a626036c-b5c7-4d5e-be10-9d4b748e6c25',
  edition: 'cba5513f-c5b8-4aa3-bad8-a9668aad1795',
  first: '2338a94a-70f7-4214-b3db-8ccde8be9303',
  second: 'fd8b49b1-f048-46a3-a838-86f75de6902e',
  abdul: '0978861d-fda7-4e6b-a042-d3d39f6d7caa',
  roshan: 'c9a44ff6-4e4d-4cd2-a54e-249a1af501ea',
  abdulInjury: '0a1682dc-f5a0-45d7-b5a9-2361da4d4b89',
  roshanInjury: 'fe311864-e194-44a8-aa91-061c98751de4',
  abdulRoster: '92026b7e-f6b3-4f9e-841c-5d9b8732dae7',
  roshanRoster: 'd280d6a1-e2c9-4db8-bd1f-50608eb5254c',
  abdulResult: '276eef49-6386-4db8-a7e3-12bc0b86d3f9',
  roshanResult: '694291c9-96e8-4ab8-87f7-f548957da11d',
};
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const tables = [
  'seasons', 'race_editions', 'stages', 'official_stage_simulations',
  'rider_injuries', 'race_registrations', 'race_rosters', 'stage_results',
  'stage_rider_unavailabilities', 'riders', 'rider_contracts', 'team_seasons',
  'team_finance_transactions',
];
const rows = async sql => (await db.query(sql)).rows;
const snapshot = async () => {
  const result = {};
  for (const table of tables) {
    result[table] = (await rows(`select to_jsonb(row) as data from public.${table} as row order by to_jsonb(row)::text`))
      .map(row => row.data);
  }
  return result;
};
let checks = 0;
const check = (actual, expected, label) => { assert.deepEqual(actual, expected, label); checks++; };

async function fixture() {
  await db.exec(`
    truncate ${tables.map(table => `public.${table}`).join(', ')};
    insert into public.seasons values ('${ids.season}',6,'active'),('${id(1)}',5,'completed');
    insert into public.race_editions values ('${ids.edition}','${ids.season}'),('${id(2)}','${id(1)}');
    insert into public.stages values
      ('${ids.first}','${ids.edition}',1,'2026-12-05T13:00Z','completed','{"sentinel":"source"}'),
      ('${ids.second}','${ids.edition}',2,'2026-12-05T17:00Z','completed','{"sentinel":"locked"}'),
      ('${id(3)}','${ids.edition}',3,'2026-12-06T13:00Z','planned','{"sentinel":"future"}'),
      ('${id(4)}','${id(2)}',1,'2026-11-06T13:00Z','completed','{"sentinel":"historical"}');
    insert into public.official_stage_simulations values (
      '${ids.second}','${ids.edition}','unchanged-engine',
      '{"riders":[{"id":"${ids.abdul}"},{"id":"${ids.roshan}"},{"id":"${id(5)}"}],"unavailableRiderIds":["${ids.abdul}","${ids.roshan}"],"sentinel":"immutable-input"}',
      '{"results":[{"riderId":"${id(5)}","status":"finished","rank":1}],"sentinel":"immutable-scenario"}',
      '2026-12-05T16:59:48.877458Z'
    );
    insert into public.rider_injuries values
      ('${ids.abdulInjury}','${ids.abdul}','${ids.first}','2026-12-05T13:29:19.437Z','2026-12-06T13:29:19.437Z',null,'active',24,'{"care":"preserve"}'),
      ('${ids.roshanInjury}','${ids.roshan}','${ids.first}','2026-12-05T13:29:19.270Z','2026-12-05T20:20:11.023057Z','2026-12-05T20:20:11.023057Z','recovered',48,'{"consumedItem":"preserve"}');
    insert into public.race_registrations values ('${id(6)}','${ids.edition}','${id(7)}','accepted');
    insert into public.race_rosters values
      ('${ids.abdulRoster}','${id(6)}','${ids.abdul}','confirmed',91),
      ('${ids.roshanRoster}','${id(6)}','${ids.roshan}','confirmed',89.35),
      ('${id(8)}','${id(6)}','${id(5)}','confirmed',95);
    insert into public.stage_results values
      ('${ids.abdulResult}','${ids.first}','${ids.abdulRoster}','finished','${ids.abdulInjury}',90,15000000,'{"keep":"Abdul"}'),
      ('${ids.roshanResult}','${ids.first}','${ids.roshanRoster}','finished','${ids.roshanInjury}',67,14878000,'{"keep":"Roshan"}'),
      ('${id(9)}','${ids.second}','${id(8)}','finished',null,1,14500000,'{"keep":"winner"}');
    insert into public.stage_rider_unavailabilities values
      ('${ids.first}','${ids.edition}','${ids.abdul}','injury','finished','${ids.abdulInjury}','2026-12-05T13:29:20.199843Z'),
      ('${ids.first}','${ids.edition}','${ids.roshan}','injury','finished','${ids.roshanInjury}','2026-12-05T13:29:20.199843Z'),
      ('${ids.first}','${ids.edition}','${id(10)}','did_not_finish','did_not_finish',null,'2000-01-01Z'),
      ('${id(4)}','${id(2)}','${id(11)}','injury','finished',null,'2000-01-01Z'),
      ('${ids.first}','${ids.edition}','${id(12)}','injury','finished',null,'2000-01-01Z');
    insert into public.riders values
      ('${ids.abdul}',80,91,75,'{"training":0.72}'),
      ('${ids.roshan}',147,89.35,97,'{"training":0.91}');
    insert into public.rider_contracts values
      ('${id(13)}','${ids.abdul}','${id(14)}',21000,'active'),
      ('${id(15)}','${ids.roshan}','${id(16)}',58000,'active');
    insert into public.team_seasons values ('${id(7)}',765432.10);
    insert into public.team_finance_transactions values ('${id(17)}','${id(7)}',-500,'posted','Unchanged medical charge');
  `);
}

async function rejectUnchanged(label, setup, pattern) {
  await fixture();
  await db.exec(setup);
  const before = await snapshot();
  try {
    await assert.rejects(() => db.exec(migration), pattern, label);
    checks++;
  } finally {
    await db.exec('rollback');
  }
  check(await snapshot(), before, `${label}: failed repair does not alter any row`);
}

try {
  await db.exec(`
    create table public.seasons(id uuid primary key,game_year integer,status text);
    create table public.race_editions(id uuid primary key,season_id uuid);
    create table public.stages(id uuid primary key,race_edition_id uuid,stage_number integer,departure_at timestamptz,status text,sentinel jsonb);
    create table public.official_stage_simulations(stage_id uuid primary key,race_edition_id uuid,engine_version text,input_data jsonb,simulation_data jsonb,created_at timestamptz);
    create table public.rider_injuries(id uuid primary key,rider_id uuid,source_stage_id uuid,started_at timestamptz,expected_recovery_at timestamptz,recovered_at timestamptz,status text,recovery_hours integer,sentinel jsonb);
    create table public.race_registrations(id uuid primary key,race_edition_id uuid,team_season_id uuid,status text);
    create table public.race_rosters(id uuid primary key,race_registration_id uuid,rider_id uuid,status text,starting_form numeric);
    create table public.stage_results(id uuid primary key,stage_id uuid,race_roster_id uuid,status text,injury_id uuid,rank integer,elapsed_time_ms bigint,sentinel jsonb);
    create table public.stage_rider_unavailabilities(stage_id uuid,race_edition_id uuid,rider_id uuid,reason text,result_status text,injury_id uuid,created_at timestamptz default now(),primary key(stage_id,rider_id));
    create table public.riders(id uuid primary key,career_race_days integer,form numeric,morale numeric,ratings jsonb);
    create table public.rider_contracts(id uuid primary key,rider_id uuid,team_id uuid,salary numeric,status text);
    create table public.team_seasons(id uuid primary key,cash_balance numeric);
    create table public.team_finance_transactions(id uuid primary key,team_season_id uuid,amount numeric,status text,description text);
  `);

  await fixture();
  const before = await snapshot();
  await db.exec(migration);
  const after = await snapshot();
  for (const table of tables.filter(table => table !== 'stage_rider_unavailabilities')) {
    check(after[table], before[table], `${table} is preserved, including results, medical care, contracts and finances`);
  }
  for (const [rider, injury] of [[ids.abdul, ids.abdulInjury], [ids.roshan, ids.roshanInjury]]) {
    check(after.stage_rider_unavailabilities.some(row => row.stage_id === ids.first && row.rider_id === rider), false,
      'The finished source stage is no longer a permanent exit');
    const recorded = after.stage_rider_unavailabilities.find(row => row.stage_id === ids.second && row.rider_id === rider);
    check({ ...recorded, created_at: undefined }, {
      stage_id: ids.second, race_edition_id: ids.edition, rider_id: rider, reason: 'injury',
      result_status: 'did_not_start', injury_id: injury, created_at: undefined,
    }, 'The medically justified missed departure remains a permanent non-start');
  }
  check(after.stage_rider_unavailabilities.filter(row => ![ids.abdul, ids.roshan].includes(row.rider_id)),
    before.stage_rider_unavailabilities.filter(row => ![ids.abdul, ids.roshan].includes(row.rider_id)),
    'Other riders, real abandonments and previous-season ledger history stay intact');
  await db.exec(migration);
  check(await snapshot(), after, 'A complete replay is a strict no-op, including timestamps');

  await fixture();
  await db.exec(`insert into public.stage_rider_unavailabilities values
    ('${ids.second}','${ids.edition}','${ids.roshan}','injury','did_not_start','${ids.roshanInjury}','2000-01-01Z');`);
  await db.exec(migration);
  check((await rows(`select created_at from public.stage_rider_unavailabilities where stage_id='${ids.second}' and rider_id='${ids.roshan}'`))[0].created_at,
    new Date('2000-01-01Z'), 'An already recorded matching non-start keeps its timestamp');

  const rejected = [
    ['wrong season', `update public.seasons set game_year=5 where id='${ids.season}'`, /edition changed/],
    ['wrong edition', `update public.race_editions set season_id='${id(1)}' where id='${ids.edition}'`, /edition changed/],
    ['unfinished source', `update public.stages set status='planned' where id='${ids.first}'`, /source stage changed/],
    ['changed next departure', `update public.stages set departure_at='2026-12-05T19:00Z' where id='${ids.second}'`, /non-start stage changed/],
    ['unfinished next stage', `update public.stages set status='planned' where id='${ids.second}'`, /non-start stage changed/],
    ['missing locked scenario', 'delete from public.official_stage_simulations', /locked stage evidence/],
    ['malformed locked evidence', `update public.official_stage_simulations set input_data='{}'`, /locked stage evidence/],
    ['real source abandonment', `update public.stage_rider_unavailabilities set result_status='did_not_finish' where rider_id='${ids.roshan}'`, /finisher ledger changed/],
    ['source result changed', `update public.stage_results set status='did_not_finish' where id='${ids.roshanResult}'`, /official finish/],
    ['source owner changed', `update public.race_rosters set rider_id='${id(99)}' where id='${ids.roshanRoster}'`, /official finish/],
    ['source injury changed', `update public.rider_injuries set rider_id='${id(99)}' where id='${ids.roshanInjury}'`, /not injured/],
    ['healed before departure', `update public.rider_injuries set recovered_at='2026-12-05T16:00Z' where id='${ids.roshanInjury}'`, /not injured/],
    ['healed exactly at departure', `update public.rider_injuries set recovered_at='2026-12-05T17:00Z' where id='${ids.roshanInjury}'`, /not injured/],
    ['estimate ends at departure', `update public.rider_injuries set expected_recovery_at='2026-12-05T17:00Z' where id='${ids.roshanInjury}'`, /not injured/],
    ['injury starts after departure', `update public.rider_injuries set started_at='2026-12-05T18:00Z' where id='${ids.roshanInjury}'`, /not injured/],
    ['not listed unavailable', `update public.official_stage_simulations set input_data=jsonb_set(input_data,'{unavailableRiderIds}','["${ids.abdul}"]')`, /non-start evidence changed/],
    ['not in registered input', `update public.official_stage_simulations set input_data=jsonb_set(input_data,'{riders}','[{"id":"${ids.abdul}"}]')`, /non-start evidence changed/],
    ['appears in official finish', `update public.official_stage_simulations set simulation_data=jsonb_set(simulation_data,'{results}','[{"riderId":"${ids.roshan}","status":"finished"}]')`, /non-start evidence changed/],
    ['existing second-stage result', `insert into public.stage_results values('${id(18)}','${ids.second}','${ids.roshanRoster}','did_not_start',null,null,null,'{}')`, /non-start evidence changed/],
    ['existing different sporting exit', `insert into public.stage_rider_unavailabilities values('${ids.second}','${ids.edition}','${ids.roshan}','did_not_finish','did_not_finish',null,'2000-01-01Z')`, /must not be overwritten/],
    ['missing reviewed source ledger', `delete from public.stage_rider_unavailabilities where stage_id='${ids.first}' and rider_id='${ids.roshan}'`, /finisher ledger changed/],
  ];
  for (const test of rejected) await rejectUnchanged(...test);

  console.log(`Medical tour non-start repair: ${checks} isolated PostgreSQL checks passed.`);
} finally {
  await db.close();
}
