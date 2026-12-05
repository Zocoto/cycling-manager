// Runs against an isolated, in-memory PostgreSQL database.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";

const modulePath = process.argv[2];
assert(modulePath && isAbsolute(modulePath) && modulePath.replaceAll("\\", "/").endsWith("/@electric-sql/pglite/dist/index.js"));
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const migration = (name) => readFile(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8");
const id = (n) => `d0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [team, otherTeam, season, first, second, foreign, account, otherAccount, assistant] = Array.from({ length: 9 }, (_, i) => id(i + 1));
const rows = async (sql, args) => (await db.query(sql, args)).rows;
const scalar = async (sql, args) => Object.values((await rows(sql, args))[0])[0];
const save = (groupId, name, riderIds) => scalar("select public.save_current_team_rider_group($1, $2, $3)", [groupId, name, riderIds]);
const remove = (groupId) => scalar("select public.delete_current_team_rider_group($1)", [groupId]);
const groups = () => rows("select * from public.get_current_team_rider_groups()");
const login = async (user) => {
  await db.exec("reset role");
  await scalar("select set_config('request.jwt.claim.sub', $1, false)", [user]);
  await db.exec("set role authenticated");
};

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema private;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create table public.teams (id uuid primary key, status text);
    create table public.seasons (id uuid primary key, game_year integer, status text);
    create table public.sporting_directors (id uuid primary key, auth_user_id uuid, status text);
    create table public.team_manager_assignments (sporting_director_id uuid, team_id uuid, role text, status text);
    create table public.riders (id uuid primary key, status text);
    create table public.rider_contracts (rider_id uuid, team_id uuid, start_season_id uuid, end_season_id uuid, status text);
  `);
  const rosterMigration = await migration("20261202125000_release_team_roster_overflow");
  const rosterHelper = rosterMigration.slice(rosterMigration.indexOf("create function private.get_team_active_roster_rider_ids("),
    rosterMigration.indexOf("create function private.get_team_actual_roster_overflow("));
  await db.exec(rosterHelper);
  await db.exec(await migration("20261205120000_add_team_rider_groups"));
  await rows("insert into teams values ($1, 'active'), ($2, 'active')", [team, otherTeam]);
  await rows("insert into seasons values ($1, 6, 'active')", [season]);
  await rows("insert into sporting_directors values ($1, $1, 'active'), ($2, $2, 'active'), ($3, $3, 'active')", [account, otherAccount, assistant]);
  await rows("insert into team_manager_assignments values ($1, $4, 'general_manager', 'active'), ($2, $5, 'general_manager', 'active'), ($3, $4, 'assistant_manager', 'active')", [account, otherAccount, assistant, team, otherTeam]);
  await rows("insert into riders values ($1, 'active'), ($2, 'active'), ($3, 'active')", [first, second, foreign]);
  await rows("insert into rider_contracts values ($1, $4, $6, $6, 'active'), ($2, $4, $6, $6, 'active'), ($3, $5, $6, $6, 'active')", [first, second, foreign, team, otherTeam, season]);

  await db.exec("set role anon");
  await assert.rejects(groups, /permission denied/);
  await login(assistant);
  assert.deepEqual(await groups(), []);
  await assert.rejects(() => save(null, "Assistant", []), /rider_group_no_team/);

  await login(account);
  const hills = await save(null, "  Les   vallons  ", [first, second]);
  assert.equal(hills.name, "Les vallons");
  const classics = await save(null, "Classiques", [first]);
  assert.deepEqual(await groups(), [
    { id: classics.id, name: "Classiques", rider_ids: [first] },
    { id: hills.id, name: "Les vallons", rider_ids: [first, second] },
  ]);
  await assert.rejects(() => save(null, "classiques", []), /rider_group_duplicate/);
  await assert.rejects(() => save(hills.id, "Vallons", [foreign]), /rider_group_invalid_roster/);
  await assert.rejects(() => save(hills.id, "Vallons", [first, first]), /rider_group_invalid/);
  await assert.rejects(() => save(hills.id, "Vallons", [null]), /rider_group_invalid/);
  await assert.rejects(() => save(hills.id, "Vallons", [[first], [second]]), /rider_group_invalid/);
  await assert.rejects(() => save(hills.id, "\t\n", []), /rider_group_invalid/);
  await assert.rejects(() => save(hills.id, "A".repeat(41), []), /rider_group_invalid/);
  assert.equal((await groups()).find((group) => group.id === hills.id).name, hills.name);
  const renamed = await save(hills.id, "Montagne", [second]);
  assert.deepEqual(renamed, { id: hills.id, name: "Montagne", riderIds: [second] });

  await login(otherAccount);
  assert.deepEqual(await groups(), []);
  assert.equal(await remove(hills.id), false);
  await assert.rejects(() => save(hills.id, "Groupe adverse", [foreign]), /rider_group_not_found/);
  await assert.rejects(() => rows("select * from private.team_rider_groups"), /permission denied/);

  await db.exec("reset role");
  await rows("update rider_contracts set team_id = $1 where rider_id = $2", [otherTeam, second]);
  await login(account);
  assert.deepEqual((await groups()).find((group) => group.id === hills.id).rider_ids, []);
  assert.equal(await remove(hills.id), true);
  assert.equal(await remove(hills.id), false);
  for (let n = 0; n < 19; n++) await save(null, `Groupe ${n}`, []);
  await assert.rejects(() => save(null, "Groupe de trop", []), /rider_group_limit/);
  assert.equal((await groups()).length, 20);
  assert.equal(await remove(classics.id), true);
  assert.deepEqual((await save(null, "Remplacement", [])).riderIds, []);

  console.log("Team rider groups verified: ownership, active roster scope, multi-membership, editing, deletion and limits.");
} finally {
  await db.close();
}
