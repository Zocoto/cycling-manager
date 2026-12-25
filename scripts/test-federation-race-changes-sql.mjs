import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { pathToFileURL } from "node:url";

// In memory only. Reuse the workshop and calendar entry points, no Supabase client.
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
const row = async (q, params = []) => (await db.query(q, params)).rows[0];
const value = async (q, params) => Object.values(await row(q, params))[0];
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const login = (n) => value("select set_config('test.director', $1, false)", [id(n)]);
const propose = (n, action) => value("select propose_national_federation_race_change('FR',$1,$2)", [id(n), action]);
const vote = (change, choice) => value("select vote_national_federation_race_change('FR',$1,$2)", [change, choice]);
const settle = () => row("select settle_due_national_federation_race_votes()");
const due = () => db.exec("update national_federation_race_changes set vote_closes_at=now()-interval '1 minute' where status='voting'");
const balance = (year = 7) => value("select balance from national_federation_accounts where season_id=$1", [id(year)]);
const read = (n, team = 101) => row(
  "select * from get_federation_race_promotion_options($1,$2,$3) where race_id=$4", [id(1), id(7), id(team), id(n)],
);
const edition = (n, year = 8) => row(`select cat.code, e.status, e.minimum_reputation, e.field_limit,
  e.registration_policy from race_editions e join race_categories cat on cat.id=e.race_category_id
  where e.race_id=$1 and e.season_id=$2`, [id(n), id(year)]);
const provision = (year) => value("select provision_season_race_calendar($1,$2)", [id(7),id(year)]);
const setupRace = async (n, code, count = 1, state = "completed", special = "standard") => {
  await db.exec(`
    insert into races values ('${id(n)}','${id(1)}','Race ${n}','active','${special}',false,false,'r${n}','one_day');
    insert into race_editions (id,race_id,season_id,race_category_id,edition_number,status,display_name,
      minimum_reputation,registration_policy,field_limit)
    select '${id(n)}','${id(n)}','${id(7)}',cat.id,1,'${state}','Race ${n}',0,'open',16
      from race_categories cat where cat.code='${code}';
    insert into stages(race_edition_id,stage_number,season_day_id,day_slot,status,departure_at)
    select '${id(n)}',g,'${id(77)}','early','completed',now()-interval '2 days' from generate_series(1,${count}) g;
  `);
};
const future = (n) => value("select id from race_editions where race_id=$1 and season_id=$2", [id(n), id(8)]);
const register = async (n) => db.query("insert into race_registrations values ($1)", [await future(n)]);

try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema private; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.director',true)::uuid $$;
    create table seasons(id uuid primary key, game_year integer, status text, current_day_number integer, ends_on date);
    create table countries(id uuid primary key,iso_alpha2 text);
    create table teams(id uuid primary key);
    create table sporting_directors(id uuid primary key);
    create table team_seasons(team_id uuid,season_id uuid,registration_country_id uuid,status text);
    create table team_manager_assignments(team_id uuid,sporting_director_id uuid,status text,role text);
    create table national_federation_terms(country_id uuid,governance_mode text,president_director_id uuid,
      start_game_year integer,end_game_year integer);
    create table national_federation_accounts(id uuid primary key,country_id uuid,season_id uuid,balance integer,
      reserved integer, updated_at timestamptz);
    create table national_federation_transactions(account_id uuid,day_number integer,amount integer,
      category text,description text,source_reference text unique,metadata jsonb);
    create table national_federation_journal_entries(country_id uuid,season_id uuid,day_number integer,
      category text,title text,detail text,source_reference text unique);
    create table races(id uuid primary key,country_id uuid,name text,status text,competition_type text,
      is_monument boolean,is_grand_tour boolean,slug text,race_format text);
    create table race_editions(id uuid primary key default gen_random_uuid(),race_id uuid,season_id uuid,race_category_id uuid,
      edition_number integer,status text,display_name text,minimum_reputation integer,registration_policy text,field_limit integer,
      unique(race_id,season_id));
    create table race_categories(id uuid primary key default gen_random_uuid(),code text,is_active boolean default true);
    create table season_days(id uuid primary key,season_id uuid,day_number integer,calendar_date date);
    create table stages(id uuid primary key default gen_random_uuid(),race_edition_id uuid,stage_number integer,season_day_id uuid,
      day_slot text,status text,departure_at timestamptz,name text,stage_type text,distance_km numeric,profile_type text,
      unique(race_edition_id,stage_number));
    create table race_registrations(race_edition_id uuid);
    create table sponsor_offers(id uuid,season_id uuid,status text);
    create table sponsor_objectives(id uuid,sponsor_offer_id uuid,target_details jsonb);
    create table race_result_objectives(objective_id uuid,race_edition_id uuid);
    create table secondary_sponsor_objectives(offer_id uuid,race_edition_id uuid);
    create table secondary_sponsor_offers(id uuid,target_season_id uuid,status text);
    create table private.sponsor_objective_ambition_plans(sponsor_offer_id uuid,objectives jsonb,race_links jsonb);
    create table national_federation_race_projects(id uuid,race_id uuid,status text,vote_closes_at timestamptz,
      race_category_id uuid,category_code text,annual_maintenance_cost numeric,updated_at timestamptz);
    create function get_current_federation_identity(text) returns table(country_id uuid,team_id uuid,sporting_director_id uuid)
      language sql as $$ select c.id,m.team_id,m.sporting_director_id from public.countries c,public.team_manager_assignments m
        where c.iso_alpha2=$1 and m.sporting_director_id=auth.uid() $$;
    create function initialize_due_national_federation_accounts() returns void language sql as $$ select $$;
    create function private.get_national_federation_reserved_hosting_amount(uuid,uuid) returns integer language sql as $$
      select reserved from public.national_federation_accounts where country_id=$1 and season_id=$2 $$;
    create function private.get_national_federation_race_vote_deadline(uuid) returns timestamptz language sql as $$
      select ((ends_on-1)+time '12:00') at time zone 'Europe/Paris' from public.seasons where id=$1 $$;
    create function private.create_team_operational_message(uuid,text,text,text,text,text,text,text,text,boolean,timestamptz)
      returns void language sql as $$ select $$;
    create function cancel_national_federation_race(text,uuid) returns uuid language sql as $$ select $2 $$;
    grant execute on function cancel_national_federation_race(text,uuid) to authenticated;
    insert into countries values ('${id(1)}','FR');
    insert into seasons values ('${id(7)}',7,'active',10,current_date+18),
      ('${id(8)}',8,'planned',1,current_date+55),('${id(9)}',9,'planned',1,current_date+95);
    insert into season_days values ('${id(77)}','${id(7)}',2,current_date-2),
      ('${id(88)}','${id(8)}',2,current_date+21),('${id(99)}','${id(9)}',2,current_date+60);
    insert into national_federation_accounts values ('${id(17)}','${id(1)}','${id(7)}',900000,880000,null);
    insert into national_federation_terms values ('${id(1)}','elected','${id(201)}',7,8);
    insert into race_categories (code) values ('regional'),('national'),('continental'),('elite'),('world'),('local');
    ${[1,2,3].map((n) => `
      insert into teams values ('${id(100+n)}');
      insert into sporting_directors values ('${id(200+n)}');
      insert into team_manager_assignments values ('${id(100+n)}','${id(200+n)}','active','general_manager');
      insert into team_seasons values ('${id(100+n)}','${id(7)}','${id(n === 3 ? 2 : 1)}','active');
    `).join("")}
  `);
  const calendar = definition("20260722220000_compact_stage_races_into_half_days","public.provision_season_race_calendar");
  // Keep the actual edition and stage cloning queries. Skip unrelated route segment and event copies.
  const second = calendar.indexOf("  with source_contexts as (", calendar.indexOf("  with source_contexts as (") + 1);
  assert.ok(second > 0);
  await db.exec(calendar.slice(0, second) + "end; $$;");
  await db.exec(definition("20261110120020_finalize_federation_race_workshop","public.settle_due_national_federation_race_votes"));
  await db.exec(definition("20261225120500_federation_course_creation_capacity","private.federation_race_quote"));
  await db.exec(sql("20261225121000_manage_federation_races"));
  const tierSql = sql(readdirSync("supabase/migrations").find((name) => name.startsWith("20261225130000_")).slice(0,-4));
  const tierFn = tierSql.match(/create (?:or replace )?function private\.federation_race_tier_requirements\([\s\S]*?\$\$;/i)?.[0];
  assert.ok(tierFn);
  await db.exec(tierFn);
  await db.exec(`
    create table fixture_terms(office integer, score integer);
    insert into fixture_terms values (3,700);
    create function public.get_national_federation_race_creation_terms(uuid,uuid) returns jsonb language sql as $$
      select jsonb_build_object('officeLevel',office,'liveRenown',score,'renown',950) from public.fixture_terms
    $$;
  `);
  await db.exec(sql("20261225131000_federation_race_promotion_ladder"));

  await setupRace(11,"regional",2);
  await setupRace(12,"national");
  await setupRace(13,"continental");
  await setupRace(14,"national",2,"in_progress");
  await setupRace(15,"local");
  await setupRace(16,"national",1,"completed","national_road");
  await setupRace(18,"elite");
  await setupRace(19,"world");
  for (let n = 20; n < 34; n++) await setupRace(n,"national");
  await db.exec(`
    update races set is_monument=true where id='${id(20)}';
    update races set is_grand_tour=true where id='${id(21)}';
    insert into national_federation_race_projects(id,race_id,status,category_code) values
      (gen_random_uuid(),'${id(11)}','active','regional'),(gen_random_uuid(),'${id(14)}','active','national');
  `);
  await provision(8);

  for (const fn of ["cancel_national_federation_race(text,uuid)","get_national_federation_race_changes(uuid,uuid,uuid)","get_federation_race_promotion_options(uuid,uuid,uuid)"]) {
    assert.equal(await value("select has_function_privilege('authenticated',$1,'execute')", [fn]), false);
  }
  assert.equal(await value("select has_table_privilege('authenticated','national_federation_race_changes','update')"), false);
  await assert.rejects(propose(11,"promote"), /Authentification/);
  await login(202);
  await assert.rejects(propose(11,"promote"), /président élu/);
  await login(201);
  for (const n of [15,16,18,19,20,21]) {
    assert.equal(await read(n), undefined);
    await assert.rejects(propose(n,"retire"),/non modifiable/);
  }
  await assert.rejects(propose(11,"demote"), /catégorie/);
  assert.equal((await read(13)).world_taken, true);
  await assert.rejects(propose(13,"promote"), /mondiale/);
  await assert.rejects(propose(14,"promote"), /édition terminée/);
  await db.exec("update fixture_terms set office=0,score=900");
  await assert.rejects(propose(11,"promote"), /Bureau/);
  await db.exec("update fixture_terms set office=1,score=399");
  await assert.rejects(propose(11,"promote"), /renommée/);
  await db.exec("update fixture_terms set office=1,score=999");
  await assert.rejects(propose(12,"promote"), /Bureau/);
  await db.exec("update fixture_terms set office=2,score=549");
  await assert.rejects(propose(12,"promote"), /renommée/);
  await db.exec("update fixture_terms set office=2,score=550");
  assert.equal((await read(11)).promotion_cost,40000);
  await assert.rejects(propose(11,"promote"), /Budget disponible/);
  await db.exec("update national_federation_accounts set reserved=10000");
  await db.exec("update seasons set ends_on=current_date where status='active'");
  await assert.rejects(propose(11,"promote"), /période/);
  await db.exec("update seasons set ends_on=current_date+18 where status='active'");
  const change = await propose(11,"promote");
  assert.equal(await balance(),860000);
  assert.equal(await value("select vote_closes_at = vote_opened_at + interval '24 hours' from national_federation_race_changes"),true);
  assert.equal((await read(11)).viewer_vote,"approve");
  assert.equal((await read(11)).electorate_count,2);
  assert.equal((await read(11,102)).can_vote,true);
  await assert.rejects(propose(11,"retire"), /déjà/);
  await vote(change,"reject");
  assert.equal((await read(11)).reject_votes,1);
  await vote(change,"approve");
  await login(203);
  await db.query("update team_seasons set registration_country_id=$1 where team_id=$2",[id(1),id(103)]);
  assert.equal((await read(11,103)).can_vote,false);
  await assert.rejects(vote(change,"approve"), /corps électoral/);
  await login(201);
  const tie = await propose(12,"promote");
  await login(202);
  await vote(tie,"reject");
  await login(201);
  await propose(13,"demote");
  await propose(14,"retire");
  await propose(22,"promote");
  await propose(23,"demote");
  await propose(24,"retire"); // No creation project: must remain retired on every regeneration.
  await settle();
  assert.equal((await read(11)).status,"voting");
  await due();
  await assert.rejects(vote(change,"approve"), /clos/);
  await settle();
  await settle();
  assert.equal(await balance(),820000);
  assert.equal((await read(11)).status,"approved");
  assert.equal((await read(12)).status,"rejected");
  assert.equal((await edition(12)).code,"national");
  assert.deepEqual(await edition(11), { code:"national",status:"registration_open",minimum_reputation:0,
    field_limit:30,registration_policy:"open" });
  assert.equal((await edition(11,7)).code,"regional");
  assert.equal((await edition(13)).code,"national");
  assert.equal((await edition(14)).status,"cancelled");
  assert.equal((await edition(14,7)).status,"in_progress");
  assert.equal((await edition(22)).minimum_reputation,100);
  assert.equal((await edition(22)).code,"continental");
  assert.equal((await edition(23)).field_limit,16);
  assert.equal((await edition(23)).code,"regional");
  assert.equal(await value("select status from races where id=$1",[id(14)]),"active");
  await provision(8);
  assert.equal((await edition(11)).code,"national");
  assert.equal(await value("select count(*)::int from stages where status='cancelled'"),3);
  await provision(9);
  assert.equal(await edition(24,9),undefined);
  assert.equal(await edition(14,9),undefined);
  assert.equal((await edition(11,9)).code,"national");

  async function rejectPromotion(n, reason) {
    await db.exec("savepoint attempt");
    await assert.rejects(propose(n,"promote"),reason);
    await db.exec("rollback to savepoint attempt; release savepoint attempt");
  }
  // A late race in S7, cancelled in S6, with a completed S5 edition.
  // An older result and a result in a different category do not qualify.
  await db.exec("begin");
  await db.exec(`
    insert into seasons values ('${id(4)}',4,'completed',28,current_date-70),
      ('${id(5)}',5,'completed',28,current_date-40),('${id(6)}',6,'completed',28,current_date-20);
    update race_editions set status='registration_open' where id='${id(25)}';
    update stages set departure_at=now()+interval '22 days',status='planned' where race_edition_id='${id(25)}';
    insert into race_editions(race_id,season_id,race_category_id,status)
      select '${id(25)}',s.id,cat.id,case when s.game_year=6 then 'cancelled' else 'completed' end
      from seasons s join race_categories cat on cat.code=case when s.game_year=5 then 'regional' else 'national' end
      where s.game_year between 4 and 6;
  `);
  assert.equal((await read(25)).qualifying_season,null);
  await rejectPromotion(25, /édition terminée/);
  await db.query("update race_editions set race_category_id=(select id from race_categories where code='national') where season_id=$1",[id(5)]);
  assert.equal((await read(25)).qualifying_season,5);
  await propose(25,"promote");
  await due();
  await settle();
  assert.equal((await edition(25)).code,"continental");
  assert.equal((await edition(25,7)).code,"national");
  await db.exec("rollback");

  // Competing World bids, price per stage, eligibility and protection of the current race.
  await db.exec("begin");
  await db.query("update race_editions set status='cancelled' where race_id=$1 and season_id=$2",[id(19),id(8)]);
  await db.query("update race_editions set race_category_id=(select id from race_categories where code='continental') where race_id in ($1,$2)",[id(25),id(26)]);
  assert.equal((await read(25)).world_taken,false);
  assert.equal((await read(25)).promotion_cost,80000);
  await rejectPromotion(25, /Bureau/);
  await db.exec("update fixture_terms set office=3,score=699");
  await rejectPromotion(25, /renommée/);
  await db.exec("update fixture_terms set office=3,score=700");
  await propose(25,"promote");
  assert.equal(await balance(),740000);
  assert.equal((await read(26)).world_taken,true);
  await rejectPromotion(26, /mondiale/);
  await due();
  await settle();
  assert.deepEqual(await edition(25),{ code:"world",status:"registration_open",minimum_reputation:200,field_limit:24,registration_policy:"open" });
  assert.equal((await edition(25,7)).code,"continental");
  await rejectPromotion(26, /mondiale/);
  await db.exec("rollback");

  // A competing entry on the target calendar after the bid refunds once.
  await db.exec("begin");
  await db.query("update race_editions set status='cancelled' where race_id=$1 and season_id=$2",[id(19),id(8)]);
  await db.query("update race_editions set race_category_id=(select id from race_categories where code='continental') where race_id=$1",[id(25)]);
  await db.exec("update fixture_terms set office=3,score=700");
  await propose(25,"promote");
  await db.query("update race_editions set status='planned' where race_id=$1 and season_id=$2",[id(19),id(8)]);
  await due();
  await settle();
  await settle();
  assert.equal((await read(25)).status,"conflict");
  assert.equal(await balance(),820000);
  await db.exec("rollback");

  await register(25);
  await db.exec(`
    insert into sponsor_offers values ('${id(500)}','${id(8)}','open');
    insert into sponsor_objectives values ('${id(501)}','${id(500)}','{"raceId":"${id(26)}"}');
    insert into race_result_objectives values ('${id(501)}','${await future(26)}');
    insert into private.sponsor_objective_ambition_plans values ('${id(500)}',
      '[{"target_details":{"raceId":"${id(27)}"}}]','[]');
    insert into secondary_sponsor_offers values ('${id(502)}','${id(8)}','accepted');
    insert into secondary_sponsor_objectives values ('${id(502)}','${await future(28)}');
  `);
  for (const n of [25,26,27,28]) await assert.rejects(propose(n,"retire"), /inscriptions|sponsor/);
  await propose(29,"promote");
  await register(29);
  await propose(30,"promote");
  await db.query("update stages set day_slot='late' where race_edition_id=$1",[await future(30)]);
  await propose(31,"promote");
  await db.query("insert into secondary_sponsor_objectives values ($1,$2)",[id(502),await future(31)]);
  await propose(32,"retire");
  // A failure in the second update must roll back cancellation of the first stage.
  await db.exec(`alter table race_editions add constraint fixture_conflict
    check (race_id <> '${id(32)}' or status <> 'cancelled')`);
  await due();
  await settle();
  for (const n of [29,30,31,32]) {
    assert.equal((await read(n)).status,"conflict");
    assert.equal((await edition(n)).code,"national");
    assert.equal((await edition(n)).status,"registration_open");
  }
  assert.equal(await value("select status from stages where race_edition_id=$1",[await future(32)]),"planned");
  assert.equal(await balance(),820000);
  await propose(33,"promote");
  await due();
  await db.exec("update seasons set status='completed' where game_year=7; update seasons set status='active' where game_year=8;");
  await settle();
  assert.equal(await value("select status from national_federation_race_changes where race_id=$1",[id(33)]),"voting");
  await db.exec(`insert into national_federation_accounts values ('${id(58)}','${id(1)}','${id(8)}',780000,0,null)`);
  await settle();
  await settle();
  assert.equal(await balance(8),820000);
  assert.equal((await edition(33)).code,"national");
  assert.equal(await value("select status from races where id=$1",[id(14)]),"discontinued");
  assert.equal(await value("select status from races where id=$1",[id(24)]),"discontinued");
  assert.equal(await value("select category_code from national_federation_race_projects where race_id=$1",[id(11)]),"national");
  assert.equal(await value("select annual_maintenance_cost::int from national_federation_race_projects where race_id=$1",[id(11)]),80000);
  assert.equal(await value("select status from national_federation_race_projects where race_id=$1",[id(14)]),"cancelled");
  console.log("Federation race decisions: eligibility, voting, budget, sponsors, S+1, rollback and regeneration OK.");
} catch (error) {
  console.error(error.message, error.detail, error.where, error.position);
  throw error;
} finally {
  await db.close();
}
