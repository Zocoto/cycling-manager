// Isolated PostgreSQL fixtures only. No connection to the game database.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const modulePath = process.argv[2] ?? "C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js";
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const migration = readFileSync(new URL(
  "../supabase/migrations/20261203140000_restrict_internal_game_settlement_rpcs.sql",
  import.meta.url,
), "utf8");
const signatures = [
  "public.get_daily_reward_training_multiplier(uuid,uuid)",
  "public.settle_due_daily_nutrition_recovery()",
  "public.settle_due_equipment_rnd_projects()",
  "public.settle_due_rider_performance_preparations()",
];

const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
const privileges = async (signature) => (await rows(`
  select has_function_privilege('anon', $1::regprocedure, 'EXECUTE') as anon,
         has_function_privilege('authenticated', $1::regprocedure, 'EXECUTE') as authenticated,
         has_function_privilege('service_role', $1::regprocedure, 'EXECUTE') as service_role
`, [signature]))[0];
const definitions = () => rows(`
  select signature, pg_get_functiondef(signature::regprocedure) as definition
  from unnest($1::text[]) as signature
  order by signature
`, [signatures]);

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    alter default privileges in schema public revoke execute on functions from public;
    create function public.get_daily_reward_training_multiplier(uuid, uuid) returns integer
      language sql security definer set search_path = '' as $$ select 2 $$;

    ${signatures.slice(1).map((signature) => `
      create function ${signature} returns integer
        language sql security definer set search_path = '' as $$ select 1 $$;
      revoke execute on function ${signature} from public, anon;
      grant execute on function ${signature} to authenticated, service_role;
    `).join("\n")}

    create function public.isolated_settlement_wrapper() returns integer
      language sql security definer set search_path = '' as $$
        select public.settle_due_equipment_rnd_projects();
      $$;
    revoke execute on function public.isolated_settlement_wrapper() from public;
    grant execute on function public.isolated_settlement_wrapper() to authenticated;

    create function public.isolated_public_rpc() returns integer language sql as $$ select 3 $$;
  `);

  assert.equal((await privileges(signatures[0])).anon, true);
  const before = await definitions();
  const existingPublicAccess = await privileges("public.isolated_public_rpc()");

  await db.exec(migration);

  for (const signature of signatures) {
    assert.deepEqual(await privileges(signature), {
      anon: false, authenticated: false, service_role: true,
    }, signature);
  }
  assert.deepEqual(await definitions(), before);
  assert.deepEqual(await privileges("public.isolated_public_rpc()"), existingPublicAccess);
  await db.exec("set role authenticated");
  assert.deepEqual(await rows("select public.isolated_settlement_wrapper() as folded_value"), [{ folded_value: 1 }]);
  await db.exec("reset role");
  await db.exec("set role service_role");
  assert.deepEqual(await rows("select public.settle_due_equipment_rnd_projects() as folded_value"), [{ folded_value: 1 }]);
  await db.exec("reset role");

  await db.exec(`
    create function public.isolated_future_rpc() returns integer language sql as $$ select 4 $$;
  `);
  assert.deepEqual(await privileges("public.isolated_future_rpc()"), {
    anon: false, authenticated: false, service_role: false,
  });
  await db.exec("grant execute on function public.isolated_future_rpc() to authenticated");
  assert.deepEqual(await privileges("public.isolated_future_rpc()"), {
    anon: false, authenticated: true, service_role: false,
  });
  console.log("Settlement ACLs, owner wrappers and explicit future grants verified in isolated PostgreSQL.");
} finally {
  await db.close();
}
