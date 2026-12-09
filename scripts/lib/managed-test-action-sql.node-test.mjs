import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from 'file:///C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js';
import {compileManagedTestBatchSql} from './managed-test-action-sql.mjs';
import {buildManagedTestCorrectionExecution} from '../prepare-managed-test-correction-execution.mjs';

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
const individualWithdrawal=()=>action('withdraw_current_team_national_championship_rider',{p_race_edition_id:race,p_rider_id:riders[0]},{max_cash_cost:0});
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
  assert.throws(()=>compile([{...individualWithdrawal(),max_cash_cost:1}]),/must be free/);
  assert.throws(()=>compile([{...individualWithdrawal(),args:{...individualWithdrawal().args,p_rider_id:"';delete"}}]),/UUID/);
});

test('final-roster replay guards are confined to free removal-only optimistic deltas with valid roles',()=>{
  const release=action('update_current_team_race_roster_with_roles',{p_race_edition_id:race,p_roster:[roster[0]],p_expected_roster:roster},
    {max_cash_cost:0,skip_if_final_roster:[roster[0],{riderId:id(6),role:'domestique'}]});
  assert.match(compile([release]),/already_completed/);
  assert.throws(()=>compile([{...register(),skip_if_final_roster:roster}]),/only permitted for an optimistic roster update/);
  assert.throws(()=>compile([{...release,max_cash_cost:1}]),/must be free/);
  assert.throws(()=>compile([{...release,args:{...release.args,p_roster:[{...roster[0],role:'sprinter'}]}}]),/preserve every retained role/);
  assert.throws(()=>compile([{...release,skip_if_final_roster:[roster[0],roster[0]]}]),/Duplicate rider/);
  assert.throws(()=>compile([{...register(),skip_if_reviewed_rosters:[roster]}]),/require a final-roster guard/);
  assert.throws(()=>compile([{...release,skip_if_reviewed_rosters:[[roster[0],roster[0]]]}]),/Duplicate rider/);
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

async function nationalChampionshipDatabase(){
  const db=await database();
  const source=readFileSync(new URL('../../supabase/migrations/20261009180000_clear_stale_national_championship_rosters.sql',import.meta.url),'utf8');
  const native=source.match(/create or replace function public\.withdraw_current_team_national_championship_rider\([\s\S]*?\n\$\$;/)?.[0];assert.ok(native);
  await db.exec(`alter table seasons add column game_year integer default 6;alter table team_seasons add column status text default 'active';
    alter table race_editions add column race_id uuid;alter table race_editions add column status text default 'registration_open';
    alter table stages add column stage_number integer default 1;alter table stages add column departure_at timestamptz default now()+interval '3 days';
    create table races(id uuid primary key,country_id uuid,competition_type text);
    create table riders(id uuid primary key,status text,country_id uuid);
    create table rider_contracts(team_id uuid,rider_id uuid,status text,start_season_id uuid,end_season_id uuid);
    create table national_championship_rider_preferences(race_edition_id uuid,rider_id uuid,team_season_id uuid,is_selected boolean,updated_at timestamptz,primary key(race_edition_id,rider_id));
    create table national_championship_rider_withdrawals(race_edition_id uuid,rider_id uuid,team_season_id uuid,withdrawn_at timestamptz,primary key(race_edition_id,rider_id));
    insert into races values('${id(40)}','${id(50)}','national_time_trial'),('${id(41)}','${id(50)}','national_road');
    update race_editions set race_id='${id(40)}' where id='${race}';
    insert into race_editions(id,season_id,race_id) values('${id(42)}','${seasonId}','${id(41)}');
    insert into stages(id,race_edition_id) values('${id(43)}','${id(42)}');
    ${riders.map(riderId=>`insert into riders values('${riderId}','active','${id(50)}');insert into rider_contracts values('${team.team_id}','${riderId}','active','${seasonId}','${seasonId}');`).join('\n')}
    ${native}`);
  await run(db,[register(),{...register(),key:'cn-road-registration',args:{...register().args,p_race_edition_id:id(42)}}]);
  return db;
}

test('individual national championship withdrawal persists the native opt-out and preserves road and other riders',async()=>{
  const db=await nationalChampionshipDatabase();try{
    assert.equal((await run(db,[individualWithdrawal()]))[0].status,'applied');
    const preference=(await db.query('select * from national_championship_rider_preferences')).rows;assert.equal(preference.length,1);assert.equal(preference[0].is_selected,false);
    assert.equal(preference[0].race_edition_id,race);assert.equal(preference[0].rider_id,riders[0]);assert.equal(preference[0].team_season_id,team.team_season_id);
    assert.equal((await db.query('select count(*)::integer count from national_championship_rider_withdrawals')).rows[0].count,1);
    const active=(await db.query("select reg.race_edition_id,rr.rider_id from race_rosters rr join race_registrations reg on reg.id=rr.race_registration_id where rr.status in('selected','confirmed')")).rows;
    assert.equal(active.filter(row=>row.race_edition_id===race).length,1);assert.equal(active.find(row=>row.race_edition_id===race).rider_id,riders[1]);
    assert.equal(active.filter(row=>row.race_edition_id===id(42)).length,2);
    await db.exec("update national_championship_rider_preferences set updated_at='2000-01-01';update national_championship_rider_withdrawals set withdrawn_at='2000-01-01'");
    assert.equal((await run(db,[individualWithdrawal()]))[0].status,'already_applied');
    assert.equal((await db.query('select extract(year from updated_at)::integer as stored_year from national_championship_rider_preferences')).rows[0].stored_year,2000);
    assert.equal((await db.query(`select cash_balance from team_seasons where id='${team.team_season_id}'`)).rows[0].cash_balance,'500000');
  }finally{await db.close();}
});

test('individual national championship withdrawal blocks foreign riders, ordinary races and departed championships',async()=>{
  const db=await nationalChampionshipDatabase();try{
    const foreign={...individualWithdrawal(),args:{...individualWithdrawal().args,p_rider_id:id(999)}};
    await rejected(db,compile([foreign]),/outside the current owned roster/);
    await db.exec(`update races set competition_type='standard' where id='${id(40)}'`);
    await rejected(db,compile([individualWithdrawal()]),/not a national championship/);
    await db.exec(`update races set competition_type='national_time_trial' where id='${id(40)}';update stages set departure_at=now()-interval '1 second' where id='${stage}'`);
    await rejected(db,compile([individualWithdrawal()]),/championnat a déjà débuté/);
    assert.equal((await db.query('select count(*)::integer count from national_championship_rider_preferences')).rows[0].count,0);
  }finally{await db.close();}
});

test('incomplete individual national championship withdrawal is rejected and rolled back by postconditions',async()=>{
  const db=await nationalChampionshipDatabase();try{
    await db.exec(`create or replace function public.withdraw_current_team_national_championship_rider(p_race_edition_id uuid,p_rider_id uuid) returns void language plpgsql as $$
      begin update race_rosters rr set status='withdrawn' from race_registrations reg where reg.id=rr.race_registration_id and reg.race_edition_id=p_race_edition_id and rr.rider_id=p_rider_id;end $$;`);
    await rejected(db,compile([individualWithdrawal()]),/not persisted completely/);
    assert.equal((await db.query("select count(*)::integer count from race_rosters where status in('selected','confirmed')")).rows[0].count,4);
    assert.equal((await db.query('select count(*)::integer count from national_championship_rider_withdrawals')).rows[0].count,0);
  }finally{await db.close();}
});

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

test('committed surplus release, partial replay and completed replay use native optimistic guards and never restore the temporary roster',async()=>{
  const db=await database();try{
    const initial=[...roster,{riderId:id(7),role:'domestique'}],interim=[initial[0],initial[2]],final=[...interim,{riderId:id(6),role:'domestique'}];
    await run(db,[{...register(),args:{...register().args,p_roster:initial}}]);
    // The local native stand-in enforces the same category minimum before
    // mutating anything; all actual changes still pass its optimistic guard.
    const native=(await db.query("select pg_get_functiondef('public.update_current_team_race_roster_with_roles(uuid,jsonb,jsonb)'::regprocedure) definition")).rows[0].definition;
    await db.exec(native.replace('select r.id into reg',"if jsonb_array_length(p_roster)<2 then raise exception 'native roster minimum';end if; select r.id into reg"));
    const release=action('update_current_team_race_roster_with_roles',{p_race_edition_id:race,p_roster:interim,p_expected_roster:initial},{key:'release:cycle',max_cash_cost:0,skip_if_final_roster:final});
    const finish=action('update_current_team_race_roster_with_roles',{p_race_edition_id:race,p_roster:final,p_expected_roster:interim},{key:'final:cycle',max_cash_cost:0});
    await rejected(db,compile([{...release,args:{...release.args,p_roster:[initial[0]]}}]),/native roster minimum/);
    assert.equal((await db.query('select count(*)::int count from race_rosters')).rows[0].count,3,'The native minimum rejection rolls back the release');
    assert.equal((await run(db,[release]))[0].status,'applied');
    assert.equal((await run(db,[release]))[0].status,'already_applied','A crash after the release must resume from the exact interim roster');
    assert.equal((await db.query('select count(*)::int count from race_rosters')).rows[0].count,2);
    assert.equal((await run(db,[finish]))[0].status,'applied');
    assert.equal((await run(db,[release]))[0].status,'already_completed','A final roster must never be replaced with its interim roster on replay');
    assert.equal((await run(db,[finish]))[0].status,'already_applied');
    const actual=(await db.query('select rider_id,race_role from race_rosters order by rider_id')).rows.map(row=>({riderId:row.rider_id,role:row.race_role}));
    assert.deepEqual(actual,[...final].sort((a,b)=>a.riderId.localeCompare(b.riderId)));
    assert.equal((await db.query('select count(*)::int count from local_native_calls')).rows[0].count,3,'Only registration, release and final update invoke native gameplay');
    assert.equal((await db.query(`select cash_balance from team_seasons where id='${team.team_season_id}'`)).rows[0].cash_balance,'500000');
    await db.exec(`update race_rosters set race_role='free_agent' where rider_id='${id(6)}'`);
    await rejected(db,compile([release]),/native optimistic concurrency guard/);
    assert.equal((await db.query(`select race_role from race_rosters where rider_id='${id(6)}'`)).rows[0].race_role,'free_agent');
    await db.exec(`update sporting_directors set status='inactive' where id='${team.director_id}'`);
    await rejected(db,compile([release]),/identity or active season changed/);
  }finally{await db.close();}
});

test('a same-slot reciprocal exchange passes native conflict checks only after the reviewed surplus release and remains replayable',async()=>{
  const db=await database();try{
    const secondRace=id(20),oldA=[...roster,{riderId:id(7),role:'domestique'}],oldB=[{riderId:id(8),role:'domestique'},{riderId:id(9),role:'leader'},{riderId:id(10),role:'domestique'}];
    const finalA=[oldA[0],oldB[0],oldA[2]],finalB=[oldA[1],oldB[1],oldB[2]];
    await db.exec(`insert into race_editions values('${secondRace}','${seasonId}');
      create table local_stage_slots(race_edition_id uuid,slot text);insert into local_stage_slots values('${race}','7:early'),('${secondRace}','7:early');`);
    await run(db,[{...register(),key:'seed:race-a',args:{...register().args,p_roster:oldA}},
      {...register(),key:'seed:race-b',args:{...register().args,p_race_edition_id:secondRace,p_roster:oldB}}]);
    const native=(await db.query("select pg_get_functiondef('public.update_current_team_race_roster_with_roles(uuid,jsonb,jsonb)'::regprocedure) definition")).rows[0].definition;
    await db.exec(native.replace('delete from race_rosters',`if jsonb_array_length(p_roster)<2 then raise exception 'native minimum';end if;
      if exists(select 1 from jsonb_array_elements(p_roster) wanted
        join race_rosters rr on rr.rider_id=(wanted->>'riderId')::uuid and rr.status in('selected','confirmed')
        join race_registrations other on other.id=rr.race_registration_id and other.status='accepted' and other.id<>reg
        join local_stage_slots other_slot on other_slot.race_edition_id=other.race_edition_id
        join local_stage_slots target_slot on target_slot.race_edition_id=p_race_edition_id and target_slot.slot=other_slot.slot)
      then raise exception 'native half-day conflict';end if; delete from race_rosters`));
    const contexts=identities.map((row,index)=>({...row,season_id:seasonId,current_day_number:6,bot_key:`account${index}`}));
    const calendar=[race,secondRace].map((edition,index)=>({id:edition,competition_type:'standard',category:'continental',race_format:'one_day',
      status:'registration_open',registration_policy:'open',registration_closes_at:'2026-12-10T00:00:00Z',withdrawal_closes_at:'2026-12-10T01:00:00Z',minimum_roster_size:2,maximum_roster_size:3,
      stages:[{id:id(30+index),day:7,slot:'early',status:'planned',stage_type:'road',departure_at:'2026-12-10T13:00:00Z'}]}));
    const actual=(await db.query('select * from race_registrations order by race_edition_id')).rows.map(reg=>({...reg,team_id:team.team_id,roles:reg.race_edition_id===race?oldA:oldB,rider_ids:(reg.race_edition_id===race?oldA:oldB).map(row=>row.riderId)}));
    const snapshot={now:'2026-12-09T10:00:00Z',context:contexts,calendar,riders:[...oldA,...oldB].map(row=>({id:row.riderId,team_id:team.team_id,status:'active'})),registrations:actual};
    const correctionPlan={season_id:seasonId,current_day:6,registrations:[],roster_updates:actual.map(reg=>({key:`cycle:${reg.race_edition_id}`,team_id:team.team_id,race_edition_id:reg.race_edition_id,
      expected_roles:reg.roles,roles:reg.race_edition_id===race?finalA:finalB})),preparation_targets:actual.map(reg=>({team_id:team.team_id,race_edition_id:reg.race_edition_id,leader_rider_id:reg.roles.find(row=>row.role==='leader').riderId}))};
    const built=buildManagedTestCorrectionExecution({identities:contexts,snapshot,correctionPlan}),actions=built.execution.teams[0].actions;
    assert.equal(built.summary.temporary_releases,1);assert.equal(actions.length,3);
    await rejected(db,compile([action('update_current_team_race_roster_with_roles',{p_race_edition_id:race,p_roster:finalA,p_expected_roster:oldA})]),/native half-day conflict/);
    assert.deepEqual((await run(db,actions)).map(row=>row.status),['applied','applied','applied']);
    const replay=await run(db,actions);assert.equal(replay.find(row=>row.action_key===actions[0].key).status,'already_completed');
    assert.ok(replay.filter(row=>row.action_key!==actions[0].key).every(row=>row.status==='already_applied'));
    assert.equal((await db.query('select count(*)::int count from local_native_calls')).rows[0].count,5);
    assert.equal((await db.query('select count(*)::int count from race_rosters')).rows[0].count,6);
  }finally{await db.close();}
});

test('multiple committed native interim states replay safely from the exact latest reviewed state and from final completion',async()=>{
  const db=await database();try{
    const initial=[...roster,{riderId:id(7),role:'domestique'},{riderId:id(9),role:'domestique'}];
    const first=[initial[0],initial[2],initial[3]],second=[initial[0],initial[3],{riderId:id(6),role:'domestique'}];
    const final=[initial[0],{riderId:id(6),role:'domestique'},{riderId:id(8),role:'domestique'}];
    await run(db,[{...register(),args:{...register().args,p_roster:initial}}]);
    const firstAction=action('update_current_team_race_roster_with_roles',{p_race_edition_id:race,p_roster:first,p_expected_roster:initial},
      {key:'phase:1',max_cash_cost:0,skip_if_final_roster:final,skip_if_reviewed_rosters:[second]});
    const secondAction=action('update_current_team_race_roster_with_roles',{p_race_edition_id:race,p_roster:second,p_expected_roster:first},{key:'phase:2',max_cash_cost:0,skip_if_final_roster:final});
    const lastAction=action('update_current_team_race_roster_with_roles',{p_race_edition_id:race,p_roster:final,p_expected_roster:second},{key:'phase:3',max_cash_cost:0});
    assert.equal((await run(db,[firstAction]))[0].status,'applied');assert.equal((await run(db,[secondAction]))[0].status,'applied');
    const resume=await run(db,[firstAction,secondAction,lastAction]);
    assert.equal(resume.find(row=>row.action_key==='phase:1').status,'already_completed');
    assert.equal(resume.find(row=>row.action_key==='phase:2').status,'already_applied');assert.equal(resume.find(row=>row.action_key==='phase:3').status,'applied');
    const finished=await run(db,[firstAction,secondAction,lastAction]);assert.equal(finished.filter(row=>row.status==='already_completed').length,2);
    assert.equal((await db.query('select count(*)::int count from local_native_calls')).rows[0].count,4);
    await db.exec(`update race_rosters set race_role='free_agent' where rider_id='${id(8)}'`);
    await rejected(db,compile([firstAction]),/native optimistic concurrency guard/);
    assert.equal((await db.query(`select race_role from race_rosters where rider_id='${id(8)}'`)).rows[0].race_role,'free_agent');
    // A real temporary helper remains a normal authenticated native update.
    const bufferInitial=final,buffer=[initial[0],{riderId:id(6),role:'domestique'},{riderId:id(99),role:'domestique'}],bufferFinal=[...final.slice(0,2),{riderId:id(100),role:'domestique'}];
    await db.exec(`update race_rosters set race_role='domestique' where rider_id='${id(8)}'`);
    const bufferAction=action('update_current_team_race_roster_with_roles',{p_race_edition_id:race,p_roster:buffer,p_expected_roster:bufferInitial},
      {key:'buffer:1',max_cash_cost:0,skip_if_final_roster:bufferFinal});
    assert.equal((await run(db,[bufferAction]))[0].status,'applied');
    assert.equal((await run(db,[action('update_current_team_race_roster_with_roles',{p_race_edition_id:race,p_roster:bufferFinal,p_expected_roster:buffer},{key:'buffer:2'})]))[0].status,'applied');
    assert.equal((await run(db,[bufferAction]))[0].status,'already_completed');
    assert.equal((await db.query(`select count(*)::int count from race_rosters where rider_id='${id(99)}'`)).rows[0].count,0);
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
