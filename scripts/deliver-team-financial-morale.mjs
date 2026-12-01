// Exact reviewed policy/schema delivery only. Never runs a live gameplay test.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import path from 'node:path';

const mode = process.argv[2];
const linked = path.resolve(process.argv[3] ?? '.');
assert([3, 4].includes(process.argv.length) && ['--preflight', '--apply-reviewed', '--verify'].includes(mode));
assert.equal(readFileSync(path.join(linked, 'supabase/.temp/project-ref'), 'utf8').trim(), 'ikagfuchasnsakpouosg');
const version = '20261201160017', name = 'add_team_financial_morale';
const source = readFileSync(`supabase/migrations/${version}_${name}.sql`, 'utf8').replaceAll('\r\n', '\n');
const sha256 = value => createHash('sha256').update(value).digest('hex');
const md5 = value => createHash('md5').update(value).digest('hex');
assert.equal(sha256(source), '5b993157ee66339774f527e0d2c9ec192ebe3b688db8a4d88fd87f994bf582b1', 'Reviewed migration changed');
assert(source.startsWith('begin;') && /commit;\s*$/.test(source));
assert(source.includes("set local lock_timeout = '500ms'") && source.includes("set local statement_timeout = '8s'"));
const dependencies = {
  'public.apply_rider_morale_event': '43f04e884cb3046b193890d12d5a8e44',
  'public.run_game_maintenance_task': '120fe2c395889241af2d4d6288536959',
  'public.settle_current_team_finances': '30da87ae8bb0cda60e4b9a185ab755e2',
  'public.settle_due_rider_morale': '9ac7ebf7b3c1f1ae666c46916148bb0c',
  'private.create_team_operational_message': 'fac1146a92771d0cb024471488dba4e4',
  'private.get_team_financial_director_projection': 'a2b05d150c3a24870707c34a59090844',
};
const newFunctions = [
  'private.get_team_financial_morale_due_credits',
  'private.settle_team_financial_morale',
  'public.settle_due_team_financial_morale',
];
const privateTables = ['team_financial_morale_control', 'team_financial_morale_states', 'rider_financial_morale_debits'];
const folder = path.resolve('artifacts/financial-morale-20261201');
mkdirSync(folder, {recursive: true});
const beforeFile = path.join(folder, 'delivery-before.json');
const require = createRequire(import.meta.url);
const binary = path.join(path.dirname(require.resolve('@supabase/cli-windows-x64/package.json')), 'bin/supabase.exe');
const quote = value => "'" + value.replaceAll("'", "''") + "'";
function query(sql) {
  const file = path.join(folder, 'delivery.sql');
  writeFileSync(file, sql);
  let raw;
  try {
    raw = execFileSync(binary, ['db', 'query', '--linked', '--workdir', linked, '--file', file, '--output', 'json'],
      {encoding: 'utf8', timeout: 25000, maxBuffer: 150000});
  } catch (error) {
    throw Error(`Bounded database command failed: ${error.status ?? error.code}; ${String(error.stderr ?? '').slice(0, 1000)}`);
  }
  return JSON.parse(raw.slice(raw.indexOf('{'))).rows;
}
const read = sql => query(`begin read only;set local statement_timeout='3s';set local lock_timeout='500ms';
set local application_name='financial-morale-delivery-readonly';${sql};commit;`);
function inspect() {
  const snapshot = read(`select jsonb_build_object(
    'functions', (select jsonb_agg(jsonb_build_object('key', n.nspname||'.'||p.proname,
      'definition', replace(pg_get_functiondef(p.oid),chr(13),''), 'acl', p.proacl::text, 'config', p.proconfig))
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname||'.'||p.proname in (${[...Object.keys(dependencies), ...newFunctions].map(quote).join(',')})),
    'tables', (select jsonb_agg(c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='private' and c.relname in (${privateTables.map(quote).join(',')})),
    'constraint', (select pg_get_expr(conbin,conrelid) from pg_constraint
      where conrelid='public.rider_morale_events'::regclass and conname='rider_morale_events_source_allowed'),
    'receipt', (select jsonb_build_object('name',name,'hash',md5(replace(statements[1],chr(13),'')))
      from supabase_migrations.schema_migrations where version='${version}')
  ) snapshot`)[0].snapshot;
  snapshot.functions?.sort((left, right) => left.key.localeCompare(right.key));
  snapshot.tables?.sort();
  return snapshot;
}
function expectedDefinition(previous) {
  return previous.key === 'public.apply_rider_morale_event'
    ? previous.definition.replace("'manual_adjustment'", "'manual_adjustment', 'financial_anxiety'")
    : previous.definition;
}
const current = inspect();
if (current.receipt) assert.deepEqual(current.receipt, {name, hash: md5(source)});
if (mode === '--preflight') {
  if (!current.receipt) {
    assert.equal(current.tables, null, 'Partial financial morale installation');
    assert.equal(current.functions.length, Object.keys(dependencies).length);
    for (const [key, hash] of Object.entries(dependencies)) {
      assert.equal(md5(current.functions.find(fn => fn.key === key)?.definition ?? ''), hash, `Dependency changed: ${key}`);
    }
    assert(current.constraint && !current.constraint.includes('financial_anxiety'));
    writeFileSync(beforeFile, JSON.stringify({sourceHash: sha256(source), ...current}, null, 2));
  }
  console.log(JSON.stringify({readOnly: true, alreadyInstalled: !!current.receipt, migration: version, sha256: sha256(source)}));
  process.exit(0);
}
const before = JSON.parse(readFileSync(beforeFile, 'utf8'));
assert.equal(before.sourceHash, sha256(source));
if (mode === '--apply-reviewed' && !current.receipt) {
  const beforeSnapshot = {...before};
  delete beforeSnapshot.sourceHash;
  assert.deepEqual(current, beforeSnapshot);
  query(source.replace(/commit;\s*$/, () => `insert into supabase_migrations.schema_migrations(version,name,statements)
    values('${version}','${name}',array[${quote(source)}]);commit;`));
}
const after = inspect();
assert.deepEqual(after.receipt, {name, hash: md5(source)});
assert.deepEqual([...after.tables].sort(), [...privateTables].sort());
for (const previous of before.functions) {
  const installed = after.functions.find(fn => fn.key === previous.key);
  assert.equal(installed?.definition, expectedDefinition(previous), `Unexpected function change: ${previous.key}`);
  assert.equal(installed.acl, previous.acl, `ACL changed: ${previous.key}`);
}
// PostgreSQL flattens nested OR expressions while rendering their parentheses.
assert.equal(after.constraint, `(${before.constraint.slice(1, -1)} OR (source_type = 'financial_anxiety'::text))`);
const projectionBefore = before.functions.find(fn => fn.key === 'private.get_team_financial_director_projection').definition;
const expectedCredits = projectionBefore
  .replace('private.get_team_financial_director_projection(', 'private.get_team_financial_morale_due_credits(')
  .replace('tx.day_number >= df.current_day_number', 'tx.day_number <= df.current_day_number');
assert.equal(after.functions.find(fn => fn.key === 'private.get_team_financial_morale_due_credits')?.definition, expectedCredits);
const policy = read(`select
  1 database_ok,
  not has_function_privilege('authenticated','public.settle_due_team_financial_morale()','execute') player_cannot_settle,
  not has_function_privilege('anon','public.settle_due_team_financial_morale()','execute') anonymous_cannot_settle,
  has_function_privilege('service_role','public.settle_due_team_financial_morale()','execute') service_can_settle,
  not has_function_privilege('service_role','private.settle_team_financial_morale(timestamptz)','execute') clock_cannot_be_forged,
  not has_function_privilege('authenticated','private.get_team_financial_morale_due_credits(uuid)','execute') other_teams_private,
  (select count(*)=3 and bool_and(c.relrowsecurity)
    and bool_and(not has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE'))
    and bool_and(not has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE'))
    from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='private'
      and c.relname in (${privateTables.map(quote).join(',')})) counters_protected,
  (select effective_from_date is not null from private.team_financial_morale_control where singleton) activation_configured,
  (select effective_from_date > (now() at time zone 'Europe/Paris')::date and last_assessed_date is null
    from private.team_financial_morale_control where singleton) starts_tomorrow,
  not exists(select 1 from private.team_financial_morale_states) no_backfill
`)[0];
assert.equal(policy.database_ok, 1);
for (const [key, value] of Object.entries(policy)) {
  if (key === 'database_ok' || (mode === '--verify' && ['starts_tomorrow', 'no_backfill'].includes(key))) continue;
  assert.equal(value, true, key);
}
const site = await fetch('https://cyclostratege.fr/connexion', {signal: AbortSignal.timeout(10000)});
assert.equal(site.status, 200);
const proof = {migration: version, sha256: sha256(source), installed: true, policy, http: site.status,
  exactDependencyPatchesVerified: true, gameplayRpcsInvoked: false, productionFixtures: 0, verifiedAt: new Date().toISOString()};
writeFileSync(path.join(folder, 'production-verification.json'), JSON.stringify(proof, null, 2));
console.log(JSON.stringify(proof));
