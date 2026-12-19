import type { RiderJerseyAppearance } from "@/lib/rider-jersey";
import type { RiderSimulationInput } from "./race-simulation";

/** Only appearance fields cross the results boundary; no rider ratings or form. */
export type RaceResultRiderIdentity = Pick<
  RiderSimulationInput,
  | "id"
  | "teamId"
  | "avatarProfileKey"
  | "avatarSeed"
  | "age"
  | "teamJersey"
  | "teamPrimaryColor"
  | "teamSecondaryColor"
>;

export type RaceResultIdentityDirectory = Record<string, RaceResultRiderIdentity>;

/**
 * Prefer riders frozen in the official simulation to the current startlist.
 * A plain record is safe to pass from the server to the client results table.
 * This helper never loads rider profiles or the current sponsor catalogue.
 */
export function buildRaceResultIdentityDirectory({
  riders,
  fallbackRiders = [],
}: {
  riders: readonly RaceResultRiderIdentity[];
  fallbackRiders?: readonly RaceResultRiderIdentity[];
}): RaceResultIdentityDirectory {
  const identities = new Map<string, RaceResultRiderIdentity>();
  const jerseys = new Map<string, RiderJerseyAppearance>();

  for (const source of [fallbackRiders, riders]) {
    for (const rider of source) {
      const previous = identities.get(rider.id);
      // Older simulations sometimes recorded only the rider's colours.
      // Never pull a kit across a transfer or replace a stored team design.
      const fallbackKit = previous?.teamId === rider.teamId ? previous.teamJersey : undefined;
      let teamJersey = rider.teamJersey ?? fallbackKit;
      if (teamJersey?.status === "sponsored" && !teamJersey.imagePath &&
          fallbackKit?.status === "sponsored" && fallbackKit.imagePath &&
          teamJersey.pattern === fallbackKit.pattern &&
          teamJersey.primaryColor === fallbackKit.primaryColor &&
          teamJersey.secondaryColor === fallbackKit.secondaryColor &&
          teamJersey.accentColor === fallbackKit.accentColor) {
        teamJersey = fallbackKit;
      }
      if (teamJersey) {
        // Share repeated team artwork rather than copying the same design into
        // every rider's client payload. Its historical fields remain untouched.
        const key = JSON.stringify(teamJersey);
        const existing = jerseys.get(key);
        if (existing) teamJersey = existing;
        else jerseys.set(key, teamJersey);
      }
      identities.set(rider.id, {
        id: rider.id,
        teamId: rider.teamId,
        avatarProfileKey: rider.avatarProfileKey,
        avatarSeed: rider.avatarSeed,
        age: rider.age,
        teamPrimaryColor: rider.teamPrimaryColor,
        teamSecondaryColor: rider.teamSecondaryColor,
        ...(teamJersey ? { teamJersey } : {}),
      });
    }
  }

  return Object.fromEntries(identities);
}
