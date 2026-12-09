import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {buildManagedTestCorrectionExecution,prepareManagedTestCorrectionExecution} from './prepare-managed-test-correction-execution.mjs';
import {managedExecutionBatches,managedFreshPreparationInput} from './apply-managed-test-season.mjs';

const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const now=Date.parse('2026-12-09T10:00:00Z');
const role=(n,value='auto')=>({riderId:id(n),role:value});
function fixture(){
  const identities=Array.from({length:20},(_,i)=>({team_id:id(100+i),team_season_id:id(200+i),director_id:id(300+i),auth_user_id:id(400+i),season_id:id(1),current_day_number:6,bot_key:`account${i}`}));
  const team=identities[0],calendar=Array.from({length:3},(_,i)=>({id:id(20+i),competition_type:'standard',category:'continental',race_format:'one_day',
    status:'registration_open',registration_policy:'open',registration_closes_at:'2026-12-10T00:00:00Z',withdrawal_closes_at:'2026-12-10T01:00:00Z',minimum_roster_size:2,maximum_roster_size:4,
    stages:[{id:id(40+i),stage_number:1,day:7,day_slot:'early',status:'planned',stage_type:'road',profile_type:'sprint',departure_at:'2026-12-10T13:00:00Z'}]}));
  const original=[role(10,'leader'),role(11)],wanted=[role(10,'leader'),role(12)];
  const actual={id:id(30),team_id:team.team_id,team_season_id:team.team_season_id,race_edition_id:calendar[0].id,status:'accepted',rider_ids:original.map(row=>row.riderId),roles:original};
  const update={key:'correction:account0:sprint',team_id:team.team_id,team_season_id:team.team_season_id,registration_id:actual.id,race_edition_id:actual.race_edition_id,
    expected_roles:original,expected_rider_ids:actual.rider_ids,roles:wanted,rider_ids:wanted.map(row=>row.riderId)};
  const target={team_id:team.team_id,bot_key:team.bot_key,race_edition_id:actual.race_edition_id,rider_ids:update.rider_ids,leader_rider_id:id(10),sporting_leader_authoritative:true};
  const snapshot={now:new Date(now).toISOString(),context:identities,riders:Array.from({length:8},(_,i)=>({id:id(10+i),team_id:team.team_id,status:'active',form:98,morale:80})),calendar,registrations:[actual],busy:[]};
  const correctionPlan={season_id:id(1),current_day:6,registrations:[],roster_updates:[update],preparation_targets:[target],additional_actions:[]};
  return {identities,team,snapshot,correctionPlan,update,target,actual};
}
const build=f=>buildManagedTestCorrectionExecution(f);

test('incremental correction emits only the actual optimistic delta and affected future preparations',()=>{
  const f=fixture();f.correctionPlan.preparation_targets.push({...f.target,race_edition_id:id(21)});
  const before=JSON.stringify(f),built=build(f),actions=built.execution.teams[0].actions;
  assert.equal(JSON.stringify(f),before);assert.equal(actions.length,1);assert.equal(actions[0].rpc,'update_current_team_race_roster_with_roles');
  assert.deepEqual(actions[0].args.p_expected_roster,f.actual.roles);assert.deepEqual(actions[0].args.p_roster,f.update.roles);
  assert.equal(built.plan.preparation_targets.length,1);assert.equal(built.summary.mode,'incremental_correction');assert.equal(built.summary.new_paid_actions,0);
  const state={registrations:[{...f.actual,rider_ids:f.update.rider_ids,roles:f.update.roles}],stages:[{...f.snapshot.calendar[0].stages[0],race_edition_id:id(20),has_official_simulation:false}]};
  const preps=managedFreshPreparationInput(f.snapshot,built.plan,f.team.team_id,state,now);assert.equal(preps.actions.length,1);assert.equal(preps.actions[0].args.p_stage_id,id(40));
});

test('a current matching correction is idempotent and never replays old registrations or paid camps',()=>{
  const f=fixture();f.actual.roles=f.update.roles;f.actual.rider_ids=f.update.rider_ids;
  f.snapshot.calendar[0].registration_closes_at='2026-12-08T00:00:00Z';
  f.correctionPlan.camp_proposals=[{key:'old-proposal'}];f.correctionPlan.reconnaissance_proposals=[{key:'old-proposal'}];
  const result=build(f);assert.equal(result.execution.teams.flatMap(team=>team.actions).length,0);assert.equal(result.summary.already_matching,1);
  assert.deepEqual(result.plan.camp_proposals,[]);assert.deepEqual(result.plan.reconnaissance_proposals,[]);
});

test('started, persisted, policy-closed and either expired native deadline block edits',()=>{
  for(const change of [race=>race.status='in_progress',race=>race.stages[0].status='completed',race=>race.stages[0].has_official_simulation=true,
    race=>race.registration_policy='closed',race=>race.registration_closes_at='2026-12-09T09:00:00Z',race=>race.withdrawal_closes_at='2026-12-09T09:00:00Z',race=>race.stages[0].departure_at='2026-12-09T09:00:00Z']){
    const f=fixture();change(f.snapshot.calendar[0]);assert.throws(()=>build(f),/registration_open|policy|deadline|started, simulated/);
  }
});

test('a tour leader can change through the native roster delta before departure and future stage roles follow the new declaration',()=>{
  const f=fixture();f.snapshot.calendar[0].race_format='stage_race';assert.equal(build(f).summary.roster_update_actions,1);
  f.update.roles=[role(12,'leader'),role(10,'sprinter')];f.update.rider_ids=f.update.roles.map(row=>row.riderId);
  const built=build(f);assert.equal(built.plan.preparation_targets[0].leader_rider_id,id(12));
  const state={registrations:[{...f.actual,rider_ids:f.update.rider_ids,roles:f.update.roles}],stages:[{...f.snapshot.calendar[0].stages[0],race_edition_id:id(20),has_official_simulation:false}]};
  const preps=managedFreshPreparationInput(f.snapshot,built.plan,f.team.team_id,state,now);assert.equal(preps.stage_plans[0].leader_rider_id,id(12));
  assert.equal(preps.actions[0].args.p_roles.find(row=>row.riderId===id(12)).role,'leader');
});

test('only an actual published conference protects its announced rider from removal',()=>{
  const f=fixture();f.snapshot.press=[{team_id:f.team.team_id,race_edition_id:id(20),leader_rider_id:id(11),status:'published'}];
  assert.throws(()=>build(f),/published conference leader/);f.snapshot.press[0].status='settled';assert.equal(build(f).summary.roster_update_actions,1);
});

test('a reviewed one-day specialist remains authoritative even when another rider has the general registration leader role',()=>{
  const f=fixture();f.target.leader_rider_id=id(12);
  const built=build(f);assert.equal(built.plan.preparation_targets[0].leader_rider_id,id(12));
  assert.equal(built.execution.teams[0].actions[0].args.p_roster.find(row=>row.riderId===id(10)).role,'leader');
  const state={registrations:[{...f.actual,rider_ids:f.update.rider_ids,roles:f.update.roles}],stages:[{...f.snapshot.calendar[0].stages[0],race_edition_id:id(20),has_official_simulation:false}]};
  const preps=managedFreshPreparationInput(f.snapshot,built.plan,f.team.team_id,state,now);
  assert.equal(preps.stage_plans[0].leader_rider_id,id(12));assert.equal(preps.actions[0].args.p_roles.find(row=>row.riderId===id(12)).role,'leader_sprinter');
});

test('stale roles, foreign riders, invalid roster bounds and pending entries fail closed',()=>{
  for(const change of [f=>f.actual.roles=[role(10,'leader'),role(11,'sprinter')],f=>f.snapshot.riders.find(row=>row.id===id(12)).team_id=id(101),
    f=>f.snapshot.calendar[0].minimum_roster_size=3,f=>f.actual.status='pending',f=>f.update.expected_rider_ids=[id(11),id(12)]]){
    const f=fixture();change(f);assert.throws(()=>build(f),/Actual roster differs|current owned|size bounds|actual accepted|Expected rider IDs/);
  }
});

test('new entries are explicit, have no expected roster, and cannot rebook a withdrawn or preparation-only race',()=>{
  const f=fixture(),entry={...f.update,key:'correction:account0:new',race_edition_id:id(21),roles:[role(13),role(14)],rider_ids:[id(13),id(14)]};
  f.correctionPlan.registrations=[entry];f.correctionPlan.preparation_targets.push({...f.target,race_edition_id:id(21),rider_ids:entry.rider_ids,leader_rider_id:id(13)});
  const actions=build(f).execution.teams[0].actions;assert.equal(actions.length,2);
  const created=actions.find(action=>action.args.p_race_edition_id===id(21));assert.equal(created.rpc,'save_current_team_competition_roster_with_roles');
  assert.equal(Object.hasOwn(created.args,'p_expected_roster'),false);
  f.snapshot.calendar[1].preparation_only=true;assert.throws(()=>build(f),/preparation-only/);f.snapshot.calendar[1].preparation_only=false;
  f.snapshot.registrations.push({...f.actual,id:id(31),race_edition_id:id(21),status:'withdrawn'});assert.throws(()=>build(f),/cannot overwrite or rebook/);
});

test('reservation releases are ordered before additions even across distinct action batches',()=>{
  const f=fixture();f.actual.roles=[role(10,'leader'),role(11),role(12)];f.actual.rider_ids=f.actual.roles.map(row=>row.riderId);
  f.update.expected_roles=f.actual.roles;f.update.expected_rider_ids=f.actual.rider_ids;f.update.roles=[role(10,'leader'),role(11)];f.update.rider_ids=[id(10),id(11)];
  const other={...f.update,key:'correction:account0:other',race_edition_id:id(21),registration_id:id(31),expected_roles:[role(13),role(14)],expected_rider_ids:[id(13),id(14)],roles:[role(12),role(13)],rider_ids:[id(12),id(13)]};
  f.snapshot.registrations.push({...f.actual,id:id(31),race_edition_id:id(21),roles:other.expected_roles,rider_ids:other.expected_rider_ids});
  f.correctionPlan.roster_updates=[other,f.update];f.correctionPlan.preparation_targets.push({...f.target,race_edition_id:id(21),rider_ids:other.rider_ids,leader_rider_id:id(13)});
  const actions=build(f).execution.teams[0].actions;assert.equal(actions[0].args.p_race_edition_id,id(20));assert.equal(actions[1].args.p_race_edition_id,id(21));
  assert.ok(managedExecutionBatches(actions).every(batch=>batch.length<=4));
});

test('a cycle at the native minimum uses a genuinely free helper and never drops below the minimum',()=>{
  const f=fixture(),other={...f.update,key:'correction:account0:cycle',race_edition_id:id(21),registration_id:id(31),expected_roles:[role(12),role(13)],expected_rider_ids:[id(12),id(13)],roles:[role(11),role(13)],rider_ids:[id(11),id(13)]};
  f.snapshot.registrations.push({...f.actual,id:id(31),race_edition_id:id(21),roles:other.expected_roles,rider_ids:other.expected_rider_ids});
  f.correctionPlan.roster_updates.push(other);f.correctionPlan.preparation_targets.push({...f.target,race_edition_id:id(21),rider_ids:other.rider_ids,leader_rider_id:id(13)});
  const built=build(f),actions=built.execution.teams[0].actions,release=actions.find(action=>action.skip_if_final_roster);
  assert.ok(release);assert.equal(release.args.p_roster.length,2);
  const helper=release.args.p_roster.find(row=>!release.args.p_expected_roster.some(old=>old.riderId===row.riderId));
  assert.ok(helper);assert.equal(helper.role,'domestique');assert.ok(!release.skip_if_final_roster.some(row=>row.riderId===helper.riderId));
  assert.ok(actions.every(action=>action.args.p_roster.length>=2));
  for(const unavailable of ['camp','injury','foreign']){
    const unsafe=structuredClone(f);for(const rider of unsafe.snapshot.riders.filter(row=>[id(14),id(15),id(16),id(17)].includes(row.id))){
      if(unavailable==='camp')rider.camp_days=[7];else if(unavailable==='injury')rider.injury_until='2026-12-15T00:00:00Z';else rider.team_id=id(101);
    }
    assert.throws(()=>build(unsafe),/dependency cycle/);
  }
});

test('a real cycle releases only one surplus outgoing rider, preserves all retained roles and guards the final roster on replay',()=>{
  const f=fixture();f.actual.roles=[role(10,'leader'),role(11),role(14)];f.actual.rider_ids=f.actual.roles.map(row=>row.riderId);
  f.update.expected_roles=f.actual.roles;f.update.expected_rider_ids=f.actual.rider_ids;f.update.roles=[role(10,'leader'),role(12),role(14)];f.update.rider_ids=f.update.roles.map(row=>row.riderId);
  const other={...f.update,key:'correction:account0:cycle',race_edition_id:id(21),registration_id:id(31),expected_roles:[role(12),role(13,'leader'),role(15)],
    expected_rider_ids:[id(12),id(13),id(15)],roles:[role(11),role(13,'leader'),role(15)],rider_ids:[id(11),id(13),id(15)]};
  f.snapshot.registrations.push({...f.actual,id:id(31),race_edition_id:id(21),roles:other.expected_roles,rider_ids:other.expected_rider_ids});
  f.correctionPlan.roster_updates.push(other);f.correctionPlan.preparation_targets.push({...f.target,race_edition_id:id(21),rider_ids:other.rider_ids,leader_rider_id:id(13)});
  const before=JSON.stringify(f),built=build(f),actions=built.execution.teams[0].actions;assert.equal(JSON.stringify(f),before);
  assert.equal(actions.length,3);assert.equal(built.summary.temporary_releases,1);
  const release=actions[0];assert.deepEqual(release.args.p_roster,[role(10,'leader'),role(14)]);assert.deepEqual(release.args.p_expected_roster,f.actual.roles);
  assert.deepEqual(release.skip_if_final_roster,f.update.roles);assert.equal(release.max_cash_cost,0);
  assert.equal(actions[1].args.p_race_edition_id,id(21));assert.equal(actions[2].args.p_race_edition_id,id(20));
  assert.deepEqual(actions[2].args.p_expected_roster,release.args.p_roster);
});

test('a reviewed one-day relay restores its exact final composition and preparations after breaking a minimum-sized tour cycle',()=>{
  const f=fixture();f.snapshot.calendar[0].race_format='stage_race';f.snapshot.calendar[1].race_format='stage_race';
  for(const race of f.snapshot.calendar.slice(0,2))race.stages.push({...race.stages[0],id:id(70+f.snapshot.calendar.indexOf(race)),stage_number:2,day:8,departure_at:'2026-12-11T13:00:00Z'});
  f.snapshot.calendar.push({...f.snapshot.calendar[2],id:id(23),stages:[{...f.snapshot.calendar[2].stages[0],id:id(43),day:8,departure_at:'2026-12-11T13:00:00Z'}]});
  const originals=[[role(10,'leader'),role(11)],[role(12),role(13,'leader')],[role(14),role(15)],[role(16),role(17)]];
  const finals=[[role(10,'leader'),role(12)],[role(11),role(13,'leader')],[role(14,'leader'),role(15)],[role(16,'leader'),role(17)]];
  f.snapshot.registrations=f.snapshot.calendar.map((race,index)=>({...f.actual,id:id(30+index),race_edition_id:race.id,roles:originals[index],rider_ids:originals[index].map(row=>row.riderId)}));
  f.correctionPlan.roster_updates=f.snapshot.registrations.map((reg,index)=>({key:`relay:race-${index}`,team_id:f.team.team_id,race_edition_id:reg.race_edition_id,registration_id:reg.id,expected_roles:reg.roles,roles:finals[index]}));
  f.correctionPlan.preparation_targets=f.snapshot.registrations.map((reg,index)=>({...f.target,race_edition_id:reg.race_edition_id,rider_ids:finals[index].map(row=>row.riderId),leader_rider_id:finals[index].find(row=>row.role==='leader').riderId}));
  const built=build(f),actions=built.execution.teams[0].actions,current=new Map(f.snapshot.registrations.map(reg=>[reg.race_edition_id,reg.roles]));
  const canonical=rows=>JSON.stringify([...rows].sort((a,b)=>a.riderId.localeCompare(b.riderId)));
  assert.ok(actions.some(action=>action.key.startsWith('managed-test:relay:')));assert.ok(actions.some(action=>action.key.startsWith('managed-test:loan:')));
  for(const action of actions){const edition=action.args.p_race_edition_id,race=f.snapshot.calendar.find(race=>race.id===edition),old=current.get(edition);
    assert.equal(canonical(old),canonical(action.args.p_expected_roster));assert.ok(action.args.p_roster.length>=2);
    for(const row of action.args.p_roster.filter(row=>!old.some(existing=>existing.riderId===row.riderId)))for(const [other,roles]of current){if(other===edition||!roles.some(role=>role.riderId===row.riderId))continue;
      const otherRace=f.snapshot.calendar.find(race=>race.id===other);assert.ok(!race.stages.some(st=>otherRace.stages.some(otherStage=>st.day===otherStage.day&&st.day_slot===otherStage.day_slot)),'Every interim native addition is actually free for every stage');}
    current.set(edition,action.args.p_roster);
  }
  for(const [index,race]of f.snapshot.calendar.entries())assert.equal(canonical(current.get(race.id)),canonical(finals[index]));
  assert.equal(new Set(actions.map(action=>action.key)).size,actions.length);assert.equal(built.plan.preparation_targets.length,4,'Both relays must be prepared again');
  f.snapshot.objectives=f.snapshot.calendar.slice(2).map((race,index)=>({id:id(800+index),team_id:f.team.team_id,status:'in_progress',target_details:{raceEditionId:race.id}}));
  assert.throws(()=>build(f),/dependency cycle/,'A sponsor commitment cannot be borrowed as a relay');
});

test('a native CN withdrawal is first and releases the exact individual for the new standard entry',()=>{
  const f=fixture();f.snapshot.calendar[1].competition_type='national_time_trial';
  f.snapshot.registrations.push({...f.actual,id:id(31),race_edition_id:id(21),roles:[role(12),role(13)],rider_ids:[id(12),id(13)]});
  f.correctionPlan.additional_actions=[{key:'correction:account0:cn',team_id:f.team.team_id,rpc:'withdraw_current_team_national_championship_rider',args:{p_race_edition_id:id(21),p_rider_id:id(12)},max_cash_cost:0}];
  f.correctionPlan.preparation_targets.push({...f.target,race_edition_id:id(21),rider_ids:[id(13)],leader_rider_id:id(13)});
  const built=build(f);assert.equal(built.execution.teams[0].actions[0].rpc,'withdraw_current_team_national_championship_rider');assert.equal(built.plan.preparation_targets.length,2);
  f.correctionPlan.additional_actions[0].rpc='withdraw_current_team_from_race';assert.throws(()=>build(f),/Only standard events/);
});

test('an explicit free whole-team withdrawal releases its entry before deltas and never regenerates preparations for the withdrawn edition',()=>{
  const f=fixture();f.snapshot.calendar[1].preparation_only=true;
  f.snapshot.registrations.push({...f.actual,id:id(31),race_edition_id:id(21),roles:[role(12),role(13)],rider_ids:[id(12),id(13)]});
  f.correctionPlan.additional_actions=[{key:'correction:account0:withdraw',team_id:f.team.team_id,rpc:'withdraw_current_team_from_race',args:{p_race_edition_id:id(21)},max_cash_cost:0}];
  f.correctionPlan.preparation_targets.push({...f.target,race_edition_id:id(21)});
  const built=build(f);assert.equal(built.execution.teams[0].actions[0].rpc,'withdraw_current_team_from_race');
  assert.equal(built.summary.team_withdrawals,1);assert.equal(built.plan.preparation_targets.length,1);assert.equal(built.plan.preparation_targets[0].race_edition_id,id(20));
  f.correctionPlan.additional_actions[0].max_cash_cost=1;assert.throws(()=>build(f),/must be free/);
});

test('offline CLI produces a distinct correction-only folder without reading or mutating an old programme',()=>{
  const f=fixture(),folder=mkdtempSync(path.join(tmpdir(),'managed-correction-')),output=path.join(folder,'review');
  try{
    const write=(name,value)=>writeFileSync(path.join(folder,`${name}.json`),JSON.stringify(value));
    write('identity',{rows:f.identities});write('snapshot-normalized',f.snapshot);write('correction',f.correctionPlan);
    const summary=prepareManagedTestCorrectionExecution([folder,path.join(folder,'correction.json'),output]);
    assert.match(summary.execution_sha256,/^[a-f\d]{64}$/);assert.equal(summary.roster_update_actions,1);
    assert.equal(JSON.parse(readFileSync(path.join(output,'season-plan.json'),'utf8')).preparation_targets.length,1);
    assert.throws(()=>prepareManagedTestCorrectionExecution([folder,path.join(folder,'correction.json'),output]),/already contains/);
  }finally{rmSync(folder,{recursive:true,force:true});}
});
