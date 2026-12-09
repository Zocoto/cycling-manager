// Pure supplementary planner: no SQL, network, credentials or automatic jobs.
import assert from 'node:assert/strict';
import { managedTestProfileScore } from './managed-test-season-planner.mjs';

const active = entry => ['accepted', 'pending'].includes(entry.status);
const num = (value, fallback = 0) => value != null && Number.isFinite(Number(value)) ? Number(value) : fallback;
const unique = values => [...new Set(values)];
const daysBetween = (first, last) => Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => first + index);
const slotBit = (day, slot) => 1n << BigInt((Number(day) - 1) * 2 + (slot === 'late' ? 1 : 0));
const dayMask = days => days.reduce((mask, day) => mask | slotBit(day, 'early') | slotBit(day, 'late'), 0n);
const raceKey = (team, race) => `${team}:${race}`;

function normalizedRace(source, currentDay) {
  const stages = (source.stages ?? []).filter(stage => num(stage.day ?? stage.day_number) >= currentDay
    && !['completed', 'cancelled'].includes(stage.status)).map(stage => ({ ...stage,
    day: num(stage.day ?? stage.day_number), slot: stage.slot ?? stage.day_slot ?? (new Date(stage.departure_at).getUTCHours() >= 16 ? 'late' : 'early') }));
  const count = stages.length;
  const slots = unique(stages.map(stage => `${stage.day}:${stage.slot}`));
  const mask = stages.reduce((value, stage) => value | slotBit(stage.day, stage.slot), 0n);
  return { ...source, stages, stage_count: count, mask, slots, days: unique(stages.map(stage => stage.day)).sort((a, b) => a - b),
    first_day: num(source.first_day, Math.min(...stages.map(stage => stage.day))),
    last_day: num(source.last_day, Math.max(...stages.map(stage => stage.day))) };
}

/** Fills every rider's season programme, retaining the already chosen objectives. */
export function densifyManagedTestSeason(snapshot, firstPlan, supplied = {}) {
  const options = { minimumRaceDays: 25, targetRaceDays: 30, maxRaceDays: 30, protectSponsorSupport: 2,
    maxIterations: 3000, now: Date.parse(snapshot.now), ...supplied };
  assert.ok(options.minimumRaceDays >= 1 && options.minimumRaceDays <= options.targetRaceDays
    && options.targetRaceDays <= options.maxRaceDays && options.maxRaceDays <= 35, 'Invalid individual race-day target');
  const context = snapshot.context, currentDay = num(context[0].current_day_number), seasonDays = num(context[0].season_days, 28);
  assert.ok(context.length && context.every(team => team.season_id === firstPlan.season_id), 'Mixed season scope');
  assert.equal(new Set(context.map(team => team.team_id)).size, context.length, 'Duplicate team scope');
  assert.ok(snapshot.riders.every(rider => context.some(team => team.team_id === rider.team_id)), 'Foreign rider outside scope');
  const teams = new Map(context.map(team => [team.team_id, team])), riders = snapshot.riders.map(rider => ({ ...rider }));
  const byId = new Map(riders.map(rider => [rider.id, rider]));
  const owned = new Map(context.map(team => [team.team_id, riders.filter(rider => rider.team_id === team.team_id && rider.status === 'active')]));
  const latestCalendar = new Map((supplied.latestCalendar?.rows ?? []).map(row => [row.edition.id, row]));
  const races = snapshot.calendar.map(race => {
    const latest = latestCalendar.get(race.id);
    return normalizedRace({ ...race, entries: latest?.entries ?? race.entries, field_limit: latest?.edition.field_limit ?? race.field_limit }, currentDay);
  });
  const raceById = new Map(races.map(race => [race.id, race]));
  const scoreCache = new Map(), countryByRace = new Map(races.map(race => [race.race_id, race.country_id]));
  const score = (rider, race) => {
    const key = `${rider.id}:${race.id}`;
    if (!scoreCache.has(key)) scoreCache.set(key, managedTestProfileScore(rider, race, { favoriteCountriesByRace: countryByRace }));
    return scoreCache.get(key);
  };
  const load = new Map(riders.map(rider => [rider.id, num(rider.projected_season_race_days ?? rider.projected_race_days, rider.season_race_days)]));
  const pendingLoad = new Map(riders.map(rider => [rider.id, 0]));
  const programme = new Map(), unavailable = new Map(riders.map(rider => [rider.id, 0n]));
  const bookings = new Map(riders.map(rider => [rider.id, new Map()]));
  const restMasks = new Map(riders.map(rider => [rider.id, 0n]));
  const entries = new Map(races.map(race => [race.id, num(race.entries)]));
  const knownEntries = new Set((snapshot.registrations ?? []).map(entry => raceKey(entry.team_id, entry.race_edition_id)));
  const targets = new Map((firstPlan.preparation_targets ?? []).map(target => [raceKey(target.team_id, target.race_edition_id), target]));
  const withdrawn = new Set((snapshot.registrations ?? []).filter(entry => !active(entry)).map(entry => raceKey(entry.team_id, entry.race_edition_id)));
  for (const pair of supplied.excludedTeamRaces ?? []) withdrawn.add(raceKey(pair.team_id, pair.race_edition_id));
  const book = (id, key, mask) => { bookings.get(id).set(key, mask); unavailable.set(id, unavailable.get(id) | mask); };
  const unbook = (id, key) => {
    bookings.get(id).delete(key);
    unavailable.set(id, [...bookings.get(id).values()].reduce((mask, value) => mask | value, 0n));
  };
  const knownBusyIds = new Set();
  const leaderFor = (entry, race) => {
    const candidates = entry.rider_ids.map(id => byId.get(id)).filter(Boolean);
    const suppliedLeader = targets.get(raceKey(entry.team_id, race.id))?.leader_rider_id;
    return candidates.find(rider => (entry.roles ?? []).some(role => role.riderId === rider.id && ['leader', 'leader_sprinter'].includes(role.role)))
      ?? candidates.find(rider => rider.id === suppliedLeader)
      ?? candidates.sort((a, b) => score(b, race) - score(a, race) || a.id.localeCompare(b.id))[0];
  };
  const install = (source, fresh = false) => {
    const race = raceById.get(source.race_edition_id), team = teams.get(source.team_id);
    if (!race || !team || !race.stage_count || (fresh && race.preparation_only === true)) return;
    const key = raceKey(team.team_id, race.id), entry = { ...structuredClone(source), key,
      rider_ids: unique(source.rider_ids ?? []), roles: structuredClone(source.roles ?? []), fresh,
      expected_rider_ids: unique(source.rider_ids ?? []).sort(), expected_roles: structuredClone(source.roles ?? []),
      mutable: race.preparation_only !== true && source.status === 'accepted' && race.competition_type === 'standard' && race.first_day > currentDay
        && Date.parse(race.registration_closes_at) > options.now && Date.parse(race.withdrawal_closes_at ?? race.registration_closes_at) > options.now,
      protected: new Set() };
    const leader = leaderFor(entry, race); entry.leader_rider_id = leader?.id;
    for (const role of entry.roles) if (['leader', 'leader_sprinter', 'protected_rider'].includes(role.role)) entry.protected.add(role.riderId);
    if (leader) entry.protected.add(leader.id);
    const target = targets.get(key);
    entry.objective_ids = target?.objective_ids ?? source.objective_ids ?? [];
    if (entry.objective_ids.length) {
      const helpers = entry.rider_ids.filter(id => id !== leader?.id).sort((a, b) => score(byId.get(b), race) - score(byId.get(a), race));
      for (const id of helpers.slice(0, options.protectSponsorSupport)) entry.protected.add(id);
      if (leader) {
        const restDays = daysBetween(Math.max(currentDay + 1, race.first_day - 2), race.first_day - 1);
        restMasks.set(leader.id, restMasks.get(leader.id) | dayMask(restDays) | dayMask(target?.rationale?.reserved_recovery_days ?? []));
      }
    }
    programme.set(key, entry);
    if (entry.status === 'pending') for (const id of entry.rider_ids) pendingLoad.set(id, pendingLoad.get(id) + race.stage_count);
    if (source.id) knownBusyIds.add(source.id);
    for (const id of entry.rider_ids) if (byId.has(id)) book(id, key, race.mask);
    return true;
  };
  for (const entry of snapshot.registrations ?? []) if (active(entry)) install(entry);
  for (const entry of firstPlan.registrations ?? []) {
    const key = raceKey(entry.team_id, entry.race_edition_id);
    if (programme.has(key) || withdrawn.has(key)) continue;
    if (!install({ ...entry, id: null, status: entry.expected_status ?? 'accepted' }, true)) continue;
    entries.set(entry.race_edition_id, entries.get(entry.race_edition_id) + 1);
    for (const id of entry.rider_ids) load.set(id, load.get(id) + raceById.get(entry.race_edition_id).stage_count);
  }
  for (const row of snapshot.busy ?? []) {
    if (!byId.has(row.rider_id) || knownBusyIds.has(row.registration_id) || !active({ status: row.registration_status })
      || (row.status && !['selected', 'confirmed'].includes(row.status))) continue;
    const race = raceById.get(row.race_edition_id);
    const mask = race?.mask ?? dayMask(row.days ?? []);
    book(row.rider_id, `uneditable:${row.registration_id}`, mask);
  }
  for (const rider of riders) book(rider.id, 'existing_camps', dayMask(rider.camp_days ?? []));
  const before = new Map(load), versions = new Map(context.map(team => [team.team_id, 0])), raceVersions = new Map(races.map(race => [race.id, 0]));
  const eligible = (team, race) => race.preparation_only !== true && race.competition_type === 'standard' && race.first_day > currentDay
    && race.last_day <= seasonDays && race.stage_count > 0 && race.registration_policy === 'open'
    && ['planned', 'scheduled', 'registration_open'].includes(race.status) && Date.parse(race.registration_closes_at) > options.now
    && race.minimum_reputation != null && num(team.reputation_points) >= num(race.minimum_reputation)
    && (race.category !== 'elite' || team.division_code === 'elite')
    && (race.category !== 'local' || race.country_id === team.registration_country_id)
    && (race.category !== 'regional' || (!team.sponsored && race.continent_code === team.continent_code));
  const available = (rider, race) => load.get(rider.id) + race.stage_count <= options.maxRaceDays
    && (unavailable.get(rider.id) & race.mask) === 0n && (restMasks.get(rider.id) & race.mask) === 0n
    && (!rider.injury_until || Date.parse(rider.injury_until) <= Math.min(...race.stages.map(stage => Date.parse(stage.departure_at))));
  const gain = (id, count, minimum = options.minimumRaceDays) => Math.min(count,
    Math.max(0, minimum + (minimum === options.minimumRaceDays ? pendingLoad.get(id) : 0) - load.get(id)));
  const riderValue = (rider, race) => gain(rider.id, race.stage_count) * 200 + gain(rider.id, race.stage_count, options.targetRaceDays) * 12
    + Math.max(0, options.minimumRaceDays - load.get(rider.id)) * 0.6 + score(rider, race) * 0.025;
  const addRider = (entry, rider, race, role = 'domestique') => {
    entry.rider_ids.push(rider.id); entry.roles.push({ riderId: rider.id, role });
    book(rider.id, entry.key, race.mask); load.set(rider.id, load.get(rider.id) + race.stage_count);
    versions.set(entry.team_id, versions.get(entry.team_id) + 1);
  };
  const completeRosters = () => {
    let additions = 0;
    for (const entry of [...programme.values()].filter(entry => entry.mutable).sort((a, b) => raceById.get(b.race_edition_id).stage_count - raceById.get(a.race_edition_id).stage_count || a.key.localeCompare(b.key))) {
      const race = raceById.get(entry.race_edition_id);
      while (entry.rider_ids.length < race.maximum_roster_size) {
        const rider = owned.get(entry.team_id).filter(candidate => !entry.rider_ids.includes(candidate.id)
          && load.get(candidate.id) < options.targetRaceDays && available(candidate, race))
          .sort((a, b) => riderValue(b, race) - riderValue(a, race) || a.id.localeCompare(b.id))[0];
        if (!rider) break;
        addRider(entry, rider, race); additions += 1;
      }
    }
    return additions;
  };
  completeRosters();
  const candidates = context.flatMap(team => races.filter(race => eligible(team, race) && !knownEntries.has(raceKey(team.team_id, race.id))
    && !withdrawn.has(raceKey(team.team_id, race.id))).map(race => ({ team, race, key: raceKey(team.team_id, race.id) })));
  const cache = new Map();
  for (let iteration = 0; iteration < options.maxIterations; iteration += 1) {
    let best = null;
    for (const candidate of candidates) {
      if (programme.has(candidate.key)) continue;
      const { team, race } = candidate;
      if (race.field_limit != null && entries.get(race.id) >= race.field_limit) continue;
      const version = `${versions.get(team.team_id)}:${raceVersions.get(race.id)}`;
      let result = cache.get(candidate.key)?.version === version ? cache.get(candidate.key).result : undefined;
      if (result === undefined) {
        const roster = owned.get(team.team_id).filter(rider => available(rider, race))
          .sort((a, b) => riderValue(b, race) - riderValue(a, race) || a.id.localeCompare(b.id)).slice(0, race.maximum_roster_size);
        const minGain = roster.reduce((sum, rider) => sum + gain(rider.id, race.stage_count), 0);
        const targetGain = roster.reduce((sum, rider) => sum + gain(rider.id, race.stage_count, options.targetRaceDays), 0);
        result = roster.length < race.minimum_roster_size || targetGain === 0 ? null : { ...candidate, roster, minGain, targetGain,
          value: minGain * 200 + targetGain * 12 + roster.reduce((sum, rider) => sum + score(rider, race), 0) * 0.025 };
        cache.set(candidate.key, { version, result });
      }
      if (result && (!best || result.value > best.value || (result.value === best.value && result.key < best.key))) best = result;
    }
    if (!best) break;
    const { team, race, roster, key } = best;
    const leader = [...roster].sort((a, b) => score(b, race) - score(a, race) || a.id.localeCompare(b.id))[0];
    const entry = { key, team_id: team.team_id, bot_key: team.bot_key, team_season_id: team.team_season_id,
      race_edition_id: race.id, id: null, status: 'accepted', fresh: true, density_new: true, mutable: true,
      rider_ids: [], roles: [], expected_rider_ids: [], expected_roles: [], leader_rider_id: leader.id,
      objective_ids: [], protected: new Set([leader.id]) };
    for (const rider of roster) addRider(entry, rider, race, rider.id === leader.id ? 'leader' : 'domestique');
    programme.set(key, entry); entries.set(race.id, entries.get(race.id) + 1); raceVersions.set(race.id, raceVersions.get(race.id) + 1);
  }
  // Keep the leaders and essential sponsor helpers, but move dispensable work
  // from a rider who still has 25+ days afterwards to a rider below the floor.
  let swaps = 0;
  for (let iteration = 0; iteration < riders.length * 3; iteration += 1) {
    let best = null;
    for (const rider of riders.filter(rider => rider.status === 'active' && load.get(rider.id) < options.minimumRaceDays)
      .sort((a, b) => load.get(a.id) - load.get(b.id) || a.id.localeCompare(b.id))) {
      for (const entry of programme.values()) {
        if (!entry.mutable || entry.team_id !== rider.team_id || entry.rider_ids.includes(rider.id)) continue;
        const race = raceById.get(entry.race_edition_id);
        if (!available(rider, race)) continue;
        const outgoing = entry.rider_ids.filter(id => !entry.protected.has(id) && load.get(id) - race.stage_count >= options.minimumRaceDays)
          .sort((a, b) => load.get(b) - load.get(a) || score(byId.get(a), race) - score(byId.get(b), race))[0];
        if (!outgoing) continue;
        const value = gain(rider.id, race.stage_count) * 100 + score(rider, race) * 0.01;
        if (!best || value > best.value) best = { rider, entry, race, outgoing, value };
      }
    }
    if (!best) break;
    const { rider, entry, race, outgoing } = best;
    entry.rider_ids = entry.rider_ids.filter(id => id !== outgoing); entry.roles = entry.roles.filter(role => role.riderId !== outgoing);
    unbook(outgoing, entry.key); load.set(outgoing, load.get(outgoing) - race.stage_count);
    addRider(entry, rider, race); swaps += 1;
  }
  const registrations = [], rosterUpdates = [], preparationTargets = [];
  for (const entry of programme.values()) {
    const race = raceById.get(entry.race_edition_id), team = teams.get(entry.team_id);
    entry.rider_ids.sort(); entry.roles.sort((a, b) => a.riderId.localeCompare(b.riderId));
    const common = { bot_key: team.bot_key, team_id: team.team_id, team_season_id: team.team_season_id,
      race_edition_id: race.id, race_name: race.name ?? race.display_name, rider_ids: [...entry.rider_ids], roles: entry.roles,
      leader_rider_id: entry.leader_rider_id, objective_ids: [...entry.objective_ids], days: [...race.days], stage_count: race.stage_count,
      category: race.category, expected_status: entry.status, reason: entry.density_new ? 'individual_season_race_day_target' : 'preserved_objective_programme' };
    if (entry.fresh) registrations.push({ ...common, key: `register:${team.bot_key}:${race.id}`, operation: 'register' });
    else if (entry.mutable && JSON.stringify(entry.expected_rider_ids) !== JSON.stringify(entry.rider_ids)) rosterUpdates.push({ ...common,
      key: `dense-roster:${team.bot_key}:${race.id}`, operation: 'update_existing_roster', registration_id: entry.id,
      expected_rider_ids: entry.expected_rider_ids, expected_roles: entry.expected_roles.sort((a, b) => a.riderId.localeCompare(b.riderId)) });
    preparationTargets.push({ ...(targets.get(entry.key) ?? {}), ...common, registration_id: entry.id,
      registration_status: entry.status, competition_type: race.competition_type, existing: !entry.fresh,
      rider_id: entry.leader_rider_id, target_day: Math.max(currentDay, race.first_day) });
  }
  const riderReports = riders.map(rider => ({ id: rider.id, team_id: rider.team_id, name: rider.name,
    before: { projected_race_days: before.get(rider.id) }, after: { projected_race_days: load.get(rider.id),
      guaranteed_projected_race_days: load.get(rider.id) - pendingLoad.get(rider.id), pending_race_days: pendingLoad.get(rider.id) },
    missing_to_minimum: Math.max(0, options.minimumRaceDays - load.get(rider.id) + pendingLoad.get(rider.id)),
    missing_to_target: Math.max(0, options.targetRaceDays - load.get(rider.id)) }));
  return { season_id: firstPlan.season_id, game_year: firstPlan.game_year, current_day: currentDay, season_days: seasonDays,
    policy: { minimum_race_days: options.minimumRaceDays, target_race_days: options.targetRaceDays, max_race_days: options.maxRaceDays,
      stage_is_one_race_day: true, race_conflicts: 'half-day slots', new_wildcards: false },
    registrations_include_baseline: true,
    registrations, roster_updates: rosterUpdates, preparation_targets: preparationTargets,
    baseline_registrations: structuredClone(firstPlan.registrations ?? []),
    camp_proposals: [], reconnaissance_proposals: [],
    riders: riderReports, teams: context.map(team => ({ team_id: team.team_id, bot_key: team.bot_key,
      below_minimum: riderReports.filter(rider => rider.team_id === team.team_id && rider.missing_to_minimum > 0).length,
      minimum_projected: Math.min(...riderReports.filter(rider => rider.team_id === team.team_id).map(rider => rider.after.projected_race_days)),
      minimum_guaranteed_projected: Math.min(...riderReports.filter(rider => rider.team_id === team.team_id).map(rider => rider.after.guaranteed_projected_race_days)),
      maximum_projected: Math.max(...riderReports.filter(rider => rider.team_id === team.team_id).map(rider => rider.after.projected_race_days)) })),
    diagnostics: { helper_swaps: swaps, below_minimum: riderReports.filter(rider => rider.missing_to_minimum > 0).length,
      missing_race_days: riderReports.reduce((sum, rider) => sum + rider.missing_to_minimum, 0), additional_cost: 0 } };
}
