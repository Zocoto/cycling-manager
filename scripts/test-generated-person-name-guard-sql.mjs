// Isolated PostgreSQL/WASM only. No Supabase connection, credentials, network
// request or production account is used by this test harness.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {GENERATED_NAME_PLACEHOLDERS} from '../lib/rider-names/name-quality.mjs';

const modulePath=process.argv[2]??'C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js';
assert.ok(isAbsolute(modulePath)&&modulePath.replaceAll('\\','/').endsWith('/@electric-sql/pglite/dist/index.js'),'An absolute local PGlite module is required');
const {PGlite}=await import(pathToFileURL(modulePath).href);
const db=new PGlite();
const tables=['riders','staff_members','youth_scouting_candidates','youth_academy_riders'];
const roles=['authenticated','service_role'];
let checks=0,nextId=10;
const equal=(actual,expected,label)=>{assert.deepEqual(actual,expected,label);checks++;};
const rows=async(sql,params=[])=>(await db.query(sql,params)).rows;
const scalar=async(sql,params=[])=>Object.values((await rows(sql,params))[0])[0];
const asRole=async(role,fn)=>{await db.exec(`set role ${role}`);try{return await fn();}finally{await db.exec('reset role');}};
const invalid=async(fn,label)=>{await assert.rejects(fn,error=>error.code==='23514'&&error.message.includes('Le prénom et le nom doivent être renseignés'),label);checks++;};
const insert=(table,first,last='Benmoussa')=>db.query(`insert into public.${table}(id,first_name,last_name) values($1,$2,$3)`,[nextId++,first,last]);
try{
  await db.exec('create schema private;create role anon;create role authenticated;create role service_role;');
  for(const table of tables){
    await db.exec(`create table public.${table}(id integer primary key,first_name text not null,last_name text not null,morale integer not null default 60,counter integer not null default 0);grant select,insert,update on public.${table} to authenticated,service_role;`);
    await db.query(`insert into public.${table}(id,first_name,last_name) values(1,'Unknown','Benmoussa'),(2,'Youssef','Benmoussa')`);
  }
  const snapshot=async()=>Object.fromEntries(await Promise.all(tables.map(async table=>[table,await rows(`select * from public.${table} order by id`)])));
  const before=await snapshot();
  const migration=readFileSync(new URL('../supabase/migrations/20261201214530_guard_generated_person_names.sql',import.meta.url),'utf8');
  await db.exec(migration);
  equal(await snapshot(),before,'Installing the guard rewrites no existing person, name or gameplay data');
  equal(await scalar("select count(*)::integer from pg_trigger where not tgisinternal and tgname like '%guard_generated_person_name'"),4,'Every identity table has the guard');
  equal(await scalar("select prosecdef from pg_proc where oid='private.guard_generated_person_name()'::regprocedure"),true,'The trigger runs with its reviewed owner privileges');
  equal(await scalar("select proconfig from pg_proc where oid='private.guard_generated_person_name()'::regprocedure"),['search_path=""'],'The trigger has an empty search path');
  for(const role of ['anon',...roles]){
    for(const signature of ['private.guard_generated_person_name()','private.is_invalid_generated_person_name(text)']){
      equal(await scalar('select has_function_privilege($1,$2,\'execute\')',[role,signature]),false,`${role} cannot directly invoke ${signature}`);
    }
  }
  for(const table of tables){
    for(const role of roles){
      await asRole(role,async()=>{
        for(const token of GENERATED_NAME_PLACEHOLDERS){
          await invalid(()=>insert(table,token),`${role}/${table} rejects first-name placeholder ${token}`);
        }
        for(const token of [' ＵＮＫＮＯＷＮ ','\tUnKnOwN\n','N-A','No\u00a0\tName','\ufeffNOT\u3000PROVIDED\ufeff']){
          await invalid(()=>insert(table,token),`${role}/${table} rejects a normalized placeholder`);
        }
        for(const empty of [null,'',' \t\n ','\u3000\ufeff']){
          await invalid(()=>insert(table,empty),`${role}/${table} rejects empty or null first names`);
          await invalid(()=>insert(table,'Youssef',empty),`${role}/${table} rejects empty or null last names`);
        }
        await invalid(()=>insert(table,'Youssef',' UNKNOWN '),`${role}/${table} also guards surnames`);
        for(const validName of ['Na','Nan','Nadir','Jean-Pierre','Élie',"D’Angelo",'Nguyễn']){
          await insert(table,validName);
          equal(await scalar(`select first_name from public.${table} where id=$1`,[nextId-1]),validName,`${role}/${table} preserves legitimate names unchanged`);
        }
        await db.query(`update public.${table} set morale=morale-1,counter=counter+1 where id=1`);
        equal((await rows(`select first_name,last_name,counter from public.${table} where id=1`))[0],{first_name:'Unknown',last_name:'Benmoussa',counter:role==='authenticated'?1:3},`${role}/${table} allows a non-name update on a legacy row`);
        await db.query(`update public.${table} set first_name=first_name,last_name=last_name,counter=counter+1 where id=1`);
        equal(await scalar(`select counter from public.${table} where id=1`),role==='authenticated'?2:4,`${role}/${table} allows an unchanged-name full-row update`);
        await invalid(()=>db.query(`update public.${table} set first_name='undefined' where id=2`),`${role}/${table} rejects a changed invalid first name`);
        await invalid(()=>db.query(`update public.${table} set last_name='null' where id=2`),`${role}/${table} rejects a changed invalid surname`);
        await invalid(()=>db.query(`update public.${table} set last_name='Bensaïd' where id=1`),`${role}/${table} rejects a partial rename that retains an invalid first name`);
      });
    }
    await asRole('service_role',()=>db.query(`update public.${table} set first_name='Youssef' where id=1`));
    equal((await rows(`select first_name,last_name,morale,counter from public.${table} where id=1`))[0],{first_name:'Youssef',last_name:'Benmoussa',morale:58,counter:4},`${table} accepts the legitimate repair without changing gameplay fields`);
  }
  console.log(JSON.stringify({isolatedPostgresAssertions:checks,guardedTables:tables.length,apiRolesTested:roles,productionAccess:false,migrationDataWrites:0,legacyUnrelatedUpdatesPreserved:true}));
}finally{await db.close();}
