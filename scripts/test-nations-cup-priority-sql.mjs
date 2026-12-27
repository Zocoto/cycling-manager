// node scripts/test-nations-cup-priority-sql.mjs /path/to/@electric-sql/pglite/dist/index.js
// In-memory only. No Supabase credentials, remote connections or production data required.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const modulePath = process.argv[2];
if (!modulePath?.replaceAll('\\', '/').endsWith('/pglite/dist/index.js')) {
  throw new Error('Pass a local PGlite module.');
}
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8').replaceAll('\r', '');
const migration = (name) => read('supabase/migrations/' + name + '.sql');
const scalar = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];

function definition(source, name) {
  const start = source.indexOf('create or replace function ' + name + '(');
  const end = source.indexOf('$$;', start);
  assert.ok(start !== -1 && end !== -1, name);
  return source.slice(start, end + 3);
}

// Rebuild the two functions patched in-place by the October migrations,
// without loading unrelated objects (presidency, payments, player RPCs).
async function installBaseline() {
  await db.exec(read('test/fixtures/nations-cup-priority.sql'));
  const deadlines = migration('20261004083000_split_federation_selection_and_callup_deadlines');
  const games = migration('20261016180000_olympic_individual_time_trial');
  const quotas = migration('20261026160000_s5_international_championship_quotas');
  const timing = migration('20261127101000_keep_nations_cup_callups_on_paris_time');
  const calendar = migration('20261206121000_schedule_long_season_races');
  for (const [source, name] of [
    [deadlines, 'public.get_national_federation_callup_response_closes_at'],
    [timing, 'public.federation_professional_call_up_is_due'],
    [games, 'public.federation_selection_automatic_callup_is_due'],
    [games, 'public.federation_selection_slot_label'],
    [games, 'public.federation_selection_slot_is_available'],
    [quotas, 'public.get_international_championship_rider_quota'],
    [quotas, 'public.get_federation_selection_rider_limit'],
    [calendar, 'private.federation_event_day'],
  ]) await db.exec(definition(source, name));

  const target = 'public.get_national_federation_selection_target';
  const refill = 'public.refill_national_federation_professional_selection';
  const functions = {
    [target]: definition(migration('20260925100000_require_ds_approval_for_automatic_international_callups'), target),
    [refill]: definition(migration('20260925141500_accelerate_federation_callup_responses'), refill),
  };
  const window = deadlines.slice(deadlines.indexOf(refill + '('));
  const before = window.split('$before$')[1];
  assert.ok(functions[refill].includes(before));
  functions[refill] = functions[refill].replace(before, window.split('$after$')[1]);
  for (const patch of [
    migration('20261012130000_single_hybrid_olympic_road_event'),
    migration('20261012160000_global_olympic_quotas_and_callups'), games,
  ]) {
    const edits = /\('(public\.\w+)\([^']+\)',\s*\$b(?:efore)?\$([\s\S]*?)\$b(?:efore)?\$,\s*\$a(?:fter)?\$([\s\S]*?)\$a(?:fter)?\$/g;
    for (const [, name, from, to] of patch.matchAll(edits)) {
      if (!functions[name]) continue;
      assert.ok(functions[name].includes(from), name + ' missing ' + from);
      functions[name] = functions[name].replaceAll(from, to);
    }
  }
  await db.exec(functions[target]);
  await db.exec(functions[refill]);
  const worker = read('test/fixtures/performance/federation-lineups-before.sql');
  const schedule = calendar.match(/'order by slot\.day_number, slot\.slot_key',\s*'([^']+)'/)[1];
  await db.exec(worker.replace('order by slot.day_number, slot.slot_key', schedule));
  const recovery = migration('20261104150000_reduce_completed_race_recovery_work');
  await db.exec(recovery.slice(recovery.lastIndexOf('do $migration$'), recovery.lastIndexOf('commit;')));
  await db.exec(migration('20261209110000_skip_impossible_federation_callup_windows'));
}

const open = '2026-12-25 14:01 Europe/Paris';
const later = '2026-12-25 16:01 Europe/Paris';
const prepare = (now = open) => scalar('select public.prepare_due_automatic_federation_professional_lineups($1)', [now]);
const refill = (slot, now = open) => scalar(
  'select public.refill_national_federation_professional_selection(id,$2) from national_federation_selection_lists where slot_key=$1',
  [slot, now],
);
const lineup = () => scalar(
  "select jsonb_object_agg(l.slot_key,r.last_name || '/' || m.response_status) from national_federation_selection_members m " +
  "join national_federation_selection_lists l on l.id=m.selection_list_id join riders r on r.id=m.professional_rider_id " +
  "where m.response_status in ('pending','confirmed')",
);
const delayTrial = "update stages set departure_at=departure_at+interval '2 hours' where stage_type='individual_time_trial'";
const clear = () => db.exec('truncate national_federation_selection_members,national_federation_selection_lists,sporting_director_messages,national_federation_journal_entries');
const common = { 'nc-cobbles': 'pav/confirmed', 'nc-hills': 'hil/confirmed', 'nc-mountain': 'mtn/confirmed' };
const expected = { ...common, 'nc-sprint': 'tt68/pending', 'nc-time-trial': 'tt77/pending' };

async function declineSprint() {
  await db.exec(`
    update national_federation_selection_members m set response_status='declined',responded_at='2026-12-25 14:02 Europe/Paris'
    from national_federation_selection_lists l where l.id=m.selection_list_id and l.slot_key='nc-sprint';
    insert into riders select gen_random_uuid(),id,'Test','reserve','free_agent' from countries;
    insert into rider_season_ratings
      select r.id,s.id,45,45,45,55,45,45,45,45,45,45,45 from riders r cross join seasons s where r.last_name='reserve';
  `);
}

try {
  await installBaseline();
  assert.equal(await prepare(), 5);
  assert.deepEqual(await lineup(), { ...common, 'nc-sprint': 'tt77/pending', 'nc-time-trial': 'tt68/pending' });
  console.log('Reproduced original sprint assignment for the 77 TT / 58 sprint rider.');
  await clear();
  const change = migration('20261227190000_prioritize_nations_cup_specialists');
  await db.exec(change);
  await db.exec(change); // Safe to reapply without duplicating either worker's patch.
  assert.equal(await prepare(), 5);
  assert.deepEqual(await lineup(), expected);
  assert.equal(await prepare(later), 0);
  assert.deepEqual(await lineup(), expected);
  assert.equal(await scalar('select count(*)::int from sporting_director_messages'), 2);
  assert.equal(await scalar('select count(*)::int from national_federation_journal_entries'), 5);

  // Equal primary ratings: the better weighted profile wins. Division one
  // has no group code. A closed heat must no longer reserve a candidate.
  await db.exec('begin');
  await clear();
  await db.exec(`
    update national_federation_nations_cup_heats set division=1,group_code=null;
    update national_federation_nations_cup_assignments set division=1,group_code=null;
    update rider_season_ratings set time_trial=77 where sprint=66;
  `);
  assert.equal(await prepare(), 5);
  assert.deepEqual(await lineup(), expected);
  await clear();
  await db.exec("update rider_season_ratings set sprint=70 where sprint=58");
  await db.exec("update stages set departure_at='2026-12-25 15:00 Europe/Paris' where stage_type='individual_time_trial'");
  assert.equal(await prepare(), 4);
  assert.deepEqual(await lineup(), { ...common, 'nc-sprint': 'tt77/pending' });
  await db.exec('rollback');

  // The earlier sprint window must not claim the time trial specialist. The
  // targeted refill on a refusal must make the same decision as the full job.
  await clear();
  await db.exec(delayTrial);
  assert.equal(await prepare('2026-12-25 13:59 Europe/Paris'), 0);
  assert.equal(await prepare(), 4);
  assert.deepEqual(await lineup(), { ...common, 'nc-sprint': 'tt68/pending' });
  assert.equal(await scalar('select count(*)::int from sporting_director_messages'), 1);
  await db.exec('begin');
  await declineSprint();
  const replacementTime = '2026-12-25 14:03 Europe/Paris';
  assert.equal(await refill('nc-sprint', replacementTime), 1);
  assert.equal(await refill('nc-sprint', replacementTime), 0);
  assert.deepEqual(await lineup(), { ...common, 'nc-sprint': 'reserve/confirmed' });
  assert.equal(await scalar("select count(*)::int from national_federation_selection_members where response_status='declined'"), 1);
  assert.equal(await prepare(later), 1);
  assert.deepEqual(await lineup(), { ...expected, 'nc-sprint': 'reserve/confirmed' });
  await db.exec('rollback');
  assert.equal(await prepare(later), 1);
  assert.deepEqual(await lineup(), expected);

  // Existing automatic calls are not reassigned after a change in ratings.
  await db.exec("begin; update rider_season_ratings set time_trial=99 where sprint=66");
  assert.equal(await prepare(later), 0);
  assert.deepEqual(await lineup(), expected);
  await db.exec('rollback');

  // A federation switching to manual mode must not get an automatic replacement.
  await db.exec('begin');
  await declineSprint();
  await db.exec('insert into national_federation_selection_preferences select c.id,s.id,false from countries c cross join seasons s');
  assert.equal(await refill('nc-sprint', later), 0);
  assert.equal(await prepare(later), 0);
  assert.deepEqual(await lineup(), { ...common, 'nc-time-trial': 'tt77/pending' });
  await db.exec('rollback');

  // With one rider, the stronger heat wins even if its window opens later.
  // Exclude that heat if the rider will be injured then or if it is cancelled.
  await clear();
  await db.exec("begin; update riders set status='retired' where last_name<>'tt77'");
  assert.equal(await prepare(), 0);
  assert.equal(await prepare(later), 1);
  assert.deepEqual(await lineup(), { 'nc-time-trial': 'tt77/pending' });
  await clear();
  await db.exec(`
    insert into rider_injuries
    select id,'active','2026-12-27 19:00 Europe/Paris','2026-12-28 12:00 Europe/Paris' from riders where last_name='tt77';
  `);
  assert.equal(await prepare(later), 1);
  assert.deepEqual(await lineup(), { 'nc-sprint': 'tt77/pending' });
  await clear();
  await db.exec("truncate rider_injuries; update race_editions set status='cancelled' where id in (select race_edition_id from stages where stage_type='individual_time_trial')");
  assert.equal(await prepare(later), 1);
  assert.deepEqual(await lineup(), { 'nc-sprint': 'tt77/pending' });
  await db.exec('rollback');

  // The Games reuse two Nations Cup slot keys but allow several riders.
  await db.exec(`
    update seasons set game_year=8;
    insert into national_federation_olympic_events
      select road.season_id,road.race_edition_id,tt.race_edition_id
      from national_federation_nations_cup_heats road cross join national_federation_nations_cup_heats tt
      where road.slot_key='nc-hills' and tt.slot_key='nc-time-trial';
    insert into national_federation_olympic_qualifications select s.id,c.id,2,1 from seasons s cross join countries c;
  `);
  assert.equal(await prepare(), 3);
  assert.deepEqual((await db.query(`
    select l.slot_key,count(*)::int as riders from national_federation_selection_members m
    join national_federation_selection_lists l on l.id=m.selection_list_id group by l.slot_key order by l.slot_key
  `)).rows, [{ slot_key: 'nc-hills', riders: 2 }, { slot_key: 'nc-time-trial', riders: 1 }]);
  console.log('Nations Cup specialist selection passed.');
} finally {
  await db.close();
}
