// Apply only the reviewed S5 capacity guard. Never creates or alters an entrant.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const mode = process.argv[2];
assert.ok(['--inspect', '--apply-reviewed', '--verify'].includes(mode));
assert.equal(readFileSync('supabase/.temp/project-ref', 'utf8').trim(), 'ikagfuchasnsakpouosg');
const version = '20261202170000', name = 'cap_season_five_gala_registrations';
const source = readFileSync(`supabase/migrations/${version}_${name}.sql`, 'utf8').replaceAll('\r\n', '\n');
const digest = value => createHash('md5').update(value).digest('hex');
const sha256 = createHash('sha256').update(source).digest('hex');
assert.equal(sha256, '0418375f31d012e6f8a35c9e9e0072a2f382619e59e305aa474d714f79bd4742', 'Migration changed: review and isolated concurrency tests required');
assert.ok(source.startsWith('begin;') && /commit;\s*$/.test(source));
assert.ok(source.includes("set local lock_timeout='1s'") && source.includes("set local statement_timeout='10s'"));
const require = createRequire(import.meta.url);
const binary = path.join(path.dirname(require.resolve('@supabase/cli-windows-x64/package.json')), 'bin/supabase.exe');
const folder = 'artifacts/gala-s5-capacity-20261202';
mkdirSync(folder, { recursive: true });
const quote = value => "'" + value.replaceAll("'", "''") + "'";
function query(sql) {
  const file = path.resolve(folder, 'reviewed-command.sql');
  writeFileSync(file, sql);
  const raw = execFileSync(binary, ['db', 'query', '--linked', '--file', file, '--output', 'json'], {
    encoding: 'utf8', timeout: 20000, maxBuffer: 150000,
  });
  return JSON.parse(raw.slice(raw.indexOf('{'))).rows;
}
function inspect() {
  return query(`begin read only;set local application_name='gala-s5-capacity-install-check';
set local statement_timeout='4s';set local lock_timeout='500ms';
select 1 database_ok,
 (select md5(statements[1]) from supabase_migrations.schema_migrations where version='${version}') recorded_hash,
 (select name from supabase_migrations.schema_migrations where version='${version}') recorded_name,
 pg_get_functiondef('public.get_current_season_five_gala_context()'::regprocedure) context_definition,
 (select jsonb_agg(jsonb_build_object('signature',oid::regprocedure::text,'hash',md5(pg_get_functiondef(oid)),'acl',proacl::text,'owner',proowner::regrole::text) order by oid::regprocedure::text)
  from pg_proc where oid in ('public.save_current_season_five_gala_registration(text,jsonb,text)'::regprocedure,'public.withdraw_current_season_five_gala_registration()'::regprocedure)) protected_functions,
 (select jsonb_build_object('acl',proacl::text,'owner',proowner::regrole::text) from pg_proc where oid='public.get_current_season_five_gala_context()'::regprocedure) context_permissions,
 (select jsonb_build_object('enabled',tgenabled::text,'definition',pg_get_triggerdef(oid)) from pg_trigger where tgrelid='public.season_gala_entries'::regclass and tgname='season_five_gala_program_capacity' and not tgisinternal) capacity_trigger,
 (select jsonb_build_object('securityDefiner',prosecdef,'volatile',provolatile::text,'config',proconfig,
   'anonDenied',not has_function_privilege('anon',oid,'execute'),
   'authenticatedDenied',not has_function_privilege('authenticated',oid,'execute'),
   'serviceDenied',not has_function_privilege('service_role',oid,'execute'))
  from pg_proc where oid=to_regprocedure('private.guard_season_five_gala_program_capacity()')) helper,
 (select jsonb_agg(jsonb_build_object('program',en.program,'teams',en.teams) order by en.program) from (
   select entry.program,count(*) teams from public.season_gala_entries entry
   join public.season_gala_editions edition on edition.id=entry.edition_id
   join public.seasons season on season.id=edition.source_season_id and season.game_year=5
   where edition.target_game_year=6 group by entry.program) en) counts;
commit;`)[0];
}
function summary(state) {
  return { databaseHealthy: state.database_ok === 1, recorded: state.recorded_name, counts: state.counts,
    trigger: state.capacity_trigger, helper: state.helper };
}
function verify(before, after) {
  assert.equal(after.database_ok, 1);
  assert.equal(after.recorded_hash, digest(source));
  assert.equal(after.recorded_name, name);
  assert.deepEqual(after.protected_functions, before.protected_functions);
  assert.deepEqual(after.context_permissions, before.context_permissions);
  assert.equal(after.capacity_trigger?.enabled, 'O');
  assert.match(after.capacity_trigger.definition, /BEFORE INSERT OR UPDATE OF edition_id, program/);
  assert.equal(after.helper?.securityDefiner, true);
  assert.equal(after.helper.volatile, 'v');
  for (const key of ['anonDenied', 'authenticatedDenied', 'serviceDenied']) assert.equal(after.helper[key], true);
  for (const setting of ['search_path=""', 'lock_timeout=1s', 'statement_timeout=5s']) assert.ok(after.helper.config.includes(setting));
  const addition = "    'programCapacity',(select jsonb_build_object('limit',22,'counts',jsonb_build_object(\n"
    + "      'pro-tour',count(*) filter (where entry.program='pro-tour'),\n"
    + "      'continental',count(*) filter (where entry.program='continental')))\n"
    + "      from public.season_gala_entries entry where entry.edition_id=v_edition.id),\n";
  assert.equal(after.context_definition, before.context_definition.replace("    'courseCounts',coalesce(", addition + "    'courseCounts',coalesce("));
  writeFileSync(path.join(folder, 'installation-receipt.json'), JSON.stringify({
    at: new Date().toISOString(), migration: version, sha256, ...summary(after),
    protectedFunctionsUnchanged: true, contextPermissionsUnchanged: true, testEntrantsCreated: false, registrationsRewritten: false,
  }, null, 2));
  console.log(JSON.stringify({ verified: true, ...summary(after) }));
}
if (mode === '--verify') {
  verify(JSON.parse(readFileSync(path.join(folder, 'baseline.json'), 'utf8')), inspect());
} else {
  const before = inspect();
  if (mode === '--inspect') console.log(JSON.stringify(summary(before)));
  else {
    assert.equal(before.database_ok, 1);
    assert.equal(before.recorded_hash, null, 'Existing receipt: inspect rather than replay');
    assert.equal(before.capacity_trigger, null, 'Unexpected existing trigger: inspect rather than overwrite');
    assert.equal(before.helper, null, 'Unexpected existing helper: inspect rather than overwrite');
    assert.equal(before.protected_functions.length, 2);
    assert.ok(!before.context_definition.includes("'programCapacity'"));
    assert.ok(!existsSync(path.join(folder, 'apply.started.json')), 'Prior attempt: inspect outcome; never automatically replay');
    writeFileSync(path.join(folder, 'baseline.json'), JSON.stringify(before, null, 2));
    writeFileSync(path.join(folder, 'apply.started.json'), JSON.stringify({ at: new Date().toISOString(), sha256 }), { flag: 'wx' });
    query(source.replace(/commit;\s*$/, () => `insert into supabase_migrations.schema_migrations(version,name,statements) values(${quote(version)},${quote(name)},array[${quote(source)}]);\ncommit;`));
    verify(before, inspect());
  }
}
