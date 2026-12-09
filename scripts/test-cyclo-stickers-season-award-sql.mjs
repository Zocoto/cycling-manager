// Isolated PostgreSQL/WASM only. Never reads .env or connects to Supabase.
// Usage: node scripts/test-cyclo-stickers-season-award-sql.mjs /path/to/@electric-sql/pglite/dist/index.js
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

assert.ok(process.argv[2], 'Pass the local PGlite module path explicitly');
const {PGlite} = await import(pathToFileURL(process.argv[2]).href);
const db = new PGlite();
let checks = 0;
let galaClockPatch;
const id = name => {
  const hash = createHash('md5').update(name).digest('hex');
  return `${hash.slice(0,8)}-${hash.slice(8,12)}-${hash.slice(12,16)}-${hash.slice(16,20)}-${hash.slice(20)}`;
};
const eq = (actual, expected, message) => {assert.deepEqual(actual, expected, message); checks++;};
const rows = async (sql, args=[]) => (await db.query(sql,args)).rows;
const scalar = async (sql,args=[]) => Object.values((await rows(sql,args))[0])[0];
const sqlFile = file => readFile(`supabase/migrations/${file}`, 'utf8');
const prepare = year => scalar('select public.prepare_cyclogazette_season_gala($1)',[id(`s${year}`)]);
const snapshot = year => rows('select * from public.season_awards where season_id=$1 order by award_key',[id(`s${year}`)]);
const collector = year => rows("select award.*,stat_value::integer as stat_value from public.season_awards award where season_id=$1 and award_key='sticker_collector'",[id(`s${year}`)]);
const calculate = year => scalar('select private.create_season_sticker_collector_award($1)',[id(`s${year}`)]);
const receipt = year => rows('select * from public.season_award_finalizations where season_id=$1',[id(`s${year}`)]);
const lastDay = year => year < 7 ? 28 : 35;
const comparable = awards => awards.filter(row=>row.award_key!=='sticker_collector').map(row=>{
  const copy = {...row}; delete copy.id; delete copy.awarded_at; return copy;
});

async function season(year, day=lastDay(year), status='active') {
  await db.query(`insert into seasons(id,name,game_year,status,current_day_number,starts_on,ends_on)
    values($1,$2,$3,$4,$5,'2026-10-01',date '2026-10-01'+$6::integer-1) on conflict do nothing`,
    [id(`s${year}`),`Saison ${year}`,year,status,day,lastDay(year)]);
}
async function director(name, {displayName=name,status='active',auth=true,bot=false}={}) {
  await db.query(`insert into sporting_directors(id,display_name,status,auth_user_id) values($1,$2,$3,$4)
    on conflict do nothing`,[id(`ds-${name}`),displayName,status,auth?id(`auth-${name}`):null]);
  if(bot) await db.query('insert into alpha_bot_managers values($1)',[id(`ds-${name}`)]);
  return name;
}
async function team(name, year, manager=name) {
  await director(manager);
  await db.query('insert into teams values($1) on conflict do nothing',[id(`team-${name}`)]);
  await db.query(`insert into team_seasons(id,team_id,season_id,status,display_name,points,final_rank,registration_country_id)
    values($1,$2,$3,'active',$4,100,1,$5)`,[id(`ts-${name}-${year}`),id(`team-${name}`),id(`s${year}`),name,id('country-fr')]);
  await db.query(`insert into team_manager_assignments values($1,$2,$3,'general_manager','active',$4,null,'2026-01-01')
    on conflict do nothing`,[id(`manager-${name}`),id(`team-${name}`),id(`ds-${manager}`),id('s1')]);
}
async function runnerUp(name, year, club) {
  await db.query('insert into riders values($1,$2,$3,$4)',[id(`rider-${name}`),name,'Cycliste',id('country-fr')]);
  await db.query('insert into rider_season_summaries values($1,$2,100,0,1)',[id(`rider-${name}`),id(`s${year}`)]);
  await db.query("insert into race_editions values($1,$2,'completed')",[id(`race-${name}`),id(`s${year}`)]);
  await db.query("insert into stages(id,race_edition_id,status,stage_type) values($1,$2,'completed','road')",[id(`stage-${name}`),id(`race-${name}`)]);
  await db.query('insert into race_registrations values($1,$2)',[id(`reg-${name}`),id(`ts-${club}-${year}`)]);
  await db.query('insert into race_rosters values($1,$2,$3)',[id(`roster-${name}`),id(`rider-${name}`),id(`reg-${name}`)]);
  await db.query("insert into stage_results(race_roster_id,stage_id,status,rank) values($1,$2,'finished',2)",[id(`roster-${name}`),id(`stage-${name}`)]);
  await db.query("insert into race_results(id,race_edition_id,race_roster_id,status,final_rank) values($1,$2,$3,'classified',2)",
    [id(`result-${name}`),id(`race-${name}`),id(`roster-${name}`)]);
}
async function album(year, {source=year-1,enabled=true,approved=true}={}) {
  const edition = `test-album-s${year}`;
  await db.query(`insert into cyclo_stickers_editions(edition_id,source_season_id,collection_season_id,snapshot_sha256,snapshot,configuration)
    values($1,$2,$3,$4,$5,$6)`,[edition,id(`s${source}`),id(`s${year}`),'a'.repeat(64),
    {sourceSeason:{id:id(`s${source}`),gameYear:source},collectionSeason:{id:id(`s${year}`),gameYear:year}},
    {enabled,publicApproved:approved}]);
  await db.query(`insert into cyclo_stickers_cards(edition_id,card_number,card_id,rarity,profile_key,kind)
    select $1,n,'card-'||n,case when n>=67 then 'holographic' when n>=61 then 'gold'
      when n>=46 then 'silver' else 'bronze' end,'profile-'||n,'team' from generate_series(1,72) n`,[edition]);
  return edition;
}
async function stock(edition,name,numbers,{quantity=1,pasted=true,reserved=0}={}) {
  await db.query(`insert into cyclo_stickers_card_inventory(edition_id,sporting_director_id,card_number,quantity,pasted,reserved)
    select $1,$2,n,$4,$5,$6 from unnest($3::smallint[]) n
    on conflict(edition_id,sporting_director_id,card_number) do update
      set quantity=excluded.quantity,pasted=excluded.pasted,reserved=excluded.reserved`,
    [edition,id(`ds-${name}`),numbers,quantity,pasted,reserved]);
}
async function scenario(year, options={}) {
  await season(year-1,lastDay(year-1),options.sourceStatus??'completed');
  await season(year);
  return album(year,options);
}

async function installHarness() {
  // The same reviewed legacy fixture and real migration chain as the Poupou test.
  await db.exec(await readFile('scripts/fixtures/season-awards-schema.sql','utf8'));
  const initial = await sqlFile('20260905153000_create_season_awards.sql');
  await db.exec(initial.slice(initial.indexOf('create table public.season_awards'),initial.indexOf('create or replace function private.create_season_awards_for_season')));
  const expansion = await sqlFile('20260921120000_expand_season_awards.sql');
  await db.exec(expansion.slice(expansion.indexOf('alter table public.season_awards'),expansion.indexOf('alter function private.create_season_awards_for_season')));
  await db.exec(await readFile('scripts/fixtures/season-awards-before-20261022.sql','utf8'));
  await db.exec(`create function private.create_season_awards_after_completion() returns trigger language plpgsql as $$
    begin if new.status='completed' and old.status is distinct from 'completed' then
      perform private.create_season_awards_for_season(new.id); end if; return new; end; $$;
    create trigger create_season_awards_after_completion after update of status on seasons for each row
      execute function private.create_season_awards_after_completion();`);
  await db.exec(await sqlFile('20261022170000_recurring_season_awards_and_roster_identity.sql'));
  await db.exec(await readFile('scripts/fixtures/season-awards-distinction-sources.sql','utf8'));
  for(const file of ['20261114150000_expand_season_awards_and_podiums.sql','20261114183000_add_gazette_article_reactions.sql',
    '20261114190000_use_gazette_reactions_for_season_awards.sql']) await db.exec(await sqlFile(file));
  await db.exec(`alter table stages add column stage_type text not null default 'road';
    alter table stage_results add column rank integer;
    create unique index test_stage_roster_unique on stage_results(stage_id,race_roster_id);
    create unique index test_stage_rank_unique on stage_results(stage_id,rank);
    create unique index test_race_roster_unique on race_results(race_edition_id,race_roster_id);
    create unique index test_race_rank_unique on race_results(race_edition_id,final_rank);`);
  await db.exec(await sqlFile('20261201223000_add_poupou_season_award.sql'));
  // Keep the production constraints and FKs rather than inventing album tables.
  // Only these three tables are needed; opening/trading/RPCs have no part in ranking.
  const albums = await sqlFile('20261105140000_prepare_persistent_cyclo_stickers.sql');
  for(const table of ['editions','cards','card_inventory']) {
    const definition = albums.match(new RegExp(`create table public\\.cyclo_stickers_${table} \\([\\s\\S]*?\\n\\);`));
    assert.ok(definition,`Production table ${table} found`);
    await db.exec(definition[0]);
  }
  const publication = await sqlFile('20261105160000_automatic_cyclo_stickers_s4_publication.sql');
  const bounds = publication.match(/alter table public\.cyclo_stickers_cards drop constraint cyclo_stickers_cards_card_number_check;[\s\S]*?check\(card_number between 1 and 72\);/);
  assert.ok(bounds,'The production 72-card catalogue constraint is loaded');
  await db.exec(bounds[0]);
  // Apply the exact award-related S7 calendar patches; unrelated business tables
  // are intentionally absent from this isolated minimal fixture.
  const clock = await sqlFile('20261206120100_prepare_35_day_season_clock.sql');
  for(const argument of ['p_game_year integer','p_season_id uuid']) {
    const start = clock.indexOf(`create function private.game_season_day_count(${argument})`);
    assert.ok(start>=0,'Production season length helper found');
    await db.exec(clock.slice(start,clock.indexOf('$$;',start)+3));
  }
  const business = await sqlFile('20261206122000_align_long_season_business_windows.sql');
  const patches = [
    ...[...clock.matchAll(/\('public\.prepare_cyclogazette_season_gala\(uuid\)', '([^']+)', '([^']+)', 1\)/g)]
      .map(match=>['public.prepare_cyclogazette_season_gala(uuid)',match[1],match[2]]),
    ...[...business.matchAll(/\(\$s7\$(private\.(?:season_awards_ready|create_season_awards_before_season_five_distinctions|create_season_poupou_award)\(uuid\))\$s7\$, \$s7\$([\s\S]*?)\$s7\$, \$s7\$([\s\S]*?)\$s7\$, 1\)/g)]
      .map(match=>match.slice(1,4)),
  ];
  eq(patches.length,4,'The four production award-related calendar patches are loaded');
  for(const [signature,before,after] of patches) {
    const definition = await scalar("select replace(pg_get_functiondef($1::regprocedure),chr(13),'')",[signature]);
    eq(definition.split(before).length-1,1,`${signature} calendar patch anchor is unique`);
    // History and the old-builder comparison are prepared before the S7 RPC
    // patch. Its existing missing-record-field bug is verified before install.
    if(signature.startsWith('public.prepare')) galaClockPatch = definition.replace(before,after);
    else await db.exec(definition.replace(before,after));
  }
}

try {
  await installHarness();
  await season(1,28,'completed');
  await season(4,28,'completed'); await team('History four',4); await runnerUp('Historical four',4,'History four');
  await prepare(4);
  await season(5,28,'completed'); await team('History five',5); await runnerUp('Historical five',5,'History five');
  const oldAlbum = await album(5);
  await director('Quantity hoarder');
  await stock(oldAlbum,'Quantity hoarder',Array.from({length:72},(_,index)=>index+1));
  await prepare(5);
  const oldAwards = await rows('select * from season_awards order by season_id,award_key');
  const oldReceipts = await rows('select * from season_award_finalizations order by season_id');
  eq((await snapshot(5)).some(row=>row.award_key==='poupou'),true,'S5 history includes the existing Poupou');

  await season(6,27);
  const currentAlbum = await album(6);
  for(const name of ['Volume winner','Holographic runner-up','Gold third','Silver fourth','Quantity hoarder']) await team(name,6);
  // Two clubs for one director must never multiply pasted-card counts.
  await team('Extra volume club',6,'Volume winner');
  await runnerUp('Current Poupou',6,'Volume winner');
  await stock(currentAlbum,'Volume winner',[1,2,3,4,5]);
  await stock(currentAlbum,'Holographic runner-up',[1,2,3,67]);
  await stock(currentAlbum,'Gold third',[1,2,61,62]);
  await stock(currentAlbum,'Silver fourth',[1,46,47,48]);
  await stock(currentAlbum,'Quantity hoarder',[1],{quantity:999});
  await stock(currentAlbum,'Quantity hoarder',Array.from({length:71},(_,index)=>index+2),{quantity:999,pasted:false,reserved:998});
  for(const [name,options] of [['Robot',{bot:true}],['Inactive',{status:'inactive'}],['No auth',{auth:false}]]) {
    await director(name,options);
    await stock(currentAlbum,name,Array.from({length:72},(_,index)=>index+1));
  }
  await season(7,35,'planned');
  const futureAlbum = await album(7);
  await stock(futureAlbum,'Quantity hoarder',Array.from({length:72},(_,index)=>index+1));
  // Save the old builder's full output, including Poupou and podium metadata.
  await db.exec('begin');
  await db.query('update seasons set current_day_number=28 where id=$1',[id('s6')]);
  await prepare(6);
  const expectedExisting = comparable(await snapshot(6));
  await db.exec('rollback');
  await db.exec(galaClockPatch);
  await assert.rejects(()=>prepare(6),/record "v_season" has no field "game_year"/,
    'The real S7 migration reproduces the existing RPC record-field regression before repair');
  checks++;

  const migration = await sqlFile('20261209141037_add_cyclo_stickers_season_award.sql');
  await db.exec(migration);
  eq(await rows('select * from season_awards order by season_id,award_key'),oldAwards,'Installing the migration changes no S4/S5 historical award');
  eq(await rows('select * from season_award_finalizations order by season_id'),oldReceipts,'Installing changes no historical receipt');
  eq(await calculate(5),0,'No collector award can be backfilled into S5');
  eq((await prepare(6)).ready,false,'S6 J27 is too early');
  eq(await calculate(6),0,'The private calculator also guards S6 J27');
  eq(await collector(6),[],'No S6 winner is created before closing');
  eq((await prepare(7)).ready,false,'A future planned season cannot finalize');
  eq(await calculate(7),0,'The private calculator rejects a planned future season');
  eq(await collector(7),[],'The next album does not create a future award');
  await db.query('update seasons set current_day_number=28 where id=$1',[id('s6')]);
  await db.query("insert into race_editions values($1,$2,'in_progress')",[id('pending-race'),id('s6')]);
  await db.query("insert into stages(id,race_edition_id,status) values($1,$2,'in_progress')",[id('pending-stage'),id('pending-race')]);
  eq((await prepare(6)).ready,false,'An unfinished race still delays all awards');
  eq(await calculate(6),0,'Direct collector calculation rejects unfinished races');
  eq(await scalar('select private.create_season_awards_for_season($1)',[id('s6')]),0,'Direct builder cannot bypass race readiness');
  await db.query("update race_editions set status='completed' where id=$1",[id('pending-race')]);
  eq((await prepare(6)).ready,false,'A completed race with an unfinished stage still delays the gala');
  eq(await calculate(6),0,'Direct collector calculation rejects an unfinished stage');
  eq(await receipt(6),[],'No receipt is written while the new calculation is deferred');
  eq(await snapshot(6),[],'No other award is partially published while results are pending');
  await db.query("update race_editions set status='cancelled' where id=$1",[id('pending-race')]);
  const result = await prepare(6);
  eq(result.ready,true,'A cancelled race does not block abandoned stages');
  const [winner] = await collector(6);
  eq((await collector(6)).length,1,'At most one collector winner is stored');
  eq(winner.title,'Le Collectionneur','The title is the approved French award name');
  eq(winner.recipient_type,'director','The director receives the trophy');
  eq(winner.sporting_director_id,id('ds-Volume winner'),'Pasted count wins before rarity, quantities, old and future albums');
  eq(winner.stat_value,5,'Each distinct pasted card is counted once even with two managed clubs');
  eq(winner.metadata.album,{editionId:currentAlbum,sourceSeasonId:id('s5'),sourceSeason:5,collectionSeasonId:id('s6'),
    collectionSeason:6,pastedCount:5,totalCards:72,completionPercent:6.94,
    rarityCounts:{bronze:5,silver:0,gold:0,holographic:0}},'The frozen album facts identify completed N-1 and exact pasted completion');
  eq(winner.metadata.podium.map(row=>({rank:row.rank,name:row.recipientName,count:row.statValue})),
    [{rank:2,name:'Holographic runner-up',count:4},{rank:3,name:'Gold third',count:4}],
    'Only second and third place are captured, ordered by holographic then gold');
  eq(winner.metadata.podium[0].album.rarityCounts.holographic,1,'Podium entries preserve their own rarity facts');
  eq(winner.metadata.podium[1].album.rarityCounts.gold,2,'Third place preserves its gold-card count');
  eq(typeof winner.metadata.detail,'string','Winner carries readable French album detail');
  eq(typeof winner.metadata.tieBreak,'string','The deterministic tie-break is recorded');
  eq(comparable(await snapshot(6)),expectedExisting,'Every existing award including Poupou and its metadata remains unchanged');
  eq(result.awardCount,(await snapshot(6)).length,'The gala result includes the new trophy');
  eq((await receipt(6))[0].award_count,result.awardCount,'The immutable receipt includes the collector calculation');
  const frozen = await snapshot(6), frozenReceipt = await receipt(6);
  await stock(currentAlbum,'Quantity hoarder',Array.from({length:72},(_,index)=>index+1));
  await db.query("update sporting_directors set display_name='Changed after closing',status='inactive' where id=$1",[id('ds-Volume winner')]);
  await db.query("update cyclo_stickers_editions set configuration='{}',snapshot='{}' where edition_id=$1",[currentAlbum]);
  await db.query("update stage_results set rank=null,status='did_not_finish' where stage_id=$1",[id('stage-Current Poupou')]);
  eq((await prepare(6)).reason,'already-finalized','Repeating publication uses the existing receipt');
  eq(await calculate(6),0,'Direct calculator respects the immutable receipt');
  eq(await scalar('select private.create_season_awards_for_season($1)',[id('s6')]),0,'Direct builder replay creates nothing');
  await db.query("update seasons set status='completed' where id=$1",[id('s6')]);
  eq(await snapshot(6),frozen,'Inventory, identity, publication and race mutations cannot alter frozen winners or podiums');
  eq(await receipt(6),frozenReceipt,'Replays and the completed trigger preserve receipt contents and timestamp');
  eq(await rows('select * from season_awards where season_id=any($1::uuid[]) order by season_id,award_key',[[id('s4'),id('s5')]]),oldAwards,'Historical S4/S5 stay unchanged after later publication');

  // S7 follows the installed 35-day clock and the existing completion trigger.
  await db.query("update seasons set status='active',current_day_number=28 where id=$1",[id('s7')]);
  eq((await prepare(7)).ready,false,'S7 J28 is not the final day');
  eq(await calculate(7),0,'The new calculator follows the S7 production clock');
  await db.query("update seasons set current_day_number=35,status='completed' where id=$1",[id('s7')]);
  eq((await collector(7))[0].sporting_director_id,id('ds-Quantity hoarder'),'Completion trigger automatically calculates the next album award');
  eq((await collector(7))[0].metadata.album.sourceSeason,6,'S7 evaluates the completed S6 album, never S5');
  eq((await receipt(7))[0].award_count,(await snapshot(7)).length,'Trigger writes its receipt after including the collector');

  // Each ordered tie criterion independently decides a two-person podium.
  const tieCases = [
    ['pasted',[1,2,3,4],[67,68,69]],
    ['holographic',[1,2,67],[61,62,63]],
    ['gold',[1,61,62],[46,47,48]],
    ['silver',[1,46,47],[1,2,3]],
    ['name',[1,2],[1,2]],
    ['uuid',[1,2],[1,2]],
  ];
  for(const [index,[criterion,winningCards,losingCards]] of tieCases.entries()) {
    const year = 20+index*2, edition = await scenario(year);
    let first = `tie-${criterion}-winner`, second = `tie-${criterion}-loser`;
    if(criterion==='uuid' && id(`ds-${first}`)>id(`ds-${second}`)) [first,second]=[second,first];
    await director(first,{displayName:criterion==='uuid'?'Same Name':criterion==='name'?'Alpha':'Zulu'});
    await director(second,{displayName:criterion==='uuid'?'Same Name':criterion==='name'?'Zulu':'Alpha'});
    await stock(edition,first,winningCards); await stock(edition,second,losingCards);
    eq((await prepare(year)).ready,true,`${criterion} tie scenario publishes normally`);
    const [award] = await collector(year);
    eq(award.sporting_director_id,id(`ds-${first}`),`${criterion} is applied at the correct priority`);
    eq(award.metadata.podium.map(row=>row.rank),[2],`${criterion} does not invent a third recipient`);
    eq(award.team_id,null,`${criterion} accepts an active human collector without a managed team`);
  }

  // No publication or no pasted sticker is an ordinary empty result.
  for(const [year,label,options,hasPasted] of [
    [40,'unpublished',null,false],
    [42,'only unpasted cards',{},false],
    [44,'disabled edition',{enabled:false},true],
    [46,'unapproved edition',{approved:false},true],
    [48,'source season still active',{sourceStatus:'active'},true],
    [50,'older source season',{source:48},true],
    [52,'future source season',{source:53},true],
  ]) {
    await season(year-1,lastDay(year-1),options?.sourceStatus??'completed'); await season(year);
    if(options?.source===48) await db.query("update seasons set status='completed' where id=$1",[id('s48')]);
    if(options?.source===53) await season(53,35,'completed');
    if(options) {
      const edition = await album(year,options), name = `empty-${year}`;
      await director(name); await stock(edition,name,[1,2,67],{pasted:hasPasted,quantity:999});
    }
    eq(await calculate(year),0,`${label}: direct calculation creates no award`);
    eq((await prepare(year)).ready,true,`${label}: other existing awards can still finalize`);
    eq(await collector(year),[],`${label}: no zero-value or invalid-source trophy is invented`);
  }

  for(const role of ['anon','authenticated','service_role']) {
    eq(await scalar("select has_function_privilege($1,'private.create_season_sticker_collector_award(uuid)','execute')",[role]),false,
      `${role} cannot bypass the canonical builder with the private calculator`);
  }
  for(const role of ['anon','authenticated']) {
    eq(await scalar("select has_function_privilege($1,'private.create_season_awards_for_season(uuid)','execute')",[role]),false,`${role} cannot create awards`);
    eq(await scalar("select has_function_privilege($1,'public.prepare_cyclogazette_season_gala(uuid)','execute')",[role]),false,`${role} cannot publish a ceremony`);
  }
  for(const signature of ['private.create_season_awards_for_season(uuid)','public.prepare_cyclogazette_season_gala(uuid)']) {
    eq(await scalar("select has_function_privilege('service_role',$1,'execute')",[signature]),true,
      `The service role retains access to the existing ${signature} entry point`);
  }
  console.log(`${checks} isolated PostgreSQL Cyclo Stickers season-award checks passed. No network or production data used.`);
} catch(error) {
  console.error(JSON.stringify({message:error.message,detail:error.detail,where:error.where?.slice(0,2000),stack:error.stack},null,2));
  process.exitCode = 1;
} finally {
  await db.close();
}
