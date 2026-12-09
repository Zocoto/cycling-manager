// Isolated PostgreSQL fixtures. The module argument is a local PGlite install.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const modulePath = process.argv[2];
if (!modulePath?.replaceAll("\\", "/").endsWith("/pglite/dist/index.js")) {
  throw new Error("Pass a local PGlite module.");
}
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const migration = (name) => readFile(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8");
const scalar = async (sql, args = []) => (await db.query(sql, args)).rows[0].value;

async function functionFrom(name, signature) {
  const definition = await migration(name);
  const start = definition.indexOf(`create or replace function public.${signature}`);
  assert.notEqual(start, -1, signature);
  return definition.slice(start, definition.indexOf("$$;", start) + 3);
}

async function testFederationWindow() {
  await db.exec(`
    create table seasons(id uuid primary key, game_year int, current_day_number int);
    create table races(id int primary key, competition_type text);
    create table race_editions(id int primary key, race_id int, season_id uuid, status text);
    create table stages(race_edition_id int, departure_at timestamptz);
    create table fixture_slots(slot_key text, competition_code text, rider_category text, day_number int);
    create table fixture_targets(country_id int, slot_key text, edition_id int);
    insert into seasons values ('00000000-0000-4000-8000-000000000006',6,14),
      ('00000000-0000-4000-8000-000000000007',7,30), ('00000000-0000-4000-8000-000000000008',8,28);
    insert into races values(1,'nations_cup'), (2,'continental_championship'), (3,'world_championship');
    insert into fixture_slots values ('nc-hills','nations_cup','professional',1), ('nc-time-trial','nations_cup','professional',1),
      ('cc-road','continental_championship','professional',2), ('world-road','world_championship','professional',3);
    insert into race_editions
    select e.id,e.race_id,s.id,e.status from seasons s
    join (values (6,1,6,'scheduled'), (7,1,7,'scheduled'), (8,1,8,'scheduled'),
      (16,2,6,'scheduled'), (17,2,7,'scheduled'), (18,2,8,'cancelled'),
      (26,3,6,'scheduled'), (27,3,7,'scheduled'), (28,3,8,'scheduled')) e(id,race_id,year,status)
      on e.year=s.game_year;
    insert into stages values (6,'2026-03-29 14:00 Europe/Paris'),(7,'2027-01-02 14:00 Europe/Paris'),
      (8,'2027-02-02 14:00 Europe/Paris'),(16,'2026-03-26 14:00 Europe/Paris'),
      (17,'2027-01-03 14:00 Europe/Paris'),(18,'2027-02-01 14:00 Europe/Paris'),
      (26,'2026-03-30 14:00 Europe/Paris'),(27,'2027-01-06 14:00 Europe/Paris'),(28,null);
    insert into fixture_targets
    select country, slot.slot_key, edition.id
    from generate_series(1,12) country
    cross join fixture_slots slot join races race on race.competition_type=slot.competition_code
    join race_editions edition on edition.race_id=race.id
    where country % 3 <> 0;
  `);
  await db.exec(await functionFrom("20261004083000_split_federation_selection_and_callup_deadlines", "get_national_federation_callup_response_closes_at("));
  await db.exec(await functionFrom("20261127101000_keep_nations_cup_callups_on_paris_time", "federation_professional_call_up_is_due("));
  await db.exec(await functionFrom("20261016180000_olympic_individual_time_trial", "federation_selection_automatic_callup_is_due("));

  // Use the live guard text from the earlier migration. The deliberately
  // smaller worker models the unchanged resolver, eligibility and output.
  const oldMigration = await migration("20261104150000_reduce_completed_race_recovery_work");
  const guard = oldMigration.split("$guard$")[1];
  const worker = `
    create or replace function public.prepare_due_automatic_federation_professional_lineups(p_now timestamptz)
    returns jsonb language plpgsql volatile security definer set search_path = '' as $$
    declare
      v_season public.seasons%rowtype;
      v_slot record; v_country int; v_departure_at timestamptz; v_edition_id int; v_closes_at timestamptz;
      v_calls int := 0; v_pairs jsonb := '[]'::jsonb;
    begin
      select * into v_season from public.seasons where game_year = current_setting('fixture.season')::int;
      for v_slot in select * from public.fixture_slots order by day_number,slot_key loop
        if v_season.game_year % 4 = 0 and v_slot.slot_key in ('nc-mountain','nc-sprint','nc-cobbles') then continue; end if;
${guard}
        for v_country in select generate_series(1,12) loop
          v_calls := v_calls + 1;
          select edition.id,min(stage.departure_at) into v_edition_id,v_departure_at
          from public.fixture_targets target join public.race_editions edition on edition.id=target.edition_id
          join public.stages stage on stage.race_edition_id=edition.id
          where edition.season_id=v_season.id and edition.status <> 'cancelled'
            and target.country_id=v_country and target.slot_key=v_slot.slot_key
          group by edition.id order by min(stage.departure_at),edition.id limit 1;
          if v_edition_id is null then continue; end if;
          v_closes_at := public.get_national_federation_callup_response_closes_at(v_slot.competition_code,v_slot.rider_category,v_departure_at);
          if p_now >= v_closes_at then continue; end if;
          if v_slot.competition_code='nations_cup'
            and public.federation_selection_automatic_callup_is_due(v_season.id,v_slot.slot_key,v_slot.competition_code,v_departure_at,p_now) is not true
            then continue; end if;
          v_pairs := v_pairs || jsonb_build_array(jsonb_build_array(v_slot.slot_key,v_country));
        end loop;
      end loop;
      return jsonb_build_object('pairs',v_pairs,'resolutions',v_calls);
    end;
    $$;`;
  await db.exec(worker);
  await db.exec(worker.replace("function public.prepare_due_automatic_federation_professional_lineups(", "function public.fixture_before_callups("));
  await db.exec(await migration("20261209110000_skip_impossible_federation_callup_windows"));

  for (const [season, from, to] of [
    [6, "2026-03-22", "2026-04-01"], // Daylight-saving transition during the Nations Cup window.
    [7, "2026-12-28", "2027-01-07"], // Fifth-week calendar.
    [8, "2027-01-24", "2027-02-04"], // Quadrennial road and TT windows.
  ]) {
    await db.query("select set_config('fixture.season', $1, false)", [String(season)]);
    const result = await db.query(`
      with candidates as materialized (
        select public.fixture_before_callups(at) as before,
          public.prepare_due_automatic_federation_professional_lineups(at) as after
        from generate_series($1::timestamptz,$2::timestamptz,'1 hour') at
      ) select bool_and(before->'pairs'=after->'pairs') as same,
        sum((before->>'resolutions')::int) as old_resolution_count,
        sum((after->>'resolutions')::int) as new_resolution_count
      from candidates`, [from, to]);
    const stats = result.rows[0];
    assert.equal(stats.same, true, `season ${season} returns identical authorized country/slot pairs`);
    assert.ok(Number(stats.new_resolution_count) < Number(stats.old_resolution_count), `season ${season} avoids resolver calls`);
    console.log(`Fixture S${season} resolver calls ${stats.old_resolution_count} → ${stats.new_resolution_count}.`);
  }
  const exact = await scalar(`select public.federation_professional_call_up_is_due(
    'nations_cup','2026-03-29 14:00 Europe/Paris','2026-03-27 10:00 Europe/Paris') as value`);
  assert.equal(exact, true);
}

async function testStaffReceipt() {
  await db.exec(`
    alter table seasons add column status text;
    update seasons set status = case game_year when 7 then 'active' else 'completed' end, current_day_number=35;
    create schema auth;
    create function auth.uid() returns integer language sql stable as $$ select 10 $$;
    create table sporting_directors(id int primary key, auth_user_id int, status text, reputation_points numeric not null default 0);
    create table team_manager_assignments(sporting_director_id int, team_id int, role text, status text);
    create table team_seasons(id int, team_id int, season_id uuid, registration_country_id int);
    create table season_days(season_id uuid, day_number int, calendar_date date);
    create table staff_contracts(id int, team_id int, staff_member_id int, status text, signed_at timestamptz);
    create table staff_members(id int, role text, level int, country_id int);
    create table staff_member_talents(staff_member_id int, talent_code text, created_at timestamptz);
    create table reward_events(id uuid primary key default gen_random_uuid(), source_reference text unique,
      source_type text, sporting_director_id int, team_season_id int, reputation_points numeric,
      experience_points numeric, cash_prize numeric, uci_points numeric, description text);
    create table fixture_staff_calls(calls int not null default 0);
    insert into fixture_staff_calls values (0);
    create function get_staff_contract_nationality_multiplier(int) returns numeric language plpgsql as $$
    begin update fixture_staff_calls set calls=calls+1; return 1.10; end $$;
    create function get_team_media_center_community_multiplier(int) returns numeric language sql as $$ select 1.05 $$;
    insert into sporting_directors(id,auth_user_id,status) values (1,10,'active');
    insert into team_manager_assignments values (1,10,'general_manager','active');
    insert into team_seasons select 2,10,id,101 from seasons where game_year=7;
    insert into season_days select id, day, date '2026-11-30' + day from seasons cross join generate_series(1,35) day where game_year=7;
    insert into staff_members values (11,'community_manager',3,101);
    insert into staff_member_talents values (11,'community_daily_reputation','2027-01-01 08:00 Europe/Paris');
  `);
  // Apply the media center amendments to the actual original function text.
  const base = (await functionFrom("20260727160000_create_unique_staff_talents", "settle_current_team_staff_daily_reputation()"))
    .replace(/case\s+when member.country_id = v_context.registration_country_id\s+then 1.10\s+else 1.00\s+end/, "public.get_staff_contract_nationality_multiplier(contract.id)")
    .replace("if v_amount <= 0 then", "v_amount := round(v_amount * public.get_team_media_center_community_multiplier(v_context.team_id), 2);\n    if v_amount <= 0 then");
  await db.exec(base);
  await db.exec(base.replace("function public.settle_current_team_staff_daily_reputation()", "function public.fixture_before_staff()"));
  await db.exec(await migration("20261209110100_skip_already_settled_staff_reputation_days"));

  const run = name => scalar(`select ${name}() as value`);
  assert.equal(Number(await run("settle_current_team_staff_daily_reputation")), 0);
  assert.equal(Number(await scalar("select count(*) as value from reward_events")), 0);
  // Days originally seen before hiring stay eligible for a real, backdated contract.
  // J32 is already settled, J33..35 must still accrue, and bonuses remain exact.
  await db.exec(`insert into staff_contracts values (12,10,11,'active','2026-12-28 08:00 Europe/Paris');
    insert into reward_events(source_reference) values ('staff-daily:2:32');`);
  const previousTotal = await run("fixture_before_staff");
  const previous = await db.query("select source_reference,reputation_points from reward_events order by source_reference");
  await db.exec("delete from reward_events where source_reference <> 'staff-daily:2:32'; update sporting_directors set reputation_points=0; update fixture_staff_calls set calls=0;");
  assert.equal(await run("settle_current_team_staff_daily_reputation"), previousTotal);
  assert.deepEqual((await db.query("select source_reference,reputation_points from reward_events order by source_reference")).rows, previous.rows);
  assert.equal(Number(await scalar("select calls as value from fixture_staff_calls")), 3);
  assert.equal(Number(await run("settle_current_team_staff_daily_reputation")), 0);
  assert.equal(Number(await scalar("select calls as value from fixture_staff_calls")), 3, "settled days do not recalculate bonuses");
  assert.equal(Number(await scalar("select reputation_points as value from sporting_directors")), Number(previousTotal));
  const definition = await scalar("select pg_get_functiondef('public.settle_current_team_staff_daily_reputation()'::regprocedure) as value");
  assert.match(definition, /on conflict \(source_reference\) do nothing/);
}

async function testNationalChampionshipQueue() {
  const queueDb = new PGlite();
  const id = (number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
  const now = "2026-12-09 18:00:00+00";
  const queue = async (season, discipline, at = now) => {
    const result = await queueDb.query("select race_edition_id from public.get_due_national_championship_edition_ids($1,$2,$3)", [id(season), discipline, at]);
    return result.rows.map((row) => row.race_edition_id);
  };
  const health = async () => (await queueDb.query("select public.get_national_championship_settlement_health($1) as value", [now])).rows[0].value;
  try {
    await queueDb.exec(`
      create role anon; create role authenticated; create role service_role;
      create function fixture_id(integer) returns uuid language sql immutable as $$
        select ('00000000-0000-4000-8000-' || lpad($1::text,12,'0'))::uuid $$;
      create table seasons(id uuid primary key,status text);
      create table races(id uuid primary key,competition_type text);
      create table race_editions(id uuid primary key,race_id uuid,season_id uuid,status text);
      create table stages(id uuid primary key,race_edition_id uuid,status text,departure_at timestamptz,distance_km numeric);
      create table race_registrations(id uuid primary key,race_edition_id uuid,status text);
      create table race_rosters(race_registration_id uuid,rider_id uuid,status text);
      create table stage_rider_condition_effects(stage_id uuid,rider_id uuid);
      insert into seasons values (fixture_id(1),'active'),(fixture_id(2),'completed');
      insert into races values (fixture_id(100),'national_time_trial'),(fixture_id(101),'national_road'),(fixture_id(102),'standard');
      insert into race_editions
        select fixture_id(n),fixture_id(case when n in (22,23) then 101 when n=24 then 102 else 100 end),
          fixture_id(case when n=21 then 2 else 1 end),
          case when n=14 then 'cancelled' when n in (12,13,20,25,26) then 'completed' else 'registration_open' end
        from generate_series(10,29) n;
      insert into stages values
        (fixture_id(1010),fixture_id(10),'planned','2026-12-09 17:52:00+00',30),
        (fixture_id(1011),fixture_id(11),'planned','2026-12-09 17:40:01+00',120),
        (fixture_id(1012),fixture_id(12),'completed','2026-12-09 14:00:00+00',30),
        (fixture_id(1013),fixture_id(13),'completed','2026-12-09 14:00:00+00',30),
        (fixture_id(1014),fixture_id(14),'planned','2026-12-09 14:00:00+00',30),
        (fixture_id(1015),fixture_id(15),'cancelled','2026-12-09 14:00:00+00',30),
        (fixture_id(1017),fixture_id(17),'planned',null,30),
        (fixture_id(1018),fixture_id(18),'completed','2026-12-09 14:00:00+00',30),
        (fixture_id(2018),fixture_id(18),'planned','2026-12-09 19:00:00+00',30),
        (fixture_id(1019),fixture_id(19),'completed','2026-12-09 14:00:00+00',30),
        (fixture_id(2019),fixture_id(19),'planned','2026-12-09 15:00:00+00',30),
        (fixture_id(1020),fixture_id(20),'completed','2026-12-09 14:00:00+00',30),
        (fixture_id(2020),fixture_id(20),'completed','2026-12-09 15:00:00+00',30),
        (fixture_id(1021),fixture_id(21),'planned','2026-12-09 14:00:00+00',30),
        (fixture_id(1022),fixture_id(22),'planned','2026-12-09 17:07:00+00',30),
        (fixture_id(1023),fixture_id(23),'planned','2026-12-09 17:07:01+00',30),
        (fixture_id(1024),fixture_id(24),'planned','2026-12-09 14:00:00+00',30),
        (fixture_id(1025),fixture_id(25),'completed','2026-12-09 14:00:00+00',30),
        (fixture_id(1026),fixture_id(26),'completed','2026-12-09 14:00:00+00',30),
        (fixture_id(1027),fixture_id(27),'planned','2026-12-09 17:12:00+00',360),
        (fixture_id(1028),fixture_id(28),'planned','2026-12-09 17:49:00+00',63),
        (fixture_id(1029),fixture_id(29),'planned','2026-12-09 17:49:01+00',63);
      insert into race_registrations values (fixture_id(3012),fixture_id(12),'accepted'),
        (fixture_id(3013),fixture_id(13),'accepted'),(fixture_id(3020),fixture_id(20),'accepted'),
        (fixture_id(3025),fixture_id(25),'pending'),(fixture_id(3026),fixture_id(26),'accepted');
      insert into race_rosters select id,fixture_id(4000),case when race_edition_id=fixture_id(26) then 'withdrawn' else 'confirmed' end
        from race_registrations;
      insert into stage_rider_condition_effects values (fixture_id(1012),fixture_id(4000)),(fixture_id(1020),fixture_id(4000));
    `);
    await queueDb.exec(await migration("20261016210000_bound_national_championship_settlement_queue"));
    await queueDb.exec(await migration("20261016213000_monitor_national_championship_backlog"));
    const cases = [
      [1, "national_time_trial", [10, 13, 19, 20, 27, 28]],
      [1, "national_road", [22, 23]],
      [1, "standard", []],
      [2, "national_time_trial", []],
    ];
    for (const [season, discipline, expected] of cases) assert.deepEqual(await queue(season, discipline), expected.map(id));
    const healthBefore = await health();
    assert.equal(healthBefore.healthy, false);
    assert.equal(healthBefore.timeTrialOverdue, 3);
    assert.equal(healthBefore.roadOverdue, 1);

    // The limit counts eligible editions. Completed early IDs with no missing
    // effects must not crowd out later eligible IDs before the ledger check.
    await queueDb.exec(`
      insert into race_editions select fixture_id(n),fixture_id(100),fixture_id(1),
        case when n<6300 then 'completed' else 'registration_open' end from generate_series(6000,6560) n;
      insert into stages select fixture_id(n+1000),fixture_id(n),'completed','2026-12-09 14:00:00+00',30
        from generate_series(6000,6560) n;
    `);
    const limitedBefore = await queue(1, "national_time_trial");
    assert.equal(limitedBefore.length, 250);
    assert.equal(limitedBefore.at(-1), id(6543));
    const limitedHealthBefore = await health();
    assert.equal(limitedHealthBefore.timeTrialOverdue, 250);

    await queueDb.exec(await migration("20261209131000_bound_national_championship_health_reads"));
    assert.deepEqual(await queue(1, "national_time_trial"), limitedBefore);
    assert.deepEqual(await health(), limitedHealthBefore);
    await queueDb.exec(await migration("20261209131100_target_due_championship_ledger_reads"));
    assert.deepEqual(await queue(1, "national_time_trial"), limitedBefore);
    assert.deepEqual(await health(), limitedHealthBefore);
    await queueDb.exec("delete from stages where id >= fixture_id(7000); delete from race_editions where id >= fixture_id(6000);");
    for (const [season, discipline, expected] of cases) assert.deepEqual(await queue(season, discipline), expected.map(id));
    assert.deepEqual(await health(), healthBefore);
    const executable = await queueDb.query(`select has_function_privilege('authenticated','public.get_due_national_championship_edition_ids(uuid,text,timestamptz)','execute') as authenticated,
      has_function_privilege('service_role','public.get_due_national_championship_edition_ids(uuid,text,timestamptz)','execute') as service_role`);
    assert.deepEqual(executable.rows[0], { authenticated: false, service_role: true });
  } finally {
    await queueDb.close();
  }
}

try {
  await testFederationWindow();
  await testStaffReceipt();
  await testNationalChampionshipQueue();
  console.log("Isolated call-up, staff reputation and national championship queue guard checks passed.");
} catch (error) {
  console.error(error.message, error.detail ?? "");
  process.exitCode = 1;
} finally {
  await db.close();
}
