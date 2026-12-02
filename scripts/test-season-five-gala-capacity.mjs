// Real multi-session PostgreSQL only. This runner creates and stops its own
// fresh loopback cluster; it accepts no database URL or existing data directory.
// Usage: node scripts/test-season-five-gala-capacity.mjs <node_modules containing embedded-postgres and pg>
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import os from "node:os";

const modules = process.argv[2];
if (!modules || !path.isAbsolute(modules)) throw Error("Supply an absolute local node_modules directory (embedded-postgres and pg).");
const requireLocal = createRequire(path.join(modules, "gala-capacity-runner.cjs"));
const EmbeddedPostgres = requireLocal("embedded-postgres").default;
const pg = requireLocal("pg");
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readMigration = async (name) => (await readFile(path.join(repo, "supabase/migrations", name), "utf8")).replaceAll("\r\n", "\n");
const migrationName = "20261202170000_cap_season_five_gala_registrations.sql";
const migration = await readMigration(migrationName);
const baseline = await readMigration("20261121121547_wire_season_five_gala_registrations.sql");
const launch = await readMigration("20261123101500_open_season_five_gala_registrations.sql");
const programLock = await readMigration("20261123184527_lock_gala_programs_and_publish_startlists.sql");
const fixture = await readFile(path.join(repo, "supabase/tests/gala-s5-capacity-fixture.sql"), "utf8");
const runDir = await mkdtemp(path.join(os.tmpdir(), "gala-s5-capacity-pg-"));
const socket = createServer();
await new Promise((resolve, reject) => { socket.once("error", reject); socket.listen(0, "127.0.0.1", resolve); });
const port = socket.address().port;
await new Promise((resolve) => socket.close(resolve));
const options = { host: "127.0.0.1", port, user: "postgres", password: "isolated_gala_fixture_only", database: "postgres", connectionTimeoutMillis: 10000 };
const logs = [];
const server = new EmbeddedPostgres({ databaseDir: path.join(runDir, "data"), port,
  user: options.user, password: options.password, persistent: true, autoRehydrateSymlinks: true,
  initdbFlags: ["--encoding=UTF8"], postgresFlags: ["-c", "listen_addresses=127.0.0.1"],
  onLog: (message) => { logs.push(String(message).trim()); if (logs.length > 20) logs.shift(); },
});
const clients = [];
const connect = async () => { const client = new pg.Client(options); await client.connect(); clients.push(client); return client; };
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const edition = id(5);
const checks = [];
const check = (name) => { checks.push(name); console.log(`PASS ${name}`); };
function functionSql(name) {
  const start = baseline.indexOf(`create or replace function ${name}(`);
  assert.notEqual(start, -1, name);
  const end = baseline.indexOf("end;$$;", start);
  assert.notEqual(end, -1, name);
  return baseline.slice(start, end + "end;$$;".length);
}
const doPatch = (text) => {
  const start = text.indexOf("do $migration$");
  const end = text.indexOf("$migration$;", start + 1);
  assert(start >= 0 && end > start);
  return text.slice(start, end + "$migration$;".length);
};
let started = false;
try {
  await server.initialise();
  await server.start();
  started = true;
  const admin = await connect();
  await admin.query(fixture.split("-- GALA_TABLES --")[0]);
  for (const name of ["season_gala_editions", "season_gala_events", "season_gala_entries", "season_gala_entry_admissions", "season_gala_entry_riders"]) {
    const start = baseline.indexOf(`create table if not exists public.${name} (`);
    const end = baseline.indexOf("\n);", start);
    assert(start >= 0 && end > start, name);
    await admin.query(baseline.slice(start, end + 3));
  }
  await admin.query(fixture.split("-- GALA_TABLES --")[1]);
  for (const name of ["public.get_current_season_five_gala_context", "public.save_current_season_five_gala_registration", "public.withdraw_current_season_five_gala_registration"]) await admin.query(functionSql(name));
  await admin.query(doPatch(launch));
  await admin.query(doPatch(programLock));
  const before = (await admin.query("select pg_get_functiondef('public.save_current_season_five_gala_registration(text,jsonb,text)'::regprocedure) save,pg_get_functiondef('public.withdraw_current_season_five_gala_registration()'::regprocedure) withdraw")).rows[0];
  await admin.query(migration);
  await admin.query(migration); // Installation can be retried without rewriting entries.
  const after = (await admin.query("select pg_get_functiondef('public.save_current_season_five_gala_registration(text,jsonb,text)'::regprocedure) save,pg_get_functiondef('public.withdraw_current_season_five_gala_registration()'::regprocedure) withdraw")).rows[0];
  assert.deepEqual(after, before);
  check("migration is retryable and preserves save/withdraw RPC bodies");

  const actor = async (n) => {
    const client = await connect();
    await client.query("select set_config('request.jwt.claim.sub',$1,false)", [id(n)]);
    return client;
  };
  const player = await actor(100);
  const contender = await actor(101);
  const third = await actor(102);
  const selections = (n, program = "pro-tour") => Object.fromEntries([1, 2, 3].map((course) => [`${program}-${course}`, course === 1 ? Array.from({ length: 7 }, (_, i) => id(n * 100 + i)) : []]));
  const save = (client, n, program = "pro-tour", previous = null) => client.query("select public.save_current_season_five_gala_registration($1,$2::jsonb,$3) id", [program, JSON.stringify(selections(n, program)), previous]);
  const count = async (program = "pro-tour") => Number((await admin.query("select count(*) from public.season_gala_entries where edition_id=$1 and program=$2", [edition, program])).rows[0].count);
  const seed = async (quantity, program = "pro-tour", offset = 1) => admin.query(`insert into public.season_gala_entries(edition_id,auth_user_id,team_id,program)
    select $1,u.id,u.id,$2 from public.teams u where u.id between $3 and $4`, [edition, program, id(offset), id(offset + quantity - 1)]);
  const clear = async () => {
    await admin.query("truncate public.season_gala_entry_riders,public.season_gala_entry_admissions,public.season_gala_entries");
    await admin.query("update public.season_gala_editions set status='open',registration_opens_at=clock_timestamp()-interval '1 day',registration_closes_at=clock_timestamp()+interval '1 day' where id=$1", [edition]);
  };
  const fullError = (error) => error.code === "P0001" && error.message === "Cette catégorie du gala est complète (22 équipes maximum).";
  let context = (await player.query("select public.get_current_season_five_gala_context() context")).rows[0].context;
  assert.deepEqual(context.programCapacity, { limit: 22, counts: { "pro-tour": 0, continental: 0 } });
  await seed(21);
  await save(player, 100);
  assert.equal(await count(), 22);
  await assert.rejects(save(contender, 101), fullError);
  assert.equal(await count(), 22);
  await save(player, 100, "pro-tour", "pro-tour");
  assert.equal(await count(), 22);
  context = (await player.query("select public.get_current_season_five_gala_context() context")).rows[0].context;
  assert.deepEqual(context.programCapacity, { limit: 22, counts: { "pro-tour": 22, continental: 0 } });
  assert.equal(context.courseCounts["pro-tour-1"], 1); // The category counter is not a single race's lineup count.
  await assert.rejects(save(player, 100, "continental", "pro-tour"), /Retirez d’abord/);
  await assert.rejects(save(player, 100, "pro-tour", null), /Votre catégorie a changé/);
  check("22nd admitted, 23rd rejected; full-category edits and program/stale guards preserved; context counts whole entries");
  await player.query("select public.withdraw_current_season_five_gala_registration()");
  await save(contender, 101);
  assert.equal(await count(), 22);
  await save(player, 100, "continental");
  assert.equal(await count("continental"), 1);
  check("withdrawal releases a place and other category remains independent");

  await clear(); await seed(21);
  // Hold the 22nd admitted entry uncommitted; the second RPC must really wait.
  await player.query("begin");
  await save(player, 100);
  let settled = false;
  const waiting = save(contender, 101).then((value) => ({ value }), (error) => ({ error })).finally(() => { settled = true; });
  await sleep(120);
  assert.equal(settled, false);
  await player.query("commit");
  assert(fullError((await waiting).error));
  assert.equal(await count(), 22);
  check("real concurrent last-place RPCs: one admission only, waiter sees holder's commit");

  await clear(); await seed(21);
  await player.query("begin"); await save(player, 100);
  const afterRollback = save(contender, 101);
  await sleep(100); await player.query("rollback"); await afterRollback;
  assert.equal(await count(), 22);
  check("rollback releases capacity lock and allows waiting admission");

  await clear(); await seed(21);
  // A raw table writer represents an older RPC body or another server caller.
  await player.query("begin");
  await player.query("insert into public.season_gala_entries(edition_id,auth_user_id,team_id,program) values($1,$2,$2,'pro-tour')", [edition, id(100)]);
  const directWaiting = contender.query("insert into public.season_gala_entries(edition_id,auth_user_id,team_id,program) values($1,$2,$2,'pro-tour')", [edition, id(101)]).then(() => null, (error) => error);
  await sleep(100); await player.query("commit");
  assert(fullError(await directWaiting));
  assert.equal(await count(), 22);
  check("database trigger also serializes direct/older-RPC inserts");

  await clear();
  await player.query("begin");
  await player.query("select pg_advisory_xact_lock(hashtextextended('season-gala-s5-capacity:'||$1::text||':pro-tour',0))", [edition]);
  await admin.query("update public.season_gala_editions set registration_closes_at=clock_timestamp()+interval '220 milliseconds' where id=$1", [edition]);
  const late = save(contender, 101).then(() => null, (error) => error);
  await sleep(330); await player.query("commit");
  assert.match((await late).message, /inscriptions du gala sont closes/);
  assert.equal(await count(), 0);
  check("deadline is rechecked after the category lock wait");

  await clear();
  await player.query("begin isolation level repeatable read");
  await assert.rejects(save(player, 100), (error) => error.code === "40001");
  await player.query("rollback");
  await save(player, 100);
  await player.query("begin isolation level repeatable read");
  await save(player, 100, "pro-tour", "pro-tour");
  await player.query("commit");
  check("fixed-snapshot new admissions retry safely; existing edits remain allowed");

  await clear();
  await seed(22);
  await admin.query("alter table public.season_gala_entries disable trigger season_five_gala_program_capacity");
  await seed(1, "pro-tour", 100); // Model legacy data only in the isolated cluster.
  await admin.query("alter table public.season_gala_entries enable trigger season_five_gala_program_capacity");
  await save(player, 100, "pro-tour", "pro-tour");
  await assert.rejects(save(third, 102), fullError);
  assert.equal(await count(), 23);
  check("legacy entries over capacity are preserved, editable, and admit nobody new");

  await clear();
  await admin.query("insert into public.season_gala_entries(edition_id,auth_user_id,team_id,program) select $1,id,id,'pro-tour' from public.teams where id between $2 and $3", [id(6), id(1), id(23)]);
  assert.equal(Number((await admin.query("select count(*) from public.season_gala_entries where edition_id=$1", [id(6)])).rows[0].count), 23);
  const acl = (await admin.query("select has_function_privilege('authenticated','private.guard_season_five_gala_program_capacity()','execute') player,has_function_privilege('service_role','private.guard_season_five_gala_program_capacity()','execute') service")).rows[0];
  assert.deepEqual(acl, { player: false, service: false });
  check("other gala editions untouched; trigger helper cannot be invoked by application roles");
  const report = { isolated: true, engine: "PostgreSQL", version: (await admin.query("show server_version")).rows[0].server_version, checks, migration: migrationName, dataDirectory: path.join(runDir, "data") };
  await writeFile(path.join(runDir, "result.json"), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ ...report, resultPath: path.join(runDir, "result.json") }));
} catch (error) {
  console.error(logs.join("\n"));
  throw error;
} finally {
  await Promise.allSettled(clients.map((client) => client.end()));
  if (started) await server.stop();
}
