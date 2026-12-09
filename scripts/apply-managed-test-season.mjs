// Explicit one-team operator tool. Importing it performs no I/O or gameplay.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,appendFileSync,mkdirSync,existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {compileManagedTestBatchSql} from './lib/managed-test-action-sql.mjs';
import {buildManagedTestPreparations} from './lib/managed-test-preparations.mjs';

const PROJECT='ikagfuchasnsakpouosg';
const CLI_CWD='C:/Dev/cycling-manager-ds-trophy-merge-20261009';
const CLI=path.join(CLI_CWD,'node_modules/@supabase/cli-windows-x64/bin/supabase.exe');
const PREPS=new Set(['save_current_team_race_preparation_with_sprint','save_current_team_time_trial_preparation']);
const UUID=/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const uuid=value=>{assert.match(value??'',UUID,'Expected UUID');return value.toLowerCase();};
const quoteUuid=value=>`'${uuid(value)}'::uuid`;
const readJson=file=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const saveJson=(file,value)=>writeFileSync(file,JSON.stringify(value,null,2)+'\n');
const sha256=value=>createHash('sha256').update(value).digest('hex');

export function managedExecutionBatches(actions){
  const batches=[];
  for(const action of actions){
    const last=batches.at(-1),pure=PREPS.has(action.rpc),limit=pure?8:4;
    if(last&&PREPS.has(last[0].rpc)===pure&&last.length<limit)last.push(action);else batches.push([action]);
  }
  return batches;
}
function normalizedAction(action,teamId,{preparation=false}={}){
  assert.equal(uuid(action.team_id),teamId,'Foreign action in selected team');
  const result={key:action.key,team_id:teamId,rpc:action.rpc,args:action.args,max_cash_cost:preparation?0:action.max_cash_cost??0};
  if(!preparation)for(const key of ['min_cash','min_projected','skip_if_final_roster','skip_if_reviewed_rosters'])if(action[key]!==undefined)result[key]=action[key];
  return result;
}

/** Read actual team lineups and current stage state, never another team's roster.
 * Native road/TT saves exclude every edition/rider in the unavailability ledger.
 * Keep the original entry for diagnostics; only future preparations use the active IDs.
 */
export function managedFreshStateSql(identity,snapshot,seasonId,currentDay){
  uuid(seasonId);assert.ok(Number.isInteger(currentDay)&&currentDay>=1&&currentDay<=35,'Invalid current day');
  const raceIds=[...new Set(snapshot.calendar.map(race=>uuid(race.id)))];
  assert.ok(raceIds.length>0&&raceIds.length<=2000,'Unexpected reviewed calendar size');
  const reviewed=`array[${raceIds.map(quoteUuid).join(',')}]::uuid[]`;
  return `begin read only;set local statement_timeout='5s';set local lock_timeout='250ms';
    with scope as materialized(
      select ts.id from public.team_seasons ts join public.seasons s on s.id=ts.season_id
      join public.team_manager_assignments a on a.team_id=ts.team_id and a.sporting_director_id=${quoteUuid(identity.director_id)} and a.role='general_manager' and a.status='active'
      join public.sporting_directors d on d.id=a.sporting_director_id and d.auth_user_id=${quoteUuid(identity.auth_user_id)} and d.status='active'
      where ts.id=${quoteUuid(identity.team_season_id)} and ts.team_id=${quoteUuid(identity.team_id)} and s.id=${quoteUuid(seasonId)} and s.status='active' and s.current_day_number=${currentDay}
    ), regs as materialized(
      select r.* from public.race_registrations r join scope s on s.id=r.team_season_id
      where r.race_edition_id=any(${reviewed}) and r.status in ('accepted','pending')
    )
    select
      coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'team_id',${quoteUuid(identity.team_id)},'team_season_id',r.team_season_id,'race_edition_id',r.race_edition_id,'status',r.status,'entry_method',r.entry_method,
        'registered_rider_ids',coalesce((select jsonb_agg(rr.rider_id order by rr.rider_id) from public.race_rosters rr where rr.race_registration_id=r.id and rr.status in('selected','confirmed')),'[]'::jsonb),
        'rider_ids',coalesce((select jsonb_agg(rr.rider_id order by rr.rider_id) from public.race_rosters rr where rr.race_registration_id=r.id and rr.status in('selected','confirmed')
          and not exists(select 1 from public.stage_rider_unavailabilities unavailable where unavailable.race_edition_id=r.race_edition_id and unavailable.rider_id=rr.rider_id)),'[]'::jsonb),
        'roles',coalesce((select jsonb_agg(jsonb_build_object('riderId',rr.rider_id,'role',coalesce(rr.race_role,'auto')) order by rr.rider_id) from public.race_rosters rr where rr.race_registration_id=r.id and rr.status in('selected','confirmed')
          and not exists(select 1 from public.stage_rider_unavailabilities unavailable where unavailable.race_edition_id=r.race_edition_id and unavailable.rider_id=rr.rider_id)),'[]'::jsonb)) order by r.id) from regs r),'[]'::jsonb) registrations,
      coalesce((select jsonb_agg(jsonb_build_object('id',st.id,'race_edition_id',st.race_edition_id,'status',st.status,'departure_at',st.departure_at,
        'has_official_simulation',exists(select 1 from public.official_stage_simulations os where os.stage_id=st.id)) order by st.id)
        from public.stages st where st.race_edition_id in(select race_edition_id from regs)),'[]'::jsonb) stages
    from scope;commit;\n`;
}

export function managedFreshPreparationInput(snapshot,seasonPlan,teamId,state,now=Date.now()){
  teamId=uuid(teamId);assert.ok(Array.isArray(state.registrations)&&Array.isArray(state.stages),'Invalid actual-state result');
  const context=snapshot.context.filter(team=>team.team_id===teamId);assert.equal(context.length,1,'Unknown snapshot team');
  const calendarIds=new Set(snapshot.calendar.map(race=>race.id));
  for(const reg of state.registrations){assert.equal(reg.team_id,teamId,'Foreign actual registration');assert.equal(reg.team_season_id,context[0].team_season_id,'Foreign team-season');assert.ok(calendarIds.has(reg.race_edition_id),'Unreviewed race');}
  const fresh=new Map(state.stages.map(stage=>[uuid(stage.id),stage]));assert.equal(fresh.size,state.stages.length,'Duplicate actual stage');
  const calendar=snapshot.calendar.map(race=>({...race,stages:race.stages.map(stage=>{
    const actual=fresh.get(stage.id);if(!actual)return {...stage,status:'unverified'};
    assert.equal(actual.race_edition_id,race.id,'Stage moved outside its reviewed race');
    return {...stage,status:actual.has_official_simulation?'simulation_persisted':actual.status,departure_at:actual.departure_at};
  })}));
  const input={...snapshot,now:new Date(now).toISOString(),context,riders:snapshot.riders.filter(rider=>rider.team_id===teamId),calendar,registrations:state.registrations};
  const plan={...seasonPlan,preparation_targets:(seasonPlan.preparation_targets??[]).filter(target=>target.team_id===teamId)};
  const built=buildManagedTestPreparations(input,plan,{now});
  // The canonical native RPC also blocks simulations already persisted while status lags.
  built.actions=built.actions.filter(action=>{
    const stage=fresh.get(action.args.p_stage_id);return stage?.status==='planned'&&!stage.has_official_simulation&&Date.parse(stage.departure_at)>now;
  }).map(action=>normalizedAction(action,teamId,{preparation:true}));
  return built;
}

export function runManagedTestSeason(argv){
  const [mode,folderValue,teamValue,expectedHash,...extra]=argv;
  assert.ok(['--prepare','--apply'].includes(mode)&&folderValue&&extra.length===0,'Usage: --prepare|--apply FOLDER TEAM_ID EXECUTION_ACTIONS_SHA256');
  const folder=path.resolve(folderValue),teamId=uuid(teamValue);assert.match(expectedHash??'',/^[a-f\d]{64}$/i,'A reviewed SHA-256 is required');
  const raw=readFileSync(path.join(folder,'execution-actions.json'));assert.equal(sha256(raw),expectedHash.toLowerCase(),'Execution-actions hash changed');
  const execution=JSON.parse(raw.toString('utf8').replace(/^\uFEFF/,'')),snapshot=readJson(path.join(folder,'snapshot-normalized.json')),plan=readJson(path.join(folder,'season-plan.json'));
  const identities=readJson(path.join(folder,existsSync(path.join(folder,'identities.json'))?'identities.json':'identity.json')).rows;
  assert.equal(identities.length,20,'Exactly twenty identities required');
  for(const field of ['director_id','auth_user_id','team_id','team_season_id'])assert.equal(new Set(identities.map(team=>uuid(team[field]))).size,20,`Duplicate scoped ${field}`);
  assert.equal(execution.teams.length,20,'Review all twenty teams');assert.deepEqual(execution.teams.map(team=>team.team_id).sort(),identities.map(team=>team.team_id).sort(),'Execution scope changed');
  assert.equal(execution.season_id,plan.season_id,'Plan season changed');assert.equal(execution.current_day,plan.current_day,'Reviewed day changed');
  const identity=identities.find(team=>team.team_id===teamId),selected=execution.teams.find(team=>team.team_id===teamId);assert.ok(identity&&selected,'Team not authorized');
  const snapshotTeam=snapshot.context.filter(team=>team.team_id===teamId);assert.equal(snapshotTeam.length,1,'Unknown snapshot team');assert.equal(snapshotTeam[0].team_season_id,identity.team_season_id,'Snapshot team-season changed');
  const initial=selected.actions.map(action=>normalizedAction(action,teamId));assert.ok(initial.every(action=>!PREPS.has(action.rpc)),'Initial actions must precede actual-roster preparations');
  const output=path.join(folder,'execution',teamId);mkdirSync(output,{recursive:true});let lastSql=null;const receipts=[];
  const compile=actions=>compileManagedTestBatchSql({identities,seasonId:execution.season_id,currentDay:execution.current_day,actions});
  const initialFiles=managedExecutionBatches(initial).map((batch,index)=>{const file=path.join(output,`initial-${String(index+1).padStart(3,'0')}.sql`);writeFileSync(file,compile(batch));return file;});
  const freshFile=path.join(output,'fresh-state.sql');writeFileSync(freshFile,managedFreshStateSql(identity,snapshot,execution.season_id,execution.current_day));
  if(mode==='--prepare'){const summary={team_id:teamId,prepared:true,completed:false,execution_sha256:expectedHash,batches:initialFiles.length,sql_files:[...initialFiles,freshFile]};saveJson(path.join(output,'prepare-summary.json'),summary);return summary;}
  assert.equal(readFileSync(path.join(CLI_CWD,'supabase/.temp/project-ref'),'utf8').trim(),PROJECT,'Wrong linked project');assert.ok(existsSync(CLI),'Supabase native CLI missing');
  const run=file=>{lastSql=file;const stdout=execFileSync(CLI,['db','query','--linked','--file',file,'--output','json'],{cwd:CLI_CWD,encoding:'utf8',timeout:30000,maxBuffer:8*1024*1024});const result=JSON.parse(stdout);assert.ok(Array.isArray(result.rows),'Unexpected CLI response');return result.rows;};
  const record=(phase,file,rows)=>{receipts.push(...rows);appendFileSync(path.join(output,'receipts.jsonl'),JSON.stringify({at:new Date().toISOString(),phase,execution_sha256:expectedHash,sql_file:file,rows})+'\n');};
  saveJson(path.join(output,'summary.json'),{team_id:teamId,completed:false,started_at:new Date().toISOString(),execution_sha256:expectedHash});
  try{
    for(const file of initialFiles)record('initial',file,run(file));
    const stateRows=run(freshFile);assert.equal(stateRows.length,1,'Team identity, season or day changed');const state=stateRows[0];saveJson(path.join(output,'actual-state.json'),state);
    const preparations=managedFreshPreparationInput(snapshot,plan,teamId,state);saveJson(path.join(output,'actual-preparations.json'),preparations);
    for(const [index,batch] of managedExecutionBatches(preparations.actions).entries()){const file=path.join(output,`preparation-${String(index+1).padStart(3,'0')}.sql`);writeFileSync(file,compile(batch));record('preparation',file,run(file));}
    const summary={team_id:teamId,completed:true,execution_sha256:expectedHash,completed_at:new Date().toISOString(),applied:receipts.filter(row=>row.status==='applied').length,already_applied:receipts.filter(row=>row.status==='already_applied').length,already_completed:receipts.filter(row=>row.status==='already_completed').length,pending:state.registrations.filter(reg=>reg.status==='pending').length,prepared_stages:preparations.actions.length,skipped_preparations:preparations.skipped};
    saveJson(path.join(output,'summary.json'),summary);return summary;
  }catch(error){const message=String(error.message).replace(/(?:postgres(?:ql)?|https?):\/\/\S+/gi,'[redacted-url]').slice(0,2000);saveJson(path.join(output,'summary.json'),{team_id:teamId,completed:false,error:message,last_sql:lastSql,execution_sha256:expectedHash});throw new Error(`${message}; last SQL: ${lastSql}`,{cause:error});}
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{console.log(JSON.stringify(runManagedTestSeason(process.argv.slice(2))));}catch(error){console.error(error.message);process.exitCode=1;}
}
