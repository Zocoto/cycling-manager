// Isolated PostgreSQL/WASM only. Never connects to Supabase or writes production.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { tsImport } from "tsx/esm/api";

process.on("uncaughtException", error => {
  console.error(error.message, error.where ?? "", error.query?.slice(0, 450) ?? "");
  process.exitCode = 1;
});

if (!process.argv[2]) throw Error("Supply a local PGlite module path");
const { PGlite } = await import(pathToFileURL(resolve(process.argv[2])).href);
const captureDirectory = process.argv[3];
const db = new PGlite();
const { calculateNationsCupClubReward, calculateNationsCupFederationPrize } = await tsImport("../lib/game/nations-cup-rewards.ts", import.meta.url);
const { calculateInternationalChampionshipReward } = await tsImport("../lib/game/economy.ts", import.meta.url);
const read = path => readFileSync(path, "utf8").replaceAll("\r", "");
const migration = read("supabase/migrations/20261129190000_strengthen_nations_cup_rewards.sql");
const extract = (source, name) => {
  const start = source.toLowerCase().indexOf(`create function ${name.toLowerCase()}(`);
  const alternate = source.toLowerCase().indexOf(`create or replace function ${name.toLowerCase()}(`);
  const offset = start >= 0 ? start : alternate;
  assert.ok(offset >= 0, `Missing ${name}`);
  const body = source.indexOf("$$", offset);
  return source.slice(offset, source.indexOf("$$;", body + 2) + 3);
};
const baseline = read("supabase/migrations/20261121110000_settle_federation_race_club_rewards.sql");
const scaleSource = captureDirectory
  ? read(resolve(captureDirectory, "private.calculate_federation_race_club_reward_text_integer_integer_.sql"))
  : extract(baseline, "private.calculate_federation_race_club_reward");
const standingSource = captureDirectory
  ? read(resolve(captureDirectory, "get_national_federation_nations_cup_standings_uuid_.sql"))
  : extract(read("supabase/migrations/20260913143000_wire_nations_cup_movements.sql"), "public.get_national_federation_nations_cup_standings");
const category = captureDirectory
  ? read(resolve(captureDirectory, "national_federation_transactions_category_allowed.sql")).trim()
  : `CHECK (category in ('opening_grant','race_revenue','objective_bonus','donation','solidarity','infrastructure','refund','hosting','race_creation','race_maintenance','equipment','quadrennial_prize','season_carryover'))`;
let sequence = 0, checks = 0;
const id = () => `00000000-0000-4000-8000-${String(++sequence).padStart(12, "0")}`;
const query = async (sql, args = []) => (await db.query(sql, args)).rows;
const scalar = async (sql, args = []) => Object.values((await query(sql, args))[0])[0];
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks++; };
const settle = edition => scalar("select public.settle_nations_cup_federation_prizes($1)", [edition]);
const slots = ["nc-mountain", "nc-hills", "nc-sprint", "nc-cobbles", "nc-time-trial"];
const pools = [[1,null], [2,"A"], [2,"B"], [3,"A"], [3,"B"], [4,"A"], [4,"B"], [4,"C"]];

await db.exec(`set timezone='UTC';
  create schema private; create role anon; create role authenticated; create role service_role;
  create table seasons(id uuid primary key,game_year integer,status text);
  create table countries(id uuid primary key,iso_alpha2 text,name text,is_active boolean default true);
  create table fixture_uci(season_id uuid,country_id uuid,uci_points bigint);
  create function public.get_national_championship_country_rankings(uuid) returns table(country_id uuid,uci_points bigint)
    language sql stable as $$ select country_id,uci_points from public.fixture_uci where season_id=$1; $$;
  create table races(id uuid primary key,competition_type text);
  create table race_editions(id uuid primary key,race_id uuid,season_id uuid,display_name text default 'Nations Cup',status text);
  create table season_days(id uuid primary key,season_id uuid,day_number smallint);
  create table stages(id uuid primary key,race_edition_id uuid,season_day_id uuid,status text,departure_at timestamptz,stage_number smallint default 1);
  create table riders(id uuid primary key,country_id uuid);
  create table race_registrations(id uuid primary key,race_edition_id uuid);
  create table race_rosters(id uuid primary key,race_registration_id uuid,rider_id uuid);
  create table race_results(id uuid primary key,race_edition_id uuid,race_roster_id uuid,status text,final_rank integer);
  create table stage_results(stage_id uuid,race_roster_id uuid);
  create table national_federation_selection_lists(id uuid primary key,season_id uuid,country_id uuid);
  create table national_federation_selection_race_links(selection_list_id uuid primary key,race_edition_id uuid,race_registration_id uuid);
  create table national_federation_olympic_events(season_id uuid,race_edition_id uuid,time_trial_race_edition_id uuid);
  create table national_federation_nations_cup_assignments(season_id uuid,country_id uuid,division integer,group_code text,primary key(season_id,country_id));
  create table national_federation_nations_cup_heats(season_id uuid,slot_key text,pool_key text,division integer,group_code text,race_id uuid,race_edition_id uuid unique,
    primary key(season_id,slot_key,pool_key));
  create table national_federation_accounts(id uuid primary key default gen_random_uuid(),country_id uuid,season_id uuid,
    opening_balance numeric,balance numeric,source_game_year integer,uci_rank integer,nations_cup_division integer,
    carryover_balance numeric default 0,updated_at timestamptz default now(),unique(country_id,season_id));
  create table national_federation_transactions(id uuid primary key default gen_random_uuid(),account_id uuid,day_number smallint,amount numeric,
    category text,description text,source_reference text unique,metadata jsonb,created_at timestamptz default now(),
    constraint national_federation_transactions_category_allowed ${category});
  create table reward_events(id uuid primary key,source_reference text,rider_id uuid,team_season_id uuid,source_type text);
  create table team_finance_transactions(id uuid primary key,team_season_id uuid,source_reference text);
  create table fixture_beneficiaries(race_edition_id uuid,race_roster_id uuid,final_rank integer,rider_id uuid,country_id uuid,member_id uuid,owner_team_id uuid,owner_director_id uuid,team_season_id uuid);
  create function private.get_quadrennial_games_club_beneficiaries(uuid) returns table(race_roster_id uuid,final_rank integer,rider_id uuid,country_id uuid,member_id uuid,owner_team_id uuid,owner_director_id uuid,team_season_id uuid)
    language sql stable as $$ select race_roster_id,final_rank,rider_id,country_id,member_id,owner_team_id,owner_director_id,team_season_id from public.fixture_beneficiaries where race_edition_id=$1; $$;
`);
await db.exec(extract(read("supabase/migrations/20260910110000_wire_professional_nations_cup.sql"), "public.get_nations_cup_group_code"));
await db.exec(scaleSource);
await db.exec(extract(baseline, "private.get_federation_race_club_reward_rows"));
await db.exec(standingSource);
const functionOid = await scalar("select 'private.calculate_federation_race_club_reward(text,integer,integer)'::regprocedure::oid::integer");
const scaleProbe = { season: id(), race: id(), edition: id() };
await db.query("insert into seasons values($1,6,'active')", [scaleProbe.season]);
await db.query("insert into races values($1,'nations_cup')", [scaleProbe.race]);
await db.query("insert into race_editions(id,race_id,season_id,status) values($1,$2,$3,'completed')", [scaleProbe.edition, scaleProbe.race, scaleProbe.season]);
await db.query("insert into fixture_beneficiaries values($1,$2,1,$3,$4,$5,$6,$7,$8)", [scaleProbe.edition,id(),id(),id(),id(),id(),id(),id()]);
eq(await scalar("select cash_prize::integer from private.get_federation_race_club_reward_rows($1)", [scaleProbe.edition]), 12000, "Cache the original canonical club row function before replacement");
const untouchedS5 = await createCup(5);
const oldStandings = await query("select * from public.get_national_federation_nations_cup_standings($1) order by country_id",[untouchedS5.season]);
await db.exec(migration);
eq(await query("select * from public.get_national_federation_nations_cup_standings($1) order by country_id",[untouchedS5.season]),oldStandings,"Migration leaves the complete S5 sporting table unchanged");
eq(await scalar("select 'private.calculate_federation_race_club_reward(text,integer,integer)'::regprocedure::oid::integer"), functionOid, "The canonical club calculator OID is preserved");
eq(await scalar("select cash_prize::integer from private.get_federation_race_club_reward_rows($1)", [scaleProbe.edition]), 30000, "Existing canonical SQL row helper observes the new S6 rule");
eq(await scalar("select count(*)::integer from nations_cup_federation_settlements"), 0, "Installing the migration never settles or reprices a competition");
for (const year of [null,3,4,5,6,7,8,9]) for (const type of ["continental_championship","world_championship","nations_cup"]) {
  for (const rank of [null,0,-1,...Array.from({length:25},(_,i)=>i+1)]) {
    const expected = type === "nations_cup" ? calculateNationsCupClubReward(rank, year ?? undefined)
      : calculateInternationalChampionshipReward({gameYear:year ?? undefined,competitionType:type,finalRank:rank});
    const actual = (await query("select reputation_points,experience_points,cash_prize::integer,uci_points from private.calculate_federation_race_club_reward($1,$2,$3)", [type,year,rank]))[0];
    eq(actual,{reputation_points:expected.reputation,experience_points:expected.experience,cash_prize:expected.cashPrize,uci_points:expected.uciPoints},`TS/SQL club parity ${type}/S${year}/${rank}`);
  }
}
for (const division of [null,0,1,2,3,4,5]) for (const rank of [null,0,1,2,3,4,5,6,8,9,12,13,20]) for (const events of [null,0,1,3,5,6]) {
  const expected = calculateNationsCupFederationPrize({division:division ?? NaN,rank:rank ?? NaN,completedEvents:events ?? NaN});
  eq(Number(await scalar("select private.calculate_nations_cup_federation_prize($1,$2,$3)",[division,rank,events])), expected,"Federation amount parity including invalid inputs");
}

async function openAccount(cup,country,division,opening=10000) {
  const account = (await query(`insert into national_federation_accounts(country_id,season_id,opening_balance,balance,source_game_year,uci_rank,nations_cup_division)
    values($1,$2,$3,$3,$4,1,$5) returning id`,[country,cup.season,opening,cup.year-1,division]))[0].id;
  // The real initializer inserts its opening receipt after all AFTER INSERT triggers.
  await db.query(`insert into national_federation_transactions(account_id,day_number,amount,category,description,source_reference,metadata)
    values($1,1,$2,'opening_grant','Initial budget',$3,'{"commonGrant":10000}')`,[account,opening,`fixture-opening:${account}`]);
  return account;
}
async function createCup(year=6,completedProfiles=5) {
  const cup = {year,season:id(),day:id(),heats:[],countries:[],membersByPool:[],missing:null,leader:null,partial:null,absent:null};
  await db.query("insert into seasons values($1,$2,'active')",[cup.season,year]);
  await db.query("insert into season_days values($1,$2,24)",[cup.day,cup.season]);
  for (const [poolIndex,[division,group]] of pools.entries()) {
    const members=[];
    cup.membersByPool.push(members);
    const count = poolIndex===0 ? 4 : 2;
    for(let i=0;i<count;i++) {
      const country=id(); members.push(country); cup.countries.push(country);
      await db.query("insert into countries values($1,'ZZ',$2,true)",[country,`Country ${country}`]);
      await db.query("insert into fixture_uci values($1,$2,$3)",[cup.season,country,100000-poolIndex*100-i]);
      await db.query("insert into national_federation_nations_cup_assignments values($1,$2,$3,$4)",[cup.season,country,division,group]);
      if(poolIndex===0&&i===2) cup.missing=country;
      else await openAccount(cup,country,division);
      if(poolIndex===0&&i===0)cup.leader=country;
      if(poolIndex===0&&i===1)cup.partial=country;
      if(poolIndex===0&&i===3)cup.absent=country;
    }
    for(const [slotIndex,slot] of slots.entries()) {
      const heat={race:id(),edition:id(),stage:id(),poolIndex,slotIndex,slot,division,group}; cup.heats.push(heat);
      const cancelled=poolIndex===7;
      const deferred=!cancelled&&slotIndex>=completedProfiles;
      await db.query("insert into races values($1,'nations_cup')",[heat.race]);
      await db.query("insert into race_editions(id,race_id,season_id,status) values($1,$2,$3,$4)",[heat.edition,heat.race,cup.season,cancelled?'cancelled':deferred?'planned':'completed']);
      await db.query("insert into stages(id,race_edition_id,season_day_id,status,departure_at) values($1,$2,$3,$4,'2020-11-24T17:00:00Z')",[heat.stage,heat.edition,cup.day,cancelled||deferred?'planned':'completed']);
      await db.query("insert into national_federation_nations_cup_heats values($1,$2,$3,$4,$5,$6,$7)",
        [cup.season,slot,`d${division}${group?`-${group.toLowerCase()}`:''}`,division,group,heat.race,heat.edition]);
      if(!cancelled&&!deferred)await populateHeat(cup,heat);
    }
  }
  return cup;
}
async function populateHeat(cup,heat) {
  for(const [index,country] of cup.membersByPool[heat.poolIndex].entries()) {
    if(heat.poolIndex===0&&(index===3||(index===1&&heat.slotIndex>2)))continue;
    const rider=id(),roster=id(),registration=id(),selection=id();
    await db.query("insert into riders values($1,$2)",[rider,country]);
    await db.query("insert into race_registrations values($1,$2)",[registration,heat.edition]);
    await db.query("insert into race_rosters values($1,$2,$3)",[roster,registration,rider]);
    await db.query("insert into national_federation_selection_lists values($1,$2,$3)",[selection,cup.season,country]);
    await db.query("insert into national_federation_selection_race_links values($1,$2,$3)",[selection,heat.edition,registration]);
    await db.query("insert into race_results values($1,$2,$3,'classified',$4)",[id(),heat.edition,roster,index+1]);
    await db.query("insert into stage_results values($1,$2)",[heat.stage,roster]);
  }
}
const first = await createCup();
const triggerEdition=first.heats[0].edition;
const incomplete=first.heats[5];
await db.query("update race_editions set status='planned' where id=$1",[incomplete.edition]);
eq((await settle(triggerEdition)).ready,false,"One nonterminal heat prevents every federation payout");
eq(await scalar("select count(*)::integer from nations_cup_federation_settlements"),0,"Waiting creates no partial snapshot");
await db.query("update race_editions set status='completed' where id=$1",[incomplete.edition]);
const originalOpening = await query("select id,opening_balance from national_federation_accounts order by id");
const payout = await settle(triggerEdition);
eq([payout.ready,payout.pendingAccountCount],[true,1],"Empty cancelled heats do not block active countries; missing account remains pending");
eq(Number(await scalar("select amount from nations_cup_federation_prizes where season_id=$1 and country_id=$2",[first.season,first.leader])),1200000,"D1 winner receives the announced full-participation cap");
eq(Number(await scalar("select amount from nations_cup_federation_prizes where season_id=$1 and country_id=$2",[first.season,first.partial])),468000,"Three actual profiles scale the correct pool rank prize");
eq(await scalar("select count(*)::integer from nations_cup_federation_prizes where season_id=$1 and country_id=$2",[first.season,first.absent]),0,"A country without classified riders receives no prize");
eq(await query("select id,opening_balance from national_federation_accounts order by id"),originalOpening,"All opening balances and solidarity bases remain unchanged");
const snapshot = await query("select * from nations_cup_federation_prizes where season_id=$1 order by country_id",[first.season]);
eq((await settle(triggerEdition)).paidCount,0,"A second settlement never pays again");
eq(await query("select * from nations_cup_federation_prizes where season_id=$1 order by country_id",[first.season]),snapshot,"Existing financial snapshots are immutable on retries");
await db.exec(`create function private.fixture_objective_bonus() returns trigger language plpgsql as $$
  begin update national_federation_accounts set opening_balance=opening_balance+123,balance=balance+123 where id=new.id;return new;end;$$;
  create trigger credit_fixture_objectives after insert on national_federation_accounts for each row execute function private.fixture_objective_bonus();`);
const pendingAmount=Number(await scalar("select amount from nations_cup_federation_prizes where season_id=$1 and country_id=$2",[first.season,first.missing]));
const lateAccount=await openAccount(first,first.missing,1);
eq((await query("select balance::integer,opening_balance::integer from national_federation_accounts where id=$1",[lateAccount]))[0],
  {balance:10000+123+pendingAmount,opening_balance:10123},"A later account opening automatically claims its frozen prize and preserves additive objective bonuses");
eq((await settle(triggerEdition)).pendingAccountCount,0,"No pending account remains after automatic claim");
await db.exec("drop trigger credit_fixture_objectives on national_federation_accounts;drop function private.fixture_objective_bonus();");

const historical=await createCup(5);
const beforeHistorical=await query("select * from national_federation_accounts where season_id=$1 order by id",[historical.season]);
eq((await settle(historical.heats[0].edition)).eligible,false,"S5 cannot claim the new money");
eq(await query("select * from national_federation_accounts where season_id=$1 order by id",[historical.season]),beforeHistorical,"Historical balances remain byte-for-byte unchanged");
const olympic=await createCup(8);
eq((await settle(olympic.heats[0].edition)).eligible,false,"Olympic years retain their separate prize mechanism");

const naturalized=await createCup(7,3);
const beforeNature=await query("select country_id,points,events_count,division_rank,group_rank from public.get_national_federation_nations_cup_standings($1) where country_id=any($2) order by country_id",[naturalized.season,naturalized.countries]);
const changed=(await query("select rider.id,roster.id as roster from riders rider join race_rosters roster on roster.rider_id=rider.id join race_results rr on rr.race_roster_id=roster.id where rr.race_edition_id=$1 and rr.final_rank=1",[naturalized.heats[0].edition]))[0];
await db.query("update riders set country_id=$1 where id=$2",[naturalized.partial,changed.id]);
eq(await query("select country_id,points,events_count,division_rank,group_rank from public.get_national_federation_nations_cup_standings($1) where country_id=any($2) order by country_id",[naturalized.season,naturalized.countries]),beforeNature,"Naturalization after three profiles cannot move S6+ points or places to another nation");
eq((await query("select * from public.get_nations_cup_roster_identities($1)",[[changed.roster]]))[0],
  {id:changed.roster,rider_id:changed.id,country_id:naturalized.leader},"The batched profile identity RPC retains the represented country");
await assert.rejects(query("select * from public.get_nations_cup_roster_identities($1)",[Array(101).fill(changed.roster)]),/limited to 100/);checks++;
eq((await settle(naturalized.heats[0].edition)).ready,false,"Three completed profiles cannot pay the final prize early");
for(const heat of naturalized.heats.filter(h=>h.poolIndex!==7&&h.slotIndex>=3)) {
  await populateHeat(naturalized,heat);
  await db.query("update stages set status='completed' where id=$1",[heat.stage]);
  await db.query("update race_editions set status='completed' where id=$1",[heat.edition]);
}
eq((await settle(naturalized.heats[0].edition)).ready,true,"A naturalization cannot block other nations' final prizes");
eq(Number(await scalar("select amount from nations_cup_federation_prizes where season_id=$1 and country_id=$2",[naturalized.season,naturalized.leader])),1200000,"The historically represented federation keeps its final cash prize");

const legacyRider=(await query("select rider.id,roster.id as roster from riders rider join race_rosters roster on roster.rider_id=rider.id join race_results rr on rr.race_roster_id=roster.id where rr.race_edition_id=$1 and rr.final_rank=1",[historical.heats[0].edition]))[0];
const legacyPoints=Number(await scalar("select points from public.get_national_federation_nations_cup_standings($1) where country_id=$2",[historical.season,historical.leader]));
await db.query("update riders set country_id=$1 where id=$2",[historical.partial,legacyRider.id]);
eq(Number(await scalar("select points from public.get_national_federation_nations_cup_standings($1) where country_id=$2",[historical.season,historical.leader])),legacyPoints-50,"S5 retains its existing identity semantics; history is not rewritten");
eq(await query("select * from public.get_nations_cup_roster_identities($1)",[[legacyRider.roster]]),[],"The new identity RPC does not alter historic S5 reads");

const bad=await createCup(7);
const badRider=(await query("select rider.id from riders rider join race_rosters r on r.rider_id=rider.id join race_results rr on rr.race_roster_id=r.id where rr.race_edition_id=$1 limit 1",[bad.heats[0].edition]))[0].id;
const wrongPool=await scalar("select country_id from riders where id=$1",[badRider]);
await db.query("update national_federation_nations_cup_assignments set division=2,group_code='A' where season_id=$1 and country_id=$2",[bad.season,wrongPool]);
await assert.rejects(settle(bad.heats[0].edition),/selection country is inconsistent/);checks++;
eq(await scalar("select count(*)::integer from nations_cup_federation_settlements where season_id=$1",[bad.season]),0,"An inconsistent represented nation cannot create a financial snapshot");
await db.query("update national_federation_nations_cup_assignments set division=1,group_code=null where season_id=$1 and country_id=$2",[bad.season,wrongPool]);
await db.exec(`create function private.fixture_payment_failure() returns trigger language plpgsql as $$
  begin if new.category='nations_cup_prize' and new.metadata->>'countryId'='${bad.partial}' then raise exception 'fixture payment failed';end if;return new;end;$$;
  create trigger fixture_payment_failure before insert on national_federation_transactions for each row execute function private.fixture_payment_failure();`);
const atomicBefore=await query("select id,balance from national_federation_accounts where season_id=$1 order by id",[bad.season]);
await assert.rejects(settle(bad.heats[0].edition),/fixture payment failed/);checks++;
eq(await query("select id,balance from national_federation_accounts where season_id=$1 order by id",[bad.season]),atomicBefore,"A failed transaction rolls back every balance change");
eq(await scalar("select count(*)::integer from nations_cup_federation_settlements where season_id=$1",[bad.season]),0,"A failed payment rolls back the final snapshot too");
await db.exec("drop trigger fixture_payment_failure on national_federation_transactions;drop function private.fixture_payment_failure();");
eq((await settle(bad.heats[0].edition)).ready,true,"Failed payment is safely retryable");
eq(await scalar("select count(*)::integer from reward_events"),0,"Federation prizes do not touch club rewards, UCI points or victories");
eq(await scalar("select count(*)::integer from team_finance_transactions"),0,"Federation money does not enter a club account");

const stableBalances=await query("select * from national_federation_accounts order by id");
await db.exec(migration);
eq(await query("select * from national_federation_accounts order by id"),stableBalances,"Reapplying the migration never reprices or recredits an account");
eq((await settle(triggerEdition)).paidCount,0,"Reapplication keeps prior payment receipts idempotent");
eq(await scalar("select 'private.calculate_federation_race_club_reward(text,integer,integer)'::regprocedure::oid::integer"),functionOid,"Reapplication retains the original helper OID");
await db.exec(extract(read("supabase/migrations/20261108160000_carry_over_federation_balances_from_s6.sql"),"private.credit_federation_season_carryover"));
await db.exec("create trigger credit_federation_season_carryover after insert on national_federation_accounts for each row execute function private.credit_federation_season_carryover();");
const availableEndBalance=Number(await scalar("select balance from national_federation_accounts where country_id=$1 and season_id=$2",[first.leader,first.season]));
await db.query("update seasons set status='completed' where id=$1",[first.season]);
const nextSeason={year:7,season:id()};
await db.query("insert into seasons values($1,7,'active')",[nextSeason.season]);
const nextAccount=await openAccount(nextSeason,first.leader,1,20000);
eq((await query("select opening_balance::integer,balance::integer,carryover_balance::integer from national_federation_accounts where id=$1",[nextAccount]))[0],
  {opening_balance:20000,balance:20000+availableEndBalance,carryover_balance:availableEndBalance},"The actual carryover trigger carries the remaining Cup prize once without changing the new opening grant");
eq((await settle(triggerEdition)).reason,"season_not_active","A closed season cannot credit a late prize after its carryover");
for(const role of ["anon","authenticated"]) {
  eq(await scalar("select has_function_privilege($1,'public.settle_nations_cup_federation_prizes(uuid)','execute')",[role]),false,`${role} cannot pay prizes`);
  eq(await scalar("select has_function_privilege($1,'public.get_nations_cup_roster_identities(uuid[])','execute')",[role]),false,`${role} cannot read private roster identities`);
}
eq(await scalar("select has_function_privilege('service_role','public.settle_nations_cup_federation_prizes(uuid)','execute')"),true,"Only the service can call the bounded settlement RPC");
eq(await scalar("select has_function_privilege('service_role','private.claim_nations_cup_federation_prize(uuid,uuid)','execute')"),false,"The private credit path is not directly callable");
eq(await scalar("select proconfig @> array['search_path=\"\"','statement_timeout=5s','lock_timeout=500ms'] from pg_proc where oid='public.settle_nations_cup_federation_prizes(uuid)'::regprocedure"),true,"RPC keeps strict lock and execution bounds");
await db.close();
console.log(`Nations Cup S6 rewards: ${checks} isolated PostgreSQL checks passed${captureDirectory?' with captured live definitions':''}.`);
