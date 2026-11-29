// Isolated PostgreSQL/WASM only. Never connects to production or reads secrets.
// argv[2]: existing PGlite module. Optional argv[3]: read-only live function captures.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
process.on("uncaughtException",error=>{console.error(error.message,error.where??"",error.query?.slice(0,300)??"");process.exit(1);});
const {PGlite}=await import(pathToFileURL(process.argv[2]).href);
const db=new PGlite(); const captures=process.argv[3]; let checks=0;
const check=(a,b,message)=>{assert.deepEqual(a,b,message);checks++;};
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const read=file=>readFileSync(file,"utf8").replaceAll("\r","");
function source(file,name){const s=read(`supabase/migrations/${file}.sql`);const start=s.toLowerCase().indexOf(`create or replace function ${name.toLowerCase()}(`);assert(start>=0,name);const body=s.indexOf("$$",start);return s.slice(start,s.indexOf("$$;",body+2)+3);}
const baseline={
  enforcer:source("20260904016000_separate_s3_international_and_elite_calendar","public.enforce_international_elite_stage_calendar"),
  guard:source("20261027200000_enforce_paris_race_slots","private.assert_paris_race_stage_departure"),
  ensure:source("20260914121000_split_professional_nations_cup_heats","public.ensure_professional_nations_cup"),
  deadline:source("20260904016000_separate_s3_international_and_elite_calendar","public.refresh_schedule_dependent_edition_deadlines"),
};
baseline.ensure=baseline.ensure.replace("  perform public.seed_nations_cup_assignments_for_season(v_season.id);",`  if v_season.game_year>=4 and v_season.game_year%4=0 then return public.ensure_global_olympic_event(v_season.id); end if;
  perform public.seed_nations_cup_assignments_for_season(v_season.id);`);
if(captures){for(const[key,file]of Object.entries({enforcer:"enforce_international_elite_stage_calendar__.sql",guard:"private.assert_paris_race_stage_departure_uuid_.sql",ensure:"ensure_professional_nations_cup_uuid_.sql",deadline:"refresh_schedule_dependent_edition_deadlines__.sql"}))baseline[key]=read(resolve(captures,file));}
await db.exec(`set timezone='UTC';create schema private;create role anon;create role authenticated;create role service_role;
create table seasons(id uuid primary key,game_year integer,status text);
create table season_days(id uuid primary key default gen_random_uuid(),season_id uuid,day_number integer,calendar_date date,unique(season_id,day_number));
create table countries(id uuid primary key,iso_alpha2 text,is_active boolean default true);
create table race_categories(id uuid primary key,code text,is_active boolean default true);
create table races(id uuid primary key default gen_random_uuid(),country_id uuid,name text,short_name text,race_format text,status text,slug text unique,competition_type text,championship_continent_code text);
create table race_editions(id uuid primary key default gen_random_uuid(),race_id uuid,season_id uuid,race_category_id uuid,edition_number integer,display_name text,status text,
registration_closes_at timestamptz,withdrawal_closes_at timestamptz,wildcard_closes_at timestamptz,minimum_reputation numeric,registration_policy text,field_limit integer,host_country_id uuid,unique(race_id,season_id));
create table stages(id uuid primary key default gen_random_uuid(),race_edition_id uuid,season_day_id uuid,stage_number integer,name text,stage_type text,distance_km numeric,status text,departure_at timestamptz,profile_type text,day_slot text,unique(race_edition_id,stage_number));
create table stage_segments(id uuid primary key default gen_random_uuid(),stage_id uuid,segment_number integer,distance_km numeric,terrain_type text,surface_type text,average_gradient_pct numeric);
create table stage_results(stage_id uuid);create table official_stage_simulations(stage_id uuid);
create table race_rosters(id uuid primary key default gen_random_uuid(),stage_id uuid,rider_id uuid);
create table fixture_preparations(stage_id uuid,attack_orders jsonb);
create table national_federation_nations_cup_assignments(season_id uuid,country_id uuid,division integer,group_code text);
create table national_federation_nations_cup_heats(season_id uuid,slot_key text,pool_key text,division integer,group_code text,race_id uuid,race_edition_id uuid,unique(season_id,slot_key,pool_key));
create table national_federation_hosting_awards(country_id uuid,target_game_year integer,event_type text,status text,selected_at timestamptz);
create table national_federation_selection_slots(slot_key text,competition_code text,rider_category text,active_from_game_year integer,day_number integer,profile_label text);
create function private.elite_calendar_plan_for_year(integer) returns table(slug text,start_day integer,stage_count integer,first_slot text) language sql as $$select null::text,null::integer,null::integer,null::text where false;$$;
create function private.s5_elite_calendar_plan() returns table(slug text,start_day integer,stage_count integer,first_slot text) language sql as $$select * from private.elite_calendar_plan_for_year(5);$$;
create function public.seed_nations_cup_assignments_for_season(uuid) returns void language sql as $$select;$$;
create function public.ensure_global_olympic_event(uuid) returns integer language sql as $$select 42;$$;
create function public.federation_selection_slot_is_available(text,integer) returns boolean language sql as $$select $2%4<>0 or $1 in('nc-hills','nc-time-trial');$$;
create function public.get_federation_professional_event_profile_segments(text,integer) returns table(segment_number smallint,distance_km numeric,terrain_type text,surface_type text,average_gradient_pct numeric) language sql as $$select 1::smallint,50::numeric,'flat'::text,'asphalt'::text,0::numeric;$$;
create function public.get_professional_nations_cup_profile_segments(text) returns table(segment_number smallint,distance_km numeric,terrain_type text,surface_type text,average_gradient_pct numeric) language sql as $$select * from public.get_federation_professional_event_profile_segments($1,5);$$;
insert into countries values('${id(100)}','CH',true);insert into race_categories values('${id(101)}','world',true);
insert into national_federation_selection_slots values('nc-hills','nations_cup','professional',3,24,'Vallons');
insert into seasons values('${id(5)}',5,'completed'),('${id(6)}',6,'planned'),('${id(7)}',7,'planned'),('${id(8)}',8,'planned'),('${id(9)}',9,'planned');
insert into season_days(season_id,day_number,calendar_date) values
('${id(5)}',24,'2026-11-29'),('${id(6)}',24,'2030-01-24'),('${id(7)}',24,'2030-07-24'),('${id(8)}',24,'2031-01-24'),('${id(9)}',24,'2031-07-24');
insert into national_federation_nations_cup_assignments select id,'${id(100)}',1,null from seasons;
`);
for(const s of Object.values(baseline))await db.exec(s);
await db.exec(source("20261027200000_enforce_paris_race_slots","private.enforce_paris_race_stage_schedule"));
await db.exec(source("20261027200000_enforce_paris_race_slots","private.enforce_paris_race_season_schedule"));
await db.exec(source("20261128120000_reserve_s6_international_calendar_days","private.s6_protected_calendar_days"));
await db.exec(source("20261128120000_reserve_s6_international_calendar_days","private.guard_s6_international_calendar_day"));
await db.exec(source("20261009190000_reserve_future_season_opening_day","private.enforce_future_season_opening_day"));
await db.exec(`create trigger enforce_international_elite_stage_calendar_trigger before insert or update of race_edition_id,season_day_id,departure_at,day_slot,stage_type on stages for each row execute function public.enforce_international_elite_stage_calendar();
create constraint trigger enforce_paris_race_stage_schedule after insert or update of race_edition_id,season_day_id,day_slot,departure_at,status on stages deferrable initially deferred for each row execute function private.enforce_paris_race_stage_schedule();
create constraint trigger enforce_paris_race_season_schedule after update of status,game_year on seasons deferrable initially deferred for each row execute function private.enforce_paris_race_season_schedule();
create trigger refresh_schedule_dependent_edition_deadlines_trigger after insert or update of race_edition_id,season_day_id,departure_at,day_slot,stage_type or delete on stages for each row execute function public.refresh_schedule_dependent_edition_deadlines();`);
await db.exec(`create constraint trigger guard_s6_international_calendar_day after insert or update on stages deferrable initially deferred for each row execute function private.guard_s6_international_calendar_day();
create constraint trigger enforce_future_season_opening_day after insert or update on stages deferrable initially deferred for each row execute function private.enforce_future_season_opening_day();
insert into season_days(season_id,day_number,calendar_date) values('${id(6)}',23,'2030-01-23'),('${id(6)}',1,'2030-01-01');`);
for(const y of[5,6,7,8])await db.query("select public.ensure_professional_nations_cup($1)",[id(y)]);
await db.exec(`insert into races(id,slug,competition_type)values('${id(950)}','ordinary','standard');
insert into race_editions(id,race_id,season_id,race_category_id,status)values('${id(951)}','${id(950)}','${id(6)}','${id(101)}','registration_open');
insert into stages(id,race_edition_id,season_day_id,stage_number,name,stage_type,distance_km,status,departure_at,profile_type,day_slot)
select '${id(952)}','${id(951)}',id,1,'Ordinary','road',50,'planned','2030-01-23T17:00:00Z','hilly','late' from season_days where season_id='${id(6)}' and day_number=23;`);
// Existing Olympic road/ITT rows are deliberately present in the fixture.
for(const[slot,number,hour]of[["nc-hills",960,18],["nc-time-trial",970,14]]){
  await db.query("insert into races(id,slug,competition_type)values($1,$2,'nations_cup')",[id(number),`olympic-${slot}`]);
  await db.query("insert into race_editions(id,race_id,season_id,race_category_id,status)values($1,$2,$3,$4,'registration_open')",[id(number+1),id(number),id(8),id(101)]);
  await db.query("insert into national_federation_nations_cup_heats values($1,$2,'d1',1,null,$3,$4)",[id(8),slot,id(number),id(number+1)]);
  await db.query(`insert into stages(race_edition_id,season_day_id,stage_number,name,stage_type,distance_km,status,departure_at,profile_type,day_slot)
select $1,id,1,'Olympic','road',194,'planned',(calendar_date::timestamp+make_interval(hours=>$3))at time zone'Europe/Paris','mixed',$4 from season_days where season_id=$2 and day_number=24`,[id(number+1),id(8),hour,hour===14?"early":"late"]);
}
const variants=async season=>(await db.query(`select h.slot_key,(t.departure_at at time zone 'Europe/Paris')::time::text time,t.day_slot
from stages t join national_federation_nations_cup_heats h on h.race_edition_id=t.race_edition_id where h.season_id=$1 order by h.slot_key`,[id(season)])).rows;
const stageFor=async (season,slot)=>(await db.query("select t.id from stages t join national_federation_nations_cup_heats h on h.race_edition_id=t.race_edition_id where h.season_id=$1 and h.slot_key=$2",[id(season),slot])).rows[0].id;
const legacy5=JSON.stringify(await variants(5));
const olympic8=JSON.stringify(await variants(8));
const guardDefinitions=(await db.query("select pg_get_functiondef('private.guard_s6_international_calendar_day()'::regprocedure) s6,pg_get_functiondef('private.enforce_future_season_opening_day()'::regprocedure) j1")).rows;
// A frozen legacy S6 heat stays at its existing valid 18 h departure.
const frozen=await stageFor(6,"nc-sprint");await db.query("insert into official_stage_simulations values($1)",[frozen]);
await db.exec(`insert into stage_segments(stage_id,segment_number,distance_km,terrain_type,surface_type,average_gradient_pct)select id,9,2,'climb','cobbles',6 from stages;
insert into race_rosters(stage_id,rider_id)select id,gen_random_uuid() from stages;
insert into fixture_preparations select id,'[{"segmentNumber":9,"intensity":"strong"}]'::jsonb from stages;`);
const snapshot=async()=>(await db.query(`select 'segment' kind,id::text key,to_jsonb(x) data from stage_segments x
union all select 'roster',id::text,to_jsonb(r) from race_rosters r
union all select 'plan',stage_id::text,to_jsonb(p) from fixture_preparations p order by kind,key`)).rows;
const identities=await snapshot();
const sporting=async()=>(await db.query("select id,to_jsonb(t)-'departure_at'-'day_slot' data from stages t order by id")).rows;
const before=await sporting();
const migration=read("supabase/migrations/20261129191000_schedule_nations_cup_showcase.sql");
await db.exec(migration);
check(await sporting(),before,"No sporting field or stage ID is changed");
check(await snapshot(),identities,"Segments, roster IDs and attack orders are retained");
check(JSON.stringify(await variants(5)),legacy5,"S5 historical schedule is unchanged");
check(JSON.stringify(await variants(8)),olympic8,"Existing Olympic road and ITT departure times are unchanged");
check((await db.query("select pg_get_functiondef('private.guard_s6_international_calendar_day()'::regprocedure) s6,pg_get_functiondef('private.enforce_future_season_opening_day()'::regprocedure) j1")).rows,guardDefinitions,"S6 international-day and J1 guard definitions are untouched");
check((await variants(6)).map(x=>[x.slot_key,x.time,x.day_slot]),[
["nc-cobbles","17:00:00","late"],["nc-hills","15:00:00","late"],["nc-mountain","14:00:00","early"],["nc-sprint","18:00:00","late"],["nc-time-trial","18:00:00","late"]],"S6 gets real hourly rendezvous; frozen legacy heat stays untouched");
check((await variants(7)).map(x=>x.time),["17:00:00","15:00:00","14:00:00","16:00:00","18:00:00"],"Summer Paris hours match winter program");
check((await db.query(`select t.id,extract(hour from t.departure_at)::integer as utc_hour from stages t join race_editions e on e.id=t.race_edition_id where e.season_id=$1 and t.profile_type='hilly'`,[id(7)])).rows[0].utc_hour,13,"Summer 15 h is 13 h UTC");
check((await db.query(`select extract(hour from departure_at)::integer as utc_hour from stages where id=$1`,[await stageFor(6,"nc-hills")])).rows[0].utc_hour,14,"Winter 15 h is 14 h UTC");
check((await db.query(`select count(*)::integer n from stages t join race_editions e on e.id=t.race_edition_id where e.season_id in($1,$2) and e.registration_closes_at<>t.departure_at-interval '24 hours'`,[id(6),id(7)])).rows[0].n,0,"Existing deadline trigger follows each actual departure");
// Keep the real selection schedule formula, including its separate Olympic
// rules. Its authoritative target resolves the newly timed physical stage.
await db.exec(`alter table countries add column continent_code text;
alter table national_federation_selection_slots add column label text;
create table development_race_editions(id uuid,slug text,status text,season_id uuid,start_day_number integer,competition_type text,championship_continent_code text);
create table international_nation_qualification_snapshots(season_id uuid,competition_code text,country_id uuid,is_qualified boolean);
create function public.federation_selection_slot_label(text,text,integer) returns text language sql as $$select $2;$$;`);
await db.exec(source("20260925100000_require_ds_approval_for_automatic_international_callups","public.get_national_federation_selection_target"));
await db.exec(source("20261014120000_allow_federation_drafts_before_qualification","public.get_national_federation_selection_calendar_target"));
await db.exec(captures?read(resolve(captures,"get_national_federation_selection_schedule_uuid_uuid_.sql")):source("20260914121000_split_professional_nations_cup_heats","public.get_national_federation_selection_schedule"));
const selection=(await db.query("select extract(epoch from departure_at-closes_at)::integer seconds from public.get_national_federation_selection_schedule($1,$2) where slot_key='nc-hills'",[id(100),id(6)])).rows[0];
check(selection.seconds,3600,"Selection confirmation closes exactly one hour before the actual new departure");
// The global season transition guard must keep accepting a frozen legacy heat.
await db.query("update seasons set status='active' where id=$1",[id(6)]);checks++;
await assert.rejects(db.query("update stages set departure_at=departure_at-interval '3 hours' where id=$1",[id(952)]),/14 h ou 18 h/);checks++;
const j24=(await db.query("select id from season_days where season_id=$1 and day_number=24",[id(6)])).rows[0].id;
await assert.rejects(db.query("update stages set season_day_id=$1,departure_at='2030-01-24T17:00:00Z' where id=$2",[j24,id(952)]),/réservée aux sélections/);checks++;
const j1=(await db.query("select id from season_days where season_id=$1 and day_number=1",[id(6)])).rows[0].id;
await assert.rejects(db.query("update stages set season_day_id=$1,departure_at='2030-01-01T17:00:00Z' where id=$2",[j1,id(952)]),/J1 est réservé/);checks++;
// A new future generation invokes the patched writer, rather than relying on the backfill.
await db.query("select public.ensure_professional_nations_cup($1)",[id(9)]);
check((await variants(9)).map(x=>x.time),["17:00:00","15:00:00","14:00:00","16:00:00","18:00:00"],"Future generation uses the new five-hour program");
check((await db.query("select public.ensure_professional_nations_cup($1) n",[id(8)])).rows[0].n,42,"Olympic wrapper remains authoritative");
// Test the strict final guard without the normal BEFORE normalizer masking a bad edit.
await db.exec("alter table stages disable trigger enforce_international_elite_stage_calendar_trigger;");
const known=await stageFor(7,"nc-hills");
await assert.rejects(db.query("update stages set departure_at=departure_at+interval '1 hour' where id=$1",[known]),/14 h ou 18 h/);checks++;
await db.exec("alter table stages enable trigger enforce_international_elite_stage_calendar_trigger;");
// Once a newly timed event is simulated, its valid 15 h schedule stays valid.
await db.query("insert into official_stage_simulations values($1)",[known]);
await db.query("select private.assert_paris_race_stage_departure($1)",[known]);checks++;
await db.query("update stages set departure_at=departure_at+interval '1 hour' where id=$1",[known]);
check((await db.query("select (departure_at at time zone 'Europe/Paris')::time::text time from stages where id=$1",[known])).rows[0].time,"15:00:00","BEFORE guard clamps edits to the exact known-heat program");
// RPC counts distinct editions even if a malformed extra stage is present.
await db.exec("alter table stages disable trigger enforce_international_elite_stage_calendar_trigger;");
await db.query(`insert into stages(race_edition_id,season_day_id,stage_number,name,stage_type,distance_km,status,departure_at,profile_type,day_slot)
select race_edition_id,season_day_id,2,'Extra stage','road',10,'planned',departure_at,'hilly',day_slot from stages where id=$1`,[known]);
await db.exec("alter table stages enable trigger enforce_international_elite_stage_calendar_trigger;");
let progress=(await db.query("select * from public.get_nations_cup_event_progress($1)",[id(7)])).rows;
check(progress.map(x=>x.slot_key),["nc-mountain","nc-hills","nc-sprint","nc-cobbles","nc-time-trial"],"Progress follows the actual programme order");
check(progress.every(x=>x.heat_count===1),true,"A second stage does not duplicate a heat");
check((await db.query("select * from public.get_nations_cup_event_progress($1)",[id(8)])).rows,[],"Olympic seasons are excluded from Nations Cup progress");
const valleyEdition=(await db.query("select race_edition_id id from stages where id=$1",[known])).rows[0].id;
await db.query("update race_editions set status='completed' where id=$1",[valleyEdition]);
progress=(await db.query("select * from public.get_nations_cup_event_progress($1)",[id(7)])).rows;
check(progress.find(x=>x.slot_key==="nc-hills").status,"completed","Completed heats are shown as resolved");
await db.query("update race_editions set status='cancelled' where id=$1",[valleyEdition]);
progress=(await db.query("select * from public.get_nations_cup_event_progress($1)",[id(7)])).rows;
check(progress.find(x=>x.slot_key==="nc-hills"),{slot_key:"nc-hills",departure_at:progress.find(x=>x.slot_key==="nc-hills").departure_at,heat_count:1,completed_count:0,cancelled_count:1,status:"cancelled"},"Cancelled heats do not become homologated results");
const extraRace=(await db.query(`insert into races(slug,competition_type)values('extra-valley-heat','nations_cup')returning id`)).rows[0].id;
const extraEdition=(await db.query("insert into race_editions(race_id,season_id,race_category_id,status)values($1,$2,$3,'completed')returning id",[extraRace,id(7),id(101)])).rows[0].id;
await db.query("insert into national_federation_nations_cup_heats values($1,'nc-hills','d2-a',2,'A',$2,$3)",[id(7),extraRace,extraEdition]);
let valley=(await db.query("select * from public.get_nations_cup_event_progress($1) where slot_key='nc-hills'",[id(7)])).rows[0];
check([valley.heat_count,valley.completed_count,valley.cancelled_count,valley.status],[2,1,1,"completed"],"A completed/cancelled mix is resolved without pretending both were homologated");
await db.query("update race_editions set status='registration_open' where id=$1",[valleyEdition]);
valley=(await db.query("select * from public.get_nations_cup_event_progress($1) where slot_key='nc-hills'",[id(7)])).rows[0];
check(valley.status,"in_progress","Partial publication cannot announce a finished discipline");
const frozenRow=async stage=>(await db.query(`select to_jsonb(t) stage,to_jsonb(e) edition,
(select jsonb_agg(x order by x.id) from stage_segments x where x.stage_id=t.id) segments
from stages t join race_editions e on e.id=t.race_edition_id where t.id=$1`,[stage])).rows[0];
const frozenBefore=await frozenRow(frozen);await db.query("select public.ensure_professional_nations_cup($1)",[id(6)]);
check(await frozenRow(frozen),frozenBefore,"Later generation preserves frozen legacy stage, edition deadlines and segment IDs");
const newFrozenBefore=await frozenRow(known);await db.query("select public.ensure_professional_nations_cup($1)",[id(7)]);
check(await frozenRow(known),newFrozenBefore,"Later generation preserves an already simulated new-hour race");
const final=await sporting();const stable=await snapshot();await db.exec(migration);
check(await sporting(),final,"Migration retry retains all sporting fields");check(await snapshot(),stable,"Migration retry preserves all child identities");
check((await db.query("select has_function_privilege('anon','public.get_nations_cup_event_progress(uuid)','EXECUTE') n")).rows[0].n,false,"Anonymous RPC access is revoked");
check((await db.query("select has_function_privilege('authenticated','public.get_nations_cup_event_progress(uuid)','EXECUTE') n")).rows[0].n,true,"Players can read the shared progress");
await db.close();console.log(`Nations Cup showcase SQL: ${checks} checks passed${captures?' (captured live definitions)':''}.`);
