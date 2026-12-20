// Isolated in-memory database only. No Supabase connection or credentials.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";

const modulePath = process.argv[2] ?? process.env.PGLITE_MODULE ?? "";
if (!isAbsolute(modulePath) || !modulePath.replaceAll("\\", "/").endsWith("/@electric-sql/pglite/dist/index.js")) {
  throw Error("An absolute isolated PGlite module is required.");
}
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create table public.rider_condition_states (
      rider_id uuid, season_day_id uuid, morale numeric, form numeric, updated_at timestamptz,
      unique (rider_id, season_day_id)
    );
    grant select on public.rider_condition_states to service_role;
    create table public.rider_contracts (team_id uuid, rider_id uuid, status text);
    create function public.current_user_manages_team(p_team_id uuid) returns boolean language sql
      as $$select p_team_id = '${id(51)}'::uuid$$;
    insert into public.rider_contracts values
      ('${id(51)}', '${id(1)}', 'active'), ('${id(51)}', '${id(2)}', 'planned'),
      ('${id(52)}', '${id(3)}', 'active');
    insert into public.rider_condition_states values
      ('${id(1)}', '${id(11)}', 0, 77.32, '2026-12-01 10:00:00+00'),
      ('${id(1)}', '${id(12)}', 98, 79.21, '2026-12-02 10:00:00+00'),
      ('${id(2)}', '${id(18)}', 83, 54, '2026-12-03 10:00:00+00'),
      ('${id(2)}', '${id(15)}', 78, 66, '2026-12-01 10:00:00+00'),
      ('${id(3)}', '${id(12)}', 92, 0, '2026-12-02 12:00:00+00');
  `);
  await db.exec(await readFile(new URL("../supabase/migrations/20261220141000_compact_race_conditions_and_viewer.sql", import.meta.url), "utf8"));
  const conditions = async (formDay) => (await db.query(
    "select * from public.get_race_calendar_conditions($1, $2, $3)",
    [[1, 2, 1, 3, 4].map(id), [11, 15, 18].map(id), formDay],
  )).rows;
  const contractIds = async (teamId) => (await db.query(
    "select * from public.get_my_active_race_rider_ids($1)", [id(teamId)],
  )).rows;
  await db.exec("set role service_role");
  const rows = await conditions(id(12));
  assert.deepEqual(rows.map((r) => [r.rider_id, r.morale, r.form]), [
    [id(1), "0", "79.21"], [id(2), "78", null], [id(3), null, "0"], [id(4), null, null],
  ]);
  assert.equal(rows[0].updated_at.toISOString(), "2026-12-02T10:00:00.000Z");
  assert.equal((await conditions(id(11)))[0].form, "77.32");
  assert.ok((await conditions(null)).every((row) => row.form === null && row.updated_at === null));
  await db.exec("set role authenticated");
  await assert.rejects(conditions(id(12)), /permission denied/);
  await assert.rejects(db.query("select * from public.rider_contracts"), /permission denied/);
  assert.deepEqual(await contractIds(51), [{ rider_id: id(1) }]);
  assert.deepEqual(await contractIds(52), []);
  await db.exec("set role anon");
  await assert.rejects(contractIds(51), /permission denied/);
  console.log("Race calendar SQL passed (day rollover, missing days, optional form, roles and ownership).");
} finally {
  await db.close();
}
