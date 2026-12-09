// Offline incremental correction adapter. Never replays an earlier season programme.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildManagedTestDenseExecution} from './prepare-managed-test-dense-execution.mjs';
import {compileManagedTestBatchSql} from './lib/managed-test-action-sql.mjs';
import {orderManagedTestCorrectionActions} from './lib/managed-test-correction-order.mjs';

const key=entry=>`${entry.team_id}:${entry.race_edition_id}`;
const canonical=roles=>JSON.stringify([...roles].map(row=>({riderId:row.riderId,role:row.role??'auto'})).sort((a,b)=>a.riderId.localeCompare(b.riderId)));
const readJson=file=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const sha256=value=>createHash('sha256').update(value).digest('hex');
function assertWindow(race,now,{registration=true}={}){
  assert.equal(race.status,'registration_open','The actual edition must still be registration_open');
  assert.equal(race.registration_policy,'open','The native registration policy is not open');
  for(const field of registration?['registration_closes_at','withdrawal_closes_at']:['withdrawal_closes_at'])
    assert.ok(Date.parse(race[field])>now,`The native ${field} deadline is missing or passed`);
  assert.ok(race.stages?.length,'The actual edition needs stages');
  assert.ok(race.stages.every(stage=>stage.status==='planned'&&Date.parse(stage.departure_at)>now&&!stage.has_official_simulation),
    'A started, simulated or non-planned race cannot receive roster corrections');
}

export function buildManagedTestCorrectionExecution({identities,snapshot,correctionPlan,now=Date.parse(snapshot.now)}){
  assert.ok(Number.isFinite(now),'A fixed correction timestamp is required');
  const races=new Map(snapshot.calendar.map(race=>[race.id,race])),actual=new Map((snapshot.registrations??[]).map(reg=>[key(reg),reg]));
  const desired=[...correctionPlan.registrations??[],...correctionPlan.roster_updates??[]],affected=new Set(desired.map(key));
  assert.equal(affected.size,desired.length,'An edition may receive only one reviewed correction');
  const updates=new Set((correctionPlan.roster_updates??[]).map(key));
  for(const entry of desired){
    const race=races.get(entry.race_edition_id),reg=actual.get(key(entry));assert.ok(race,'Correction race is outside the actual snapshot');
    assert.equal(race.competition_type??'standard','standard','Only standard races accept club roster corrections');
    const roles=entry.roles;assert.ok(Array.isArray(roles)&&roles.length,'A complete desired roster is required');
    assert.equal(new Set(roles.map(row=>row.riderId)).size,roles.length,'Duplicate desired rider');
    assert.ok(roles.every(row=>snapshot.riders.some(rider=>rider.id===row.riderId&&rider.team_id===entry.team_id&&!['archived','retired'].includes(rider.status))),
      'A correction may select only current owned riders');
    if(entry.rider_ids)assert.deepEqual([...entry.rider_ids].sort(),roles.map(row=>row.riderId).sort(),'Desired rider IDs differ from roles');
    assert.ok(Number.isInteger(race.minimum_roster_size)&&Number.isInteger(race.maximum_roster_size)
      &&roles.length>=race.minimum_roster_size&&roles.length<=race.maximum_roster_size,'Correction roster exceeds the native size bounds');
    if(updates.has(key(entry))){
      assert.equal(reg?.status,'accepted','An optimistic correction requires an actual accepted registration');
      assert.ok(Array.isArray(entry.expected_roles)&&entry.expected_roles.length,'Expected actual roles are required');
      if(entry.expected_rider_ids)assert.deepEqual([...entry.expected_rider_ids].sort(),entry.expected_roles.map(row=>row.riderId).sort(),'Expected rider IDs differ from roles');
      assert.ok(canonical(reg.roles)===canonical(entry.expected_roles)||canonical(reg.roles)===canonical(roles),'Actual roster differs from both expected and completed correction');
      // The native delta protects a published conference leader from removal.
      // Tour leadership itself may change before the native startlist freeze;
      // subsequent stage preparations follow the NEW declared tour leader.
      const published=(snapshot.press??[]).filter(row=>row.status==='published'&&row.race_edition_id===race.id&&row.team_id===entry.team_id);
      assert.ok(published.every(row=>roles.some(role=>role.riderId===row.leader_rider_id)),'A published conference leader cannot be removed');
    }else assert.ok(!reg||reg.status==='accepted'&&canonical(reg.roles)===canonical(roles),'New registrations cannot overwrite or rebook an actual event');
    // A completed correction can be resumed after its deadline; it emits no write.
    if(!reg||canonical(reg.roles)!==canonical(roles)){
      assertWindow(race,now);
      assert.ok(!race.preparation_only||updates.has(key(entry)),'A preparation-only race cannot receive a new entry');
    }
  }
  const teamWithdrawals=[];
  for(const action of correctionPlan.additional_actions??[]){
    assert.ok(['withdraw_current_team_national_championship_rider','withdraw_current_team_from_race'].includes(action.rpc),'Only native championship or explicit team withdrawals are allowed');
    const edition=action.args?.p_race_edition_id,race=races.get(edition);assert.ok(race,'Withdrawal is outside the actual snapshot');
    assert.ok(Date.parse(race.withdrawal_closes_at)>now&&race.stages.every(stage=>stage.status==='planned'&&Date.parse(stage.departure_at)>now),'Withdrawal is already frozen or started');
    const pair=`${action.team_id}:${edition}`;
    if(action.rpc==='withdraw_current_team_from_race'){
      assert.equal(race.competition_type??'standard','standard','Only standard events can be withdrawn as a whole club');
      assert.ok(['accepted','withdrawn'].includes(actual.get(pair)?.status),'An explicit team withdrawal needs its actual registration');
      assert.ok(!affected.has(pair),'A withdrawn event cannot also receive a roster correction');
      assert.equal(action.max_cash_cost??0,0,'A team withdrawal must be free');teamWithdrawals.push({...action,max_cash_cost:0});
    }else{
      assert.ok(['national_road','national_time_trial'].includes(race.competition_type),'The individual withdrawal must target a national championship');
      assert.ok(snapshot.riders.some(rider=>rider.id===action.args.p_rider_id&&rider.team_id===action.team_id),'Foreign national championship withdrawal');
      affected.add(pair);
    }
  }
  const targets=(correctionPlan.preparation_targets??[]).filter(target=>affected.has(key(target)));
  for(const pair of affected)assert.ok(targets.some(target=>key(target)===pair),'Every affected race needs a future preparation target');
  const plan={...correctionPlan,registrations_include_baseline:true,preparation_targets:targets,
    additional_actions:(correctionPlan.additional_actions??[]).filter(action=>action.rpc!=='withdraw_current_team_from_race')};
  const built=buildManagedTestDenseExecution({identities,snapshot,firstPlan:{season_id:plan.season_id,current_day:plan.current_day,preparation_targets:[]},densePlan:plan});
  for(const action of teamWithdrawals){const team=built.execution.teams.find(team=>team.team_id===action.team_id);assert.ok(team,'Foreign team withdrawal');team.actions.unshift(action);}
  built.plan.additional_actions=structuredClone(correctionPlan.additional_actions??[]);
  // Tours follow their updated registered leader. A reviewed one-day strategy can
  // select the best specialist without changing that rider's general entry role.
  built.plan.preparation_targets=built.plan.preparation_targets.map(target=>{
    const reviewed=targets.find(source=>key(source)===key(target)),race=races.get(target.race_edition_id);
    if(race.race_format==='stage_race'||!reviewed?.leader_rider_id)return target;
    assert.ok(target.rider_ids.includes(reviewed.leader_rider_id),'The reviewed one-day leader is outside the corrected roster');
    return {...target,leader_rider_id:reviewed.leader_rider_id,rider_id:reviewed.leader_rider_id};
  });
  for(const team of built.execution.teams)team.actions=orderManagedTestCorrectionActions(team,team.actions,snapshot,races);
  for(const team of built.execution.teams)for(let offset=0;offset<team.actions.length;offset+=4)
    compileManagedTestBatchSql({identities,seasonId:plan.season_id,currentDay:plan.current_day,actions:team.actions.slice(offset,offset+4)});
  return {...built,summary:{...built.summary,mode:'incremental_correction',temporary_releases:built.execution.teams.flatMap(team=>team.actions).filter(action=>action.skip_if_final_roster).length,team_withdrawals:teamWithdrawals.length,affected_races:affected.size+teamWithdrawals.length,reviewed_at:new Date(now).toISOString()}};
}

export function prepareManagedTestCorrectionExecution(argv){
  const [inputValue,planValue,outputValue,...extra]=argv;assert.ok(inputValue&&planValue&&outputValue&&extra.length===0,'Usage: ACTUAL_SNAPSHOT_FOLDER CORRECTION_PLAN_JSON NEW_OUTPUT_FOLDER');
  const input=path.resolve(inputValue),output=path.resolve(outputValue);assert.notEqual(input.toLowerCase(),output.toLowerCase(),'Use a separate correction review folder');
  for(const name of ['identity.json','snapshot-normalized.json','season-plan.json','execution-actions.json'])assert.ok(!existsSync(path.join(output,name)),'Correction output already contains execution artifacts');
  const identityFile=path.join(input,existsSync(path.join(input,'identity.json'))?'identity.json':'identities.json');
  const snapshotFile=path.join(input,existsSync(path.join(input,'actual-normalized.json'))?'actual-normalized.json':'snapshot-normalized.json');
  const planFile=path.resolve(planValue),planBytes=readFileSync(planFile),correctionPlan=JSON.parse(planBytes.toString('utf8').replace(/^\uFEFF/,''));
  const built=buildManagedTestCorrectionExecution({identities:readJson(identityFile).rows,snapshot:readJson(snapshotFile),correctionPlan});
  mkdirSync(output,{recursive:true});const manifest=JSON.stringify(built.execution,null,2)+'\n';
  writeFileSync(path.join(output,'identity.json'),readFileSync(identityFile));writeFileSync(path.join(output,'snapshot-normalized.json'),readFileSync(snapshotFile));
  writeFileSync(path.join(output,'season-plan.json'),JSON.stringify(built.plan,null,2)+'\n');writeFileSync(path.join(output,'execution-actions.json'),manifest);
  const summary={...built.summary,correction_plan_file:planFile,correction_plan_sha256:sha256(planBytes),execution_sha256:sha256(manifest),output_folder:output};
  writeFileSync(path.join(output,'correction-execution-summary.json'),JSON.stringify(summary,null,2)+'\n');return summary;
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{console.log(JSON.stringify(prepareManagedTestCorrectionExecution(process.argv.slice(2))));}catch(error){console.error(error.message);process.exitCode=1;}
}
