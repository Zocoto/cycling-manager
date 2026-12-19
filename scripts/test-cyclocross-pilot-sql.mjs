// Offline, isolated PostgreSQL. No live credentials, schemas or fixtures.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const { PGlite } = await import(pathToFileURL(process.argv[2] ?? "C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js").href);
const db = new PGlite();
const sql = readFileSync(new URL("../supabase/migrations/20261219133000_cyclocross_private_pilot.sql", import.meta.url), "utf8");
const upgrade = readFileSync(new URL("../supabase/migrations/20261219134500_cyclocross_four_riders.sql", import.meta.url), "utf8");
const compact = readFileSync(new URL("../supabase/migrations/20261219155000_cyclocross_compact_live.sql", import.meta.url), "utf8");
const testClock = source => source.replace("v_clock := clock_timestamp();","v_clock := current_setting('cx.clock')::timestamptz;");
const [member,other] = sql.match(/[a-f0-9-]{36}/g);
const uid = (n) => "10000000-0000-4000-8000-" + String(n).padStart(12, "0");
const command = (kind,raceId,rest) => ({ kind,raceId,...rest });
await db.exec(`
create schema private;
create role anon; create role authenticated; create role service_role;
create table public.seasons (id uuid, game_year int, starts_on date,ends_on date,status text);
create table public.sporting_directors(id uuid,auth_user_id uuid,status text);
create table public.team_manager_assignments(sporting_director_id uuid,team_id uuid,status text,role text,created_at timestamptz default now());
create table public.teams(id uuid,internal_name text,status text);
create table public.team_seasons(team_id uuid,season_id uuid,display_name text);
create table public.riders(id uuid,first_name text,last_name text,status text);
create table public.rider_contracts(rider_id uuid,team_id uuid,status text,left_season_id uuid,left_day_number int);
create table public.rider_season_ratings(rider_id uuid,season_id uuid,cobbles int,downhill int,prologue int,acceleration int,sprint int,flat int,hills int,mountain int,endurance int,resistance int);
create table public.season_days(id uuid,season_id uuid,day_number int);
create table public.stages(season_day_id uuid, status text,departure_at timestamptz);
insert into public.seasons values ('${uid(1)}',6,'2026-12-04','2026-12-31','active');
`);
for (const [k,account] of [member,other,uid(99)].entries()){
  const team=uid(k+10);
  await db.exec(`
  insert into public.sporting_directors values ('${team}','${account}','active');
  insert into public.team_manager_assignments values ('${team}','${team}','active','general_manager');
  insert into public.teams values ('${team}','Team ${k}','active');
  `);
  for(const n of [0,1,2,3,4]){
    const id=uid(n<2 ? 20+k*2+n : 40+k*3+n-2);
    await db.exec(`
    insert into public.riders values ('${id}','Test','Rider ${n}','active');
    insert into public.rider_contracts values ('${id}','${team}','active');
    insert into public.rider_season_ratings values ('${id}','${uid(1)}',78,75,77,82,81,73,71,68,82,79);`);
  }
}
await db.exec(testClock(sql));
const at = (time) => db.exec("set cx.clock = '2026-12-19 "+time+"+01'");
const run = async(account,request=null) => (await db.query("select public.cx_pilot_session($1,$2) as data",[account,request?JSON.stringify(request):null])).rows[0].data;
await at("19:58:00");
await db.exec("set role authenticated");
await assert.rejects(run(member), /permission denied/);
await assert.rejects(db.query("select * from private.cx_pilot_entries"),/permission denied/);
await db.exec("reset role; set role service_role;");
await assert.rejects(run(uid(99)),/CX_FORBIDDEN/);
const initial = await run(member);
assert.equal(initial.roster.length,5);
assert.equal(initial.races.length,3);
const id=initial.races[0].id;
assert.equal(initial.races[0].start,Date.parse("2026-12-19T19:00:00Z"));
const register = (ids) => command("register",id,{riderIds:ids.map(uid)});
const order = (i,tick=0) => command("orders",id,{tick,orders:{[uid(i)]:{action:"attack",effort:90}}});
await assert.rejects(run(member,register([20,22])),/CX_INVALID/);
await assert.rejects(run(member,register([20,20])),/CX_INVALID/);
await run(member,register([20,21]));
assert.equal((await run(member,register([]))).races[0].entries.length,0);
await run(member,register([20,21]));
await run(other,register([22,23]));
await db.exec(`reset role; update public.rider_contracts set status='ended' where rider_id='${uid(22)}'; set role service_role;`);
assert.equal((await run(member)).races[0].entries.length,1);
await db.exec(`reset role; update public.rider_contracts set status='active'; set role service_role;`);
await run(other,register([22,23]));

// Apply the upgrade to a populated MVP, with two pairs and a prior race log.
const previous = await run(member);
await db.exec(`reset role;
insert into private.cx_pilot_entries
select 'past',team_id,riders,true from private.cx_pilot_entries where team_id='${uid(10)}';
insert into private.cx_pilot_orders values ('past','${uid(10)}',0,'{"${uid(20)}":{"action":"protect","effort":80}}');`);
const past = () => db.query("select * from private.cx_pilot_entries join private.cx_pilot_orders using (race_id,team_id) where race_id='past'");
const before = await past();
assert.equal(before.rows.length,1);
await db.exec(testClock(upgrade));
assert.deepEqual((await past()).rows,before.rows);
await db.exec("set role authenticated");
await assert.rejects(run(member), /permission denied/);
await assert.rejects(db.query("select * from private.cx_pilot_orders"),/permission denied/);
await db.exec("reset role; set role service_role;");
await assert.rejects(run(uid(99)),/CX_FORBIDDEN/);
assert.deepEqual(await run(member),previous);
for (const ids of [[20], [20,21,40,41,42], [20,21,20], [20,21,40,21], [20,21,40,22]]) {
  await assert.rejects(run(member,register(ids)),/CX_INVALID/);
}
assert.equal((await run(member,register([]))).races[0].entries.length,1);
const trio = await run(member,register([40,21,20]));
assert.deepEqual(trio.races[0].entries[0].map(r=>r.id),[40,21,20].map(uid));
const four = register([20,21,40,41]);
await run(member,four);
await db.exec(`reset role; update public.rider_contracts set status='ended' where rider_id='${uid(41)}'; set role service_role;`);
assert.equal((await run(member)).races[0].entries.length,1);
await db.exec("reset role; update public.rider_contracts set status='active'; set role service_role;");
assert.deepEqual((await run(member,four)).races[0].entries[0].map(r=>r.id),four.riderIds);
// A legacy session, active registrations and past commands survive the live optimisation.
const legacy = await run(member);
await db.exec("reset role");
await db.exec(testClock(compact));
assert.deepEqual((await past()).rows,before.rows);
const frame = (fromTick, raceId=id) => command("frame",raceId,{fromTick});
const ack = (i,tick=0) => ({...order(i,tick),compact:true});
for (const role of ["anon","authenticated"]) {
  await db.exec("reset role; set role "+role);
  await assert.rejects(run(member,frame(0)),/permission denied/);
  await assert.rejects(run(member,ack(20)),/permission denied/);
}
await db.exec("reset role; set role service_role;");
assert.deepEqual(await run(member),legacy);
await assert.rejects(run(uid(99),frame(0)),/CX_FORBIDDEN/);
await assert.rejects(run(uid(99),ack(20)),/CX_FORBIDDEN/);
await assert.rejects(run(member,frame(0)),/CX_INVALID/);
await assert.rejects(run(member,frame(0,"past")),/CX_INVALID/);
await assert.rejects(run(member,ack(20)),/CX_LATE/);
const nextRace = legacy.races[1].id;
await run(other,{...register([43,44]),raceId:nextRace});
await db.exec(`reset role; update public.rider_contracts set status='ended' where rider_id='${uid(44)}'; set role service_role;`);
await assert.rejects(run(member,order(20)),/CX_LATE/);
await at("20:00:00");
const opening = await run(member,frame());
assert.deepEqual(opening,{teamId:legacy.teamId,now:legacy.races[0].start,fromTick:0,roster:[],races:[legacy.races[0]]});
for (const invalid of [-1,1,1.2,97,999999999999,null,"0",{},false]) {
  await assert.rejects(run(member,frame(invalid)),/CX_INVALID/);
}
await assert.rejects(run(member,frame(0,nextRace)),/CX_INVALID/);
await assert.rejects(run(member,ack(22)),/CX_INVALID/);
await assert.rejects(run(member,ack(42)),/CX_INVALID/);
await assert.rejects(run(member,ack(20,1)),/CX_LATE/);
assert.deepEqual(await run(member,ack(20)),{teamId:legacy.teamId,now:opening.now,accepted:true});
assert.deepEqual((await run(member,frame(0))).races[0].log,[[0,order(20).orders]]);
assert.deepEqual((await run(other,frame(0))).races[0].log,[]);
// Neither fast path removes an unrelated future registration; a full read revalidates it.
await db.exec("reset role");
const locked = await db.query("select race_id,locked from private.cx_pilot_entries where race_id in ($1,$2)",[id,nextRace]);
assert.equal(locked.rows.filter(e=>e.race_id===id && e.locked).length,2);
assert.equal(locked.rows.filter(e=>e.race_id===nextRace && !e.locked).length,1);
await db.exec("set role service_role");
assert.equal((await run(member)).races[1].entries.length,0);
await db.exec(`reset role; update public.team_manager_assignments set status='ended' where team_id='${uid(10)}'; set role service_role;`);
await assert.rejects(run(member,frame(0)),/CX_FORBIDDEN/);
await assert.rejects(run(member,ack(20)),/CX_FORBIDDEN/);
await db.exec("reset role; update public.team_manager_assignments set status='active'; set role service_role;");
await assert.rejects(run(member,register([])),/CX_LATE/);
await assert.rejects(run(member,order(22)),/CX_INVALID/);
await assert.rejects(run(member,order(42)),/CX_INVALID/); // owned but not registered
const send = (orders,tick=0) => run(member,command("orders",id,{tick,orders}));
const actions = {
  [uid(20)]: { action:"respond",effort:85 },
  [uid(21)]: { action:"sprint",effort:100 },
  [uid(40)]: { action:"protect",effort:70,targetId:uid(20) },
  [uid(41)]: { action:"follow",effort:80,targetId:"bot-demo-4" },
};
for (const invalid of [
  { ...actions,...order(42).orders },
  { ...order(20).orders,...order(21).orders,...order(40).orders,...order(22).orders },
  ...[undefined,uid(40),uid(42),uid(22),"bot-demo-4"].map(targetId=>({[uid(40)]:{...actions[uid(40)],targetId}})),
  ...[undefined,uid(41),"bot-demo-3","bot-demo-20"].map(targetId=>({[uid(41)]:{...actions[uid(41)],targetId}})),
  ...[-1,80.5,101,"90",null].map(effort=>({[uid(20)]:{action:"sprint",effort}})),
]) {
  await assert.rejects(send(invalid),/CX_INVALID/);
  await assert.rejects(run(member,command("orders",id,{tick:0,orders:invalid,compact:true})),/CX_INVALID/);
}
await run(member,order(20));
await run(member,order(21));
assert.deepEqual((await send(actions)).races[0].log,[[0,actions]]);
assert.equal((await run(other)).races[0].log.length,0);
await run(other,order(22));
await at("20:00:05");
await assert.rejects(run(member,order(20)),/CX_LATE/);
await assert.rejects(run(member,ack(20)),/CX_LATE/);
const resolved=await run(other);
assert.equal(resolved.races[0].log.length,2);
assert.deepEqual(resolved.races[0].log[0],[0,actions]);
assert.deepEqual((await run(other,frame(0))).races,[resolved.races[0]]);
assert.deepEqual((await run(other,frame(1))).races[0].log,[]);
await send({[uid(40)]:{action:"follow",targetId:uid(22),effort:70}},1);
await send({[uid(41)]:{action:"follow",targetId:uid(40),effort:70}},1);
await send({},1);
const fullReply = await run(other,{...order(23,1),compact:false});
assert.equal(fullReply.races.length,3);
assert.deepEqual(fullReply.roster,resolved.roster);
assert.deepEqual((await run(member,frame(1))).races[0].log,[[1,{}]]);
assert.deepEqual((await run(other,frame(1))).races[0].log,[[1,order(23,1).orders]]);
await at("20:00:10");
const incremental=await run(other,frame(1));
assert.equal(incremental.fromTick,1);
assert.deepEqual(incremental.races[0].log,[[1,{}],[1,order(23,1).orders]]);
assert.deepEqual((await run(other,frame(0))).races[0].log,[...resolved.races[0].log,...incremental.races[0].log]);
await at("20:08:00");
await db.exec("reset role; update public.rider_contracts set status='ended'; set role service_role;");
assert.equal((await run(member)).races[0].entries.length,2);
assert.deepEqual((await run(member,frame(96))).races[0].log,[]);
await assert.rejects(run(member,frame(97)),/CX_INVALID/);
await assert.rejects(run(member,ack(20,96)),/CX_LATE/);
await assert.rejects(run(member,order(21,96)),/CX_LATE/);
await db.exec(`reset role;
insert into public.season_days values ('${uid(31)}','${uid(1)}',19);
insert into public.stages values ('${uid(31)}','planned','2026-12-22 16:00+01');`);
assert.equal((await run(member)).races.length,2);
await db.exec("update public.seasons set game_year=7,starts_on='2027-01-01',ends_on='2027-02-04',id=gen_random_uuid()");
await assert.rejects(run(member,frame(0)),/CX_INVALID/);
const rollover = await run(other);
assert.equal(rollover.races.length,3);
const emptyRace = rollover.races[0];
assert.equal(emptyRace.entries.length,0);
await db.exec(`set cx.clock = '${new Date(emptyRace.start).toISOString()}'; set role service_role;`);
await assert.rejects(run(other,frame(0,emptyRace.id)),/CX_INVALID/);
assert.deepEqual((await run(other)).races[0],emptyRace);
await db.close();
console.log("CX private pilot — upgrades, 2–4 riders, permissions, deadlines, ACKs, incremental frames, privacy and rollover OK");
