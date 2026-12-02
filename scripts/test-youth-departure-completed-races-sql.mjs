// Real departure and bulk RPCs in isolated PostgreSQL; never connects to production.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const {PGlite}=await import(pathToFileURL(process.argv[2]??'C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js').href);
const db=new PGlite();
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
let checks=0;
const check=(actual,expected,label)=>{assert.deepEqual(actual,expected,label);checks++;};
const scalar=async(sql,params=[])=>Object.values((await db.query(sql,params)).rows[0])[0];
const count=async(table,where='true')=>Number(await scalar(`select count(*) from ${table} where ${where}`));
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const oldMigration=read('supabase/migrations/20260905090000_defer_youth_dismissals_until_season_end.sql');
const originalFunction=process.argv[3]
 ? readFileSync(process.argv[3],'utf8').trim().replace(/;?$/,';')
 : oldMigration.match(/create or replace function public\.dismiss_current_team_youth_rider\([\s\S]+?\n\$\$;/)?.[0];
assert.ok(originalFunction,'Original complete departure function missing');
const migration=read('supabase/migrations/20261202110000_fix_youth_departure_completed_races.sql');
const depart=async(n=20)=>scalar('select public.dismiss_current_team_youth_rider($1)',[id(n)]);
const bulk=async(values)=>scalar('select public.dismiss_current_team_youth_riders_bulk($1::uuid[])',[values.map(id)]);
const rejects=async(fn,pattern)=>{await assert.rejects(fn,pattern);checks++;};
async function fixture(){
 await db.exec(`truncate public.development_race_results,public.development_race_registration_riders,
 public.development_race_registrations,public.development_race_editions,public.development_team_roster,
 public.youth_academy_training_attempts,public.team_finance_transactions,public.youth_academy_riders;
 select set_config('request.jwt.claim.sub','${id(2)}',false);
 insert into public.youth_academy_riders(id,team_id,first_name,last_name,status,promotion_game_year,pending_training_mode)
 values('${id(20)}','${id(10)}','First','Junior','active',6,'manual'),
 ('${id(21)}','${id(10)}','Second','Junior','recruited',6,'automatic'),
 ('${id(22)}','${id(11)}','Foreign','Junior','active',6,'manual');
 insert into public.development_team_roster values('${id(30)}','${id(20)}'),('${id(30)}','${id(21)}');
 insert into public.youth_academy_training_attempts values('${id(80)}','${id(20)}','started'),('${id(81)}','${id(20)}','completed'),('${id(82)}','${id(21)}','started');
 insert into public.team_finance_transactions values('${id(90)}','${id(12)}','pending','youth-tuition:${id(20)}:${id(3)}:28',100),
 ('${id(91)}','${id(12)}','posted','youth-tuition:${id(20)}:${id(3)}:25',100),
 ('${id(92)}','${id(12)}','pending','other-cost',500),
 ('${id(93)}','${id(12)}','pending','youth-tuition:${id(21)}:${id(3)}:28',100),
 ('${id(94)}','${id(12)}','pending','youth-tuition:${id(20)}:${id(4)}:28',100);`);
}
async function registration(n,{status='planned',registrationStatus='registered',season=3,start=7,end=start,format='one_day',minimum=1,riders=[20,21],general=[],stage=[]}={}){
 await db.query('insert into public.development_race_editions values($1,$2,$3,$4,$5,$6,$7)',[id(n),id(season),start,end,status,format,minimum]);
 await db.query('insert into public.development_race_registrations(id,development_team_id,race_edition_id,status) values($1,$2,$3,$4)',[id(n+100),id(30),id(n),registrationStatus]);
 for(const rider of riders)await db.query('insert into public.development_race_registration_riders values($1,$2)',[id(n+100),id(rider)]);
 for(const [scope,values] of [['general',general],['stage',stage]])for(const rider of values)await db.query('insert into public.development_race_results(race_edition_id,academy_rider_id,result_scope) values($1,$2,$3)',[id(n),id(rider),scope]);
}
async function history(){return (await db.query(`select 'registration' kind,id::text key,status value from public.development_race_registrations order by id`)).rows;}
async function selected(){return (await db.query('select registration_id,academy_rider_id from public.development_race_registration_riders order by registration_id,academy_rider_id')).rows;}
async function resultRows(){return (await db.query('select * from public.development_race_results order by race_edition_id,academy_rider_id,result_scope')).rows;}
try{
 await db.exec(`create role anon;create role authenticated;create schema auth;
 create function auth.uid()returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create function public.settle_current_team_finances()returns void language sql as $$select$$;
 create table public.sporting_directors(id uuid primary key,auth_user_id uuid,status text);
 create table public.team_manager_assignments(sporting_director_id uuid,team_id uuid,role text,status text);
 create table public.seasons(id uuid primary key,status text,game_year int,current_day_number int);
 create table public.team_seasons(id uuid primary key,team_id uuid,season_id uuid);
 create table public.youth_academy_riders(id uuid primary key,team_id uuid,first_name text,last_name text,status text,promotion_game_year int,promoted_rider_id uuid,pending_training_mode text,pending_training_mode_after_season_id uuid,pending_training_mode_after_day_number int,updated_at timestamptz);
 create table public.development_teams(id uuid primary key,team_id uuid,season_id uuid,status text);
 create table public.development_race_editions(id uuid primary key,season_id uuid,start_day_number int,end_day_number int,status text,race_format text,selection_minimum int);
 create table public.development_race_registrations(id uuid primary key,development_team_id uuid,race_edition_id uuid references public.development_race_editions,status text,updated_at timestamptz,unique(development_team_id,race_edition_id));
 create table public.development_race_registration_riders(registration_id uuid references public.development_race_registrations,academy_rider_id uuid references public.youth_academy_riders,primary key(registration_id,academy_rider_id));
 create index on public.development_race_registration_riders(academy_rider_id);
 create table public.development_race_results(race_edition_id uuid references public.development_race_editions,academy_rider_id uuid references public.youth_academy_riders,result_scope text,primary key(race_edition_id,academy_rider_id,result_scope));
 create table public.development_team_roster(development_team_id uuid,academy_rider_id uuid,primary key(development_team_id,academy_rider_id));
 create table public.youth_academy_training_attempts(id uuid primary key,academy_rider_id uuid,status text);
 create table public.team_finance_transactions(id uuid primary key,team_season_id uuid,status text,source_reference text,amount int);
 insert into public.sporting_directors values('${id(1)}','${id(2)}','active');
 insert into public.team_manager_assignments values('${id(1)}','${id(10)}','general_manager','active');
 insert into public.seasons values('${id(3)}','active',6,26),('${id(4)}','completed',5,28);
 insert into public.team_seasons values('${id(12)}','${id(10)}','${id(3)}');
 insert into public.development_teams values('${id(30)}','${id(10)}','${id(3)}','active');`);
 await db.exec(originalFunction);
 await db.exec('revoke all on function public.dismiss_current_team_youth_rider(uuid) from public,anon;grant execute on function public.dismiss_current_team_youth_rider(uuid) to authenticated;');
 await db.exec(read('supabase/migrations/20260914103000_bulk_youth_academy_dismissals.sql'));
 await fixture();await registration(40,{status:'completed',general:[20,21]});
 await rejects(()=>depart(),/déjà commencée/);
 console.log('PASS reproduces completed-championship false block using the original RPC');
 await db.exec(migration);
 for(const name of ['dismiss_current_team_youth_rider(uuid)','dismiss_current_team_youth_riders_bulk(uuid[])']){
  check(await scalar('select has_function_privilege($1,$2,$3)',['anon','public.'+name,'execute']),false,'anonymous access denied');
  check(await scalar('select has_function_privilege($1,$2,$3)',['authenticated','public.'+name,'execute']),true,'authenticated access retained');
 }
 const definition=await scalar("select pg_get_functiondef('public.dismiss_current_team_youth_rider(uuid)'::regprocedure)");
 await db.exec(migration);check(await scalar("select pg_get_functiondef('public.dismiss_current_team_youth_rider(uuid)'::regprocedure)"),definition,'idempotent patch');
 const oldSelection=await selected(),oldResults=await resultRows(),oldHistory=await history();
 const release=await depart();
 check(release.releaseScheduled,true);check(release.releaseGameYear,7);check(release.freeAgent,false);check(release.tuitionCost,0);
 check(await scalar('select status from public.youth_academy_riders where id=$1',[id(20)]),'release_pending');
 check(await selected(),oldSelection,'completed selection preserved');check(await resultRows(),oldResults,'published results unchanged');check(await history(),oldHistory,'historic registration unchanged');
 check(await count('public.development_team_roster',`academy_rider_id='${id(20)}'`),0);
 check(await scalar('select status from public.youth_academy_training_attempts where id=$1',[id(80)]),'expired');
 check(await scalar('select status from public.youth_academy_training_attempts where id=$1',[id(81)]),'completed');
 check(await scalar('select status from public.team_finance_transactions where id=$1',[id(90)]),'cancelled');
 for(const n of [91,92,94])check(await scalar('select status from public.team_finance_transactions where id=$1',[id(n)]),n===91?'posted':'pending');
 check(await scalar('select sum(amount) from public.team_finance_transactions'),900);
 console.log('PASS departure retains historical selections and free next-season financial behavior');

 for(const scenario of [
  {label:'completed without personal result',status:'completed'},
  {label:'cancelled',status:'cancelled'},
  {label:'one-day final published',general:[20]},
  {label:'stage-race final published',format:'stage_race',start:24,end:26,general:[20]},
  {label:'different season stale registration',season:4},
  {label:'withdrawn registration',registrationStatus:'withdrawn'},
  {label:'completed registration',registrationStatus:'completed'},
 ]){
  await fixture();await registration(40,scenario);const selections=await selected(),results=await resultRows(),registrations=await history();
  await depart();check(await selected(),selections,scenario.label+' selection');check(await resultRows(),results,scenario.label+' result');check(await history(),registrations,scenario.label+' registration');
 }
 console.log('PASS completed/cancelled/result-published/foreign-season registrations do not falsely block');

 for(const scenario of [
  {label:'one-day before publication'},
  {label:'race day before publication',start:26},
  {label:'only stage result',format:'stage_race',start:24,end:26,stage:[20]},
  {label:'only another rider final result',general:[21]},
  {label:'ongoing tour even with provisional general',format:'stage_race',start:24,end:27,general:[20]},
 ]){
  await fixture();await registration(40,scenario);const selections=await selected(),results=await resultRows();
  await rejects(()=>depart(),/déjà commencée/);
  check(await scalar('select status from public.youth_academy_riders where id=$1',[id(20)]),'active',scenario.label);
  check(await selected(),selections);check(await resultRows(),results);
  check(await scalar('select status from public.team_finance_transactions where id=$1',[id(90)]),'pending');
 }
 console.log('PASS genuine in-progress one-day and stage races retain the business lock without writes');

 await fixture();await registration(40,{status:'completed',minimum:3,general:[20,21]});
 await registration(41,{status:'cancelled',start:28,minimum:3});await registration(42,{season:4,start:28,minimum:3});
 await registration(43,{general:[20],minimum:3});await registration(44,{status:'completed',start:28,minimum:3});
 const selections=await selected(),results=await resultRows(),registrations=await history();
 await registration(45,{start:27,minimum:1});await registration(46,{start:28,minimum:2});
 const future=await depart();check(future.withdrawnRegistrationCount,1);
 check((await selected()).filter(row=>Number.parseInt(row.registration_id.slice(-12),10)<145),selections,'all nonfuture histories unchanged');
 check(await resultRows(),results);
 check((await history()).filter(row=>Number.parseInt(row.key.slice(-12),10)<145),registrations);
 check(await scalar('select status from public.development_race_registrations where id=$1',[id(145)]),'registered');
 check(await count('public.development_race_registration_riders',`registration_id='${id(145)}'`),1);
 check(await scalar('select status from public.development_race_registrations where id=$1',[id(146)]),'withdrawn');
 check(await count('public.development_race_registration_riders',`registration_id='${id(146)}'`),0);
 console.log('PASS only future planned registrations lose selections or are withdrawn below minimum');

 await fixture();await registration(40,{status:'completed',general:[20,21]});
 const bulkHistory=await history(),bulkResults=await resultRows(),bulkSelections=await selected();
 const released=await bulk([20,21]);check(released.dismissedCount,2);check(released.releases.length,2);
 check(await count('public.youth_academy_riders',"status='release_pending'"),2);check(await history(),bulkHistory);check(await resultRows(),bulkResults);check(await selected(),bulkSelections);
 console.log('PASS bulk departure works for multiple juniors after completed championships');

 await fixture();await registration(40,{status:'completed',general:[20,21]});await registration(41,{start:25,end:27,format:'stage_race',riders:[21]});
 const beforeBulk=await selected();await rejects(()=>bulk([20,21]),/déjà commencée/);
 check(await count('public.youth_academy_riders',"status='release_pending'"),0);
 check(await scalar('select status from public.youth_academy_riders where id=$1',[id(20)]),'active');
 check(await selected(),beforeBulk);check(await count('public.development_team_roster'),2);
 check(await scalar('select status from public.youth_academy_training_attempts where id=$1',[id(80)]),'started');
 check(await scalar('select status from public.team_finance_transactions where id=$1',[id(90)]),'pending');
 console.log('PASS a genuine blocker rolls back every earlier departure in the bulk transaction');

 await fixture();await rejects(()=>depart(22),/ne fait plus partie/);await rejects(()=>scalar('select public.dismiss_current_team_youth_rider(null)'),/obligatoire/);
 await db.exec("select set_config('request.jwt.claim.sub','',false)");await rejects(()=>depart(),/authentifié/);
 await fixture();await rejects(()=>bulk([20,20]),/une fois/);await rejects(()=>bulk([]),/1 et 20/);
 await depart();await rejects(()=>depart(),/ne fait plus partie/);
 check(await count('public.youth_academy_riders',`id='${id(22)}' and status='active'`),1);
 console.log('PASS authentication, ownership, bulk shape and existing-state guards remain enforced');

 // Schema drift must fail closed instead of silently replacing an unrelated block.
 await db.exec(originalFunction.replace('edition.start_day_number <= v_context.day_number','edition.start_day_number < v_context.day_number'));
 await rejects(()=>db.exec(migration),/Unexpected junior departure guards/);await db.exec('rollback');
 console.log('PASS unexpected live function drift cancels the migration');
 console.log(JSON.stringify({isolatedPostgresChecks:checks,capturedLiveDefinition:Boolean(process.argv[3]),productionAccess:false,syntheticFixturesOnly:true}));
}finally{await db.close();}
