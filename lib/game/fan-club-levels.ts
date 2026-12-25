// Inclusive thresholds mirrored by private.fan_club_level. The audience itself
// never stops growing, only the competitive/economic benefits are bounded.
export const FAN_CLUB_THRESHOLDS = [10_000, 25_000, 45_000, 70_000, 100_000, 150_000, 225_000] as const;

export function getFanClubLevel(supporterCount: number) {
  let level = 0;
  while (level < FAN_CLUB_THRESHOLDS.length && supporterCount >= FAN_CLUB_THRESHOLDS[level]) level++;
  return {
    level,
    threshold: FAN_CLUB_THRESHOLDS[level - 1] ?? 0,
    nextThreshold: FAN_CLUB_THRESHOLDS[level] ?? null,
    shopBonus: level * 2,
    tripDiscount: level * 3,
    raceBonus: level * 2,
  };
}

export function getFanClubTripCost(carCount: number, distanceKm: number, costPerKm: number, supporterCount: number) {
  const { tripDiscount } = getFanClubLevel(supporterCount);
  const gross = Math.max(0, Math.floor(carCount)) * (Math.max(0, distanceKm) * 2 * costPerKm + 250);
  return Math.round(gross * (100 - tripDiscount) + 1e-8) / 100;
}
