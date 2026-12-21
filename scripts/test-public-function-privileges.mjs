// Isolated in-memory PostgreSQL only. No environment files, game data or remote connections.
// node scripts/test-public-function-privileges.mjs <path to PGlite dist/index.js>
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const modulePath = process.argv[2];
if (!modulePath?.replaceAll("\\", "/").endsWith("/dist/index.js")) {
  throw new Error("Pass the local path to PGlite dist/index.js.");
}
const { PGlite } = await import(pathToFileURL(modulePath).href);
const migration = readFileSync(new URL(
  "../supabase/migrations/20261221131000_align_public_function_permissions.sql",
  import.meta.url,
), "utf8");
const db = new PGlite();
const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
const publicRpcs = [
  "public.get_public_referral_invitation(text)",
  "public.unsubscribe_marketing_emails(uuid)",
  "public.get_published_game_news(integer, uuid)",
  "public.get_active_site_release()",
];
const protectedRpcs = [
  "public.get_team_welcome_center_level(uuid)",
  "public.increment_fixture()",
  'public."Stamp Fixture"()',
];
const access = async (signature) => (await rows(`
  select has_function_privilege('visitor', $1::regprocedure, 'EXECUTE') as inherited,
         has_function_privilege('anon', $1::regprocedure, 'EXECUTE') as anon,
         has_function_privilege('authenticated', $1::regprocedure, 'EXECUTE') as authenticated,
         has_function_privilege('service_role', $1::regprocedure, 'EXECUTE') as service_role
`, [signature]))[0];
const snapshot = () => rows(`
  select p.oid, p.proowner, pg_get_functiondef(p.oid) as definition, p.proacl::text as acl
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prokind = 'f'
  order by p.oid
`);
const allRoles = { inherited: true, anon: true, authenticated: true, service_role: true };
const explicitPublic = { ...allRoles, inherited: false };
const restricted = { ...explicitPublic, anon: false };

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create role visitor;
    create schema private;
    create table public.fixture(id int primary key, touches int not null default 0);
    grant insert, select on public.fixture to authenticated, service_role;

    -- Simulate both a null ACL (built-in PUBLIC default) and a populated ACL with PUBLIC.
    create function public.get_team_welcome_center_level(p_team_id uuid) returns integer
      language sql stable security definer set search_path = '' as $$ select 3 $$;
    create function public.increment_fixture() returns trigger
      language plpgsql security definer set search_path = '' as $$
      begin new.touches := new.touches + 1; return new; end $$;
    create function public."Stamp Fixture"() returns trigger
      language plpgsql security definer set search_path = '' as $$
      begin new.touches := new.touches + 2; return new; end $$;
    grant execute on function public."Stamp Fixture"() to service_role;
    create trigger increment_fixture before insert on public.fixture
      for each row execute function public.increment_fixture();
    create trigger stamp_fixture before insert on public.fixture
      for each row execute function public."Stamp Fixture"();

    -- The migration must not broaden existing restrictions or change unrelated objects.
    create function public.already_locked() returns trigger
      language plpgsql security definer set search_path = '' as $$ begin return new; end $$;
    revoke execute on function public.already_locked() from public, anon, authenticated, service_role;
    create function private.unrelated() returns trigger
      language plpgsql security definer set search_path = '' as $$ begin return new; end $$;
    create function public.invoker_only() returns trigger
      language plpgsql security invoker set search_path = '' as $$ begin return new; end $$;
    create function public.get_team_welcome_center_level(text) returns integer
      language sql security invoker set search_path = '' as $$ select 0 $$;
    ${publicRpcs.map((signature) => `
      create function ${signature} returns integer
        language sql security definer set search_path = '' as $$ select 1 $$;
      revoke execute on function ${signature} from public;
      grant execute on function ${signature} to anon, authenticated, service_role;
    `).join("\n")}
  `);
  const before = await snapshot();
  for (const signature of protectedRpcs) assert.deepEqual(await access(signature), allRoles, signature);
  for (const signature of publicRpcs) assert.deepEqual(await access(signature), explicitPublic, signature);
  const targets = await rows("select unnest($1::regprocedure[])::oid as oid", [protectedRpcs]);
  const targetOids = new Set(targets.map(({ oid }) => oid));

  await db.exec(migration);
  const after = await snapshot();
  const omitTargetAcls = (functions) => functions.map((row) =>
    targetOids.has(row.oid) ? { ...row, acl: null } : row);
  assert.deepEqual(omitTargetAcls(after), omitTargetAcls(before), "only targeted function ACLs change");
  for (const signature of protectedRpcs) assert.deepEqual(await access(signature), restricted, signature);
  for (const signature of publicRpcs) assert.deepEqual(await access(signature), explicitPublic, signature);

  await db.exec(migration);
  assert.deepEqual(await snapshot(), after, "reapplying the migration must preserve permissions");
  await db.exec("set role anon");
  assert.deepEqual(await rows("select public.get_active_site_release() as result"), [{ result: 1 }]);
  await db.exec("reset role");
  for (const [id, role] of ["authenticated", "service_role"].entries()) {
    await db.exec(`set role ${role}`);
    assert.deepEqual(await rows("select public.get_team_welcome_center_level(null::uuid) as level"), [{ level: 3 }]);
    assert.deepEqual(await rows("insert into public.fixture(id) values ($1) returning touches", [id]), [{ touches: 3 }]);
    await db.exec("reset role");
  }
  console.log("PASS: explicit anonymous grants, restricted helper, trigger execution, scope and idempotence.");
} finally {
  await db.close();
}
