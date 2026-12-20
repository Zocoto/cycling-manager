import { z } from "zod";
import type { AmateurJerseyConfig } from "@/lib/amateur-team";
import { GALA_S6_COURSES, SEASON_SIX_GALA as gala, type SeasonSixGalaProgram } from "./season-six-gala";

const name = z.string().trim().min(1);
const optionalText = z.string().nullish();
const teamSchema = z.object({
  teamId: z.uuid(), name, futureName: name.nullable(), identityReady: z.boolean(),
  sponsorCatalogKey: optionalText, jerseyId: optionalText, jerseyStyle: optionalText,
  amateurJersey: z.object({
    pattern: optionalText, primaryColor: optionalText, secondaryColor: optionalText, accentColor: optionalText,
  }).nullish(),
  riders: z.array(z.object({
    riderId: z.uuid(), firstName: name, lastName: name, position: z.number().int(),
  })).min(gala.minRiders).max(gala.maxRiders),
}).refine(({ riders }) =>
  riders.every((rider, index) => rider.position === index + 1)
  && new Set(riders.map(rider => rider.riderId)).size === riders.length
);

const snapshotSchema = z.object({
  editionId: z.uuid(), sourceSeason: z.literal(gala.sourceSeason), targetGameYear: z.literal(gala.nextSeason),
  closesAt: z.iso.datetime({ offset: true }),
  courses: z.array(z.object({
    eventKey: z.string(), program: z.enum(["pro-tour", "continental"]),
    teams: z.array(teamSchema).max(gala.maxTeamsPerProgram),
  })).length(GALA_S6_COURSES.length),
}).refine(({ courses }) => {
  const events = new Set<string>();
  const programs = new Map<string, SeasonSixGalaProgram>();
  const owners = new Map<string, string>();
  for (const { eventKey, program, teams } of courses) {
    if (events.has(eventKey) || !GALA_S6_COURSES.some(c => c.id === eventKey && c.program === program)) return false;
    events.add(eventKey);
    if (new Set(teams.map(team => team.teamId)).size !== teams.length) return false;
    for (const { teamId, riders } of teams) {
      if (programs.has(teamId) && programs.get(teamId) !== program) return false;
      programs.set(teamId, program);
      for (const { riderId } of riders) {
        if (owners.has(riderId) && owners.get(riderId) !== teamId) return false;
        owners.set(riderId, teamId);
      }
    }
  }
  return Array.from(programs.values()).filter(value => value === "pro-tour").length <= gala.maxTeamsPerProgram
    && Array.from(programs.values()).filter(value => value === "continental").length <= gala.maxTeamsPerProgram;
});

export type RawSeasonSixGalaPublicTeam = z.infer<typeof teamSchema>;
type Snapshot = z.infer<typeof snapshotSchema>;
export type SeasonSixGalaPublicTeam = Pick<RawSeasonSixGalaPublicTeam, "teamId" | "name" | "futureName" | "identityReady" | "riders"> & {
  jersey: { kind: "sponsor"; imagePath: string } | { kind: "amateur"; jersey: AmateurJerseyConfig };
};
export type SeasonSixGalaPublicStartlists = Omit<Snapshot, "courses"> & {
  courses: { eventKey: string; program: SeasonSixGalaProgram; teams: SeasonSixGalaPublicTeam[] }[];
};

/** A partial or contradictory lineup must not look like a successful empty result. */
export function parseSeasonSixGalaPublicStartlistsPayload(value: unknown): Snapshot | null {
  const parsed = snapshotSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
