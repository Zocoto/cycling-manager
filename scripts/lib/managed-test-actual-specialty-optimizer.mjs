// Offline assignment model. No database access and no game writes.
import assert from 'node:assert/strict';

const active = entry => ['accepted', 'pending'].includes(entry.status);
const slot = stage => `${stage.day ?? stage.day_number}:${stage.slot ?? stage.day_slot}`;
const future = (race, now) => race.stages.filter(stage => stage.status === 'planned' && Date.parse(stage.departure_at) > now);
const keyOf = entry => `${entry.team_id}:${entry.race_edition_id}`;

/** Build a small per-team MIP for an external, local solver. No solver is bundled into the application. */
export function buildActualSpecialtyAssignmentModel(snapshot, teamId, options) {
  const { assess, score, constants: c } = options;
  assert.equal(typeof assess, 'function'); assert.equal(typeof score, 'function');
  const team = snapshot.context.find(row => row.team_id === teamId); assert.ok(team, 'Unknown current team');
  const now = Date.parse(options.now ?? snapshot.now); assert.ok(Number.isFinite(now));
  const riders = snapshot.riders.filter(row => row.team_id === teamId && row.status === 'active');
  const races = new Map(snapshot.calendar.map(row => [row.id, row]));
  const originals = snapshot.registrations.filter(entry => entry.team_id === teamId && active(entry));
  const mutable = originals.filter(entry => {
    const race = races.get(entry.race_edition_id);
    return race && entry.status === 'accepted' && race.competition_type === 'standard'
      && race.status === 'registration_open' && race.registration_policy === 'open'
      && !race.preparation_only && !race.stages.some(stage => stage.has_official_simulation) && race.stages.length === future(race, now).length
      && Date.parse(race.registration_closes_at) > now && Date.parse(race.withdrawal_closes_at) > now;
  });
  const mutableKeys = new Set(mutable.map(keyOf));
  const blocked = new Map(riders.map(rider => [rider.id, new Set()]));
  for (const rider of riders) for (const day of rider.camp_days ?? []) {
    blocked.get(rider.id).add(`${day}:early`); blocked.get(rider.id).add(`${day}:late`);
  }
  for (const entry of snapshot.busy ?? []) {
    if (!blocked.has(entry.rider_id)) continue;
    const own = mutable.some(row => row.id === entry.registration_id);
    if (!own) for (const stage of entry.stages ?? []) if (stage.status === 'planned' && Date.parse(stage.departure_at) > now) blocked.get(entry.rider_id).add(slot(stage));
  }
  const originalCount = new Map(riders.map(rider => [rider.id, 0]));
  for (const entry of mutable) for (const id of entry.rider_ids) if (originalCount.has(id)) originalCount.set(id, originalCount.get(id) + races.get(entry.race_edition_id).stages.length);
  const fixedLoad = new Map(riders.map(rider => [rider.id, Number(rider.projected_season_race_days) - originalCount.get(rider.id)]));
  const pendingLoad = new Map(riders.map(rider => [rider.id, 0]));
  for (const entry of originals.filter(entry => entry.status === 'pending')) {
    const race = races.get(entry.race_edition_id); if (!race) continue;
    for (const id of entry.rider_ids) if (pendingLoad.has(id)) pendingLoad.set(id, pendingLoad.get(id) + future(race, now).length);
  }
  assert.ok([...fixedLoad.values()].every(value => value >= 0), 'Mutable entries disagree with native race days');
  const lp = { name: team.bot_key, objective: { direction: c.GLP_MIN, name: 'sporting_suitability', vars: [] }, subjectTo: [], bounds: [], binaries: [] };
  const variables = [], byRider = new Map(riders.map(rider => [rider.id, []])), byEntry = new Map();
  const protectedByEntry = options.protectedByEntry ?? new Map();
  const penalties = { primary: -30, secondary: 0, support: 80, limited: 1800, antagonistic: 25000, unknown: 25000 };
  for (const [index, entry] of mutable.entries()) {
    const race = races.get(entry.race_edition_id), entryKey = keyOf(entry), existing = new Set(entry.rider_ids), list = [];
    const protectedIds = new Set(protectedByEntry.get(entryKey) ?? []);
    // Preserving an earlier tour captain is an optional sporting choice. Native
    // roles can be corrected before departure; only published commitments are
    // genuinely locked and must be passed through protectedByEntry.
    if (options.preserveTourLeaders && race.race_format === 'stage_race') for (const role of entry.roles) if (role.role === 'leader') protectedIds.add(role.riderId);
    for (const [riderIndex, rider] of riders.entries()) {
      const current = existing.has(rider.id), role = entry.roles.find(row => row.riderId === rider.id)?.role ?? 'domestique';
      const a = assess(rider, race, { role }), name = `x_${index}_${riderIndex}`;
      assert.ok(Object.hasOwn(penalties, a.kind), `Unknown suitability kind: ${a.kind}`);
      const unavailable = race.stages.some(stage => blocked.get(rider.id).has(slot(stage)))
        || (rider.injury_until && Date.parse(rider.injury_until) > Math.min(...race.stages.map(stage => Date.parse(stage.departure_at))));
      const reservedRest = (options.reservedRestByRider?.get(rider.id) ?? new Set());
      const rests = race.stages.some(stage => reservedRest.has(Number(stage.day ?? stage.day_number)));
      const reservedElsewhere = options.requireFreeInitialSlots && !current && (snapshot.busy ?? []).some(booking =>
        booking.rider_id === rider.id && booking.registration_id !== entry.id && ['accepted','pending'].includes(booking.registration_status)
        && (booking.stages ?? []).some(other => other.status === 'planned' && Date.parse(other.departure_at) > now
          && race.stages.some(stage => slot(stage) === slot(other))));
      const prohibited = unavailable || (!current && (reservedElsewhere || rests || a.kind === 'antagonistic'));
      if (prohibited && !current) continue;
      assert.ok(!(unavailable && current), 'Current editable entry conflicts with fixed native commitments');
      const coef = penalties[a.kind] * race.stages.length + (current ? -100 : 100)
        - Math.min(110, score(rider, race)) * (['elite', 'world'].includes(race.category) ? 0.4 : 0.1);
      lp.objective.vars.push({ name, coef }); lp.binaries.push(name);
      if (protectedIds.has(rider.id)) {
        lp.bounds.push({ name, type: c.GLP_FX, lb: 1, ub: 1 });
        // Some MIP interfaces reset column bounds when marking a binary.
        // The explicit row preserves the native leader in those interfaces too.
        lp.subjectTo.push({ name: `protected_${index}_${riderIndex}`, vars: [{ name, coef: 1 }], bnds: { type: c.GLP_FX, lb: 1, ub: 1 } });
      }
      const v = { name, rider_id: rider.id, entryKey, race_edition_id: race.id, current, stages: race.stages.length, assessment: a, score: score(rider, race) };
      list.push(v); variables.push(v); byRider.get(rider.id).push(v);
    }
    byEntry.set(entryKey, list);
    lp.subjectTo.push({ name: `roster_${index}`, vars: list.map(v => ({ name: v.name, coef: 1 })),
      bnds: { type: c.GLP_DB, lb: race.minimum_roster_size, ub: race.maximum_roster_size } });
    // Each major event needs an actual competitive captain, rather than a sum
    // of interchangeable weak helpers. The native score chooses the candidate.
    if (['elite', 'world'].includes(race.category)) {
      const captain = [];
      for (const [candidateIndex, v] of list.entries()) {
        const name = `captain_${index}_${candidateIndex}`;
        lp.binaries.push(name); captain.push({ name, coef: 1 });
        lp.objective.vars.push({ name, coef: -100 * v.score });
        lp.subjectTo.push({ name: `captain_member_${index}_${candidateIndex}`, vars: [{ name, coef: 1 }, { name: v.name, coef: -1 }],
          bnds: { type: c.GLP_UP, lb: 0, ub: 0 } });
      }
      lp.subjectTo.push({ name: `one_captain_${index}`, vars: captain, bnds: { type: c.GLP_FX, lb: 1, ub: 1 } });
    }
  }
  for (const [riderIndex, rider] of riders.entries()) {
    const list = byRider.get(rider.id), fixed = fixedLoad.get(rider.id);
    if (!list.length) continue;
    lp.subjectTo.push({ name: `load_${riderIndex}`, vars: list.map(v => ({ name: v.name, coef: v.stages })),
      bnds: { type: c.GLP_DB, lb: Math.max(0, 25 - (fixed - pendingLoad.get(rider.id))), ub: Math.max(0, 30 - fixed) } });
    const slots = new Map();
    for (const v of list) for (const stage of races.get(v.race_edition_id).stages) {
      const s = slot(stage); if (!slots.has(s)) slots.set(s, new Set()); slots.get(s).add(v.name);
    }
    for (const [s, names] of slots) if (names.size > 1) lp.subjectTo.push({ name: `slot_${riderIndex}_${s.replace(':', '_')}`,
      vars: [...names].map(name => ({ name, coef: 1 })), bnds: { type: c.GLP_UP, lb: 0, ub: 1 } });
    for (const sprint of list) {
      const strongestTerrain = Math.max(...['mountain','hills','cobbles','time_trial','sprint'].map(key => Number(rider[key] ?? 0)));
      if (Number(rider.sprint ?? 0) < 65 || strongestTerrain - Number(rider.sprint) > 4) continue;
      const race = races.get(sprint.race_edition_id);
      if (!['elite','world'].includes(race.category) || race.race_format !== 'one_day' || !race.stages.some(stage =>
        (stage.day_slot ?? stage.slot) === 'late' && ['flat','sprint'].includes(stage.profile_type) && !stage.profile_variant)) continue;
      const days = new Set(race.stages.map(stage => Number(stage.day ?? stage.day_number)));
      const hard = list.filter(v => v !== sprint && races.get(v.race_edition_id).stages.some(stage =>
        days.has(Number(stage.day ?? stage.day_number)) && (stage.day_slot ?? stage.slot) === 'early' && Number(stage.distance_km) >= 150
        && (stage.profile_variant || ['hilly','mountain','cobbles','mixed'].includes(stage.profile_type))));
      for (const [hardIndex, v] of hard.entries()) if (!sprint.current || !v.current) lp.subjectTo.push({ name: `fresh_sprint_${riderIndex}_${sprint.name}_${hardIndex}`,
        vars: [{ name: sprint.name, coef: 1 }, { name: v.name, coef: 1 }], bnds: { type: c.GLP_UP, lb: 0, ub: 1 } });
    }
  }
  return { lp, variables, mutable, riders, fixedLoad: Object.fromEntries(fixedLoad), pendingLoad: Object.fromEntries(pendingLoad), team, mutableKeys: [...mutableKeys] };
}

/** Decode and independently validate the integer solution before producing any reviewed delta. */
export function decodeActualSpecialtyAssignments(model, result, snapshot) {
  assert.ok(model.variables.every(v => result.vars[v.name] != null && (Math.abs(result.vars[v.name]) < 1e-6 || Math.abs(result.vars[v.name] - 1) < 1e-6)), 'Incomplete or non-integer assignment solution');
  for (const bound of model.lp.bounds) assert.ok(Math.abs(result.vars[bound.name] - bound.lb) < 1e-6, 'Protected assignment changed');
  const selected = model.variables.filter(v => result.vars[v.name] > 0.5);
  const races = new Map(snapshot.calendar.map(row => [row.id, row])), riderById = new Map(model.riders.map(row => [row.id, row]));
  const loads = new Map(Object.entries(model.fixedLoad)); const occupied = new Map(model.riders.map(row => [row.id, new Set()]));
  const entries = model.mutable.map(entry => {
    const wanted = selected.filter(v => v.entryKey === keyOf(entry)), race = races.get(entry.race_edition_id);
    assert.ok(wanted.length >= race.minimum_roster_size && wanted.length <= race.maximum_roster_size, 'Invalid decoded roster size');
    const rider_ids = wanted.map(v => v.rider_id).sort();
    for (const id of rider_ids) {
      loads.set(id, loads.get(id) + race.stages.length);
      for (const stage of race.stages) { const s = slot(stage); assert.ok(!occupied.get(id).has(s), 'Decoded slot collision'); occupied.get(id).add(s); }
    }
    return { ...entry, expected_roles: structuredClone(entry.roles), expected_rider_ids: [...entry.rider_ids], rider_ids,
      roles: rider_ids.map(id => ({ riderId: id, role: entry.roles.find(row => row.riderId === id)?.role ?? 'domestique' })),
      assignments: wanted.map(v => ({ ...v, rider: riderById.get(v.rider_id).name })) };
  });
  assert.ok([...loads.values()].every(n => Number.isInteger(n) && n >= 25 && n <= 30), 'Decoded native race-day limit violated');
  assert.ok([...loads].every(([id,n]) => n - (model.pendingLoad?.[id] ?? 0) >= 25), 'Decoded accepted race-day minimum violated');
  const updates = entries.filter(entry => JSON.stringify([...entry.rider_ids].sort()) !== JSON.stringify([...entry.expected_rider_ids].sort()));
  return { team: model.team.bot_key, roster_updates: updates, entries, riders: model.riders.map(rider => ({ id: rider.id, name: rider.name, projected_race_days: loads.get(rider.id) })) };
}
