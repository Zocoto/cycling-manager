import test from 'node:test';
import assert from 'node:assert/strict';
import { refineManagedTestSportingAssignments } from './managed-test-sporting-refinement.mjs';
import { createManagedSportingScorer } from './managed-test-sporting-score.mjs';

const stats = ['mountain', 'hills', 'flat', 'cobbles', 'sprint', 'acceleration', 'endurance', 'resistance', 'recovery', 'time_trial', 'prologue', 'downhill', 'breakaway'];
function fixture() {
  const context = [{ team_id: 'team', bot_key: 'test-account', season_id: 'season', current_day_number: 6, season_days: 28 }];
  const riders = Array.from({ length: 4 }, (_, index) => ({ id: `r${index}`, team_id: 'team', name: `Rider ${index}`, status: 'active',
    ...Object.fromEntries(stats.map(stat => [stat, 70])), camp_days: [], favorite_race_ids: [], equipment_bonus: {}, form: 100 }));
  Object.assign(riders[0], { sprint: 95 }); Object.assign(riders[1], { sprint: 50 });
  const race = (id, category, day, profile = 'sprint', slot = 'late') => ({ id, race_id: `catalog-${id}`, name: id, category,
    competition_type: 'standard', race_format: 'one_day', stage_count: 1, first_day: day, last_day: day,
    stages: [{ id: `${id}-stage`, day, slot, stage_type: 'road', profile_type: profile, profile_variant: null, stage_number: 1,
      distance_km: 72, status: 'planned', departure_at: `2026-12-${String(day + 3).padStart(2, '0')}T17:00:00Z` }] });
  const calendar = [race('small', 'national', 28), race('large', 'elite', 28)];
  const registration = (id, ids) => ({ key: id, team_id: 'team', bot_key: 'test-account', race_edition_id: id, race_name: id,
    rider_ids: ids, leader_rider_id: ids[0], roles: ids.map((riderId, index) => ({ riderId, role: index ? 'domestique' : 'leader' })), objective_ids: [] });
  const registrations = [registration('small', ['r0', 'r2']), registration('large', ['r1', 'r3'])];
  const plan = { registrations, roster_updates: [], preparation_targets: registrations.map(entry => ({ ...structuredClone(entry),
    rider_id: entry.leader_rider_id, target_day: 28, objective_ids: [] })), riders: riders.map(rider => ({ id: rider.id, after: { projected_race_days: 30 } })) };
  return { snapshot: { context, riders, calendar, registrations: [], busy: [] }, plan,
    scoreForRace: (rider, race) => race.stages[0].profile_type === 'cobbles' ? rider.cobbles : rider.sprint };
}

test('the best sprinter moves from a small race to the major sprint at identical JDC and gains leadership', () => {
  const { snapshot, plan, scoreForRace } = fixture(), before = structuredClone(plan);
  const result = refineManagedTestSportingAssignments(snapshot, plan, { scoreForRace });
  const large = result.plan.registrations.find(entry => entry.race_edition_id === 'large');
  assert.ok(large.rider_ids.includes('r0'));
  assert.equal(large.leader_rider_id, 'r0');
  assert.equal(large.roles.find(role => role.riderId === 'r0').role, 'leader_sprinter');
  assert.ok(Object.values(result.individual_jdc_deltas).every(value => value === 0));
  assert.deepEqual(plan, before);
});

test('frozen accounts and sponsor rosters remain byte-for-byte unchanged', () => {
  const { snapshot, plan, scoreForRace } = fixture();
  const frozen = refineManagedTestSportingAssignments(snapshot, plan, { scoreForRace, frozenAccounts: ['test-account'] });
  assert.deepEqual(frozen.plan, plan);
  plan.preparation_targets.find(target => target.race_edition_id === 'large').objective_ids = ['sponsor'];
  const protectedPlan = refineManagedTestSportingAssignments(snapshot, plan, { scoreForRace });
  assert.deepEqual(protectedPlan.plan.registrations.find(entry => entry.race_edition_id === 'large'), plan.registrations[1]);
  assert.equal(protectedPlan.sequence.length, 0);
});

test('already real rosters and incompatible stage counts cannot be exchanged', () => {
  const first = fixture(); first.snapshot.registrations = [{ ...structuredClone(first.plan.registrations[1]), id: 'real', status: 'accepted' }];
  first.plan.registrations.pop();
  assert.equal(refineManagedTestSportingAssignments(first.snapshot, first.plan, { scoreForRace: first.scoreForRace }).sequence.length, 0);
  const second = fixture(); second.snapshot.calendar[0].stages.push({ ...second.snapshot.calendar[0].stages[0], id: 'another-stage', slot: 'early' });
  assert.equal(refineManagedTestSportingAssignments(second.snapshot, second.plan, { scoreForRace: second.scoreForRace }).sequence.length, 0);
});

test('a native camp or other simultaneous race blocks the tempting sporting exchange', () => {
  const first = fixture(); first.snapshot.riders[0].camp_days = [28];
  assert.equal(refineManagedTestSportingAssignments(first.snapshot, first.plan, { scoreForRace: first.scoreForRace }).sequence.length, 0);
  const second = fixture(); second.snapshot.busy = [{ rider_id: 'r0', registration_id: 'uneditable-callup',
    registration_status: 'accepted', status: 'confirmed', days: [28] }];
  assert.equal(refineManagedTestSportingAssignments(second.snapshot, second.plan, { scoreForRace: second.scoreForRace }).sequence.length, 0);
});

test('a major evening sprinter is not additionally sent onto a long selective morning race', () => {
  const { snapshot, plan, scoreForRace } = fixture();
  snapshot.calendar[0].stages[0].day = 11;
  const morning = { ...structuredClone(snapshot.calendar[1]), id: 'hybrid', race_id: 'hybrid-catalog', name: 'hybrid',
    stages: [{ ...snapshot.calendar[1].stages[0], id: 'hybrid-stage', slot: 'early', distance_km: 226, profile_type: 'cobbles' }] };
  snapshot.calendar.push(morning);
  const sprint = plan.registrations[1]; sprint.rider_ids = ['r0', 'r3']; sprint.roles = [{ riderId: 'r0', role: 'leader' }, { riderId: 'r3', role: 'domestique' }];
  const hybrid = { ...structuredClone(sprint), key: 'hybrid', race_edition_id: 'hybrid', race_name: 'hybrid', rider_ids: ['r1', 'r2'],
    roles: [{ riderId: 'r1', role: 'leader' }, { riderId: 'r2', role: 'domestique' }], leader_rider_id: 'r1' };
  plan.registrations.push(hybrid); plan.preparation_targets.push({ ...structuredClone(hybrid), rider_id: 'r1' });
  snapshot.riders[0].cobbles = 99;
  const result = refineManagedTestSportingAssignments(snapshot, plan, { scoreForRace });
  assert.ok(!result.plan.registrations.find(entry => entry.race_edition_id === 'hybrid').rider_ids.includes('r0'));
  assert.ok(result.plan.registrations.find(entry => entry.race_edition_id === 'large').rider_ids.includes('r0'));
});

test('intrinsic native-plus-gear scoring ignores current form and counts native elite premium only once', () => {
  const { snapshot } = fixture(); snapshot.riders[0].sprint = 80; snapshot.riders[0].equipment_bonus = { sprint: 10 };
  const race = snapshot.calendar[1], score = createManagedSportingScorer(snapshot, []), rider = snapshot.riders[0];
  assert.ok(Math.abs(score(rider, race) - 83.6) < 1e-6);
  const lowForm = { ...structuredClone(snapshot), riders: snapshot.riders.map(candidate => ({ ...candidate, form: 1, morale: 1 })) };
  assert.ok(Math.abs(createManagedSportingScorer(lowForm, [])(lowForm.riders[0], race) - score(rider, race)) < 1e-8);
});

test('real hilly-cobbles geometry has the same native route score with or without a declared variant', () => {
  const { snapshot } = fixture(); const race = snapshot.calendar[1]; race.stages[0].profile_type = 'hilly';
  // Keep the authored route valid: stale distance mismatches are intentionally
  // regenerated by the application before either native forecast branch.
  race.stages[0].distance_km = 23;
  snapshot.riders[0] = { ...snapshot.riders[0], sprint: 70, cobbles: 40 };
  snapshot.riders[1] = { ...snapshot.riders[1], sprint: 70, cobbles: 90 };
  const segments = [{ stage_id: race.stages[0].id, segment: { id: 'cobbles', segment_number: 1, terrain_type: 'flat', surface_type: 'cobbles', distance_km: 20, average_gradient_pct: 0 } },
    { stage_id: race.stages[0].id, segment: { id: 'climb', segment_number: 2, terrain_type: 'climb', surface_type: 'asphalt', distance_km: 3, average_gradient_pct: 5 } }];
  const plain = createManagedSportingScorer(snapshot, segments);
  assert.ok(plain(snapshot.riders[1], race) > plain(snapshot.riders[0], race) + 10);
  race.stages[0].profile_variant = 'hilly_cobbles'; const hybrid = createManagedSportingScorer(snapshot, segments);
  assert.ok(hybrid(snapshot.riders[1], race) > hybrid(snapshot.riders[0], race) + 10);
  for (const rider of snapshot.riders) assert.ok(Math.abs(plain(rider, race) - hybrid(rider, race)) < 1e-6);
});
