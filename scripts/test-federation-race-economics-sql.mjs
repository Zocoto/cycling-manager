import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const modulePath = process.env.FEDERATION_WORKSHOP_PGLITE_MODULE ??
  "C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js";
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const sql = (name) => readFileSync(`supabase/migrations/${name}.sql`, "utf8").replace(/\r\n/g, "\n");
const definition = (migration, name) => {
  const script = sql(migration);
  const start = script.indexOf(`create or replace function ${name}(`);
  assert.ok(start >= 0, name);
  return script.slice(start, script.indexOf("\n$$;", start) + 4);
};
const treasury = "20261005100000_reward_federation_sporting_rank_from_s4";
const office = "20260909150000_activate_race_organization_office";
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const row = async (statement, args = []) => (await db.query(statement, args)).rows[0];
const economics = (n, year = 7) => row(
  "select * from public.get_federation_race_economics($1,$2) where race_id=$3", [id(1), id(year), id(n)],
);
const opening = (year) => row(`
  select a.id, a.balance::int, a.opening_balance::int, t.metadata
  from national_federation_accounts a join national_federation_transactions t on t.account_id=a.id
  where a.country_id=$1 and a.season_id=$2 and t.category='opening_grant'`, [id(1), id(year)]);
const race = async (n, category, stages, starters, countries, {
  year = 7, host = 1, status = "completed", grandTour = false, monument = false, type = "standard",
} = {}) => {
  await db.exec(`
    insert into races values ('${id(n)}', '${id(host)}', 'active', '${type}', ${grandTour}, ${monument});
    insert into race_editions select '${id(n)}', '${id(n)}', '${id(year)}', id, 'Course ${n}', '${status}'
      from race_categories where code = '${category}';
    insert into stages select gen_random_uuid(), '${id(n)}', i,
      case when '${status}'='running' and i=${stages} then 'planned' else 'completed' end
      from generate_series(1,${stages}) as i;
    insert into race_registrations select gen_random_uuid(), '${id(n)}', ts.id, 'accepted', null
      from team_seasons ts where ts.season_id='${id(year)}' and ts.status='completed'
      order by ts.registration_country_id limit ${countries};
    insert into race_rosters
      select gen_random_uuid(), reg.id, gen_random_uuid(), 'confirmed'
      from (select id, row_number() over () - 1 as slot from race_registrations where race_edition_id='${id(n)}') reg
      join generate_series(1,${starters}) as i on mod(i-1,${countries})=reg.slot;
    insert into stage_results select s.id, r.id, 'finished' from race_rosters r
      join race_registrations reg on reg.id=r.race_registration_id
      join stages s on s.race_edition_id=reg.race_edition_id
      where s.race_edition_id='${id(n)}' and s.status='completed';
  `);
};

try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema private;
    create table seasons(id uuid primary key, game_year int, status text, current_day_number int);
    create table countries(id uuid primary key, iso_alpha2 text, is_active bool);
    create table teams(id uuid primary key, status text);
    create table team_seasons(id uuid primary key, season_id uuid, team_id uuid, registration_country_id uuid, status text);
    create table team_manager_assignments(sporting_director_id uuid, team_id uuid, role text, status text);
    create table sporting_directors(id uuid primary key, status text);
    create table race_categories(id uuid primary key default gen_random_uuid(), code text);
    create table races(id uuid primary key, country_id uuid, status text, competition_type text, is_grand_tour bool, is_monument bool);
    create table race_editions(id uuid primary key,race_id uuid,season_id uuid,race_category_id uuid,display_name text,status text);
    create table stages(id uuid primary key,race_edition_id uuid,stage_number int,status text,unique(race_edition_id,stage_number));
    create table race_registrations(id uuid primary key,race_edition_id uuid,team_season_id uuid,status text,detection_team_number int);
    create table race_rosters(id uuid primary key,race_registration_id uuid,rider_id uuid,status text);
    create table stage_results(stage_id uuid,race_roster_id uuid,status text,primary key(stage_id,race_roster_id));
    create table national_federation_race_projects(id uuid default gen_random_uuid(),race_id uuid,activation_game_year int,status text);
    create table national_federation_race_changes(race_id uuid,season_id uuid,target_game_year int,status text,action text);
    create table national_federation_infrastructures(country_id uuid, infrastructure_code text, level int);
    create table national_federation_infrastructure_specializations(country_id uuid,infrastructure_code text,active_specialization_code text);
    create table national_federation_accounts(id uuid primary key default gen_random_uuid(),country_id uuid,season_id uuid,
      opening_balance numeric,balance numeric check(balance>=0),source_game_year int,uci_rank int,nations_cup_division int,
      updated_at timestamptz,unique(country_id,season_id));
    create table national_federation_transactions(id uuid primary key default gen_random_uuid(),account_id uuid,
      day_number int,amount numeric check(amount<>0),category text,description text not null,source_reference text unique,metadata jsonb);
    create table national_federation_journal_entries(country_id uuid,season_id uuid,day_number int,category text,title text,detail text,source_reference text unique);
    create table national_federation_nations_cup_assignments(country_id uuid,season_id uuid,division int);
    create function public.get_national_championship_country_rankings(uuid)
      returns table(country_id uuid,uci_points int) language sql as $$select null::uuid,0 where false$$;
    create function public.seed_nations_cup_assignments_for_season(uuid) returns void language sql as $$select$$;
    create function private.get_national_federation_reserved_hosting_amount(uuid,uuid) returns numeric
      language sql as $$select case when $1='${id(2)}' then 15000 else 0 end$$;
    ${definition(treasury, "public.get_national_federation_ranking_bonus")}
    ${definition(treasury, "public.initialize_due_national_federation_accounts")}
    ${definition(office, "public.get_national_federation_race_organization_effects")}
    ${definition(office, "public.credit_federation_office_race_revenue_bonus")}
    create trigger credit_federation_office_race_revenue_bonus after insert on national_federation_accounts
      for each row execute function public.credit_federation_office_race_revenue_bonus();
    ${definition("20260914100000_rebuild_federation_race_workflow", "public.settle_due_national_federation_race_maintenance")}
    ${definition("20261225120500_federation_course_creation_capacity", "private.federation_race_quote")}
    insert into seasons values ('${id(6)}',6,'completed',28),('${id(7)}',7,'active',1),('${id(8)}',8,'planned',1);
    insert into countries values ('${id(1)}','MA',true);
    insert into teams values ('${id(1)}','active');
    insert into sporting_directors values ('${id(1)}','active');
    insert into team_manager_assignments values ('${id(1)}','${id(1)}','general_manager','active');
    insert into team_seasons select gen_random_uuid(),id,'${id(1)}','${id(1)}','active' from seasons;
    insert into team_seasons select gen_random_uuid(),s.id,gen_random_uuid(),gen_random_uuid(),'completed'
      from seasons s cross join generate_series(1,32);
    insert into national_federation_nations_cup_assignments select '${id(1)}',id,4 from seasons;
    insert into national_federation_infrastructures values ('${id(1)}','race_organization_office',1);
    insert into race_categories(code) values ('regional'),('national'),('continental'),('local'),('world');
  `);
  await db.exec(sql("20261225122000_federation_race_economics"));
  assert.deepEqual(await row(`select
    has_function_privilege('authenticated','public.get_federation_race_economics(uuid,uuid)','execute') as member,
    has_function_privilege('service_role','public.get_federation_race_economics(uuid,uuid)','execute') as service,
    has_function_privilege('service_role','private.settle_federation_race_economics(uuid)','execute') as settle`),
  { member: false, service: true, settle: false });

  // S6 still funds S7 through the existing grant only.
  await race(100, "continental", 3, 127, 20, { year: 6 });
  await race(99, "regional", 1, 18, 4, { year: 6 });
  await db.exec(`
    update races set status='discontinued' where id in ('${id(100)}','${id(99)}');
    insert into national_federation_race_changes values ('${id(100)}','${id(6)}',7,'approved','retire');
  `);
  const preview = await economics(100, 6);
  assert.equal(preview.is_preview, true);
  assert.equal(preview.net_return, 41000);
  await db.exec("select public.initialize_due_national_federation_accounts()");
  const old = await opening(7);
  assert.equal(old.metadata.completedRaceDays, 3);
  assert.equal(old.metadata.averageStarters, 127);
  assert.equal(old.metadata.raceRevenue, 44000);
  assert.equal((await row(`select amount::int from national_federation_transactions
    where account_id=$1 and source_reference like '%:organization-office-race-revenue'`, [old.id])).amount, 2000);
  assert.equal(old.metadata.managedRaceNet, undefined);
  assert.equal(old.balance, old.opening_balance);

  await race(101, "continental", 3, 127, 20);
  await race(102, "regional", 1, 18, 4);
  await race(103, "national", 1, 6, 1);
  await race(104, "regional", 2, 14, 2, { status: "running" });
  await race(105, "regional", 1, 18, 4, { status: "cancelled" });
  await race(106, "local", 1, 10, 4);
  await race(107, "world", 1, 10, 4);
  await race(108, "continental", 1, 10, 4, { grandTour: true });
  await race(109, "national", 1, 10, 4, { monument: true });
  await race(110, "regional", 1, 10, 4, { type: "international" });
  await race(111, "continental", 8, 200, 30);
  await db.exec(`
    update races set status='discontinued' where id='${id(101)}';
    insert into national_federation_race_projects(race_id,activation_game_year,status)
      values ('${id(102)}',7,'active'), ('${id(103)}',6,'active');
    -- DNF, later roster withdrawal, DNS, a duplicate rider, detection teams, E2-only entry.
    update stage_results set status='did_not_finish' where stage_id=(
      select id from stages where race_edition_id='${id(103)}');
    update race_rosters set status='withdrawn' where race_registration_id in (
      select id from race_registrations where race_edition_id='${id(103)}');
    insert into race_registrations select '${id(301)}','${id(103)}',id,'accepted',1 from team_seasons
      where season_id='${id(7)}' and status='completed' order by registration_country_id desc limit 1;
    insert into race_rosters values ('${id(302)}','${id(301)}',gen_random_uuid(),'confirmed');
    insert into race_rosters select '${id(303)}',race_registration_id,rider_id,'confirmed' from race_rosters
      where status='withdrawn' limit 1;
    insert into race_rosters select '${id(304)}',race_registration_id,gen_random_uuid(),'confirmed' from race_rosters
      where status='withdrawn' limit 1;
    insert into stage_results select s.id,r.id,case when r.id='${id(304)}' then 'did_not_start' else 'finished' end
      from stages s cross join race_rosters r where s.race_edition_id='${id(103)}'
        and r.id in ('${id(302)}','${id(303)}','${id(304)}');
    insert into race_rosters select '${id(305)}',id,gen_random_uuid(),'confirmed' from race_registrations
      where race_edition_id='${id(101)}' limit 1;
    insert into stage_results select id,'${id(305)}','finished' from stages
      where race_edition_id='${id(101)}' and stage_number=2;
  `);
  const tour = await economics(101);
  assert.equal(tour.maintenance_cost, 240000);
  assert.equal(tour.starter_count, 127);
  assert.equal(tour.country_count, 20);
  assert.equal(tour.gross_revenue, 281000);
  assert.equal(tour.net_return, 41000);
  const first = await economics(102);
  assert.equal(first.first_edition_included, true);
  assert.equal(first.maintenance_cost, 0);
  assert.equal(first.net_return, 21000);
  const thin = await economics(103);
  assert.equal(thin.starter_count, 6);
  assert.equal(thin.country_count, 1);
  assert.equal(thin.maintenance_cost, 40000);
  assert.equal(thin.net_return, -37000);
  const unfinished = await economics(104);
  assert.equal(unfinished.is_completed, false);
  assert.equal(unfinished.gross_revenue, null);
  assert.equal(unfinished.net_return, null);
  assert.equal(unfinished.maintenance_cost, 40000);
  for (let n = 105; n <= 110; n++) assert.equal(await economics(n), undefined);
  assert.equal((await economics(111)).net_return, 120000);

  assert.deepEqual((await row("select public.settle_due_national_federation_race_maintenance() as m")).m,
    { paid: 0, cancelled: 0 });
  assert.deepEqual(await opening(7), old);
  await db.exec(`
    update seasons set status = case when game_year=8 then 'active' else 'completed' end;
    select public.initialize_due_national_federation_accounts();
  `);
  const current = await opening(8);
  assert.equal(current.metadata.managedRaceCount, 4);
  assert.equal(current.metadata.managedRaceStarters, 351);
  assert.equal(current.metadata.managedRaceNet, 145000);
  assert.equal(current.balance - current.opening_balance, 145000);
  assert.equal(current.metadata.completedRaceDays, 5);
  assert.equal(current.metadata.averageStarters, 10);
  assert.equal(current.metadata.raceRevenue, 29000);
  const ledger = await row(`select sum(amount)::int as balance,
      count(*) filter(where source_reference like 'federation-race-economics:%')::int as entries,
      sum(amount) filter(where source_reference like '%:organization-office-race-revenue')::int as bonus
    from national_federation_transactions where account_id=$1`, [current.id]);
  assert.deepEqual(ledger, { balance: current.balance, entries: 4, bonus: 1000 });
  await db.exec(`
    update national_federation_infrastructures set level=5;
    select public.initialize_due_national_federation_accounts();
    select private.settle_federation_race_economics('${current.id}');
    select public.settle_due_national_federation_race_maintenance();
  `);
  assert.deepEqual(await opening(8), current);

  // The host can keep a loss-making race, without invading a bid reservation.
  await race(112, "national", 1, 1, 1, { host: 2 });
  await db.exec(`
    insert into national_federation_accounts(id,country_id,season_id,source_game_year,balance,opening_balance)
      values ('${id(401)}','${id(2)}','${id(8)}',7,20000,20000);
    insert into national_federation_transactions(account_id,category,amount,metadata,description)
      values ('${id(401)}','opening_grant',20000,'{}','Test');
    select private.settle_federation_race_economics('${id(401)}');
  `);
  assert.equal((await row("select balance::int from national_federation_accounts where id=$1", [id(401)])).balance, 15000);
  assert.equal((await row("select status from races where id=$1", [id(112)])).status, "active");
  await race(113, "national", 1, 1, 1, { host: 3 });
  await db.exec(`
    insert into national_federation_accounts(id,country_id,season_id,source_game_year,balance,opening_balance)
      values ('${id(402)}','${id(3)}','${id(8)}',7,70000,10000);
    insert into national_federation_transactions(account_id,category,amount,metadata,description)
      values ('${id(402)}','opening_grant',10000,'{}','Test');
    select private.settle_federation_race_economics('${id(402)}');
  `);
  assert.equal((await row("select balance::int from national_federation_accounts where id=$1", [id(402)])).balance, 60000);
  console.log("OK — race economics, S6 preview, S7 settlement, Office, reservation, replay and legacy grants");
} finally {
  await db.close();
}
