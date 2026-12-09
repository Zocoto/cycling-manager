// Read-only snapshot -> offline, reviewable season plan. No network or game writes.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import path from 'node:path';
import {planManagedTestSeason,managedTestProfileScore} from './lib/managed-test-season-planner.mjs';
import {normalizeManagedTestPreparers} from './lib/managed-test-preparers.mjs';
import {normalizeManagedTestOwnedRows} from './lib/managed-test-ownership.mjs';
const folder=process.argv[2];assert.ok(folder);
const read=name=>JSON.parse(readFileSync(path.join(folder,`${name}.json`),'utf8')).rows;
const identities=read('identity'),rawTeams=read('context');
const ownershipAudit=['current-contracts','contract-validity'].find(name=>existsSync(path.join(folder,`${name}.json`)));
const rawRiders=normalizeManagedTestOwnedRows(read('riders'),ownershipAudit?read(ownershipAudit):null,identities);
assert.equal(identities.length,20);assert.equal(new Set(identities.map(t=>t.team_id)).size,20);
const byTeam=new Map(identities.map(t=>[t.team_id,{...t,bot_key:t.requested.toLowerCase().replace(/[^a-z0-9]/g,'')}]));
const seasonId=identities[0].season_id,currentDay=identities[0].current_day_number;
assert.ok(identities.every(t=>t.season_id===seasonId&&t.current_day_number===currentDay));
const seasonDays=Math.round((Date.parse(rawTeams[0].season.ends_on)-Date.parse(rawTeams[0].season.starts_on))/86400000)+1;
const context=rawTeams.map(row=>({ ...byTeam.get(row.team_id),season_days:seasonDays,cash_balance:Number(row.team_season.cash_balance),
  projected_budget:Number(row.team_season.cash_balance)+Number(row.pending_finance),reputation_points:Number(row.reputation_points),
  division_code:row.division.code,registration_country_id:row.team_season.registration_country_id,continent_code:row.continent_code,
  sponsored:row.sponsor_contracts.some(contract=>contract.role==='principal'),display_name:row.display_name,team_name:row.team_season.display_name }));
const jdc=new Map(read('jdc').map(row=>[row.rider_id,row]));
const camel={timeTrial:'time_trial'};
const equipment=new Map(read('equipment').map(row=>{
  const bonuses={};for(const effect of row.effects)for(const [key,value]of Object.entries(effect?.ratingBonuses??{}))bonuses[camel[key]??key]=(bonuses[camel[key]??key]??0)+Number(value);
  return [row.rider_id,bonuses];
}));
const riders=rawRiders.map(row=>({ ...row.rider,...row.ratings,...jdc.get(row.rider.id),id:row.rider.id,team_id:row.team_id,
  name:`${row.rider.first_name} ${row.rider.last_name}`,country_code:row.country_code,form:Number(row.condition?.form??100),
  morale:Number(row.condition?.morale??60),fatigue:Number(row.condition?.fatigue??0),equipment_bonus:equipment.get(row.rider.id)??{},
  favorite_race_ids:row.favorites.map(f=>f.race_id),favorite_country_codes:row.favorites.map(f=>f.country_code),
  injury_until:row.injuries.map(i=>i.expected_recovery_at).sort().at(-1)??null,camps:row.camps,
  camp_days:[...new Set(row.camps.flatMap(c=>Array.from({length:c.end_day_number-c.start_day_number+1},(_,i)=>c.start_day_number+i)))],
  has_etapovore:row.abilities.includes('etapovore')||jdc.get(row.rider.id)?.has_etapovore===true }));
const stage=row=>({...row,day:Number(row.day),day_number:Number(row.day),slot:row.day_slot,profile:row.profile_type});
const calendar=[...read('calendar'),...read('special_calendar')].map(row=>({ ...row.edition,id:row.edition.id,race_id:row.race.id,
  name:row.edition.display_name,race_name:row.edition.display_name,category:row.category.code,category_code:row.category.code,
  preparation_only:row.preparation_only===true||['local','regional'].includes(row.category.code),
  competition_type:row.race.competition_type,race_format:row.race.race_format,race_slug:row.race.slug,country_id:row.edition.host_country_id??row.race.country_id,
  country_code:row.country_code,continent_code:row.continent_code,minimum_roster_size:row.category.minimum_roster_size,maximum_roster_size:row.category.maximum_roster_size,
  stages:row.stages.map(stage),days:[...new Set(row.stages.map(s=>Number(s.day)))].sort((a,b)=>a-b),stage_count:row.stages.length,
  profiles:row.stages.map(s=>s.profile_type),first_day:Math.min(...row.stages.map(s=>Number(s.day))),last_day:Math.max(...row.stages.map(s=>Number(s.day))),entries:Number(row.entries) }));
const raceById=new Map(calendar.map(r=>[r.id,r]));
const countriesByCode=new Map(calendar.map(race=>[race.country_code,race.country_id]));
for(const rider of riders)rider.favorite_country_ids=[...new Set(rider.favorite_country_codes.map(code=>countriesByCode.get(code)).filter(Boolean))];
const oppositionEquipment=new Map((existsSync(path.join(folder,'opposition_equipment.json'))?read('opposition_equipment'):[]).map(row=>{
  const bonuses={};for(const effect of row.effects)for(const [key,value]of Object.entries(effect?.ratingBonuses??{}))bonuses[camel[key]??key]=(bonuses[camel[key]??key]??0)+Number(value);
  return[row.rider_id,bonuses];
}));
for(const row of read('opposition')){
  const race=raceById.get(row.race_edition_id);if(!race)continue;
  const score=managedTestProfileScore({...row.ratings,equipment_bonus:oppositionEquipment.get(row.rider_id)??{},form:95,morale:70},race);
  race.competitor_best_score=Math.max(race.competitor_best_score??0,score);
}
const groups=new Map(),busy=[];
for(const row of read('engagements')){
  const reg=row.registration,roster=row.roster;
  const owner=riders.find(r=>r.id===roster.rider_id);if(!owner)continue;
  const remaining=row.stages.filter(s=>s.day>=currentDay&&!['completed','cancelled'].includes(s.status));
  if(['selected','confirmed'].includes(roster.status)&&remaining.length)busy.push({rider_id:roster.rider_id,registration_id:reg.id,
    race_edition_id:reg.race_edition_id,registration_status:reg.status,status:roster.status,days:remaining.map(s=>s.day),future_stage_count:remaining.length,stages:remaining});
  if(!byTeam.has(row.team_id)||!['selected','confirmed'].includes(roster.status))continue;
  if(!groups.has(reg.id))groups.set(reg.id,{...reg,team_id:row.team_id,bot_key:byTeam.get(row.team_id).bot_key,rider_ids:[],roles:[]});
  groups.get(reg.id).rider_ids.push(roster.rider_id);groups.get(reg.id).roles.push({riderId:roster.rider_id,role:roster.race_role??'auto'});
}
const registrations=[...groups.values()];
// Persist a director's earlier withdrawal/refusal as a blocked team-event pair.
for(const row of read('registrations')){
  if(!['withdrawn','rejected'].includes(row.registration.status)||groups.has(row.registration.id))continue;
  const team=byTeam.get(row.team_id);assert.ok(team,'Foreign registration in snapshot');assert.equal(row.registration.team_season_id,team.team_season_id,'Registration team-season mismatch');
  registrations.push({...row.registration,team_id:row.team_id,bot_key:team.bot_key,rider_ids:[],roles:[]});
}
const objectives=[];
for(const row of read('objectives')){
  const o=row.objective,base={...o,bot_key:byTeam.get(row.team_id).bot_key,team_id:row.team_id,role:row.role,
    status:row.progress?.status??o.status,current_value:Number(row.progress?.current_value??0),target_details:o.target_details??{}};
  if(row.role==='secondary')Object.assign(base,{objective_type:o.objective_kind==='roster_nationality'?'nationality_quota':'race_result',
    target_details:{...base.target_details,raceEditionId:o.race_edition_id,targetRank:o.target_rank},satisfaction_points:0});
  if(base.objective_type==='national_championship'){
    const matches=calendar.filter(r=>r.country_code===base.target_details.countryCode&&r.competition_type===
      (base.target_details.championshipType==='time_trial'?'national_time_trial':'national_road'));
    if(base.target_details.championshipType==='any')matches.push(...calendar.filter(r=>r.country_code===base.target_details.countryCode&&r.competition_type==='national_time_trial'));
    for(const race of matches)objectives.push({...base,target_details:{...base.target_details,raceEditionId:race.id}});
  }else objectives.push(base);
}
const preparers=normalizeManagedTestPreparers({staffRows:read('staff'),teamIds:identities.map(team=>team.team_id),
  quoteRows:existsSync(path.join(folder,'preparer-quotes.json'))?read('preparer-quotes'):[]});
for(const team of context){const doctors=read('staff').filter(row=>row.team_id===team.team_id&&row.member.role==='doctor');
  const bonus=Math.min(.5,doctors.reduce((n,row)=>n+Number(row.member.level)*.05,0));team.form_camp_gains={classic:10*(1+bonus),premium:20*(1+bonus)};}
const reconnaissanceGroups=new Map();for(const row of read('reconnaissance')){
  if(!reconnaissanceGroups.has(row.target.id))reconnaissanceGroups.set(row.target.id,{...row.target,rider_ids:[]});
  reconnaissanceGroups.get(row.target.id).rider_ids.push(row.rider.rider_id);
}
const snapshot={now:new Date().toISOString(),context,riders,calendar,registrations,busy,objectives,preparers,reconnaissances:[...reconnaissanceGroups.values()]};
writeFileSync(path.join(folder,'snapshot-normalized.json'),JSON.stringify(snapshot,null,2));
const programme=planManagedTestSeason(snapshot,{now:Date.parse(snapshot.now),reconCosts:{
  elite:{one_day:20000,stage_race:15000},world:{one_day:12000,stage_race:9000},continental:{one_day:7000,stage_race:5000},national:{one_day:4000,stage_race:3000}
}});
writeFileSync(path.join(folder,'season-plan.json'),JSON.stringify(programme,null,2));
const accountOrder=['tibz21','garzol','cortomaltese','pipoinzaghi','jeromenimo','rondoudou','yoannahaf','rigobert','blk14','kevkev','julgator','denisgregoire','ernesttesticular','jefftomtob','freddy','humbertojulgaby','maxlamenace','tpoint','giorgosgopoulos','donatello'];
const registry={description:'Owner-declared generic test accounts; resolve their current team assignment before each requested bulk operation.',declaredAt:'2026-12-09',accounts:identities.map(i=>({requestedName:i.requested,username:i.username,displayName:i.display_name,sportingDirectorId:i.director_id,lastKnownTeamId:i.team_id})).sort((a,b)=>accountOrder.indexOf(a.requestedName.toLowerCase().replace(/[^a-z0-9]/g,''))-accountOrder.indexOf(b.requestedName.toLowerCase().replace(/[^a-z0-9]/g,'')))};
mkdirSync('config',{recursive:true});writeFileSync('config/managed-test-accounts.json',JSON.stringify(registry,null,2)+'\n');
console.log(JSON.stringify({teams:context.length,riders:riders.length,races:calendar.length,newRegistrations:programme.registrations.length,
 preparations:programme.preparation_targets.length,camps:programme.camp_proposals.length,recons:programme.reconnaissance_proposals.length,warnings:programme.warnings.length}));
