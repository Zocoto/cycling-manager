import type { RiderRatingKey, RiderRatings } from "@/lib/game/rider-profile";
import type { DevelopmentRace, DevelopmentRaceProfile } from "@/services/development-team";

type SelectionRace = Pick<DevelopmentRace, "profileType" | "raceFormat" | "selectionMinimum" | "selectionMaximum"> & {
  stages: ReadonlyArray<Pick<DevelopmentRace["stages"][number], "profileType">>;
};
type EligibleRider = { id: string; ratings: RiderRatings };

// Keep the relative weights used by the junior race and stage simulators.
// The first rating is the primary note for each specialist profile.
const PROFILE_WEIGHTS = {
  flat: [["flat", 34], ["sprint", 26], ["acceleration", 18], ["endurance", 12], ["resistance", 10]],
  sprint: [["sprint", 34], ["acceleration", 24], ["flat", 18], ["resistance", 13], ["endurance", 11]],
  hilly: [["hills", 36], ["acceleration", 18], ["endurance", 17], ["resistance", 14], ["mountain", 10], ["sprint", 5]],
  mountain: [["mountain", 42], ["recovery", 18], ["endurance", 17], ["resistance", 13], ["downhill", 10]],
  cobbles: [["cobbles", 39], ["flat", 19], ["resistance", 18], ["endurance", 14], ["acceleration", 10]],
  time_trial: [["timeTrial", 52], ["prologue", 16], ["flat", 14], ["endurance", 10], ["resistance", 8]],
  mixed: [["hills", 18], ["mountain", 16], ["flat", 14], ["timeTrial", 14], ["endurance", 13], ["resistance", 10], ["acceleration", 8], ["recovery", 7]],
} as const satisfies Record<DevelopmentRaceProfile, ReadonlyArray<readonly [RiderRatingKey, number]>>;

function scoreProfile(ratings: RiderRatings, profile: DevelopmentRaceProfile) {
  return PROFILE_WEIGHTS[profile].reduce((score, [rating, weight]) => score + ratings[rating] * weight, 0) / 100;
}

function compareProfile(left: EligibleRider, right: EligibleRider, profile: DevelopmentRaceProfile) {
  const [primary] = PROFILE_WEIGHTS[profile][0];
  const primaryDifference = profile === "mixed" ? 0 : right.ratings[primary] - left.ratings[primary];
  return primaryDifference || scoreProfile(right.ratings, profile) - scoreProfile(left.ratings, profile);
}

function scoreTour(ratings: RiderRatings, profiles: readonly DevelopmentRaceProfile[]) {
  const scores = profiles.map((profile) => scoreProfile(ratings, profile));
  const average = scores.reduce((sum, score) => sum + score, 0) / scores.length;
  const durability = (ratings.endurance + ratings.recovery + ratings.resistance) / 3;

  // Reward both the typical stage performance and the rider's ability to limit
  // losses on a weak day and recover for successive stages.
  return 0.65 * average + 0.20 * Math.min(...scores) + 0.15 * durability;
}

export function selectDevelopmentRaceRoster(
  race: SelectionRace,
  eligibleRiders: readonly EligibleRider[],
): string[] {
  const riders = [...new Map(eligibleRiders.map((rider) => [rider.id, rider])).values()];
  const rosterSize = Math.min(riders.length, race.selectionMaximum);
  if (rosterSize < race.selectionMinimum || rosterSize === 0) return [];

  if (race.raceFormat !== "stage_race") {
    return riders
      .sort((left, right) => compareProfile(left, right, race.profileType) || left.id.localeCompare(right.id))
      .slice(0, rosterSize)
      .map((rider) => rider.id);
  }

  const profiles = race.stages.length ? race.stages.map((stage) => stage.profileType) : [race.profileType];
  const ranked = riders
    .map((rider) => ({ rider, score: scoreTour(rider.ratings, profiles) }))
    .sort((left, right) => right.score - left.score || left.rider.id.localeCompare(right.rider.id));

  const stageCounts = new Map<DevelopmentRaceProfile, number>();
  for (const profile of profiles) stageCounts.set(profile, (stageCounts.get(profile) ?? 0) + 1);
  const specialists = [...stageCounts]
    .sort(([left, leftCount], [right, rightCount]) => rightCount - leftCount || left.localeCompare(right))
    .map(([profile]) =>
      [...ranked].sort((left, right) => compareProfile(left.rider, right.rider, profile))[0].rider.id,
    );

  // Select an all-round leader, then add specialists for the profiles that
  // recur most often. One rider can already cover several profiles.
  return [...new Set([ranked[0].rider.id, ...specialists, ...ranked.map(({ rider }) => rider.id)])]
    .slice(0, rosterSize);
}
