import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {buildManagedTestDenseExecution,prepareManagedTestDenseExecution} from './prepare-managed-test-dense-execution.mjs';
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;

function fixture({actual=true}={}){
  const identities=Array.from({length:20},(_,i)=>({team_id:id(100+i),team_season_id:id(200+i),director_id:id(300+i),auth_user_id:id(400+i),season_id:id(1),current_day_number:6}));
  const team=identities[0],roles=[{riderId:id(10),role:'leader'},{riderId:id(11),role:'domestique'}],wanted=[...roles,{riderId:id(12),role:'domestique'}];
  const entry={key:'register:test:race',team_id:team.team_id,team_season_id:team.team_season_id,race_edition_id:id(20),rider_ids:roles.map(r=>r.riderId),roles};
  const target={...entry,leader_rider_id:id(10),objective_ids:[id(50)],registration_status:'accepted'};
  const snapshot={context:identities,riders:[{id:id(10),team_id:team.team_id,camps:[{id:id(70),status:'planned'}]}],reconnaissances:[{id:id(71),status:'planned'}],
    calendar:[{id:id(20),competition_type:'standard'},{id:id(21),competition_type:'standard'}],registrations:actual?[{...entry,id:id(30),status:'accepted'}]:[]};
  const firstPlan={season_id:id(1),current_day:6,registrations:[entry],preparation_targets:[target],camp_proposals:[{key:'not-native-camp'}],reconnaissance_proposals:[{key:'not-native-recon'}]};
  const update={...entry,key:'dense-update:test:race',roles:wanted,rider_ids:wanted.map(r=>r.riderId),expected_roles:roles,...(actual?{registration_id:id(30)}:{})};
  const densePlan={season_id:id(1),current_day:6,baseline_registrations:[entry],registrations:actual?[]:[entry],roster_updates:[update],preparation_targets:[{...target,roles:wanted,rider_ids:wanted.map(r=>r.riderId)}]};
  return {identities,snapshot,firstPlan,densePlan,team,entry,update};
}
const build=f=>buildManagedTestDenseExecution(f);

test('real roster changes compile native optimistic updates and omit every proposed paid action',()=>{
  const f=fixture(),before=JSON.stringify(f),built=build(f),action=built.execution.teams[0].actions[0];
  assert.equal(JSON.stringify(f),before);assert.equal(action.rpc,'update_current_team_race_roster_with_roles');
  assert.deepEqual(action.args.p_expected_roster,f.entry.roles);assert.deepEqual(action.args.p_roster,f.update.roles);assert.equal(action.max_cash_cost,0);
  assert.equal(built.summary.roster_update_actions,1);assert.equal(built.summary.new_paid_actions,0);assert.equal(built.execution.teams.length,20);
  assert.deepEqual(built.plan.camp_proposals,[]);assert.deepEqual(built.plan.reconnaissance_proposals,[]);
  assert.equal(f.snapshot.riders[0].camps.length,1);assert.equal(f.snapshot.reconnaissances.length,1);
  assert.deepEqual(built.plan.preparation_targets[0].rider_ids,f.update.rider_ids);
});

test('a modified virtual baseline becomes one complete registration and never an update of a nonexistent entry',()=>{
  const f=fixture({actual:false}),built=build(f),actions=built.execution.teams[0].actions;
  assert.equal(actions.length,1);assert.equal(actions[0].rpc,'save_current_team_competition_roster_with_roles');assert.deepEqual(actions[0].args.p_roster,f.update.roles);
  assert.equal(Object.hasOwn(actions[0].args,'p_expected_roster'),false);assert.equal(built.summary.register_actions,1);
});

test('merged registrations include the virtual first wave exactly once without double emission',()=>{
  const f=fixture({actual:false});f.densePlan.registrations_include_baseline=true;f.densePlan.registrations[0]={...f.update};f.densePlan.roster_updates=[];
  assert.equal(build(f).execution.teams[0].actions.length,1);
});

test('already applied desired rosters are retained while unexpected external edits fail closed',()=>{
  const f=fixture();f.snapshot.registrations[0].roles=f.update.roles;
  assert.equal(build(f).execution.teams[0].actions.length,0);assert.equal(build(f).summary.already_matching,1);
  f.snapshot.registrations[0].roles=[f.entry.roles[0],{...f.entry.roles[1],role:'sprinter'}];
  assert.throws(()=>build(f),/differs from the reviewed expected roster/);
});

test('pending, withdrawn, foreign or unprepared roster changes cannot be emitted',()=>{
  const pending=fixture();pending.snapshot.registrations[0].status='pending';assert.throws(()=>build(pending),/pending invitation/);
  const withdrawn=fixture();withdrawn.snapshot.registrations[0].status='withdrawn';assert.throws(()=>build(withdrawn),/cannot be rebooked/);
  const foreign=fixture();foreign.densePlan.roster_updates[0].team_id=id(999);assert.throws(()=>build(foreign),/Foreign dense-plan/);
  const missing=fixture();missing.firstPlan.preparation_targets=[];missing.densePlan.preparation_targets=[];assert.throws(()=>build(missing),/needs a preparation target/);
});

test('unrelated past registrations outside the reviewed future calendar are ignored',()=>{
  const f=fixture();f.snapshot.registrations.push({...f.entry,id:id(31),race_edition_id:id(99),status:'accepted'});
  assert.equal(build(f).summary.roster_update_actions,1);
});

test('a single free native individual CN withdrawal is emitted before registration changes without broadening the extra-action whitelist',()=>{
  const f=fixture();f.snapshot.calendar.push({id:id(90),competition_type:'national_time_trial'});
  f.densePlan.additional_actions=[{key:'cn-withdrawal:test:tt',team_id:f.team.team_id,rpc:'withdraw_current_team_national_championship_rider',args:{p_race_edition_id:id(90),p_rider_id:id(10)},max_cash_cost:0}];
  const built=build(f);assert.equal(built.summary.individual_cn_withdrawals,1);assert.equal(built.execution.teams[0].actions[0].rpc,'withdraw_current_team_national_championship_rider');
  assert.equal(built.execution.teams[0].actions[0].max_cash_cost,0);
  f.densePlan.additional_actions[0].rpc='book_current_team_form_camps';assert.throws(()=>build(f),/Only native individual CN withdrawal/);
});

test('offline CLI writes a distinct driver-ready review folder and preserves source artifacts',()=>{
  const folder=mkdtempSync(path.join(tmpdir(),'managed-test-dense-adapter-')),output=path.join(folder,'review');
  try{
    const f=fixture(),put=(name,value)=>writeFileSync(path.join(folder,name+'.json'),JSON.stringify(value));
    put('identity',{rows:f.identities});put('snapshot-normalized',f.snapshot);put('season-plan',f.firstPlan);put('density-plan',f.densePlan);
    const before=readFileSync(path.join(folder,'season-plan.json'),'utf8');
    const result=prepareManagedTestDenseExecution([folder,path.join(folder,'density-plan.json'),output]);
    assert.match(result.execution_sha256,/^[a-f\d]{64}$/);assert.equal(result.roster_update_actions,1);assert.equal(result.new_paid_actions,0);
    assert.equal(readFileSync(path.join(folder,'season-plan.json'),'utf8'),before);
    assert.deepEqual(JSON.parse(readFileSync(path.join(output,'snapshot-normalized.json'),'utf8')),f.snapshot);
    assert.equal(JSON.parse(readFileSync(path.join(output,'execution-actions.json'),'utf8')).teams.length,20);
    assert.throws(()=>prepareManagedTestDenseExecution([folder,path.join(folder,'density-plan.json'),folder]),/separate review/);
    assert.throws(()=>prepareManagedTestDenseExecution([folder,path.join(folder,'density-plan.json'),output]),/already contains/);
  }finally{rmSync(folder,{recursive:true,force:true});}
});
