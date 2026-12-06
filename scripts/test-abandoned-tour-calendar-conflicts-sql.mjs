// Isolated PostgreSQL fixtures only. No Supabase connection or credentials.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const {PGlite}=await import(pathToFileURL(process.argv[2]??'C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js').href);
const db=new PGlite();
const read=file=>readFileSync(new URL(`../${file}`,import.meta.url),'utf8');
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const scalar=async(sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
let checks=0;
const check=(actual,expected,label)=>{assert.deepEqual(actual,expected,label);checks++;};
const denied=async(fn,pattern)=>{await assert.rejects(fn,pattern);checks++;};
const migration=read('supabase/migrations/20261206100000_release_abandoned_tour_calendar_conflicts.sql');
const baseline=JSON.parse(read('scripts/fixtures/roster-health-recovery-baseline-20261106.json'));
const actualFunction=(file,name)=>{
  const definition=read(file).match(new RegExp(`create(?: or replace)? function public\\.${name}\\([\\s\\S]*?\\$\\$;`,'i'))?.[0];
  assert.ok(definition,`Missing real function ${name}`);
  return definition;
};
const signatures=[
  'public.get_current_team_race_roster_options_before_reconnaissance(uuid)',
  'public.get_current_team_race_roster_options_before_current_form(uuid)',
  'public.save_current_team_race_roster(uuid,uuid[])',
  'public.complete_current_team_underfilled_race_roster(uuid,jsonb)',
  'public.enforce_pending_race_roster_conflicts()',
  'public.get_registration_season_race_days(uuid,uuid[])',
];
const definitions=()=>Promise.all(signatures.map(signature=>scalar('select pg_get_functiondef($1::regprocedure)',[signature])));
const functionContracts=async()=> (await db.query('select oid::regprocedure::text as signature,prosecdef,provolatile,proconfig,proacl from pg_proc where oid=any($1::regprocedure[]) order by oid',[signatures])).rows;
const dataSnapshot=async()=>{
  const snapshot={};
  for(const [table,order] of [['race_rosters','id'],['race_registrations','id'],['stage_results','stage_id,race_roster_id'],['stage_rider_unavailabilities','stage_id,rider_id'],['rider_season_ratings','rider_id,season_id'],['riders','id'],['rider_injuries','rider_id']]){
    snapshot[table]=(await db.query(`select to_jsonb(row) as data from public.${table} as row order by ${order}`)).rows;
  }
  return snapshot;
};
const save=()=>scalar('select registered_rider_count from public.save_current_team_race_roster($1,$2::uuid[])',[id(60),[id(30)]]);
const complete=()=>scalar('select registered_rider_count from public.complete_current_team_underfilled_race_roster($1,$2::jsonb)',[id(60),JSON.stringify([{riderId:id(30),role:'auto'}])]);
const addUnderfilled=()=>db.exec(`insert into public.race_registrations(id,race_edition_id,team_season_id,status) values('${id(82)}','${id(60)}','${id(21)}','accepted');`);
const option=async()=> (await db.query('select is_available,unavailability_type,conflicting_race_name from public.get_current_team_race_roster_options_before_current_form($1) where rider_id=$2',[id(60),id(30)])).rows[0];
const projected=()=>scalar('select projected_season_race_days from public.get_registration_season_race_days($1,$2::uuid[])',[id(1),[id(30)]]);
const reset=async(status='accepted')=>{
  await db.exec(`truncate public.stage_results,public.stage_rider_unavailabilities,public.race_rosters,public.race_registrations,public.rider_injuries;
    update public.stages set season_day_id='${id(67)}',day_slot='early' where id='${id(70)}';
    insert into public.race_registrations(id,race_edition_id,team_season_id,status) values('${id(80)}','${id(61)}','${id(21)}','${status}');
    insert into public.race_rosters(id,race_registration_id,rider_id,status) values('${id(100)}','${id(80)}','${id(30)}','confirmed');
  `);
};
const result=async(status='did_not_finish',stage=71,roster=100)=>db.query('insert into public.stage_results values($1,$2,$3)',[id(stage),id(roster),status]);
const ledger=async(status='did_not_start',stage=74)=>db.query('insert into public.stage_rider_unavailabilities(stage_id,rider_id,race_edition_id,reason,result_status) values($1,$2,$3,$4,$5)',[id(stage),id(30),id(61),status==='finished'?'injury':status,status]);

try{
  // Reuse the committed real-registration fixture schema, not its execution.
  // Expand only numeric UUID markers; never evaluate JavaScript from a fixture.
  let setup=read('scripts/test-roster-actual-injury-recovery-sql-20261106.mjs').match(/await db\.exec\(`(create role anon;[\s\S]*?)`\);/)?.[1];
  assert.ok(setup);
  setup=setup.replace(/\$\{id\((\d+)\)\}/g,(_,n)=>id(Number(n)));
  assert.ok(!setup.includes('${'));
  await db.exec(setup);
  await db.exec(`
    create role service_role;
    alter table public.seasons add column current_day_number integer default 3;
    alter table public.season_days add column season_id uuid default '${id(1)}';
    alter table public.riders add column avatar_profile_key text default 'western_europe',add column avatar_seed bigint default 1,add column career_race_days integer default 33;
    alter table public.races add column slug text default 'test-race';
    alter table public.rider_form_camps add column id uuid default gen_random_uuid();
    alter table public.rider_injuries add column id uuid default gen_random_uuid(),add column diagnosis_code text default 'abrasions';
    alter table public.race_rosters add column race_role text default 'auto';
    alter table public.race_rosters add column withdrawn_by_injury_id uuid;
    alter table public.stages add column stage_number smallint default 1,add column status text default 'planned';
    create table public.countries(id uuid primary key,name text,iso_alpha2 text);
    create table public.rider_season_ratings(id uuid unique default gen_random_uuid(),rider_id uuid,season_id uuid,age integer,mountain integer,hills integer,flat integer,time_trial integer,cobbles integer,sprint integer,season_race_days integer,primary key(rider_id,season_id));
    create table public.stage_results(stage_id uuid,race_roster_id uuid,status text,primary key(stage_id,race_roster_id));
    create table public.stage_rider_unavailabilities(stage_id uuid,rider_id uuid,race_edition_id uuid,reason text,result_status text,primary key(stage_id,rider_id));
    create table public.race_roster_notifications(race_registration_id uuid,requires_action boolean,active_roster_count integer,minimum_roster_size integer,read_at timestamptz,updated_at timestamptz);
    create index on public.race_rosters(rider_id);
    create index on public.stage_results(race_roster_id);
    create index on public.stage_rider_unavailabilities(race_edition_id,rider_id);
    insert into public.countries values('${id(40)}','France','FR');
    update public.races set competition_type='standard' where id='${id(50)}';
    insert into public.rider_season_ratings(rider_id,season_id,age,mountain,hills,flat,time_trial,cobbles,sprint,season_race_days) values('${id(30)}','${id(1)}',25,70,70,70,70,70,70,1);
    update public.season_days set calendar_date='2099-12-01',day_number=1 where id='${id(65)}';
    update public.season_days set calendar_date='2099-12-02',day_number=2 where id='${id(66)}';
    insert into public.season_days(id,calendar_date,day_number) values('${id(67)}','2099-12-03',3),('${id(68)}','2099-12-04',4);
    update public.stages set departure_at='2099-12-01T12:00Z';
    update public.stages set season_day_id='${id(67)}',departure_at='2099-12-03T12:00Z' where id='${id(70)}';
    update public.stages set stage_number=1,status='completed' where id='${id(71)}';
    insert into public.stages(id,race_edition_id,season_day_id,day_slot,departure_at,stage_number,status) values
      ('${id(74)}','${id(61)}','${id(66)}','early','2099-12-02T12:00Z',2,'completed'),
      ('${id(75)}','${id(61)}','${id(67)}','early','2099-12-03T12:00Z',3,'planned'),
      ('${id(76)}','${id(61)}','${id(68)}','early','2099-12-04T12:00Z',4,'planned');
  `);
  await db.exec(baseline.health_trigger.definition);
  await db.exec(baseline.pending_conflicts.definition);
  await db.exec(baseline.save_roster.definition);

  let accepted=actualFunction('supabase/migrations/20260721120000_create_health_center.sql','get_current_team_race_roster_options');
  accepted=accepted.replace('public.get_current_team_race_roster_options(','public.get_current_team_race_roster_options_before_reconnaissance(')
    .replace('and other_day.day_number between context.target_start_day and context.target_end_day',`and exists (select 1 from public.stages as target_stage where target_stage.race_edition_id=p_race_edition_id and target_stage.season_day_id=other_stage.season_day_id and target_stage.day_slot=other_stage.day_slot)`);
  await db.exec(accepted);
  let pending=actualFunction('supabase/migrations/20260726140000_create_elite_wildcard_workflow.sql','get_current_team_race_roster_options');
  pending=pending.replace('public.get_current_team_race_roster_options(','public.get_current_team_race_roster_options_before_current_form(')
    .replace('public.get_current_team_race_roster_options_before_elite_wildcards(','public.get_current_team_race_roster_options_before_reconnaissance(')
    .replace('and target_stage.season_day_id = other_stage.season_day_id','and target_stage.season_day_id = other_stage.season_day_id and target_stage.day_slot = other_stage.day_slot');
  await db.exec(pending);
  let completeDefinition=actualFunction('supabase/migrations/20260820170000_complete_underfilled_race_rosters.sql','complete_current_team_underfilled_race_roster');
  completeDefinition=completeDefinition.replace('on other_stage.season_day_id = target_stage.season_day_id','on other_stage.season_day_id = target_stage.season_day_id and other_stage.day_slot = target_stage.day_slot');
  await db.exec(completeDefinition);
  await db.exec(read('supabase/migrations/20261108180719_add_registration_season_race_day_projections.sql'));
  await db.exec(`create trigger enforce_rider_health_availability_on_roster before insert or update of rider_id,status,race_registration_id on public.race_rosters for each row execute function public.enforce_rider_health_availability_on_roster();
    create trigger enforce_pending_race_roster_conflicts before insert or update of rider_id,status,race_registration_id on public.race_rosters for each row execute function public.enforce_pending_race_roster_conflicts();`);

  await reset();await result();
  check((await option()).is_available,false,'Before the repair a DNF still creates a calendar conflict');
  await denied(save,/engag|reserve/i);
  await addUnderfilled();
  await denied(complete,/engag|reserve/i);
  await reset();await ledger();
  check(await projected(),3,'Before the repair ledger-only DNS still reserves future stages');

  const healthHash=await scalar("select md5(pg_get_functiondef('public.enforce_rider_health_availability_on_roster()'::regprocedure))");
  const beforeData=await dataSnapshot();
  const beforeContracts=await functionContracts();
  await db.exec(migration);
  check(await dataSnapshot(),beforeData,'The migration does not rewrite any roster, medical row, result or race-day counter');
  check(await functionContracts(),beforeContracts,'Function grants, volatility, search paths and security-definer attributes are preserved');
  const firstDefinitions=await definitions();
  await db.exec(migration);
  check(await definitions(),firstDefinitions,'Reapplying the migration is a no-op');
  check(await scalar("select md5(pg_get_functiondef('public.enforce_rider_health_availability_on_roster()'::regprocedure))"),healthHash,'The medical guard is untouched');
  check(await projected(),1,'Ledger-only DNS releases all projected stages after the missed start');
  check((await option()).is_available,true,'Ledger-only DNS releases the future calendar conflict');
  check(await save(),1,'The real registration RPC accepts the healed rider in a future parallel race');
  check(await scalar(`select status from public.race_rosters where id='${id(100)}'`),'confirmed','The original tour roster remains intact for history');
  check(await scalar(`select career_race_days from public.riders where id='${id(30)}'`),33,'Career race days are not rewritten');
  check(await scalar(`select season_race_days from public.rider_season_ratings where rider_id='${id(30)}'`),1,'The already-ridden day is preserved');
  await reset();await ledger();await addUnderfilled();
  check(await complete(),1,'The real underfilled-roster RPC accepts a healed eliminated rider for a future race');

  for(const status of ['did_not_start','did_not_finish','disqualified','outside_time_limit']){
    await reset();await result(status);
    check((await option()).is_available,true,`${status} result releases a future overlap`);
    check(await save(),1,`${status} result allows the actual save`);
    await reset();await ledger(status);
    check((await option()).is_available,true,`${status} ledger releases a future overlap`);
    check(await projected(),1,`${status} ledger removes future projected days`);
    check(await save(),1,`${status} ledger allows the actual save`);
  }
  await reset();await ledger('finished',71);
  check((await option()).is_available,false,'A finished injury ledger never frees a rider still racing the Giro');
  check(await projected(),3,'The finisher retains both remaining tour stages in the projection');
  await denied(save,/engag|reserve/i);
  await addUnderfilled();await denied(complete,/engag|reserve/i);

  await reset();await result('did_not_finish',74);
  await db.query('update public.stages set season_day_id=$1 where id=$2',[id(66),id(70)]);
  check((await option()).is_available,false,'The actual abandonment stage remains a same-slot conflict');
  await denied(save,/engag|reserve/i);
  await reset();await ledger('did_not_start',74);
  await db.query('update public.stages set season_day_id=$1 where id=$2',[id(66),id(70)]);
  check((await option()).is_available,false,'A terminal ledger does not free its own already-occupied stage slot');

  await reset();await ledger('did_not_start',76);
  check((await option()).is_available,false,'A later terminal stage cannot erase an earlier scheduled commitment');
  await reset();
  await db.query('insert into public.stage_rider_unavailabilities values($1,$2,$3,$4,$5)',[id(71),id(31),id(61),'did_not_finish','did_not_finish']);
  check((await option()).is_available,false,'Another rider elimination never frees the selected rider');
  await reset();
  await db.query('insert into public.stage_rider_unavailabilities values($1,$2,$3,$4,$5)',[id(71),id(30),id(62),'did_not_finish','did_not_finish']);
  check((await option()).is_available,false,'A ledger from another edition never frees this Giro commitment');

  await reset();await ledger();
  await db.query('insert into public.rider_injuries(rider_id,status,started_at,expected_recovery_at,recovered_at) values($1,$2,$3,$4,$5)',[id(30),'active','2099-12-02T12:00Z','2099-12-05T12:00Z',null]);
  check((await option()).unavailability_type,'injury','An active injury still prevents a parallel entry');
  await denied(save,/blessé/);

  await reset('pending');await ledger();
  check((await option()).is_available,true,'The pending-registration UI guard uses the same terminal ledger rule');
  check(await save(),1,'The pending-registration final trigger also releases the terminal tour');
  await reset('pending');await ledger('finished',71);
  check((await option()).is_available,false,'A pending active tour remains a conflict for a finisher');
  await denied(save,/reserve/i);

  await reset();
  // A transfer/replacement does not erase the old rider-level elimination.
  await db.exec(`insert into public.race_registrations(id,race_edition_id,team_season_id,status) values('${id(81)}','${id(61)}',null,'withdrawn');
    insert into public.race_rosters(id,race_registration_id,rider_id,status) values('${id(101)}','${id(81)}','${id(30)}','withdrawn');`);
  await result('did_not_finish',71,101);
  check((await option()).is_available,true,'A terminal official result remains authoritative across historical roster IDs');
  check(await save(),1,'Historical roster replacement does not reintroduce a calendar conflict');

  check(await scalar("select has_function_privilege('authenticated','public.get_registration_season_race_days(uuid,uuid[])','execute')"),false,'The service-only projection grant remains unchanged');
  const tampered=firstDefinitions[0].replace('and eliminated_result.status in (','and eliminated_result.status not in (');
  assert.notEqual(tampered,firstDefinitions[0]);
  await db.exec(tampered);
  const tamperedDefinitions=await definitions();
  await denied(()=>db.exec(migration),/Incomplete abandoned-tour calendar guard/);
  await db.exec('rollback');
  check(await definitions(),tamperedDefinitions,'An incomplete guard fails closed without changing other functions');
  console.log(`Abandoned tour calendar conflicts: ${checks} isolated PostgreSQL checks passed.`);
}catch(error){
  console.error(error instanceof Error?error.message:String(error));
  process.exitCode=1;
}finally{await db.close();}
