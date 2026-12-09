import test from 'node:test';
import assert from 'node:assert/strict';
import {buildActualSpecialtyAssignmentModel,decodeActualSpecialtyAssignments} from './managed-test-actual-specialty-optimizer.mjs';

const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const c={GLP_MIN:1,GLP_UP:3,GLP_DB:4,GLP_FX:5};
const pair=(team,race)=>`${team}:${race}`;
function fixture(){
  const team={team_id:id(1),bot_key:'test'},riders=Array.from({length:3},(_,i)=>({id:id(10+i),team_id:team.team_id,name:`Rider ${i}`,status:'active',projected_season_race_days:30,camp_days:[]}));
  const calendar=Array.from({length:2},(_,i)=>({id:id(20+i),category:'elite',competition_type:'standard',race_format:'one_day',minimum_roster_size:1,maximum_roster_size:3,
    status:'registration_open',registration_policy:'open',registration_closes_at:'2026-12-10T00:00:00Z',withdrawal_closes_at:'2026-12-10T01:00:00Z',
    stages:[{id:id(40+i),day:7,slot:i?'late':'early',status:'planned',stage_type:'road',departure_at:'2026-12-10T13:00:00Z'}]}));
  const registrations=[{id:id(30),team_id:team.team_id,status:'accepted',race_edition_id:id(20),rider_ids:[id(10),id(11)],roles:[{riderId:id(10),role:'leader'},{riderId:id(11),role:'domestique'}]},
    {id:id(31),team_id:team.team_id,status:'accepted',race_edition_id:id(21),rider_ids:[id(11),id(12)],roles:[{riderId:id(11),role:'domestique'},{riderId:id(12),role:'leader'}]}];
  const busy=registrations.flatMap(entry=>entry.rider_ids.map(rider_id=>({rider_id,registration_id:entry.id,race_edition_id:entry.race_edition_id,registration_status:'accepted',stages:calendar.find(race=>race.id===entry.race_edition_id).stages})));
  const snapshot={now:'2026-12-09T10:00:00Z',context:[team],riders,calendar,registrations,busy};
  return {snapshot,team,riders,calendar,registrations,options:{constants:c,assess:()=>({kind:'primary'}),score:()=>80}};
}
const model=f=>buildActualSpecialtyAssignmentModel(f.snapshot,f.team.team_id,f.options);
const currentSolution=m=>({vars:Object.fromEntries(m.variables.map(v=>[v.name,v.current?1:0]))});

test('native JDC is adjusted incrementally rather than recounted from future starts only',()=>{
  const f=fixture(),m=model(f),before=JSON.stringify(f);
  assert.deepEqual(m.fixedLoad,{[id(10)]:29,[id(11)]:28,[id(12)]:29});
  const result=decodeActualSpecialtyAssignments(m,currentSolution(m),f.snapshot);
  assert.deepEqual(result.riders.map(rider=>rider.projected_race_days),[30,30,30]);assert.equal(result.roster_updates.length,0);assert.equal(JSON.stringify(f),before);
});

test('different half-days remain independent while simultaneous mutable entries cannot share a rider',()=>{
  const f=fixture(),m=model(f);assert.ok(!m.lp.subjectTo.some(row=>row.name.startsWith('slot_')));
  f.calendar[1].stages[0].slot='early';
  const simultaneous=model(f);assert.ok(simultaneous.lp.subjectTo.some(row=>row.name.startsWith('slot_')));
  assert.throws(()=>decodeActualSpecialtyAssignments(simultaneous,currentSolution(simultaneous),f.snapshot),/slot collision/);
});

test('a directly applicable plan can require initial free slots rather than a simultaneous reservation exchange',()=>{
  const f=fixture();f.calendar[1].stages[0].slot='early';f.options.requireFreeInitialSlots=true;
  const m=model(f);
  assert.ok(!m.variables.some(v=>v.rider_id===id(12)&&v.race_edition_id===id(20)));
  assert.ok(m.variables.some(v=>v.rider_id===id(12)&&v.race_edition_id===id(21)&&v.current));
});

test('started, closed-policy, completed and expired editions remain fixed native reservations',()=>{
  for(const change of [race=>race.status='in_progress',race=>race.registration_policy='closed',race=>race.stages[0].status='completed',
    race=>race.registration_closes_at='2026-12-08T00:00:00Z',race=>race.withdrawal_closes_at='2026-12-08T00:00:00Z']){
    const f=fixture();change(f.calendar[0]);const m=model(f);
    assert.ok(!m.mutable.some(reg=>reg.race_edition_id===id(20)));assert.equal(m.fixedLoad[id(10)],30);
  }
});

test('a missing withdrawal deadline cannot fall back to the registration deadline',()=>{
  const f=fixture();f.calendar[0].withdrawal_closes_at=null;
  assert.ok(!model(f).mutable.some(reg=>reg.race_edition_id===id(20)));
});

test('an official simulation freezes an edition even if its status still says planned',()=>{
  const f=fixture();f.calendar[0].stages[0].has_official_simulation=true;
  assert.ok(!model(f).mutable.some(reg=>reg.race_edition_id===id(20)));
});

test('fixed selection slots and camps exclude fresh candidates without moving the fixed entries',()=>{
  const f=fixture();f.riders[2].camp_days=[7];
  // Keep the already enrolled rider's late race fixed rather than asking the
  // optimiser to revalidate an existing native entry after a new commitment.
  f.calendar[1].status='in_progress';
  const m=model(f);assert.ok(!m.variables.some(v=>v.rider_id===id(12)&&v.race_edition_id===id(20)));
  assert.equal(m.mutable.length,1);
});

test('an explicitly preserved tour leader is fixed to one and its exact role survives decoding',()=>{
  const f=fixture();f.options.preserveTourLeaders=true;f.calendar[0].race_format='stage_race';const m=model(f),head=m.variables.find(v=>v.rider_id===id(10)&&v.race_edition_id===id(20));
  assert.ok(m.lp.bounds.some(bound=>bound.name===head.name&&bound.type===c.GLP_FX&&bound.lb===1&&bound.ub===1));
  const decoded=decodeActualSpecialtyAssignments(m,currentSolution(m),f.snapshot);
  assert.equal(decoded.entries[0].roles.find(row=>row.riderId===id(10)).role,'leader');
});

test('the independent decoder rejects a missing protected tour leader even when JDC and roster size remain valid',()=>{
  const f=fixture();f.options.preserveTourLeaders=true;f.calendar[0].race_format='stage_race';const m=model(f),result=currentSolution(m);
  result.vars[m.variables.find(v=>v.rider_id===id(10)&&v.race_edition_id===id(20)).name]=0;
  assert.throws(()=>decodeActualSpecialtyAssignments(m,result,f.snapshot),/protected|leader|fixed|bound/i);
});

test('published leaders supplied as protected entries cannot disappear during independent decoding',()=>{
  const f=fixture();f.options.protectedByEntry=new Map([[pair(f.team.team_id,id(21)),[id(12)]]]);
  const m=model(f),result=currentSolution(m);result.vars[m.variables.find(v=>v.rider_id===id(12)&&v.race_edition_id===id(21)).name]=0;
  assert.throws(()=>decodeActualSpecialtyAssignments(m,result,f.snapshot),/protected|leader|fixed|bound/i);
});

test('the independent decoder rejects fractional or non-finite solver assignments',()=>{
  for(const invalid of [.6,Number.NaN,Number.POSITIVE_INFINITY]){
    const f=fixture(),m=model(f),result=currentSolution(m);result.vars[m.variables.find(v=>v.current).name]=invalid;
    assert.throws(()=>decodeActualSpecialtyAssignments(m,result,f.snapshot),/integer|binary|finite|solution|assignment/i);
  }
});

test('new helpers receive the native domestique role and updates carry the exact original roster as their optimistic guard',()=>{
  const f=fixture(),m=model(f),result=currentSolution(m);
  result.vars[m.variables.find(v=>v.rider_id===id(12)&&v.race_edition_id===id(21)).name]=0;
  result.vars[m.variables.find(v=>v.rider_id===id(12)&&v.race_edition_id===id(20)).name]=1;
  const decoded=decodeActualSpecialtyAssignments(m,result,f.snapshot),first=decoded.roster_updates.find(reg=>reg.race_edition_id===id(20));
  assert.equal(first.roles.find(row=>row.riderId===id(12)).role,'domestique');assert.deepEqual(first.expected_roles,f.registrations[0].roles);
  assert.deepEqual(first.expected_rider_ids,f.registrations[0].rider_ids);assert.deepEqual(decoded.riders.map(rider=>rider.projected_race_days),[30,30,30]);
});

test('pending race days cannot substitute for the minimum of twenty-five accepted race days',()=>{
  const f=fixture();f.riders[0].projected_season_race_days=25;
  const pendingRace={...f.calendar[0],id:id(22),stages:[{...f.calendar[0].stages[0],id:id(42),day:8}]};
  f.calendar.push(pendingRace);f.registrations.push({id:id(32),team_id:f.team.team_id,status:'pending',race_edition_id:id(22),rider_ids:[id(10)],roles:[{riderId:id(10),role:'auto'}]});
  f.snapshot.busy.push({rider_id:id(10),registration_id:id(32),race_edition_id:id(22),registration_status:'pending',stages:pendingRace.stages});
  const m=model(f),result=currentSolution(m);
  assert.throws(()=>decodeActualSpecialtyAssignments(m,result,f.snapshot),/accepted|guaranteed|race.day|limit/i);
});
