// Offline only. Produces reviewed native RPC payloads, never performs I/O.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { managedS5StagePreparation } from './managed-s5-preparation-planner-20261106.mjs';
import { managedS5ProfileFit } from './managed-s5-season-planner-20261106.mjs';

const axes = ['mountain', 'hills', 'flat', 'time_trial', 'cobbles', 'sprint', 'acceleration', 'downhill', 'endurance', 'resistance', 'recovery', 'breakaway', 'prologue'];
const roleValues = new Set(['auto', 'leader', 'sprinter', 'leader_sprinter', 'protected_rider', 'leadout', 'free_agent', 'domestique', 'mountain_classification']);
const ttTypes = new Set(['individual_time_trial', 'team_time_trial', 'prologue']);
const number = (value, fallback = 0) => value != null && Number.isFinite(Number(value)) ? Number(value) : fallback;
const uuid = (value) => assert.match(value ?? '', /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i, 'Expected a UUID');
const byId = (a, b) => a.id.localeCompare(b.id);
const stamp = (value) => typeof value === 'number' ? value : Date.parse(value);
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);
const stageDate = (stage) => stamp(stage.departure_at ?? stage.departureAt);
const stageNumber = (stage) => number(stage.stage_number ?? stage.stageNumber, 0);
const stageProfile = (stage) => stage.profile_type ?? stage.profile ?? 'mixed';
const category = (race) => race.category ?? race.category_code ?? race.race_category_code;
const isTour = (race) => race.race_format === 'stage_race' || (!race.race_format && race.stages.length > 1);
const objectiveTarget = (target) => !!target.objective_ids?.length || target.has_sponsor_objective === true;
const baseStrategy = () => ({ objective: 'balanced', collectivePosture: 'balanced', breakawayPolicy: 'avoid', chasePolicy: 'dangerous_breakaway',
  lieutenantRiderId: null, dangerPacerRiderId: null, protectorRiderId: null, breakawayRiderId: null, attackOrders: [], sprintTrainOrder: [] });

function normalizedRider(source, race) {
  const nativeOnly = race.native_ratings_only === true;
  const bonus = nativeOnly ? {} : source.equipment_bonus ?? source.equipment_bonuses ?? {};
  const favoriteIds = source.favorite_race_ids ?? source.favorite_races ?? source.favorites ?? [];
  const raceId = race.race_id ?? race.raceId;
  const favorite = !nativeOnly && !!raceId && favoriteIds.some((entry) => (typeof entry === 'string' ? entry : entry.race_id ?? entry.raceId) === raceId) ? 2 : 0;
  const ratings = Object.fromEntries(axes.map((key) => {
    const alias = key === 'time_trial' ? 'timeTrial' : key;
    const native = Math.max(0, Math.min(100, number(source[key] ?? source.ratings?.[key] ?? source.ratings?.[alias], 40)));
    // Same intrinsic curve as elite-native-ratings.ts: equipment and preferences
    // never earn native tiers, and the premium survives contextual caps.
    const premium = Math.max(0, native - 85) * .25 + Math.max(0, native - 90) * .25 + Math.max(0, native - 95) * .25;
    return [key, Math.max(0, Math.min(100, native + number(bonus[key] ?? bonus[alias]) + favorite)) + premium];
  }));
  return { ...source, ...ratings, id: source.id ?? source.rider_id, form: number(source.form, 75), morale: number(source.morale ?? source.moral, 60), fatigue: number(source.fatigue) };
}

function fit(rider, stage) {
  return managedS5ProfileFit(rider, { profiles: [stageProfile(stage)], race_format: 'one_day' });
}

function support(rider, stage) {
  return (fit(rider, stage) * .5 + rider.endurance * .22 + rider.resistance * .18 + rider.recovery * .1)
    * Math.max(.45, rider.form / 100);
}

function routePlan(team, race, stage, riders, target, declaredLeaderId = null) {
  const reviewedOneDay = !isTour(race) && target.sporting_leader_authoritative === true;
  const lockedLeaderId = declaredLeaderId ?? (reviewedOneDay ? target.leader_rider_id : null);
  if (reviewedOneDay) assert.ok(lockedLeaderId && riders.some((rider) => rider.id === lockedLeaderId), 'The reviewed one-day leader is no longer in the actual roster');
  const base = managedS5StagePreparation({ team, race, stage: { ...stage, profile: stageProfile(stage) }, riders,
    preferredLeaderId: target.leader_rider_id ?? null, hasSponsorObjective: objectiveTarget(target) });
  const roles = new Map(base.roles.map((row) => [row.riderId, row.role]));
  const strategy = { ...base.strategy, attackOrders: [], sprintTrainOrder: [...base.strategy.sprintTrainOrder] };
  if (lockedLeaderId) {
    // The native tour trigger reserves the exact 'leader' role for the rider
    // declared at registration, even when that rider would also win a sprint.
    for (const [id, role] of roles) if (['leader', 'leader_sprinter'].includes(role)) roles.set(id, 'domestique');
    const sprintStage = ['flat', 'sprint'].includes(stageProfile(stage));
    roles.set(lockedLeaderId, reviewedOneDay && sprintStage ? 'leader_sprinter' : 'leader');
    if (['flat', 'sprint'].includes(stageProfile(stage))) {
      for (const [id, role] of roles) if (['sprinter', 'leadout'].includes(role)) roles.set(id, 'domestique');
      const sprintScore = (rider) => .7 * rider.sprint + .2 * rider.acceleration + .1 * rider.flat;
      const leadoutScore = (rider) => .35 * rider.sprint + .3 * rider.acceleration + .2 * rider.flat + .15 * rider.resistance;
      const available = riders.filter((rider) => rider.id !== lockedLeaderId);
      // An authoritative one-day sprint leader is the sprinter. Tours keep a
      // separate sprinter while their declared GC leader remains exact 'leader'.
      const sprinter = reviewedOneDay ? null : [...available].sort((a, b) => sprintScore(b) - sprintScore(a) || byId(a, b))[0];
      if (sprinter) roles.set(sprinter.id, 'sprinter');
      const train = available.filter((rider) => rider.id !== sprinter?.id).sort((a, b) => leadoutScore(b) - leadoutScore(a) || byId(a, b)).slice(0, 2);
      for (const rider of train) roles.set(rider.id, 'leadout');
      strategy.sprintTrainOrder = train.sort((a, b) => leadoutScore(a) - leadoutScore(b) || byId(a, b)).map((rider) => rider.id);
    }
  }
  let leader = riders.find((rider) => ['leader', 'leader_sprinter'].includes(roles.get(rider.id)));
  if (!leader && ['flat', 'sprint'].includes(stageProfile(stage))) {
    const sprinter = riders.find((rider) => roles.get(rider.id) === 'sprinter');
    if (sprinter) { leader = sprinter; roles.set(sprinter.id, 'leader_sprinter'); }
  }
  const helpers = riders.filter((rider) => roles.get(rider.id) === 'domestique')
    .sort((a, b) => support(b, stage) - support(a, stage) || byId(a, b));
  // Every duty is distinct and belongs to a helper, never the protected leader.
  strategy.protectorRiderId = leader ? helpers.shift()?.id ?? null : null;
  strategy.lieutenantRiderId = leader ? helpers.shift()?.id ?? null : null;
  strategy.dangerPacerRiderId = leader ? helpers.shift()?.id ?? null : null;
  strategy.breakawayRiderId = null;
  const visibility = /breakaway|visibility|combat|échapp/i.test(String(target.reason ?? ''));
  if (visibility) {
    const attacker = [...helpers].sort((a, b) => (.7 * b.breakaway + .3 * b.endurance) - (.7 * a.breakaway + .3 * a.endurance) || byId(a, b))[0];
    if (attacker && attacker.form >= 85) {
      roles.set(attacker.id, 'free_agent'); strategy.breakawayRiderId = attacker.id;
      strategy.objective = 'breakaway'; strategy.breakawayPolicy = 'target'; strategy.chasePolicy = 'never';
    }
  }
  const segments = stage.segments ?? [];
  const finalClimb = [...segments].reverse().find((segment) => (segment.terrain_type ?? segment.terrain) === 'climb');
  const climbNumber = number(finalClimb?.segment_number ?? finalClimb?.segmentNumber);
  const laterSegments = segments.filter((segment) => number(segment.segment_number ?? segment.segmentNumber) > climbNumber);
  const closeToFinish = finalClimb && laterSegments.every((segment) => (segment.terrain_type ?? segment.terrain) === 'descent')
    && laterSegments.reduce((sum, segment) => sum + number(segment.distance_km ?? segment.distanceKm), 0) <= 5;
  const laterHardStage = race.stages.some((candidate) => stageDate(candidate) > stageDate(stage)
    && ['mountain', 'hilly'].includes(stageProfile(candidate)) && candidate.status !== 'cancelled');
  if (!visibility && leader?.id === target.leader_rider_id && leader.form >= 96 && leader.morale >= 60 && leader.fatigue <= 10
    && fit(leader, stage) >= 76 && ['mountain', 'hilly'].includes(stageProfile(stage)) && (!isTour(race) || !laterHardStage)
    && closeToFinish && Number.isInteger(climbNumber) && climbNumber > 0
    && climbNumber <= number(stage.segment_count, segments.length)) {
    strategy.attackOrders = [{ riderId: leader.id, segmentNumber: climbNumber, intensity: 'measured', condition: 'high_energy' }];
  }
  return { roles: [...roles].sort(([a], [b]) => a.localeCompare(b)).map(([riderId, role]) => ({ riderId, role })), strategy };
}

const ttFit = (rider) => rider.time_trial * .65 + rider.flat * .2 + rider.endurance * .15;

function relayShares(riders) {
  const weights = riders.map((rider) => Math.max(1, ttFit(rider) - 35) ** 2 * Math.max(.4, rider.form / 100));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const exact = weights.map((weight) => weight / total * 100), shares = exact.map(Math.floor);
  const remainder = 100 - shares.reduce((sum, value) => sum + value, 0);
  const order = riders.map((rider, index) => ({ index, fraction: exact[index] - shares[index], id: rider.id }))
    .sort((a, b) => b.fraction - a.fraction || a.id.localeCompare(b.id));
  for (let index = 0; index < remainder; index++) shares[order[index].index]++;
  return shares;
}

function ttPlan(race, stage, riders, target, startsByRider, now) {
  const teamTT = stage.stage_type === 'team_time_trial';
  const best = [...riders].sort((a, b) => ttFit(b) - ttFit(a) || byId(a, b))[0];
  const explicitLeader = riders.find((rider) => rider.id === target.leader_rider_id);
  const leader = explicitLeader ?? best;
  const shares = teamTT ? relayShares(riders) : null;
  const plans = riders.map((rider, index) => {
    const nextRace = (startsByRider.get(rider.id) ?? []).find((departure) => departure > stageDate(stage));
    const canRecover = nextRace == null || nextRace - stageDate(stage) >= 72 * 60 * 60 * 1000;
    const allIn = !teamTT && objectiveTarget(target) && rider.id === explicitLeader?.id && rider.id === best.id && ttFit(rider) >= 85
      && rider.form >= 95 && rider.morale >= 60 && rider.fatigue <= 10 && canRecover
      // Today's excellent form is not a forecast for an event several weeks away.
      && stageDate(stage) - now <= 48 * 60 * 60 * 1000;
    const conserve = rider.form < 80 || (isTour(race) && rider.id !== leader.id && (rider.form < 92 || ttFit(rider) < ttFit(best) - 12));
    return { riderId: rider.id, effortMode: allIn ? 'all_in' : conserve ? 'conserve' : 'normal', relaySharePct: shares ? shares[index] : null };
  });
  const result = { p_plan: plans };
  if (teamTT) {
    result.p_roles = riders.map((rider) => ({ riderId: rider.id, role: rider.id === leader.id ? 'leader' : 'domestique' }));
    result.p_strategy = { ...baseStrategy(), objective: isTour(race) ? 'general_classification' : 'balanced',
      collectivePosture: 'conservative', chasePolicy: 'never' };
  }
  return result;
}

function validatePayload(args, riderIds, stage) {
  const expected = [...riderIds].sort();
  const exact = (rows) => assert.deepEqual(rows.map((row) => row.riderId).sort(), expected, 'Preparation must contain every registered rider exactly once');
  if (args.p_plan) {
    exact(args.p_plan);
    assert.ok(args.p_plan.every((row) => ['conserve', 'normal', 'all_in'].includes(row.effortMode)));
    if (stage.stage_type === 'team_time_trial') assert.equal(args.p_plan.reduce((sum, row) => sum + row.relaySharePct, 0), 100);
  }
  if (args.p_roles) {
    exact(args.p_roles); assert.ok(args.p_roles.every((row) => roleValues.has(row.role)));
    assert.ok(args.p_roles.filter((row) => ['leader', 'leader_sprinter'].includes(row.role)).length <= 1, 'Multiple leaders');
    const strategy = args.p_strategy, duties = ['lieutenantRiderId', 'dangerPacerRiderId', 'protectorRiderId', 'breakawayRiderId'].map((key) => strategy[key]).filter(Boolean);
    assert.equal(new Set(duties).size, duties.length, 'Duplicate special missions');
    assert.ok(duties.every((id) => expected.includes(id) && !['leader', 'leader_sprinter'].includes(args.p_roles.find((role) => role.riderId === id).role)));
    assert.ok(strategy.attackOrders.length <= 2);
    assert.ok(strategy.sprintTrainOrder.every((id) => args.p_roles.some((row) => row.riderId === id && row.role === 'leadout')));
  }
}

/** Build only valid future preparations from actual, owned, preparable registrations. */
export function buildManagedTestPreparations(snapshot, seasonPlan = {}, options = {}) {
  const { context = [], riders = [], calendar = [], registrations = [] } = snapshot;
  const now = stamp(options.now ?? snapshot.now ?? context[0]?.now);
  assert.ok(Number.isFinite(now), 'A fixed now timestamp is required');
  assert.equal(new Set(context.map((team) => team.team_id)).size, context.length, 'Duplicate team identity');
  assert.equal(new Set(context.map((team) => team.bot_key)).size, context.length, 'Duplicate managed account');
  assert.equal(new Set(riders.map((rider) => rider.id ?? rider.rider_id)).size, riders.length, 'Duplicate rider');
  const teams = new Map(context.map((team) => [team.team_id, team])), races = new Map(calendar.map((race) => [race.id, {
    ...race, stages: race.stages ?? [], profiles: race.profiles ?? (race.stages ?? []).map(stageProfile),
    race_format: race.race_format ?? ((race.stages?.length ?? 0) > 1 ? 'stage_race' : 'one_day'),
  }]));
  assert.equal(races.size, calendar.length, 'Duplicate race in calendar');
  for (const team of context) { uuid(team.team_id); assert.ok(team.bot_key, 'Missing managed account key'); }
  assert.ok(riders.every((rider) => teams.has(rider.team_id)), 'Foreign rider in managed snapshot');
  for (const rider of riders) uuid(rider.id ?? rider.rider_id);
  const riderById = new Map(riders.map((rider) => [rider.id ?? rider.rider_id, rider]));
  const regByKey = new Map();
  for (const registration of registrations) {
    const team = teams.get(registration.team_id) ?? context.find((candidate) => candidate.bot_key === registration.bot_key
      || (registration.team_season_id && candidate.team_season_id === registration.team_season_id));
    assert.ok(team, 'Foreign registration in managed snapshot');
    assert.ok(!registration.team_id || registration.team_id === team.team_id, 'Registration ownership mismatch');
    assert.ok(!registration.bot_key || registration.bot_key === team.bot_key, 'Registration account mismatch');
    assert.ok(!registration.team_season_id || registration.team_season_id === team.team_season_id, 'Registration season mismatch');
    const key = `${team.team_id}:${registration.race_edition_id}`;
    assert.ok(!regByKey.has(key), 'Duplicate team-race registration');
    regByKey.set(key, { ...registration, team_id: team.team_id });
  }
  const targets = seasonPlan.preparation_targets ?? [], targetByKey = new Map();
  for (const target of targets) {
    assert.ok(teams.has(target.team_id), 'Foreign preparation target');
    assert.ok(!target.bot_key || target.bot_key === teams.get(target.team_id).bot_key, 'Target account mismatch');
    const key = `${target.team_id}:${target.race_edition_id}`;
    assert.ok(!targetByKey.has(key), 'Duplicate preparation target');
    targetByKey.set(key, target);
  }
  // Future planned targets also protect the recovery window if registration is not yet possible.
  const startsByRider = new Map();
  for (const source of [...regByKey.values(), ...targets]) {
    if (source.status && !['accepted', 'pending'].includes(source.status)) continue;
    const race = races.get(source.race_edition_id);
    for (const riderId of source.rider_ids ?? []) for (const stage of race?.stages ?? []) {
      if (stage.status === 'cancelled' || !Number.isFinite(stageDate(stage))) continue;
      const starts = startsByRider.get(riderId) ?? []; starts.push(stageDate(stage)); startsByRider.set(riderId, starts);
    }
  }
  for (const [id, starts] of startsByRider) startsByRider.set(id, [...new Set(starts)].sort((a, b) => a - b));
  const actions = [], skipped = [], stagePlans = [], warnings = [];
  for (const [key, target] of targetByKey) {
    const team = teams.get(target.team_id), race = races.get(target.race_edition_id), registration = regByKey.get(key);
    const skip = (reason, stageId = null) => skipped.push({ team_id: team.team_id, race_edition_id: target.race_edition_id, stage_id: stageId, reason });
    if (!race) { skip('race_missing'); continue; }
    uuid(race.id);
    if (!['standard', 'national_road', 'national_time_trial'].includes(race.competition_type ?? 'standard')) { skip('non_club_competition'); continue; }
    if (!registration) { skip('registration_missing'); continue; }
    const pending = registration.status === 'pending' && (registration.preparable === true || registration.is_preparable === true
      || (category(race) === 'elite' && registration.entry_method === 'requested'));
    if (registration.status !== 'accepted' && !pending) { skip('registration_not_preparable'); continue; }
    const ids = registration.rider_ids ?? [];
    if (!ids.length) { skip('empty_current_roster'); continue; }
    assert.equal(ids.length, new Set(ids).size, 'Duplicate registered roster');
    assert.ok(ids.every((id) => riderById.get(id)?.team_id === team.team_id
      && !['retired', 'archived'].includes(riderById.get(id).status)), 'Foreign or departed registered rider');
    if (target.rider_ids && JSON.stringify([...target.rider_ids].sort()) !== JSON.stringify([...ids].sort())) warnings.push({ key, reason: 'roster_changed', actual_rider_ids: [...ids].sort() });
    const roster = [...ids].sort().map((id) => normalizedRider(riderById.get(id), race));
    const declaredLeaders = isTour(race) ? (registration.roles ?? []).filter((row) => row.role === 'leader' && ids.includes(row.riderId)) : [];
    assert.ok(declaredLeaders.length <= 1, 'Multiple registered tour leaders');
    const declaredLeaderId = declaredLeaders[0]?.riderId ?? null;
    const actualTarget = declaredLeaderId ? { ...target, leader_rider_id: declaredLeaderId } : target;
    if (declaredLeaderId && target.leader_rider_id && target.leader_rider_id !== declaredLeaderId) warnings.push({ key, reason: 'declared_tour_leader_preserved', leader_rider_id: declaredLeaderId });
    for (const stage of [...race.stages].sort((a, b) => stageDate(a) - stageDate(b) || stageNumber(a) - stageNumber(b) || byId(a, b))) {
      uuid(stage.id);
      if (stage.status !== 'planned') { skip('stage_not_planned', stage.id); continue; }
      if (!Number.isFinite(stageDate(stage))) { skip('missing_departure_time', stage.id); continue; }
      if (stageDate(stage) <= now) { skip('stage_departed', stage.id); continue; }
      if (!['road', ...ttTypes].includes(stage.stage_type)) { skip('unsupported_stage_type', stage.id); continue; }
      const args = { p_race_edition_id: race.id, p_stage_id: stage.id };
      if (ttTypes.has(stage.stage_type)) Object.assign(args, ttPlan(race, stage, roster, actualTarget, startsByRider, now));
      else { const plan = routePlan(team, race, stage, roster, actualTarget, declaredLeaderId); args.p_roles = plan.roles; args.p_strategy = plan.strategy; }
      validatePayload(args, ids, stage);
      const rpc = ttTypes.has(stage.stage_type) ? 'save_current_team_time_trial_preparation' : 'save_current_team_race_preparation_with_sprint';
      const action = { key: `managed-test:${team.bot_key}:preparation:${hash({ rpc, args })}`,
        team_id: team.team_id, rpc, args, max_cash_cost: 0 };
      actions.push(action); stagePlans.push({ team_id: team.team_id, bot_key: team.bot_key, race_edition_id: race.id, stage_id: stage.id,
        stage_type: stage.stage_type, leader_rider_id: args.p_roles?.find((row) => ['leader', 'leader_sprinter'].includes(row.role))?.riderId ?? null,
        objective_ids: [...(target.objective_ids ?? [])], roles: args.p_roles ?? null, strategy: args.p_strategy ?? null, time_trial: args.p_plan ?? null });
    }
  }
  assert.equal(new Set(actions.map((action) => action.key)).size, actions.length, 'Duplicate preparation action');
  return { generated_at: new Date(now).toISOString(), actions, skipped, warnings, stage_plans: stagePlans,
    summary: { actions: actions.length, road: stagePlans.filter((plan) => plan.stage_type === 'road').length,
      time_trials: stagePlans.filter((plan) => plan.stage_type !== 'road').length, teams: new Set(actions.map((action) => action.team_id)).size,
      skipped: skipped.length, max_cash_cost: 0 } };
}
