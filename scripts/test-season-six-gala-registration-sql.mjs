// In-memory fixture only. No database URL, production connection or credentials.
// node scripts/test-season-six-gala-registration-sql.mjs <absolute-path-to-pglite/dist/index.js>
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';

if (!process.argv[2]?.replaceAll('\\', '/').endsWith('/pglite/dist/index.js')) throw Error('Isolated PGlite module required');
const { PGlite } = await import(pathToFileURL(process.argv[2]).href);
const db = new PGlite();
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const owner = id(41), ordinary = id(42), noTeam = id(43);
const read = file => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const migration = read('supabase/migrations/20261220132500_open_season_six_gala.sql');
const perRace = read('supabase/migrations/20261229100000_gala_six_capacity_per_race.sql');
const rows = async (sql, args = []) => (await db.query(sql, args)).rows;
const scalar = async (sql, args) => Object.values((await rows(sql, args))[0])[0];
const login = uid => db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid || '']);
const context = () => scalar('select get_current_season_six_gala_context()');
const startlists = () => scalar('select get_season_six_gala_startlists()');
const save = (program, choices, previous = null) => scalar(
  'select save_current_season_six_gala_registration($1,$2::jsonb,$3)', [program, JSON.stringify(choices), previous]);
const withdraw = () => scalar('select withdraw_current_season_six_gala_registration()');
const pro = { 'pt-strade': Array.from({length: 8}, (_, i) => id(100+i)), 'pt-sanremo': [], 'pt-angliru': [] };
const ct = { 'ct-e3': [], 'ct-sestriere': Array.from({length: 7}, (_, i) => id(140+i)), 'ct-champs': [] };
const season6 = `source_season_id='${id(3)}'`;
const open = `registration_opens_at=now()-interval '1 day',registration_closes_at=now()+interval '1 day'`;

// Real seven-rider entries, so the public startlists and the DS counters must agree.
async function registerTeam(n, program, events) {
  const team = id(n);
  const lineup = Array.from({length: 7}, (_, i) => id(10*n+i));
  await db.exec(`
    insert into auth.users values ('${team}');
    insert into teams(id,status) values ('${team}','active');
    insert into team_seasons values ('${team}','${team}','${id(3)}','Club ${n}','C${n}','${id(5)}');
    insert into sporting_directors values ('${team}','${team}','active');
    insert into team_manager_assignments values ('${team}','${team}','${team}','general_manager','active','${id(3)}',null);
    insert into riders values ${lineup.map(r => `('${r}','Rider','${r}','active')`).join(',')};
    insert into rider_season_ratings select id,'${id(3)}',26,75,70,70,70,70,70,65,65,65,65,65,65,65
      from riders where id between '${lineup[0]}' and '${lineup.at(-1)}';
    insert into rider_contracts select id,id,'${team}','${id(3)}','${id(3)}',null,'active',1,now()
      from riders where id between '${lineup[0]}' and '${lineup.at(-1)}';
  `);
  await login(team);
  const keys = Object.keys(program === 'pro-tour' ? pro : ct);
  await save(program,Object.fromEntries(keys.map(key => [key,events.includes(key) ? lineup : []])));
}

async function checkContinental(e3,finestre,champs) {
  const {courseCounts} = await context();
  const publicCourses = (await startlists()).courses.filter(course => course.program === 'continental');
  assert.deepEqual(Object.keys(ct).map(key => courseCounts[key]),[e3,finestre,champs]);
  assert.deepEqual(publicCourses.map(course => course.teams.length),[e3,finestre,champs]);
}

try {
  // Same minimal player schema as the S5 launch and programme-lock tests.
  const fixture = read('scripts/test-season-five-gala-public-launch-sql.mjs');
  const begin = fixture.indexOf('\ntry {\n'), end = fixture.indexOf('\n  await db.exec(base);');
  assert.ok(begin >= 0 && end > begin, 'S5 fixture setup markers');
  const setup = fixture.slice(begin + '\ntry {\n'.length, end);
  await vm.runInNewContext(`(async()=>{${setup}})()`, { db, id, owner, ordinary, noTeam });
  await db.exec(`
    create function auth.role() returns text language sql stable as $$select current_setting('role',true)$$;
    alter table teams add column amateur_jersey_pattern text default 'classic',
      add column amateur_jersey_primary_color text default '#176951',
      add column amateur_jersey_secondary_color text default '#FFFDF4',
      add column amateur_jersey_accent_color text default '#F2C94C';
  `);
  for (const file of [
    '20261121121547_wire_season_five_gala_registrations.sql',
    '20261121124531_swap_private_s5_gala_sprint_and_cobbles.sql',
    '20261123101500_open_season_five_gala_registrations.sql',
    '20261123184527_lock_gala_programs_and_publish_startlists.sql',
    '20261202170000_cap_season_five_gala_registrations.sql',
  ]) await db.exec(read('supabase/migrations/'+file));
  await db.exec(`update season_gala_editions set ${open}`);
  await login(owner);
  await scalar("select save_current_season_five_gala_registration('pro-tour',$1::jsonb,null)", [
    JSON.stringify({'pt-zoncolan': pro['pt-strade'], 'pt-liege': [], 'pt-hamburg': []}),
  ]);
  await db.exec(`
    update season_gala_editions set status='closed';
    update seasons set status='completed' where game_year=5;
    update seasons set status='active' where game_year=6;
    insert into seasons values('${id(4)}',7,'planned');
    insert into team_seasons values('${id(24)}','${id(12)}','${id(3)}','Club 12','C12','${id(5)}');
    insert into rider_season_ratings select rider_id,'${id(3)}',26,75,70,70,70,70,70,65,65,65,65,65,65,65
      from rider_season_ratings where season_id='${id(2)}';
    insert into sponsors values ('${id(701)}','New Year','new-year','${id(5)}');
    insert into team_sponsor_contracts values
      ('${id(711)}','${id(10)}','${id(701)}','${id(4)}',1,'principal','planned',now(),'kit','classic','${id(4)}','s7-kit','modern');
  `);
  const archived = () => scalar('select get_season_five_gala_startlists()');
  const before = await archived();
  await db.exec(migration);
  await db.exec(migration);
  assert.deepEqual(await archived(), before);
  const editionId = await scalar(`select id from season_gala_editions where ${season6}`);
  const listing = await startlists();
  assert.equal(listing.editionId, editionId);
  assert.equal(new Date(listing.closesAt).toISOString(), '2026-12-31T17:00:00.000Z');
  assert.deepEqual([listing.sourceSeason,listing.targetGameYear],[6,7]);
  assert.deepEqual(listing.courses.map(course=>course.eventKey),[...Object.keys(pro),...Object.keys(ct)]);
  const profiles = JSON.parse(read('lib/game/season-six-gala-profiles.json'));
  const manifest = await rows("select * from season_gala_events where edition_id=$1 order by program desc,position",[editionId]);
  for (const event of manifest) {
    const profile = profiles[event.event_key.slice(3).replace('champs','champs2022')];
    assert.deepEqual([event.pcm_race_id,event.pcm_stage_id,event.stage_file,event.startlist_filename],
      [profile.pcmRaceId,profile.pcmStageId,profile.file,profile.startlistFilename]);
  }
  await db.exec(`update season_gala_editions set ${open} where ${season6}`);
  await login(null);
  await assert.rejects(context, /Authentification/);
  await assert.rejects(startlists, /Authentification/);
  await login(noTeam);
  assert.equal((await context()).team, null);
  await assert.rejects(()=>save('pro-tour',pro),/Aucune équipe/);
  await login(ordinary);
  await db.exec('set role authenticated');
  await assert.rejects(()=>rows('select * from season_gala_entries'), /permission denied/);
  await assert.rejects(()=>rows("select * from get_season_six_gala_export_identities('{}')"), /permission denied/);
  assert.equal((await context()).isOpen, true);
  assert.deepEqual((await context()).programCapacity, {limit:22, counts:{'pro-tour':0, continental:0}});
  await assert.rejects(()=>save('pro-tour',pro),/hors effectif/);
  await assert.rejects(()=>save('continental',pro),/Trois compositions/);
  for (const invalid of [[],ct['ct-sestriere'].slice(1),Array(7).fill(id(140)),[...ct['ct-sestriere'],id(147),id(148)]]) {
    await assert.rejects(()=>save('continental',{...ct,'ct-sestriere':invalid}),/7 à 8|au moins une/);
  }
  const first = await save('continental',ct);
  assert.deepEqual((await context()).selections,ct);
  await assert.rejects(()=>save('pro-tour',pro,'continental'), /Retirez d’abord/);
  await assert.rejects(()=>save('continental',ct), /catégorie a changé/);
  await db.exec('reset role');
  await db.exec(`update rider_season_ratings set sprint=76 where season_id='${id(3)}' and rider_id in ('${id(140)}','${id(147)}')`);
  assert.equal(await save('continental',ct,'continental'),first);
  await assert.rejects(()=>save('continental',{...ct,'ct-sestriere':[...ct['ct-sestriere'],id(147)]},'continental'),/hors effectif/);
  await withdraw();
  await assert.rejects(()=>save('continental',ct), /hors effectif/);
  await login(owner);
  await save('pro-tour',pro);
  assert.equal((await context()).team.futureName,'New Year');
  const teams = (await startlists()).courses[0].teams;
  assert.equal(teams[0].jerseyId,'s7-kit');
  assert.equal(teams[0].riders.length,8);
  assert.ok(!JSON.stringify(teams).includes(owner));
  await db.exec('set role service_role');
  const exported = await rows('select * from get_season_six_gala_export_identities($1::uuid[])', [[id(10),id(12)]]);
  assert.equal(exported.length,1);
  assert.equal(exported[0].identity_season,7);
  assert.equal(exported[0].team_name,'New Year');
  await db.exec('reset role');

  // Reproduce the original block with 21 full Continental programmes and
  // one Champs-only team. The owner and 21 other teams fill the Strade.
  for (let i=0; i<21; i++) {
    await registerTeam(200+i,'continental',Object.keys(ct));
    await registerTeam(300+i,'pro-tour',['pt-strade']);
  }
  await registerTeam(221,'continental',['ct-champs']);
  await login(ordinary);
  const eligible = [...ct['ct-sestriere'].slice(1),id(148)];
  const harelbeke = {...ct,'ct-e3':eligible,'ct-sestriere':[]};
  const finestre = {...ct,'ct-sestriere':pro['pt-strade']};
  await checkContinental(21,21,22);
  await assert.rejects(()=>save('continental',harelbeke),/catégorie du gala est complète/);
  const beforeFix = await startlists();
  await db.exec(perRace);
  assert.deepEqual(await startlists(),beforeFix);
  assert.deepEqual(await archived(),before);
  await db.exec('set role authenticated');
  const full = /course du gala est complète.*22 équipes/i;
  const challenger = {...pro,'pt-strade':ct['ct-sestriere']};
  await assert.rejects(()=>save('pro-tour',challenger),full);
  // One full race must roll back a multi-race admission in its entirety.
  await assert.rejects(()=>save('continental',{...harelbeke,'ct-champs':eligible}),full);
  assert.equal((await context()).program,null);
  await checkContinental(21,21,22);
  const newEntry = await save('continental',harelbeke);
  await checkContinental(22,21,22);
  await assert.rejects(()=>save('pro-tour',challenger,'continental'),/Retirez d’abord/);
  await login(owner);
  await save('pro-tour',pro,'pro-tour');
  await withdraw();
  await save('continental',finestre);
  await checkContinental(22,22,22);
  assert.equal((await context()).courseCounts['pt-strade'],21);

  // Existing entrants can reshuffle a full race. A failed switch must not
  // erase the old selection, release its place or change public startlists.
  await login(ordinary);
  const edited = {...harelbeke,'ct-e3':[...eligible].reverse()};
  assert.equal(await save('continental',edited,'continental'),newEntry);
  await assert.rejects(()=>save('continental',{...edited,'ct-e3':ct['ct-sestriere']},'continental'),/hors effectif/);
  await assert.rejects(()=>save('continental',{...ct,'ct-sestriere':eligible},'continental'),full);
  assert.deepEqual((await context()).selections,edited);
  await checkContinental(22,22,22);
  await login(owner);
  await withdraw();
  await checkContinental(22,21,22);
  await login(ordinary);
  assert.equal(await save('continental',{...edited,'ct-sestriere':eligible},'continental'),newEntry);
  await checkContinental(22,22,22);
  await withdraw();
  await checkContinental(21,21,22);
  await login(owner);
  await save('continental',{...finestre,'ct-e3':pro['pt-strade']});
  await checkContinental(22,22,22);
  await login(ordinary);
  await save('pro-tour',challenger);
  assert.equal((await context()).courseCounts['pt-strade'],22);
  await db.exec('reset role');
  await db.exec(`update season_gala_editions set registration_closes_at=now()-interval '1 second' where ${season6}`);
  assert.equal((await context()).isOpen,false);
  await assert.rejects(()=>save('pro-tour',challenger,'pro-tour'),/closes/);
  await assert.rejects(withdraw,/closes/);
  assert.deepEqual((await context()).selections,challenger);
  assert.deepEqual(await archived(),before);
  console.log('S6 gala registration and isolation checks passed.');
} finally {
  await db.close();
}
