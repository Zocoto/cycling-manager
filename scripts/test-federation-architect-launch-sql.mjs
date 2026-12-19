import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

assert.ok(process.env.PGLITE_MODULE, "Set PGLITE_MODULE to an installed PGlite module");
const { PGlite } = await import(pathToFileURL(resolve(process.env.PGLITE_MODULE)).href);
const db = new PGlite();
const migrations = new URL("../supabase/migrations/", import.meta.url);
const readMigration = async (file) => (await readFile(new URL(file, migrations), "utf8")).replaceAll("\r\n", "\n");
function existingFunction(source, functionName) {
  const start = source.search(new RegExp(`create (?:or replace )?function public\\.${functionName}\\(`));
  const end = source.indexOf("\n$$;", start);
  assert.ok(start >= 0 && end > start, `Could not locate ${functionName}`);
  return source.slice(start, end + 4);
}

const oldSavings = await readMigration("20261114120000_apply_precise_federation_architect_savings.sql");
const oldGovernance = await readMigration("20260904130000_expand_federation_program.sql");
const durations = await readMigration("20260907130000_rebalance_infrastructure_construction_durations.sql");
const launch = await readMigration("20261219110000_assign_architect_at_federation_construction_launch.sql");

try {
  await db.exec(`
    create schema private;
    create schema auth;
    create role anon;
    create role authenticated;
    create role service_role;
    create table seasons(id uuid primary key default gen_random_uuid(),game_year int,status text,current_day_number int,starts_on date);
    create table staff_members(id uuid primary key default gen_random_uuid(),role text);
    create table staff_contracts(id uuid primary key default gen_random_uuid(),staff_member_id uuid,team_id uuid,status text);
    create table countries(id uuid primary key default gen_random_uuid(),iso_alpha2 text);
    create table national_federation_terms(country_id uuid,start_game_year int,end_game_year int,governance_mode text,president_director_id uuid);
    create table national_federation_accounts(id uuid primary key default gen_random_uuid(),country_id uuid,season_id uuid,balance numeric,updated_at timestamptz,reserved numeric);
    create table national_federation_infrastructures(country_id uuid,infrastructure_code text,level int);
    create table national_federation_infrastructure_projects(id uuid primary key default gen_random_uuid(),country_id uuid,
      started_season_id uuid,infrastructure_code text,target_level int,priority text,base_cost numeric,final_cost numeric,
      base_duration_days int,final_duration_days int,final_duration_minutes int,starts_game_day_index int,completes_game_day_index int,
      completes_at timestamptz,started_by_director_id uuid,status text default 'active',created_at timestamptz default now(),updated_at timestamptz);
    create table national_federation_project_architects(id uuid primary key default gen_random_uuid(),project_id uuid,
      staff_contract_id uuid,team_id uuid,added_by_director_id uuid,cost_refund numeric default 0,saved_days int default 0,
      saved_minutes int,created_at timestamptz default now(),unique(project_id,staff_contract_id),unique(project_id,team_id));
    create table infrastructure_projects(architect_contract_id uuid,status text);
    create table national_federation_transactions(account_id uuid,team_id uuid,day_number int,amount numeric,category text,
      description text,source_reference text unique,metadata jsonb);
    create table national_federation_journal_entries(country_id uuid,season_id uuid,day_number int,category text,
      title text,detail text,source_reference text unique);
    create table fixture_identity(country_id uuid,sporting_director_id uuid,team_id uuid,team_name text);
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('fixture.uid',true),'')::uuid $$;
    create function public.get_current_federation_identity(text) returns setof fixture_identity language sql as $$
      select f.* from public.fixture_identity f join public.countries c on c.id=f.country_id
      where c.iso_alpha2=$1 and f.sporting_director_id=auth.uid()
    $$;
    create function public.initialize_due_national_federation_accounts() returns void language plpgsql as $$ begin return; end $$;
    create function public.settle_due_national_federation_infrastructure_projects() returns void language plpgsql as $$ begin return; end $$;
    create function private.game_season_day_base(integer) returns integer language sql as $$ select $1 * 35 $$;
    create function private.get_national_federation_reserved_hosting_amount(uuid,uuid) returns numeric language sql as $$
      select reserved from public.national_federation_accounts where country_id=$1 and season_id=$2
    $$;
    create function private.reserve_funds_guard() returns trigger language plpgsql as $$
    begin if new.balance < old.reserved then raise exception 'Reserved balance crossed'; end if; return new; end $$;
    create trigger reserve_funds_guard before update of balance on national_federation_accounts for each row execute function private.reserve_funds_guard();
  `);
  await db.exec(existingFunction(durations, "get_federation_infrastructure_base_duration_days"));
  await db.exec(existingFunction(oldSavings, "apply_federation_architect_savings")
    .replace("v_season.game_year * 28", "private.game_season_day_base(v_season.game_year)")
    .replace("season.game_year * 28", "private.game_season_day_base(season.game_year)"));
  for (const name of ["recalculate_national_federation_project", "contribute_architect_to_federation_project"]) {
    await db.exec(existingFunction(oldSavings, name));
  }
  for (const name of ["update_national_federation_project_priority", "release_federation_architect_on_contract_end"]) {
    await db.exec(existingFunction(oldGovernance, name));
  }
  await db.exec(`create trigger release_federation_architect_after_contract_end after update of status on staff_contracts
    for each row execute function public.release_federation_architect_on_contract_end();`);
  await db.exec(launch);

  const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
  const { id: country } = await one("insert into countries(iso_alpha2) values ('FR') returning id");
  const { id: season } = await one(`insert into seasons(game_year,status,current_day_number,starts_on)
    values (7,'active',1,(now() at time zone 'Europe/Paris')::date) returning id`);
  const { sporting_director_id: president, team_id: team } = await one(`insert into fixture_identity values ($1,gen_random_uuid(),gen_random_uuid(),'President') returning *`, [country]);
  const { sporting_director_id: member, team_id: otherTeam } = await one(`insert into fixture_identity values ($1,gen_random_uuid(),gen_random_uuid(),'Membre') returning *`, [country]);
  await db.query(`insert into national_federation_terms values ($1,7,7,'elected',$2)`, [country, president]);
  await db.query(`insert into national_federation_accounts(country_id,season_id,balance,reserved) values ($1,$2,875000,11000)`, [country, season]);
  const signIn = (id) => db.query("select set_config('fixture.uid',$1,false)", [id]);
  const staff = async (teamId) => (await one(`with member as (insert into staff_members(role) values('architect') returning id)
    insert into staff_contracts(staff_member_id,team_id,status) select id,$1,'active' from member returning id`, [teamId])).id;
  const architect = await staff(team);
  const otherArchitect = await staff(otherTeam);
  const start = (priority, id) => id === undefined
    ? one(`select public.start_national_federation_infrastructure_project('FR','national_detection_network',$1) as id`, [priority])
    : one(`select public.start_national_federation_infrastructure_project('FR','national_detection_network',$1,$2) as id`, [priority,id]);
  const balance = async () => Number((await one("select balance from national_federation_accounts")).balance);
  const progress = (id) => one("select * from national_federation_infrastructure_projects where id=$1", [id]);
  const finish = (id) => db.query("update national_federation_infrastructure_projects set status='completed' where id=$1", [id]);

  await signIn(member);
  await assert.rejects(start("cost", otherArchitect), /président élu/);
  await signIn(president);
  await assert.rejects(start("cost"), /insuffisante/);
  await assert.rejects(start("balanced", architect), /insuffisante/);
  await assert.rejects(start("cost", otherArchitect), /staff actif/);
  await db.query("insert into infrastructure_projects values ($1,'active')", [architect]);
  await assert.rejects(start("cost", architect), /déjà sur un chantier/);
  await db.exec("delete from infrastructure_projects");
  assert.equal(await balance(), 875000);

  const { id: first } = await start("cost", architect);
  assert.equal(await balance(), 11000);
  const firstProject = await progress(first);
  assert.equal(Number(firstProject.base_cost), 900000);
  assert.equal(Number(firstProject.final_cost), 864000);
  assert.equal(firstProject.final_duration_minutes, 10080);
  const spend = (await db.query("select amount,category from national_federation_transactions")).rows;
  assert.deepEqual(spend, [{ amount: "-864000.00", category: "infrastructure" }]);
  assert.equal(Number((await one("select cost_refund from national_federation_project_architects")).cost_refund), 36000);
  await assert.rejects(start("cost"), /déjà en cours/);
  await assert.rejects(db.query(`select public.update_national_federation_project_priority('FR',$1,'balanced')`, [first]), /trésorerie/);
  assert.equal((await progress(first)).priority, "cost");
  await db.query("update staff_contracts set status='expired' where id=$1", [architect]);
  assert.equal(await balance(), 11000);
  assert.equal((await one("select count(*)::int as n from national_federation_project_architects")).n, 0);
  assert.equal(Number((await progress(first)).final_cost), 864000);
  await finish(first);
  await assert.rejects(start("cost", architect), /staff actif/);

  await db.exec("update national_federation_accounts set balance=893000");
  const secondArchitect = await staff(team);
  const { id: second } = await start("balanced", secondArchitect);
  assert.equal(await balance(), 11000);
  assert.equal(Number((await progress(second)).final_cost), 882000);
  assert.equal((await progress(second)).final_duration_minutes, 9778);
  const ledgerCount = (await one("select count(*)::int as n from national_federation_transactions")).n;
  await signIn(member);
  await db.query(`select public.contribute_architect_to_federation_project($1,$2)`, [second, otherArchitect]);
  assert.equal(Number((await progress(second)).final_cost), 864000);
  assert.equal(await balance(), 29000);
  assert.equal((await one("select count(*)::int as n from national_federation_transactions")).n, ledgerCount + 1);
  await finish(second);

  await signIn(president);
  await db.exec("update national_federation_accounts set balance=911000");
  const { id: regular } = await start("balanced");
  assert.equal(Number((await progress(regular)).final_cost), 900000);
  assert.equal((await progress(regular)).final_duration_minutes, 10080);
  assert.equal(await balance(), 11000);
  console.log("Fed architect launch: net debit, reserved balance, exact durations, club occupancy, staff expiry, late contribution and legacy calls passed.");
} finally {
  await db.close();
}
