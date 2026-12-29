// Isolated PostgreSQL calendar rehearsal. Inputs are read-only snapshots, never a live connection.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const [pglitePath, snapshotDir] = process.argv.slice(2);
assert(pglitePath && snapshotDir, "Provide PGlite and the reviewed season snapshots");
const { PGlite } = await import(pathToFileURL(pglitePath).href);
const db = new PGlite();
const json = (file) => JSON.parse(readFileSync(join(snapshotDir, file), "utf8").replace(/^\uFEFF/, ""));
const sqlFile = (name) => readFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8").replaceAll("\r", "");
const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
const scalar = async (sql, params = []) => Object.values((await rows(sql, params))[0])[0];
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const s7 = id(7), s6 = id(6), s8 = id(8);
function fromMigration(name, functionName) {
  const file = sqlFile(name);
  const re = new RegExp(`create (?:or replace )?function ${functionName.replaceAll(".", "\\.")}\\(`, "i");
  const at = file.search(re);
  assert(at >= 0, `Missing ${functionName}`);
  return file.slice(at, file.indexOf("$$;", at) + 3);
}

try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema private;
    create table public.seasons(id uuid primary key, game_year integer unique, status text, name text, starts_on date,ends_on date);
    create table public.season_days(id uuid primary key default gen_random_uuid(), season_id uuid, day_number smallint, calendar_date date,label text,
      unique(season_id,day_number));
    create table public.countries(id uuid primary key,iso_alpha2 text unique,name text);
    create table private.local_race_country_catalog(country_code text,classic_names text[],tour_name text,tour_profile text);
    create table public.race_categories(id uuid primary key, code text unique);
    create table public.races(id uuid primary key default gen_random_uuid(), country_id uuid not null, slug text unique, name text, short_name text,
      status text default 'active',competition_type text,race_format text,is_grand_tour boolean default false,is_monument boolean default false);
    create table public.race_editions(id uuid primary key default gen_random_uuid(), race_id uuid,season_id uuid,race_category_id uuid,display_name text,
      status text,registration_closes_at timestamptz,withdrawal_closes_at timestamptz,wildcard_closes_at timestamptz,
      edition_number integer,minimum_reputation numeric,registration_policy text,field_limit integer,unique(race_id,season_id));
    create table public.stages(id uuid primary key default gen_random_uuid(),race_edition_id uuid,season_day_id uuid,stage_number integer,status text,
      day_slot text,departure_at timestamptz,stage_type text default 'road',name text,profile_type text default 'flat',distance_km numeric,
      constraint stages_day_slot_unique unique(race_edition_id,season_day_id,day_slot) deferrable initially immediate,unique(race_edition_id,stage_number));
    create table public.stage_results(stage_id uuid);
    create table public.official_stage_simulations(stage_id uuid);
    create table public.national_federation_selection_slots(competition_code text,rider_category text,active_from_game_year integer,
      day_number smallint,profile_label text,slot_key text);
    create table public.national_federation_selection_lists(id uuid primary key);
    create table public.national_federation_race_projects(id uuid primary key,country_id uuid,race_id uuid,status text,activation_game_year integer,
      start_day_number integer,start_day_slot text,stage_blueprint jsonb,name text,gazette_day_number integer,
      constraint national_federation_race_projects_day_valid check (start_day_number between 1 and 28),
      constraint national_federation_race_projects_gazette_day_valid check (gazette_day_number is null or gazette_day_number between 1 and 28));
    create table public.development_race_editions(id uuid primary key default gen_random_uuid(),season_id uuid,slug text,name text,short_name text,
      location_name text,country_code text,start_day_number integer,end_day_number integer,profile_type text,race_format text,
      is_world_championship boolean,selection_minimum integer,selection_maximum integer,competition_type text,selection_mode text,
      points_scale text,reward_pool numeric,status text default 'planned',championship_continent_code text,updated_at timestamptz,
      unique(season_id,slug));
    create table public.development_race_stages(id uuid primary key default gen_random_uuid(),race_edition_id uuid,stage_number integer,
      day_number integer,name text,stage_type text,profile_type text,distance_km numeric,unique(race_edition_id,stage_number));
    create table public.development_teams(id uuid,season_id uuid);
    create table public.development_team_roster(development_team_id uuid,academy_rider_id uuid);
    create table public.development_race_results(race_edition_id uuid);
    create table public.youth_academy_riders(id uuid,country_id uuid);
    create table public.race_registrations(race_edition_id uuid,status text);
    create table public.team_seasons(id uuid,season_id uuid);
    create table public.team_finance_transactions(team_season_id uuid,status text,source_reference text);
    create table public.season_draft_editions(game_year integer);
    create table public.season_events(season_day_id uuid,event_type text,title text,description text,href text,
      is_filter_persistent boolean,participation_rule text,unique(season_day_id,event_type));
    create index on public.stages(race_edition_id);
    create index on public.stages(season_day_id);
    create index on public.race_editions(season_id);
    create function private.game_season_day_count(integer) returns integer language sql immutable strict as
      $$select case when $1>=7 then 35 else 28 end$$;
    create function public.ensure_development_virtual_pool(uuid) returns integer language sql as $$select 0$$;
    insert into public.seasons values ('${s6}',6,'active','S6','2026-12-04','2026-12-31'),
      ('${s7}',7,'planned','S7','2027-01-01','2027-01-28'),('${s8}',8,'planned','S8','2027-01-29','2027-02-25');
    insert into public.season_days(season_id,day_number,calendar_date)
    select id,day,starts_on+day-1
    from public.seasons cross join generate_series(1,28) day where game_year<=7;
    insert into public.race_categories(id,code) select gen_random_uuid(),code
    from unnest(array['local','regional','national','continental','world','elite']) code;
    insert into public.national_federation_selection_slots values
      ('continental_championship','professional',3,15,'Route','cc-route'),('continental_championship','professional',3,15,'Chrono','cc-chrono'),
      ('world_championship','professional',3,26,'Route','cm-route'),('world_championship','professional',3,26,'Chrono','cm-chrono'),
      ('nations_cup','professional',3,24,'Montagne','nc-mountain'),
      ('continental_championship_junior','junior',3,15,'Route','cc-junior-route'),
      ('continental_championship_junior','junior',3,15,'Chrono','cc-junior-chrono'),
      ('world_championship_junior','junior',3,26,'Route','cm-junior-route'),
      ('world_championship_junior','junior',3,26,'Chrono','cm-junior-chrono');
  `);

  const definitions = new Map(readdirSync(snapshotDir).filter(name => /^defs-.*\.json$/u.test(name))
    .flatMap(file => json(file)).map(row => [row.signature, row.definition]));
  const originals = [
    ["20261128120000_reserve_s6_international_calendar_days", "private.guard_s6_international_calendar_day"],
    ["20260904016000_separate_s3_international_and_elite_calendar", "public.guard_international_selection_slot_day"],
    ["20260925153000_space_same_country_standard_races", "private.standard_race_country_overlap_allowed"],
    ["20260925153000_space_same_country_standard_races", "private.enforce_standard_race_country_spacing"],
    ["20260925153000_space_same_country_standard_races", "private.enforce_federation_race_project_country_spacing"],
    ["20261110120020_finalize_federation_race_workshop", "public.get_national_federation_race_workshop_slots"],
    ["20260911083000_repair_legacy_junior_world_championship_classification", "public.repair_legacy_junior_world_championships"],
    ["20261206120100_prepare_35_day_season_clock", "private.game_season_day_base"],
    ["20261206120100_prepare_35_day_season_clock", "private.game_season_calendar_complete"],
    ["20261206120100_prepare_35_day_season_clock", "private.align_35_day_planned_seasons"],
  ];
  const patchInputs = [
    "enforce_international_elite_stage_calendar()", "guard_elite_edition_international_day()",
    "refresh_schedule_dependent_edition_deadlines()",
    "align_international_season_event_day()", "align_development_international_calendar()",
    "private.apply_s5_elite_calendar(uuid)", "private.apply_s5_hybrid_calendar(uuid)",
    "private.ensure_local_race_calendar_for_country(uuid,uuid)", "private.find_free_standard_race_start_day(uuid,uuid,integer,integer,uuid)",
    "prepare_due_automatic_federation_professional_lineups(timestamp with time zone)", "ensure_continental_time_trial_championships_s2(uuid)",
    "ensure_world_time_trial_championship(uuid)", "ensure_development_race_calendar_pre_federation_juniors(uuid)",
    "compact_planned_stage_races(uuid)", "private.s6_protected_calendar_days(uuid)", "private.reserve_s6_international_calendar_days(uuid)",
    "private.materialize_national_federation_race(uuid)", "private.validate_national_federation_race_blueprint(uuid,uuid,text,text,integer,text,jsonb)",
    "ensure_federation_junior_championship_calendar(uuid)","ensure_development_race_calendar(uuid)",
  ];
  await db.exec("set check_function_bodies=off");
  for (const [file, name] of originals) await db.exec(fromMigration(file,name));
  for (const signature of patchInputs) {
    const definition = definitions.get(signature);
    assert(definition, `Missing live anchor for ${signature}`);
    await db.exec(definition);
  }
  await db.exec(fromMigration("20261027160000_expand_s5_elite_calendar", "private.s5_elite_calendar_plan"));
  await db.exec(`
    create trigger enforce_international_elite_stage_calendar_trigger before insert or update of season_day_id,departure_at
      on public.stages for each row execute function public.enforce_international_elite_stage_calendar();
    create trigger align_international_season_event_day_trigger before insert or update of season_day_id
      on public.season_events for each row execute function public.align_international_season_event_day();
    create trigger align_development_international_calendar_trigger before insert or update of start_day_number
      on public.development_race_editions for each row execute function public.align_development_international_calendar();
  `);

  const sourceStages = json("s7-stages.json");
  const fields = `(slug text,race_edition_id uuid,country_id uuid,display_name text,competition_type text,category text,
    status text,stage_id uuid,day_number integer,day_slot text,stage_number integer,stage_status text,departure_at timestamptz,
    registration_closes_at timestamptz,withdrawal_closes_at timestamptz,wildcard_closes_at timestamptz)`;
  await db.exec("alter table public.stages disable trigger enforce_international_elite_stage_calendar_trigger");
  await db.query(`insert into public.races(country_id,slug,name,competition_type,race_format)
    select country_id,slug,min(display_name),min(competition_type),case when count(*)>1 then 'stage_race' else 'one_day' end
    from jsonb_to_recordset($1::jsonb) r${fields} group by country_id,slug`,[JSON.stringify(sourceStages)]);
  await db.exec(`update public.races race set
    is_grand_tour = race.slug in ('corsa-delle-regioni','boucle-des-provinces','ruta-de-las-sierras'),
    is_monument = plan.monument
    from private.s5_elite_calendar_plan() plan where race.slug=plan.slug;`);
  await db.query(`insert into public.race_editions(id,race_id,season_id,race_category_id,display_name,status,
    registration_closes_at,withdrawal_closes_at,wildcard_closes_at)
    select distinct x.race_edition_id,r.id,$2::uuid,c.id,x.display_name,x.status,registration_closes_at,withdrawal_closes_at,wildcard_closes_at
    from jsonb_to_recordset($1::jsonb) x${fields} join public.races r using(slug) join public.race_categories c on c.code=x.category`,
    [JSON.stringify(sourceStages),s7]);
  await db.query(`insert into public.stages(id,race_edition_id,season_day_id,stage_number,status,day_slot,departure_at,stage_type)
    select x.stage_id,x.race_edition_id,day.id,x.stage_number,x.stage_status,x.day_slot,x.departure_at,
      case when x.competition_type in ('continental_championship','world_championship') and x.day_slot='early' then 'individual_time_trial' else 'road' end
    from jsonb_to_recordset($1::jsonb) x${fields} join public.season_days day on day.season_id=$2 and day.day_number=x.day_number`,
    [JSON.stringify(sourceStages),s7]);
  await db.exec("alter table public.stages enable trigger enforce_international_elite_stage_calendar_trigger");
  await db.exec(`
    create trigger refresh_schedule_dependent_edition_deadlines_trigger after insert or update or delete
      on public.stages for each row execute function public.refresh_schedule_dependent_edition_deadlines();
    create constraint trigger enforce_standard_race_country_spacing
      after insert or update of race_edition_id, season_day_id on public.stages
      deferrable initially deferred for each row execute function private.enforce_standard_race_country_spacing();
    create constraint trigger guard_s6_international_calendar_day after insert or update on public.stages
      deferrable initially deferred for each row execute function private.guard_s6_international_calendar_day();
    create constraint trigger guard_s6_international_edition_day after insert or update on public.race_editions
      deferrable initially deferred for each row execute function private.guard_s6_international_calendar_day();
  `);
  await db.exec("set check_function_bodies=on");
  await db.exec(sqlFile("20261206121000_schedule_long_season_races"));

  const initialStageCount = sourceStages.length;
  const planned = await rows("select id,status,starts_on::text,ends_on::text from public.seasons where id=$1",[s6]);
  const beforeDays = await scalar("select count(*)::integer from public.season_days where season_id=$1",[s6]);
  const started = Date.now();
  await db.exec(sqlFile("20261206123000_activate_season_seven_calendar"));
  const activatedInMs = Date.now()-started;
  assert.deepEqual(await rows("select id,status,starts_on::text,ends_on::text from public.seasons where id=$1",[s6]),planned);
  assert.equal(await scalar("select count(*)::integer from public.season_days where season_id=$1",[s6]),beforeDays);
  assert.equal(await scalar("select status from public.seasons where id=$1",[s7]),"planned");
  assert.equal(await scalar("select count(*)::integer from public.season_days where season_id=$1",[s7]),35);
  assert.equal(await scalar("select count(*)::integer from public.race_registrations"),0);
  assert.equal(await scalar("select count(*)::integer from public.stages"),initialStageCount);
  assert.equal(await scalar("select private.prepare_long_season_race_calendar($1)",[s7]),0);
  assert.equal(await scalar("select private.prepare_long_season_race_calendar($1)",[s6]),0);
  const schedule = `from public.race_editions edition join public.races race on race.id=edition.race_id
    join public.stages stage on stage.race_edition_id=edition.id join public.season_days day on day.id=stage.season_day_id`;
  assert.equal(await scalar(`select count(*)::integer ${schedule} where race.competition_type='standard'
    and day.day_number=any(private.long_season_protected_days())`),0);
  assert.equal(await scalar(`select count(*)::integer ${schedule} where race.competition_type='continental_championship' and day.day_number<>20`),0);
  assert.equal(await scalar(`select count(*)::integer ${schedule} where race.competition_type='world_championship' and day.day_number<>34`),0);
  assert.equal(await scalar(`select count(*)::integer ${schedule}
    where race.competition_type in ('continental_championship','world_championship') and (
      edition.registration_closes_at is distinct from stage.departure_at-interval '24 hours'
      or edition.withdrawal_closes_at is distinct from stage.departure_at-interval '24 hours'
    )`),0);
  assert.equal(await scalar(`select count(*)::integer ${schedule} where race.competition_type='nations_cup' and day.day_number<>24`),0);
  assert.equal(await scalar(`select count(*)::integer ${schedule} where race.competition_type like 'national_%' and day.day_number<>8`),0);
  assert.equal(await scalar(`select count(*)::integer from (
    select race.slug,min(day.day_number) as first_day ${schedule}
    join public.race_categories category on category.id=edition.race_category_id where category.code='elite' group by race.slug
  ) actual join private.long_season_elite_targets() expected on expected.slug=actual.slug and expected.start_day=actual.first_day`),23);
  assert.equal(await scalar(`select max(editions)::integer from (
    select day.day_number,count(distinct edition.id) editions ${schedule}
    join public.race_categories category on category.id=edition.race_category_id where category.code='elite' group by day.day_number
  ) daily`),2);
  await assert.rejects(() => db.query(`update public.stages stage set season_day_id=target.id
    from public.season_days target where target.season_id=$1 and target.day_number=18 and stage.id=(
      select stage.id ${schedule} join public.race_categories category on category.id=edition.race_category_id
      where category.code='local' and race.competition_type='standard' and edition.season_id=$1 limit 1
    )`,[s7]),/programme de la compétition/);
  assert.deepEqual(await rows(`select race.slug,min(day_number)::integer as first,max(day_number)::integer last,count(*)::integer n ${schedule}
    where race.slug in ('corsa-delle-regioni','boucle-des-provinces','ruta-de-las-sierras') group by race.slug order by race.slug`),[
    {slug:"boucle-des-provinces",first:11,last:16,n:12},{slug:"corsa-delle-regioni",first:2,last:7,n:12},{slug:"ruta-de-las-sierras",first:27,last:32,n:12},
  ]);
  assert.equal(await scalar(`select to_char(edition.registration_closes_at at time zone 'Europe/Paris','YYYY-MM-DD HH24:MI') ${schedule}
    where race.slug='corsa-delle-regioni' and stage.stage_number=1`),"2027-01-02 08:00");

  const monumentMoves = [
    { slug: "classique-des-hauts-cols", old_day: 17, new_day: 16, slot: "early" },
    { slug: "couronne-des-ardennes", old_day: 6, new_day: 21, slot: "late" },
    { slug: "doyenne-des-collines", old_day: 16, new_day: 17, slot: "early" },
    { slug: "enfer-des-dunes", old_day: 7, new_day: 33, slot: "late" },
  ];
  const movedSlugs = monumentMoves.map(move => move.slug);
  const stageSnapshot = `select race.slug,stage.*, day.day_number,day.calendar_date::text,
    to_jsonb(stage) - array['season_day_id','departure_at'] as metadata,
    edition.registration_closes_at,edition.withdrawal_closes_at,edition.wildcard_closes_at
    ${schedule} where edition.season_id=$1 and race.slug=any($2::text[]) order by race.slug,stage.id`;
  const stagesBefore = await rows(stageSnapshot,[s7,movedSlugs]);
  const unaffectedSnapshot = `select md5(string_agg(to_jsonb(snapshot)::text,'|' order by snapshot.id)) from (
    select stage.*,edition.registration_closes_at,edition.withdrawal_closes_at,edition.wildcard_closes_at
    ${schedule} where not (edition.season_id=$1 and race.slug=any($2::text[]))
  ) snapshot`;
  const unaffectedBefore = await scalar(unaffectedSnapshot,[s7,movedSlugs]);
  const raceDays = `select day.day_number ${schedule} where edition.season_id=$1
    and edition.status<>'cancelled' and stage.status<>'cancelled'`;
  const overlaps = `select count(*)::integer from (${raceDays} and race.is_monument) monument_days
    where monument_days.day_number in (${raceDays} and race.is_grand_tour)`;
  assert.equal(await scalar(overlaps,[s7]),3);

  const separateMonuments = sqlFile("20261210130000_schedule_monuments_outside_grand_tours");
  const anchorDefinition = "select pg_get_functiondef('private.long_season_elite_targets()'::regprocedure)";
  const anchorsBefore = await scalar(anchorDefinition);
  await db.query(`insert into public.race_registrations (race_edition_id,status)
    select id,'pending' from public.race_editions where id=$1`,[stagesBefore[0].race_edition_id]);
  await assert.rejects(() => db.exec(separateMonuments), /A Season 7 race or destination is already committed/);
  await db.exec("rollback");
  await db.query("delete from public.race_registrations where race_edition_id=$1",[stagesBefore[0].race_edition_id]);
  assert.equal(await scalar(anchorDefinition),anchorsBefore);
  assert.deepEqual(await rows(stageSnapshot,[s7,movedSlugs]),stagesBefore);
  assert.equal(await scalar(overlaps,[s7]),3);

  await db.exec(separateMonuments);
  const stagesAfter = await rows(stageSnapshot,[s7,movedSlugs]);
  assert.deepEqual(stagesAfter.map((stage, index) => ({
    slug: stage.slug, old_day: stagesBefore[index].day_number, new_day: stage.day_number, slot: stage.day_slot,
  })),monumentMoves);
  assert.deepEqual(stagesAfter.map(stage => stage.metadata),stagesBefore.map(stage => stage.metadata));
  assert.equal(await scalar(unaffectedSnapshot,[s7,movedSlugs]),unaffectedBefore);
  assert.equal(await scalar(overlaps,[s7]),0);
  assert.equal(await scalar(`select count(distinct day_number)::integer from (${raceDays} and race.is_monument) days`,[s7]),6);
  assert.equal(await scalar(`select count(*)::integer ${schedule} where edition.season_id=$1 and race.slug=any($2::text[])
    and (stage.departure_at at time zone 'Europe/Paris') = day.calendar_date::timestamp
      + case stage.day_slot when 'early' then time '14:00' else time '18:00' end
    and (edition.registration_closes_at at time zone 'Europe/Paris') = day.calendar_date::timestamp
      + case stage.day_slot when 'early' then time '08:00' else time '12:00' end
    and edition.withdrawal_closes_at=edition.registration_closes_at
    and edition.wildcard_closes_at=stage.departure_at-interval '24 hours'`,[s7,movedSlugs]),4);
  assert.equal(await scalar("select private.prepare_long_season_race_calendar($1)",[s7]),0);
  assert.deepEqual(await rows(stageSnapshot,[s7,movedSlugs]),stagesAfter);
  assert.equal(await scalar("select status from public.seasons where id=$1",[s7]),"planned");

  // Rehearse the Giro move against the already-published S7 calendar.
  const giro = "corsa-delle-regioni";
  const openingSlugs = [giro,"desert-to-sky-classic","mur-de-catalogne"];
  const moveGiro = sqlFile("20261228130000_allow_giro_reconnaissance");
  const openingBefore = await rows(stageSnapshot,[s7,openingSlugs]);
  const otherRaces = await scalar(unaffectedSnapshot,[s7,openingSlugs]);
  const beforeGiroPlan = await scalar(anchorDefinition);
  const giroEdition = openingBefore.find(stage => stage.slug === giro).race_edition_id;
  await db.query("insert into public.race_registrations (race_edition_id,status) values ($1,'pending')",[giroEdition]);
  await assert.rejects(() => db.exec(moveGiro), /already committed/i);
  await db.exec("rollback");
  assert.equal(await scalar(anchorDefinition),beforeGiroPlan);
  assert.deepEqual(await rows(stageSnapshot,[s7,openingSlugs]),openingBefore);
  await db.query("delete from public.race_registrations where race_edition_id=$1",[giroEdition]);

  const checkOpening = async (season) => {
    const opening = await rows(`select race.slug,stage.stage_number,day.day_number,stage.day_slot,
      to_char(stage.departure_at at time zone 'Europe/Paris','HH24:MI') as start_time
      ${schedule} where edition.season_id=$1 and race.slug=any($2::text[]) order by race.slug,stage.stage_number`,
      [season,openingSlugs]);
    assert.deepEqual(opening,[
      ...[4,5,6,7,9,10].flatMap((day_number, index) => [
        {slug:giro,stage_number:index*2+1,day_number,day_slot:"early",start_time:"14:00"},
        {slug:giro,stage_number:index*2+2,day_number,day_slot:"late",start_time:"18:00"},
      ]),
      {slug:"desert-to-sky-classic",stage_number:1,day_number:2,day_slot:"early",start_time:"14:00"},
      {slug:"mur-de-catalogne",stage_number:1,day_number:3,day_slot:"late",start_time:"18:00"},
    ]);
    assert.equal(await scalar(`select count(*)::integer ${schedule} where edition.season_id=$1 and race.slug=any($2::text[])
      and (stage.departure_at at time zone 'Europe/Paris')::date=day.calendar_date
      and (stage.stage_number<>1 or (
        (edition.registration_closes_at at time zone 'Europe/Paris') = day.calendar_date::timestamp
          + case stage.day_slot when 'early' then time '08:00' else time '12:00' end
        and edition.withdrawal_closes_at=edition.registration_closes_at
        and edition.wildcard_closes_at=stage.departure_at-interval '24 hours'))`,[season,openingSlugs]),14);
    assert.equal(await scalar(`select count(*)::integer from (${raceDays}
      and race.competition_type='standard' and day.day_number=any(private.long_season_protected_days())) blocked`,[season]),0);
    assert.equal(await scalar(overlaps,[season]),0);
    assert.equal(await scalar(`select count(*)::integer from (
      select day.day_number ${schedule} join public.race_categories c on c.id=edition.race_category_id
      where edition.season_id=$1 and race.competition_type='standard' and stage.status<>'cancelled' and edition.status<>'cancelled'
      group by grouping sets ((day.day_number,race.country_id),(day.day_number))
      having case when grouping(race.country_id)=0 then count(distinct edition.id)>1
        else count(distinct edition.id) filter(where c.code='elite')>2 end
    ) clashes`,[season]),0);
  };
  await db.exec(moveGiro);
  await checkOpening(s7);
  const openingAfter = await rows(stageSnapshot,[s7,openingSlugs]);
  assert.deepEqual(openingAfter.map(s => s.metadata),openingBefore.map(s =>
    s.slug === "desert-to-sky-classic" ? {...s.metadata,day_slot:"early"} : s.metadata));
  assert.equal(await scalar(`select count(distinct race.competition_type)::integer ${schedule} where edition.season_id=$1
    and race.competition_type in ('national_road','national_time_trial') and day.day_number=8`,[s7]),2);
  assert.equal(await scalar("select private.prepare_long_season_race_calendar($1)",[s7]),0);
  assert.deepEqual(await rows(stageSnapshot,[s7,openingSlugs]),openingAfter);
  assert.equal(await scalar(unaffectedSnapshot,[s7,openingSlugs]),otherRaces);
  assert.equal(await scalar("select start_day from private.elite_calendar_plan_for_year(6) where slug=$1",[giro]),2);

  // The actual junior generator must place edition dates and linked stages together.
  await scalar("select public.ensure_development_race_calendar($1)",[s7]);
  assert.deepEqual(await rows(`select competition_type,min(stage.day_number)::integer as first,max(stage.day_number)::integer last
    from public.development_race_editions e join public.development_race_stages stage on stage.race_edition_id=e.id
    where e.season_id=$1 and competition_type<>'open' group by competition_type order by competition_type`,[s7]),[
    {competition_type:"continental_road",first:20,last:20},{competition_type:"continental_time_trial",first:20,last:20},
    {competition_type:"world_road",first:34,last:34},{competition_type:"world_time_trial",first:34,last:34},
  ]);
  assert.equal(await scalar("select count(*)::integer from public.development_race_editions where season_id=$1 and competition_type='open'",[s7]),12);
  assert.equal(await scalar(`select count(*)::integer from public.development_race_editions e join public.development_race_stages stage
    on stage.race_edition_id=e.id where competition_type='open' and stage.day_number=any(private.long_season_protected_days())`),0);
  await assert.rejects(() => db.query(`update public.development_race_stages stage set day_number=18
    from public.development_race_editions edition where stage.race_edition_id=edition.id and edition.slug='prix-de-la-releve'
    and edition.season_id=$1`,[s7]),/sort des dates/);

  const blueprint = JSON.stringify([{name:"Plaine",stageType:"road",profileType:"flat",segments:[{terrainType:"flat",surfaceType:"asphalt",distanceKm:120,averageGradientPct:0}]}]);
  const validate = (day, slot, payload, format = "one_day") => scalar(`select private.validate_national_federation_race_blueprint(
    $1,null,$2,'regional',$3,$4,$5::jsonb)`,[s7,format,day,slot,payload]);
  for (const day of [1,8,18,20,24,34,35]) await assert.rejects(() => validate(day,"early",blueprint));
  await validate(33,"early",blueprint);
  const tour = JSON.stringify([...JSON.parse(blueprint),...JSON.parse(blueprint)]);
  await assert.rejects(() => validate(33,"late",tour,"stage_race"),/incompatible/);
  const blocked = await rows(`select day_number,protected_label from public.get_national_federation_race_workshop_slots($1)
    where unavailable and day_slot='early' order by day_number`,[s7]);
  assert.deepEqual(blocked.map(row=>row.day_number),[1,8,18,20,24,34,35]);
  await db.query(`insert into public.season_days(season_id,day_number,calendar_date)
    select id,day,starts_on+day-1 from public.seasons cross join generate_series(1,35) day where id=$1`,[s8]);
  assert.equal(await scalar("select protected_label from public.get_national_federation_race_workshop_slots($1) where day_number=24 and day_slot='early'",[s8]),"JQ");
  assert.equal(await scalar("select private.federation_event_day(6,'world_championship',26)"),26);
  assert.equal(await scalar("select private.federation_event_day(7,'world_championship',26)"),34);

  // Feed the old consecutive dates into the real S8 insert trigger. A federation
  // vote forces the full placement loop, including the break for J8 nationals.
  await db.exec("begin");
  await db.query(`insert into public.race_editions(race_id,season_id,race_category_id,status)
    select e.race_id,$2,e.race_category_id,'planned' from public.race_editions e join public.races r on r.id=e.race_id
    where e.season_id=$1 and r.slug=any($3::text[])`,[s7,s8,openingSlugs]);
  await db.query(`insert into public.stages(race_edition_id,season_day_id,stage_number,status,day_slot,departure_at)
    select e.id,d.id,old.stage_number,'planned',old.day_slot,d.calendar_date + time '14:00'
    from public.race_editions e join public.races r on r.id=e.race_id
    join jsonb_to_recordset($2::jsonb) old(slug text,stage_number integer,day_number integer,day_slot text) on old.slug=r.slug
    join public.season_days d on d.season_id=e.season_id and d.day_number=old.day_number
    where e.season_id=$1`,[s8,JSON.stringify(openingBefore)]);
  await checkOpening(s8);
  await scalar("select public.compact_planned_stage_races($1)",[s8]);
  await checkOpening(s8);
  await db.exec(`insert into public.national_federation_race_projects
    (id,country_id,status,activation_game_year,start_day_number,start_day_slot,stage_blueprint)
    values (gen_random_uuid(),gen_random_uuid(),'voting',8,14,'early','[{}]')`);
  assert.equal(await scalar("select private.prepare_long_season_race_calendar($1)",[s8]),0);
  await db.exec("set constraints all immediate");
  await checkOpening(s8);
  await db.exec("rollback");

  const peakStandardSlot = await scalar(`select max(stages)::integer from (
    select day.day_number,stage.day_slot,count(*) stages ${schedule}
    where race.competition_type='standard' group by day.day_number,stage.day_slot
  ) slots`);
  console.log(`S7 races: ${initialStageCount} stages preserved. Exact activation ${activatedInMs} ms. Peak standard stages per slot: ${peakStandardSlot}. 35-day layout, pro/junior championships, federation reservations, Monument dates and S7/S8 Giro dates verified.`);
} catch (error) {
  console.error(error.message, error.detail ?? "", error.where?.split("\n").slice(-7).join("\n") ?? "",
    error.stack?.split("\n").find(line => line.includes("test-long-season-race-calendar-sql.mjs:")) ?? "");
  process.exitCode = 1;
} finally {
  await db.close();
}
