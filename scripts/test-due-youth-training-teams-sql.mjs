import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";

const modulePath = process.argv[2];
if (!modulePath || !isAbsolute(modulePath) || !modulePath.replaceAll("\\", "/").endsWith("/@electric-sql/pglite/dist/index.js")) {
  throw new Error("An absolute isolated PGlite module is required.");
}
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const id = (number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create table public.seasons (id uuid primary key, game_year smallint, current_day_number smallint, status text);
    create table public.season_days (id uuid primary key, season_id uuid, day_number smallint);
    create table public.youth_academy_riders (
      id uuid primary key, team_id uuid, status text, training_mode text, pending_training_mode text,
      pending_training_mode_after_season_id uuid, pending_training_mode_after_day_number smallint
    );
    create table public.youth_academy_training_sessions (
      academy_rider_id uuid, season_id uuid, season_day_id uuid, slot text,
      primary key (academy_rider_id, season_day_id, slot)
    );
    grant select on all tables in schema public to service_role;
  `);
  await db.exec(readFileSync(new URL("../supabase/migrations/20261209130500_select_due_youth_training_teams.sql", import.meta.url), "utf8"));
  const loadWork = async (includeDueTeams) => (await db.query(
    "select * from public.get_current_youth_automatic_training_work($1)", [includeDueTeams],
  )).rows;
  assert.deepEqual(await loadWork(true), []);
  // Use day 30 to cover the existing fifth-week calendar.
  const [season, previousSeason, today, yesterday] = [1, 2, 10, 11].map(id);
  await db.query("insert into seasons values ($1,7,30,'active'), ($2,6,28,'completed')", [season, previousSeason]);
  assert.deepEqual((await loadWork(true))[0].due_team_ids, []);
  await db.query("insert into season_days values ($1,$3,30), ($2,$3,29)", [today, yesterday, season]);

  const riders = [
    [1, 101, "active", "automatic", null, null, null],
    [2, 101, "recruited", "automatic", null, null, null],
    [3, 102, "active", "automatic", null, null, null],
    [4, 103, "active", "manual", "automatic", season, 30],
    [5, 104, "active", "manual", "automatic", season, 31],
    [6, 105, "recruited", "manual", "automatic", previousSeason, 35],
    [7, 106, "promoted", "automatic", null, null, null],
    [8, 107, "active", "manual", null, null, null],
    [9, 108, "active", "automatic", null, null, null],
    [10, 109, "active", "automatic", null, null, null],
    [11, 110, "active", "automatic", "manual", season, 30],
  ];
  for (const [rider, team, ...fields] of riders) {
    await db.query("insert into youth_academy_riders values ($1,$2,$3,$4,$5,$6,$7)", [id(rider), id(team), ...fields]);
  }
  // Already trained, prior day only, manual slot only, and a pending switch
  // after today's automatic session. Compare against the old cron selector.
  const sessions = [[3, today, "automatic"], [9, yesterday, "automatic"], [10, today, "morning"], [11, today, "automatic"]];
  for (const [rider, day, slot] of sessions) {
    await db.query("insert into youth_academy_training_sessions values ($1,$2,$3,$4)", [id(rider), season, day, slot]);
  }
  const trained = new Set(sessions.filter(([, day, slot]) => day === today && slot === "automatic").map(([rider]) => rider));
  const expected = [...new Set(riders.filter(([rider, , status, mode, pending, afterSeason, afterDay]) =>
    ["active", "recruited"].includes(status) && (
      (pending !== null && (afterSeason !== season || (afterDay ?? 29) <= 30)) ||
      (mode === "automatic" && !trained.has(rider))
    ),
  ).map(([, team]) => id(team)))].sort();
  assert.deepEqual(expected, [101, 103, 105, 108, 109, 110].map(id));
  assert.deepEqual(await loadWork(false), [{ season_id: season, game_year: 7, current_day_number: 30, due_team_ids: [] }]);
  assert.deepEqual(await loadWork(true), [{ season_id: season, game_year: 7, current_day_number: 30, due_team_ids: expected }]);
  await db.exec("set role service_role");
  assert.deepEqual((await loadWork(true))[0].due_team_ids, expected);
  await db.exec("reset role; set role authenticated");
  await assert.rejects(loadWork(true), /permission denied/);
  await db.exec("reset role; set role anon");
  await assert.rejects(loadWork(true), /permission denied/);
  await db.exec("reset role");
  // A catch-up run can pick up a newly recruited rider on the next pass.
  await db.query("insert into youth_academy_riders values ($1,$2,'recruited','automatic',null,null,null)", [id(12), id(111)]);
  assert.deepEqual((await loadWork(true))[0].due_team_ids, [...expected, id(111)]);
  console.log("Automatic youth training preflight matches the old eligibility rules and remains service-only.");
} finally {
  await db.close();
}
