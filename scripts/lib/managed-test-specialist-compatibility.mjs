// Final offline consistency pass: useful rest may replace quota-only starts.
import assert from 'node:assert/strict';
import { assessActualRaceSuitability, describeActualStage } from './managed-actual-orientation-audit.mjs';
const WAHAB = 'a1c0d330-7e95-4f05-b4f2-bc4ad9a7fb5f';
const keyOf = entry => `${entry.team_id}:${entry.race_edition_id}`;
const bit = (day, slot) => 1n << BigInt((Number(day) - 1) * 2 + (slot === 'late' ? 1 : 0));
const dayMask = days => days.reduce((mask, day) => mask | bit(day, 'early') | bit(day, 'late'), 0n);

export function createManagedSpecialistCompatibility(scoreForRace) {
  assert.equal(typeof scoreForRace, 'function');
  return (rider, race) => {
    const sprintOpportunity = race.stages.some(stage => describeActualStage(stage, stage.segments ?? []).sprint_opportunity);
    if (rider.id === WAHAB) return sprintOpportunity;
    const assessment = assessActualRaceSuitability(rider, race, { role: 'domestique' });
    return assessment.strict_compatible || assessment.kind === 'support';
  };
}

export function cleanManagedSpecialistAssignments(snapshot, baseline, options) {
  const plan = structuredClone(baseline), score = options.scoreForRace, compatible = options.isCompatible;
  assert.equal(typeof compatible, 'function');
  const frozen = new Set(options.frozenAccounts ?? []);
  const riders = new Map(snapshot.riders.map(rider => [rider.id, rider])), day = snapshot.context[0].current_day_number;
  const races = new Map(snapshot.calendar.map(race => [race.id, { ...race,
    count: race.stages.filter(stage => stage.day >= day && !['completed', 'cancelled'].includes(stage.status)).length,
    mask: race.stages.filter(stage => stage.day >= day && !['completed', 'cancelled'].includes(stage.status))
      .reduce((mask, stage) => mask | bit(stage.day, stage.slot ?? stage.day_slot), 0n) }]));
  const target = new Map(plan.preparation_targets.map(entry => [keyOf(entry), entry]));
  const actual = snapshot.registrations.filter(entry => ['accepted', 'pending'].includes(entry.status)), actualKeys = new Set(actual.map(keyOf));
  const updates = new Map(plan.roster_updates.map(entry => [keyOf(entry), entry]));
  const all = actual.map(entry => ({ ...entry, ...updates.get(keyOf(entry)) })).concat(plan.registrations);
  const entryMap = new Map(all.map(entry => [keyOf(entry), entry]));
  const mutable = plan.registrations.filter(entry => !frozen.has(entry.bot_key) && !actualKeys.has(keyOf(entry)));
  const owned = new Map(snapshot.context.map(team => [team.team_id, snapshot.riders.filter(rider => rider.team_id === team.team_id && rider.status === 'active')]));
  const booking = new Map(snapshot.riders.map(rider => [rider.id, new Map()]));
  const camp = new Map(snapshot.riders.map(rider => [rider.id, dayMask(rider.camp_days ?? [])]));
  const rest = new Map(snapshot.riders.map(rider => [rider.id, 0n]));
  for (const t of plan.preparation_targets.filter(t => t.objective_ids.length)) {
    const race = races.get(t.race_edition_id), id = t.leader_rider_id;
    if (!race || !rest.has(id)) continue;
    rest.set(id, rest.get(id) | dayMask([race.first_day - 2, race.first_day - 1].filter(day => day > snapshot.context[0].current_day_number))
      | dayMask(t.rationale?.reserved_recovery_days ?? []));
  }
  for (const entry of all) for (const id of entry.rider_ids) if (booking.has(id)) booking.get(id).set(keyOf(entry), races.get(entry.race_edition_id)?.mask ?? 0n);
  const load = new Map(plan.riders.map(rider => [rider.id, rider.after.projected_race_days]));
  const guaranteed = new Map(plan.riders.map(rider => [rider.id, rider.after.guaranteed_projected_race_days ?? rider.after.projected_race_days]));
  const essential = entry => {
    const result = new Set(), t = target.get(keyOf(entry));
    if (t.objective_ids.length) {
      result.add(t.leader_rider_id);
      const sorted = entry.rider_ids.filter(id => id !== t.leader_rider_id).sort((a, b) => score(riders.get(b), races.get(entry.race_edition_id)) - score(riders.get(a), races.get(entry.race_edition_id)));
      for (const id of sorted.slice(0, 2)) if (id !== WAHAB) result.add(id);
    }
    return result;
  };
  const canMove = (id, from, to) => {
    const race = races.get(to.race_edition_id);
    if (to.rider_ids.includes(id) || !compatible(riders.get(id), race) || (camp.get(id) & race.mask) !== 0n || (rest.get(id) & race.mask) !== 0n) return false;
    for (const [key, mask] of booking.get(id)) if (key !== keyOf(from) && (mask & race.mask) !== 0n) return false;
    const sprint = candidate => ['elite', 'world'].includes(candidate.category) && candidate.race_format === 'one_day'
      && !candidate.stages[0]?.profile_variant && ['flat', 'sprint'].includes(candidate.stages[0]?.profile_type);
    const hardMorning = stage => (stage.slot ?? stage.day_slot) === 'early' && Number(stage.distance_km) >= 150
      && (stage.profile_variant || ['hilly', 'cobbles', 'mountain', 'mixed'].includes(stage.profile_type));
    for (const [otherKey] of booking.get(id)) {
      if (otherKey === keyOf(from)) continue;
      const other = races.get(entryMap.get(otherKey)?.race_edition_id);
      if (!other) continue;
      if (sprint(race) && race.stages.some(stage => (stage.slot ?? stage.day_slot) === 'late'
        && other.stages.some(previous => previous.day === stage.day && hardMorning(previous)))) return false;
      if (sprint(other) && other.stages.some(stage => (stage.slot ?? stage.day_slot) === 'late'
        && race.stages.some(previous => previous.day === stage.day && hardMorning(previous)))) return false;
    }
    const until = Date.parse(riders.get(id).injury_until ?? '');
    if (Number.isFinite(until) && until > Math.min(...race.stages.map(stage => Date.parse(stage.departure_at)))) return false;
    return true;
  };
  const remove = (entry, id) => {
    entry.rider_ids = entry.rider_ids.filter(candidate => candidate !== id); entry.roles = entry.roles.filter(role => role.riderId !== id);
    booking.get(id).delete(keyOf(entry)); const count = races.get(entry.race_edition_id).count;
    load.set(id, load.get(id) - count); guaranteed.set(id, guaranteed.get(id) - count);
  };
  const add = (entry, id) => {
    entry.rider_ids.push(id); entry.rider_ids.sort(); entry.roles.push({ riderId: id, role: 'domestique' });
    booking.get(id).set(keyOf(entry), races.get(entry.race_edition_id).mask); const count = races.get(entry.race_edition_id).count;
    load.set(id, load.get(id) + count); guaranteed.set(id, guaranteed.get(id) + count);
  };
  const operations = [];
  for (let pass = 0; pass < 8; pass += 1) {
    let progress = false;
    const bad = mutable.flatMap(entry => entry.rider_ids.filter(id => !compatible(riders.get(id), races.get(entry.race_edition_id)))
      .map(id => ({ entry, id }))).sort((a, b) => Number(b.id === WAHAB) - Number(a.id === WAHAB));
    for (const { entry, id } of bad) {
      if (!entry.rider_ids.includes(id) || essential(entry).has(id)) continue;
      const race = races.get(entry.race_edition_id), count = race.count;
      if (guaranteed.get(id) - count >= 25) {
        if (entry.rider_ids.length > race.minimum_roster_size) {
          remove(entry, id); operations.push({ type: 'remove_antagonistic_start', team: entry.bot_key, rider: riders.get(id).name, rider_id: id, race: entry.race_name, stage_count: count }); progress = true; continue;
        }
        const replacement = owned.get(entry.team_id).filter(rider => load.get(rider.id) + count <= 30 && canMove(rider.id, entry, entry))
          .sort((a, b) => score(b, race) - score(a, race))[0];
        if (replacement) {
          remove(entry, id); add(entry, replacement.id); operations.push({ type: 'replace_antagonistic_helper', team: entry.bot_key,
            rider: riders.get(id).name, replacement: replacement.name, race: entry.race_name, stage_count: count }); progress = true; continue;
        }
      }
      let swapped = false;
      for (const other of mutable.filter(candidate => candidate !== entry && candidate.team_id === entry.team_id
        && guaranteed.get(id) - count + races.get(candidate.race_edition_id).count >= 25
        && load.get(id) - count + races.get(candidate.race_edition_id).count <= 30)) {
        if (!canMove(id, entry, other)) continue;
        const protectedIds = essential(other);
        const replacement = other.rider_ids.filter(candidate => !protectedIds.has(candidate)
          && (candidate !== other.leader_rider_id || !compatible(riders.get(candidate), races.get(other.race_edition_id)))
          && guaranteed.get(candidate) - races.get(other.race_edition_id).count + count >= 25
          && load.get(candidate) - races.get(other.race_edition_id).count + count <= 30
          && canMove(candidate, other, entry)).sort((a, b) => score(riders.get(b), race) - score(riders.get(a), race))[0];
        if (!replacement) continue;
        remove(entry, id); remove(other, replacement); add(entry, replacement); add(other, id);
        operations.push({ type: 'compatible_helper_exchange', team: entry.bot_key, rider: riders.get(id).name,
          replacement: riders.get(replacement).name, from: entry.race_name, to: other.race_name, stage_count: count });
        progress = true; swapped = true; break;
      }
      if (swapped) continue;
      // A polyvalent helper can donate a spare start elsewhere. This avoids
      // keeping a specialist on an unsuitable course merely because its roster
      // is at the minimum: the donor's other roster remains valid as well.
      if (guaranteed.get(id) - count >= 25) {
        let donated = false;
        for (const donorEntry of mutable.filter(candidate => candidate !== entry && candidate.team_id === entry.team_id
          && candidate.rider_ids.length > races.get(candidate.race_edition_id).minimum_roster_size)) {
          const protectedIds = essential(donorEntry);
          const donor = donorEntry.rider_ids.filter(candidate => !protectedIds.has(candidate) && candidate !== donorEntry.leader_rider_id
            && guaranteed.get(candidate) - races.get(donorEntry.race_edition_id).count + count >= 25
            && load.get(candidate) - races.get(donorEntry.race_edition_id).count + count <= 30
            && canMove(candidate, donorEntry, entry)).sort((a, b) => score(riders.get(b), race) - score(riders.get(a), race))[0];
          if (!donor) continue;
          remove(entry, id); remove(donorEntry, donor); add(entry, donor);
          operations.push({ type: 'donate_spare_compatible_helper', team: entry.bot_key, rider: riders.get(id).name,
            replacement: riders.get(donor).name, from: donorEntry.race_name, to: entry.race_name, stage_count: count });
          progress = true; donated = true; break;
        }
        if (donated) continue;
      }
      // Re-home a specialist to one or several genuinely suitable starts.
      // A five-stage mountain tour may, for example, be exchanged for a four-
      // stage sprint tour plus one sprint classic instead of preserving bad
      // starts just to keep the numerical quota unchanged.
      const makeRoom = new Map();
      const choices = mutable.filter(candidate => {
        if (candidate === entry || candidate.team_id !== entry.team_id || !canMove(id, entry, candidate)) return false;
        const destinationRace = races.get(candidate.race_edition_id);
        if (candidate.rider_ids.length < destinationRace.maximum_roster_size) return true;
        const protectedIds = essential(candidate);
        const spare = candidate.rider_ids.filter(member => !protectedIds.has(member) && member !== candidate.leader_rider_id
          && guaranteed.get(member) - destinationRace.count >= 25).sort((a, b) => score(riders.get(a), destinationRace) - score(riders.get(b), destinationRace))[0];
        if (!spare) return false;
        makeRoom.set(keyOf(candidate), spare); return true;
      })
        .sort((a, b) => races.get(b.race_edition_id).count - races.get(a.race_edition_id).count
          || score(riders.get(id), races.get(b.race_edition_id)) - score(riders.get(id), races.get(a.race_edition_id)));
      const minimum = Math.max(1, 25 - guaranteed.get(id) + count), maximum = 30 - load.get(id) + count;
      let chosen = null;
      const search = (start, selected, total, mask) => {
        if (total >= minimum) { if (!chosen || total < chosen.total) chosen = { selected: [...selected], total }; return; }
        if (selected.length >= 4) return;
        for (let index = start; index < choices.length; index += 1) {
          const next = choices[index], nextRace = races.get(next.race_edition_id);
          if (total + nextRace.count > maximum || (mask & nextRace.mask) !== 0n) continue;
          search(index + 1, [...selected, next], total + nextRace.count, mask | nextRace.mask);
        }
      };
      search(0, [], 0, 0n);
      if (!chosen) continue;
      const extraRemoval = new Map();
      for (const destination of chosen.selected) {
        const spare = makeRoom.get(keyOf(destination));
        if (spare) extraRemoval.set(spare, (extraRemoval.get(spare) ?? 0) + races.get(destination.race_edition_id).count);
      }
      if ([...extraRemoval].some(([member, removed]) => guaranteed.get(member) - removed < 25)) continue;
      let replacement = null, donorEntry = null;
      if (entry.rider_ids.length <= race.minimum_roster_size) {
        replacement = owned.get(entry.team_id).filter(candidate => load.get(candidate.id) + count <= 30
          && canMove(candidate.id, entry, entry)).sort((a, b) => score(b, race) - score(a, race))[0]?.id;
        if (!replacement) for (const donor of mutable.filter(candidate => candidate !== entry && !chosen.selected.includes(candidate)
          && candidate.team_id === entry.team_id && candidate.rider_ids.length > races.get(candidate.race_edition_id).minimum_roster_size)) {
          const protectedIds = essential(donor), donorCount = races.get(donor.race_edition_id).count;
          const found = donor.rider_ids.find(candidate => !protectedIds.has(candidate) && candidate !== donor.leader_rider_id
            && guaranteed.get(candidate) - donorCount + count >= 25 && load.get(candidate) - donorCount + count <= 30
            && canMove(candidate, donor, entry));
          if (found) { replacement = found; donorEntry = donor; break; }
        }
        if (!replacement) continue;
      }
      remove(entry, id);
      if (replacement) { if (donorEntry) remove(donorEntry, replacement); add(entry, replacement); }
      for (const destination of chosen.selected) {
        const spare = makeRoom.get(keyOf(destination));
        if (spare) remove(destination, spare);
        add(destination, id);
      }
      operations.push({ type: 'replace_quota_start_with_compatible_programme', team: entry.bot_key, rider: riders.get(id).name,
        from: entry.race_name, to: chosen.selected.map(candidate => candidate.race_name), removed_stages: count, added_stages: chosen.total,
        replacement: replacement ? riders.get(replacement).name : null, replacement_from: donorEntry?.race_name ?? null });
      progress = true;
    }
    if (!progress) break;
  }
  const remaining = [];
  for (const entry of mutable) {
    const old = baseline.registrations.find(candidate => candidate.key === entry.key), race = races.get(entry.race_edition_id), t = target.get(keyOf(entry));
    if (JSON.stringify(old.rider_ids) !== JSON.stringify(entry.rider_ids)) {
      const leader = t.objective_ids.length ? t.leader_rider_id : [...entry.rider_ids].sort((a, b) => score(riders.get(b), race) - score(riders.get(a), race))[0];
      assert.ok(entry.rider_ids.includes(leader)); entry.leader_rider_id = leader;
      entry.roles = entry.roles.map(role => ({ riderId: role.riderId, role: role.riderId === leader
        ? race.race_format === 'one_day' && race.stages[0]?.profile_type === 'sprint' ? 'leader_sprinter' : 'leader'
        : ['leader', 'leader_sprinter'].includes(role.role) ? 'domestique' : role.role })).sort((a, b) => a.riderId.localeCompare(b.riderId));
      Object.assign(t, { rider_ids: [...entry.rider_ids], roles: structuredClone(entry.roles), leader_rider_id: leader, rider_id: leader });
    }
    assert.ok(entry.rider_ids.length >= race.minimum_roster_size && entry.rider_ids.length <= race.maximum_roster_size);
    for (const id of entry.rider_ids) if (!compatible(riders.get(id), race)) remaining.push({ team: entry.bot_key, rider_id: id,
      rider: riders.get(id).name, race: entry.race_name, count: race.count, guaranteed_jdc: guaranteed.get(id), protected: essential(entry).has(id) });
  }
  for (const rider of plan.riders) {
    rider.after.projected_race_days = load.get(rider.id); rider.after.guaranteed_projected_race_days = guaranteed.get(rider.id);
    rider.missing_to_minimum = Math.max(0, 25 - guaranteed.get(rider.id)); rider.missing_to_target = Math.max(0, 30 - load.get(rider.id));
    assert.ok(guaranteed.get(rider.id) >= 25 && load.get(rider.id) <= 30);
  }
  return { plan, operations, remaining_antagonistic_starts: remaining, minimum_guaranteed: Math.min(...guaranteed.values()),
    maximum_projected: Math.max(...load.values()), frozen_accounts: [...frozen], additional_cost: 0 };
}
