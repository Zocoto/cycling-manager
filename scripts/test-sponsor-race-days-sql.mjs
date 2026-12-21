import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";

// In-memory PostgreSQL only. No external connection, credentials or application client.

const modulePath = process.argv[2] ?? "C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js";
if (!isAbsolute(modulePath) || !modulePath.replaceAll("\\", "/").endsWith("/@electric-sql/pglite/dist/index.js")) {
  throw Error("An isolated local PGlite module is required.");
}
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const sql = name => readFileSync(`supabase/migrations/${name}.sql`, "utf8").replaceAll("\r\n", "\n");
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
async function value(statement, params = []) {
  const { rows } = await db.query(`select ${statement} as result`, params);
  return rows[0].result;
}
function fragment(source, start, end = "$$;") {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `Missing SQL block ${start}`);
  return source.slice(from, to + end.length);
}
const team = id(13), director = id(12), season = id(7), annual = id(22);
const day = n => id(500 + n);
const edition = (n, year = 7) => id(year * 100 + n);
const normalized = (offer, year) => value("private.normalize_new_annual_sponsor_portfolio($1,$2)", [offer, id(year)]);
const plans = offer => value(`(select jsonb_agg(to_jsonb(o) order by display_order)
  from sponsor_objectives o where sponsor_offer_id=$1)`, [offer]);
const mainDays = (teamId = team) => value("private.principal_sponsor_race_days($1,$2)", [teamId, season]);
const checkSecondary = (editions, teamId = team, year = 7) =>
  value("private.assert_secondary_sponsor_race_days($1,$2,$3::uuid[])", [teamId, id(year), editions]);
const overlap = /jours de course distincts/i;
const notReady = /sponsor principal ne sont pas encore disponibles/i;

async function installBaseline() {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema private; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select '${id(99)}'::uuid $$;
    create table seasons(id uuid primary key, game_year int, status text);
    create table countries(id uuid primary key, iso_alpha2 text);
    create table sponsors(id uuid primary key, name text, country_id uuid, status text default 'active');
    create table sporting_directors(id uuid primary key, auth_user_id uuid, status text, reputation_points int);
    create table team_manager_assignments(team_id uuid,sporting_director_id uuid,role text,status text);
    create table sponsor_offers(id uuid primary key default gen_random_uuid(),sponsor_id uuid,season_id uuid,sporting_director_id uuid,
      continuing_contract_id uuid,title text,description text,budget_per_season numeric,base_budget_per_season numeric,
      negotiation_budget_ceiling numeric,objective_difficulty text,currency_code text,contract_duration_seasons int,
      available_from timestamptz,available_until timestamptz,status text,generation_version int,unique(continuing_contract_id,season_id));
    create table team_sponsor_contracts(id uuid primary key,team_id uuid,status text,role text,sponsor_id uuid,
      start_season_id uuid,end_season_id uuid,objective_season_id uuid,sponsor_offer_id uuid,contract_duration_seasons int,
      budget_per_season numeric,currency_code text,pending_sponsor_offer_id uuid,satisfaction_score int);
    create table sponsor_objectives(id uuid primary key default gen_random_uuid(),sponsor_offer_id uuid,season_id uuid,
      name text,description text,objective_type text,priority text,evaluation_timing text,evaluation_day_number int,status text,
      display_order int,renewal_bonus_percent numeric,satisfaction_points int,is_provisional boolean,target_details jsonb,
      created_at timestamptz default now(),unique(sponsor_offer_id,display_order));
    create table race_categories(id uuid primary key,code text);
    create table races(id uuid primary key,country_id uuid,slug text,status text,competition_type text);
    create table race_editions(id uuid primary key,race_id uuid,season_id uuid,race_category_id uuid,
      display_name text,status text,registration_policy text,minimum_reputation int);
    create table stages(race_edition_id uuid,season_day_id uuid,status text);
    create table race_result_objectives(objective_id uuid primary key,race_edition_id uuid,stage_id uuid,target_scope text,
      achievement_type text,target_rank int,required_count int);
    create table objective_progress(sponsor_objective_id uuid,details jsonb);
    create table private.sponsor_objective_ambition_plans(sponsor_offer_id uuid,objective_difficulty text,objectives jsonb);
    create table secondary_sponsor_catalog(id uuid primary key,source_sponsor_id uuid,country_id uuid,available_for_offers boolean);
    create table secondary_sponsor_offers(id uuid primary key,team_id uuid,target_season_id uuid,secondary_sponsor_id uuid,
      sporting_director_id uuid,status text,generation_version int);
    create table secondary_sponsor_objectives(offer_id uuid,race_edition_id uuid,objective_kind text default 'race_result',status text default 'draft');
    create table rider_contracts(team_id uuid,rider_id uuid,start_season_id uuid,end_season_id uuid,status text);
    create table riders(id uuid,country_id uuid,status text);
    -- Keep the actual public RPCs. Stub only unrelated accounting and persistence.
    create function private.secondary_sponsor_primary_country(uuid,uuid) returns uuid language sql as $$ select '${id(10)}'::uuid $$;
    create function private.secondary_sponsor_primary_budget(uuid,uuid) returns numeric language sql as $$ select 100000 $$;
    create function private.replace_secondary_sponsor_offers_budgeted(uuid,uuid,uuid,jsonb,int) returns boolean language sql as $$ select true $$;
    create function private.sign_secondary_sponsor_offer_budgeted(uuid) returns uuid language sql as $$ select $1 $$;
  `);
  await db.exec(fragment(sql("20260911160000_ensure_annual_sponsor_objective_rollover"),
    "create or replace function public.prepare_annual_sponsor_objective_offers("));
  await db.exec(sql("20261121201037_consistent_new_sponsor_objective_portfolios"));
  await db.exec(fragment(sql("20261128220000_add_sponsor_visibility_objectives"), "do $visibility_portfolios$", "$visibility_portfolios$;"));
  const library = sql("20261127180000_use_canonical_secondary_sponsor_library");
  await db.exec(fragment(library, "create function private.secondary_sponsor_primary_source("));
  await db.exec(fragment(library, "create or replace function public.get_secondary_sponsor_offer_context("));
  const pricing = sql("20261128213500_varied_secondary_sponsor_rewards");
  for (const rpc of ["replace_secondary_sponsor_offers", "sign_secondary_sponsor_offer"]) {
    await db.exec(fragment(pricing, `create or replace function public.${rpc}(`));
  }
}

async function seed() {
  await db.exec(`
    insert into seasons values('${id(6)}',6,'active'),('${season}',7,'planned');
    insert into countries values('${id(10)}','FR');
    insert into sponsors(id,name,country_id) values('${id(11)}','Sponsor','${id(10)}');
    insert into sporting_directors values('${director}','${id(99)}','active',3500);
    insert into team_manager_assignments values('${team}','${director}','general_manager','active');
    insert into sponsor_offers(id,sponsor_id,season_id,sporting_director_id,status,objective_difficulty,continuing_contract_id) values
      ('${id(20)}','${id(11)}','${id(6)}','${director}','accepted','balanced',null),
      ('${annual}','${id(11)}','${season}','${director}','accepted','balanced','${id(30)}');
    insert into team_sponsor_contracts values
      ('${id(30)}','${team}','active','principal','${id(11)}','${id(6)}','${season}','${id(6)}','${id(20)}',2,100000,'EUR','${annual}',43);
    insert into race_categories values('${id(19)}','national');
  `);
  // 1 + 2 collide, 3 is a tour with a double stage, 4 hits its last stage,
  // 5 is cancelled, 6 undated, 7 only has a cancelled stage on day 1.
  const calendar = [[1], [1], [2,2,3], [3], [4], [], [5,-1], [6], [7,7,8], [8], [9], [-10]];
  for (const [i, days] of calendar.entries()) {
    const n = i + 1;
    await db.query("insert into races values($1,$2,$3,'active','standard')",[id(100+n),id(10),`race-${n}`]);
    for (const year of [6,7]) {
      await db.query("insert into race_editions values($1,$2,$3,$4,$5,$6,'open',0)",[
        edition(n,year),id(100+n),id(year),id(19),`Race ${n}`,n === 5 ? "cancelled" : "scheduled",
      ]);
      for (const d of days) await db.query("insert into stages values($1,$2,$3)",
        [edition(n,year),day(Math.abs(d)+(year===6 ? 100 : 0)),d<0 ? "cancelled" : "scheduled"]);
    }
  }
  for (const [offer,year] of [[id(20),6],[annual,7]]) {
    const targets = [
      ...[1,2,3,4,5,6,7].map(n=>({ kind:"race_result",raceId:id(100+n),raceEditionId:edition(n,year),
        achievementType:"top_n",targetRank:n===2 || n===3 ? 1 : 10,requiredCount:1 })),
      {kind:"uci_ranking",rankingScope:"teams",targetRank:20},
      {kind:"race_visibility",metric:"classic_breakaways",minimumCount:2},
      {kind:"homegrown_roster",minimumPercentage:10},
    ];
    for (const [i,target] of targets.entries()) {
      await db.query(`insert into sponsor_objectives(sponsor_offer_id,season_id,name,description,objective_type,priority,
        evaluation_timing,status,display_order,renewal_bonus_percent,satisfaction_points,is_provisional,target_details)
        values($1,$2,$3,'Test',$4,'standard','season_end','draft',$5,0,10,true,$6)`,
        [offer,id(year),`Goal ${i+1}`,target.kind,i+1,JSON.stringify({...target,generationVersion:13,
          objectiveDifficulty:"balanced",sportingPhilosophy:"grand_tour_general"})]);
    }
  }
}


async function sandbox(run) {
  await db.exec("begin");
  try { return await run(); }
  finally { await db.exec("rollback"); }
}

async function testAnnual() {
  const original6 = await plans(id(20)), original7 = await plans(annual);
  const oldResult = await sandbox(async () => {
    await normalized(id(20), 6);
    return plans(id(20));
  });
  const oldContext = await value("public.get_secondary_sponsor_offer_context($1,$2)", [team, id(6)]);
  await db.exec(sql("20261221091000_unique_sponsor_race_days"));
  assert.deepEqual(await plans(id(20)), original6, "no backfill of S6");
  assert.deepEqual(await plans(annual), original7, "no backfill of existing S7 proposals");
  assert.deepEqual(await value("public.get_secondary_sponsor_offer_context($1,$2)", [team, id(6)]), oldContext);
  await normalized(id(20), 6);
  assert.deepEqual(await plans(id(20)), oldResult, "S6 behaves exactly as before");
  assert.equal(oldResult.filter(o => o.objective_type === "race_result").length, 7);

  for (const status of ["open", "accepted", "withdrawn"]) {
    await sandbox(async () => {
      await db.query("insert into secondary_sponsor_offers(id,team_id,target_season_id,status) values($1,$2,$3,$4)",
        [id(80),team,season,status]);
      await db.query("insert into secondary_sponsor_objectives(offer_id,race_edition_id) values($1,$2)",[id(80),edition(7)]);
      await normalized(annual, 7);
      assert.equal((await plans(annual))[6].objective_type === "race_result", status === "withdrawn",
        `secondary ${status} reservations`);
    });
  }

  await normalized(annual, 7);
  const rows = await plans(annual);
  assert.equal(rows.length, 10);
  assert.equal(rows.reduce((total,row) => total + row.satisfaction_points, 0), 100);
  assert.ok(rows.every(o => o.satisfaction_points > 0 && o.status === "draft" && o.is_provisional));
  assert.deepEqual(rows.filter(o => o.objective_type === "race_result").map(o => o.target_details.raceEditionId),
    [edition(2),edition(3),edition(7)], "keep the more valuable classic and tour, ignore cancelled stages");
  for (const i of [0,3,4,5]) {
    assert.notEqual(rows[i].objective_type, "race_result");
    assert.equal(rows[i].target_details.raceId, undefined);
    assert.equal(rows[i].target_details.raceEditionId, undefined);
  }

  // Exercise the real renewal entry point with no pre-generated S7 rows.
  await sandbox(async () => {
    await db.query("delete from sponsor_objectives where sponsor_offer_id=$1", [annual]);
    assert.equal(await value("public.prepare_annual_sponsor_objective_offers($1)", [season]), 1);
    assert.deepEqual((await plans(annual)).map(r => r.objective_type), rows.map(r => r.objective_type));
    assert.deepEqual(await value("(select array_agg(race_edition_id order by race_edition_id) from race_result_objectives)"),
      [edition(2),edition(3),edition(7)]);
  });
  assert.deepEqual(await plans(id(20)),oldResult);
}

async function testPrincipal() {
  const days = [1,2,3,5].map(day);
  assert.deepEqual(await mainDays(), days, "the current S6 agreement must resolve its S7 renewal");
  assert.equal(await mainDays(id(888)), null);
  const context = teamId => value("public.get_secondary_sponsor_offer_context($1,$2)", [teamId, season]);
  assert.equal((await context(id(888))).principal_race_day_ids, null);
  await sandbox(async () => {
    await db.query("update sponsor_offers set continuing_contract_id=null where id=$1",[annual]);
    await db.query(`update team_sponsor_contracts set sponsor_offer_id=$1, start_season_id=$2,
      objective_season_id=$2, status='planned', pending_sponsor_offer_id=null where team_id=$3`,[annual,season,team]);
    assert.deepEqual(await mainDays(), days, "a newly signed principal uses the direct offer");
    await db.query(`update sponsor_objectives set objective_type='season_wins', target_details='{"kind":"season_wins"}'
      where sponsor_offer_id=$1 and objective_type='race_result'`,[annual]);
    assert.deepEqual(await mainDays(), [], "a complete portfolio with no races is ready");
    await db.query("delete from sponsor_objectives where sponsor_offer_id=$1 and display_order=10",[annual]);
    assert.equal(await mainDays(), null);
    await assert.rejects(checkSecondary([edition(9)]), notReady);
  });
  const archived = await plans(annual);
  Object.assign(archived[6].target_details, {raceId:id(108),raceEditionId:edition(8)});
  await db.query("insert into private.sponsor_objective_ambition_plans values($1,'ambitious',$2::jsonb)",
    [annual,JSON.stringify(archived)]);
  assert.deepEqual(await mainDays(), [...days,day(6)]);
  assert.deepEqual((await context(team)).principal_race_day_ids, [...days,day(6)]);
}

async function testSecondary() {
  await checkSecondary([edition(1,6),edition(2,6)],team,6);
  await checkSecondary([edition(9),edition(11)]); // double stage on day 7 is legal
  await assert.rejects(checkSecondary([edition(9)],id(888)),notReady);
  for (const n of [1,4,5,6,8,12]) await assert.rejects(checkSecondary([edition(n)]), overlap);
  await assert.rejects(checkSecondary([edition(9,6)]),overlap);
  await assert.rejects(checkSecondary([edition(9),edition(10)]),overlap);

  for (const number of [1,2,3]) {
    await db.query("insert into sponsors(id,name,country_id) values($1,$2,$3)", [id(50+number),`Brand ${number}`,id(10)]);
    await db.query("insert into secondary_sponsor_catalog values($1,$2,$3,true)", [id(60+number),id(50+number),id(10)]);
  }
  const proposals = [1,2,3].map(n => ({
    secondary_sponsor_id:id(60+n),
    objectives:[
      {objective_kind:"race_result",race_edition_id:edition(9),cash_reward:1000*n},
      {objective_kind:"roster_nationality",cash_reward:1000},
    ],
  }));
  const replace = () => value("public.replace_secondary_sponsor_offers($1,$2,$3,$4::jsonb,4)",
    [director,team,season,JSON.stringify(proposals)]);
  assert.equal(await replace(),true,"alternative offers may reuse the same day");
  proposals[2].objectives[0].race_edition_id = edition(8);
  await assert.rejects(replace(),overlap);
  proposals[2].objectives[0].race_edition_id = edition(9);
  proposals[2].objectives.push({objective_kind:"race_result",race_edition_id:edition(10),cash_reward:50});
  await assert.rejects(replace(),overlap);

  const offer = id(90);
  await db.query("insert into secondary_sponsor_offers values($1,$2,$3,$4,$5,'open',4)",[offer,team,season,id(61),director]);
  const sign = () => value("public.sign_secondary_sponsor_offer($1)",[offer]);
  await db.query("insert into secondary_sponsor_objectives(offer_id,race_edition_id) values($1,$2)",[offer,edition(9)]);
  assert.equal(await sign(), offer);
  await db.query("insert into secondary_sponsor_objectives(offer_id,race_edition_id) values($1,$2)",[offer,edition(10)]);
  await assert.rejects(sign(),overlap);
  await db.query("update secondary_sponsor_objectives set race_edition_id=$1 where race_edition_id=$2",[edition(1),edition(10)]);
  await assert.rejects(sign(),overlap);
}

try {
  await installBaseline();
  await seed();
  await testAnnual();
  await testPrincipal();
  await testSecondary();
  console.log("OK — S6 preserved, S7 annual renewals, principal days, archived ambitions and secondary offers");
} catch (error) {
  console.error(error.message, error.where ?? "", error.stack);
  process.exitCode = 1;
} finally {
  await db.close();
}
