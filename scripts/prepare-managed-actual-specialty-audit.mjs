// Purely local normalization/audit. No database or gameplay API calls.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildActualOrientationAudit } from './lib/managed-actual-orientation-audit.mjs';

const folder=process.argv[2];
assert.ok(folder,'Usage: node --import tsx scripts/prepare-managed-actual-specialty-audit.mjs CAPTURE_FOLDER [SEGMENTS_JSON]');
const read=name=>JSON.parse(fs.readFileSync(path.join(folder,name),'utf8')).rows;
const key=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const ids=read('identity.json'),contexts=read('context.json'),audits=ids.map(t=>read(`${key(t.requested)}-audit.json`)[0].audit);
assert.equal(ids.length,20);assert.equal(new Set(ids.map(t=>t.team_id)).size,20);
const context=contexts.map(c=>{
  const id=ids.find(t=>t.team_id===c.team_id);assert.ok(id);
  return {...id,bot_key:key(id.requested),season_days:28,cash_balance:Number(c.team_season.cash_balance),
    projected_budget:Number(c.team_season.cash_balance)+Number(c.pending_finance),reputation_points:Number(c.reputation_points),
    division_code:c.division.code,registration_country_id:c.team_season.registration_country_id,
    continent_code:c.continent_code,sponsored:c.sponsor_contracts.some(x=>x.role==='principal'),points:c.team_season.points,final_rank:c.team_season.final_rank};
});
const byTeam=new Map(context.map(t=>[t.team_id,t]));
const now=audits.map(a=>a.audited_at).sort().at(-1);
const actualCampById=new Map(audits.flatMap(a=>a.camps??[]).map(c=>[c.id,c]));
const jdc=new Map(read('jdc.json').map(r=>[r.rider_id,r]));
const gear=new Map(read('equipment.json').map(row=>{
  const bonuses={};for(const effect of row.effects)for(const[k,v]of Object.entries(effect?.ratingBonuses??{})) bonuses[k]=(bonuses[k]??0)+Number(v);
  return [row.rider_id,bonuses];
}));
const riders=read('riders.json').map(row=>{
  const r=row.rider,rt=row.ratings??{},rd=jdc.get(r.id)??{},c=row.condition??{};
  const camps=(row.camps??[]).map(c=>({...c,effective_end_day:actualCampById.get(c.id)?.effective_end_day??c.end_day_number}));
  return {...r,...rt,...rd,id:r.id,rider_id:r.id,status:r.status,team_id:row.team_id,name:`${r.first_name} ${r.last_name}`,
    country_code:row.country_code,form:Number(c.form??100),morale:Number(c.morale??70),fatigue:Number(c.fatigue??0),
    equipment_bonus:gear.get(r.id)??{},favorite_race_ids:row.favorites.map(f=>f.race_id),favorites:row.favorites,
    injuries:row.injuries,injury_until:row.injuries.map(i=>i.expected_recovery_at).sort().at(-1)??null,camps,
    camp_days:[...new Set(camps.flatMap(c=>Array.from({length:Math.max(0,Number(c.effective_end_day)-Number(c.start_day_number)+1)},(_,i)=>Number(c.start_day_number)+i)))]};
});
const calendar=[...read('calendar.json'),...read('special_calendar.json')].map(row=>{
  const e=row.edition,r=row.race,stages=(row.stages??[]).map(st=>({...st,day:Number(st.day),day_number:Number(st.day),slot:st.day_slot,profile:st.profile_type,
    future:st.status==='planned'&&Date.parse(st.departure_at)>Date.parse(now)}));
  return {...e,name:e.display_name??r.name,race_name:r.name,category:row.category.code,category_code:row.category.code,
    competition_type:r.competition_type,race_format:r.race_format,race_slug:r.slug,is_grand_tour:r.is_grand_tour,is_monument:r.is_monument,
    country_id:e.host_country_id??r.country_id,country_code:row.country_code,continent_code:row.continent_code,
    minimum_roster_size:row.category.minimum_roster_size,maximum_roster_size:row.category.maximum_roster_size,
    stages,days:[...new Set(stages.map(s=>s.day))],stage_count:stages.length,profiles:stages.map(s=>s.profile_type),
    first_day:Math.min(...stages.map(s=>s.day)),last_day:Math.max(...stages.map(s=>s.day)),entries:Number(row.entries),
    preparation_only:row.preparation_only??false};
});
const raceMap=new Map(calendar.map(r=>[r.id,r]));
const rawRegs=new Map(read('registrations.json').map(r=>[r.registration.id,{...r.registration,team_id:r.team_id}]));
const unavailable=new Set(read('unavailabilities.json').map(r=>`${r.race_edition_id}:${r.rider_id}`));
const press=read('press.json').map(r=>r.press);
const registrations=[],busy=[];
for(const a of audits)for(const entry of a.future_engagements){
  const race=raceMap.get(entry.race_edition_id);assert.ok(race,`Missing edition ${entry.race_edition_id}`);
  const raw=rawRegs.get(entry.registration_id)??{id:entry.registration_id,race_edition_id:entry.race_edition_id,
    team_id:a.team_id,team_season_id:a.team_season_id,registration_metadata_incomplete:true};
  const roster=(entry.riders??[]).filter(r=>r.owned);
  const unavailableIds=roster.filter(r=>unavailable.has(`${race.id}:${r.rider_id}`)).map(r=>r.rider_id);
  const active=roster.filter(r=>!unavailableIds.includes(r.rider_id));
  const started=race.stages.some(st=>st.status!=='planned'||Date.parse(st.departure_at)<=Date.parse(now));
  const closed=race.status!=='registration_open'||race.registration_policy!=='open'||
    [race.registration_closes_at,race.withdrawal_closes_at].some(x=>x&&Date.parse(x)<=Date.parse(now));
  const protectedReasons=[];
  if(started)protectedReasons.push('started_or_stage_not_planned');
  if(closed)protectedReasons.push('closed_registration_or_withdrawal');
  if(race.preparation_only)protectedReasons.push('preparation_only');
  if(race.competition_type!=='standard')protectedReasons.push('automatic_or_special_competition');
  const nativeRoles=roster.map(r=>({riderId:r.rider_id,role:r.role}));
  const p=press.find(p=>p.team_id===a.team_id&&p.race_edition_id===race.id&&p.status==='published');
  const reg={...raw,...entry,id:entry.registration_id,team_id:a.team_id,bot_key:a.bot_key,
    rider_ids:active.map(r=>r.rider_id),roles:active.map(r=>({riderId:r.rider_id,role:r.role})),
    historical_rider_ids:roster.map(r=>r.rider_id),historical_roles:nativeRoles,unavailable_rider_ids:unavailableIds,
    mutable:entry.status==='accepted'&&protectedReasons.length===0,protection_reasons:protectedReasons,
    started,closed,declared_leader_rider_id:p?.leader_rider_id??null,
    tour_leader_rider_id:race.race_format==='stage_race'?(p?.leader_rider_id??nativeRoles.find(r=>r.role==='leader')?.riderId):null};
  registrations.push(reg);
  for(const rr of active){const future=race.stages.filter(s=>s.future);busy.push({rider_id:rr.rider_id,registration_id:reg.id,
    race_edition_id:race.id,registration_status:reg.status,status:'confirmed',days:[...new Set(future.map(s=>s.day))],
    future_stage_count:future.length,stages:future.map(s=>({id:s.id,day:s.day,slot:s.slot,status:s.status,departure_at:s.departure_at}))});}
}
const objectives=read('objectives.json').map(row=>({...row.objective,team_id:row.team_id,bot_key:byTeam.get(row.team_id).bot_key,
  role:row.role,status:row.progress?.status??row.objective.status,current_value:row.progress?.current_value??0}));
for(const reg of registrations){reg.sponsor_objective_ids=objectives.filter(o=>o.team_id===reg.team_id&&
  o.target_details?.raceEditionId===reg.race_edition_id&&!['achieved','failed','expired'].includes(o.status)).map(o=>o.id);}
const external=[];
const externalFile=path.join(folder,'external-seven-engagements.json');
if(fs.existsSync(externalFile)){
  for(const row of JSON.parse(fs.readFileSync(externalFile,'utf8')).rows){
    if(registrations.some(r=>r.id===row.registration.id&&r.historical_rider_ids.includes(row.rider_id)))continue;
    if(row.unavailable)continue;
    const r=row.race,e=row.edition;
    let race=raceMap.get(e.id);
    if(!race){const stages=(row.stages??[]).map(st=>({...st,day:Number(st.day),slot:st.day_slot,day_number:Number(st.day),
      future:st.status==='planned'&&Date.parse(st.departure_at)>Date.parse(now)}));
      race={...e,name:e.display_name??r.name,race_name:r.name,category:row.category.code,category_code:row.category.code,
        competition_type:r.competition_type,race_format:r.race_format,country_id:e.host_country_id??r.country_id,country_code:row.country_code,
        stages,stage_count:stages.length,days:[...new Set(stages.map(s=>s.day))],first_day:Math.min(...stages.map(s=>s.day)),last_day:Math.max(...stages.map(s=>s.day)),
        minimum_roster_size:row.category.minimum_roster_size,maximum_roster_size:row.category.maximum_roster_size};
      calendar.push(race);raceMap.set(e.id,race);
    }
    external.push({rider_id:row.rider_id,race_edition_id:e.id,registration_id:row.registration.id,registration:row.registration,
      roster:row.roster,external_to_club:true,status:row.registration.status});
    const future=race.stages.filter(s=>s.future);
    busy.push({rider_id:row.rider_id,registration_id:row.registration.id,race_edition_id:e.id,external_to_club:true,
      registration_status:row.registration.status,status:row.roster.status,days:[...new Set(future.map(s=>s.day))],future_stage_count:future.length,
      stages:future.map(s=>({id:s.id,day:s.day,slot:s.slot,status:s.status,departure_at:s.departure_at}))});
  }
}
const preparations=ids.flatMap(t=>read(`${key(t.requested)}-preparations.json`));
const snapshot={now,context,riders,calendar,registrations,busy,objectives,press,preparations,unavailabilities:[...unavailable],
  external_engagements:external,reconnaissance_rows:read('reconnaissance.json'),audits,
  provenance:'Bounded read-only actual20 captures; active riders only for future, original DNS rosters retained in historical fields. External national entries remain outside club rosters.'};
fs.writeFileSync(path.join(folder,'actual-normalized.json'),JSON.stringify(snapshot,null,2));
console.log(JSON.stringify({snapshot:path.join(folder,'actual-normalized.json'),teams:context.length,riders:riders.length,races:calendar.length,
  registrations:registrations.length,now,unavailable:unavailable.size}));
const segmentFile=process.argv[3];
if(segmentFile){const rows=JSON.parse(fs.readFileSync(segmentFile,'utf8')).rows;
  const audit=buildActualOrientationAudit(snapshot,rows);
  fs.writeFileSync(path.join(folder,'actual-orientation-audit.json'),JSON.stringify(audit,null,2));
  console.log(JSON.stringify({audit:path.join(folder,'actual-orientation-audit.json'),summary:audit.teams}));
}
