// Disposable in-memory PostgreSQL only. Never connects to Supabase.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

if (!process.argv[2]) throw Error("Pass the installed PGlite module path.");
const { PGlite } = await import(pathToFileURL(process.argv[2]).href);
const db = new PGlite();
const id = (number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;

const source = (name) => readFileSync(new URL(`../supabase/migrations/${name}`, import.meta.url), "utf8");
const helperSource = source("20261202125000_release_team_roster_overflow.sql");
const entryMigration = source("20261202125100_block_race_entry_for_overflow_roster.sql");

const setup = `
  create schema auth;
  create schema private;
  create role anon;
  create role authenticated;
  create role service_role;
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('race_entry_test.user',true),'')::uuid
  $$;
  create function auth.role() returns text language sql stable as $$
    select nullif(current_setting('race_entry_test.role',true),'')
  $$;

  create table sporting_directors(id uuid primary key, auth_user_id uuid, status text);
  create table team_manager_assignments(sporting_director_id uuid references sporting_directors,
    team_id uuid, role text, status text);
  create table seasons(id uuid primary key, game_year integer, status text);
  create table team_seasons(id uuid primary key, team_id uuid, season_id uuid references seasons, status text);
  create table riders(id uuid primary key, status text);
  create table rider_contracts(rider_id uuid references riders, team_id uuid, status text,
    start_season_id uuid references seasons, end_season_id uuid references seasons);
  create table races(id uuid primary key, competition_type text);
  create table race_editions(id uuid primary key, season_id uuid references seasons,
    race_id uuid references races, status text);
  create table race_registrations(id uuid primary key, team_season_id uuid references team_seasons,
    race_edition_id uuid references race_editions, status text, unique (team_season_id, race_edition_id));
  create table race_rosters(race_registration_id uuid references race_registrations, rider_id uuid references riders,
    status text, race_role text default 'auto', primary key (race_registration_id, rider_id));
  create function public.get_team_roster_limit(uuid) returns integer language sql stable as $$select 2$$;
  create function public.get_team_roster_base_limit(uuid) returns integer language sql stable as $$select 2$$;
  create function public.is_team_homegrown_rider(uuid, uuid) returns boolean language sql stable as $$select false$$;

  insert into seasons values ('${id(5)}',5,'active'),('${id(6)}',6,'planned'),('${id(7)}',7,'planned');
  insert into team_seasons values
    ('${id(15)}','${id(1)}','${id(5)}','active'),
    ('${id(16)}','${id(1)}','${id(6)}','planned'),
    ('${id(17)}','${id(1)}','${id(7)}','planned'),
    ('${id(26)}','${id(2)}','${id(6)}','planned');
  insert into sporting_directors values ('${id(41)}','${id(42)}','active'),('${id(43)}','${id(44)}','active');
  insert into team_manager_assignments values
    ('${id(41)}','${id(1)}','general_manager','active'),
    ('${id(43)}','${id(2)}','general_manager','active');
  insert into races values ('${id(50)}','standard'),('${id(51)}','national_road'),('${id(52)}','world_road');
  insert into race_editions values
    ('${id(55)}','${id(5)}','${id(50)}','registration_open'),
    ('${id(56)}','${id(6)}','${id(50)}','registration_open'),
    ('${id(57)}','${id(6)}','${id(50)}','registration_open'),
    ('${id(58)}','${id(6)}','${id(50)}','registration_open'),
    ('${id(59)}','${id(6)}','${id(50)}','registration_open'),
    ('${id(60)}','${id(6)}','${id(51)}','registration_open'),
    ('${id(61)}','${id(6)}','${id(52)}','registration_open'),
    ('${id(62)}','${id(6)}','${id(50)}','registration_open'),
    ('${id(63)}','${id(7)}','${id(50)}','registration_open'),
    ('${id(64)}','${id(6)}','${id(50)}','registration_open'),
    ('${id(65)}','${id(6)}','${id(50)}','completed');
  insert into riders (id,status) values
    ('${id(71)}','active'),('${id(72)}','active'),('${id(73)}','active'),
    ('${id(74)}','active'),('${id(75)}','retired'),('${id(76)}','active');
  insert into rider_contracts values
    ('${id(71)}','${id(1)}','active','${id(5)}','${id(7)}'),
    ('${id(72)}','${id(1)}','active','${id(5)}','${id(7)}'),
    ('${id(73)}','${id(1)}','active','${id(5)}','${id(7)}'),
    ('${id(74)}','${id(1)}','planned','${id(7)}','${id(7)}'),
    ('${id(75)}','${id(1)}','active','${id(5)}','${id(7)}'),
    ('${id(76)}','${id(1)}','completed','${id(5)}','${id(5)}');
`;

const login = (user, role = "authenticated") =>
  db.query("select set_config('race_entry_test.user',$1,false), set_config('race_entry_test.role',$2,false)",
    [user === null ? "" : id(user), role]);
const register = (registration, teamSeason, edition, status = "accepted") =>
  db.query("insert into race_registrations values ($1,$2,$3,$4)",
    [id(registration), teamSeason === null ? null : id(teamSeason), id(edition), status]);
const enter = (registration, rider, status = "selected") =>
  db.query("insert into race_rosters (race_registration_id,rider_id,status) values ($1,$2,$3)",
    [id(registration), id(rider), status]);
const registeredStatus = async (registration) =>
  (await db.query("select status from race_registrations where id=$1", [id(registration)])).rows[0]?.status;
const blocked = (promise) => assert.rejects(promise, (error) =>
  error.code === "CR001" && error.message ===
    "Votre effectif professionnel dépasse sa capacité. Libérez des places avant d’inscrire des coureurs à une course.");

try {
  await db.exec(setup);
  // Use the real three shared helpers without installing unrelated release RPCs.
  await db.exec(helperSource.slice(
    helperSource.indexOf("create function private.get_current_team_roster_arbitration_context()"),
    helperSource.indexOf("create function private.get_team_roster_arbitration_eligible_rider_ids("),
  ));
  await db.exec(entryMigration);
  await login(42);

  await register(101, 15, 55);
  await enter(101, 71);
  await register(102, 16, 56);
  await enter(102, 71);
  await enter(102, 72);
  await register(103, 16, 57, "withdrawn");
  await enter(103, 71, "withdrawn");
  await register(104, 16, 58, "pending");
  await enter(104, 72);

  await db.exec(`
    update seasons set status = case when game_year = 5 then 'completed' else 'active' end where game_year in (5,6);
    update team_seasons set status='active' where season_id='${id(6)}';
  `);
  assert.equal(await registeredStatus(102), "accepted", "existing J2 entries survive rollover");
  assert.equal(await registeredStatus(104), "pending", "existing wildcard request survives rollover");

  await blocked(register(105, 16, 59));
  await blocked(register(106, 16, 59, "pending"));
  await blocked(register(107, 17, 63));
  await blocked(db.query("update race_registrations set status='accepted' where id=$1", [id(103)]));
  await blocked(db.query("update race_registrations set race_edition_id=$1 where id=$2", [id(59), id(102)]));
  await blocked(enter(102, 73));
  await blocked(enter(104, 73));
  await blocked(db.query("update race_rosters set rider_id=$1 where race_registration_id=$2 and rider_id=$3",
    [id(73), id(102), id(72)]));
  assert.equal(await registeredStatus(103), "withdrawn");

  await db.query("update race_rosters set status='confirmed', race_role='leader' where race_registration_id=$1 and rider_id=$2",
    [id(102), id(71)]);
  await db.query("update race_rosters set status='withdrawn' where race_registration_id=$1 and rider_id=$2",
    [id(102), id(72)]);
  await db.query("update race_registrations set status='withdrawn' where id=$1", [id(104)]);
  assert.equal(await registeredStatus(104), "withdrawn", "withdrawals never require a reduction to capacity");

  await register(108, 16, 60);
  await enter(108, 71);
  await register(109, null, 61);
  await enter(109, 71);
  await register(110, 16, 65);
  await enter(110, 71);
  await register(111, 26, 59);

  await login(42, "service_role");
  await register(112, 16, 62, "pending");
  await enter(112, 72);
  await login(null, "");
  await db.query("update race_registrations set status='accepted' where id=$1", [id(112)]);
  await enter(112, 73);
  assert.equal(await registeredStatus(112), "accepted", "system processing continues");

  await login(44);
  await register(113, 26, 64);
  await login(42);
  await blocked(register(114, 16, 64));
  await db.query("update rider_contracts set status='terminated' where rider_id=$1", [id(73)]);
  await register(114, 16, 64);
  await enter(114, 71);
  await db.query("update race_registrations set status='accepted' where id=$1", [id(103)]);
  await db.query("update race_rosters set status='selected' where race_registration_id=$1 and rider_id=$2",
    [id(103), id(71)]);
  assert.equal(await registeredStatus(103), "accepted", "re-entry succeeds once the actual roster fits");

  const { rows } = await db.query(`
    select has_function_privilege('authenticated', 'private.assert_team_race_entry_roster_capacity(uuid,uuid)', 'execute') as accessible
  `);
  assert.equal(rows[0].accessible, false);
  console.log("Race-entry roster overflow guard passed in isolated PostgreSQL.");
} finally {
  await db.close();
}
