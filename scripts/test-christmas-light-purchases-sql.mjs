// Isolated PostgreSQL/WASM only: never connects to Supabase or production.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const {PGlite}=await import(pathToFileURL(process.argv[2]??'C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js').href);
const db=new PGlite();
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
let checks=0,request=10000;
const check=(actual,expected,label)=>{assert.deepEqual(actual,expected,label);checks++;};
const scalar=async(sql,params=[])=>Object.values((await db.query(sql,params)).rows[0])[0];
const number=async(sql,params=[])=>Number(await scalar(sql,params));
const action=(user,kind,payload={},req=id(request++))=>scalar('select public.christmas_action($1,$2,$3,$4::jsonb)',[id(user),req,kind,JSON.stringify(payload)]);
const buy=(user,quantity,req)=>action(user,'buy-lights',{quantity},req);
const balance=user=>number('select coins from public.christmas_wallets where user_id=$1',[id(user)]);
const personal=user=>number('select personal_lights from public.christmas_wallets where user_id=$1',[id(user)]);
const purchased=user=>number('select purchased_lights from public.christmas_wallets where user_id=$1',[id(user)]);
const snapshot=()=>scalar(`select jsonb_build_object(
 'wallets',(select jsonb_agg(to_jsonb(w) order by w.user_id) from public.christmas_wallets w),
 'edition',(select to_jsonb(e) from public.christmas_editions e),
 'ledger',(select jsonb_agg(to_jsonb(l) order by l.user_id,l.source) from public.christmas_ledger l),
 'requests',(select jsonb_agg(to_jsonb(r) order by r.user_id,r.id) from public.christmas_requests r),
 'runs',(select count(*) from public.christmas_runs),
 'grants',(select count(*) from public.christmas_grants))`);
async function state(user){await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(user)]);return scalar('select public.get_current_christmas_state()');}
async function clock(at){await db.query('update private.test_time set at=$1::timestamptz',[at]);}
async function rejects(fn,pattern){await assert.rejects(fn,pattern);checks++;}
const fund=(user,amount)=>db.query('select private.christmas_credit($1,$2,$3)',[id(user),`fixture-funds:${request++}`,amount]);

try{
await db.exec(`set timezone='UTC';create role anon;create role authenticated;create role service_role;
 create schema auth;create schema private;create table auth.users(id uuid primary key);
 create function auth.uid()returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table private.test_time(at timestamptz);insert into private.test_time values('2026-12-01 10:00Z');
 create function private.test_now()returns timestamptz language sql stable as $$select at from private.test_time$$;
 create table sporting_directors(id uuid primary key,auth_user_id uuid,status text,display_name text,username text);
 create table teams(id uuid primary key,status text);
 create table team_manager_assignments(team_id uuid,sporting_director_id uuid,status text,role text);
 create table riders(id uuid primary key,first_name text,last_name text,status text);
 create table rider_contracts(team_id uuid,rider_id uuid,status text);`);
for(let n=1;n<=6;n++){
 await db.query('insert into auth.users values($1)',[id(n)]);
 await db.query("insert into sporting_directors values($1,$2,'active',$3,$3)",[id(100+n),id(n),'DS'+n]);
 await db.query("insert into teams values($1,'active')",[id(200+n)]);
 await db.query("insert into team_manager_assignments values($1,$2,'active','general_manager')",[id(200+n),id(100+n)]);
}
const original=readFileSync(new URL('../supabase/migrations/20261127190000_create_christmas_event.sql',import.meta.url),'utf8');
await db.exec(original.replaceAll('clock_timestamp()','private.test_now()'));
await db.exec(`create table private.deliveries(user_id uuid,source text,item_id text,quantity int,unique(user_id,source));
 create function private.christmas_deliver_reward(p_user uuid,p_source text,p_item text,p_quantity int)returns void language plpgsql as $$begin
 insert into private.deliveries values(p_user,p_source,p_item,p_quantity)on conflict do nothing;
 update public.christmas_wallets set inventory=jsonb_set(inventory,array[p_item],to_jsonb(coalesce((inventory->>p_item)::int,0)+p_quantity))where edition_id='christmas-2026'and user_id=p_user;
 end$$;
 create function private.christmas_use_item(p_user uuid,p_item text,p_payload jsonb)returns jsonb language sql as $$select jsonb_build_object('message','used')$$;`);
const catalogue=JSON.parse(readFileSync(new URL('../data/christmas-2026-catalog.json',import.meta.url),'utf8'));
for(const item of catalogue.items)await db.query('insert into christmas_catalog(id,name,category,slot,price,max_obtained,source,effect)values($1,$2,$3,$4,$5,$6,$7,$8::jsonb)',[item.id,item.name,item.category,item.slot??null,item.price??null,item.category==='portrait'?1:null,item.source??null,JSON.stringify(item.delivery??{})]);
for(const tier of catalogue.milestones)await db.query('insert into christmas_milestones values($1,$2,$3,$4::jsonb)',[tier.goal,tier.name,tier.grelots,JSON.stringify(tier.items)]);
await db.query("insert into christmas_contributor_prizes values(1,1,'cuissard-quatre-saisons'),(2,3,'cadre-traineau-renne')");
await action(1,'join');await fund(1,2000);
await db.query("update public.christmas_wallets set personal_lights=7 where user_id=$1",[id(1)]);
await db.exec("update public.christmas_editions set total_lights=7,participants=1");
// Reproduce unrelated changes already made by another delivery. An additive
// migration must preserve those function branches and read-model properties.
await db.exec(`do $$declare definition text;begin
 definition:=pg_get_functiondef('public.christmas_action(uuid,uuid,text,jsonb)'::regprocedure);
 execute replace(definition,' elsif p_kind=''buy''then',E' elsif p_kind=''parallel-marker''then\n  v_result:=jsonb_build_object(''parallelMarker'',true);\n elsif p_kind=''buy''then');
 definition:=pg_get_functiondef('public.get_current_christmas_state()'::regprocedure);
 execute replace(definition,'''state'',v_phase','''parallelFlag'',true,''state'',v_phase');end$$;`);
const beforeMigration=await snapshot();
const beforeCatalog=await scalar('select jsonb_agg(to_jsonb(c) order by c.id) from christmas_catalog c');
const beforeSettlement=await scalar("select pg_get_functiondef('public.settle_christmas_event()'::regprocedure)");
await db.exec(readFileSync(new URL('../supabase/migrations/20261202150000_buy_christmas_tree_lights.sql',import.meta.url),'utf8'));
check(await balance(1),2000,'Migration preserves balances');
check(await personal(1),7,'Migration preserves all existing earned lights');
check(await purchased(1),0,'Historical lights are never reclassified as purchases');
check(await number('select total_lights from public.christmas_editions'),7,'Migration does not add community lights');
check(await scalar('select jsonb_agg(to_jsonb(c) order by c.id) from christmas_catalog c'),beforeCatalog,'Migration leaves every shop and gift item unchanged');
check(await scalar("select pg_get_functiondef('public.settle_christmas_event()'::regprocedure)"),beforeSettlement,'Existing settlement logic remains unchanged');
check(await action(1,'parallel-marker'),{parallelMarker:true},'Parallel changes to action branches are preserved');
check((await state(1)).parallelFlag,true,'Parallel state properties are preserved');
check((await state(2)).purchasedLights,0,'Read state exposes a zero purchase total before enrollment');
check(await number('select count(*) from christmas_wallets'),1,'Read-only state does not create wallets');
check(beforeMigration.wallets.length,1,'Pre-migration fixture contains one real existing participant');

const purchaseId=id(request++);
const result=await buy(1,3,purchaseId);
check(result,{message:'Lumières ajoutées au sapin.',quantity:3,lights:3,cost:3},'Every purchased light costs exactly one Grelot');
check(await balance(1),1997,'Only the purchased quantity is debited');
check(await personal(1),10,'Purchased lights add to earned lights');
check(await purchased(1),3,'The purchase-only total is tracked separately');
check(await number('select total_lights from christmas_editions'),10,'Purchase adds exactly the same lights to the community');
check(await number('select participants from christmas_editions'),1,'An existing contributor is not counted twice');
check(await number('select count(*) from christmas_runs'),0,'A purchase does not fabricate a run or a daily score');
check(await number('select count(*) from christmas_grants'),0,'Lights create no inventory grant');
check((await state(1)).quantities,{},'Lights do not appear in the consumables inventory');
check((await state(1)).runs,{},'Purchases do not modify any daily run history');
check((await state(1)).purchasedLights,3,'Authenticated refresh exposes the persistent purchase total');
check((await state(1)).personalLights,10,'Authenticated refresh includes both contribution sources');
check(await number("select delta from christmas_ledger where source=$1",['buy-lights:'+purchaseId]),-3,'Ledger records a matching debit');
const afterPurchase=await snapshot();
check(await buy(1,3,purchaseId),result,'A repeated request returns the committed result');
check(await snapshot(),afterPurchase,'A retry cannot debit or illuminate twice');
await rejects(()=>buy(1,4,purchaseId),/autrement/);
check(await snapshot(),afterPurchase,'Reusing the request ID for another quantity is atomic');
await rejects(()=>action(1,'buy',{item:'lueurs-velodrome'},purchaseId),/autrement/);
check(await snapshot(),afterPurchase,'A request cannot be reused as a normal purchase');

for(const quantity of [undefined,null,0,-1,1.5,10001,1000000000,'1','1.0',true,{},[],1e100]){
 const before=await snapshot();
 await rejects(()=>buy(1,quantity),/Quantité de lumières invalide/);
 check(await snapshot(),before,`Invalid quantity ${String(quantity)} cannot mutate any state`);
}
await rejects(()=>action(1,'buy-lights',{quantity:1,item:'forged'}),/Quantité de lumières invalide/);
const insufficient=await snapshot();
await rejects(()=>buy(1,1998),/Grelots insuffisants/);
check(await snapshot(),insufficient,'Insufficient balance rolls back request, ledger and all counters');
await rejects(()=>buy(2,1),/Grelots insuffisants/);
check(await number('select count(*) from christmas_wallets'),1,'A failed first purchase leaves no enrollment behind');
await action(2,'join');await fund(2,10000);
await buy(2,10000);
check(await balance(2),0,'The maximum allowed quantity can spend the exact remaining balance');
check(await purchased(2),10000,'The documented per-purchase ceiling is inclusive');
check(await number('select participants from christmas_editions'),2,'A first purchase counts as one participant');
await fund(2,1);await buy(2,1);
check(await number('select participants from christmas_editions'),2,'Later purchases never duplicate participants');
check((await state(2)).ranking[0].userId,id(2),'Purchased lights contribute to the existing ranking');
check((await state(2)).rank,1,'A purchaser receives the correct contributor rank');
check((await state(1)).rank,2,'Other participants are ranked against the new contribution');

// The original purchases and earned lights remain functional after the patch.
const regularItem=catalogue.items.find(item=>item.id==='grelot-repechage');
const beforeRegular=await balance(1);
await action(1,'buy',{item:regularItem.id,quantity:2});
check(await balance(1),beforeRegular-2*regularItem.price,'Normal shop purchases still charge their existing prices');
check((await state(1)).quantities[regularItem.id],2,'Normal shop items retain their normal inventory delivery');
check(await personal(1),10,'Normal shop purchases never add tree lights');
const run=(await action(1,'start')).run;
const finished=await action(1,'finish',{runId:run.id,score:1100,deliveries:3,qualities:{successful:1,super:1,perfect:1},proof:{verified:true}});
check(finished.lights,6,'A real finished run still contributes according to throw quality');
check(await purchased(1),3,'Earned run lights never increase the purchased counter');
check(await personal(1),16,'Run lights and purchased lights add without overwriting each other');
check((await state(1)).runs['1'].score,1100,'Only a real run affects the daily score');
check((await state(1)).runs['1'].lights,6,'Daily run history excludes bought lights');
check(await number('select participants from christmas_editions'),2,'A first run after buying does not duplicate participants');
const beforeClaim=await balance(1);
await action(1,'tree',{goal:500});
check(await balance(1),beforeClaim+catalogue.milestones[0].grelots,'Bought lights unlock the existing collective milestones');
await action(1,'tree',{goal:500});
check(await balance(1),beforeClaim+catalogue.milestones[0].grelots,'Milestone Grelots cannot be repeatedly farmed');
check(await purchased(1),3,'Claiming milestones never alters contribution history');
check(await number('select count(*) from christmas_tree_claims'),1,'Only a valid milestone claim is created');

await action(3,'join');await fund(3,10);
await db.query("update teams set status='inactive' where id=$1",[id(203)]);
await rejects(()=>buy(3,1),/équipe active/);
check(await balance(3),10,'Ineligible DS cannot spend currency');
await db.exec('update christmas_editions set enabled=false');
await rejects(()=>buy(1,1),/pas encore ouvert/);
await db.exec('update christmas_editions set enabled=true');
await clock('2026-11-30 22:59:59Z');
await rejects(()=>buy(1,1),/pas encore ouvert/);
await clock('2026-12-31 23:00:00Z');
const beforeClose=await snapshot();
await rejects(()=>buy(1,1),/terminées/);
check(await snapshot(),beforeClose,'A purchase at closing cannot spend or contribute');
check(await buy(1,3,purchaseId),result,'Retrying a committed purchase after closing remains idempotent');
check(await snapshot(),beforeClose,'The post-close retry is still a complete no-op');

await clock('2026-12-31 23:05:01Z');
check((await scalar('select public.settle_christmas_event()')).snapshotFrozen,true,'Final contributor snapshot includes bought lights');
check(await number('select lights from christmas_final_ranks where user_id=$1',[id(2)]),10001,'Final rank freezes the full purchased contribution');
check(await number('select rank from christmas_final_ranks where user_id=$1',[id(2)]),1,'A purchased contribution can earn the existing top prize');
check(await number('select lights from christmas_final_ranks where user_id=$1',[id(1)]),16,'Final ranking combines runs and purchases once');
check((await scalar('select public.settle_christmas_event()')).finalSettled,true,'Existing settlement delivers all qualifying prizes');
check(await number("select count(*) from private.deliveries where user_id=$1 and item_id='cuissard-quatre-saisons'",[id(2)]),1,'Top contributor receives the original rank prize once');
const deliveries=await number('select count(*) from private.deliveries');
await scalar('select public.settle_christmas_event()');
check(await number('select count(*) from private.deliveries'),deliveries,'Settlement retries cannot duplicate rank or milestone gifts');

for(const role of ['anon','authenticated']){
 check(await scalar("select has_function_privilege($1,'public.christmas_action(uuid,uuid,text,jsonb)','execute')",[role]),false,`${role} cannot bypass trusted API validation`);
 check(await scalar("select has_table_privilege($1,'public.christmas_wallets','update')",[role]),false,`${role} cannot fabricate purchased lights`);
}
check(await scalar("select has_function_privilege('service_role','public.christmas_action(uuid,uuid,text,jsonb)','execute')"),true,'The trusted endpoint retains access');
check(await scalar("select has_function_privilege('authenticated','public.get_current_christmas_state()','execute')"),true,'Players retain read-only state access');
check(await scalar("select relrowsecurity from pg_class where oid='public.christmas_wallets'::regclass"),true,'Wallet RLS remains active');
check(await scalar("select prosecdef from pg_proc where oid='public.christmas_action(uuid,uuid,text,jsonb)'::regprocedure"),true,'Gateway security-definer contract remains intact');
console.log(`Christmas light purchase SQL checks passed (${checks} assertions); no network or production data used.`);
}catch(error){console.error(JSON.stringify({message:error.message,where:error.where,detail:error.detail},null,2));process.exitCode=1;}
finally{await db.close();}
