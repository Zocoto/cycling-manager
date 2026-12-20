import { GALA_S6_PROGRAM } from "./season-six-gala-program";

export const GALA_S6 = {
  sourceSeason: 6,
  jerseySeason: 7,
  timeZone: "Europe/Paris",
  closesAt: "2026-12-31T17:00:00.000Z",
  liveAt: "2027-01-01T17:00:00.000Z",
  twitchUrl: "https://www.twitch.tv/gouille_tw",
  categories: ["Pro Tour", "Continental"],
  continentalCap: 75,
  minRiders: 7,
  maxRiders: 8,
} as const;

export const SEASON_SIX_GALA = {
  ...GALA_S6,
  route: "/jeu/gala-saison-6",
  name: "Le Gala du Nouvel An 2027",
  nextSeason: GALA_S6.jerseySeason,
  liveStartsAt: GALA_S6.liveAt,
  dateLabel: "Vendredi 1er janvier 2027 à 18 h (heure de Paris)",
  maxTeamsPerProgram: 22,
  isRegistrationOpen: true,
  registrationClosesAt: GALA_S6.closesAt,
  registrationDeadlineLabel: "Jeudi 31 décembre 2026 à 18 h (heure de Paris)",
  hostAvatar: "/images/gala/gouille-twitch.png",
} as const;

export type SeasonSixGalaProgram = "pro-tour" | "continental";

// Keep the full set of PCM elevation points out of the roster editor and dashboard.
const eventDetails = {
  strade: ["pt-strade", "Vallons", 43, 1043, "topclas_stradebian", 2022, 1, 25],
  sanremo: ["pt-sanremo", "Sprint", 77, 1077, "topclas_sanremo", 2024, 1, 25],
  angliru: ["pt-angliru", "Montagne", 18, 17018, "top_vuelta", 2023, 17, 23],
  e3: ["ct-e3", "Pavés", 39, 1039, "topclas_harelbeke", 2024, 1, 23],
  sestriere: ["ct-sestriere", "Montagne", 135, 20135, "top_giro", 2025, 20, 23],
  champs2022: ["ct-champs", "Sprint", 25, 21025, "top_tdf", 2022, 21, 23],
} as const;

export const GALA_S6_COURSES = GALA_S6.categories.flatMap((division) =>
  GALA_S6_PROGRAM[division].map(course => {
    const [id, profile, pcmRaceId, pcmStageId, file, pcmEditionYear, pcmStageNumber, nativeCapacity] = eventDetails[course.key];
    const program: SeasonSixGalaProgram = division === "Pro Tour" ? "pro-tour" : "continental";
    return {
      id, program, name: course.name, title: course.terrain, profile, description: course.hook,
      pcmRaceId, pcmStageId, pcmEditionYear, pcmStageNumber, nativeCapacity,
      stageFile: `${file}_${pcmStageNumber > 1 ? pcmStageNumber + "_" : ""}${pcmEditionYear}.cds`,
      startlistFilename: `${file}.xml`,
      key: course.key,
    };
  })
);
export type SeasonSixGalaCourse = (typeof GALA_S6_COURSES)[number];

export function getSeasonSixGalaInvitation(now: number) {
  if (now >= Date.parse("2027-01-02T00:00:00+01:00")) return null;
  return SEASON_SIX_GALA.isRegistrationOpen && now < Date.parse(GALA_S6.closesAt)
    ? "open" : "closed";
}
