import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from 'file:///C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js';
import {compileManagedTestBatchSql} from './managed-test-action-sql.mjs';

const id=n=>`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const identities=Array.from({length:20},(_,i)=>({director_id:id(100+i),auth_user_id:id(200+i),team_id:id(300+i),team_season_id:id(400+i)}));
const team=identities[0],seasonId=id(1),race=id(2),stage=id(3),riders=[id(4),id(5)];
const roster=riders.map((riderId,i)=>({riderId,role:i?'domestique':'leader'}));
const strategy={objective:'stage_win',collectivePosture:'balanced',breakawayPolicy:'avoid',chasePolicy:'dangerous_breakaway',attackOrders:[]};
const action=(rpc,args,extra={})=>({key:`action:${rpc}`,team_id:team.team_id,rpc,args,...extra});
const register=()=>action('save_current_team_competition_roster_with_roles',{p_race_edition_id:race,p_roster:roster});
const camp=()=>action('book_current_team_form_camps',{p_rider_ids:riders,p_camp_type:'classic',p_start_day_number:9,p_end_day_number:10},{max_cash_cost:8000,min_cash:15000,min_projected:25000});
const recon=()=>action('book_current_team_stage_reconnaissance',{p_stage_id:stage,p_rider_ids:riders,p_start_day_number:9,p_preparer_contract_id:null},{max_cash_cost:5000});
const preparation=()=>action('save_current_team_race_preparation_with_sprint',{p_race_edition_id:race,p_stage_id:stage,p_roles:roster,p_strategy:strategy});
const compile=actions=>compileManagedTestBatchSql({identities,seasonId,currentDay:6,actions});

test('one scoped transaction retains native RPCs, bounded locks, local JWTs and transient receipts',()=>{
  const sql=compile([register(),preparation()]);
  assert.match(sql,/statement_timeout='8s'/);assert.match(sql,/lock_timeout='250ms'/);
  assert.match(sql,/pg_try_advisory_xact_lock/);assert.match(sql,/on commit drop/);
  assert.match(sql,/set_config\('request.jwt.claim.sub'/);assert.match(sql,/"role":"authenticated"/);
  assert.match(sql,/set_config\('request.jwt.claim.role','authenticated',true\)/);
  assert.match(sql,/public.save_current_team_competition_roster_with_roles\(/);
  assert.match(sql,/public.save_current_team_race_preparation_with_sprint\(/);
  assert.doesNotMatch(sql,/alpha_bot|create\s+table\s+public\.|set\s+(local\s+)?role\s/iu);
  assert.ok(sql.includes(team.team_id));assert.ok(!sql.includes(identities[1].auth_user_id));
});

test('scope, identities, batch sizes, action keys and prototype RPC names fail closed',()=>{
  assert.throws(()=>compileManagedTestBatchSql({identities:identities.slice(1),seasonId,currentDay:6,actions:[register()]}),/twenty/);
  assert.throws(()=>compileManagedTestBatchSql({identities:[identities[0],...identities.slice(0,19)],seasonId,currentDay:6,actions:[register()]}),/Duplicate/);
  assert.throws(()=>compile([{...register(),team_id:id(999)}]),/scope/);
  assert.throws(()=>compile([register(),{...preparation(),team_id:identities[1].team_id}]),/scoped team/);
  assert.throws(()=>compile([{...register(),rpc:'constructor',args:{}}]),/not authorized/);
  assert.throws(()=>compile([{...register(),rpc:'delete_race',args:{}}]),/not authorized/);
  assert.throws(()=>compile([{...register(),key:"bad';commit;--"}]),/action key/);
  assert.throws(()=>compile([register(),register()]),/Duplicate action/);
  assert.throws(()=>compile(Array.from({length:5},(_,i)=>({...register(),key:`registration:${i}`}))),/4-action/);
  assert.doesNotThrow(()=>compile(Array.from({length:8},(_,i)=>({...preparation(),key:`preparation:${i}`}))));
  assert.throws(()=>compile(Array.from({length:9},(_,i)=>({...preparation(),key:`preparation:${i}`}))),/8-action/);
});

test('parameter validation rejects SQL injection, missing ceilings, invalid rosters and incomplete TTT plans',()=>{
  assert.throws(()=>compile([{...register(),args:{...register().args,p_race_edition_id:"';drop table t;--"}}]),/UUID/);
  assert.throws(()=>compile([{...register(),args:{...register().args,unknown:'sql'}}]),/Unexpected field/);
  assert.throws(()=>compile([{...register(),args:{...register().args,p_roster:[roster[0],roster[0]]}}]),/Duplicate rider/);
  assert.throws(()=>compile([{...camp(),max_cash_cost:undefined}]),/explicit cost/);
  assert.throws(()=>compile([{...camp(),args:{...camp().args,p_start_day_number:6}}]),/after the reviewed/);
  assert.throws(()=>compile([{...camp(),args:{...camp().args,p_end_day_number:12}}]),/duration/);
  const tt=action('save_current_team_time_trial_preparation',{p_race_edition_id:race,p_stage_id:stage,p_plan:riders.map(riderId=>({riderId,effortMode:'normal',relaySharePct:50})),p_roles:roster,p_strategy:strategy});
  assert.doesNotThrow(()=>compile([tt]));
  assert.throws(()=>compile([{...tt,args:{...tt.args,p_plan:[{...tt.args.p_plan[0],relaySharePct:49},tt.args.p_plan[1]]}}]),/100 percent/);
  assert.throws(()=>compile([{...preparation(),args:{...preparation().args,p_strategy:{...strategy,protectorRiderId:riders[0],lieutenantRiderId:riders[0]}}}]),/Duplicate special mission/);
});

async function database(){
  const db=new PGlite();
  await db.exec(`
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create table seasons(id uuid primary key,status text,current_day_number integer);
    create table sporting_directors(id uuid primary key,auth_user_id uuid,status text);
    create table team_manager_assignments(sporting_director_id uuid,team_id uuid,role text,status text);
    create table team_seasons(id uuid primary key,team_id uuid,season_id uuid,cash_balance numeric);
    create table race_editions(id uuid primary key,season_id uuid);
    create table stages(id uuid primary key,race_edition_id uuid);
    create table race_registrations(id uuid primary key default gen_random_uuid(),race_edition_id uuid,team_season_id uuid,status text);
    create table race_rosters(race_registration_id uuid,rider_id uuid,status text,race_role text);
    create table team_finance_transactions(team_season_id uuid,status text,amount numeric);
    create table rider_form_camps(id uuid primary key default gen_random_uuid(),rider_id uuid,team_season_id uuid,season_id uuid,camp_type text,start_day_number integer,end_day_number integer,status text);
    create table stage_reconnaissances(id uuid primary key default gen_random_uuid(),team_season_id uuid,season_id uuid,target_stage_id uuid,start_day_number integer,end_day_number integer,status text,preparer_contract_id uuid);
    create table stage_reconnaissance_riders(reconnaissance_id uuid,rider_id uuid);
    create table local_extra_reconnaissance_targets(reconnaissance_id uuid,stage_id uuid);
    create view stage_reconnaissance_targets as select id,target_stage_id,status,team_season_id from stage_reconnaissances union all
      select m.id,e.stage_id,m.status,m.team_season_id from stage_reconnaissances m join local_extra_reconnaissance_targets e on e.reconnaissance_id=m.id;
    create table local_native_calls(name text);
    create table local_preparations(stage_id uuid primary key,roles jsonb,strategy jsonb);
    create function public.get_race_preparer_duration_days(p_contract_id uuid) returns integer language sql stable as $$ select case when p_contract_id='${id(800)}'::uuid then 1 else 2 end $$;
    insert into seasons values('${seasonId}','active',6);
    insert into race_editions values('${race}','${seasonId}');
    insert into stages values('${stage}','${race}');
    ${identities.map(t=>`insert into sporting_directors values('${t.director_id}','${t.auth_user_id}','active');
      insert into team_manager_assignments values('${t.director_id}','${t.team_id}','general_manager','active');
      insert into team_seasons values('${t.team_season_id}','${t.team_id}','${seasonId}',500000);`).join('\n')}
    create function public.save_current_team_competition_roster_with_roles(p_race_edition_id uuid,p_roster jsonb,p_commitment_amount integer)
    returns table(registration_id uuid,registration_status text,registered_rider_count integer) language plpgsql as $$
    declare reg uuid;ts uuid;
    begin
      select t.id into ts from team_seasons t join team_manager_assignments a on a.team_id=t.team_id join sporting_directors d on d.id=a.sporting_director_id where d.auth_user_id=auth.uid();
      if ts is null then raise exception 'native ownership check';end if;
      insert into race_registrations(race_edition_id,team_season_id,status) values(p_race_edition_id,ts,'accepted') returning id into reg;
      insert into race_rosters select reg,(r->>'riderId')::uuid,'confirmed',r->>'role' from jsonb_array_elements(p_roster) r;
      insert into local_native_calls values('register');
      return query select reg,'accepted'::text,jsonb_array_length(p_roster);
    end $$;
    create function public.update_current_team_race_roster_with_roles(p_race_edition_id uuid,p_roster jsonb,p_expected_roster jsonb)
    returns table(registration_id uuid,registered_rider_count integer,added_rider_count integer,removed_rider_count integer,changed_role_count integer) language plpgsql as $$
    declare reg uuid;actual jsonb;
    begin
      select r.id into reg from race_registrations r join team_seasons t on t.id=r.team_season_id join team_manager_assignments a on a.team_id=t.team_id join sporting_directors d on d.id=a.sporting_director_id where d.auth_user_id=auth.uid() and r.race_edition_id=p_race_edition_id;
      select jsonb_agg(jsonb_build_object('riderId',r.rider_id::text,'role',r.race_role) order by r.rider_id) into actual from race_rosters r where r.race_registration_id=reg;
      if actual is distinct from (select jsonb_agg(value order by value->>'riderId') from jsonb_array_elements(p_expected_roster)) then raise exception 'native optimistic concurrency guard';end if;
      delete from race_rosters where race_registration_id=reg;
      insert into race_rosters select reg,(r->>'riderId')::uuid,'confirmed',r->>'role' from jsonb_array_elements(p_roster) r;
      insert into local_native_calls values('update');return query select reg,jsonb_array_length(p_roster),0,0,1;
    end $$;
    create function public.withdraw_current_team_from_race(p_race_edition_id uuid) returns void language plpgsql as $$
    declare reg uuid;
    begin
      select r.id into reg from race_registrations r join team_seasons t on t.id=r.team_season_id join team_manager_assignments a on a.team_id=t.team_id join sporting_directors d on d.id=a.sporting_director_id where d.auth_user_id=auth.uid() and r.race_edition_id=p_race_edition_id and r.status='accepted';
      if reg is null then raise exception 'native active registration required';end if;
      update race_rosters set status='withdrawn' where race_registration_id=reg and status in('selected','confirmed');
      update race_registrations set status='withdrawn' where id=reg;
      insert into local_native_calls values('withdraw');
    end $$;
    create function public.book_current_team_form_camps(p_rider_ids uuid[],p_camp_type text,p_start_day_number integer,p_end_day_number integer)
    returns uuid[] language plpgsql as $$
    declare ts team_seasons%rowtype;paid numeric;
    begin
      select t.* into ts from team_seasons t join team_manager_assignments a on a.team_id=t.team_id join sporting_directors d on d.id=a.sporting_director_id where d.auth_user_id=auth.uid();
      paid:=2000*cardinality(p_rider_ids)*(p_end_day_number-p_start_day_number+1);
      update team_seasons set cash_balance=cash_balance-paid where id=ts.id;
      insert into rider_form_camps(rider_id,team_season_id,season_id,camp_type,start_day_number,end_day_number,status) select rider_id,ts.id,ts.season_id,p_camp_type,p_start_day_number,p_end_day_number,'planned' from unnest(p_rider_ids) rider_id;
      insert into local_native_calls values('camp');return p_rider_ids;
    end $$;
    create function public.book_current_team_stage_reconnaissance(p_stage_id uuid,p_rider_ids uuid[],p_start_day_number integer,p_preparer_contract_id uuid)
    returns uuid language plpgsql as $$
    declare ts team_seasons%rowtype;mission uuid;
    begin
      select t.* into ts from team_seasons t join team_manager_assignments a on a.team_id=t.team_id join sporting_directors d on d.id=a.sporting_director_id where d.auth_user_id=auth.uid();
      insert into stage_reconnaissances(team_season_id,season_id,target_stage_id,start_day_number,end_day_number,status,preparer_contract_id)
        values(ts.id,ts.season_id,p_stage_id,p_start_day_number,p_start_day_number+public.get_race_preparer_duration_days(p_preparer_contract_id)-1,'planned',p_preparer_contract_id) returning id into mission;
      insert into stage_reconnaissance_riders select mission,rider_id from unnest(p_rider_ids) rider_id;
      update team_seasons set cash_balance=cash_balance-1000*cardinality(p_rider_ids) where id=ts.id;
      insert into local_native_calls values('recon');return mission;
    end $$;
    create function public.save_current_team_race_preparation_with_sprint(p_race_edition_id uuid,p_stage_id uuid,p_roles jsonb,p_strategy jsonb)
    returns table(stage_id uuid,stage_number integer,updated_rider_count integer) language plpgsql as $$
    begin
      insert into local_preparations values(p_stage_id,p_roles,p_strategy) on conflict on constraint local_preparations_pkey do update set roles=excluded.roles,strategy=excluded.strategy;
      return query select p_stage_id,1,jsonb_array_length(p_roles);
    end $$;
  `);
  return db;
}
async function run(db,actions){return (await db.exec(compile(actions))).find(result=>result.fields?.some(field=>field.name==='action_key'))?.rows;}
async function rejected(db,sql,pattern){await assert.rejects(db.exec(sql),pattern);await db.exec('rollback');}

test('real registration uses the reviewed identity; replay is inferred from exact persisted roster and roles',async()=>{
  const db=await database();try{
    const first=await run(db,[register()]);assert.equal(first[0].status,'applied');
    const again=await run(db,[register()]);assert.equal(again[0].status,'already_applied');
    assert.equal((await db.query('select count(*)::int count from local_native_calls')).rows[0].count,1);
    assert.equal((await db.query('select count(*)::int count from race_registrations')).rows[0].count,1);
    assert.equal((await db.query("select coalesce(current_setting('request.jwt.claim.sub',true),'') value")).rows[0].value,'');
    assert.equal((await db.query(`select cash_balance from team_seasons where id='${identities[1].team_season_id}'`)).rows[0].cash_balance,'500000');
    const changed=[{...roster[0],role:'sprinter'},roster[1]];
    await rejected(db,compile([{...register(),args:{...register().args,p_roster:changed}}]),/existing registration differs/);
    const update=action('update_current_team_race_roster_with_roles',{p_race_edition_id:race,p_roster:changed,p_expected_roster:roster});
    assert.equal((await run(db,[update]))[0].status,'applied');assert.equal((await run(db,[update]))[0].status,'already_applied');
  }finally{await db.close();}
});

test('scope/day drift and out-of-season targets cannot invoke native gameplay',async()=>{
  const db=await database();try{
    await db.exec('update seasons set current_day_number=7');
    await rejected(db,compile([register()]),/identity or active season changed/);
    await db.exec(`update seasons set current_day_number=6; update race_editions set season_id='${id(888)}'`);
    await rejected(db,compile([register()]),/outside the reviewed season/);
    assert.equal((await db.query('select count(*)::int count from local_native_calls')).rows[0].count,0);
  }finally{await db.close();}
});

test('withdrawal uses the native identity and stops when the selected team has no active registration',async()=>{
  const db=await database();try{
    const withdraw=action('withdraw_current_team_from_race',{p_race_edition_id:race});
    await rejected(db,compile([withdraw]),/No reviewed active registration/);
    await run(db,[register()]);
    assert.equal((await run(db,[withdraw]))[0].status,'applied');assert.equal((await run(db,[withdraw]))[0].status,'already_applied');
    assert.equal((await db.query("select count(*)::int count from race_rosters where status in('selected','confirmed')")).rows[0].count,0);
    assert.equal((await db.query("select count(*)::int count from local_native_calls where name='withdraw'")).rows[0].count,1);
    assert.equal((await db.query(`select cash_balance from team_seasons where id='${team.team_season_id}'`)).rows[0].cash_balance,'500000');
    assert.throws(()=>compile([{...withdraw,team_id:id(999)}]),/scope/);
    await db.exec(`update race_registrations set status='rejected'`);
    await rejected(db,compile([withdraw]),/No reviewed active registration/);
  }finally{await db.close();}
});

test('camp replay is free and partial pre-existing batches are preserved and stopped',async()=>{
  const db=await database();try{
    assert.equal((await run(db,[camp()]))[0].status,'applied');assert.equal((await run(db,[camp()]))[0].status,'already_applied');
    assert.equal((await db.query(`select cash_balance from team_seasons where id='${team.team_season_id}'`)).rows[0].cash_balance,'492000');
    await db.exec(`delete from rider_form_camps where rider_id='${riders[1]}'`);
    await rejected(db,compile([camp()]),/Only part/);
    assert.equal((await db.query('select count(*)::int count from rider_form_camps')).rows[0].count,1);
    assert.equal((await db.query("select count(*)::int count from local_native_calls where name='camp'")).rows[0].count,1);
  }finally{await db.close();}
});

test('native cost drift rolls back the complete small batch including its real registrations',async()=>{
  const db=await database();try{
    await rejected(db,compile([register(),{...camp(),max_cash_cost:1000}]),/cost limit exceeded/);
    assert.equal((await db.query('select count(*)::int count from race_registrations')).rows[0].count,0);
    assert.equal((await db.query('select count(*)::int count from rider_form_camps')).rows[0].count,0);
    assert.equal((await db.query(`select cash_balance from team_seasons where id='${team.team_season_id}'`)).rows[0].cash_balance,'500000');
  }finally{await db.close();}
});

test('projected cash floor includes pending finance entries',async()=>{
  const db=await database();try{
    await db.exec(`insert into team_finance_transactions values('${team.team_season_id}','pending',-499000)`);
    await rejected(db,compile([camp()]),/projected cash or cost/);
    assert.equal((await db.query('select count(*)::int count from rider_form_camps')).rows[0].count,0);
  }finally{await db.close();}
});

test('reconnaissance replay matches stage, dates, preparer and exact participants without cancelling alternatives',async()=>{
  const db=await database();try{
    assert.equal((await run(db,[recon()]))[0].status,'applied');assert.equal((await run(db,[recon()]))[0].status,'already_applied');
    await rejected(db,compile([{...recon(),args:{...recon().args,p_rider_ids:[riders[0]]}}]),/differing reconnaissance/);
    assert.equal((await db.query('select count(*)::int count from stage_reconnaissances')).rows[0].count,1);
    assert.equal((await db.query("select count(*)::int count from local_native_calls where name='recon'")).rows[0].count,1);
  }finally{await db.close();}
});

test('pure preparation batches remain bounded and repeated native upserts create no duplicate plan',async()=>{
  const db=await database();try{
    const actions=Array.from({length:8},(_,i)=>({...preparation(),key:`prep:${i}`}));
    assert.equal((await run(db,actions)).length,8);assert.equal((await run(db,actions)).length,8);
    assert.equal((await db.query('select count(*)::int count from local_preparations')).rows[0].count,1);
    assert.equal((await db.query(`select cash_balance from team_seasons where id='${team.team_season_id}'`)).rows[0].cash_balance,'500000');
  }finally{await db.close();}
});

test('one-day talented preparer is matched before and after the native call without being charged twice',async()=>{
  const db=await database();try{
    const short={...recon(),args:{...recon().args,p_preparer_contract_id:id(800)}};
    assert.equal((await run(db,[short]))[0].status,'applied');assert.equal((await run(db,[short]))[0].status,'already_applied');
    const mission=(await db.query('select start_day_number,end_day_number from stage_reconnaissances')).rows[0];
    assert.equal(mission.start_day_number,9);assert.equal(mission.end_day_number,9);
    assert.equal((await db.query("select count(*)::int count from local_native_calls where name='recon'")).rows[0].count,1);
    assert.equal((await db.query(`select cash_balance from team_seasons where id='${team.team_season_id}'`)).rows[0].cash_balance,'498000');
  }finally{await db.close();}
});

test('a Christmas second reconnaissance target is recognized through the target view without a second charge',async()=>{
  const db=await database();try{
    await run(db,[recon()]);
    const secondStage=id(6);
    await db.exec(`insert into stages values('${secondStage}','${race}');insert into local_extra_reconnaissance_targets select id,'${secondStage}' from stage_reconnaissances`);
    const extra={...recon(),args:{...recon().args,p_stage_id:secondStage}};
    assert.equal((await run(db,[extra]))[0].status,'already_applied');
    assert.equal((await db.query("select count(*)::int count from local_native_calls where name='recon'")).rows[0].count,1);
    assert.equal((await db.query(`select cash_balance from team_seasons where id='${team.team_season_id}'`)).rows[0].cash_balance,'498000');
  }finally{await db.close();}
});
