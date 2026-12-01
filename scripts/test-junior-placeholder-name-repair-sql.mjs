// Isolated PostgreSQL/WASM only: no network or production connection.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
const modulePath=process.argv[2]??'C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js';
assert.ok(isAbsolute(modulePath)&&modulePath.replaceAll('\\','/').endsWith('/@electric-sql/pglite/dist/index.js'));
const {PGlite}=await import(pathToFileURL(modulePath).href);
const source=name=>readFileSync(new URL('../supabase/migrations/'+name+'.sql',import.meta.url),'utf8');
const repair=source('20261201214600_repair_fra_junior_placeholder_name');
const guard=source('20261201214530_guard_generated_person_names');
const candidate='4b26bbf9-a9dc-4ee9-b353-92a2c6ea67b9',academy='29a395a4-e321-428b-952d-91cc760af3ac';
const team='35061203-aa19-4986-83e1-b227cea4ecb5',country='0844f684-e83e-48c5-8b6b-8792c0b446ce';
const other='00000000-0000-4000-8000-000000000001',mission='00000000-0000-4000-8000-000000000002';
let checks=0;
const check=(actual,expected)=>{assert.deepEqual(actual,expected);checks++;};
for(const scenario of ['repair','missing','mismatch']){
 const db=new PGlite();
 try{
  await db.exec(`create schema private;create role anon;create role authenticated;create role service_role;
   create table youth_scouting_missions(id uuid primary key,team_id uuid);
   create table youth_scouting_candidates(id uuid primary key,mission_id uuid,country_id uuid,first_name text,last_name text,status text default 'signed',rating numeric default 4.25);
   create table youth_academy_riders(id uuid primary key,candidate_id uuid,team_id uuid,country_id uuid,first_name text,last_name text,morale int default 60,rating numeric default 4.25,status text default 'active',updated_at timestamptz default now());
   create table riders(id uuid primary key,first_name text,last_name text);
   create table staff_members(id uuid primary key,first_name text,last_name text);`);
  if(scenario!=='missing'){
   await db.query('insert into youth_scouting_missions values($1,$2)',[mission,team]);
   await db.query("insert into youth_scouting_candidates(id,mission_id,country_id,first_name,last_name) values($1,$2,$3,'Unknown','Benmoussa'),($4,$2,$3,'Unknown','Benmoussa')",[candidate,mission,country,other]);
   await db.query("insert into youth_academy_riders(id,candidate_id,team_id,country_id,first_name,last_name) values($1,$2,$3,$4,'Unknown','Benmoussa')",[academy,candidate,team,scenario==='mismatch'?other:country]);
  }
  const rows=async table=>(await db.query(`select * from ${table} order by id`)).rows;
  const snapshot=async()=>({c:await rows('youth_scouting_candidates'),a:await rows('youth_academy_riders'),r:await rows('riders'),s:await rows('staff_members')});
  const before=await snapshot();await db.exec(guard);
  if(scenario==='mismatch'){
   await assert.rejects(()=>db.exec(repair),/Unexpected junior identity/);checks++;
   await db.exec('rollback');check(await snapshot(),before);
  }else{
   await db.exec(repair);const after=await snapshot();
   if(scenario==='missing')check(after,before);
   else{
    check(after.c.find(row=>row.id===candidate).first_name,'Fakhreddine');
    check(after.a[0].first_name,'Fakhreddine');
    check(after.c.find(row=>row.id===other),before.c.find(row=>row.id===other));
    const unchanged=row=>Object.fromEntries(Object.entries(row).filter(([key])=>!['first_name','updated_at'].includes(key)));
    check(unchanged(after.c.find(row=>row.id===candidate)),unchanged(before.c.find(row=>row.id===candidate)));
    check(unchanged(after.a[0]),unchanged(before.a[0]));check(after.r,[]);check(after.s,[]);
    await db.exec(repair);check(await snapshot(),after);
   }
  }
 }finally{await db.close();}
}
console.log(JSON.stringify({isolatedRepairAssertions:checks,atomicIdentityRepair:true,idempotent:true,otherFieldsPreserved:true,productionAccess:false}));
