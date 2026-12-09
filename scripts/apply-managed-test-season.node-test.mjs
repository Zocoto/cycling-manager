import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {PGlite} from 'file:///C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js';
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

test('fresh SQL uses the native DNS/DNF edition ledger for road and TT while preserving the original entry and another race',async()=>{
  const f=fixture(),original=JSON.stringify(f.execution),head=f.riders[0].id,dns=f.riders[1].id;
  f.race.race_format='stage_race';
  f.race.stages=[{...f.race.stages[0],status:'completed',departure_at:'2026-12-08T13:00:00Z'},
    ...['road','individual_time_trial','team_time_trial'].map((type,i)=>({...f.race.stages[0],id:id(21+i),stage_number:i+2,stage_type:type,departure_at:`2026-12-${String(10+i).padStart(2,'0')}T13:00:00Z`}))];
  const initialRace={...f.race,id:id(12),race_format:'one_day',stages:[{...f.race.stages[1],id:id(24),stage_number:1}]};
  f.snapshot.calendar.push(initialRace);
  f.plan.preparation_targets.push({...f.target,race_edition_id:initialRace.id});
  const initialReg={...f.registration,id:id(31),race_edition_id:initialRace.id};
  const db=new PGlite();
  try{
    await db.exec(`create table public.seasons(id uuid,status text,current_day_number integer);
      create table public.team_seasons(id uuid,team_id uuid,season_id uuid);
      create table public.team_manager_assignments(team_id uuid,sporting_director_id uuid,role text,status text);
      create table public.sporting_directors(id uuid,auth_user_id uuid,status text);
      create table public.race_registrations(id uuid,team_season_id uuid,race_edition_id uuid,status text,entry_method text);
      create table public.race_rosters(race_registration_id uuid,rider_id uuid,status text,race_role text);
      create table public.stages(id uuid,race_edition_id uuid,status text,departure_at timestamptz);
      create table public.official_stage_simulations(stage_id uuid);
      create table public.stage_rider_unavailabilities(stage_id uuid,race_edition_id uuid,rider_id uuid,reason text);`);
    await db.query('insert into public.seasons values($1,$2,$3)',[f.team.season_id,'active',6]);
    await db.query('insert into public.team_seasons values($1,$2,$3)',[f.team.team_season_id,f.team.team_id,f.team.season_id]);
    await db.query('insert into public.team_manager_assignments values($1,$2,$3,$4)',[f.team.team_id,f.identity.director_id,'general_manager','active']);
    await db.query('insert into public.sporting_directors values($1,$2,$3)',[f.identity.director_id,f.identity.auth_user_id,'active']);
    for(const reg of [f.registration,initialReg]){
      await db.query('insert into public.race_registrations values($1,$2,$3,$4,$5)',[reg.id,reg.team_season_id,reg.race_edition_id,'accepted','requested']);
      for(const rider of f.riders)await db.query('insert into public.race_rosters values($1,$2,$3,$4)',[reg.id,rider.id,'confirmed',rider.id===head?'leader':'auto']);
    }
    for(const race of f.snapshot.calendar)for(const stage of race.stages)await db.query('insert into public.stages values($1,$2,$3,$4)',[stage.id,race.id,stage.status,stage.departure_at]);
    for(const row of [[id(20),head,'did_not_finish'],[id(20),head,'did_not_finish'],[id(23),dns,'did_not_start']])await db.query('insert into public.stage_rider_unavailabilities values($1,$2,$3,$4)',[row[0],f.race.id,row[1],row[2]]);
    const results=await db.exec(managedFreshStateSql(f.identity,f.snapshot,f.team.season_id,6));
    const state=results.find(result=>result.rows[0]?.registrations)?.rows[0];assert.ok(state);
    const active=state.registrations.find(reg=>reg.id===f.registration.id),untouched=state.registrations.find(reg=>reg.id===initialReg.id);
    const expected=f.registration.rider_ids.filter(riderId=>![head,dns].includes(riderId));
    assert.deepEqual(active.registered_rider_ids,[...f.registration.rider_ids].sort());
    assert.deepEqual(active.rider_ids,[...expected].sort());assert.deepEqual(active.roles.map(role=>role.riderId),[...expected].sort());
    assert.deepEqual(untouched.rider_ids,[...f.registration.rider_ids].sort());assert.equal(untouched.roles.find(role=>role.riderId===head).role,'leader');
    const built=managedFreshPreparationInput(f.snapshot,f.plan,f.team.team_id,state,now);
    const remaining=built.actions.filter(action=>action.args.p_race_edition_id===f.race.id);assert.equal(remaining.length,3);
    for(const action of remaining){
      assert.deepEqual((action.args.p_plan??action.args.p_roles).map(row=>row.riderId).sort(),[...expected].sort());
      if(action.args.p_roles)assert.ok(action.args.p_roles.some(row=>['leader','leader_sprinter'].includes(row.role)));
      assert.ok(!JSON.stringify(action.args).includes(head));assert.ok(!JSON.stringify(action.args).includes(dns));
    }
    const ttt=remaining.find(action=>action.args.p_stage_id===id(23));assert.equal(ttt.args.p_plan.reduce((sum,row)=>sum+row.relaySharePct,0),100);
    assert.equal(built.actions.find(action=>action.args.p_race_edition_id===initialRace.id).args.p_roles.length,8);
    assert.ok(!built.actions.some(action=>action.args.p_stage_id===id(20)));
    assert.equal(JSON.stringify(f.execution),original,'Initial registration actions must retain their exact reviewed entry');
  }finally{await db.close();}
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

test('--prepare preserves the signed final-roster guard for a resumable native surplus release',()=>{
  const f=fixture(),expected=f.execution.teams[0].actions[0].args.p_roster,interim=expected.slice(1),final=[...interim,{riderId:id(999),role:'domestique'}];
  f.execution.teams[0].actions=[{key:'reviewed:surplus-release',team_id:f.team.team_id,rpc:'update_current_team_race_roster_with_roles',max_cash_cost:0,
    args:{p_race_edition_id:f.race.id,p_roster:interim,p_expected_roster:expected},skip_if_final_roster:final,skip_if_reviewed_rosters:[[...interim.slice(1),{riderId:id(998),role:'domestique'}]]}];
  const stored=storedFixture(f);try{
    const result=runManagedTestSeason(['--prepare',stored.folder,f.team.team_id,stored.hash]);
    const sql=readFileSync(result.sql_files[0],'utf8');assert.match(sql,/already_completed/);assert.ok(sql.includes(id(999)));assert.ok(sql.includes(id(998)));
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
