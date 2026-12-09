// Offline adapter only. Uses native optimistic roster updates and creates no gameplay.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {compileManagedTestBatchSql} from './lib/managed-test-action-sql.mjs';

const uuid=value=>{assert.match(value??'',/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i,'Expected dense-plan UUID');return value;};
const key=entry=>`${entry.team_id}:${entry.race_edition_id}`;
const canonical=roles=>JSON.stringify([...roles].map(row=>({riderId:row.riderId,role:row.role??'auto'})).sort((a,b)=>a.riderId.localeCompare(b.riderId)));
const readJson=file=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));

export function buildManagedTestDenseExecution({identities,snapshot,firstPlan,densePlan}){
  assert.equal(identities.length,20,'Exactly twenty dense-plan identities required');
  for(const field of ['team_id','team_season_id','director_id','auth_user_id'])assert.equal(new Set(identities.map(row=>uuid(row[field]))).size,20,`Duplicate scoped ${field}`);
  const seasonId=uuid(firstPlan.season_id),day=firstPlan.current_day;
  assert.ok(Number.isInteger(day)&&day>=1&&day<=35,'Invalid reviewed day');
  assert.equal(densePlan.season_id,seasonId,'Mixed dense-plan season');assert.equal(densePlan.current_day,day,'Mixed dense-plan day');
  const identityByTeam=new Map(identities.map(team=>[team.team_id,team]));
  assert.ok(identities.every(team=>team.season_id===seasonId&&Number(team.current_day_number)===day),'Identity season/day changed');
  assert.deepEqual(snapshot.context.map(team=>team.team_id).sort(),identities.map(team=>team.team_id).sort(),'Snapshot scope changed');
  for(const team of snapshot.context){assert.equal(team.team_season_id,identityByTeam.get(team.team_id).team_season_id,'Snapshot team-season changed');assert.equal(team.season_id,seasonId,'Snapshot season changed');}
  const races=new Map(snapshot.calendar.map(race=>[race.id,race])),actualByKey=new Map(),desired=new Map(),updateByKey=new Map();
  const assertEntry=entry=>{const team=identityByTeam.get(entry.team_id);assert.ok(team,'Foreign dense-plan team');assert.ok(races.has(uuid(entry.race_edition_id)),'Race outside reviewed calendar');
    assert.ok(!entry.team_season_id||entry.team_season_id===team.team_season_id,'Entry team-season changed');return team;};
  for(const reg of snapshot.registrations??[]){
    assert.ok(identityByTeam.has(reg.team_id),'Foreign actual registration');if(!races.has(reg.race_edition_id))continue;
    assertEntry(reg);assert.ok(!actualByKey.has(key(reg)),'Duplicate actual team-race registration');actualByKey.set(key(reg),reg);
  }
  const includesBaseline=densePlan.registrations_include_baseline??Array.isArray(densePlan.baseline_registrations);assert.equal(typeof includesBaseline,'boolean');
  const requiredRegistrations=includesBaseline?densePlan.registrations:[...firstPlan.registrations??[],...densePlan.registrations??[]];
  for(const entry of requiredRegistrations){
    assertEntry(entry);assert.equal(races.get(entry.race_edition_id).competition_type??'standard','standard','Only standard races can be newly registered');
    assert.ok(!desired.has(key(entry)),'Duplicate required team-race registration');assert.ok(Array.isArray(entry.roles)&&entry.roles.length,'Missing reviewed roster');desired.set(key(entry),entry);
  }
  for(const update of densePlan.roster_updates??[]){
    assertEntry(update);assert.ok(!updateByKey.has(key(update)),'Duplicate team-race roster update');
    assert.ok(Array.isArray(update.roles)&&update.roles.length&&Array.isArray(update.expected_roles)&&update.expected_roles.length,'Complete desired and expected roles required');
    assert.ok(desired.has(key(update))||actualByKey.has(key(update)),'Roster update lacks an actual or reviewed virtual registration');
    updateByKey.set(key(update),update);desired.set(key(update),{...desired.get(key(update)),...update});
  }
  const teams=identities.map(team=>({team_id:team.team_id,name:team.requested,actions:[]})),teamActions=new Map(teams.map(team=>[team.team_id,team.actions]));
  let retained=0,registered=0,updated=0;
  for(const [entryKey,entry]of desired){
    const actual=actualByKey.get(entryKey),update=updateByKey.get(entryKey),wanted=canonical(entry.roles);
    if(actual){
      assert.ok(['accepted','pending'].includes(actual.status),'A withdrawn or refused event cannot be rebooked');
      assert.ok(Array.isArray(actual.roles)&&actual.roles.length,'Actual roster roles are missing');
      if(canonical(actual.roles)===wanted){retained++;continue;}
      assert.equal(actual.status,'accepted','A pending invitation cannot receive an optimistic roster update');assert.ok(update,'Unreviewed change to an actual roster');
      if(update.registration_id)assert.equal(update.registration_id,actual.id,'Actual registration changed');
      assert.equal(canonical(actual.roles),canonical(update.expected_roles),'Actual roster differs from the reviewed expected roster');
      teamActions.get(entry.team_id).push({key:entry.key,team_id:entry.team_id,rpc:'update_current_team_race_roster_with_roles',args:{p_race_edition_id:entry.race_edition_id,p_roster:entry.roles,p_expected_roster:update.expected_roles},max_cash_cost:0});updated++;
    }else{
      assert.equal(races.get(entry.race_edition_id).competition_type??'standard','standard','Cannot create a championship registration');
      teamActions.get(entry.team_id).push({key:entry.key,team_id:entry.team_id,rpc:'save_current_team_competition_roster_with_roles',args:{p_race_edition_id:entry.race_edition_id,p_roster:entry.roles,p_commitment_amount:0},max_cash_cost:0});registered++;
    }
  }
  const extraActions=densePlan.additional_actions??[];assert.ok(Array.isArray(extraActions),'Invalid additional actions');
  for(const action of extraActions){
    assert.ok(identityByTeam.has(action.team_id),'Foreign additional-action team');
    assert.equal(action.rpc,'withdraw_current_team_national_championship_rider','Only native individual CN withdrawal is permitted as an additional action');
    assert.equal(action.max_cash_cost??0,0,'Additional championship withdrawal must be free');
    assertEntry({team_id:action.team_id,race_edition_id:action.args?.p_race_edition_id});
    // Release the individual reservation before any potentially overlapping entries.
    teamActions.get(action.team_id).unshift({key:action.key,team_id:action.team_id,rpc:action.rpc,args:action.args,max_cash_cost:0});
  }
  const targetByKey=new Map();
  for(const target of [...firstPlan.preparation_targets??[],...densePlan.preparation_targets??[]]){assertEntry(target);targetByKey.set(key(target),target);}
  for(const [entryKey,entry]of desired){
    assert.ok(targetByKey.has(entryKey),'Every required or updated race needs a preparation target');
    const target=targetByKey.get(entryKey),leader=entry.roles.find(row=>row.role==='leader')?.riderId??target.leader_rider_id;
    targetByKey.set(entryKey,{...target,rider_ids:entry.roles.map(row=>row.riderId),roles:entry.roles,...(leader?{leader_rider_id:leader,rider_id:leader}:{})});
  }
  const actionKeys=teams.flatMap(team=>team.actions.map(action=>action.key));assert.equal(new Set(actionKeys).size,actionKeys.length,'Duplicate dense execution action key');
  for(const team of teams)for(let i=0;i<team.actions.length;i+=4)compileManagedTestBatchSql({identities,seasonId,currentDay:day,actions:team.actions.slice(i,i+4)});
  const execution={season_id:seasonId,current_day:day,teams};
  // Paid proposals are explicitly omitted; native camps remain in the copied snapshot.
  const plan={...firstPlan,...densePlan,preparation_targets:[...targetByKey.values()],camp_proposals:[],reconnaissance_proposals:[],camp_actions:[],reconnaissance_actions:[]};
  return {execution,plan,summary:{teams:teams.length,register_actions:registered,roster_update_actions:updated,individual_cn_withdrawals:extraActions.length,already_matching:retained,preparation_targets:targetByKey.size,new_paid_actions:0}};
}

export function prepareManagedTestDenseExecution(argv){
  const [inputValue,planValue,outputValue,...extra]=argv;assert.ok(inputValue&&planValue&&outputValue&&extra.length===0,'Usage: INPUT_FOLDER DENSE_PLAN_JSON OUTPUT_FOLDER');
  const input=path.resolve(inputValue),output=path.resolve(outputValue);assert.notEqual(input.toLowerCase(),output.toLowerCase(),'Use a separate review output folder');
  for(const name of ['identity.json','snapshot-normalized.json','season-plan.json','execution-actions.json'])assert.ok(!existsSync(path.join(output,name)),'Review output already contains execution artifacts');
  const identityFile=path.join(input,existsSync(path.join(input,'identity.json'))?'identity.json':'identities.json');
  const identities=readJson(identityFile).rows,snapshotFile=path.join(input,'snapshot-normalized.json'),snapshot=readJson(snapshotFile);
  const densePlanFile=path.resolve(planValue),densePlanBytes=readFileSync(densePlanFile),densePlan=JSON.parse(densePlanBytes.toString('utf8').replace(/^\uFEFF/,''));
  const built=buildManagedTestDenseExecution({identities,snapshot,firstPlan:readJson(path.join(input,'season-plan.json')),densePlan});
  const manifest=JSON.stringify(built.execution,null,2)+'\n';mkdirSync(output,{recursive:true});
  writeFileSync(path.join(output,'identity.json'),readFileSync(identityFile));writeFileSync(path.join(output,'snapshot-normalized.json'),readFileSync(snapshotFile));
  writeFileSync(path.join(output,'season-plan.json'),JSON.stringify(built.plan,null,2)+'\n');writeFileSync(path.join(output,'execution-actions.json'),manifest);
  const summary={...built.summary,output_folder:output,dense_plan_file:densePlanFile,dense_plan_sha256:createHash('sha256').update(densePlanBytes).digest('hex'),execution_sha256:createHash('sha256').update(manifest).digest('hex')};
  writeFileSync(path.join(output,'dense-execution-summary.json'),JSON.stringify(summary,null,2)+'\n');return summary;
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{console.log(JSON.stringify(prepareManagedTestDenseExecution(process.argv.slice(2))));}catch(error){console.error(error.message);process.exitCode=1;}
}
