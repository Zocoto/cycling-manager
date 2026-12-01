// Isolated PostgreSQL only. No environment, network or production configuration.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
const modulePath=process.argv[2]??'C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js';
assert(isAbsolute(modulePath)&&modulePath.replaceAll('\\','/').endsWith('/@electric-sql/pglite/dist/index.js'));
const {PGlite}=await import(pathToFileURL(modulePath).href);
const db=new PGlite();
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const read=name=>readFileSync(`supabase/migrations/${name}.sql`,'utf8').replaceAll('\r','');
const extract=(source,name)=>{const pos=source.indexOf(`function ${name}(`);assert(pos>=0,name);const start=source.lastIndexOf('create ',pos);return source.slice(start,source.indexOf('$$;',pos)+3);};
const date=day=>new Date(Date.UTC(2000,0,day)).toISOString().slice(0,10);
const at=(day,time='08:00')=>`${date(day)}T${time}:00+01:00`;
let checks=0;
const equal=(actual,expected)=>{assert.deepEqual(actual,expected);checks++;};
try{
  await db.exec(`
    create schema private;create role anon;create role authenticated;create role service_role;
    create table seasons(id uuid primary key,game_year int,status text,current_day_number int);
    create table season_days(id uuid primary key,season_id uuid,day_number int,calendar_date date);
    create table teams(id uuid primary key,status text);
    create table team_seasons(id uuid primary key,team_id uuid,season_id uuid,status text,opening_cash_balance numeric,cash_balance numeric,registration_country_id uuid);
    create table team_sponsor_contracts(id uuid primary key default gen_random_uuid(),team_id uuid,role text,status text);
    create table riders(id uuid primary key);
    create table rider_contracts(id uuid primary key,rider_id uuid,team_id uuid,start_season_id uuid,end_season_id uuid,status text,salary_per_season numeric);
    create table team_finance_transactions(id uuid primary key default gen_random_uuid(),team_season_id uuid,day_number int,amount numeric,status text,
      category text,source_reference text,posted_at timestamptz,season_day_id uuid);
    create table staff_members(id uuid primary key,role text,level int,country_id uuid);
    create table staff_contracts(id uuid primary key,staff_member_id uuid,team_id uuid,status text,signed_at timestamptz);
    create table staff_member_talents(staff_member_id uuid,talent_code text,created_at timestamptz);
    create table sporting_directors(id uuid primary key,status text);
    create table team_manager_assignments(team_id uuid,sporting_director_id uuid,role text,status text);
    create table sporting_director_messages(sporting_director_id uuid,season_id uuid,team_season_id uuid,message_type text,sender_name text,
      subject text,preview text,body text,action_href text,action_label text,source_reference text,is_important boolean,sent_at timestamptz,unique(sporting_director_id,source_reference));
    create table rider_condition_states(id uuid primary key default gen_random_uuid(),rider_id uuid,season_day_id uuid,form numeric default75,
      fatigue int default0,morale numeric default60,source text,updated_at timestamptz default now(),unique(rider_id,season_day_id));
    create table rider_morale_events(id uuid primary key default gen_random_uuid(),rider_id uuid,season_day_id uuid,source_type text,
      source_reference text,requested_delta numeric,applied_delta numeric,morale_before numeric,morale_after numeric,description text,
      metadata jsonb,occurred_at timestamptz default now(),unique(rider_id,source_type,source_reference),
      constraint rider_morale_events_source_allowed check(source_type in('manual_adjustment','race_load','consumable','locker_room_favorite','international_callup_refusal')));
  `.replaceAll('default75','default 75').replaceAll('default0','default 0').replaceAll('default60','default 60'));
  let writer=extract(read('20260927233500_reapply_persistent_rider_morale'),'public.apply_rider_morale_event');
  writer=writer.replace("'manual_adjustment'","'manual_adjustment', 'race_load', 'consumable', 'locker_room_favorite', 'international_callup_refusal'");
  await db.exec(writer);
  await db.exec(`revoke all on function public.apply_rider_morale_event(uuid,uuid,text,text,numeric,text,jsonb) from public,anon,authenticated;
    grant execute on function public.apply_rider_morale_event(uuid,uuid,text,text,numeric,text,jsonb) to service_role;`);
  await db.exec(extract(read('20260828200000_add_dashboard_ds_assistant'),'private.create_team_operational_message'));
  await db.exec(extract(read('20261021120000_project_financial_director_income'),'private.get_team_financial_director_projection'));
  const acl=(await db.query(`select proacl::text acl from pg_proc where oid='public.apply_rider_morale_event(uuid,uuid,text,text,numeric,text,jsonb)'::regprocedure`)).rows[0].acl;
  await db.exec(read('20261201160017_add_team_financial_morale'));
  equal((await db.query('select effective_from_date=(now() at time zone \'Europe/Paris\')::date+1 future from private.team_financial_morale_control')).rows[0].future,true);
  equal((await db.query('select count(*)::int count from private.team_financial_morale_states')).rows[0].count,0);

  async function reset(balance=-50000){
    await db.exec(`truncate private.team_financial_morale_states,private.rider_financial_morale_debits,public.rider_morale_events,
      public.rider_condition_states,public.sporting_director_messages,public.team_finance_transactions,public.rider_contracts,
      public.staff_members,public.staff_contracts,public.staff_member_talents,
      public.team_manager_assignments,public.sporting_directors,public.team_sponsor_contracts,public.team_seasons,public.season_days,public.seasons,public.teams,public.riders cascade;
      update private.team_financial_morale_control set effective_from_date='2000-01-01',last_assessed_date=null;
      insert into seasons values('${id(100)}',1,'active',1),('${id(101)}',2,'planned',1);
      insert into season_days select ('00000000-0000-4000-8000-'||lpad((200+n)::text,12,'0'))::uuid,
        case when n<=28 then '${id(100)}'::uuid else '${id(101)}'::uuid end,case when n<=28 then n else n-28 end,date'2000-01-01'+n-1 from generate_series(1,56)n;
      insert into teams values('${id(10)}','active'),('${id(11)}','active'),('${id(12)}','active');
      insert into team_seasons(id,team_id,season_id,status,opening_cash_balance,cash_balance) values('${id(20)}','${id(10)}','${id(100)}','active',${balance},999999),
        ('${id(21)}','${id(11)}','${id(100)}','active',-150000,999999),('${id(22)}','${id(12)}','${id(100)}','active',-999999,-999999),
        ('${id(23)}','${id(10)}','${id(101)}','planned',-50000,-50000);
      insert into team_sponsor_contracts(team_id,role,status) values('${id(10)}','principal','active'),('${id(11)}','principal','active'),('${id(12)}','principal','completed');
      insert into sporting_directors values('${id(30)}','active'),('${id(31)}','active'),('${id(32)}','active');
      insert into team_manager_assignments values('${id(10)}','${id(30)}','general_manager','active'),('${id(11)}','${id(31)}','general_manager','active'),('${id(12)}','${id(32)}','general_manager','active');
      insert into riders values('${id(1)}'),('${id(2)}'),('${id(3)}'),('${id(4)}'),('${id(5)}');
      insert into rider_contracts values('${id(40)}','${id(1)}','${id(10)}','${id(100)}','${id(101)}','active',6000),
        ('${id(41)}','${id(2)}','${id(10)}','${id(100)}','${id(101)}','active',200000),
        ('${id(42)}','${id(3)}','${id(11)}','${id(100)}','${id(101)}','active',6000),
        ('${id(43)}','${id(4)}','${id(12)}','${id(100)}','${id(101)}','active',200000),
        ('${id(44)}','${id(5)}','${id(10)}','${id(101)}','${id(101)}','planned',200000);
      insert into rider_condition_states(rider_id,season_day_id,form,fatigue,morale) select id,'${id(201)}',81,20,60 from riders;
    `);
  }
  const settle=async(day,time)=>{
    await db.query('update seasons set current_day_number=$1 where status=\'active\'',[day>28?day-28:day]);
    return db.query('select private.settle_team_financial_morale($1) result',[at(day,time)]).then(r=>r.rows[0].result);
  };
  const events=rider=>db.query("select requested_delta,applied_delta,metadata from rider_morale_events where rider_id=$1 and source_type='financial_anxiety' order by source_reference",[id(rider)]).then(r=>r.rows);
  const latest=rider=>db.query('select morale,form,fatigue from rider_condition_states where rider_id=$1 order by updated_at desc,season_day_id desc limit1'.replace('limit1','limit 1'),[id(rider)]).then(r=>r.rows[0]);
  const streak=team=>db.query('select consecutive_days from private.team_financial_morale_states where team_id=$1',[id(team)]).then(r=>r.rows[0]?.consecutive_days??0);
  const debit=(rider,season=100)=>db.query('select applied_debit from private.rider_financial_morale_debits where rider_id=$1 and season_id=$2',[id(rider),id(season)]).then(r=>Number(r.rows[0]?.applied_debit??0));
  const balance=amount=>db.query('update team_seasons set opening_cash_balance=$1 where id=$2',[amount,id(20)]);
  const run=async(from,to)=>{for(let d=from;d<=to;d++)await settle(d);};

  await reset();
  equal((await settle(1,'07:59')).assessed,false);
  equal(await streak(10),0);
  equal((await settle(1)).warnings,2);
  equal((await settle(1,'22:00')).assessed,false);
  await settle(2);equal((await events(1)).length,0);
  await settle(3);equal((await events(1)).map(e=>Number(e.applied_delta)),[-2]);
  equal((await events(2)).map(e=>Number(e.applied_delta)),[-2]); // salary has no influence
  equal((await events(3)).map(e=>Number(e.applied_delta)),[-3]);
  equal((await events(4)).length,0);equal((await events(5)).length,0); // amateurs and planned contracts
  equal(Number((await latest(1)).form),81);equal((await latest(1)).fatigue,20);
  equal((await db.query("select count(*)::int count from sporting_director_messages where source_reference like 'financial-anxiety-warning:%'")).rows[0].count,2);
  await settle(2);equal(await streak(10),3); // an out-of-order retry cannot rewind anything

  for(const [amount,loss] of [[-9999.99,0],[-10000,1],[-49999.99,1],[-50000,2],[-149999.99,2],[-150000,3]]){
    await reset(amount);await run(1,3);equal(await debit(1),loss);
  }
  // Only consecutive observed dates count. An unavailable maintenance day is
  // never reconstructed using today's balance or charged to a new recruit.
  await reset();await settle(1);await settle(3);equal(await streak(10),1);equal(await debit(1),0);
  await run(4,5);equal(await debit(1),2);
  await balance(-9999);await settle(6);equal(await streak(10),0);equal(Number((await latest(1)).morale),58);
  await balance(-50000);await run(7,9);equal(await debit(1),4);equal(await streak(10),3);

  // Real receipts plus every known due payment, excluding cancelled and future
  // instalments; stale cached cash must never manufacture or hide a deficit.
  await reset(40000);
  await db.exec(`insert into team_finance_transactions(team_season_id,day_number,amount,status) values
    ('${id(20)}',1,-100000,'pending'),('${id(20)}',7,500000,'pending'),('${id(20)}',1,999999,'cancelled');`);
  await run(1,3);equal(await debit(1),2);
  await reset(-150000);
  await db.exec(`insert into team_finance_transactions(team_season_id,day_number,amount,status) values
    ('${id(20)}',1,200000,'pending');`);
  await run(1,3);equal(await debit(1),0);
  equal((await db.query('select status from team_finance_transactions limit1'.replace('limit1','limit 1'))).rows[0].status,'pending');

  // Use the real DF entitlement SQL: due salary savings prevent a false debt,
  // including overdue payments; actual/cancelled receipts are never duplicated.
  const hireDirector=async(withSalaryTalent=true)=>{
    await db.exec(`insert into staff_members values('${id(60)}','financial_director',5,null);
      insert into staff_contracts values('${id(61)}','${id(60)}','${id(10)}','active','1999-01-01');`);
    if(withSalaryTalent)await db.exec(`insert into staff_member_talents values('${id(60)}','finance_rider_salary','1999-01-01');`);
  };
  const salaryDue=()=>db.exec(`insert into team_finance_transactions(id,team_season_id,season_day_id,day_number,amount,status,category,source_reference)
    values('${id(70)}','${id(20)}','${id(207)}',7,-100000,'pending','rider_salary','rider-salary:${id(40)}:${id(100)}:1');`);
  await reset(89500);await hireDirector();await salaryDue();await run(7,9);equal(await debit(1),0);
  equal((await db.query('select count(*)::int count from private.get_team_financial_director_projection($1) where day_number<=9',[id(20)])).rows[0].count,0);
  equal(Number((await db.query('select sum(amount) total from private.get_team_financial_morale_due_credits($1) where day_number<=9',[id(20)])).rows[0].total),10000);
  await reset(89500);await hireDirector();await salaryDue();
  await db.exec(`insert into team_finance_transactions(team_season_id,day_number,amount,status,source_reference)
    values('${id(20)}',7,10000,'posted','financial-director:salary-savings:${id(70)}');`);
  await run(7,9);equal(await debit(1),0);
  equal((await db.query('select count(*)::int count from private.get_team_financial_morale_due_credits($1) where day_number<=9',[id(20)])).rows[0].count,0);
  await reset(89500);await hireDirector();await salaryDue();
  await db.exec(`insert into team_finance_transactions(team_season_id,day_number,amount,status,source_reference)
    values('${id(20)}',7,10000,'cancelled','financial-director:salary-savings:${id(70)}');`);
  await run(7,9);equal(await debit(1),1);
  await reset(-10500);await hireDirector(false);await run(1,3);equal(await debit(1),1); // future DF daily income does not rescue today's balance

  // The actual loss cap is shared by all episodes and clubs, never salary or
  // contract based. A transfer cannot create a fresh allowance.
  await reset(-150000);await run(1,12);equal(await debit(1),12);equal(Number((await latest(1)).morale),48);
  await db.exec(`update rider_contracts set team_id='${id(11)}' where rider_id='${id(1)}';`);
  await run(13,15);equal(await debit(1),12);equal((await events(1)).length,4);
  await reset(-150000);
  await db.exec(`insert into private.rider_financial_morale_debits values('${id(1)}','${id(100)}',11);`);
  await run(1,3);equal(await debit(1),12);equal(Number((await events(1))[0].applied_delta),-1);
  await reset(-150000);
  await db.exec(`update rider_condition_states set morale=0.5 where rider_id='${id(1)}';`);
  await run(1,3);equal(await debit(1),0.5);equal(Number((await latest(1)).morale),0);
  await run(4,6);equal(await debit(1),0.5); // clipping at zero spends no fictitious allowance
  await db.exec(`update rider_condition_states set morale=60 where rider_id='${id(1)}';`);
  await run(7,9);equal(await debit(1),3.5);

  // Losing professional status suspends and resets the streak. A new season
  // renews the cap, while an uninterrupted real-date streak can cross J28/J1.
  await reset();await run(1,2);
  await db.exec(`update team_sponsor_contracts set status='completed' where team_id='${id(10)}';`);
  await settle(3);equal(await streak(10),0);equal(await debit(1),0);
  await db.exec(`update team_sponsor_contracts set status='active' where team_id='${id(10)}';`);
  await settle(4);equal(await streak(10),1);equal(await debit(1),0);
  await reset();await settle(28);
  await db.exec(`update seasons set status='completed' where id='${id(100)}';update seasons set status='active' where id='${id(101)}';
    update team_seasons set status='active' where id='${id(23)}';
    insert into private.rider_financial_morale_debits values('${id(1)}','${id(100)}',12);`);
  await run(29,30);equal(await streak(10),3);equal(await debit(1,101),2);equal(await debit(1,100),12);
  // Activation is forward-only even if a past date would have been insolvent.
  await reset();await db.exec("update private.team_financial_morale_control set effective_from_date='2000-01-05'");
  await run(1,4);equal(await streak(10),0);await settle(5);equal(await streak(10),1);equal(await debit(1),0);

  equal((await db.query(`select proacl::text acl from pg_proc where oid='public.apply_rider_morale_event(uuid,uuid,text,text,numeric,text,jsonb)'::regprocedure`)).rows[0].acl,acl);
  for(const role of ['anon','authenticated','service_role']){
    equal((await db.query("select has_function_privilege($1,'private.settle_team_financial_morale(timestamptz)','execute') allowed",[role])).rows[0].allowed,false);
    equal((await db.query("select has_function_privilege($1,'private.get_team_financial_morale_due_credits(uuid)','execute') allowed",[role])).rows[0].allowed,false);
    for(const table of ['team_financial_morale_control','team_financial_morale_states','rider_financial_morale_debits']){
      equal((await db.query('select has_table_privilege($1,$2,\'SELECT,INSERT,UPDATE,DELETE\') allowed',[role,`private.${table}`])).rows[0].allowed,false);
    }
    equal((await db.query("select has_function_privilege($1,'public.settle_due_team_financial_morale()','execute') allowed",[role])).rows[0].allowed,role==='service_role');
  }
  const def=(await db.query(`select pg_get_functiondef('public.apply_rider_morale_event(uuid,uuid,text,text,numeric,text,jsonb)'::regprocedure) definition`)).rows[0].definition;
  for(const source of ['race_load','consumable','locker_room_favorite','international_callup_refusal','financial_anxiety'])equal(def.includes(`'${source}'`),true);
  let scale;
  if(process.argv.includes('--scale')){
    await reset(-150000);
    await db.exec(`
      insert into teams select ('00000000-0000-4000-8000-'||lpad((3000+n)::text,12,'0'))::uuid,'active' from generate_series(1,100)n;
      insert into team_seasons(id,team_id,season_id,status,opening_cash_balance,cash_balance)
      select ('00000000-0000-4000-8000-'||lpad((4000+n)::text,12,'0'))::uuid,
        ('00000000-0000-4000-8000-'||lpad((3000+n)::text,12,'0'))::uuid,'${id(100)}','active',-150000,-150000 from generate_series(1,100)n;
      insert into team_sponsor_contracts(team_id,role,status)
      select ('00000000-0000-4000-8000-'||lpad((3000+n)::text,12,'0'))::uuid,'principal','active' from generate_series(1,100)n;
      insert into riders select ('00000000-0000-4000-8000-'||lpad((50000+n)::text,12,'0'))::uuid from generate_series(1,2000)n;
      insert into rider_contracts(id,rider_id,team_id,start_season_id,end_season_id,status,salary_per_season)
      select ('00000000-0000-4000-8000-'||lpad((70000+n)::text,12,'0'))::uuid,
        ('00000000-0000-4000-8000-'||lpad((50000+n)::text,12,'0'))::uuid,
        ('00000000-0000-4000-8000-'||lpad((3001+(n-1)/20)::text,12,'0'))::uuid,'${id(100)}','${id(101)}','active',10000
      from generate_series(1,2000)n;
    `);
    await run(1,2);
    const started=performance.now(),result=await settle(3);
    equal(result.riders,2003);
    scale={clubs:102,riders:result.riders,penaltyDayMs:Math.round(performance.now()-started)};
    const retry=performance.now();equal((await settle(3)).assessed,false);
    scale.alreadyAssessedMs=Math.round(performance.now()-retry);
  }
  console.log(JSON.stringify({isolatedPostgres:true,checks,productionConnections:0,scale}));
}catch(error){console.error(JSON.stringify({message:error.message,detail:error.detail,hint:error.hint,where:error.where,stack:error.stack?.split('\n').slice(-4)}));process.exitCode=1;}
finally{await db.close();}
