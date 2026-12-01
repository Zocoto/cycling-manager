// Isolated PostgreSQL/WASM only. Never opens a connection to Supabase.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const {PGlite} = await import(pathToFileURL(process.argv[2]).href);
const db = new PGlite();
let checks = 0;
const id = name => {
  const hash = createHash('md5').update(name).digest('hex');
  return `${hash.slice(0,8)}-${hash.slice(8,12)}-${hash.slice(12,16)}-${hash.slice(16,20)}-${hash.slice(20)}`;
};
const eq = (actual, expected, message) => {assert.deepEqual(actual, expected, message); checks++;};
const rows = async (sql, args=[]) => (await db.query(sql, args)).rows;
const scalar = async (sql, args=[]) => Object.values((await rows(sql, args))[0])[0];
const prepare = year => scalar('select public.prepare_cyclogazette_season_gala($1)', [id(`s${year}`)]);
const snapshot = year => rows('select * from public.season_awards where season_id=$1 order by award_key', [id(`s${year}`)]);
const poupou = year => rows("select award.*,stat_value::integer as stat_value from public.season_awards award where season_id=$1 and award_key='poupou'", [id(`s${year}`)]);
const comparable = awards => awards.filter(award=>award.award_key!=='poupou').map(award=>{
  const copy = {...award};
  delete copy.id;
  delete copy.awarded_at;
  return copy;
});

async function season(year, day=28, status='active') {
  await db.query(`insert into seasons values($1,$2,$3,$4,$5,'2026-10-01','2026-10-28')`,
    [id(`s${year}`), `Saison ${year}`, year, status, day]);
}
async function team(name, year, bot=false) {
  await db.query('insert into teams values($1) on conflict do nothing', [id(`team-${name}`)]);
  await db.query('insert into sporting_directors(id,display_name) values($1,$2) on conflict do nothing', [id(`ds-${name}`), name]);
  await db.query(`insert into team_seasons(id,team_id,season_id,status,display_name,points,final_rank,registration_country_id)
    values($1,$2,$3,'active',$4,100,1,$5)`, [id(`ts-${name}-${year}`), id(`team-${name}`), id(`s${year}`), name, id('country-fr')]);
  await db.query(`insert into team_manager_assignments values($1,$2,$3,'general_manager','active',$4,null,'2026-01-01') on conflict do nothing`,
    [id(`manager-${name}`), id(`team-${name}`), id(`ds-${name}`), id('s1')]);
  if (bot) await db.query('insert into alpha_bot_managers values($1)', [id(`ds-${name}`)]);
}
async function rider(name, year, points=0, rank=null) {
  await db.query('insert into riders values($1,$2,$3,$4) on conflict do nothing', [id(`rider-${name}`), name, 'Cycliste', id('country-fr')]);
  await db.query('insert into rider_season_summaries values($1,$2,$3,0,$4)', [id(`rider-${name}`), id(`s${year}`), points, rank]);
}
async function event(name, year, types=['road'], status='completed') {
  await db.query('insert into race_editions values($1,$2,$3)', [id(`race-${name}`), id(`s${year}`), status]);
  for (const [index,type] of types.entries()) {
    await db.query('insert into stages(id,race_edition_id,status,stage_type) values($1,$2,$3,$4)',
      [id(`stage-${name}-${index}`), id(`race-${name}`), 'completed', type]);
  }
  return {name, year};
}
async function roster(race, club, name) {
  const registration = id(`reg-${race.name}-${club}`), rosterId = id(`roster-${race.name}-${club}-${name}`);
  await db.query('insert into race_registrations values($1,$2) on conflict do nothing',
    [registration, club ? id(`ts-${club}-${race.year}`) : null]);
  await db.query('insert into race_rosters values($1,$2,$3) on conflict do nothing', [rosterId, id(`rider-${name}`), registration]);
  return rosterId;
}
async function stageResult(race, index, club, name, rank=2, status='finished') {
  await db.query('insert into stage_results(race_roster_id,stage_id,status,rank) values($1,$2,$3,$4)',
    [await roster(race, club, name), id(`stage-${race.name}-${index}`), status, rank]);
}
async function overall(race, club, name, rank=2, status='classified') {
  await db.query(`insert into race_results(id,race_edition_id,race_roster_id,status,final_rank)
    values($1,$2,$3,$4,$5)`, [id(`overall-${race.name}-${name}`), id(`race-${race.name}`), await roster(race, club, name), status, rank]);
}
async function classic(name, year, club, nameOfRider, type='road', status='completed') {
  const race = await event(name, year, [type], status);
  await stageResult(race, 0, club, nameOfRider);
  await overall(race, club, nameOfRider);
  return race;
}

try {
  await db.exec(await readFile('scripts/fixtures/season-awards-schema.sql', 'utf8'));
  const initial = await readFile('supabase/migrations/20260905153000_create_season_awards.sql', 'utf8');
  await db.exec(initial.slice(initial.indexOf('create table public.season_awards'), initial.indexOf('create or replace function private.create_season_awards_for_season')));
  const expansion = await readFile('supabase/migrations/20260921120000_expand_season_awards.sql', 'utf8');
  await db.exec(expansion.slice(expansion.indexOf('alter table public.season_awards'), expansion.indexOf('alter function private.create_season_awards_for_season')));
  await db.exec(await readFile('scripts/fixtures/season-awards-before-20261022.sql', 'utf8'));
  await db.exec(`create function private.create_season_awards_after_completion() returns trigger language plpgsql as $$
    begin if new.status='completed' and old.status is distinct from 'completed' then
      perform private.create_season_awards_for_season(new.id); end if; return new; end; $$;
    create trigger create_season_awards_after_completion after update of status on seasons for each row
      execute function private.create_season_awards_after_completion();`);
  await db.exec(await readFile('supabase/migrations/20261022170000_recurring_season_awards_and_roster_identity.sql', 'utf8'));
  await db.exec(await readFile('scripts/fixtures/season-awards-distinction-sources.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/20261114150000_expand_season_awards_and_podiums.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/20261114183000_add_gazette_article_reactions.sql', 'utf8'));
  await db.exec(await readFile('supabase/migrations/20261114190000_use_gazette_reactions_for_season_awards.sql', 'utf8'));
  // Extend the shared minimal fixture only with the production fields used here.
  await db.exec(`alter table stages add column stage_type text not null default 'road';
    alter table stage_results add column rank integer;
    create unique index test_stage_roster_unique on stage_results(stage_id,race_roster_id);
    create unique index test_stage_rank_unique on stage_results(stage_id,rank);
    create unique index test_race_roster_unique on race_results(race_edition_id,race_roster_id);
    create unique index test_race_rank_unique on race_results(race_edition_id,final_rank);`);

  await season(1,28,'completed');
  await season(4); await team('History',4); await rider('Historical',4,50,1);
  await classic('past-classic',4,'History','Historical');
  await prepare(4);
  const historical = await snapshot(4);
  const oldReceipt = await rows('select * from season_award_finalizations where season_id=$1', [id('s4')]);
  await season(5,27); await team('Alpha',5); await team('Bravo',5); await team('Robot',5,true);
  await rider('Poulidor',5,100,1);
  await rider('Earlier alphabetical',5,100,2);
  await rider('Higher rank lower points',5,90,1);
  await rider('More UCI but fewer seconds',5,1000,1);
  await rider('Other teammate',5,900,2);
  await rider('Bot rider',5,9000,1);
  await rider('Not a finisher',5,9000,1);
  await rider('Cancelled races',5,9000,1);
  await rider('Team time trial specialist',5,9000,1);

  const tour = await event('poulidor-tour',5,['road','individual_time_trial','team_time_trial']);
  await stageResult(tour,0,'Alpha','Poulidor');
  await stageResult(tour,1,'Alpha','Poulidor');
  await stageResult(tour,2,'Alpha','Poulidor');
  await overall(tour,'Alpha','Poulidor');
  await classic('poulidor-classic',5,'Alpha','Poulidor');
  // Transfer history is read from the result's registration, not current roster.
  await classic('poulidor-former-club',5,'Bravo','Poulidor');
  // A federation selection also contributes to the individual's total.
  await classic('poulidor-national-selection',5,null,'Poulidor');
  for (let index=0; index<6; index++) await classic(`tie-${index}`,5,'Bravo','Earlier alphabetical');
  for (let index=0; index<6; index++) await classic(`points-tie-${index}`,5,'Bravo','Higher rank lower points');
  for (let index=0; index<4; index++) {
    await classic(`teammate-a-${index}`,5,'Alpha','More UCI but fewer seconds');
    await classic(`teammate-b-${index}`,5,'Alpha','Other teammate');
  }
  for (let index=0; index<8; index++) {
    await classic(`bot-${index}`,5,'Robot','Bot rider');
    await classic(`cancelled-${index}`,5,'Alpha','Cancelled races','road','cancelled');
    await classic(`ttt-${index}`,5,'Alpha','Team time trial specialist','team_time_trial');
    const dnf = await event(`dnf-${index}`,5);
    await stageResult(dnf,0,'Alpha','Not a finisher',null,index%2 ? 'did_not_start' : 'did_not_finish');
    await overall(dnf,'Alpha','Not a finisher',null,'did_not_finish');
  }
  // Future manager must not capture an earlier season's award.
  await season(6);
  await db.query('insert into sporting_directors(id,display_name) values($1,$2)', [id('future-director'), 'Future director']);
  await db.query(`update team_manager_assignments set end_season_id=$1,status='ended' where id=$2`, [id('s5'), id('manager-Alpha')]);
  await db.query(`insert into team_manager_assignments values($1,$2,$3,'general_manager','active',$4,null,'2026-12-01')`,
    [id('future-assignment'),id('team-Alpha'),id('future-director'),id('s6')]);
  const beforeMigration = await rows('select * from season_awards order by season_id,award_key');
  // Compare every pre-existing winner against the unmodified builder. This
  // transaction is local to this isolated WASM database, never to production.
  await db.exec('begin');
  await db.query('update seasons set current_day_number=28 where id=$1',[id('s5')]);
  await prepare(5);
  const expectedExisting = comparable(await snapshot(5));
  await db.exec('rollback');

  await db.exec(await readFile('supabase/migrations/20261201223000_add_poupou_season_award.sql', 'utf8'));
  eq(await rows('select * from season_awards order by season_id,award_key'), beforeMigration, 'Deployment creates no award and changes no historical rows');
  eq(await snapshot(4), historical, 'Historical ceremony remains frozen');
  eq(await rows('select * from season_award_finalizations where season_id=$1', [id('s4')]), oldReceipt, 'Historical receipt remains unchanged');
  eq(await scalar('select private.create_season_poupou_award($1)',[id('s4')]), 0, 'No Poupou before season five');
  eq((await prepare(5)).ready,false,'J27 cannot create a trophy');
  eq((await poupou(5)).length,0,'No trophy before the final day');
  await db.query('update seasons set current_day_number=28 where id=$1',[id('s5')]);

  const pending = await event('pending-edition',5,['road'],'in_progress');
  eq((await prepare(5)).ready,false,'An unfinished edition defers the ceremony');
  eq(await scalar('select private.create_season_poupou_award($1)',[id('s5')]),0,'The new calculator also guards unfinished sources');
  eq(await scalar('select private.create_season_awards_for_season($1)',[id('s5')]),0,'Direct builder calls do not finalize early');
  await db.query("update race_editions set status='completed' where id=$1",[id(`race-${pending.name}`)]);
  await db.query("update stages set status='in_progress' where id=$1",[id(`stage-${pending.name}-0`)]);
  eq((await prepare(5)).ready,false,'A completed edition with an unfinished stage is still deferred');
  eq(await scalar('select count(*)::int from season_award_finalizations where season_id=$1',[id('s5')]),0,'No finalization receipt can omit the Poupou calculation');
  eq((await snapshot(5)).length,0,'Existing awards are also deferred until all calculations can finish');
  await db.query("update race_editions set status='cancelled' where id=$1",[id(`race-${pending.name}`)]);

  const result = await prepare(5);
  eq(result.ready,true,'A cancelled edition does not wait on abandoned stages');
  const [winner] = await poupou(5);
  eq((await poupou(5)).length,1,'There is one deterministic Poupou winner');
  eq(winner.recipient_type,'director','The director receives the trophy');
  eq(winner.sporting_director_id,id('ds-Alpha'),'Historic manager receives the trophy rather than a future manager');
  eq(winner.rider_id,id('rider-Poulidor'),'The rider remains explicitly associated with the trophy');
  eq(winner.team_id,id('team-Alpha'),'Transferred rider is associated with the club contributing most second places');
  eq(winner.stat_value,6,'Stage seconds, one-day seconds and tour general are counted once; TTT is excluded');
  eq(winner.metadata.secondPlaces,{oneDay:3,stages:2,general:1},'The individual result breakdown is preserved');
  eq(winner.metadata.teamSecondPlaces,4,'The selected club contributed four of the six second places');
  eq(winner.metadata.rider,{id:id('rider-Poulidor'),name:'Poulidor Cycliste'},'Rider identity is frozen for the director display');
  eq(winner.metadata.detail,'Poulidor Cycliste · 6 deuxièmes places','The trophy carries a readable rider detail');
  eq(winner.recipient_name,'Alpha','The frozen recipient name is the director name');
  eq(result.awardCount,(await snapshot(5)).length,'Gala count is dynamic and includes the new trophy');
  eq(await scalar('select award_count from season_award_finalizations where season_id=$1',[id('s5')]),result.awardCount,'Finalization includes Poupou before freezing the season');
  const frozen = await snapshot(5);
  eq(comparable(frozen),expectedExisting,'All existing award calculations and metadata remain unchanged');
  await db.query("update stage_results set rank=null,status='did_not_finish' where race_roster_id in(select id from race_rosters where rider_id=$1)",[id('rider-Poulidor')]);
  await db.query('update rider_season_summaries set points=999999 where rider_id=$1',[id('rider-Earlier alphabetical')]);
  eq((await prepare(5)).reason,'already-finalized','Repeated publication is idempotent');
  eq(await snapshot(5),frozen,'Result/ownership changes after the ceremony cannot alter any award');
  await db.query("update seasons set status='completed' where id=$1",[id('s5')]);
  eq(await snapshot(5),frozen,'Completion trigger preserves the same frozen awards');
  eq(await scalar('select private.create_season_poupou_award($1)',[id('s5')]),0,'Private calculator also respects the immutable receipt');

  // Following seasons need no manual reactivation and use the completion trigger.
  await team('Next season',6); await rider('Next Poupou',6,10,1);
  await classic('next-season',6,'Next season','Next Poupou');
  const pendingNext = await event('pending-next',6,['road'],'in_progress');
  await db.query("update seasons set status='completed' where id=$1",[id('s6')]);
  eq(await scalar('select count(*)::int from season_award_finalizations where season_id=$1',[id('s6')]),0,'Completion trigger cannot finalize pending results');
  eq((await prepare(6)).ready,false,'Completed-season RPC cannot announce readiness before a receipt');
  await db.query("update race_editions set status='cancelled' where id=$1",[id(`race-${pendingNext.name}`)]);
  eq((await prepare(6)).ready,true,'Completed-season fallback succeeds once remaining edition is cancelled');
  eq((await poupou(6))[0].rider_id,id('rider-Next Poupou'),'Poupou is automatically calculated again in S6');
  eq((await poupou(6))[0].stat_value,1,'One-day general is never counted a second time');

  await season(7); await team('No runner-up',7); await rider('Winner only',7,50,1);
  const onlyWinner = await event('winner-only',7);
  await stageResult(onlyWinner,0,'No runner-up','Winner only',1);
  await overall(onlyWinner,'No runner-up','Winner only',1);
  eq((await prepare(7)).ready,true,'A season with no eligible runner-up still finalizes');
  eq((await poupou(7)).length,0,'No zero-value Poupou is invented');

  // Equal rider totals and points are settled by UCI rank, then name, then UUID.
  await season(8); await team('Tie club',8);
  for(const name of ['Zulu','Alpha']) {
    await rider(name,8,80,4);
    await classic(`name-tie-${name}`,8,'Tie club',name);
  }
  await prepare(8);
  eq((await poupou(8))[0].rider_id,id('rider-Alpha'),'Equal UCI ranks are settled deterministically by rider name');
  await season(9); await team('UUID club',9);
  for(const name of ['First identity','Second identity']) {
    await rider(name,9,80,4);
    await classic(`uuid-tie-${name}`,9,'UUID club',name);
  }
  await db.query("update riders set first_name='Same',last_name='Name' where id=any($1::uuid[])", [[id('rider-First identity'),id('rider-Second identity')]]);
  await prepare(9);
  eq((await poupou(9))[0].rider_id,[id('rider-First identity'),id('rider-Second identity')].sort()[0],'Exact name ties resolve to one stable rider UUID');

  await season(10); await team('Few starts',10); await team('Most starts',10);
  await rider('International only',10,40,1);
  await classic('international-only-cc',10,null,'International only');
  await classic('international-only-cm',10,null,'International only');
  for(const [club,count] of [['Few starts',1],['Most starts',2]]) {
    for(let index=0; index<count; index++) {
      const start = await event(`international-start-${club}-${index}`,10);
      await stageResult(start,0,club,'International only',4);
      await overall(start,club,'International only',4);
    }
  }
  await prepare(10);
  const [international] = await poupou(10);
  eq(international.stat_value,2,'International-only seconds remain eligible without club second places');
  eq(international.sporting_director_id,id('ds-Most starts'),'International-only rider falls back to majority of club starts');
  eq(international.metadata.clubAttribution,'starts','The majority-start attribution is recorded');
  eq(international.metadata.teamSecondPlaces,0,'National-selection seconds are not falsely attributed to club results');

  await season(11); await season(12);
  await team('Season end contract',11); await team('Expired contract',11); await team('Future contract',12);
  await rider('Only national starts',11,20,1);
  await classic('only-national-starts',11,null,'Only national starts');
  for(const [label,club,start,end,left,status,signed] of [
    ['valid','Season end contract',10,11,null,'active','2026-01-01'],
    ['expired','Expired contract',10,11,11,'terminated','2026-06-01'],
    ['cancelled','Expired contract',11,11,null,'cancelled','2026-07-01'],
    ['planned','Expired contract',11,11,null,'planned','2026-11-30'],
    ['future','Future contract',12,12,null,'active','2026-12-01'],
  ]) {
    await db.query(`insert into rider_contracts(id,rider_id,team_id,start_season_id,end_season_id,left_season_id,status,joined_day_number,signed_at)
      values($1,$2,$3,$4,$5,$6,$7,1,$8)`,[id(`intl-contract-${label}`),id('rider-Only national starts'),id(`team-${club}`),id(`s${start}`),id(`s${end}`),left?id(`s${left}`):null,status,signed]);
  }
  await prepare(11);
  const [contractFallback] = await poupou(11);
  eq(contractFallback.sporting_director_id,id('ds-Season end contract'),'National-only starts use a contract valid at the historical season end');
  eq(contractFallback.metadata.clubAttribution,'season_end_contract','Contract fallback is explicit in the frozen details');
  eq(contractFallback.team_id,id('team-Season end contract'),'Planned, cancelled, departed and future contracts cannot redirect the award');

  await team('Late stage',12); await rider('Late stage rider',12,20,1);
  const lateStage = await classic('late-stage',12,'Late stage','Late stage rider');
  await db.query("update stages set status='in_progress' where id=$1",[id(`stage-${lateStage.name}-0`)]);
  eq((await prepare(12)).ready,false,'A late stage prevents premature season finalization');
  await db.query("update stages set status='completed' where id=$1",[id(`stage-${lateStage.name}-0`)]);
  eq((await prepare(12)).ready,true,'The existing publication path resumes automatically after the late stage completes');
  eq((await poupou(12))[0].stat_value,1,'Late-stage result is included in the eventual trophy');

  for(const role of ['anon','authenticated','service_role']) {
    eq(await scalar(`select has_function_privilege($1,'private.create_season_poupou_award(uuid)','execute')`,[role]),false,`${role} cannot bypass the canonical builder`);
    eq(await scalar(`select has_function_privilege($1,'private.poupou_sources_terminal(uuid)','execute')`,[role]),false,`${role} cannot invoke the new internal readiness helper`);
  }
  for(const role of ['anon','authenticated']) {
    eq(await scalar(`select has_function_privilege($1,'private.create_season_awards_for_season(uuid)','execute')`,[role]),false,`${role} cannot create awards`);
    eq(await scalar(`select has_function_privilege($1,'public.prepare_cyclogazette_season_gala(uuid)','execute')`,[role]),false,`${role} cannot publish a ceremony`);
  }
  console.log(`${checks} isolated PostgreSQL Poupou checks passed. No network or production data used.`);
} catch (error) {
  console.error(JSON.stringify({message:error.message,detail:error.detail,where:error.where?.slice(0,2000)},null,2));
  process.exitCode = 1;
} finally {
  await db.close();
}
