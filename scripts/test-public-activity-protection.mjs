// Isolated PostgreSQL fixtures only. No connection to the game database.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const modulePath = process.argv[2] ?? "C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js";
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const install = (name) => db.exec(readFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8"));
const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
const value = async (sql, params = []) => (await rows(sql, params))[0].result;
const browser = "00000000-0000-4000-8000-000000000001";
const player = "00000000-0000-4000-8000-000000000002";
const director = "00000000-0000-4000-8000-000000000003";
const presenceClient = "a".repeat(64);
const webClient = "b".repeat(64);
const alternateClient = "c".repeat(64);

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create schema private;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
    create table public.player_daily_activity(auth_user_id uuid, last_seen_at timestamptz);
    create table public.sporting_directors(id uuid, auth_user_id uuid, display_name text, username text, status text);
    create table public.alpha_bot_managers(sporting_director_id uuid);
  `);
  await db.query("insert into auth.users values ($1)", [player]);
  await db.query("insert into public.sporting_directors values ($1, $2, 'Rider test', 'profile', 'active')", [director, player]);
  await install("20261002181000_persist_bounded_performance_samples");
  await install("20261012160000_header_site_presence");
  await install("20261203140400_protect_public_activity");

  const canExecute = (role, signature) => value(
    "select has_function_privilege($1, $2::regprocedure, 'EXECUTE') as result",
    [role, signature],
  );
  const protectedRpcNames = [
    "public.record_protected_site_browser_presence(uuid,uuid,text)",
    "public.record_protected_web_performance_samples(jsonb,text,text)",
    "public.prune_performance_samples()",
  ];
  for (const signature of protectedRpcNames) {
    assert.equal(await canExecute("anon", signature), false);
    assert.equal(await canExecute("authenticated", signature), false);
    assert.equal(await canExecute("service_role", signature), true);
  }
  const legacyPresence = "public.record_site_browser_presence(uuid)";
  assert.equal(await canExecute("anon", legacyPresence), true);

  await db.exec("set role service_role");
  const results = await rows(`
    select public.record_protected_site_browser_presence($1,$2,$3) as result
    from generate_series(1,61);
  `, [browser, player, presenceClient]);
  const playerPresence = { total: 1, visitors: 0, players: [{ id: director, name: "Rider test" }] };
  assert.equal(results.filter(({ result }) => result === null).length, 1);
  assert.deepEqual(results.find(({ result }) => result !== null).result, playerPresence);
  assert.deepEqual(await value(
    "select public.record_protected_site_browser_presence($1,null,$2) as result",
    [browser, alternateClient],
  ), { total: 1, visitors: 1, players: [] });

  const sample = { source: "web", route: "/", metric: "FCP", value: 10, device: "mobile", ok: true };
  const batch = JSON.stringify(Array.from({ length: 10 }, () => sample));
  const admitted = await rows(`
    select public.record_protected_web_performance_samples($1,'test',$2) as result
    from generate_series(1,33);
  `, [batch, webClient]);
  assert.equal(admitted.reduce((total, { result }) => total + result, 0), 320);
  assert.equal(await value(
    "select public.record_protected_web_performance_samples($1,'test',$2) as result",
    [batch, alternateClient],
  ), 10);
  assert.equal(await value(
    "select public.record_performance_samples($1,'test') as result",
    [JSON.stringify([{ ...sample, source: "rpc", device: "server" }])],
  ), 1);
  await db.exec("reset role");

  await db.exec(`
    insert into private.public_activity_budgets values ('presence', repeat('d',64), now() - interval '3 days', 1);
    insert into public.site_browser_presence(browser_id,last_seen_at)
    values ('00000000-0000-4000-8000-000000000004', now() - interval '2 days');
  `);
  await db.exec("set role service_role");
  assert.equal(await value("select public.prune_performance_samples() as result"), 0);
  await db.exec("reset role");
  assert.equal(await value("select count(*)::int as result from private.public_activity_budgets where client_hash=repeat('d',64)"), 0);
  assert.equal(await value("select count(*)::int as result from public.site_browser_presence"), 1);
  await install("20261203140600_retire_public_presence_rpc");
  assert.equal(await canExecute("anon", legacyPresence), false);
  assert.equal(await canExecute("authenticated", legacyPresence), false);

  console.log("Public activity quotas, service ACLs, bounded cleanup and rollout compatibility verified in isolated PostgreSQL.");
} finally {
  await db.close();
}
