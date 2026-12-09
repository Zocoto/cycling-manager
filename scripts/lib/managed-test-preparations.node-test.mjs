import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from 'file:///C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js';
import { buildManagedTestPreparations } from './managed-test-preparations.mjs';
import { compileManagedTestBatchSql } from './managed-test-action-sql.mjs';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const now = Date.parse('2026-12-09T10:00:00Z');
const axes = ['mountain', 'hills', 'flat', 'time_trial', 'cobbles', 'sprint', 'acceleration', 'downhill', 'endurance', 'resistance', 'recovery', 'breakaway', 'prologue'];
function fixture() {
  const team = { team_id: id(1), team_season_id: id(2), bot_key: 'tibz21', season_id: id(3), game_year: 6, current_day_number: 6 };
  const riders = Array.from({ length: 8 }, (_, i) => ({ id: id(100 + i), team_id: team.team_id, status: 'active', form: 98, morale: 80, fatigue: 0,
    ...Object.fromEntries(axes.map((axis) => [axis, 65])),
    ...(i === 0 ? { mountain: 88, time_trial: 80, endurance: 84, resistance: 82, recovery: 85 } : i === 1 ? { sprint: 90, acceleration: 86, flat: 80 }
      : i === 2 ? { sprint: 77, acceleration: 79, flat: 82 } : i === 3 ? { sprint: 74, acceleration: 75, flat: 85 }
        : i === 4 ? { mountain: 80, endurance: 85, resistance: 82 } : i === 7 ? { breakaway: 84, endurance: 79 } : {}) }));
  const race = { id: id(10), competition_type: 'standard', race_format: 'stage_race', category: 'continental',
    stages: [{ id: id(20), stage_number: 1, stage_type: 'road', profile_type: 'flat', status: 'planned', departure_at: '2026-12-10T13:00:00Z' },
      { id: id(21), stage_number: 2, stage_type: 'road', profile_type: 'mountain', status: 'planned', departure_at: '2026-12-11T13:00:00Z',
        segments: [{ segment_number: 1, terrain_type: 'flat', distance_km: 130 }, { segment_number: 2, terrain_type: 'climb', distance_km: 15, average_gradient_pct: 8 }] }] };
  const registration = { id: id(30), team_id: team.team_id, team_season_id: team.team_season_id, bot_key: team.bot_key,
    race_edition_id: race.id, status: 'accepted', rider_ids: riders.map((rider) => rider.id) };
  const target = { team_id: team.team_id, bot_key: team.bot_key, race_edition_id: race.id, rider_ids: [...registration.rider_ids],
    leader_rider_id: riders[0].id, reason: 'sponsor_race_result', objective_ids: [id(50)] };
  return { snapshot: { context: [team], riders, calendar: [race], registrations: [registration] }, plan: { preparation_targets: [target] }, team, riders, race, registration, target };
}
const build = (f) => buildManagedTestPreparations(f.snapshot, f.plan, { now });
function singleTT(overrides = {}) {
  const f = fixture(); f.race.race_format = 'one_day'; f.race.stages = [{ ...f.race.stages[0], stage_type: 'individual_time_trial', profile_type: 'time_trial', ...overrides }];
  f.riders[0].time_trial = 97; f.riders[0].flat = 92; f.riders[0].endurance = 90;
  return f;
}

test('pure deterministic preparation covers every future stage with the actual complete owned roster', () => {
  const f = fixture(), before = JSON.stringify(f), result = build(f);
  assert.equal(result.actions.length, 2);
  assert.deepEqual(result, build(f)); assert.equal(JSON.stringify(f), before);
  for (const action of result.actions) {
    assert.equal(action.max_cash_cost, 0); assert.equal(action.team_id, f.team.team_id);
    assert.equal(action.rpc, 'save_current_team_race_preparation_with_sprint');
    assert.deepEqual(action.args.p_roles.map((role) => role.riderId).sort(), [...f.registration.rider_ids].sort());
    assert.equal(new Set(action.args.p_roles.map((role) => role.riderId)).size, f.riders.length);
    assert.ok(action.args.p_roles.filter((role) => ['leader', 'leader_sprinter'].includes(role.role)).length <= 1);
  }
});

test('road and TT actions conform to the strict offline native SQL compiler without metadata fields in actions', () => {
  for (const f of [fixture(), singleTT(), singleTT({ stage_type: 'team_time_trial' })]) {
    const identities = Array.from({ length: 20 }, (_, index) => ({ director_id: id(3000 + index), auth_user_id: id(4000 + index),
      team_id: index === 0 ? f.team.team_id : id(5000 + index), team_season_id: index === 0 ? f.team.team_season_id : id(6000 + index) }));
    const sql = compileManagedTestBatchSql({ identities, seasonId: f.team.season_id, currentDay: 6, actions: build(f).actions });
    assert.match(sql, /save_current_team_(race_preparation_with_sprint|time_trial_preparation)/);
    assert.ok(build(f).actions.every((action) => !Object.hasOwn(action, 'bot_key')));
  }
});

test('GC leader stays stable while the flat stage uses the best sprinter and an ordered leadout train', () => {
  const f = fixture(), result = build(f);
  for (const plan of result.stage_plans) assert.equal(plan.leader_rider_id, f.target.leader_rider_id);
  const flat = result.stage_plans[0], roles = new Map(flat.roles.map((role) => [role.riderId, role.role]));
  assert.equal(roles.get(f.riders[1].id), 'sprinter');
  assert.equal(flat.strategy.sprintTrainOrder.length, 2);
  assert.ok(flat.strategy.sprintTrainOrder.every((riderId) => roles.get(riderId) === 'leadout'));
  assert.equal(flat.strategy.objective, 'general_classification');
});

test('a registered tour leader who is also the best sprinter keeps the exact native leader role', () => {
  const f = fixture(); f.riders[0].sprint = 98; f.riders[0].acceleration = 95; f.riders[0].flat = 95;
  assert.equal(build(f).stage_plans[0].roles.find((role) => role.riderId === f.riders[0].id).role, 'leader_sprinter');
  f.registration.roles = f.riders.map((rider, index) => ({ riderId: rider.id, role: index === 0 ? 'leader' : 'auto' }));
  const built = build(f);
  for (const plan of built.stage_plans) {
    assert.equal(plan.roles.find((row) => row.riderId === f.riders[0].id).role, 'leader');
    assert.equal(plan.roles.filter((row) => ['leader', 'leader_sprinter'].includes(row.role)).length, 1);
  }
  const flat = built.stage_plans[0];
  assert.equal(flat.roles.find((row) => row.riderId === f.riders[1].id).role, 'sprinter');
  assert.equal(flat.strategy.sprintTrainOrder.length, 2);assert.ok(!flat.strategy.sprintTrainOrder.includes(f.riders[0].id));
});

test('actual declared tour leader overrides a stale target and a stronger computed leader without taking a helper mission', () => {
  const f = fixture(), leader = f.riders[4]; leader.mountain = 45; leader.time_trial = 40; leader.hills = 40;
  f.registration.roles = f.riders.map((rider) => ({ riderId: rider.id, role: rider.id === leader.id ? 'leader' : 'auto' }));
  const built = build(f);
  assert.ok(built.warnings.some((warning) => warning.reason === 'declared_tour_leader_preserved'));
  for (const plan of built.stage_plans) {
    assert.equal(plan.leader_rider_id, leader.id);assert.equal(plan.roles.find((row) => row.riderId === leader.id).role, 'leader');
    assert.equal(plan.roles.filter((row) => ['leader', 'leader_sprinter'].includes(row.role)).length, 1);
    const duties = ['lieutenantRiderId', 'dangerPacerRiderId', 'protectorRiderId', 'breakawayRiderId'].map((key) => plan.strategy[key]).filter(Boolean);
    assert.equal(new Set(duties).size, duties.length);assert.ok(!duties.includes(leader.id));
    assert.ok(duties.every((id) => plan.roles.find((row) => row.riderId === id).role === 'domestique' || id === plan.strategy.breakawayRiderId));
    assert.ok(!plan.strategy.sprintTrainOrder.includes(leader.id));
  }
  assert.equal(built.stage_plans[0].roles.find((row) => row.riderId === f.riders[1].id).role, 'sprinter');
});

test('a one-day race remains free to use leader-sprinter even if a different leader was registered', () => {
  const f = fixture(); f.race.race_format = 'one_day'; f.race.stages = [f.race.stages[0]];
  f.registration.roles = f.riders.map((rider, index) => ({ riderId: rider.id, role: index === 0 ? 'leader' : 'auto' }));
  const plan = build(f).stage_plans[0];assert.equal(plan.leader_rider_id, f.riders[1].id);
  assert.equal(plan.roles.find((row) => row.riderId === f.riders[1].id).role, 'leader_sprinter');
});

test('an authoritative reviewed hybrid leader survives a stronger pure-hills recommendation', () => {
  const f = fixture(); f.race.race_format = 'one_day'; f.race.stages = [{ ...f.race.stages[0], profile_type: 'hilly', profile_variant: 'hilly_cobbles' }];
  f.riders[0].hills = 75; f.riders[0].cobbles = 90; f.riders[0].acceleration = 65;
  f.riders[1].hills = 85; f.riders[1].cobbles = 30; f.riders[1].acceleration = 85;
  const unreviewed = build(f); assert.equal(unreviewed.stage_plans[0].leader_rider_id, f.riders[1].id);
  f.target.sporting_leader_authoritative = true;
  const reviewed = build(f), plan = reviewed.stage_plans[0];
  assert.equal(plan.leader_rider_id, f.riders[0].id); assert.equal(plan.roles.find((row) => row.riderId === f.riders[0].id).role, 'leader');
  assert.equal(plan.roles.filter((row) => ['leader', 'leader_sprinter'].includes(row.role)).length, 1);
  const missions = ['lieutenantRiderId', 'dangerPacerRiderId', 'protectorRiderId', 'breakawayRiderId'].map((key) => plan.strategy[key]).filter(Boolean);
  assert.equal(new Set(missions).size, missions.length); assert.ok(!missions.includes(f.riders[0].id));
  f.target.sporting_leader_authoritative = false; assert.deepEqual(build(f), unreviewed);
});

test('an authoritative one-day sprint leader receives the combined role and a coherent train', () => {
  for (const profile of ['flat', 'sprint']) {
    const f = fixture(); f.race.race_format = 'one_day'; f.race.stages = [{ ...f.race.stages[0], profile_type: profile }];
    f.target.sporting_leader_authoritative = true;
    const plan = build(f).stage_plans[0];
    assert.equal(plan.leader_rider_id, f.target.leader_rider_id);assert.equal(plan.roles.find((row) => row.riderId === f.target.leader_rider_id).role, 'leader_sprinter');
    assert.equal(plan.roles.filter((row) => ['leader', 'leader_sprinter', 'sprinter'].includes(row.role)).length, 1);
    assert.equal(plan.strategy.sprintTrainOrder.length, 2);assert.ok(plan.strategy.sprintTrainOrder.every((id) => id !== f.target.leader_rider_id && plan.roles.find((row) => row.riderId === id).role === 'leadout'));
    assert.ok(!['lieutenantRiderId', 'dangerPacerRiderId', 'protectorRiderId', 'breakawayRiderId'].some((key) => plan.strategy[key] === f.target.leader_rider_id));
  }
});

test('authoritative one-day flags never override the native tour leader or its separate stage sprinter', () => {
  const f = fixture();f.registration.roles = f.riders.map((rider, index) => ({ riderId: rider.id, role: index === 4 ? 'leader' : 'auto' }));
  const before = build(f);f.target.sporting_leader_authoritative = true;
  assert.deepEqual(build(f), before);assert.equal(build(f).stage_plans[0].leader_rider_id, f.riders[4].id);
  assert.equal(build(f).stage_plans[0].roles.find((row) => row.riderId === f.riders[1].id).role, 'sprinter');
});

test('a reviewed leader removed from the actual one-day roster stops for review instead of silently substituting', () => {
  const f = fixture(); f.race.race_format = 'one_day'; f.race.stages = [f.race.stages[0]]; f.target.sporting_leader_authoritative = true;
  f.registration.rider_ids = f.registration.rider_ids.filter((id) => id !== f.target.leader_rider_id);
  assert.throws(() => build(f), /reviewed one-day leader is no longer in the actual roster/);
});

test('special missions are distinct helpers and do not sacrifice the protected leader', () => {
  const f = fixture(), result = build(f);
  for (const plan of result.stage_plans) {
    const duties = ['lieutenantRiderId', 'dangerPacerRiderId', 'protectorRiderId', 'breakawayRiderId'].map((key) => plan.strategy[key]).filter(Boolean);
    assert.equal(new Set(duties).size, duties.length); assert.ok(duties.length >= 2);
    assert.ok(duties.every((riderId) => riderId !== plan.leader_rider_id && plan.roles.some((role) => role.riderId === riderId)));
  }
});

test('a one-day sprinter is protected rather than left without a designated leader', () => {
  const f = fixture(); f.race.race_format = 'one_day'; f.race.stages = [f.race.stages[0]];
  const plan = build(f).stage_plans[0];
  assert.equal(plan.leader_rider_id, f.riders[1].id);
  assert.equal(plan.roles.find((role) => role.riderId === f.riders[1].id).role, 'leader_sprinter');
  assert.ok(plan.strategy.protectorRiderId); assert.equal(plan.strategy.objective, 'sprint');
});

test('only an explicit fresh leader gets one measured high-energy final-climb attack', () => {
  const f = fixture(), plan = build(f).stage_plans[1];
  assert.deepEqual(plan.strategy.attackOrders, [{ riderId: f.riders[0].id, segmentNumber: 2, intensity: 'measured', condition: 'high_energy' }]);
  f.riders[0].form = 94; assert.equal(build(f).stage_plans[1].strategy.attackOrders.length, 0);
  f.riders[0].form = 98; delete f.target.leader_rider_id; assert.equal(build(f).stage_plans[1].strategy.attackOrders.length, 0);
});

test('no attack is invented without real segments or before a later hard tour stage', () => {
  const f = fixture(); delete f.race.stages[1].segments;
  assert.equal(build(f).stage_plans[1].strategy.attackOrders.length, 0);
  f.race.stages[1].segments = [{ segment_number: 20, terrain_type: 'climb' }];
  assert.equal(build(f).stage_plans[1].strategy.attackOrders.length, 0);
  f.race.stages[1].segments = [{ segment_number: 2, terrain_type: 'climb' }];
  f.race.stages.push({ ...f.race.stages[1], id: id(22), stage_number: 3, departure_at: '2026-12-12T13:00:00Z' });
  assert.equal(build(f).stage_plans[1].strategy.attackOrders.length, 0);
});

test('actual live roster wins over a stale planned target without resurrecting an abandoned rider', () => {
  const f = fixture(); f.registration.rider_ids.pop();
  const result = build(f); assert.equal(result.warnings[0].reason, 'roster_changed');
  assert.equal(result.actions[0].args.p_roles.length, 7);
  assert.ok(result.actions.every((action) => !action.args.p_roles.some((role) => role.riderId === f.riders[7].id)));
});

test('stages already completed, underway, departed or missing a departure are excluded, remaining tour stages stay prepared', () => {
  const f = fixture(); f.race.stages[0].status = 'completed';
  assert.equal(build(f).actions.length, 1);
  f.race.stages[0].status = 'planned'; f.race.stages[0].departure_at = '2026-12-09T09:00:00Z';
  assert.equal(build(f).actions.length, 1);
  f.race.stages[0].status = 'in_progress'; assert.equal(build(f).actions.length, 1);
  f.race.stages[0].status = 'planned'; delete f.race.stages[0].departure_at;
  assert.ok(build(f).skipped.some((row) => row.reason === 'missing_departure_time'));
});

test('normal pending invitation does not become an active preparation but a real pending elite wildcard can', () => {
  const f = fixture(); f.registration.status = 'pending';
  assert.equal(build(f).actions.length, 0);
  f.race.category = 'elite'; f.registration.entry_method = 'requested'; assert.equal(build(f).actions.length, 2);
  f.race.category = 'continental'; f.registration.preparable = true; assert.equal(build(f).actions.length, 2);
});

test('native international federation contexts remain outside a club preparation plan', () => {
  for (const kind of ['world_championship', 'continental_championship', 'nations_cup']) {
    const f = fixture(); f.race.competition_type = kind;
    assert.equal(build(f).actions.length, 0); assert.equal(build(f).skipped[0].reason, 'non_club_competition');
  }
});

test('an accepted automatic national road championship uses the normal club preparation RPC', () => {
  const f = fixture(); f.race.competition_type = 'national_road';
  const result = build(f);
  assert.equal(result.actions.length, 2);
  assert.ok(result.actions.every((action) => action.rpc === 'save_current_team_race_preparation_with_sprint'));
  assert.equal(JSON.stringify(f.registration.status), '"accepted"');
});

test('an accepted preparation-only local with four actual riders receives its normal preparation', () => {
  const f = fixture(); f.race.race_format = 'one_day'; f.race.category = 'local'; f.race.preparation_only = true; f.race.stages = [f.race.stages[0]];
  f.registration.rider_ids = f.registration.rider_ids.slice(0, 4); f.target.rider_ids = [...f.registration.rider_ids];
  const result = build(f);
  assert.equal(result.actions.length, 1);assert.equal(result.actions[0].rpc, 'save_current_team_race_preparation_with_sprint');
  assert.deepEqual(result.actions[0].args.p_roles.map(role => role.riderId).sort(), [...f.registration.rider_ids].sort());
});

test('an automatic national time trial can prepare the complete registered roster through the TT RPC', () => {
  const f = singleTT(); f.race.competition_type = 'national_time_trial';
  const result = build(f);
  assert.equal(result.actions.length, 1);
  assert.equal(result.actions[0].rpc, 'save_current_team_time_trial_preparation');
  assert.deepEqual(result.actions[0].args.p_plan.map((row) => row.riderId).sort(), [...f.registration.rider_ids].sort());
});

test('standard elite races retain equipment bonuses when choosing a sprinter', () => {
  const f = fixture(); f.race.race_format = 'one_day'; f.race.stages = [f.race.stages[0]]; f.race.category = 'elite';
  f.riders[2].equipment_bonus = { sprint: 22, acceleration: 20 };
  assert.equal(build(f).stage_plans[0].leader_rider_id, f.riders[2].id);
});

test('exact favorite race adds two across the ratings while another race in the same country does not', () => {
  const f = fixture(); f.race.race_format = 'one_day'; f.race.stages = [{ ...f.race.stages[0], profile_type: 'hilly' }];
  f.race.race_id = id(90); f.race.country_code = 'BE'; delete f.target.leader_rider_id;
  for (const rider of f.riders) for (const axis of axes) rider[axis] = 65;
  f.riders[0].hills = 78; f.riders[1].hills = 79;
  assert.equal(build(f).stage_plans[0].leader_rider_id, f.riders[1].id);
  f.riders[0].favorite_races = [{ race_id: id(90), country_code: 'BE' }];
  assert.equal(build(f).stage_plans[0].leader_rider_id, f.riders[0].id);
  f.riders[0].favorite_races = [{ race_id: id(91), country_code: 'BE' }];
  assert.equal(build(f).stage_plans[0].leader_rider_id, f.riders[1].id);
});

test('equipment points do not create the premium reserved to native ratings above 85', () => {
  const f = fixture(); f.race.race_format = 'one_day'; f.race.stages = [{ ...f.race.stages[0], profile_type: 'hilly' }]; delete f.target.leader_rider_id;
  for (const rider of f.riders) for (const axis of axes) rider[axis] = 65;
  f.riders[0].hills = 85; f.riders[0].equipment_bonus = { hills: 10 }; f.riders[1].hills = 93;
  assert.equal(build(f).stage_plans[0].leader_rider_id, f.riders[1].id);
});

test('an all-in TT is exceptional and requires an objective, explicit best leader, excellent condition and a recovery window', () => {
  const f = singleTT(), result = build(f), action = result.actions[0];
  assert.equal(action.rpc, 'save_current_team_time_trial_preparation');
  assert.equal(action.args.p_plan.find((row) => row.riderId === f.riders[0].id).effortMode, 'all_in');
  assert.ok(action.args.p_plan.every((row) => row.relaySharePct === null));
  assert.ok(!('p_roles' in action.args)); assert.ok(!('p_strategy' in action.args));
  f.target.objective_ids = []; assert.equal(build(f).actions[0].args.p_plan.find((row) => row.riderId === f.riders[0].id).effortMode, 'normal');
  f.target.objective_ids = [id(50)]; f.riders[0].form = 89; assert.notEqual(build(f).actions[0].args.p_plan.find((row) => row.riderId === f.riders[0].id).effortMode, 'all_in');
});

test('known future target protects the TT recovery window even before its registration exists', () => {
  const f = singleTT(), laterRace = { ...f.race, id: id(11), stages: [{ ...f.race.stages[0], id: id(23), departure_at: '2026-12-11T13:00:00Z' }] };
  f.snapshot.calendar.push(laterRace); f.plan.preparation_targets.push({ ...f.target, race_edition_id: laterRace.id });
  const result = build(f);
  assert.equal(result.actions[0].args.p_plan.find((row) => row.riderId === f.riders[0].id).effortMode, 'normal');
  assert.ok(result.skipped.some((row) => row.reason === 'registration_missing'));
});

test('current high form is not used to lock an all-in effort several weeks into the future', () => {
  const f = singleTT({ departure_at: '2026-12-25T13:00:00Z' });
  assert.equal(build(f).actions[0].args.p_plan.find((row) => row.riderId === f.riders[0].id).effortMode, 'normal');
});

test('team time trial shares are exact, stronger TT riders carry more, and nobody is assigned all-in', () => {
  const f = singleTT({ stage_type: 'team_time_trial' }), action = build(f).actions[0];
  assert.equal(action.args.p_plan.reduce((sum, row) => sum + row.relaySharePct, 0), 100);
  assert.ok(action.args.p_plan.every((row) => Number.isInteger(row.relaySharePct) && row.relaySharePct >= 0 && row.effortMode !== 'all_in'));
  assert.ok(action.args.p_plan.find((row) => row.riderId === f.riders[0].id).relaySharePct > action.args.p_plan.find((row) => row.riderId === f.riders[7].id).relaySharePct);
  assert.equal(action.args.p_roles.length, f.riders.length); assert.equal(action.args.p_strategy.collectivePosture, 'conservative');
});

test('low form riders conserve in a TT instead of exhausting themselves', () => {
  const f = singleTT(); f.riders[2].form = 70;
  assert.equal(build(f).actions[0].args.p_plan.find((row) => row.riderId === f.riders[2].id).effortMode, 'conserve');
});

test('foreign riders, duplicate rosters, account mismatch, duplicate targets and missing fixed time fail closed', () => {
  const f = fixture(); f.registration.rider_ids[0] = id(999);
  assert.throws(() => build(f), /Foreign or departed/);
  const duplicate = fixture(); duplicate.registration.rider_ids.push(duplicate.riders[0].id);
  assert.throws(() => build(duplicate), /Duplicate registered/);
  const mismatch = fixture(); mismatch.registration.bot_key = 'another'; assert.throws(() => build(mismatch), /account mismatch/);
  const targets = fixture(); targets.plan.preparation_targets.push({ ...targets.target }); assert.throws(() => build(targets), /Duplicate preparation target/);
  const time = fixture(); assert.throws(() => buildManagedTestPreparations(time.snapshot, time.plan), /fixed now/);
});

test('empty actual roster is skipped rather than preparing withdrawn or abandoned entries', () => {
  const f = fixture(); f.registration.rider_ids = [];
  const result = build(f); assert.equal(result.actions.length, 0); assert.equal(result.skipped[0].reason, 'empty_current_roster');
});

test('generated tour roles pass the actual native leader trigger in isolated PostgreSQL', async () => {
  const migration = readFileSync(new URL('../../supabase/migrations/20260914130000_lock_declared_leader_for_entire_stage_race.sql', import.meta.url), 'utf8');
  const definition = migration.match(/create function public\.enforce_declared_tour_leader_stage_role\(\)[\s\S]*?\n\$\$;/)?.[0];
  assert.ok(definition, 'Native trigger definition missing');
  const db = new PGlite();
  try {
    await db.exec(`create table races(id uuid primary key,race_format text);create table race_editions(id uuid primary key,race_id uuid);
      create table race_registrations(id uuid primary key,race_edition_id uuid);create table stages(id uuid primary key,race_edition_id uuid,stage_type text);
      create table race_rosters(race_registration_id uuid,rider_id uuid,status text,race_role text);
      create table stage_rider_unavailabilities(race_edition_id uuid,rider_id uuid);
      create table race_roster_stage_roles(race_registration_id uuid,stage_id uuid,rider_id uuid,race_role text);
      ${definition}
      create trigger native_leader_guard before insert or update on race_roster_stage_roles for each row execute function public.enforce_declared_tour_leader_stage_role();`);
    for (const mismatch of [false, true]) {
      const f = fixture(), leader = f.riders[mismatch ? 4 : 0];
      if (mismatch) { leader.mountain = 45; leader.time_trial = 40; leader.hills = 40; }
      else { leader.sprint = 98; leader.acceleration = 95; leader.flat = 95; }
      f.registration.roles = f.riders.map((rider) => ({ riderId: rider.id, role: rider.id === leader.id ? 'leader' : 'auto' }));
      await db.exec(`truncate races,race_editions,race_registrations,stages,race_rosters,race_roster_stage_roles;
        insert into races values('${id(90)}','stage_race');insert into race_editions values('${f.race.id}','${id(90)}');
        insert into race_registrations values('${f.registration.id}','${f.race.id}');
        insert into stages values ${f.race.stages.map((stage) => `('${stage.id}','${f.race.id}','road')`).join(',')};
        insert into race_rosters values ${f.registration.roles.map((row) => `('${f.registration.id}','${row.riderId}','confirmed','${row.role}')`).join(',')};`);
      const built = build(f);
      for (const action of built.actions) await db.exec(`insert into race_roster_stage_roles values ${action.args.p_roles.map((row) => `('${f.registration.id}','${action.args.p_stage_id}','${row.riderId}','${row.role}')`).join(',')}`);
      assert.equal((await db.query('select count(*)::integer count from race_roster_stage_roles')).rows[0].count, 16);
      await assert.rejects(db.exec(`insert into race_roster_stage_roles values('${f.registration.id}','${f.race.stages[0].id}','${leader.id}','leader_sprinter')`), /reste leader pendant tout le tour/);
      const other = f.riders.find((rider) => rider.id !== leader.id);
      await assert.rejects(db.exec(`insert into race_roster_stage_roles values('${f.registration.id}','${f.race.stages[0].id}','${other.id}','leader')`), /place de leader est réservée/);
    }
  } finally { await db.close(); }
});
