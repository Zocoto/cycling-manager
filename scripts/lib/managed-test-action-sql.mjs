// Offline compiler for the owner's explicitly scoped, real gameplay actions.
// It opens no connection and creates no permanent table, worker or receipt.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const UUID=/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const ROLES=new Set(['auto','leader','sprinter','leader_sprinter','protected_rider','leadout','free_agent','domestique','mountain_classification']);
const PREPARATIONS=new Set(['save_current_team_race_preparation_with_sprint','save_current_team_time_trial_preparation']);
const DEFINITIONS=Object.freeze({
  save_current_team_competition_roster_with_roles:{p_race_edition_id:'uuid',p_roster:'roles',p_commitment_amount:'commitment'},
  update_current_team_race_roster_with_roles:{p_race_edition_id:'uuid',p_roster:'roles',p_expected_roster:'roles'},
  withdraw_current_team_from_race:{p_race_edition_id:'uuid'},
  withdraw_current_team_national_championship_rider:{p_race_edition_id:'uuid',p_rider_id:'uuid'},
  save_current_team_race_preparation_with_sprint:{p_race_edition_id:'uuid',p_stage_id:'uuid',p_roles:'roles',p_strategy:'strategy'},
  save_current_team_time_trial_preparation:{p_race_edition_id:'uuid',p_stage_id:'uuid',p_plan:'plan'},
  book_current_team_form_camps:{p_rider_ids:'uuid[]',p_camp_type:'camp',p_start_day_number:'day',p_end_day_number:'day'},
  book_current_team_stage_reconnaissance:{p_stage_id:'uuid',p_rider_ids:'uuid[]',p_start_day_number:'day',p_preparer_contract_id:'uuid?'},
});

function uuid(value){assert.equal(typeof value,'string','Expected a UUID string');assert.match(value,UUID,'Invalid UUID');return value.toLowerCase();}
function q(value){return `'${String(value).replaceAll("'","''")}'`;}
function u(value){return `${q(uuid(value))}::uuid`;}
function exactKeys(value,allowed,required=allowed){
  assert.ok(value&&typeof value==='object'&&!Array.isArray(value),'Expected an object');
  assert.ok(Object.keys(value).every(key=>allowed.includes(key)),'Unexpected field');
  assert.ok(required.every(key=>Object.hasOwn(value,key)),'Missing field');
}
function ids(value,{empty=false}={}){
  assert.ok(Array.isArray(value)&&value.length<=(empty?50:50)&&value.length>=(empty?0:1),'Invalid rider count');
  const result=value.map(uuid);assert.equal(new Set(result).size,result.length,'Duplicate rider');return result;
}
function roles(value){
  assert.ok(Array.isArray(value)&&value.length>=1&&value.length<=50,'Invalid role roster');
  const result=value.map(row=>{exactKeys(row,['riderId','role']);assert.ok(ROLES.has(row.role),'Invalid race role');return {riderId:uuid(row.riderId),role:row.role};});
  ids(result.map(row=>row.riderId));return result;
}
function member(value,choices,label){assert.ok(choices.includes(value),`Invalid ${label}`);return value;}
function strategy(value,roster){
  const required=['objective','collectivePosture','breakawayPolicy','chasePolicy'];
  const missions=['lieutenantRiderId','dangerPacerRiderId','protectorRiderId','breakawayRiderId'];
  exactKeys(value,[...required,...missions,'attackOrders','sprintTrainOrder'],required);
  const result={
    objective:member(value.objective,['balanced','stage_win','general_classification','sprint','mountain_points','breakaway'],'objective'),
    collectivePosture:member(value.collectivePosture,['conservative','balanced','aggressive'],'posture'),
    breakawayPolicy:member(value.breakawayPolicy,['avoid','opportunistic','target'],'breakaway policy'),
    chasePolicy:member(value.chasePolicy,['never','dangerous_breakaway','protect_lead','always'],'chase policy'),
  };
  const rosterIds=new Set(roster.map(row=>row.riderId)),duties=[];
  for(const key of missions){result[key]=value[key]==null?null:uuid(value[key]);if(result[key]){assert.ok(rosterIds.has(result[key]),'Mission rider is outside the roster');duties.push(result[key]);}}
  assert.equal(new Set(duties).size,duties.length,'Duplicate special mission');
  const attacks=value.attackOrders??[];assert.ok(Array.isArray(attacks)&&attacks.length<=2,'At most two attack orders');
  result.attackOrders=attacks.map(order=>{
    exactKeys(order,['riderId','segmentNumber','intensity','condition']);
    const riderId=uuid(order.riderId);assert.ok(rosterIds.has(riderId),'Attacker is outside the roster');
    assert.ok(Number.isInteger(order.segmentNumber)&&order.segmentNumber>=1&&order.segmentNumber<=500,'Invalid attack segment');
    return {riderId,segmentNumber:order.segmentNumber,intensity:member(order.intensity,['measured','strong','all_in'],'attack intensity'),condition:member(order.condition,['always','high_energy','leader_isolated','gc_threat'],'attack condition')};
  });
  if(Object.hasOwn(value,'sprintTrainOrder')){result.sprintTrainOrder=ids(value.sprintTrainOrder,{empty:true});assert.ok(result.sprintTrainOrder.every(id=>rosterIds.has(id)),'Sprint train is outside the roster');}
  return result;
}
function plan(value){
  assert.ok(Array.isArray(value)&&value.length>=1&&value.length<=50,'Invalid time-trial roster');
  const result=value.map(row=>{
    exactKeys(row,['riderId','effortMode','relaySharePct'],['riderId','effortMode']);
    const relaySharePct=row.relaySharePct??null;
    assert.ok(relaySharePct===null||(Number.isFinite(relaySharePct)&&relaySharePct>=0&&relaySharePct<=100),'Invalid relay share');
    return {riderId:uuid(row.riderId),effortMode:member(row.effortMode,['conserve','normal','all_in'],'time-trial effort'),relaySharePct};
  });ids(result.map(row=>row.riderId));return result;
}
function finiteMoney(value,label){assert.ok(typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=100_000_000,`Invalid ${label}`);return value;}
function dollar(value,prefix='managed_json'){
  const text=typeof value==='string'?value:JSON.stringify(value);
  assert.ok(typeof text==='string'&&text.length<=150_000,'Invalid JSON payload size');
  let salt=0,tag;
  do{tag=`$${prefix}_${createHash('sha256').update(text+':'+salt++).digest('hex').slice(0,20)}$`;}while(text.includes(tag));
  return `${tag}${text}${tag}`;
}
function json(value){return `${dollar(value)}::jsonb`;}
function uuidArray(value){return `array[${value.map(u).join(',')}]::uuid[]`;}
function normalizeAction(action,team,currentDay){
  exactKeys(action,['key','team_id','rpc','args','max_cash_cost','min_cash','min_projected','skip_if_final_roster','skip_if_reviewed_rosters'],['key','team_id','rpc','args']);
  assert.match(action.key??'',/^[a-z\d][a-z\d:_.-]{0,159}$/i,'Invalid action key');
  assert.equal(uuid(action.team_id),team.team_id,'Action outside the scoped team');
  assert.ok(Object.hasOwn(DEFINITIONS,action.rpc),'RPC is not authorized');
  const definition=DEFINITIONS[action.rpc];
  const args={...action.args};
  if(action.rpc==='save_current_team_competition_roster_with_roles')args.p_commitment_amount??=0;
  if(action.rpc==='book_current_team_stage_reconnaissance')args.p_preparer_contract_id??=null;
  const spec={...definition};
  if(action.rpc==='save_current_team_time_trial_preparation'&&(Object.hasOwn(args,'p_roles')||Object.hasOwn(args,'p_strategy'))){spec.p_roles='roles';spec.p_strategy='strategy';}
  exactKeys(args,Object.keys(spec));
  for(const [key,type] of Object.entries(spec)){
    const value=args[key];
    if(type==='uuid')args[key]=uuid(value);
    if(type==='uuid?')args[key]=value===null?null:uuid(value);
    if(type==='uuid[]')args[key]=ids(value);
    if(type==='roles')args[key]=roles(value);
    if(type==='day'){assert.ok(Number.isInteger(value)&&value>=1&&value<=35,'Invalid season day');}
    if(type==='camp')member(value,['classic','premium'],'camp type');
    if(type==='commitment')member(value,[0,25,50,75],'wildcard commitment');
    if(type==='plan')args[key]=plan(value);
  }
  if(Object.hasOwn(args,'p_strategy'))args.p_strategy=strategy(args.p_strategy,args.p_roles);
  if(Object.hasOwn(args,'p_plan')&&Object.hasOwn(args,'p_roles')){
    assert.deepEqual(args.p_plan.map(row=>row.riderId).sort(),args.p_roles.map(row=>row.riderId).sort(),'TTT roles must cover the plan');
    assert.ok(args.p_plan.every(row=>row.relaySharePct!==null),'TTT relay share required');
    assert.ok(Math.abs(args.p_plan.reduce((sum,row)=>sum+row.relaySharePct,0)-100)<=0.001,'TTT relays must total 100 percent');
  }
  const paid=action.rpc==='book_current_team_form_camps'||action.rpc==='book_current_team_stage_reconnaissance'||args.p_commitment_amount>0;
  const maxCost=finiteMoney(action.max_cash_cost??0,'cost ceiling');assert.ok(maxCost>=0,'Negative cost ceiling');
  let finalRoster;
  if(Object.hasOwn(action,'skip_if_final_roster')){
    assert.equal(action.rpc,'update_current_team_race_roster_with_roles','A final-roster skip is only permitted for an optimistic roster update');
    assert.equal(maxCost,0,'A temporary roster release must be free');finalRoster=roles(action.skip_if_final_roster);
    const added=args.p_roster.filter(row=>!args.p_expected_roster.some(old=>old.riderId===row.riderId)),temporary=added.filter(row=>!finalRoster.some(final=>final.riderId===row.riderId));
    assert.ok((added.length||args.p_expected_roster.some(old=>!args.p_roster.some(row=>row.riderId===old.riderId)))
      &&temporary.length<=1&&temporary.every(row=>row.role==='domestique')
      &&args.p_roster.every(row=>added.includes(row)||args.p_expected_roster.some(old=>old.riderId===row.riderId&&old.role===row.role)),
      'A resumable release permits at most one temporary helper and must preserve every retained role');
  }
  if(Object.hasOwn(action,'skip_if_reviewed_rosters')){
    assert.ok(finalRoster,'Later reviewed states require a final-roster guard');
    assert.ok(Array.isArray(action.skip_if_reviewed_rosters)&&action.skip_if_reviewed_rosters.length<=100,'Too many later reviewed roster states');
    action={...action,skip_if_reviewed_rosters:action.skip_if_reviewed_rosters.map(roles)};
  }
  if(action.rpc==='withdraw_current_team_national_championship_rider')assert.equal(maxCost,0,'Individual championship withdrawal must be free');
  if(paid&&action.rpc.startsWith('book_'))assert.ok(maxCost>0,'Paid camps require an explicit cost ceiling');
  if(Object.hasOwn(args,'p_start_day_number')){
    assert.ok(args.p_start_day_number>currentDay,'Camp must start after the reviewed day');
    const duration=action.rpc==='book_current_team_form_camps'?args.p_end_day_number-args.p_start_day_number+1:2;
    assert.ok(duration>=1&&duration<=3,'Invalid camp duration');
    if(action.rpc==='book_current_team_stage_reconnaissance')assert.ok(args.p_start_day_number<=34,'Reconnaissance exceeds the longest season');
  }
  return {...action,args,spec,max_cash_cost:maxCost,
    ...(finalRoster?{skip_if_final_roster:finalRoster}:{}),
    ...(action.min_cash!==undefined?{min_cash:finiteMoney(action.min_cash,'cash floor')} : paid?{min_cash:0}:{}),
    ...(action.min_projected!==undefined?{min_projected:finiteMoney(action.min_projected,'projected cash floor')}:{}),
  };
}
function nativeCall(action){
  const types=action.spec;
  return `public.${action.rpc}(${Object.entries(types).map(([key,type])=>{
    const value=action.args[key];
    const sql=type==='uuid'?u(value):type==='uuid?'?(value===null?'null::uuid':u(value)):type==='uuid[]'?uuidArray(value):['roles','strategy','plan'].includes(type)?json(value):type==='camp'?`${q(value)}::text`:String(value);
    return `${key} => ${sql}`;
  }).join(', ')})`;
}
function scopeGuard(team,seasonId,currentDay){return `
  if not exists (
    select 1 from public.sporting_directors d
    join public.team_manager_assignments a on a.sporting_director_id=d.id and a.team_id=${u(team.team_id)} and a.role='general_manager' and a.status='active'
    join public.team_seasons ts on ts.team_id=a.team_id and ts.id=${u(team.team_season_id)} and ts.season_id=${u(seasonId)}
    join public.seasons s on s.id=ts.season_id and s.status='active' and s.current_day_number=${currentDay}
    where d.id=${u(team.director_id)} and d.auth_user_id=${u(team.auth_user_id)} and d.status='active'
  ) then raise exception 'Reviewed managed-team identity or active season changed'; end if;`;}
function rosterSql(registration='v_registration_id'){return `(select coalesce(jsonb_agg(jsonb_build_object('riderId',r.rider_id::text,'role',coalesce(r.race_role,'auto')) order by r.rider_id::text),'[]'::jsonb)
  from public.race_rosters r where r.race_registration_id=${registration} and r.status in ('selected','confirmed'))`;}
function desiredRolesSql(value){return `(select jsonb_agg(r.value order by r.value->>'riderId') from jsonb_array_elements(${json(value)}) r(value))`;}
function campCountsSql(action,team,seasonId){
  const a=action.args,selected=uuidArray(a.p_rider_ids);
  return `select count(*)::integer,count(distinct c.rider_id)::integer into v_matches,v_distinct
    from public.rider_form_camps c where c.team_season_id=${u(team.team_season_id)} and c.season_id=${u(seasonId)}
      and c.rider_id=any(${selected}) and c.status in ('planned','active') and c.camp_type=${q(a.p_camp_type)}
      and c.start_day_number=${a.p_start_day_number} and c.end_day_number=${a.p_end_day_number};`;
}
function reconMatchSql(action,team,seasonId){
  const a=action.args,preparer=a.p_preparer_contract_id===null?'null::uuid':u(a.p_preparer_contract_id);
  return `(select count(distinct m.id)::integer from public.stage_reconnaissance_targets target
    join public.stage_reconnaissances m on m.id=target.id
    where m.team_season_id=${u(team.team_season_id)} and m.season_id=${u(seasonId)} and target.target_stage_id=${u(a.p_stage_id)}
      and m.start_day_number=${a.p_start_day_number} and m.end_day_number=${a.p_start_day_number}+public.get_race_preparer_duration_days(${preparer})-1
      and m.status in ('planned','active') and m.preparer_contract_id is not distinct from ${preparer}
      and (select coalesce(array_agg(p.rider_id order by p.rider_id),'{}'::uuid[]) from public.stage_reconnaissance_riders p where p.reconnaissance_id=m.id)
        =(select array_agg(id order by id) from unnest(${uuidArray(a.p_rider_ids)}) q(id)))`;
}
function actionSql(action,team,seasonId,currentDay){
  const a=action.args,rpc=action.rpc;
  let pre='',post='';
  const addReceipt=(status,result="'null'::jsonb")=>`insert into managed_test_action_results values(${q(action.key)},${u(team.team_id)},${q(rpc)},${q(status)},${result});`;
  if(a.p_race_edition_id)pre+=`if not exists(select 1 from public.race_editions e where e.id=${u(a.p_race_edition_id)} and e.season_id=${u(seasonId)}) then raise exception 'Race is outside the reviewed season'; end if;\n`;
  if(a.p_stage_id)pre+=`if not exists(select 1 from public.stages st join public.race_editions e on e.id=st.race_edition_id where st.id=${u(a.p_stage_id)} and e.season_id=${u(seasonId)}${a.p_race_edition_id?` and e.id=${u(a.p_race_edition_id)}`:''}) then raise exception 'Stage is outside the reviewed race or season';end if;\n`;
  if(rpc==='save_current_team_competition_roster_with_roles'||rpc==='update_current_team_race_roster_with_roles'){
    const exact=desiredRolesSql(a.p_roster);
    pre+=`select rr.id,rr.status into v_registration_id,v_registration_status from public.race_registrations rr where rr.race_edition_id=${u(a.p_race_edition_id)} and rr.team_season_id=${u(team.team_season_id)};
      ${action.skip_if_final_roster?`if v_registration_status='accepted' and (${[action.skip_if_final_roster,...action.skip_if_reviewed_rosters??[]].map(final=>`${rosterSql()}=${desiredRolesSql(final)}`).join(' or ')}) then
        ${addReceipt('already_completed',"jsonb_build_object('registration_id',v_registration_id,'registration_status',v_registration_status)")} return;end if;`:''}
      if v_registration_id is not null and v_registration_status in ('accepted','pending') and ${rosterSql()}=${exact} then
        ${addReceipt('already_applied',`jsonb_build_object('registration_id',v_registration_id,'registration_status',v_registration_status,'registered_rider_count',${a.p_roster.length})`)} return;
      end if;
      ${rpc==='save_current_team_competition_roster_with_roles'?"if v_registration_id is not null then raise exception 'An existing registration differs from the reviewed initial roster; use the explicit expected-roster update';end if;":"if v_registration_status is distinct from 'accepted' then raise exception 'Reviewed accepted registration is no longer editable';end if;"}`;
    post+=`select rr.id,rr.status into v_registration_id,v_registration_status from public.race_registrations rr where rr.race_edition_id=${u(a.p_race_edition_id)} and rr.team_season_id=${u(team.team_season_id)};
      if v_registration_id is null or v_registration_status not in ('accepted','pending') or ${rosterSql()} is distinct from ${exact} then raise exception 'The native registration did not save the reviewed roster';end if;`;
  }
  if(rpc==='withdraw_current_team_from_race'){
    pre+=`select rr.id,rr.status into v_registration_id,v_registration_status from public.race_registrations rr where rr.race_edition_id=${u(a.p_race_edition_id)} and rr.team_season_id=${u(team.team_season_id)};
      if v_registration_status='withdrawn' and ${rosterSql()}='[]'::jsonb then ${addReceipt('already_applied')} return;end if;
      if v_registration_id is null or v_registration_status not in ('accepted','pending') then raise exception 'No reviewed active registration can be withdrawn';end if;`;
    post+=`select rr.status into v_registration_status from public.race_registrations rr where rr.id=v_registration_id;
      if v_registration_status is distinct from 'withdrawn' or ${rosterSql()}<>'[]'::jsonb then raise exception 'The native withdrawal left an active registration or roster';end if;`;
  }
  if(rpc==='withdraw_current_team_national_championship_rider'){
    const preference=`exists(select 1 from public.national_championship_rider_preferences p where p.race_edition_id=${u(a.p_race_edition_id)} and p.rider_id=${u(a.p_rider_id)} and p.team_season_id=${u(team.team_season_id)} and p.is_selected=false)`;
    const withdrawal=`exists(select 1 from public.national_championship_rider_withdrawals w where w.race_edition_id=${u(a.p_race_edition_id)} and w.rider_id=${u(a.p_rider_id)} and w.team_season_id=${u(team.team_season_id)})`;
    const noActiveRoster=`not exists(select 1 from public.race_rosters rr join public.race_registrations reg on reg.id=rr.race_registration_id where reg.race_edition_id=${u(a.p_race_edition_id)} and rr.rider_id=${u(a.p_rider_id)} and rr.status in('selected','confirmed'))`;
    pre+=`if not exists(select 1 from public.race_editions e join public.races r on r.id=e.race_id where e.id=${u(a.p_race_edition_id)} and r.competition_type in('national_road','national_time_trial')) then raise exception 'This is not a national championship';end if;
      if not exists(select 1 from public.rider_contracts c join public.riders r on r.id=c.rider_id and r.status='active'
        join public.seasons current_season on current_season.id=${u(seasonId)}
        join public.seasons start_season on start_season.id=c.start_season_id and start_season.game_year<=current_season.game_year
        join public.seasons end_season on end_season.id=c.end_season_id and end_season.game_year>=current_season.game_year
        where c.team_id=${u(team.team_id)} and c.rider_id=${u(a.p_rider_id)} and c.status='active') then raise exception 'The championship rider is outside the current owned roster';end if;
      if ${preference} and ${withdrawal} and ${noActiveRoster} then ${addReceipt('already_applied')} return;end if;`;
    post+=`if not(${preference} and ${withdrawal} and ${noActiveRoster}) then raise exception 'The native individual championship withdrawal was not persisted completely';end if;`;
  }
  if(rpc==='book_current_team_form_camps'){
    pre+=campCountsSql(action,team,seasonId);
    pre+=`if exists(select 1 from public.rider_form_camps c where c.team_season_id=${u(team.team_season_id)} and c.season_id=${u(seasonId)} and c.rider_id=any(${uuidArray(a.p_rider_ids)}) and c.status<>'cancelled'
      and c.start_day_number<=${a.p_end_day_number} and c.end_day_number>=${a.p_start_day_number}
      and not(c.status in ('planned','active') and c.camp_type=${q(a.p_camp_type)} and c.start_day_number=${a.p_start_day_number} and c.end_day_number=${a.p_end_day_number})) then raise exception 'An existing camp overlaps the reviewed camp';end if;
      if v_matches=${a.p_rider_ids.length} and v_distinct=${a.p_rider_ids.length} then ${addReceipt('already_applied')} return;end if;
      if v_matches<>0 then raise exception 'Only part of the reviewed camp batch already exists';end if;`;
    post+=campCountsSql(action,team,seasonId)+`if v_matches<>${a.p_rider_ids.length} or v_distinct<>${a.p_rider_ids.length} then raise exception 'The native camps did not match the reviewed participants';end if;`;
  }
  if(rpc==='book_current_team_stage_reconnaissance'){
    const matching=reconMatchSql(action,team,seasonId);
    pre+=`if ${matching}=1 then ${addReceipt('already_applied')} return;end if;
      if exists(select 1 from public.stage_reconnaissance_targets target join public.stage_reconnaissances m on m.id=target.id where m.team_season_id=${u(team.team_season_id)} and m.season_id=${u(seasonId)} and target.target_stage_id=${u(a.p_stage_id)} and m.status<>'cancelled'
        and (m.start_day_number=${a.p_start_day_number} or exists(select 1 from public.stage_reconnaissance_riders p where p.reconnaissance_id=m.id and p.rider_id=any(${uuidArray(a.p_rider_ids)})))) then
        raise exception 'A differing reconnaissance already exists; preserve and review it';end if;`;
    post+=`if ${matching}<>1 then raise exception 'The native reconnaissance did not match the reviewed mission';end if;`;
  }
  if(PREPARATIONS.has(rpc)){
    const count=(a.p_roles??a.p_plan).length;
    post+=`if coalesce(v_result#>>'{0,stage_id}',v_result#>>'{0,saved_stage_id}')::uuid is distinct from ${u(a.p_stage_id)}
      or (v_result#>>'{0,updated_rider_count}')::integer is distinct from ${count} then raise exception 'The native preparation did not cover the reviewed stage roster';end if;`;
  }
  const budget=`select ts.cash_balance,ts.cash_balance+coalesce((select sum(f.amount) from public.team_finance_transactions f where f.team_season_id=ts.id and f.status='pending'),0)
    into v_after_cash,v_projected from public.team_seasons ts where ts.id=${u(team.team_season_id)};
    if v_before_cash-v_after_cash>${action.max_cash_cost}+.01${action.min_cash!==undefined?` or v_after_cash<${action.min_cash}`:''}${action.min_projected!==undefined?` or v_projected<${action.min_projected}`:''} then
      raise exception 'Reviewed cash, projected cash or cost limit exceeded for action %',${q(action.key)};end if;`;
  const body=`declare v_registration_id uuid;v_registration_status text;v_matches integer;v_distinct integer;v_before_cash numeric;v_after_cash numeric;v_projected numeric;v_result jsonb;
    begin
      ${scopeGuard(team,seasonId,currentDay)}
      perform set_config('request.jwt.claim.sub',${q(team.auth_user_id)},true);
      perform set_config('request.jwt.claim.role','authenticated',true);
      perform set_config('request.jwt.claims',${json({sub:team.auth_user_id,role:'authenticated'})}::text,true);
      ${pre}
      select cash_balance into v_before_cash from public.team_seasons where id=${u(team.team_season_id)};
      ${action.min_cash!==undefined?`if v_before_cash-${action.max_cash_cost}<${action.min_cash} then raise exception 'The reviewed cash reserve is unavailable';end if;`:''}
      select coalesce(jsonb_agg(to_jsonb(native_row)),'[]'::jsonb) into v_result from ${nativeCall(action)} native_row;
      ${post}
      ${scopeGuard(team,seasonId,currentDay)}
      ${budget}
      ${addReceipt('applied',"jsonb_build_object('native',v_result,'cash_cost',v_before_cash-v_after_cash,'cash_after',v_after_cash,'projected_cash_after',v_projected)")}
    end;`;
  return `do ${dollar(body,'managed_action')};`;
}

/** Compile one bounded transaction for exactly one of the twenty reviewed identities. */
export function compileManagedTestBatchSql({identities,seasonId,currentDay,actions}){
  seasonId=uuid(seasonId);
  assert.ok(Number.isInteger(currentDay)&&currentDay>=1&&currentDay<=35,'Invalid reviewed day');
  assert.ok(Array.isArray(identities)&&identities.length===20,'Exactly twenty reviewed identities are required');
  const normalized=identities.map(row=>({director_id:uuid(row.director_id),auth_user_id:uuid(row.auth_user_id),team_id:uuid(row.team_id),team_season_id:uuid(row.team_season_id)}));
  for(const field of ['director_id','auth_user_id','team_id','team_season_id'])assert.equal(new Set(normalized.map(row=>row[field])).size,20,`Duplicate scoped ${field}`);
  assert.ok(Array.isArray(actions)&&actions.length>0,'A batch cannot be empty');
  const teamId=uuid(actions[0].team_id),team=normalized.find(row=>row.team_id===teamId);assert.ok(team,'Team is outside the twenty-account scope');
  const normalizedActions=actions.map(action=>normalizeAction(action,team,currentDay));
  assert.equal(new Set(normalizedActions.map(action=>action.key)).size,normalizedActions.length,'Duplicate action key');
  const limit=normalizedActions.every(action=>PREPARATIONS.has(action.rpc))?8:4;
  assert.ok(normalizedActions.length<=limit,`Batch exceeds the ${limit}-action limit`);
  const lockKey=`managed-test-season-plan:${seasonId}:${teamId}`;
  const header=`begin;\nset local application_name='managed-test-season-plan';\nset local statement_timeout='8s';\nset local lock_timeout='250ms';
    create temporary table managed_test_action_results(action_key text,team_id uuid,rpc text,status text,result jsonb) on commit drop;
    do ${dollar(`begin if not pg_try_advisory_xact_lock(hashtextextended(${q(lockKey)},0)) then raise exception 'This managed team already has a running planning transaction';end if;end;`,'managed_lock')};`;
  return `${header}\n${normalizedActions.map(action=>actionSql(action,team,seasonId,currentDay)).join('\n')}\nselect action_key,team_id,rpc,status,result from managed_test_action_results order by action_key;\ncommit;\n`;
}
