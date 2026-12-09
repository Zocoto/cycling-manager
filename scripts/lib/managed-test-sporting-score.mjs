// Offline intrinsic sporting forecast, reusing native scoring rather than form today.
import { getRaceFavoriteScore } from '../../lib/game/race-favorites.ts';
import { applyEliteNativeRatingPremium, getEliteNativeRatingPremium } from '../../lib/game/elite-native-ratings.ts';
import { ensureCompleteRaceSegments, resolveRaceProfileType } from '../../lib/game/race-profiles.ts';
import { isUrbanCobbles, normalizeUrbanCobblesSegments } from '../../lib/game/urban-cobbles.ts';

const STAT = { mountain: 'mountain', hills: 'hills', flat: 'flat', cobbles: 'cobbles', sprint: 'sprint', acceleration: 'acceleration',
  downhill: 'downhill', endurance: 'endurance', resistance: 'resistance', recovery: 'recovery', breakaway: 'breakaway', time_trial: 'timeTrial', prologue: 'prologue' };
// The native favorite helper adds the elite premium internally. Precondition
// its input so that it adds exactly the premium of native ratings, never gear.
function beforePremium(target) {
  let low = 0, high = 120;
  for (let iteration = 0; iteration < 35; iteration += 1) {
    const middle = (low + high) / 2;
    if (middle + getEliteNativeRatingPremium(middle) < target) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

export function createManagedSportingScorer(snapshot, segmentRows) {
  const grouped = new Map(), cache = new Map();
  for (const row of segmentRows) {
    const source = row.segment ?? row, id = row.stage_id ?? source.stage_id;
    if (!grouped.has(id)) grouped.set(id, []);
    grouped.get(id).push({ id: source.id, segmentNumber: source.segment_number, terrain: source.terrain_type ?? source.terrain,
      surface: source.surface_type ?? source.surface, distanceKm: Number(source.distance_km), averageGradientPct: Number(source.average_gradient_pct),
      cobblesStyle: source.cobbles_style ?? undefined, prime:null });
  }
  for (const segments of grouped.values()) segments.sort((a, b) => a.segmentNumber - b.segmentNumber);
  const editions = new Map(snapshot.calendar.map(race => [race.id, { raceFormat: race.race_format,
    stages: race.stages.map(stage => {
      // The application discards stale segments if their total distance differs
      // from the current stage, then derives the public/effective profile.
      const complete=ensureCompleteRaceSegments({segments:grouped.get(stage.id)??[],distanceKm:Number(stage.distance_km),
        profileType:stage.profile_type,seed:stage.id});
      const resolved=resolveRaceProfileType(stage.profile_type,complete);
      const segments=normalizeUrbanCobblesSegments({stageType:stage.stage_type,profileType:resolved,segments:complete});
      const needsRouteGeometry=stage.profile_variant || (resolved==='hilly'
        && segments.some(segment=>segment.surface==='cobbles'&&!isUrbanCobbles(segment)));
      return { id: stage.id, stageNumber: stage.stage_number, stageType: stage.stage_type,
      // The hilly-only forecast omits cobbles. Declared hybrids and actual rough
      // cobbles on resolved hilly routes need the native route-based branch.
      // Derive urban tags first so rolling city circuits retain native scoring.
      profileType: needsRouteGeometry ? 'mixed' : resolved,
      distanceKm: stage.distance_km, segments };}) }]));
  return (rider, race) => {
    const key = `${rider.id}:${race.id}`;
    if (cache.has(key)) return cache.get(key);
    const native = Object.fromEntries(Object.entries(STAT).map(([snake, camel]) => [camel, Number(rider[snake] ?? 40)]));
    const favorite = (rider.favorite_race_ids ?? []).includes(race.race_id) ? 2 : 0;
    const adjusted = Object.fromEntries(Object.entries(STAT).map(([snake, camel]) => [camel,
      Math.min(100, native[camel] + Number(rider.equipment_bonus?.[snake] ?? rider.equipment_bonus?.[camel] ?? 0) + favorite)]));
    const effective = applyEliteNativeRatingPremium(adjusted, native);
    const input = Object.fromEntries(Object.entries(effective).map(([key, value]) => [key, beforePremium(value)]));
    const result = getRaceFavoriteScore(editions.get(race.id), { id: rider.id, name: rider.name, ratings: input });
    cache.set(key, result);
    return result;
  };
}
