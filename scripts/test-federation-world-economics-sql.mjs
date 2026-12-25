import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// In-memory only. FEDERATION_WORKSHOP_PGLITE_MODULE may point to a shared PGlite installation.
const modulePath = process.env.FEDERATION_WORKSHOP_PGLITE_MODULE;
const { PGlite } = await import(modulePath ? pathToFileURL(modulePath).href : "@electric-sql/pglite");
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
    create table races(id uuid primary key, country_id uuid, status text, competition_type text, is_grand_tour bool, is_monument bool,slug text,race_format text default 'one_day');
    create table race_editions(id uuid primary key default gen_random_uuid(),race_id uuid,season_id uuid,race_category_id uuid,
      display_name text,status text,edition_number integer default 1,minimum_reputation integer default 100,
      registration_policy text default 'open',field_limit integer default 30,unique(race_id,season_id));
    create table season_days(id uuid primary key,season_id uuid,day_number integer,calendar_date date);
    create table stages(id uuid primary key default gen_random_uuid(),race_edition_id uuid,stage_number int,status text,
      season_day_id uuid,day_slot text default 'early',departure_at timestamptz default now(),name text,stage_type text,
      distance_km numeric,profile_type text,unique(race_edition_id,stage_number));
    create table race_registrations(id uuid primary key,race_edition_id uuid,team_season_id uuid,status text,detection_team_number int);
    create table race_rosters(id uuid primary key,race_registration_id uuid,rider_id uuid,status text);
    create table stage_results(stage_id uuid,race_roster_id uuid,status text,primary key(stage_id,race_roster_id));
    create table national_federation_race_projects(id uuid default gen_random_uuid(),race_id uuid,activation_game_year int,status text,
      race_category_id uuid,category_code text check(category_code in ('regional','national','continental')),
      annual_maintenance_cost numeric,updated_at timestamptz);
    create table national_federation_race_changes(race_id uuid,season_id uuid,target_game_year int,status text,action text,
      source_category text,target_category text,target_season_id uuid,country_id uuid,stage_count int);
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
    insert into seasons values ('${id(6)}',6,'completed',28),('${id(7)}',7,'active',1),('${id(8)}',8,'planned',1),('${id(9)}',9,'planned',1);
    insert into season_days select gen_random_uuid(),id,2,current_date+30*(game_year-7) from seasons;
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

  // Keep the real edition/stage cloning and activation trigger, omitting route segments and the voting UI.
  const calendar = definition("20260722220000_compact_stage_races_into_half_days","public.provision_season_race_calendar");
  const second = calendar.indexOf("  with source_contexts as (", calendar.indexOf("  with source_contexts as (") + 1);
  assert.ok(second > 0);
  await db.exec(calendar.slice(0, second) + "end; $$;");
  const changes = sql("20261225121000_manage_federation_races");
  const start = changes.indexOf("-- Regeneration can copy");
  assert.ok(start > 0);
  await db.exec("begin;\n" + changes.slice(start));
  const tiers = "20261225130000_federation_race_creation_tiers";
  await db.exec(definition(tiers, "private.federation_race_tier_requirements"));
  await db.exec(definition(tiers, "private.assert_federation_race_creation_tier"));
  await db.exec(sql("20261225130500_federation_world_renewal_economics"));

  // Deliberately mix entries from both ledgers for one beneficiary. Eligibility
  // to propose a promotion is tested separately in the race changes suite.
  await race(101, "continental", 1, 120, 16);
  await race(201, "world", 2, 160, 20);
  await race(202, "world", 1, 10, 4);
  await race(203, "world", 1, 10, 4);
  await db.exec(`
    update stages set season_day_id=(select id from season_days where season_id='${id(7)}');
    update race_editions set field_limit=22,minimum_reputation=220,registration_policy='invitation'
      where race_id='${id(202)}';
    insert into national_federation_race_projects(race_id,activation_game_year,status,category_code,annual_maintenance_cost)
      values ('${id(101)}',6,'active','continental',80000);
    insert into national_federation_race_changes values
      ('${id(101)}','${id(7)}',8,'approved','promote','continental','world','${id(8)}','${id(1)}',1),
      ('${id(201)}','${id(6)}',7,'approved','promote','continental','world','${id(7)}','${id(1)}',2),
      ('${id(203)}','${id(6)}',7,'rejected','promote','continental','world','${id(7)}','${id(1)}',1);
  `);
  assert.equal((await economics(101)).maintenance_cost, 80000);
  const promoted = await economics(201);
  assert.equal(promoted.maintenance_cost, 320000);
  assert.equal(promoted.starter_target, 160);
  assert.equal(promoted.country_target, 20);
  assert.equal(promoted.gross_revenue, 336000);
  assert.equal(promoted.net_return, 16000);
  assert.equal(await economics(202), undefined);
  assert.equal(await economics(203), undefined);
  assert.equal(await row("select * from private.federation_race_quote('world',1,'{}')"), undefined);
  await assert.rejects(db.exec(`
    select private.assert_federation_race_creation_tier('world','{"officeLevel":5,"liveRenown":1000}')
  `), /création directe/);

  // Rebuild both seasons from the pre-promotion template, including S+2.
  const admission = (race, year) => row(`
    select cat.code,e.field_limit,e.minimum_reputation,e.registration_policy
    from race_editions e join race_categories cat on cat.id=e.race_category_id
    where e.race_id=$1 and e.season_id=$2`, [id(race),id(year)]);
  for (const year of [8, 9]) {
    await db.query("select provision_season_race_calendar($1,$2)", [id(7),id(year)]);
    assert.deepEqual(await admission(101, year), {
      code: "world", field_limit: 24, minimum_reputation: 200, registration_policy: "open",
    });
    assert.deepEqual(await admission(202, year), await admission(202, 7));
    assert.equal((await economics(101, year)).maintenance_cost, 160000);
    assert.equal((await economics(201, year)).maintenance_cost, 320000);
    assert.equal(await economics(202, year), undefined);
  }
  assert.equal((await admission(101, 7)).code, "continental");

  await db.exec(`
    update seasons set status='completed' where game_year=7;
    update seasons set status='active' where game_year=8;
    select public.initialize_due_national_federation_accounts();
  `);
  assert.deepEqual(await row("select category_code,annual_maintenance_cost::int from national_federation_race_projects"),
    { category_code: "continental", annual_maintenance_cost: 80000 });
  const result = await opening(8);
  assert.equal(result.metadata.managedRaceCount, 2);
  assert.equal(result.metadata.managedRaceStarters, 280);
  assert.equal(result.metadata.managedRaceNet, 20000);
  assert.equal(result.metadata.completedRaceDays, 2);
  assert.equal(result.metadata.averageStarters, 10);
  assert.equal(result.metadata.raceRevenue, 12000);
  const ledger = await row(`select
      count(*) filter(where source_reference like 'federation-race-economics:%')::int as entries,
      sum(amount) filter(where source_reference like '%:organization-office-race-revenue')::int as bonus
    from national_federation_transactions where account_id=$1`, [result.id]);
  assert.deepEqual(ledger, { entries: 2, bonus: 1000 });
  await db.exec("select public.initialize_due_national_federation_accounts()");
  assert.deepEqual(await opening(8), result);

  // A promoted event without enough riders must also be charged on renewal,
  // and cannot generate a second Office reward via historical race days.
  await db.exec(`
    update race_editions set status='completed' where season_id='${id(8)}' and race_id='${id(101)}';
    update stages set status='completed' where race_edition_id=(
      select id from race_editions where season_id='${id(8)}' and race_id='${id(101)}'
    );
    update seasons set status='completed' where game_year=8;
    update seasons set status='active' where game_year=9;
    select public.initialize_due_national_federation_accounts();
  `);
  const renewal = await opening(9);
  assert.equal(renewal.metadata.managedRaceCount, 1);
  assert.equal(renewal.metadata.managedRaceNet, -160000);
  assert.equal(renewal.metadata.completedRaceDays, 0);
  assert.equal(renewal.metadata.raceRevenue, 0);
  console.log("OK — World promotion, S+1 and S+2 cloning, separate accounts, historic World races, Office, replay");
} finally {
  await db.close();
}
