// Isolated PostgreSQL only. Never connect this fixture to the live game.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";

const modulePath = process.argv[2];
if (!modulePath || !isAbsolute(modulePath)) {
  throw new Error("Provide the absolute path to an isolated PGlite module.");
}
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const owner = id(1);
const junior = id(2);
const teammate = id(3);
const validRace = id(10);
const secondRace = id(11);
const closedRace = id(12);
const automaticRace = id(13);
const withdrawnRace = id(14);
const manualNationalRace = id(15);
const otherSeasonRace = id(16);
const completedRace = id(17);
const newRace = id(18);
const laterRace = id(19);
const edit = (raceEditionId, ...riderIds) => ({ raceEditionId, riderIds });

const readMigration = (name) =>
  readFile(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8");
const selectRegistrations = async () => {
  await db.exec("reset role");
  const result = await db.query(`
    select registration.race_edition_id as race, rider.academy_rider_id as rider
    from public.development_race_registrations as registration
    join public.development_race_registration_riders as rider
      on rider.registration_id = registration.id
    order by race, rider
  `);
  await db.exec("set role authenticated");
  return result.rows;
};
const batch = async (updates) =>
  (await db.query(
    "select public.register_current_development_races($1::jsonb) as count",
    [JSON.stringify(updates)],
  )).rows[0].count;
const unenteredBatch = async (updates) =>
  (await db.query(
    "select public.register_unentered_current_development_races($1::jsonb) as count",
    [JSON.stringify(updates)],
  )).rows[0].count;

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create table public.seasons (
      id uuid primary key, status text, current_day_number int, game_year int
    );
    create table public.development_teams (
      id uuid primary key, team_id uuid, season_id uuid, status text
    );
    create table public.development_race_editions (
      id uuid primary key, season_id uuid, name text, status text,
      start_day_number int, selection_mode text, selection_minimum int,
      selection_maximum int, competition_type text
    );
    create table public.development_team_roster (
      development_team_id uuid, academy_rider_id uuid
    );
    create table public.development_race_registrations (
      id uuid default gen_random_uuid() primary key,
      development_team_id uuid, race_edition_id uuid, status text,
      updated_at timestamptz, unique (development_team_id, race_edition_id)
    );
    create table public.development_race_registration_riders (
      registration_id uuid, academy_rider_id uuid,
      primary key (registration_id, academy_rider_id)
    );
    create function public.current_user_manages_team(uuid)
    returns boolean language sql stable as $$
      select auth.uid() = $1
    $$;
    grant select on table public.development_race_editions to authenticated;
  `);
  await db.exec(await readMigration("20260812131000_fix_development_race_registration_context"));
  const seasonThree = await readMigration("20260825140000_add_season_three_junior_competition");
  await db.exec(seasonThree.slice(
    seasonThree.indexOf("alter function public.register_current_development_race(uuid, uuid[])"),
    seasonThree.indexOf("-- CLASSEMENTS PRÉ-AGRÉGÉS"),
  ));
  await db.exec(await readMigration("20261113120000_batch_development_race_registrations"));
  const automaticRegistration = await readMigration("20261210140000_register_unentered_development_races");
  assert.match(automaticRegistration, /for update of edition\s*\) into v_locked_edition_ids;\s*select jsonb_agg[\s\S]*?from public\.development_race_registrations/);
  await db.exec(automaticRegistration);
  await db.exec(`
    insert into public.seasons values ('${id(4)}', 'active', 8, 5), ('${id(7)}', 'planned', 1, 6);
    insert into public.development_teams values ('${id(5)}', '${owner}', '${id(4)}', 'active');
    insert into public.development_team_roster values ('${id(5)}', '${junior}'), ('${id(5)}', '${teammate}');
    insert into public.development_race_editions values
      ('${validRace}', '${id(4)}', 'Classique junior', 'planned', 9, 'manual', 1, 2, 'open'),
      ('${secondRace}', '${id(4)}', 'Tour junior', 'planned', 10, 'manual', 1, 2, 'open'),
      ('${closedRace}', '${id(4)}', 'Course close', 'planned', 8, 'manual', 1, 2, 'open'),
      ('${automaticRace}', '${id(4)}', 'Sélection fédérale', 'planned', 11, 'automatic', 1, 2, 'world_road'),
      ('${withdrawnRace}', '${id(4)}', 'Course retirée', 'planned', 12, 'manual', 1, 2, 'open'),
      ('${manualNationalRace}', '${id(4)}', 'Championnat national', 'planned', 13, 'manual', 1, 2, 'national_road'),
      ('${otherSeasonRace}', '${id(7)}', 'Autre saison', 'planned', 14, 'manual', 1, 2, 'open'),
      ('${completedRace}', '${id(4)}', 'Course terminée', 'completed', 15, 'manual', 1, 2, 'open'),
      ('${newRace}', '${id(4)}', 'Première course libre', 'planned', 16, 'manual', 1, 2, 'open'),
      ('${laterRace}', '${id(4)}', 'Seconde course libre', 'planned', 17, 'manual', 1, 2, 'open');
    set role anon;
  `);
  await assert.rejects(() => batch([edit(validRace, junior)]), /permission denied/);
  await assert.rejects(() => unenteredBatch([edit(validRace, junior)]), /permission denied/);
  await db.exec("reset role; set role service_role");
  await assert.rejects(() => unenteredBatch([edit(validRace, junior)]), /permission denied/);
  await db.exec("reset role; set role authenticated");
  await assert.rejects(() => batch([edit(validRace, junior)]), /authentifié/);
  await assert.rejects(() => unenteredBatch([edit(validRace, junior)]), /authentifié/);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id(6)]);
  await assert.rejects(() => batch([edit(validRace, junior)]), /Constituez d’abord/);
  await assert.rejects(() => unenteredBatch([edit(validRace, junior)]), /Constituez d’abord/);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [owner]);
  await assert.rejects(() => batch([edit(validRace, junior), edit(validRace, teammate)]), /qu’une fois/);
  await assert.rejects(() => batch([edit(validRace)]), /invalide/);
  await assert.rejects(() => batch([edit(validRace, junior), edit(closedRace, junior)]), /Course close · Les inscriptions sont closes/);
  assert.deepEqual(await selectRegistrations(), []);
  await assert.rejects(() => batch([edit(validRace, junior), edit(secondRace, id(99))]), /Tour junior · La sélection contient un junior extérieur/);
  assert.deepEqual(await selectRegistrations(), []);
  await assert.rejects(() => batch([edit(validRace, junior), edit(automaticRace, junior)]), /Sélection fédérale · Cette sélection nationale/);
  assert.deepEqual(await selectRegistrations(), []);

  const validUpdates = [edit(secondRace, teammate), edit(validRace, junior, teammate)];
  assert.equal(await batch(validUpdates), 2);
  const expected = [
    { race: validRace, rider: junior },
    { race: validRace, rider: teammate },
    { race: secondRace, rider: teammate },
  ];
  assert.deepEqual(await selectRegistrations(), expected);
  assert.equal(await batch(validUpdates), 2);
  assert.deepEqual(await selectRegistrations(), expected);
  assert.equal(await batch([edit(validRace, teammate)]), 1);
  assert.deepEqual(await selectRegistrations(), expected.slice(1));

  await db.exec(`
    reset role;
    insert into public.development_teams values ('${id(20)}', '${id(6)}', '${id(4)}', 'active');
    insert into public.development_race_registrations (development_team_id, race_edition_id, status)
    values ('${id(5)}', '${withdrawnRace}', 'withdrawn'), ('${id(20)}', '${newRace}', 'registered');
    set role authenticated;
  `);
  for (const invalid of [null, {}, [], [edit(newRace)], [edit("not-an-id", junior)],
    [edit(newRace, ...Array(7).fill(junior))], Array(101).fill(edit(newRace, junior))]) {
    await assert.rejects(() => unenteredBatch(invalid), /invalide/);
  }
  await assert.rejects(() => unenteredBatch([edit(newRace, junior), edit(newRace, teammate)]), /qu’une fois/);
  await assert.rejects(() => unenteredBatch([edit(newRace, junior), edit(laterRace, id(99))]), /Seconde course libre · La sélection contient un junior extérieur/);
  assert.deepEqual(await selectRegistrations(), expected.slice(1));

  const automaticUpdates = [edit(newRace, junior), edit(validRace, junior), edit(withdrawnRace, junior),
    edit(closedRace, junior), edit(automaticRace, junior), edit(manualNationalRace, junior),
    edit(otherSeasonRace, junior), edit(completedRace, junior)];
  assert.equal(await unenteredBatch(automaticUpdates), 1);
  assert.equal(await unenteredBatch(automaticUpdates), 0);
  assert.deepEqual(await selectRegistrations(), [...expected.slice(1), { race: newRace, rider: junior }]);
  await db.exec("reset role");
  assert.equal((await db.query(
    "select status from public.development_race_registrations where race_edition_id = $1", [withdrawnRace],
  )).rows[0].status, "withdrawn");
  console.log("Dev Team manual and automatic batches verified with atomic rollback and preservation of existing entries.");
} finally {
  await db.close();
}
