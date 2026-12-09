import test from 'node:test';
import assert from 'node:assert/strict';
import { densifyManagedTestSeason } from './managed-test-season-density-planner.mjs';

const now = Date.parse('2026-12-09T10:00:00Z');
const options = { now, minimumRaceDays: 3, targetRaceDays: 5, maxRaceDays: 5 };
const stats = ['mountain', 'hills', 'flat', 'cobbles', 'time_trial', 'sprint', 'acceleration', 'endurance', 'resistance', 'recovery', 'downhill', 'prologue', 'breakaway'];
function race(id, day, slot = 'early', extra = {}) {
  const stages = extra.stages ?? [{ id: `${id}-stage`, day, slot, day_slot: slot, profile_type: 'hilly', distance_km: 150,
    status: 'planned', departure_at: new Date(now + (day - 2) * 86400000 + (slot === 'late' ? 8 : 4) * 3600000).toISOString() }];
  return { id, race_id: `catalog-${id}`, name: id, category: 'national', competition_type: 'standard', minimum_reputation: 0,
    status: 'registration_open', registration_policy: 'open', registration_closes_at: '2026-12-30T00:00:00Z',
    withdrawal_closes_at: '2026-12-30T00:00:00Z', minimum_roster_size: 2, maximum_roster_size: 4, field_limit: 30, entries: 0,
    country_id: 'fr', continent_code: 'europe', profiles: ['hilly'], stages, stage_count: stages.length,
    days: [...new Set(stages.map(stage => stage.day))], first_day: Math.min(...stages.map(stage => stage.day)), last_day: Math.max(...stages.map(stage => stage.day)), ...extra };
}
function fixture(teamCount = 1, riderCount = 8) {
  const context = Array.from({ length: teamCount }, (_, index) => ({ team_id: `team-${index}`, bot_key: `account-${index}`, team_season_id: `ts-${index}`,
    season_id: 'season', game_year: 6, current_day_number: 2, season_days: 28, division_code: 'world', reputation_points: 500,
    registration_country_id: 'fr', continent_code: 'europe', sponsored: true }));
  const riders = context.flatMap(team => Array.from({ length: riderCount }, (_, index) => ({ id: `${team.team_id}-r${index}`, team_id: team.team_id,
    name: `Rider ${index}`, status: 'active', ...Object.fromEntries(stats.map(stat => [stat, 65 - index])), season_race_days: 0,
    projected_season_race_days: 0, form: 100, morale: 80, camp_days: [], favorite_race_ids: [] })));
  const calendar = Array.from({ length: 10 }, (_, index) => race(`race-${index}`, 3 + Math.floor(index / 2), index % 2 ? 'late' : 'early'));
  return { now: new Date(now).toISOString(), context, riders, calendar, registrations: [], busy: [], objectives: [], preparers: [] };
}
const first = () => ({ season_id: 'season', game_year: 6, registrations: [], preparation_targets: [], camp_proposals: [], reconnaissance_proposals: [] });

test('all riders receive the individual minimum without a winning-chance gate or a fourteen-race ceiling', () => {
  const snapshot = fixture(), initial = first(), copy = structuredClone(snapshot);
  const planned = densifyManagedTestSeason(snapshot, initial, options);
  assert.equal(planned.diagnostics.below_minimum, 0);
  assert.ok(planned.riders.every(rider => rider.after.projected_race_days >= 3 && rider.after.projected_race_days <= 5));
  assert.deepEqual(snapshot, copy);
  assert.deepEqual(planned, densifyManagedTestSeason(snapshot, initial, options));
  assert.equal(planned.registrations_include_baseline, true);
});

test('different half-day slots can both be used and a multi-stage tour counts every stage', () => {
  const snapshot = fixture(1, 4), initial = first();
  snapshot.calendar = [race('tour', 3, 'early', { stages: [3, 4].flatMap(day => ['early', 'late'].map(slot => ({ id: `${day}-${slot}`, day, slot,
    profile_type: 'hilly', status: 'planned', departure_at: new Date(now + day * 86400000).toISOString() }))) }), race('final', 5)];
  const planned = densifyManagedTestSeason(snapshot, initial, { ...options, minimumRaceDays: 5 });
  assert.equal(planned.diagnostics.below_minimum, 0);
  assert.ok(planned.riders.every(rider => rider.after.projected_race_days === 5));
  assert.equal(planned.registrations.find(entry => entry.race_edition_id === 'tour').stage_count, 4);
});

test('real partial rosters are completed with exact optimistic roles and preserved sponsor leaders/supports', () => {
  const snapshot = fixture(), initial = first(), existing = snapshot.calendar[0];
  const roles = [{ riderId: snapshot.riders[0].id, role: 'leader' }, { riderId: snapshot.riders[1].id, role: 'domestique' }];
  snapshot.registrations = [{ id: 'existing', team_id: 'team-0', bot_key: 'account-0', team_season_id: 'ts-0', race_edition_id: existing.id,
    status: 'accepted', rider_ids: roles.map(role => role.riderId), roles }];
  for (const rider of snapshot.riders.slice(0, 2)) rider.projected_season_race_days = 1;
  initial.preparation_targets = [{ team_id: 'team-0', race_edition_id: existing.id, leader_rider_id: snapshot.riders[0].id,
    objective_ids: ['sponsor-objective'], rider_ids: roles.map(role => role.riderId), roles }];
  const planned = densifyManagedTestSeason(snapshot, initial, options), update = planned.roster_updates.find(entry => entry.race_edition_id === existing.id);
  assert.ok(update); assert.deepEqual(update.expected_roles, roles);
  assert.equal(update.rider_ids.length, 4);
  assert.ok(roles.every(role => update.roles.some(next => next.riderId === role.riderId && next.role === role.role)));
  assert.equal(planned.preparation_targets.find(entry => entry.race_edition_id === existing.id).leader_rider_id, roles[0].riderId);
});

test('existing local preparation-only entries stay preparable without completing or creating low-tier rosters', () => {
  const snapshot = fixture(), initial = first();snapshot.context[0].sponsored = false;
  snapshot.calendar = [race('accepted-local', 3, 'early', { category: 'local', preparation_only: true, maximum_roster_size: 6 }),
    race('unbooked-regional', 4, 'early', { category: 'regional', preparation_only: true, maximum_roster_size: 6 })];
  const ids = snapshot.riders.slice(0, 4).map(rider => rider.id), roles = ids.map((riderId, index) => ({ riderId, role: index ? 'auto' : 'leader' }));
  snapshot.registrations = [{ id: 'existing-local', team_id: 'team-0', team_season_id: 'ts-0', race_edition_id: 'accepted-local', status: 'accepted', rider_ids: ids, roles }];
  for (const rider of snapshot.riders.slice(0, 4)) rider.projected_season_race_days = 1;
  const planned = densifyManagedTestSeason(snapshot, initial, options);
  assert.equal(planned.registrations.length, 0);assert.equal(planned.roster_updates.length, 0);assert.equal(planned.preparation_targets.length, 1);
  assert.deepEqual(planned.preparation_targets[0].rider_ids, ids);assert.deepEqual(planned.preparation_targets[0].roles, roles);
  assert.ok(planned.riders.slice(4).every(rider => rider.after.projected_race_days === 0));
});

test('a stale virtual preparation-only baseline cannot create an entry or inflate projected race days', () => {
  const snapshot = fixture(1, 4), initial = first();snapshot.calendar = [race('read-only-local', 3, 'early', { category: 'local', preparation_only: true })];
  initial.registrations = [{ key: 'stale-local-plan', team_id: 'team-0', race_edition_id: 'read-only-local', expected_status: 'accepted',
    rider_ids: snapshot.riders.map(rider => rider.id), roles: snapshot.riders.map(rider => ({ riderId: rider.id, role: 'auto' })) }];
  const planned = densifyManagedTestSeason(snapshot, initial, options);
  assert.equal(planned.registrations.length, 0);assert.equal(planned.preparation_targets.length, 0);
  assert.ok(planned.riders.every(rider => rider.after.projected_race_days === 0));
});

test('virtual baseline registrations are merged as creations once, never updated as nonexistent rows', () => {
  const snapshot = fixture(), initial = first(), chosen = snapshot.calendar[0];
  initial.registrations = [{ key: 'original-virtual', team_id: 'team-0', bot_key: 'account-0', team_season_id: 'ts-0', race_edition_id: chosen.id,
    expected_status: 'accepted', rider_ids: snapshot.riders.slice(0, 2).map(rider => rider.id), roles: snapshot.riders.slice(0, 2).map((rider, index) => ({ riderId: rider.id, role: index ? 'domestique' : 'leader' })) }];
  const planned = densifyManagedTestSeason(snapshot, initial, options);
  assert.equal(planned.registrations.filter(entry => entry.race_edition_id === chosen.id).length, 1);
  assert.equal(planned.roster_updates.length, 0);
  assert.equal(planned.registrations.find(entry => entry.race_edition_id === chosen.id).rider_ids.length, 4);
});

test('real camps block both slots but unbooked camp proposals do not immobilize riders', () => {
  const snapshot = fixture(1, 4), initial = first(); snapshot.riders[0].camp_days = [3];
  initial.camp_proposals = [{ key: 'virtual-camp', start_day: 4, end_day: 4, rider_ids: snapshot.riders.map(rider => rider.id) }];
  const planned = densifyManagedTestSeason(snapshot, initial, options);
  assert.ok(!planned.registrations.some(entry => entry.days.includes(3) && entry.rider_ids.includes(snapshot.riders[0].id)));
  assert.ok(planned.registrations.some(entry => entry.days.includes(4)));
  assert.deepEqual(planned.camp_proposals, []);
});

test('reputation, foreign local rules, Elite wildcards and fresh global capacity are respected', () => {
  const snapshot = fixture(2, 4), initial = first();
  snapshot.calendar = [race('single-slot', 3, 'early', { field_limit: 1 }), race('elite', 4, 'early', { category: 'elite' }),
    race('foreign-local', 5, 'early', { category: 'local', country_id: 'be' }), race('too-expensive', 6, 'early', { minimum_reputation: 1000 })];
  const planned = densifyManagedTestSeason(snapshot, initial, options);
  assert.equal(planned.registrations.length, 1);
  assert.equal(planned.registrations[0].race_edition_id, 'single-slot');
  assert.ok(planned.registrations.every(entry => entry.expected_status === 'accepted'));
  const full = densifyManagedTestSeason(snapshot, initial, { ...options, latestCalendar: { rows: [{ edition: { id: 'single-slot', field_limit: 1 }, entries: 1 }] } });
  assert.equal(full.registrations.length, 0);
});

test('pending existing stages are distinguished from the guaranteed accepted programme', () => {
  const snapshot = fixture(1, 4), initial = first(), race = snapshot.calendar[0];
  snapshot.registrations = [{ id: 'old-pending', team_id: 'team-0', bot_key: 'account-0', race_edition_id: race.id, status: 'pending',
    rider_ids: snapshot.riders.map(rider => rider.id), roles: snapshot.riders.map(rider => ({ riderId: rider.id, role: 'auto' })) }];
  for (const rider of snapshot.riders) rider.projected_season_race_days = 1;
  const planned = densifyManagedTestSeason(snapshot, initial, options);
  assert.ok(planned.riders.every(rider => rider.after.pending_race_days === 1));
  assert.ok(planned.riders.every(rider => rider.after.guaranteed_projected_race_days === rider.after.projected_race_days - 1));
  assert.equal(planned.diagnostics.below_minimum, 0);
});
