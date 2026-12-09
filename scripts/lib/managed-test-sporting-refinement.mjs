// Pure exchanges inside unsubmitted rosters; no production writes or changes of JDC.
import assert from 'node:assert/strict';
const keyOf = entry => `${entry.team_id}:${entry.race_edition_id}`;
const bit = (day, slot) => 1n << BigInt((Number(day) - 1) * 2 + (slot === 'late' ? 1 : 0));
const dayMask = days => days.reduce((mask, day) => mask | bit(day, 'early') | bit(day, 'late'), 0n);
const WEIGHT = { elite: 10, world: 4, continental: 1.6, national: 0.6, regional: 0.3, local: 0.2 };

export function refineManagedTestSportingAssignments(snapshot, baseline, options) {
  assert.equal(typeof options.scoreForRace, 'function', 'An intrinsic segment-aware scoring function is required');
  const frozen = new Set(options.frozenAccounts ?? []);
  const plan = structuredClone(baseline), riders = new Map(snapshot.riders.map(rider => [rider.id, rider]));
  const currentDay = snapshot.context[0].current_day_number;
  const races = new Map(snapshot.calendar.map(race => {
    const stages = race.stages.filter(stage => stage.day >= currentDay && !['completed', 'cancelled'].includes(stage.status));
    return [race.id, { ...race, count: stages.length, mask: stages.reduce((mask, stage) => mask | bit(stage.day, stage.slot ?? stage.day_slot), 0n) }];
  }));
  const targets = new Map(plan.preparation_targets.map(target => [keyOf(target), target]));
  const changes = new Map(plan.roster_updates.map(entry => [keyOf(entry), entry]));
  const actual = snapshot.registrations.filter(entry => ['accepted', 'pending'].includes(entry.status));
  const actualKeys = new Set(actual.map(keyOf)), actualIds = new Set(actual.map(entry => entry.id));
  const all = actual.map(entry => ({ ...entry, ...changes.get(keyOf(entry)) })).concat(plan.registrations);
  const entryByKey = new Map(all.map(entry => [keyOf(entry), entry]));
  const booking = new Map(snapshot.riders.map(rider => [rider.id, new Map()]));
  const camp = new Map(snapshot.riders.map(rider => [rider.id, dayMask(rider.camp_days ?? [])]));
  const rest = new Map(snapshot.riders.map(rider => [rider.id, 0n]));
  for (const entry of all) for (const id of entry.rider_ids) if (booking.has(id)) booking.get(id).set(keyOf(entry), races.get(entry.race_edition_id)?.mask ?? 0n);
  for (const row of snapshot.busy) if (booking.has(row.rider_id) && !actualIds.has(row.registration_id)
    && ['accepted', 'pending'].includes(row.registration_status) && (!row.status || ['selected', 'confirmed'].includes(row.status))) {
    booking.get(row.rider_id).set(`fixed:${row.registration_id}`, races.get(row.race_edition_id)?.mask ?? dayMask(row.days ?? []));
  }
  for (const target of plan.preparation_targets.filter(target => target.objective_ids.length)) {
    const race = races.get(target.race_edition_id), id = target.leader_rider_id;
    if (!race || !rest.has(id)) continue;
    const days = [race.first_day - 2, race.first_day - 1].filter(day => day > currentDay);
    rest.set(id, rest.get(id) | dayMask(days) | dayMask(target.rationale?.reserved_recovery_days ?? []));
  }
  const score = (id, race) => options.scoreForRace(riders.get(id), race);
  const eligible = entry => !frozen.has(entry.bot_key) && !actualKeys.has(keyOf(entry))
    && !targets.get(keyOf(entry))?.objective_ids.length && races.get(entry.race_edition_id)?.competition_type === 'standard';
  const mutable = plan.registrations.filter(eligible);
  const bestSpecialists = new Map();
  for (const entry of mutable) {
    const race = races.get(entry.race_edition_id), first = race.stages[0];
    if (race.race_format !== 'one_day' || first?.profile_variant || !['elite', 'world'].includes(race.category)) continue;
    const own = snapshot.riders.filter(rider => rider.team_id === entry.team_id && rider.status === 'active');
    const best = own.sort((a, b) => score(b.id, race) - score(a.id, race) || a.id.localeCompare(b.id))[0];
    bestSpecialists.set(keyOf(entry), best?.id);
  }
  const canMove = (id, from, to) => {
    const race = races.get(to.race_edition_id);
    if (options.isCompatible && !options.isCompatible(riders.get(id), race)) return false;
    // Keep an already correctly placed best specialist on a major pure-profile
    // event instead of stealing the best sprinter for an adjacent hybrid.
    if (bestSpecialists.get(keyOf(from)) === id
      && (WEIGHT[races.get(from.race_edition_id).category] ?? 1) >= (WEIGHT[race.category] ?? 1)) return false;
    if (to.rider_ids.includes(id) || (camp.get(id) & race.mask) !== 0n || (rest.get(id) & race.mask) !== 0n) return false;
    const pureSprint = candidate => ['elite', 'world'].includes(candidate.category) && candidate.race_format === 'one_day'
      && !candidate.stages[0]?.profile_variant && ['flat', 'sprint'].includes(candidate.stages[0]?.profile_type);
    const hardMorning = stage => (stage.slot ?? stage.day_slot) === 'early' && Number(stage.distance_km) >= 150
      && (stage.profile_variant || ['hilly', 'cobbles', 'mountain', 'mixed'].includes(stage.profile_type));
    // Future form is not today's form, but a newly added 226 km morning classic
    // would still exhaust a sprinter before the major evening sprint.
    for (const [otherKey] of booking.get(id)) {
      if (otherKey === keyOf(from)) continue;
      const other = races.get(entryByKey.get(otherKey)?.race_edition_id);
      if (!other) continue;
      if (pureSprint(race) && race.stages.some(stage => (stage.slot ?? stage.day_slot) === 'late'
        && other.stages.some(previous => previous.day === stage.day && hardMorning(previous)))) return false;
      if (pureSprint(other) && other.stages.some(stage => (stage.slot ?? stage.day_slot) === 'late'
        && race.stages.some(previous => previous.day === stage.day && hardMorning(previous)))) return false;
    }
    const until = Date.parse(riders.get(id).injury_until ?? '');
    if (Number.isFinite(until) && until > Math.min(...race.stages.map(stage => Date.parse(stage.departure_at)))) return false;
    for (const [key, mask] of booking.get(id)) if (key !== keyOf(from) && (mask & race.mask) !== 0n) return false;
    return true;
  };
  const quality = (entry, replacements = null) => {
    const race = races.get(entry.race_edition_id), ids = replacements ?? entry.rider_ids;
    const values = ids.map(id => score(id, race)).sort((a, b) => b - a);
    return (values[0] * 12 + values.slice(0, 3).reduce((sum, value) => sum + value, 0) * 2
      + values.reduce((sum, value) => sum + value, 0) * 0.15) * (WEIGHT[race.category] ?? 1);
  };
  const sequence = [];
  for (const team of snapshot.context.filter(team => !frozen.has(team.bot_key))) {
    const entries = mutable.filter(entry => entry.team_id === team.team_id);
    const large = entries.filter(entry => ['elite', 'world'].includes(races.get(entry.race_edition_id).category));
    const own = snapshot.riders.filter(rider => rider.team_id === team.team_id && rider.status === 'active');
    for (let iteration = 0; iteration < (options.maxIterationsPerTeam ?? 160); iteration += 1) {
      let best = null;
      const currentQuality = new Map(entries.map(entry => [keyOf(entry), quality(entry)]));
      for (const target of large) {
        const race = races.get(target.race_edition_id), previousBest = Math.max(...target.rider_ids.map(id => score(id, race)));
        const prospects = own.filter(rider => !target.rider_ids.includes(rider.id) && score(rider.id, race) > previousBest + 0.5)
          .sort((a, b) => score(b.id, race) - score(a.id, race));
        for (const rider of prospects) for (const from of entries.filter(entry => entry !== target && entry.rider_ids.includes(rider.id)
          && races.get(entry.race_edition_id).count === race.count)) {
          if (!canMove(rider.id, from, target)) continue;
          for (const outgoing of target.rider_ids) {
            if (!canMove(outgoing, target, from)) continue;
            const targetIds = target.rider_ids.filter(id => id !== outgoing).concat(rider.id), fromIds = from.rider_ids.filter(id => id !== rider.id).concat(outgoing);
            const improvement = quality(target, targetIds) + quality(from, fromIds) - currentQuality.get(keyOf(target)) - currentQuality.get(keyOf(from));
            if (improvement > 0.5 && (!best || improvement > best.improvement)) best = { rider, target, from, outgoing, targetIds, fromIds,
              improvement, before: previousBest, after: score(rider.id, race) };
          }
        }
      }
      if (!best) break;
      const { rider, target, from, outgoing, targetIds, fromIds } = best;
      target.rider_ids = targetIds.sort(); from.rider_ids = fromIds.sort();
      // Tactical roles are reassigned only after all exchanges, using the best
      // intrinsic rider present. No published or sponsor roster is mutable.
      const removedRole = from.roles.find(role => role.riderId === rider.id)?.role ?? 'domestique';
      const outgoingRole = target.roles.find(role => role.riderId === outgoing)?.role ?? 'domestique';
      from.roles = from.roles.filter(role => role.riderId !== rider.id).concat({ riderId: outgoing, role: removedRole });
      target.roles = target.roles.filter(role => role.riderId !== outgoing).concat({ riderId: rider.id, role: outgoingRole });
      booking.get(rider.id).delete(keyOf(from)); booking.get(rider.id).set(keyOf(target), races.get(target.race_edition_id).mask);
      booking.get(outgoing).delete(keyOf(target)); booking.get(outgoing).set(keyOf(from), races.get(from.race_edition_id).mask);
      sequence.push({ team: team.bot_key, rider_id: rider.id, rider: rider.name, from: from.race_name, to: target.race_name,
        outgoing_id: outgoing, outgoing: riders.get(outgoing).name, stage_count: races.get(target.race_edition_id).count,
        target_best_before: best.before, target_best_after: best.after, weighted_improvement: best.improvement });
    }
  }
  const patches = [];
  for (const entry of mutable) {
    const old = baseline.registrations.find(candidate => candidate.key === entry.key), race = races.get(entry.race_edition_id);
    const best = [...entry.rider_ids].sort((a, b) => score(b, race) - score(a, race) || a.localeCompare(b))[0];
    if (['elite', 'world'].includes(race.category) || JSON.stringify(old.rider_ids) !== JSON.stringify(entry.rider_ids)) {
      entry.leader_rider_id = best;
      entry.roles = entry.roles.map(role => ({ riderId: role.riderId,
        role: role.riderId === best ? race.race_format === 'one_day' && race.stages[0]?.profile_type === 'sprint' ? 'leader_sprinter' : 'leader'
          : ['leader', 'leader_sprinter'].includes(role.role) ? 'domestique' : role.role })).sort((a, b) => a.riderId.localeCompare(b.riderId));
    }
    if (JSON.stringify(old.rider_ids) === JSON.stringify(entry.rider_ids) && JSON.stringify(old.roles) === JSON.stringify(entry.roles)) continue;
    const target = targets.get(keyOf(entry)), expected = baseline.preparation_targets.find(candidate => keyOf(candidate) === keyOf(entry));
    Object.assign(target, { rider_ids: [...entry.rider_ids], roles: structuredClone(entry.roles), leader_rider_id: entry.leader_rider_id, rider_id: entry.leader_rider_id });
    patches.push({ team_id: entry.team_id, bot_key: entry.bot_key, race_edition_id: entry.race_edition_id,
      race_name: entry.race_name, registration_key: entry.key, expected_registration: old, registration: structuredClone(entry),
      expected_preparation_target: expected, preparation_target: structuredClone(target) });
  }
  const audit = [];
  for (const team of snapshot.context.filter(team => !frozen.has(team.bot_key))) {
    const own = snapshot.riders.filter(rider => rider.team_id === team.team_id && rider.status === 'active');
    for (const entry of all.filter(entry => entry.team_id === team.team_id && ['elite', 'world'].includes(races.get(entry.race_edition_id)?.category))) {
      const changed = plan.registrations.find(candidate => keyOf(candidate) === keyOf(entry)) ?? entry, race = races.get(entry.race_edition_id);
      const ordered = own.slice().sort((a, b) => score(b.id, race) - score(a.id, race));
      const rosterBest = changed.rider_ids.slice().sort((a, b) => score(b, race) - score(a, race))[0];
      const best = ordered[0], hasBest = changed.rider_ids.includes(best.id);
      const sources = mutable.filter(candidate => candidate.team_id === team.team_id && candidate.rider_ids.includes(best.id)
        && races.get(candidate.race_edition_id).count === race.count);
      audit.push({ team: team.bot_key, race_edition_id: race.id, race: race.name, category: race.category,
        profiles: race.stages.map(stage => ({ type: stage.profile_type, variant: stage.profile_variant })), stage_count: race.count,
        best_team_rider: best.name, best_team_score: score(best.id, race), best_roster_rider: riders.get(rosterBest).name,
        best_roster_score: score(rosterBest, race), best_team_present: hasBest, mutable_virtual: eligible(changed),
        reason_when_absent: hasBest ? null : !eligible(changed) ? 'fixed_or_sponsor_roster' : sources.length === 0
          ? 'best_rider_has_no_unprotected_equal_stage_source' : !sources.some(source => canMove(best.id, source, changed))
            ? 'best_rider_other_entries_camp_or_objective_rest_conflict' : 'equal_stage_swap_would_reduce_other_high_level_roster_quality' });
    }
  }
  // Every exchange is between equal numbers of stages; assert individual JDC.
  const delta = new Map();
  for (const patch of patches) {
    const count = races.get(patch.race_edition_id).count;
    for (const id of patch.expected_registration.rider_ids) delta.set(id, (delta.get(id) ?? 0) - count);
    for (const id of patch.registration.rider_ids) delta.set(id, (delta.get(id) ?? 0) + count);
    assert.ok(!frozen.has(patch.bot_key) && !actualKeys.has(keyOf(patch.registration)));
    assert.equal(patch.expected_preparation_target.objective_ids.length, 0);
  }
  assert.ok([...delta.values()].every(value => value === 0), 'Sporting exchanges changed individual race days');
  return { plan, patches, sequence, audit, frozen_accounts: [...frozen], individual_jdc_deltas: Object.fromEntries(delta),
    diagnostics: { changed_registrations: patches.length, swaps: sequence.length, additional_cost: 0, all_individual_jdc_preserved: true,
      best_rider_present_before: baseline.preparation_targets.filter(target => ['elite', 'world'].includes(races.get(target.race_edition_id)?.category)).length } };
}
