import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;

test('full offline normalizer retains refusal/withdrawal blockers and real native preparer quotes',()=>{
  const folder=mkdtempSync(path.join(tmpdir(),'managed-test-normalizer-'));
  const write=(name,rows)=>writeFileSync(path.join(folder,`${name}.json`),JSON.stringify({rows}));
  try{
    const identities=Array.from({length:20},(_,i)=>({requested:`Account ${i}`,team_id:id(100+i),team_season_id:id(200+i),director_id:id(300+i),
      auth_user_id:id(400+i),season_id:id(1),game_year:6,current_day_number:6}));
    write('identity',identities);write('context',identities.map(team=>({team_id:team.team_id,team_season:{id:team.team_season_id,cash_balance:50000,display_name:'Test',registration_country_id:id(2)},
      season:{starts_on:'2026-12-04',ends_on:'2026-12-31'},division:{code:'continental'},pending_finance:0,reputation_points:100,sponsor_contracts:[]})));
    for(const name of ['riders','jdc','equipment','calendar','special_calendar','opposition','engagements','objectives','reconnaissance'])write(name,[]);
    write('calendar',['local','regional','national'].map((code,index)=>({edition:{id:id(800+index),display_name:code,status:'registration_open',registration_policy:'open',minimum_reputation:0},
      race:{id:id(900+index),country_id:id(2),race_format:'one_day',competition_type:'standard'},category:{code,minimum_roster_size:5,maximum_roster_size:6},
      country_code:'FR',entries:0,stages:[{id:id(1000+index),day:10+index,stage_number:1,stage_type:'road',profile_type:'flat',status:'planned',day_slot:'late',departure_at:'2026-12-20T17:00:00Z'}]})));
    write('staff',[{team_id:identities[0].team_id,contract:{id:id(700),team_id:identities[0].team_id},member:{role:'race_preparer',level:4}}]);
    write('preparer-quotes',[{preflight:{preparers:[{team_id:identities[0].team_id,contract_id:id(700),level:4,duration_days:1,bonus_percentage:42.5,price_for_10000:8400}]}}]);
    write('registrations',['withdrawn','rejected','accepted'].map((status,i)=>({team_id:identities[0].team_id,
      registration:{id:id(500+i),race_edition_id:id(600+i),team_season_id:identities[0].team_season_id,status}})));
    // This is the real CLI entry point against isolated local JSON, with config output in the temporary cwd.
    execFileSync(process.execPath,[fileURLToPath(new URL('./plan-managed-test-accounts-season.mjs',import.meta.url)),folder],{cwd:folder,timeout:30000});
    const normalized=JSON.parse(readFileSync(path.join(folder,'snapshot-normalized.json'),'utf8'));
    assert.deepEqual(normalized.registrations.map(reg=>reg.status),['withdrawn','rejected']);
    assert.ok(normalized.registrations.every(reg=>reg.rider_ids.length===0&&reg.roles.length===0&&reg.team_id===identities[0].team_id));
    assert.equal(normalized.preparers[0].duration_days,1);assert.equal(normalized.preparers[0].resulting_bonus,2.85);assert.equal(normalized.preparers[0].cost_reduction_percentage,16);
    assert.deepEqual(normalized.calendar.map(race=>[race.category,race.preparation_only]),[['local',true],['regional',true],['national',false]]);
    const registry=JSON.parse(readFileSync(path.join(folder,'config/managed-test-accounts.json'),'utf8'));assert.equal(registry.accounts.length,20);
  }finally{rmSync(folder,{recursive:true,force:true});}
});

test('offline calendar query includes already accepted or pending low-tier editions of the exact twenty clubs',()=>{
  const folder=mkdtempSync(path.join(tmpdir(),'managed-test-calendar-query-'));
  try{
    const identities=Array.from({length:20},(_,i)=>({team_id:id(100+i),team_season_id:id(200+i),director_id:id(300+i),auth_user_id:id(400+i),season_id:id(1),game_year:6}));
    writeFileSync(path.join(folder,'identity.json'),JSON.stringify({rows:identities}));
    execFileSync(process.execPath,[fileURLToPath(new URL('./prepare-managed-test-season-snapshot.mjs',import.meta.url)),folder],{cwd:folder,timeout:30000});
    const sql=readFileSync(path.join(folder,'calendar.sql'),'utf8');
    assert.match(sql,/BEGIN READ ONLY/);assert.match(sql,/cat\.code IN\('local','regional'\) AS preparation_only/);
    assert.match(sql,/cat\.code IN\('elite','world','continental','national'\) OR EXISTS/);
    assert.match(sql,/managed_registration\.status IN\('accepted','pending'\)/);
    for(const identity of identities)assert.ok(sql.includes(identity.team_season_id));
    assert.match(sql,/ORDER BY EXISTS[\s\S]*DESC,e\.id LIMIT 350/);
  }finally{rmSync(folder,{recursive:true,force:true});}
});
