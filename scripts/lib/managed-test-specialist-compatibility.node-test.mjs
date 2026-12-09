import test from 'node:test';
import assert from 'node:assert/strict';
import { createManagedSpecialistCompatibility, cleanManagedSpecialistAssignments } from './managed-test-specialist-compatibility.mjs';
const amen = 'a1c0d330-7e95-4f05-b4f2-bc4ad9a7fb5f';
function fixture(minimum = 8) {
  const riders = Array.from({ length: 10 }, (_, index) => ({ id: index === 0 ? amen : `r${index}`, team_id: 'team', name: `Rider ${index}`,
    status: 'active', mountain: index === 0 ? 40 : 70, hills: 70, sprint: index === 0 ? 95 : 65, cobbles: 65,
    time_trial: 60, flat: 70, acceleration: 75, endurance: 70, camp_days: [], equipment_bonus: {} }));
  const race = { id: 'mountain', name: 'mountain', category: 'elite', competition_type: 'standard', race_format: 'one_day',
    first_day: 12, minimum_roster_size: minimum, maximum_roster_size: 9,
    stages: [{ id: 'stage', day: 12, slot: 'late', stage_type: 'road', profile_type: 'mountain', status: 'planned', distance_km: 180,
      departure_at: '2026-12-15T17:00:00Z' }] };
  const entry = { key: 'entry', bot_key: 'test', team_id: 'team', race_edition_id: race.id, race_name: race.name,
    rider_ids: riders.slice(0, minimum === 8 ? 9 : 8).map(rider => rider.id), roles: [], leader_rider_id: 'r1' };
  entry.roles = entry.rider_ids.map(riderId => ({ riderId, role: riderId === 'r1' ? 'leader' : 'domestique' }));
  const plan = { registrations: [entry], roster_updates: [], preparation_targets: [{ ...structuredClone(entry), rider_id: 'r1', objective_ids: ['mountain-objective'] }],
    riders: riders.map(rider => ({ id: rider.id, team_id: 'team', after: { projected_race_days: 30, guaranteed_projected_race_days: 30 } })) };
  const snapshot = { context: [{ team_id: 'team', bot_key: 'test', current_day_number: 6 }], riders, calendar: [race], registrations: [] };
  const scoreForRace = (rider, race) => race.stages[0].profile_type === 'mountain' ? rider.mountain : rider.sprint;
  return { snapshot, plan, scoreForRace };
}

test('Amen only accepts real road sprint opportunities, including a mixed tour with sprint stages', () => {
  const { snapshot, scoreForRace } = fixture(), rider = snapshot.riders[0], fit = createManagedSpecialistCompatibility(scoreForRace);
  const stage = snapshot.calendar[0].stages[0];
  assert.equal(fit(rider, { stages: [stage] }), false);
  assert.equal(fit(rider, { stages: [{ ...stage, stage_type: 'individual_time_trial', profile_type: 'time_trial' }] }), false);
  assert.equal(fit(rider, { stages: [stage, { ...stage, profile_type: 'sprint' }] }), true);
});

test('a superfluous antagonistic helper is removed without touching the sponsor leader or the quota', () => {
  const { snapshot, plan, scoreForRace } = fixture(), before = structuredClone(plan);
  const result = cleanManagedSpecialistAssignments(snapshot, plan, { scoreForRace, isCompatible: createManagedSpecialistCompatibility(scoreForRace) });
  assert.equal(result.plan.registrations[0].rider_ids.length, 8);
  assert.ok(!result.plan.registrations[0].rider_ids.includes(amen));
  assert.equal(result.plan.preparation_targets[0].leader_rider_id, 'r1');
  assert.equal(result.plan.riders.find(rider => rider.id === amen).after.projected_race_days, 29);
  assert.deepEqual(plan, before);
});

test('the first accounts are not permanently exempted from a later global specialty correction',()=>{
  const {snapshot,plan,scoreForRace}=fixture();snapshot.context[0].bot_key='tibz21';
  plan.registrations[0].bot_key='tibz21';plan.preparation_targets[0].bot_key='tibz21';
  const result=cleanManagedSpecialistAssignments(snapshot,plan,{scoreForRace,isCompatible:createManagedSpecialistCompatibility(scoreForRace)});
  assert.ok(!result.plan.registrations[0].rider_ids.includes(amen));
  const preserved=cleanManagedSpecialistAssignments(snapshot,plan,{scoreForRace,isCompatible:createManagedSpecialistCompatibility(scoreForRace),frozenAccounts:['tibz21']});
  assert.deepEqual(preserved.plan.registrations,plan.registrations);
});

test('an unsuitable specialist at the roster minimum is replaced only by an available compatible teammate below the cap', () => {
  const { snapshot, plan, scoreForRace } = fixture(7);
  plan.registrations[0].rider_ids = plan.registrations[0].rider_ids.slice(0, 7);
  plan.registrations[0].roles = plan.registrations[0].roles.slice(0, 7);
  plan.preparation_targets[0].rider_ids = [...plan.registrations[0].rider_ids];
  for (const rider of plan.riders.slice(7)) { rider.after.projected_race_days = 29; rider.after.guaranteed_projected_race_days = 29; }
  const result = cleanManagedSpecialistAssignments(snapshot, plan, { scoreForRace, isCompatible: createManagedSpecialistCompatibility(scoreForRace) });
  assert.equal(result.plan.registrations[0].rider_ids.length, 7);
  assert.ok(!result.plan.registrations[0].rider_ids.includes(amen));
  assert.ok(result.plan.riders.every(rider => rider.after.projected_race_days <= 30));
});

test('a puncheur with useful sprint and acceleration can support a sprint train instead of being treated as an incompatible GC leader', () => {
  const { scoreForRace } = fixture(), fit = createManagedSpecialistCompatibility(scoreForRace);
  const rider = { id: 'puncheur', mountain: 50, hills: 81, sprint: 69, acceleration: 75, endurance: 70, flat: 52, cobbles: 59, time_trial: 43, equipment_bonus: {} };
  assert.equal(fit(rider, { stages: [{ id:'sprint-stage',stage_type: 'road', profile_type: 'sprint',distance_km:120 }] }), true);
});

test('sub80 specialists and an absolute forecast above72 never grant permission for the wrong terrain', () => {
  const fit=createManagedSpecialistCompatibility(()=>90);
  const rider={id:'punch',mountain:45,hills:77,sprint:43,cobbles:42,time_trial:44,flat:51,endurance:65,resistance:65};
  const stage={id:'mountain',stage_type:'road',profile_type:'mountain',distance_km:160};
  assert.equal(fit(rider,{stages:[stage]}),false);
  assert.equal(fit(rider,{stages:[{...stage,profile_type:'hilly'}]}),true);
  assert.equal(fit(rider,{stages:[{...stage,stage_type:'individual_time_trial',profile_type:'time_trial'}]}),false);
});

test('a cobbled specialist is directed toward cobbles, not a pure individual TT', () => {
  const fit=createManagedSpecialistCompatibility(()=>90);
  const rider={id:'pave',mountain:50,hills:48,sprint:47,cobbles:76,time_trial:46,flat:54,endurance:66,resistance:68};
  const stage={id:'pave-stage',stage_type:'road',profile_type:'cobbles',distance_km:180};
  assert.equal(fit(rider,{stages:[stage]}),true);
  assert.equal(fit(rider,{stages:[{...stage,stage_type:'individual_time_trial',profile_type:'time_trial'}]}),false);
});
