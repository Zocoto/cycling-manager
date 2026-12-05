export const GALA_MC_TROPHY_KEY = "gala_s6_micro_mc";

const galaMedalCourses = {
  pt_zoncolan: "Le Monte Zoncolan",
  pt_liege: "Liège–Bastogne–Liège",
  pt_hamburg: "La Classique de Hambourg",
  ct_alpe: "L’Alpe-d’Huez",
  ct_fleche: "La Flèche Wallonne",
  ct_flanders: "Le Tour des Flandres",
} as const;

export const GALA_GOLD_TROPHY_KEYS = Object.keys(galaMedalCourses).map(course => `gala_s6_${course}_gold`);

const medals = {
  gold: { title: "Trophée Or du Gala", place: "Première place", colors: ["#E3B960", "#FFF3CD", "#72511D"] },
  silver: { title: "Trophée Argent du Gala", place: "Deuxième place", colors: ["#AFBEC7", "#F4FAFF", "#465D6B"] },
  bronze: { title: "Trophée Bronze du Gala", place: "Troisième place", colors: ["#C58C67", "#FFE5D1", "#683E2A"] },
} as const;

export const GALA_MEDAL_DEFINITIONS = Object.fromEntries(Object.entries(galaMedalCourses).flatMap(([course, name]) =>
  Object.entries(medals).map(([medal, award]) => {
    const [primary, secondary, accent] = award.colors;
    return [`gala_s6_${course}_${medal}`, {
      objectiveKey: null, title: award.title, competitionName: name, seasonName: "Saison 6",
      inscription: award.place, description: "Distinction remportée au Gala des Lumières.",
      href: `/jeu/gala-saison-5#result-${course.replaceAll("_", "-")}`,
      visualVariant: "regalia" as const,
      palette: { primary, secondary, accent, glow: `${primary}59` },
    }];
  }),
)) as Record<`gala_s6_${keyof typeof galaMedalCourses}_${keyof typeof medals}`, {
  objectiveKey: null; title: string; competitionName: string; seasonName: string;
  inscription: string; description: string; href: string; visualVariant: "regalia";
  palette: { primary: string; secondary: string; accent: string; glow: string };
}>;
