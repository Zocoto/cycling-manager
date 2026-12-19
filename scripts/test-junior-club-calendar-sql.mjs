// Isolated PostgreSQL only. No live database or season snapshots required.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";

const modulePath = process.argv[2];
assert(isAbsolute(modulePath), "Pass the absolute path to the PGlite module.");
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const read = name => readFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8").replaceAll("\r", "");
const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
const scalar = async (sql, params) => Object.values((await rows(sql, params))[0])[0];
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function between(sql, start, end) {
  const first = sql.indexOf(start);
  const last = sql.indexOf(end, first + start.length);
  assert(first >= 0 && last > first, `Missing SQL section: ${start}`);
  return sql.slice(first, last);
}
function definition(sql, name) {
  return between(sql, `create or replace function ${name}(`, "$$;") + "$$;";
}

const original = read("20260812130000_create_development_team");
const juniors = read("20260825140000_add_season_three_junior_competition");
const longSeason = read("20261206121000_schedule_long_season_races");
const update = read("20261219120000_extend_junior_club_calendar");
const generate = year => scalar("select public.ensure_development_race_calendar($1)", [id(year)]);
const editions = year => rows(`
  select e.id, e.slug, e.start_day_number, e.end_day_number, e.selection_mode,
    public.get_development_result_points(e.points_scale,e.race_format,'general',1) as first_place,
    array_agg(s.day_number order by s.stage_number) as days,
    array_agg(s.profile_type order by s.stage_number) as profiles
  from public.development_race_editions e join public.development_race_stages s on s.race_edition_id=e.id
  where e.season_id=$1 and e.competition_type='open'
  group by e.id order by e.start_day_number`, [id(year)]);

try {
  await db.exec(`
    create schema private;
    create schema auth;
    create role anon;
    create role authenticated;
    create role service_role;
    create table public.seasons(id uuid primary key, game_year integer, status text, current_day_number integer);
    create table public.development_teams(id uuid primary key, season_id uuid, team_id uuid, status text);
    create table public.development_team_roster(development_team_id uuid, academy_rider_id uuid);
    create table public.countries(id uuid, iso_alpha2 text, name text);
    create table public.youth_academy_riders(id uuid primary key, country_id uuid);
    create table public.national_federation_selection_slots(competition_code text, rider_category text,
      profile_label text, day_number smallint, active_from_game_year integer);
    insert into public.national_federation_selection_slots values
      ('world_championship_junior','junior','Route',26,3), ('world_championship_junior','junior','Chrono',26,3);
    insert into public.seasons values ('${id(6)}',6,'active',8),('${id(7)}',7,'planned',1),('${id(8)}',8,'planned',1);
    create function public.ensure_development_virtual_pool(uuid) returns integer language sql as $$select 0$$;
    create function public.ensure_federation_junior_championship_calendar(uuid) returns integer language sql as $$select 0$$;
    create function auth.uid() returns uuid language sql stable as $$select '${id(1)}'::uuid$$;
    create function public.current_user_manages_team(uuid) returns boolean language sql stable as $$select $1=auth.uid()$$;
    ${between(original, "create table public.development_race_editions", "create table public.development_race_results").replaceAll("and 28", "and 35")}
    alter table public.development_race_editions add column competition_type text, add column selection_mode text,
      add column points_scale text, add column reward_pool numeric;
    ${definition(juniors, "public.get_development_result_points")}
    ${definition(juniors, "public.ensure_development_race_calendar")}
    alter function public.ensure_development_race_calendar(uuid) rename to ensure_development_race_calendar_pre_federation_juniors;
    ${definition(read("20260904110000_federation_junior_championship_registrations"), "public.ensure_development_race_calendar")}
    ${definition(read("20260904016000_separate_s3_international_and_elite_calendar"), "public.align_development_international_calendar")}
    create trigger align_development_international_calendar_trigger before insert or update of start_day_number
      on public.development_race_editions for each row execute function public.align_development_international_calendar();
    ${definition(longSeason, "private.federation_event_day")}
    ${definition(longSeason, "private.long_season_protected_days")}
    ${definition(longSeason, "private.long_season_junior_open_start")}
    ${between(longSeason, "create function pg_temp.patch_s7_race_function", "do $legacy_calendar$")}
    do $setup$
    begin
      ${between(longSeason, "perform pg_temp.patch_s7_race_function('public.align_development_international_calendar", ";")};
      ${between(longSeason, "perform pg_temp.patch_s7_race_function('public.ensure_development_race_calendar_pre_federation_juniors", ";")};
    end;
    $setup$;
    ${between(longSeason, "create or replace function private.align_long_season_open_junior_edition", "create or replace function private.guard_long_season_race_stage")}
    ${between(longSeason, "create or replace function private.guard_long_season_development_calendar", "-- Repack one planned season")}
  `);

  await generate(6);
  const before = await editions(6);
  assert.equal(before.length, 12);
  await db.exec(update);
  assert.equal(await generate(6), 0);
  assert.deepEqual(await editions(6), before);
  assert.equal(await scalar("select count(*)::int from public.development_race_editions where season_id=$1", [id(7)]), 0);

  for (const year of [7, 8]) {
    assert.equal(await generate(year), 16); // 14 club events and two Worlds.
    const races = await editions(year);
    assert.deepEqual(races.map(r => [r.slug, r.days]), [
      ["classique-des-lacs-juniors", [9]], ["prix-de-la-releve", [10]], ["fleche-des-jeunes", [12]],
      ["tulpen-jeugdronde", [13]], ["paves-du-nord-juniors", [14]], ["nordlys-junior-classic", [15]],
      ["sakura-rising-race", [16]], ["chrono-europeen-u19", [17]], ["col-des-espoirs", [19]],
      ["tour-de-la-releve", [21, 22, 23]], ["piccolo-giro-juniores", [25, 26, 27, 28, 29]],
      ["vuelta-de-la-cantera", [30]], ["atlas-des-jeunes", [31]], ["coupe-des-sprinteurs", [32]],
    ]);
    assert.deepEqual(races[9].profiles, ["sprint", "time_trial", "mountain"]);
    assert.equal(new Set(races.flatMap(r => r.days)).size, 20);
    for (const race of races) {
      assert.equal(race.start_day_number, race.days[0]);
      assert.equal(race.end_day_number, race.days.at(-1));
      assert.equal(race.selection_mode, "manual");
      assert.equal(race.first_place, race.days.length === 5 ? 40 : race.days.length === 3 ? 30 : 20);
    }
    assert.equal(await scalar(`select count(*)::int from public.development_race_editions
      where season_id=$1 and is_world_championship and start_day_number=34`, [id(year)]), 2);
    assert.equal(await generate(year), 0);
    assert.deepEqual(await editions(year), races);
  }

  await db.exec(read("20260812131000_fix_development_race_registration_context"));
  await db.exec(between(juniors, "alter function public.register_current_development_race(uuid, uuid[])", "-- CLASSEMENTS PRÉ-AGRÉGÉS"));
  await db.exec(read("20261113120000_batch_development_race_registrations"));
  await db.exec(read("20261210140000_register_unentered_development_races"));
  const starters = [11,12,13,14].map(id);
  await db.exec(`
    update public.seasons set status='completed' where game_year=6;
    update public.seasons set status='active', current_day_number=8 where game_year=7;
    insert into public.development_teams values ('${id(2)}','${id(7)}','${id(1)}','active');
    insert into public.youth_academy_riders(id) select unnest(array['${starters.join("','")}']::uuid[]);
    insert into public.development_team_roster select '${id(2)}', id from public.youth_academy_riders;
  `);
  const lineup = (await editions(7)).map(r => ({raceEditionId:r.id, riderIds:starters}));
  const auto = () => scalar("select public.register_unentered_current_development_races($1::jsonb)", [JSON.stringify(lineup)]);
  assert.equal(await auto(), 14);
  assert.equal(await auto(), 0);
  assert.equal(await generate(7), 0);
  assert.equal(await scalar("select count(*)::int from public.development_race_registrations"), 14);
  await db.exec("update public.seasons set current_day_number=21 where game_year=7");
  await assert.rejects(() => scalar("select public.register_current_development_race($1,$2::uuid[])",
    [lineup[9].raceEditionId, starters]), /inscriptions sont closes/);
  console.log("Junior S6 preserved. S7/S8 verified: 14 club events, 20 distinct days, entry deadlines, points and repeatable auto-registration.");
} finally {
  await db.close();
}
