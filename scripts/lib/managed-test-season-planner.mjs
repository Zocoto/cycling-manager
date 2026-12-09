// Pure planning for explicitly authorized accounts. No credentials, IO, SQL or cron.
import assert from 'node:assert/strict';
import { managedS5ProfileFit } from './managed-s5-season-planner-20261106.mjs';

const DAY = 86_400_000;
const STAT_KEYS = ['mountain', 'hills', 'flat', 'time_trial', 'cobbles', 'sprint', 'acceleration', 'downhill', 'endurance', 'resistance', 'recovery', 'breakaway', 'prologue'];
const CLOSED_OBJECTIVES = new Set(['achieved', 'completed', 'failed', 'cancelled', 'expired']);
const CATEGORIES = new Set(['local', 'regional', 'national', 'continental', 'world', 'elite']);
const CATEGORY_STRENGTH = { local: 49, regional: 54, national: 61, continental: 69, world: 76, elite: 83 };
const CATEGORY_VALUE = { local: 8, regional: 12, national: 20, continental: 30, world: 45, elite: 60 };
const BASE_RECON_COST = { local: { one_day: 2500, stage_race: 2000 }, regional: { one_day: 2500, stage_race: 2000 },
  national: { one_day: 4000, stage_race: 3000 }, continental: { one_day: 7000, stage_race: 5000 },
  world: { one_day: 12000, stage_race: 9000 }, elite: { one_day: 20000, stage_race: 15000 } };
const CAMEL_STATS = { time_trial: 'timeTrial', prologue: 'prologue', downhill: 'downhill',
  mountain: 'mountain', hills: 'hills', flat: 'flat', cobbles: 'cobbles', sprint: 'sprint',
  acceleration: 'acceleration', endurance: 'endurance', resistance: 'resistance', recovery: 'recovery', breakaway: 'breakaway' };
const n = (value, fallback = 0) => value != null && Number.isFinite(Number(value)) ? Number(value) : fallback;
const ids = values => [...new Set(values.filter(Boolean))].sort();
const overlap = (days, occupied) => days.some(day => occupied.has(day));
const activeEntry = entry => ['accepted', 'pending'].includes(entry.status);
const stageProfile = stage => stage.profile_type ?? stage.profileType ?? stage.profile ?? 'mixed';
const raceName = race => race.display_name ?? race.name ?? race.id;
const fragile = rider => rider.fragile === true || n(rider.morale, 60) < 45 || ['fragile', 'colerique'].includes(rider.personality_key);
const allDays = (first, last) => Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => first + index);
const targetId = target => target.objective_id ?? target.id ?? null;

function normalizedRace(source) {
  const stages = (source.stages ?? []).map(stage => ({ ...stage, day: n(stage.day ?? stage.day_number), profile: stageProfile(stage) }));
  const days = [...new Set((source.days ?? stages.map(stage => stage.day)).map(Number).filter(day => Number.isInteger(day) && day > 0))].sort((a, b) => a - b);
  const count = n(source.stage_count, stages.length || days.length);
  return { ...source, stages, days, first_day: n(source.first_day, days[0]), last_day: n(source.last_day, days.at(-1)),
    stage_count: count, profiles: source.profiles?.length ? [...source.profiles] : stages.map(stage => stage.profile),
    race_format: source.race_format ?? (count > 1 ? 'stage_race' : 'one_day') };
}

/** +2 is the real exact-race preference bonus; country affinity is only a small planning tie-break. */
export function managedTestProfileScore(rider, sourceRace, { favoriteCountriesByRace = new Map(), includeCondition = true } = {}) {
  const race = normalizedRace(sourceRace);
  const favorite = (rider.favorite_race_ids ?? []).includes(race.race_id ?? race.id);
  const equipment = rider.equipment_bonus ?? rider.equipment_bonuses ?? {};
  const applyEquipment = rider.native_ratings_only !== true && race.native_ratings_only !== true;
  const ratings = { ...rider, ...Object.fromEntries(STAT_KEYS.map(key => [key,
    Math.min(100, n(rider[key], 40) + (applyEquipment ? n(equipment[key] ?? equipment[CAMEL_STATS[key]]) : 0) + (favorite ? 2 : 0))])) };
  let score = managedS5ProfileFit(ratings, race);
  const preferredCountries = new Set([...(rider.favorite_country_ids ?? []), ...(rider.favorite_race_ids ?? []).map(id => favoriteCountriesByRace.get(id)).filter(Boolean)]);
  if (!favorite && preferredCountries.has(race.country_id)) score += 0.35;
  if (includeCondition) {
    score -= Math.max(0, 90 - n(rider.form, 95)) * 0.12;
    score -= Math.max(0, 60 - n(rider.morale, 60)) * 0.035;
    score -= n(rider.fatigue) * 0.035;
  }
  return score;
}

function raceTargets(team, race, objectives) {
  return objectives.filter(objective => objective.bot_key === team.bot_key && !CLOSED_OBJECTIVES.has(objective.status)
    && ['race_result', 'race_participation', 'race_finish', 'national_championship'].includes(objective.objective_type)
    && (objective.target_details?.raceEditionId === race.id || objective.target_details?.race_edition_id === race.id
      || (race.race_id && objective.target_details?.raceId === race.race_id)));
}

function namedTargetRiders(targets) {
  return ids(targets.flatMap(target => [target.target_details?.leaderRiderId, target.target_details?.riderId,
    ...(target.target_details?.riderIds ?? [])]));
}

function eligible(team, race, currentDay, seasonDays, now) {
  if (race.preparation_only === true || race.competition_type !== 'standard' || !CATEGORIES.has(race.category)
    || !['planned', 'registration_open', 'scheduled'].includes(race.status)
    || race.registration_policy !== 'open' || race.minimum_reputation == null
    || n(team.reputation_points) < n(race.minimum_reputation) || !race.days.length
    || race.first_day < currentDay || race.last_day > seasonDays
    || !(Date.parse(race.registration_closes_at) > now)) return false;
  if (race.category === 'local' && race.country_id !== team.registration_country_id) return false;
  if (race.category === 'regional' && (team.sponsored || !team.continent_code || race.continent_code !== team.continent_code)) return false;
  if (race.category === 'elite' && team.division_code !== 'elite' && !(Date.parse(race.wildcard_closes_at ?? race.registration_closes_at) > now)) return false;
  return race.stage_count > 0 && n(race.minimum_roster_size) > 0 && n(race.maximum_roster_size) >= n(race.minimum_roster_size);
}

function longestRun(days) {
  const values = new Set(days); let longest = 0;
  for (const first of values) if (!values.has(first - 1)) {
    let end = first; while (values.has(end + 1)) end += 1;
    longest = Math.max(longest, end - first + 1);
  }
  return longest;
}

function extendsLongRun(existingDays, newDays, maximum) {
  const all = new Set([...existingDays, ...newDays]), allowed = Math.max(maximum, longestRun(newDays));
  return newDays.some(day => {
    let first = day, last = day;
    while (all.has(first - 1)) first -= 1;
    while (all.has(last + 1)) last += 1;
    return last - first + 1 > allowed;
  });
}

function isHardRace(race) {
  return race.profiles.some(profile => ['mountain', 'hilly', 'cobbles'].includes(profile))
    && (race.stage_count >= 3 || race.stages.some(stage => n(stage.distance_km ?? stage.distanceKm) >= 180));
}

function limitFor(rider, isObjective, options) {
  if (rider.has_etapovore && n(rider.morale, 60) >= 45) return Math.max(options.softRaceDays, Math.min(options.hardRaceDays, isObjective ? 35 : 32));
  if (!isObjective || fragile(rider) || n(rider.morale, 60) < 65) return options.softRaceDays;
  return Math.min(options.hardRaceDays, n(rider.morale, 60) >= 80 ? 35 : 32);
}

function forecastForm(rider, firstDay, currentDay, raceDays, races) {
  const span = Math.max(0, firstDay - currentDay);
  const previous = [...raceDays].filter(day => day >= currentDay && day < firstDay);
  const hardDays = races.filter(entry => entry.hard).flatMap(entry => entry.days).filter(day => day >= currentDay && day < firstDay).length;
  const rested = Math.max(0, span - previous.length);
  return Math.min(100, Math.max(40, n(rider.form, 95) + rested * 3 - previous.length * 3.25 - hardDays * 0.75));
}

function injuryBlocks(rider, race, team, now) {
  const until = Date.parse(rider.injury_until ?? rider.injured_until);
  if (!Number.isFinite(until)) return false;
  const departures = race.stages.map(stage => Date.parse(stage.departure_at ?? stage.departureAt)).filter(Number.isFinite);
  const startsAt = departures.length ? Math.min(...departures) : now + (race.first_day - team.current_day_number) * DAY;
  return until > startsAt;
}

function rolesFor(roster, leader, race) {
  const roles = new Map(roster.map(rider => [rider.id, 'domestique']));
  const sprint = race.profiles.every(profile => ['flat', 'sprint'].includes(profile));
  roles.set(leader.id, sprint && race.race_format === 'one_day' ? 'leader_sprinter' : 'leader');
  if (sprint) {
    const train = roster.filter(rider => rider.id !== leader.id)
      .sort((a, b) => (0.4 * n(b.sprint) + 0.35 * n(b.acceleration) + 0.25 * n(b.flat)) - (0.4 * n(a.sprint) + 0.35 * n(a.acceleration) + 0.25 * n(a.flat)) || a.id.localeCompare(b.id)).slice(0, 2);
    for (const rider of train) roles.set(rider.id, 'leadout');
  }
  return [...roles].sort(([a], [b]) => a.localeCompare(b)).map(([riderId, role]) => ({ riderId, role }));
}

function campPrice(team, type, options) {
  return n(team.form_camp_prices?.[type], n(options.campCosts?.[type], type === 'premium' ? 6000 : 2000));
}

function freeWindow(beforeDay, duration, currentDay, occupied, rider, now, maxBack = 5) {
  for (let end = beforeDay - 1; end >= Math.max(currentDay + duration, beforeDay - maxBack); end -= 1) {
    const start = end - duration + 1, days = allDays(start, end);
    if (start <= currentDay || overlap(days, occupied)) continue;
    const until = Date.parse(rider.injury_until ?? rider.injured_until);
    if (Number.isFinite(until) && until > now + (start - currentDay) * DAY) continue;
    return { start, end, days };
  }
  return null;
}

/**
 * Plans real future engagements, never mutations. Existing entries are fixed;
 * the caller saves new rosters and every future preparation through native RPCs.
 */
export function planManagedTestSeason(snapshot, supplied = {}) {
  const options = { now: Date.now(), softRaceDays: 30, hardRaceDays: 35, maxConsecutiveDays: 7,
    maxHardConsecutiveDays: 5, preObjectiveRestDays: 2, maxNewRacesPerTeam: 14, ...supplied };
  const now = n(options.now);
  const { context, riders: sourceRiders, registrations: existing = [], busy = [], objectives = [], preparers = [] } = snapshot;
  assert.ok(Array.isArray(context) && context.length > 0 && context.length <= 100, 'An explicit account scope is required');
  assert.equal(new Set(context.map(team => team.team_id)).size, context.length, 'Duplicate team scope');
  assert.equal(new Set(context.map(team => team.bot_key)).size, context.length, 'Duplicate account scope');
  const season = context[0].season_id, gameYear = n(context[0].game_year), currentDay = n(context[0].current_day_number);
  const seasonDays = n(context[0].season_days, gameYear >= 7 ? 35 : 28);
  assert.ok(season && currentDay >= 1 && currentDay <= seasonDays, 'Invalid active season');
  assert.ok(context.every(team => team.season_id === season && n(team.game_year) === gameYear && n(team.current_day_number) === currentDay), 'Mixed season or day scope');
  assert.ok(options.softRaceDays >= 1 && options.hardRaceDays >= options.softRaceDays && options.hardRaceDays <= 40, 'Invalid load policy');
  const teams = new Map(context.map(team => [team.team_id, team]));
  const calendar = snapshot.calendar.map(normalizedRace).sort((a, b) => a.first_day - b.first_day || a.id.localeCompare(b.id));
  const races = new Map(calendar.map(race => [race.id, race]));
  assert.equal(races.size, calendar.length, 'Duplicate race edition');
  const excludedTeamRaces = supplied.excludedTeamRaces ?? [];
  assert.ok(Array.isArray(excludedTeamRaces) && excludedTeamRaces.every(pair => teams.has(pair.team_id) && races.has(pair.race_edition_id)),
    'Excluded engagements must belong to the explicit team/calendar scope');
  const excludedTeamRaceKeys = new Set(excludedTeamRaces.map(pair => `${pair.team_id}:${pair.race_edition_id}`));
  const riders = sourceRiders.map(rider => ({ ...rider }));
  assert.equal(new Set(riders.map(rider => rider.id)).size, riders.length, 'Duplicate rider');
  assert.ok(riders.every(rider => teams.has(rider.team_id)), 'Foreign rider outside scope');
  assert.ok(existing.every(entry => !entry.team_id || teams.has(entry.team_id)), 'Foreign registration outside scope');
  const riderById = new Map(riders.map(rider => [rider.id, rider]));
  const owned = new Map(context.map(team => [team.team_id, riders.filter(rider => rider.team_id === team.team_id && rider.status === 'active')]));
  const occupied = new Map(riders.map(rider => [rider.id, new Set(rider.camp_days ?? [])]));
  const raceDays = new Map(riders.map(rider => [rider.id, new Set()]));
  const riderRaces = new Map(riders.map(rider => [rider.id, []]));
  const load = new Map(riders.map(rider => [rider.id, n(rider.season_race_days)]));
  const seenBusy = new Set();
  for (const entry of busy) {
    if (!riderById.has(entry.rider_id) || !['accepted', 'pending'].includes(entry.registration_status)
      || (entry.status && !['selected', 'confirmed'].includes(entry.status))) continue;
    const unique = `${entry.rider_id}:${entry.registration_id ?? entry.race_edition_id ?? JSON.stringify(entry.days)}`;
    if (seenBusy.has(unique)) continue;
    seenBusy.add(unique);
    const days = ids((entry.days ?? []).map(Number)).filter(day => day >= currentDay && day <= seasonDays).map(Number);
    for (const day of days) { occupied.get(entry.rider_id).add(day); raceDays.get(entry.rider_id).add(day); }
    const futureCount = n(entry.future_stage_count, (entry.days ?? []).every(day => day >= currentDay) ? n(entry.stage_count, days.length) : days.length);
    load.set(entry.rider_id, load.get(entry.rider_id) + Math.max(0, futureCount));
    const busyRace = races.get(entry.race_edition_id);
    riderRaces.get(entry.rider_id).push({ days, hard: entry.hard === true || (busyRace && isHardRace(busyRace)),
      duration_days: new Set(busyRace?.days ?? entry.days ?? days).size, first_day: Math.min(...days), stage_count: futureCount });
  }
  // Snapshots may carry authoritative projected counts (including convocations).
  for (const rider of riders) load.set(rider.id, Math.max(load.get(rider.id), n(rider.projected_season_race_days ?? rider.projected_race_days, 0)));
  const favoriteCountriesByRace = new Map(calendar.map(race => [race.race_id ?? race.id, race.country_id]));
  const scoreCache = new Map();
  const score = (rider, race) => {
    const key = `${rider.id}:${race.id}`;
    if (!scoreCache.has(key)) scoreCache.set(key, managedTestProfileScore(rider, race, { favoriteCountriesByRace }));
    return scoreCache.get(key);
  };
  const rest = new Map(riders.map(rider => [rider.id, new Set()]));
  const warnings = [], preparationTargets = [], newRegistrations = [];
  const existingByKey = new Map();
  const entries = new Map(calendar.map(race => [race.id, n(race.entries)]));
  const opposition = new Map(calendar.map(race => [race.id, n(race.competitor_best_score, CATEGORY_STRENGTH[race.category] ?? 65)]));
  const newByTeam = new Map(context.map(team => [team.team_id, 0]));

  for (const entry of existing) {
    const team = teams.get(entry.team_id) ?? context.find(candidate => candidate.bot_key === entry.bot_key);
    if (!team) continue;
    existingByKey.set(`${team.team_id}:${entry.race_edition_id}`, entry);
    const race = races.get(entry.race_edition_id);
    if (!activeEntry(entry) || !race) continue;
    const roster = (entry.rider_ids ?? []).map(id => riderById.get(id)).filter(rider => rider?.team_id === team.team_id);
    const targets = raceTargets(team, race, objectives);
    const explicitLeader = (entry.roles ?? []).find(role => ['leader', 'leader_sprinter'].includes(role.role));
    const leader = roster.find(rider => rider.id === explicitLeader?.riderId)
      ?? [...roster].sort((a, b) => score(b, race) - score(a, race) || a.id.localeCompare(b.id))[0];
    if (leader && race.days.some(day => day >= currentDay)) preparationTargets.push({
      bot_key: team.bot_key, team_id: team.team_id, team_season_id: team.team_season_id,
      race_edition_id: race.id, race_name: raceName(race), competition_type: race.competition_type,
      registration_id: entry.id, registration_status: entry.status, existing: true,
      rider_ids: roster.map(rider => rider.id), roles: entry.roles ?? [], leader_rider_id: leader.id,
      rider_id: leader.id, target_day: Math.max(currentDay, race.first_day), objective_ids: targets.map(targetId).filter(Boolean),
      reason: targets.length ? 'existing_sponsor_objective' : 'existing_engagement',
    });
    // Missing busy rows must not permit double-booking an existing engagement.
    for (const rider of roster) {
      const unique = `${rider.id}:${entry.id ?? entry.race_edition_id}`;
      if (seenBusy.has(unique)) continue;
      const futureStages = race.stages.filter(stage => stage.day >= currentDay && !['completed', 'cancelled'].includes(stage.status));
      const days = race.days.filter(day => day >= currentDay);
      for (const day of days) { occupied.get(rider.id).add(day); raceDays.get(rider.id).add(day); }
      const count = futureStages.length || days.length;
      if (!Number.isFinite(Number(rider.projected_season_race_days))) load.set(rider.id, load.get(rider.id) + count);
      riderRaces.get(rider.id).push({ days, hard: isHardRace(race), duration_days: race.days.length, first_day: Math.min(...days), stage_count: count });
    }
    if (leader && targets.length) for (const day of allDays(Math.max(currentDay + 1, race.first_day - options.preObjectiveRestDays), race.first_day - 1)) rest.get(leader.id).add(day);
  }

  const before = new Map(load);

  const candidates = [];
  for (const team of context) for (const race of calendar) {
    const key = `${team.team_id}:${race.id}`;
    if (!eligible(team, race, currentDay, seasonDays, now) || existingByKey.has(key) || excludedTeamRaceKeys.has(key)) continue;
    candidates.push({ team, race, targets: raceTargets(team, race, objectives) });
  }
  const used = new Set();
  const teamVersions = new Map(context.map(team => [team.team_id, 0]));
  const raceVersions = new Map(calendar.map(race => [race.id, 0]));
  const candidateCache = new Map();
  // Every changing input of this evaluation belongs to its team (load, occupied
  // days, protected rest and programme count) or its race (places, opposition).
  // A different team's race choice cannot invalidate any other candidate.
  const evaluateCandidate = candidate => {
      const { team, race, targets } = candidate, key = `${team.team_id}:${race.id}`, objective = targets.length > 0;
      if (used.has(key) || newByTeam.get(team.team_id) >= options.maxNewRacesPerTeam
        || (race.field_limit != null && entries.get(race.id) >= n(race.field_limit))) return null;
      const pending = race.category === 'elite' && team.division_code !== 'elite';
      if (pending && !objective) return null;
      const available = owned.get(team.team_id).filter(rider => {
        if (injuryBlocks(rider, race, team, now) || overlap(race.days, occupied.get(rider.id)) || overlap(race.days, rest.get(rider.id))) return false;
        if (load.get(rider.id) + race.stage_count > limitFor(rider, objective, options)) return false;
        const runLimit = isHardRace(race) ? options.maxHardConsecutiveDays : options.maxConsecutiveDays;
        // A long tour itself is legal; avoid extending it with adjacent races.
        if (extendsLongRun(raceDays.get(rider.id), race.days, runLimit)) return false;
        return true;
      });
      const minimum = n(race.minimum_roster_size), maximum = Math.min(35, n(race.maximum_roster_size));
      if (available.length < minimum) return null;
      const requiredIds = namedTargetRiders(targets);
      if (requiredIds.some(id => !available.some(rider => rider.id === id))) return null;
      const ranking = [...available].sort((a, b) => score(b, race) - score(a, race) || load.get(a.id) - load.get(b.id) || a.id.localeCompare(b.id));
      const protectedDays = objective ? allDays(Math.max(currentDay + 1, race.first_day - options.preObjectiveRestDays), race.first_day - 1) : [];
      // Sponsor priority can justify less rest between existing commitments.
      // Prefer two days, allow one only in strong condition, and zero only
      // after a short effort with two genuinely free recovery days afterwards.
      // The occupied days are never removed or overridden by this heuristic.
      const leaderChoices = ranking.map(rider => {
        const form = forecastForm(rider, race.first_day, currentDay, raceDays.get(rider.id), riderRaces.get(rider.id));
        let consecutiveRest = 0;
        if (objective) for (let day = race.first_day - 1; day >= race.first_day - options.preObjectiveRestDays; day -= 1) {
          if (raceDays.get(rider.id).has(day)) break;
          consecutiveRest += 1;
        }
        const missingRest = objective ? Math.max(0, options.preObjectiveRestDays - consecutiveRest) : 0;
        const recoveryDays = objective && consecutiveRest === 0 && missingRest > 0 ? allDays(race.last_day + 1, race.last_day + 2) : [];
        const previousHardBlock = riderRaces.get(rider.id).some(entry => entry.hard && n(entry.duration_days, new Set(entry.days).size) > 2
          && entry.days.includes(race.first_day - 1));
        const allowed = missingRest === 0 || (consecutiveRest >= 1 && form >= 85 && n(rider.morale, 60) >= 65)
          || (consecutiveRest === 0 && form >= 90 && n(rider.morale, 60) >= 70 && !previousHardBlock
            && !overlap(recoveryDays, occupied.get(rider.id)));
        return { rider, form, missingRest, recoveryDays, allowed, adjustedScore: score(rider, race) - missingRest * 3 };
      }).filter(choice => choice.allowed).sort((a, b) => b.adjustedScore - a.adjustedScore
        || a.missingRest - b.missingRest || a.rider.id.localeCompare(b.rider.id));
      const chosenLeader = leaderChoices[0];
      if (!chosenLeader) return null;
      const { rider: leader, form: projectedForm, missingRest, recoveryDays } = chosenLeader;
      if (projectedForm < 70 && !objective) return null;
      const margin = chosenLeader.adjustedScore - opposition.get(race.id);
      if (!objective && margin < -9) return null;
      const selected = ids([leader.id, ...requiredIds]).map(id => available.find(rider => rider.id === id));
      const desired = Math.min(maximum, objective || race.stage_count >= 3 || margin >= 0 ? maximum : minimum);
      if (selected.length > maximum) return null;
      const support = available.filter(rider => !selected.some(chosen => chosen.id === rider.id)).sort((a, b) => {
        const value = rider => score(rider, race) * 0.64 + n(rider.endurance, 40) * 0.15 + n(rider.resistance, 40) * 0.12
          + n(rider.recovery, 40) * 0.09 - load.get(rider.id) * 0.18 - Math.max(0, load.get(rider.id) - 25) * 0.6;
        return value(b) - value(a) || a.id.localeCompare(b.id);
      });
      selected.push(...support.slice(0, Math.max(0, desired - selected.length)));
      if (selected.length < minimum) return null;
      if (!objective && margin < 2 && selected.some(rider => load.get(rider.id) + race.stage_count > options.softRaceDays)) return null;
      const objectiveValue = targets.reduce((sum, target) => sum + 3000 + n(target.satisfaction_points) * 8 + (target.role === 'principal' ? 200 : 0), 0);
      const winChance = 1 / (1 + Math.exp(-margin / 3));
      const newWeek = !riderRaces.get(leader.id).some(entry => entry.days.some(day => Math.floor((day - 1) / 7) === Math.floor((race.first_day - 1) / 7)));
      const averageLoad = selected.reduce((sum, rider) => sum + load.get(rider.id), 0) / selected.length;
      const value = objectiveValue + winChance * 320 + CATEGORY_VALUE[race.category] + Math.max(-12, margin) * 4
        + (newWeek ? 18 : 0) + Math.max(0, projectedForm - 80) * 0.5 - averageLoad * 1.6 - race.stage_count * 2 - (pending ? 180 : 0);
      return { ...candidate, key, selected, leader, projectedForm, missingRest, recoveryDays, margin, winChance, value, protectedDays, pending };
  };
  for (let iteration = 0; iteration < candidates.length; iteration += 1) {
    let best = null;
    for (const candidate of candidates) {
      const { team, race } = candidate, key = `${team.team_id}:${race.id}`;
      if (used.has(key)) continue;
      const version = `${teamVersions.get(team.team_id)}:${raceVersions.get(race.id)}`;
      const cached = candidateCache.get(key);
      const evaluated = options.cacheCandidates !== false && cached?.version === version ? cached.value : evaluateCandidate(candidate);
      if (options.cacheCandidates !== false && cached?.version !== version) candidateCache.set(key, { version, value: evaluated });
      if (evaluated && (!best || evaluated.value > best.value
        || (evaluated.value === best.value && `${race.first_day}:${key}` < `${best.race.first_day}:${best.key}`))) {
        best = evaluated;
      }
    }
    if (!best) break;
    const { team, race, selected, leader, targets, key, pending } = best;
    used.add(key); entries.set(race.id, entries.get(race.id) + 1); newByTeam.set(team.team_id, newByTeam.get(team.team_id) + 1);
    teamVersions.set(team.team_id, teamVersions.get(team.team_id) + 1);
    raceVersions.set(race.id, raceVersions.get(race.id) + 1);
    const roles = rolesFor(selected, leader, race);
    for (const rider of selected) {
      load.set(rider.id, load.get(rider.id) + race.stage_count);
      for (const day of race.days) { occupied.get(rider.id).add(day); raceDays.get(rider.id).add(day); }
      riderRaces.get(rider.id).push({ days: [...race.days], hard: isHardRace(race), duration_days: race.days.length,
        first_day: race.first_day, stage_count: race.stage_count });
    }
    for (const day of best.protectedDays) rest.get(leader.id).add(day);
    for (const day of best.recoveryDays) rest.get(leader.id).add(day);
    opposition.set(race.id, Math.max(opposition.get(race.id), score(leader, race)));
    const entry = {
      operation: 'register', key: `register:${team.bot_key}:${race.id}`, bot_key: team.bot_key,
      team_id: team.team_id, team_season_id: team.team_season_id, race_edition_id: race.id,
      race_name: raceName(race), rider_ids: selected.map(rider => rider.id).sort(), roles,
      leader_rider_id: leader.id, expected_status: pending ? 'pending' : 'accepted',
      days: [...race.days], stage_count: race.stage_count, category: race.category,
      objective_ids: targets.map(targetId).filter(Boolean),
      reason: targets.length ? 'sponsor_objective' : 'competitive_profile',
      rationale: { leader_score: score(leader, race), effective_leader_score: score(leader, race) - best.missingRest * 3,
        opponent_reference: score(leader, race) - best.missingRest * 3 - best.margin, margin: best.margin,
        forecast_form: best.projectedForm, missing_pre_objective_rest_days: best.missingRest,
        reserved_recovery_days: [...best.recoveryDays], estimated_win_chance: best.winChance },
    };
    newRegistrations.push(entry);
    preparationTargets.push({ ...entry, existing: false, rider_id: leader.id, target_day: race.first_day,
      competition_type: race.competition_type, registration_status: entry.expected_status });
  }

  const spendable = new Map(context.map(team => [team.team_id, Math.max(0, Math.min(n(team.cash_balance) - 30000, n(team.projected_budget, n(team.cash_balance)) - 25000))]));
  const budgetBefore = new Map(spendable), campProposals = [], reconProposals = [];
  const leaders = preparationTargets.filter(target => target.target_day > currentDay)
    .sort((a, b) => Number(b.objective_ids.length > 0) - Number(a.objective_ids.length > 0) || a.target_day - b.target_day || a.race_edition_id.localeCompare(b.race_edition_id));
  const campedBefore = new Set();
  for (const target of leaders) {
    const rider = riderById.get(target.leader_rider_id), team = teams.get(target.team_id), race = races.get(target.race_edition_id);
    if (!rider || !race || target.registration_status === 'pending') continue;
    const form = forecastForm(rider, target.target_day, currentDay, raceDays.get(rider.id), riderRaces.get(rider.id));
    const desired = target.objective_ids.length ? 90 : 82;
    if (form >= desired - 3 || campedBefore.has(`${rider.id}:${target.target_day}`)) continue;
    const existingCamp = campProposals.filter(camp => camp.rider_ids.includes(rider.id) && camp.end_day < target.target_day);
    if (existingCamp.length && form + existingCamp.reduce((sum, camp) => sum + camp.expected_gain, 0) >= desired - 3) continue;
    const candidatesForCamp = [];
    for (const type of ['classic', 'premium']) {
      const gainPerDay = n(team.form_camp_gains?.[type], type === 'premium' ? 20 : 10);
      const duration = Math.max(1, Math.min(3, Math.ceil((desired - form) / gainPerDay)));
      const window = freeWindow(target.target_day, duration, currentDay, occupied.get(rider.id), rider, now, 7);
      const cost = duration * campPrice(team, type, options);
      if (window && cost <= spendable.get(team.team_id)) candidatesForCamp.push({ type, duration, window, cost, gain: duration * gainPerDay });
    }
    candidatesForCamp.sort((a, b) => a.cost - b.cost || b.gain - a.gain || a.type.localeCompare(b.type));
    const chosen = candidatesForCamp[0];
    if (!chosen) continue;
    for (const day of chosen.window.days) occupied.get(rider.id).add(day);
    spendable.set(team.team_id, spendable.get(team.team_id) - chosen.cost);
    campedBefore.add(`${rider.id}:${target.target_day}`);
    campProposals.push({ key: `recovery:${team.bot_key}:${rider.id}:${chosen.window.start}`, bot_key: team.bot_key,
      team_id: team.team_id, team_season_id: team.team_season_id, rider_ids: [rider.id], camp_type: chosen.type,
      start_day: chosen.window.start, end_day: chosen.window.end, expected_cost: chosen.cost, expected_gain: chosen.gain,
      target_race_edition_id: race.id, reason: target.objective_ids.length ? 'recover_before_sponsor_objective' : 'recover_before_next_race' });
  }
  const reconned = new Set();
  for (const target of leaders) {
    if (!target.objective_ids.length || target.registration_status !== 'accepted') continue;
    const team = teams.get(target.team_id), race = races.get(target.race_edition_id), leader = riderById.get(target.leader_rider_id);
    if (!leader || !race || reconned.has(`${leader.id}:${race.id}`)) continue;
    const preparer = preparers.filter(member => member.team_id === team.team_id)
      .sort((a, b) => n(a.duration_days, 2) - n(b.duration_days, 2) || n(b.level) - n(a.level))[0];
    const duration = n(preparer?.duration_days, 2);
    const window = freeWindow(race.first_day, duration, currentDay, occupied.get(leader.id), leader, now, duration);
    if (!window) continue;
    const stage = [...race.stages].sort((a, b) => {
      const value = candidate => managedTestProfileScore(leader, { ...race, profiles: [candidate.profile], race_format: 'one_day' })
        + (candidate.profile === 'mountain' ? 4 : candidate.profile === 'hilly' || candidate.profile === 'cobbles' ? 2 : 0)
        + n(candidate.distance_km ?? candidate.distanceKm) * 0.005;
      return value(b) - value(a) || n(b.stage_number ?? b.stageNumber) - n(a.stage_number ?? a.stageNumber) || a.id.localeCompare(b.id);
    })[0];
    if (!stage?.id) continue;
    if ((snapshot.reconnaissances ?? []).some(recon => recon.status !== 'cancelled'
      && (recon.target_stage_id === stage.id || recon.race_edition_id === race.id)
      && (recon.rider_ids ?? []).includes(leader.id))) continue;
    const quotedCost = options.reconCosts?.[race.category]?.[race.race_format]
      ?? (typeof options.reconCosts?.[race.category] === 'number' ? options.reconCosts[race.category] : null)
      ?? BASE_RECON_COST[race.category]?.[race.race_format];
    const baseCost = n(quotedCost, 0);
    const reduction = Math.min(20, Math.max(0, n(preparer?.cost_reduction_percentage)));
    const missionCost = Math.round(baseCost * (1 - reduction / 100) * 100) / 100;
    if (missionCost <= 0 || spendable.get(team.team_id) < missionCost) continue;
    const capacity = Math.max(1, Math.min(3, n(preparer?.rider_capacity, 3)));
    const selected = target.rider_ids.map(id => riderById.get(id)).filter(rider => rider && !overlap(window.days, occupied.get(rider.id)))
      .sort((a, b) => Number(b.id === leader.id) - Number(a.id === leader.id) || score(b, race) - score(a, race) || a.id.localeCompare(b.id))
      .slice(0, capacity);
    if (!selected.some(rider => rider.id === leader.id)) continue;
    const cost = missionCost;
    for (const rider of selected) for (const day of window.days) occupied.get(rider.id).add(day);
    spendable.set(team.team_id, spendable.get(team.team_id) - cost); reconned.add(`${leader.id}:${race.id}`);
    reconProposals.push({ key: `recon:${team.bot_key}:${stage.id}:${window.start}`, bot_key: team.bot_key,
      team_id: team.team_id, team_season_id: team.team_season_id, race_edition_id: race.id,
      target_stage_id: stage.id, rider_ids: selected.map(rider => rider.id).sort(), start_day: window.start, end_day: window.end,
      preparer_contract_id: preparer?.contract_id ?? null, expected_cost: cost,
      expected_bonus: n(preparer?.resulting_bonus, 2), objective_ids: [...target.objective_ids], reason: 'sponsor_objective_reconnaissance' });
  }

  for (const team of context) {
    const activeTargets = objectives.filter(target => target.bot_key === team.bot_key && !CLOSED_OBJECTIVES.has(target.status)
      && (target.target_details?.raceEditionId || target.target_details?.race_edition_id));
    for (const target of activeTargets) {
      const raceId = target.target_details.raceEditionId ?? target.target_details.race_edition_id;
      const race = races.get(raceId);
      if (race && race.last_day < currentDay) continue;
      if (!preparationTargets.some(entry => entry.team_id === team.team_id && entry.race_edition_id === raceId)) warnings.push({
        bot_key: team.bot_key, code: 'sponsor_objective_not_scheduled', objective_id: targetId(target), race_edition_id: raceId,
        reason: excludedTeamRaceKeys.has(`${team.team_id}:${raceId}`) ? 'explicitly_excluded_engagement'
          : !race ? 'race_not_in_snapshot' : !eligible(team, race, currentDay, seasonDays, now) ? 'closed_or_ineligible' : 'roster_conflict_injury_or_load' });
    }
  }
  for (const rider of riders) {
    if (load.get(rider.id) > options.softRaceDays) warnings.push({ bot_key: teams.get(rider.team_id).bot_key, rider_id: rider.id,
      code: before.get(rider.id) > options.softRaceDays ? 'existing_overload_preserved' : 'reviewed_moderate_overload',
      projected_race_days: load.get(rider.id), estimated_morale_after_overload: rider.has_etapovore ? Math.min(100, n(rider.morale, 60) + Math.max(0, load.get(rider.id) - Math.max(30, n(rider.season_race_days))) * 0.5)
        : n(rider.morale, 60) - Math.max(0, load.get(rider.id) - Math.max(30, n(rider.season_race_days))) * 2 });
  }
  const teamReports = context.map(team => ({ bot_key: team.bot_key, team_id: team.team_id,
    registrations: newRegistrations.filter(entry => entry.team_id === team.team_id).length,
    existing_engagements: preparationTargets.filter(entry => entry.team_id === team.team_id && entry.existing).length,
    race_days: ids(owned.get(team.team_id).flatMap(rider => [...raceDays.get(rider.id)])).map(Number).sort((a, b) => a - b),
    sponsor_targets_scheduled: ids(preparationTargets.filter(entry => entry.team_id === team.team_id).flatMap(entry => entry.objective_ids)),
    spendable_before: budgetBefore.get(team.team_id), planned_camp_cost: campProposals.filter(camp => camp.team_id === team.team_id).reduce((sum, camp) => sum + camp.expected_cost, 0),
    planned_reconnaissance_cost: reconProposals.filter(recon => recon.team_id === team.team_id).reduce((sum, recon) => sum + recon.expected_cost, 0),
    cash_after_proposals: n(team.cash_balance) - (budgetBefore.get(team.team_id) - spendable.get(team.team_id)),
    projected_after_proposals: n(team.projected_budget, n(team.cash_balance)) - (budgetBefore.get(team.team_id) - spendable.get(team.team_id)),
    warnings: warnings.filter(warning => warning.bot_key === team.bot_key) }));
  return { season_id: season, game_year: gameYear, current_day: currentDay, season_days: seasonDays,
    generated_at: new Date(now).toISOString(), policy: { soft_race_days: options.softRaceDays, hard_race_days: options.hardRaceDays,
      minimum_cash: 30000, minimum_projected: 25000, existing_engagements: 'preserved', no_automatic_withdrawals: true,
      race_preference: '+2 exact race only; country affinity is a planning tie-break', competition: 'known opposition or category estimate, not a result guarantee' },
    registrations: newRegistrations, actions: newRegistrations,
    preparation_targets: preparationTargets, existing_preparation_targets: preparationTargets.filter(target => target.existing),
    camp_proposals: campProposals, reconnaissance_proposals: reconProposals,
    camp_actions: campProposals, reconnaissance_actions: reconProposals, withdrawals: [],
    riders: riders.map(rider => ({ id: rider.id, team_id: rider.team_id, name: rider.name ?? `${rider.first_name ?? ''} ${rider.last_name ?? ''}`.trim(),
      before: { projected_race_days: before.get(rider.id) }, after: { projected_race_days: load.get(rider.id) },
      planned_days: [...raceDays.get(rider.id)].sort((a, b) => a - b) })),
    teams: teamReports, warnings };
}
