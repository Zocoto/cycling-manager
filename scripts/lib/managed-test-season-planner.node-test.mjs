import test from 'node:test';
import assert from 'node:assert/strict';
import { managedTestProfileScore, planManagedTestSeason } from './managed-test-season-planner.mjs';

const now = Date.parse('2026-12-09T10:00:00Z');
const stats = ['mountain', 'hills', 'flat', 'time_trial', 'cobbles', 'sprint', 'acceleration', 'downhill', 'endurance', 'resistance', 'recovery', 'breakaway', 'prologue'];
const options = { now };
function race(id, day, extra = {}) {
  const days = extra.days ?? [day];
  return { id, race_id: `catalog-${id}`, name: id, category: 'national', competition_type: 'standard', registration_policy: 'open',
    status: 'planned', minimum_reputation: 0, registration_closes_at: '2026-12-30T00:00:00Z', wildcard_closes_at: '2026-12-30T00:00:00Z',
    withdrawal_closes_at: '2026-12-30T00:00:00Z', minimum_roster_size: 4, maximum_roster_size: 4,
    country_id: 'fr', continent_code: 'europe', first_day: days[0], last_day: days.at(-1), days, stage_count: days.length,
    race_format: days.length > 1 ? 'stage_race' : 'one_day', profiles: ['hilly'], entries: 0, field_limit: 30,
    stages: days.map((d, index) => ({ id: `${id}-s${index + 1}`, day: d, slot: 'late', stage_number: index + 1, stage_type: 'road',
      status: 'planned', profile_type: 'hilly', distance_km: 165, departure_at: new Date(now + (d - 6) * 86_400_000 + 5 * 3_600_000).toISOString() })), ...extra };
}
function fixture(teamCount = 1, riderCount = 4) {
  const context = Array.from({ length: teamCount }, (_, index) => ({ bot_key: `account-${index}`, team_id: `team-${index}`, team_season_id: `ts-${index}`,
    season_id: 'season-6', game_year: 6, current_day_number: 6, season_days: 28, cash_balance: 200000, projected_budget: 180000,
    reputation_points: 500, division_code: 'world', registration_country_id: 'fr', continent_code: 'europe', sponsored: true }));
  const riders = context.flatMap(team => Array.from({ length: riderCount }, (_, index) => ({ id: `${team.team_id}-r${index}`, team_id: team.team_id,
    status: 'active', name: `Rider ${index}`, ...Object.fromEntries(stats.map(stat => [stat, stat === 'hills' ? 78 - index : 65])),
    form: 95, morale: 70, season_race_days: 5, camp_days: [], favorite_race_ids: [] })));
  return { context, riders, calendar: [race('week-two', 10), race('week-three', 17), race('week-four', 24)], busy: [], registrations: [], objectives: [], preparers: [] };
}
function objective(snapshot, raceId, extra = {}) {
  return { bot_key: snapshot.context[0].bot_key, objective_id: `objective-${raceId}`, objective_type: 'race_result', status: 'active',
    satisfaction_points: 30, role: 'principal', target_details: { raceEditionId: raceId }, ...extra };
}

test('arbitrary explicit accounts and the current season/day are supported without mutation', () => {
  const snapshot = fixture(2), before = structuredClone(snapshot);
  const planned = planManagedTestSeason(snapshot, options);
  assert.equal(planned.current_day, 6); assert.equal(planned.season_id, 'season-6');
  assert.equal(planned.registrations.length, 6);
  assert.deepEqual(planned, planManagedTestSeason(snapshot, options));
  assert.deepEqual(snapshot, before);
  assert.ok(planned.riders.every(rider => rider.after.projected_race_days <= 30));
});

test('duplicate scopes, foreign riders and mixed season states fail before producing actions', () => {
  const snapshot = fixture(); snapshot.riders.push({ ...snapshot.riders[0] });
  assert.throws(() => planManagedTestSeason(snapshot, options), /Duplicate rider/);
  snapshot.riders.pop(); snapshot.riders[0].team_id = 'foreign';
  assert.throws(() => planManagedTestSeason(snapshot, options), /Foreign rider/);
  const mixed = fixture(2); mixed.context[1].current_day_number = 7;
  assert.throws(() => planManagedTestSeason(mixed, options), /Mixed season/);
});

test('sponsor targets take priority over a more winnable conflicting filler race', () => {
  const snapshot = fixture(); snapshot.calendar = [race('easy', 10, { competitor_best_score: 40 }), race('target', 10, { competitor_best_score: 90 })];
  snapshot.objectives = [objective(snapshot, 'target')];
  const planned = planManagedTestSeason(snapshot, options);
  assert.deepEqual(planned.registrations.map(entry => entry.race_edition_id), ['target']);
  assert.equal(planned.registrations[0].reason, 'sponsor_objective');
  assert.deepEqual(planned.registrations[0].objective_ids, ['objective-target']);
});

test('an achieved objective does not commandeer the calendar and unrelated objectives do not match every race', () => {
  const snapshot = fixture(); snapshot.calendar = [race('easy', 10, { competitor_best_score: 40 }), race('old-target', 10, { competitor_best_score: 90 })];
  snapshot.objectives = [objective(snapshot, 'old-target', { status: 'achieved' }), objective(snapshot, 'not-this-race')];
  const planned = planManagedTestSeason(snapshot, options);
  assert.deepEqual(planned.registrations.map(entry => entry.race_edition_id), ['easy']);
  assert.equal(planned.registrations[0].reason, 'competitive_profile');
});

test('matching primary strengths selects the correct leader instead of the strongest unrelated note', () => {
  const snapshot = fixture(); snapshot.calendar = [race('cobbles', 10, { profiles: ['cobbles'], competitor_best_score: 60 })];
  snapshot.riders[0].mountain = 91; snapshot.riders[0].cobbles = 50;
  snapshot.riders[1].cobbles = 87; snapshot.riders[1].mountain = 40;
  const planned = planManagedTestSeason(snapshot, options);
  assert.equal(planned.registrations[0].leader_rider_id, snapshot.riders[1].id);
  assert.equal(planned.registrations[0].roles.find(role => role.riderId === snapshot.riders[1].id).role, 'leader');
});

test('exact preferred race receives the real +2 bonus while the same country is only a smaller tie-break', () => {
  const snapshot = fixture(), rider = snapshot.riders[0], exact = race('exact', 10), another = race('another', 10);
  const base = managedTestProfileScore(rider, exact);
  const favorite = { ...rider, favorite_race_ids: [exact.race_id] };
  assert.equal(managedTestProfileScore(favorite, exact) - base, 2);
  const countries = new Map([[exact.race_id, 'fr']]);
  assert.ok(Math.abs(managedTestProfileScore(favorite, another, { favoriteCountriesByRace: countries }) - managedTestProfileScore(rider, another) - 0.35) < 1e-8);
});

test('known opposition steers a roster toward the more winnable race', () => {
  const snapshot = fixture(); snapshot.calendar = [race('hard', 10, { category: 'world', competitor_best_score: 86 }), race('better', 10, { competitor_best_score: 60 })];
  const planned = planManagedTestSeason(snapshot, options);
  assert.deepEqual(planned.registrations.map(entry => entry.race_edition_id), ['better']);
  assert.ok(planned.registrations[0].rationale.estimated_win_chance > 0.9);
});

test('shared race capacity is conserved and allocated to the account with the sponsor objective', () => {
  const snapshot = fixture(2); snapshot.calendar = [race('one-slot', 10, { field_limit: 1 })];
  snapshot.objectives = [objective(snapshot, 'one-slot', { bot_key: snapshot.context[1].bot_key })];
  const planned = planManagedTestSeason(snapshot, options);
  assert.equal(planned.registrations.length, 1); assert.equal(planned.registrations[0].team_id, 'team-1');
});

test('closed, foreign local, sponsored regional, past and nonstandard editions are not newly booked', () => {
  const snapshot = fixture(); snapshot.calendar = [race('closed', 10, { registration_closes_at: '2026-12-01T00:00:00Z' }),
    race('foreign', 11, { category: 'local', country_id: 'be' }), race('regional', 12, { category: 'regional' }),
    race('past', 5), race('worlds', 13, { competition_type: 'world_championship' })];
  assert.equal(planManagedTestSeason(snapshot, options).registrations.length, 0);
});

test('future calendar can include today only before its real deadline, and covers the real final day', () => {
  const snapshot = fixture(); snapshot.calendar = [race('today', 6), race('end', 28), race('after', 29)];
  assert.deepEqual(planManagedTestSeason(snapshot, options).registrations.map(entry => entry.race_edition_id).sort(), ['end', 'today']);
});

test('international/pending busy rosters, camps and injuries reserve whole days', () => {
  const snapshot = fixture(); snapshot.calendar = [race('blocked', 10), race('healed', 17)];
  snapshot.busy = [{ rider_id: snapshot.riders[0].id, days: [10], registration_id: 'callup', registration_status: 'pending', status: 'confirmed', stage_count: 1 }];
  snapshot.riders[1].camp_days = [10]; snapshot.riders[2].injury_until = '2026-12-14T23:00:00Z';
  const planned = planManagedTestSeason(snapshot, options);
  assert.deepEqual(planned.registrations.map(entry => entry.race_edition_id), ['healed']);
});

test('existing registrations are kept verbatim and every remaining engagement receives a preparation target', () => {
  const snapshot = fixture(); snapshot.calendar = [race('existing', 10), race('other', 17)];
  snapshot.registrations = [{ id: 'existing-registration', bot_key: 'account-0', team_id: 'team-0', race_edition_id: 'existing', status: 'accepted',
    rider_ids: snapshot.riders.map(rider => rider.id), roles: snapshot.riders.map((rider, index) => ({ riderId: rider.id, role: index === 2 ? 'leader' : 'domestique' })) }];
  const planned = planManagedTestSeason(snapshot, options);
  assert.equal(planned.withdrawals.length, 0);
  assert.deepEqual(planned.registrations.map(entry => entry.race_edition_id), ['other']);
  assert.equal(planned.existing_preparation_targets[0].leader_rider_id, snapshot.riders[2].id);
  assert.deepEqual(planned.existing_preparation_targets[0].rider_ids, snapshot.registrations[0].rider_ids);
});

test('a withdrawn engagement or explicit team/race exclusion is never registered again', () => {
  const snapshot = fixture(2); snapshot.calendar = [race('withdrawn', 12)];
  snapshot.registrations = [{ id: 'withdrawn-registration', team_id: 'team-0', bot_key: 'account-0',
    race_edition_id: 'withdrawn', status: 'withdrawn', rider_ids: [] }];
  const withdrawn = planManagedTestSeason(snapshot, options);
  assert.deepEqual(withdrawn.registrations.map(entry => entry.bot_key), ['account-1']);
  assert.equal(withdrawn.existing_preparation_targets.length, 0);
  snapshot.registrations = [];
  const excluded = planManagedTestSeason(snapshot, { ...options, excludedTeamRaces: [{ team_id: 'team-0', race_edition_id: 'withdrawn' }] });
  assert.deepEqual(excluded.registrations.map(entry => entry.bot_key), ['account-1']);
  assert.throws(() => planManagedTestSeason(snapshot, { ...options, excludedTeamRaces: [{ team_id: 'foreign-team', race_edition_id: 'withdrawn' }] }), /explicit team\/calendar scope/);
});

test('authoritative projected JDC are not counted twice with busy registrations', () => {
  const snapshot = fixture(); snapshot.calendar = [];
  for (const rider of snapshot.riders) {
    rider.season_race_days = 4; rider.projected_season_race_days = 10;
    snapshot.busy.push({ rider_id: rider.id, registration_id: 'old', registration_status: 'accepted', status: 'confirmed', days: [7, 8, 9], stage_count: 3 });
  }
  const planned = planManagedTestSeason(snapshot, options);
  assert.ok(planned.riders.every(rider => rider.after.projected_race_days === 10));
});

test('30 JDC is preferred and only a healthy, high-morale sponsor programme can modestly exceed it', () => {
  const snapshot = fixture(); snapshot.calendar = [race('tour', 15, { days: [15, 16, 17] })];
  snapshot.objectives = [objective(snapshot, 'tour')];
  for (const rider of snapshot.riders) { rider.season_race_days = 30; rider.morale = 70; }
  assert.equal(planManagedTestSeason(snapshot, options).registrations.length, 0);
  for (const rider of snapshot.riders) rider.morale = 85;
  const healthy = planManagedTestSeason(snapshot, options);
  assert.equal(healthy.registrations.length, 1); assert.ok(healthy.riders.every(rider => rider.after.projected_race_days === 33));
  assert.ok(healthy.warnings.every(warning => warning.code !== 'reviewed_moderate_overload' || warning.estimated_morale_after_overload >= 65));
  snapshot.riders[0].personality_key = 'colerique';
  assert.equal(planManagedTestSeason(snapshot, options).registrations.length, 0);
});

test('Etapovore permits a useful extra winning race but does not excuse a hopeless programme', () => {
  const snapshot = fixture(); for (const rider of snapshot.riders) { rider.season_race_days = 30; rider.has_etapovore = true; rider.morale = 60; }
  snapshot.calendar = [race('win', 10, { competitor_best_score: 55 })];
  const planned = planManagedTestSeason(snapshot, options);
  assert.equal(planned.registrations.length, 1); assert.ok(planned.warnings.some(warning => warning.estimated_morale_after_overload === 60.5));
  snapshot.calendar = [race('unlikely', 10, { competitor_best_score: 80 })];
  assert.equal(planManagedTestSeason(snapshot, options).registrations.length, 0);
});

test('a long tour does not prevent an unrelated later race but is not extended by an adjacent filler', () => {
  const snapshot = fixture(); snapshot.calendar = [race('tour', 7, { days: [7, 8, 9, 10, 11, 12, 13, 14] }), race('adjacent', 15), race('later', 20)];
  snapshot.registrations = [{ id: 'tour-registration', bot_key: 'account-0', team_id: 'team-0', race_edition_id: 'tour', status: 'accepted', rider_ids: snapshot.riders.map(rider => rider.id) }];
  const planned = planManagedTestSeason(snapshot, options);
  assert.ok(!planned.registrations.some(entry => entry.race_edition_id === 'adjacent'));
  assert.ok(planned.registrations.some(entry => entry.race_edition_id === 'later'));
});

test('leader rest before a sponsor target is protected from filler races', () => {
  const snapshot = fixture(); snapshot.calendar = [race('target', 12), race('tempting', 11, { competitor_best_score: 30 })];
  snapshot.objectives = [objective(snapshot, 'target')];
  const planned = planManagedTestSeason(snapshot, options);
  assert.deepEqual(planned.registrations.map(entry => entry.race_edition_id), ['target']);
});

test('an occupied pre-objective rest day for the strongest rider chooses another rested leader', () => {
  const snapshot = fixture(1, 5); snapshot.calendar = [race('target', 12)];
  snapshot.objectives = [objective(snapshot, 'target')];
  snapshot.busy = [{ rider_id: snapshot.riders[0].id, registration_id: 'prior-race',
    registration_status: 'accepted', days: [10], stage_count: 1 }];
  const planned = planManagedTestSeason(snapshot, options);
  assert.equal(planned.registrations.length, 1);
  assert.equal(planned.registrations[0].leader_rider_id, snapshot.riders[1].id);
  assert.deepEqual(planned.registrations[0].objective_ids, ['objective-target']);
});

test('one genuine rest day can keep the substantially stronger healthy leader on a sponsor objective', () => {
  const snapshot = fixture(1, 5); snapshot.calendar = [race('target', 12)];
  snapshot.objectives = [objective(snapshot, 'target')]; snapshot.riders[0].hills = 100;
  snapshot.busy = [{ rider_id: snapshot.riders[0].id, registration_id: 'prior-race',
    registration_status: 'accepted', days: [10], stage_count: 1 }];
  const planned = planManagedTestSeason(snapshot, options), entry = planned.registrations[0];
  assert.equal(entry.leader_rider_id, snapshot.riders[0].id);
  assert.equal(entry.rationale.missing_pre_objective_rest_days, 1);
  assert.equal(entry.rationale.leader_score - entry.rationale.effective_leader_score, 3);
});

test('a short previous race can precede an objective without rest only with recovery protected afterwards', () => {
  const snapshot = fixture(1, 5); snapshot.calendar = [race('target', 12), race('filler', 13, { competitor_best_score: 30 })];
  snapshot.objectives = [objective(snapshot, 'target')]; snapshot.riders[0].hills = 100; snapshot.riders[0].morale = 85;
  snapshot.busy = [{ rider_id: snapshot.riders[0].id, registration_id: 'prior-race',
    registration_status: 'accepted', days: [11], stage_count: 1 }];
  const planned = planManagedTestSeason(snapshot, options), entry = planned.registrations.find(candidate => candidate.race_edition_id === 'target');
  assert.equal(entry.leader_rider_id, snapshot.riders[0].id);
  assert.equal(entry.rationale.missing_pre_objective_rest_days, 2);
  assert.deepEqual(entry.rationale.reserved_recovery_days, [13, 14]);
  assert.ok(planned.registrations.filter(candidate => candidate.race_edition_id === 'filler').every(candidate => !candidate.rider_ids.includes(snapshot.riders[0].id)));
});

test('a hard prior block, weak condition, low morale or no recovery window requires a rested objective leader', () => {
  for (const reason of ['hard_block', 'weak_condition', 'low_morale', 'blocked_recovery']) {
    const snapshot = fixture(1, 5); snapshot.calendar = [race('target', 12)];
    snapshot.objectives = [objective(snapshot, 'target')]; snapshot.riders[0].hills = 100;
    snapshot.busy = [{ rider_id: snapshot.riders[0].id, registration_id: 'prior-race', registration_status: 'accepted',
      days: reason === 'hard_block' ? [9, 10, 11] : [11], hard: reason === 'hard_block', stage_count: reason === 'hard_block' ? 3 : 1 }];
    if (reason === 'weak_condition') snapshot.riders[0].form = 60;
    if (reason === 'low_morale') snapshot.riders[0].morale = 60;
    if (reason === 'blocked_recovery') snapshot.busy.push({ rider_id: snapshot.riders[0].id, registration_id: 'after-race', registration_status: 'accepted', days: [13], stage_count: 1 });
    const entry = planManagedTestSeason(snapshot, options).registrations.find(candidate => candidate.race_edition_id === 'target');
    assert.ok(entry, reason); assert.notEqual(entry.leader_rider_id, snapshot.riders[0].id, reason);
  }
});

test('necessary recovery is booked only in a genuinely free future slot with cash/projection reserves', () => {
  const snapshot = fixture(); snapshot.calendar = [race('target', 10)]; snapshot.objectives = [objective(snapshot, 'target')];
  for (const rider of snapshot.riders) rider.form = 70;
  const planned = planManagedTestSeason(snapshot, options);
  assert.equal(planned.camp_proposals.length, 1);
  const camp = planned.camp_proposals[0];
  assert.ok(camp.start_day > 6 && camp.end_day < 10); assert.equal(camp.camp_type, 'classic');
  assert.ok(planned.teams[0].cash_after_proposals >= 30000); assert.ok(planned.teams[0].projected_after_proposals >= 25000);
  snapshot.context[0].cash_balance = -1; snapshot.context[0].projected_budget = -500;
  const poor = planManagedTestSeason(snapshot, options);
  assert.equal(poor.camp_proposals.length, 0); assert.equal(poor.reconnaissance_proposals.length, 0);
});

test('reconnaissance is scoped to an accepted sponsor target, precedes the whole tour and charges one mission for its participants', () => {
  const snapshot = fixture(); snapshot.calendar = [race('target', 12, { days: [12, 13, 14] })]; snapshot.objectives = [objective(snapshot, 'target')];
  const planned = planManagedTestSeason(snapshot, options);
  assert.equal(planned.reconnaissance_proposals.length, 1);
  const recon = planned.reconnaissance_proposals[0];
  assert.equal(recon.end_day, 11); assert.equal(recon.start_day, 10); assert.equal(recon.expected_cost, 3000);
  assert.equal(recon.rider_ids.length, 3);
  assert.ok(recon.rider_ids.includes(planned.registrations[0].leader_rider_id));
  snapshot.reconnaissances = [{ target_stage_id: recon.target_stage_id, rider_ids: recon.rider_ids, status: 'completed' }];
  assert.equal(planManagedTestSeason(snapshot, options).reconnaissance_proposals.length, 0);
});

test('equipment bonuses in either stat convention and the exact favorite bonus are included unless native ratings are required', () => {
  const snapshot = fixture(), rider = snapshot.riders[0], event = race('equipped', 10, { profiles: ['time_trial'] });
  const base = managedTestProfileScore(rider, event);
  const camel = { ...rider, equipment_bonus: { timeTrial: 8, flat: 2, endurance: 2 }, favorite_race_ids: [event.race_id] };
  const snake = { ...rider, equipment_bonus: { time_trial: 8, flat: 2, endurance: 2 }, favorite_race_ids: [event.race_id] };
  assert.equal(managedTestProfileScore(camel, event), managedTestProfileScore(snake, event));
  assert.ok(managedTestProfileScore(camel, event) > base + 7);
  assert.equal(managedTestProfileScore({ ...camel, native_ratings_only: true }, event), base + 2);
  assert.equal(managedTestProfileScore(camel, { ...event, native_ratings_only: true }), base + 2);
});

test('national championships are only prepared from their existing automatic entries, never newly registered', () => {
  const snapshot = fixture(); snapshot.calendar = [race('CN', 12, { competition_type: 'national_championship' })];
  snapshot.objectives = [objective(snapshot, 'CN')];
  assert.equal(planManagedTestSeason(snapshot, options).registrations.length, 0);
  snapshot.registrations = [{ id: 'automatic-cn', bot_key: 'account-0', team_id: 'team-0', race_edition_id: 'CN', status: 'accepted', rider_ids: snapshot.riders.map(rider => rider.id) }];
  const planned = planManagedTestSeason(snapshot, options);
  assert.equal(planned.registrations.length, 0);
  assert.equal(planned.existing_preparation_targets.length, 1);
  assert.deepEqual(planned.existing_preparation_targets[0].objective_ids, ['objective-CN']);
});

test('preparation-only local and regional editions preserve existing four-rider targets without new entries', () => {
  for (const category of ['local', 'regional']) {
    const snapshot = fixture(); snapshot.context[0].sponsored = false;
    snapshot.calendar = [race('existing-low-tier', 10, { category, preparation_only: true, maximum_roster_size: 6 }),
      race('other-low-tier', 17, { category, preparation_only: true, maximum_roster_size: 6 })];
    const roles = snapshot.riders.map((rider, index) => ({ riderId: rider.id, role: index ? 'auto' : 'leader' }));
    snapshot.registrations = [{ id: 'existing', team_id: 'team-0', bot_key: 'account-0', team_season_id: 'ts-0', race_edition_id: 'existing-low-tier',
      status: 'accepted', rider_ids: roles.map(row => row.riderId), roles }];
    const planned = planManagedTestSeason(snapshot, options);
    assert.equal(planned.registrations.length, 0);assert.equal(planned.preparation_targets.length, 1);
    assert.equal(planned.preparation_targets[0].existing, true);assert.equal(planned.preparation_targets[0].rider_ids.length, 4);
    assert.equal(planned.preparation_targets[0].race_edition_id, 'existing-low-tier');
  }
});

test('a known mission quote is charged once even when the remaining budget could pay for only one individual price', () => {
  const snapshot = fixture(); snapshot.calendar = [race('target', 12)]; snapshot.objectives = [objective(snapshot, 'target')];
  snapshot.context[0].cash_balance = 34000; snapshot.context[0].projected_budget = 29000;
  const planned = planManagedTestSeason(snapshot, { ...options, reconCosts: { national: { one_day: 4000 } } });
  assert.equal(planned.reconnaissance_proposals[0].rider_ids.length, 3);
  assert.equal(planned.reconnaissance_proposals[0].expected_cost, 4000);
  assert.equal(planned.teams[0].cash_after_proposals, 30000);
  assert.equal(planned.teams[0].projected_after_proposals, 25000);
});

test('an Elite wildcard stays pending and receives no costly reconnaissance', () => {
  const snapshot = fixture(); snapshot.calendar = [race('elite', 12, { category: 'elite' })]; snapshot.objectives = [objective(snapshot, 'elite')];
  const planned = planManagedTestSeason(snapshot, options);
  assert.equal(planned.registrations[0].expected_status, 'pending'); assert.equal(planned.reconnaissance_proposals.length, 0);
  snapshot.objectives = []; assert.equal(planManagedTestSeason(snapshot, options).registrations.length, 0);
});

test('team/race version caching produces exactly the uncached programme across shared capacity and changing opposition', () => {
  const snapshot = fixture(3, 8);
  snapshot.calendar = Array.from({ length: 18 }, (_, index) => race(`event-${index}`, 7 + index, {
    field_limit: index % 3 === 0 ? 1 : 2,
    competitor_best_score: 59 + index % 8,
    profiles: [index % 2 === 0 ? 'cobbles' : 'hilly'],
  }));
  snapshot.objectives = [objective(snapshot, 'event-5'), objective(snapshot, 'event-11', { bot_key: 'account-2' })];
  snapshot.riders[0].form = 72;
  snapshot.riders[4].equipment_bonus = { cobbles: 6 };
  const cached = planManagedTestSeason(snapshot, options);
  const uncached = planManagedTestSeason(snapshot, { ...options, cacheCandidates: false });
  assert.deepEqual(cached, uncached);
});
