import { z } from "zod";
import { GALA_S6_COURSES, SEASON_SIX_GALA } from "./season-six-gala";
import { buildSeasonSixGalaSelections } from "./season-six-gala-registration";

const programSchema = z.enum(["pro-tour", "continental"]);
const lineupSchema = z.array(z.uuid().toLowerCase()).max(SEASON_SIX_GALA.maxRiders).refine(
  (ids) => ids.length === 0 || ids.length >= SEASON_SIX_GALA.minRiders,
  "Sélectionnez 7 à 8 coureurs pour chaque course retenue.",
).refine(
  (ids) => new Set(ids).size === ids.length,
  "Un coureur ne peut être sélectionné deux fois dans une course.",
);

export const seasonSixGalaRegistrationSchema = z.object({
  program: programSchema,
  selections: z.record(z.string(), lineupSchema),
  previousProgram: programSchema.nullable().default(null),
}).strict().superRefine((input, context) => {
  if (input.previousProgram && input.previousProgram !== input.program) {
    context.addIssue({ code: "custom", message: "Retirez votre inscription avant de changer de programme." });
  }
  const expected = GALA_S6_COURSES.filter((course) => course.program === input.program);
  if (Object.keys(input.selections).length !== expected.length ||
    expected.some((course) => !(course.id in input.selections))) {
    context.addIssue({ code: "custom", message: "Les trois courses doivent appartenir au même programme." });
  }
  if (!Object.values(input.selections).some((ids) => ids.length > 0)) {
    context.addIssue({ code: "custom", message: "Sélectionnez au moins une course du gala." });
  }
});

const nativeRatingSchema = z.number().finite().nonnegative();
const contextRiderSchema = z.object({
  rider_id: z.uuid(),
  first_name: z.string(),
  last_name: z.string(),
  age: z.number().int().positive().optional(),
  mountain: nativeRatingSchema,
  hills: nativeRatingSchema,
  flat: nativeRatingSchema,
  time_trial: nativeRatingSchema,
  cobbles: nativeRatingSchema,
  sprint: nativeRatingSchema,
  acceleration: nativeRatingSchema.optional(),
  downhill: nativeRatingSchema.optional(),
  endurance: nativeRatingSchema.optional(),
  resistance: nativeRatingSchema.optional(),
  recovery: nativeRatingSchema.optional(),
  breakaway: nativeRatingSchema.optional(),
  prologue: nativeRatingSchema.optional(),
  frozen_admission: z.boolean().optional(),
});
const courseIdSchema = z.string().refine((id) => GALA_S6_COURSES.some((course) => course.id === id));
const galaContextSchema = z.object({
  isOpen: z.boolean(),
  targetGameYear: z.literal(SEASON_SIX_GALA.nextSeason).optional(),
  closesAt: z.iso.datetime({ offset: true }),
  team: z.object({
    id: z.uuid(),
    name: z.string().min(1),
    futureName: z.string().nullable().optional(),
    identityReady: z.boolean().optional(),
  }).nullable(),
  program: programSchema.nullable(),
  selections: z.record(courseIdSchema, lineupSchema),
  riders: z.array(contextRiderSchema),
  courseCounts: z.record(courseIdSchema, z.number().int().nonnegative()).optional(),
  // Missing capacity is never treated as a free place.
  programCapacity: z.object({
    limit: z.literal(SEASON_SIX_GALA.maxTeamsPerProgram),
    counts: z.object({
      "pro-tour": z.number().int().nonnegative(),
      continental: z.number().int().nonnegative(),
    }),
  }).optional(),
}).superRefine((input, context) => {
  const validIds = new Set<string>(GALA_S6_COURSES.filter((course) => course.program === input.program).map((course) => course.id));
  if (Object.keys(input.selections).some((id) => !validIds.has(id))) {
    context.addIssue({ code: "custom", message: "Programme enregistré incohérent." });
  }
  if (new Set(input.riders.map((rider) => rider.rider_id)).size !== input.riders.length) {
    context.addIssue({ code: "custom", message: "Effectif du gala incohérent." });
  }
});

export type GalaS6Rider = Omit<z.infer<typeof contextRiderSchema>, "frozen_admission"> & {
  continentalAdmitted?: boolean;
};
export type SeasonSixGalaContext = Omit<z.infer<typeof galaContextSchema>, "riders" | "selections"> & {
  riders: GalaS6Rider[];
  selections: Partial<Record<string, string[]>>;
  unavailable?: boolean;
};

export function parseSeasonSixGalaContext(value: unknown): SeasonSixGalaContext | null {
  const parsed = galaContextSchema.safeParse(value);
  if (!parsed.success || Date.parse(parsed.data.closesAt) !== Date.parse(SEASON_SIX_GALA.registrationClosesAt)) return null;
  return {
    ...parsed.data,
    selections: parsed.data.program
      ? buildSeasonSixGalaSelections(parsed.data.program, parsed.data.selections)
      : {},
    riders: parsed.data.riders.map(({ frozen_admission, ...rider }) => ({
      ...rider,
      continentalAdmitted: frozen_admission === true,
    })),
  };
}
