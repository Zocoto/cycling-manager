import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {managedExecutionBatches,managedFreshStateSql,managedFreshPreparationInput,runManagedTestSeason} from './apply-managed-test-season.mjs';

const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const now=Date.parse('2026-12-09T10:00:00Z');
const prep='save_current_team_race_preparation_with_sprint';
function fixture(){
  const identities=Array.from({length:20},(_,i)=>({director_id:id(1000+i),auth_user_id:id(2000+i),team_id:id(3000+i),team_season_id:id(4000+i)}));
  const identity=identities[0],team={...identity,bot_key:'tibz21',season_id:id(1),current_day_number:6};
  const riders=Array.from({length:8},(_,i)=>({id:id(100+i),team_id:team.team_id,status:'active',form:98,morale:80,fatigue:0,mountain:80-i,hills:75-i,flat:70+i,sprint:69+i,
    acceleration:70,time_trial:70,cobbles:65,downhill:65,endurance:80,resistance:80,recovery:80,breakaway:65,prologue:70}));
  const race={id:id(10),race_id:id(11),competition_type:'standard',category:'continental',race_format:'one_day',stages:[{id:id(20),stage_number:1,stage_type:'road',profile_type:'mountain',status:'planned',departure_at:'2026-12-10T13:00:00Z'}]};
  const registration={id:id(30),team_id:team.team_id,team_season_id:team.team_season_id,race_edition_id:race.id,status:'accepted',entry_method:'requested',rider_ids:riders.map(r=>r.id)};
  const target={team_id:team.team_id,bot_key:team.bot_key,race_edition_id:race.id,leader_rider_id:riders[0].id,rider_ids:[...registration.rider_ids],reason:'sponsor_race_result',objective_ids:[id(50)]};
  const snapshot={context:[team],riders,calendar:[race],registrations:[]};
  const plan={season_id:team.season_id,current_day:6,preparation_targets:[target]};
  const state={registrations:[registration],stages:race.stages.map(stage=>({...stage,race_edition_id:race.id,has_official_simulation:false}))};
  const action={key:'managed-test:tibz21:register:fixture',team_id:team.team_id,rpc:'save_current_team_competition_roster_with_roles',args:{p_race_edition_id:race.id,p_roster:riders.map(rider=>({riderId:rider.id,role:'auto'})),p_commitment_amount:0},max_cash_cost:0};
  const execution={season_id:team.season_id,current_day:6,teams:identities.map(row=>({team_id:row.team_id,actions:row===identity?[action]:[]}))};
  return {identities,team,identity,riders,race,registration,target,snapshot,plan,state,execution};
}
function storedFixture(f){
  const folder=mkdtempSync(path.join(tmpdir(),'managed-test-driver-'));
  const write=(name,value)=>writeFileSync(path.join(folder,name),JSON.stringify(value));
  write('identity.json',{rows:f.identities});write('snapshot-normalized.json',f.snapshot);write('season-plan.json',f.plan);write('execution-actions.json',f.execution);
  const hash=createHash('sha256').update(readFileSync(path.join(folder,'execution-actions.json'))).digest('hex');
  return {folder,hash,cleanup:()=>rmSync(folder,{recursive:true,force:true})};
}

test('ordered batches stay within four paid actions or eight pure preparations',()=>{
  const actions=[...Array.from({length:10},(_,i)=>({key:`registration-${i}`,rpc:'save_current_team_competition_roster_with_roles'})),...Array.from({length:18},(_,i)=>({key:`prep-${i}`,rpc:prep})),{key:'camp',rpc:'book_current_team_form_camps'}];
  const batches=managedExecutionBatches(actions);
  assert.deepEqual(batches.map(batch=>batch.length),[4,4,2,8,8,2,1]);assert.deepEqual(batches.flat(),actions);
});

test('fresh SQL is bounded read-only and validates every interpolated identifier and day',()=>{
  const f=fixture(),sql=managedFreshStateSql(f.identity,f.snapshot,f.team.season_id,6);
  assert.match(sql,/begin read only/);assert.match(sql,/statement_timeout='5s'/);assert.match(sql,/lock_timeout='250ms'/);assert.match(sql,/official_stage_simulations/);assert.match(sql,/a\.sporting_director_id=/);
  assert.ok(sql.includes(f.team.team_id)&&sql.includes(f.race.id));assert.ok(!sql.includes(f.identities[1].team_id));
  assert.throws(()=>managedFreshStateSql(f.identity,f.snapshot,f.team.season_id,'6;select 1'),/Invalid current day/);
  assert.throws(()=>managedFreshStateSql({...f.identity,auth_user_id:"';select 1"},f.snapshot,f.team.season_id,6),/UUID/);
  assert.throws(()=>managedFreshStateSql(f.identity,{calendar:[]},f.team.season_id,6),/calendar size/);
});

test('fresh preparations use the actual owned lineup, isolate the team and cost zero',()=>{
  const f=fixture();f.registration.rider_ids.pop();
  f.snapshot.context.push({...f.identities[1],bot_key:'garzol'});f.snapshot.riders.push({...f.riders[0],id:id(999),team_id:f.identities[1].team_id});
  f.plan.preparation_targets.push({...f.target,team_id:f.identities[1].team_id,bot_key:'garzol'});
  const before=JSON.stringify(f),built=managedFreshPreparationInput(f.snapshot,f.plan,f.team.team_id,f.state,now);
  assert.equal(JSON.stringify(f),before);assert.equal(built.actions.length,1);assert.equal(built.warnings[0].reason,'roster_changed');
  assert.equal(built.actions[0].team_id,f.team.team_id);assert.equal(built.actions[0].max_cash_cost,0);
  assert.deepEqual(built.actions[0].args.p_roles.map(role=>role.riderId).sort(),[...f.registration.rider_ids].sort());
  assert.deepEqual(Object.keys(built.actions[0]).sort(),['args','key','max_cash_cost','rpc','team_id']);
});

test('fresh status wins over snapshot: departed, cancelled, simulated and unverified stages are skipped',()=>{
  const f=fixture();f.race.stages=Array.from({length:5},(_,i)=>({...f.race.stages[0],id:id(20+i),stage_number:i+1}));
  f.state.stages=f.race.stages.slice(0,4).map(stage=>({...stage,race_edition_id:f.race.id,has_official_simulation:false}));
  f.state.stages[0].departure_at='2026-12-09T09:00:00Z';f.state.stages[1].status='cancelled';f.state.stages[2].has_official_simulation=true;
  const built=managedFreshPreparationInput(f.snapshot,f.plan,f.team.team_id,f.state,now);
  assert.equal(built.actions.length,1);assert.equal(built.actions[0].args.p_stage_id,id(23));assert.equal(built.stage_plans.length,1);assert.equal(built.skipped.length,4);
});

test('foreign registrations, team-seasons and unreviewed stages fail closed',()=>{
  for(const field of ['team_id','team_season_id','race_edition_id']){
    const f=fixture();f.registration[field]=id(999);
    assert.throws(()=>managedFreshPreparationInput(f.snapshot,f.plan,f.team.team_id,f.state,now),/Foreign|Unreviewed/);
  }
  const f=fixture();f.state.stages[0].race_edition_id=id(999);assert.throws(()=>managedFreshPreparationInput(f.snapshot,f.plan,f.team.team_id,f.state,now),/outside its reviewed race/);
});

test('--prepare writes reviewable SQL offline and requires the exact reviewed bytes',()=>{
  const f=fixture(),stored=storedFixture(f);
  try{
    const result=runManagedTestSeason(['--prepare',stored.folder,f.team.team_id,stored.hash]);
    assert.equal(result.prepared,true);assert.equal(result.completed,false);assert.equal(result.batches,1);assert.equal(result.sql_files.length,2);
    assert.ok(result.sql_files.every(file=>existsSync(file)));assert.match(readFileSync(result.sql_files[0],'utf8'),/set_config\('request.jwt.claim.role','authenticated'/);
    assert.equal(existsSync(path.join(stored.folder,'execution',f.team.team_id,'receipts.jsonl')),false);
    writeFileSync(path.join(stored.folder,'execution-actions.json'),JSON.stringify(f.execution)+'\n');
    assert.throws(()=>runManagedTestSeason(['--prepare',stored.folder,f.team.team_id,stored.hash]),/hash changed/);
  }finally{stored.cleanup();}
});

test('even an empty-action team requires all twenty unique auth identities and the exact team-season',()=>{
  for(const mismatch of ['duplicate_auth','snapshot_season']){
    const f=fixture();f.execution.teams[0].actions=[];
    if(mismatch==='duplicate_auth')f.identities[1].auth_user_id=f.identities[0].auth_user_id;else f.snapshot.context[0].team_season_id=id(999);
    const stored=storedFixture(f);
    try{assert.throws(()=>runManagedTestSeason(['--prepare',stored.folder,f.team.team_id,stored.hash]),/Duplicate scoped auth_user_id|Snapshot team-season/);}finally{stored.cleanup();}
  }
});
