import profiles from "./season-six-gala-profiles.json";
import type { GALA_S6 } from "./season-six-gala";

export const GALA_S6_PROGRAM = {
  "Pro Tour": [
    { key: "strade", name: "Strade Bianche", terrain: "Chemins blancs", relief: 62,
      hook: "À Sienne, la dernière rampe peut tout changer. Qui osera partir dès le secteur de Monte Sante Marie ?" },
    { key: "sanremo", name: "Milan–San Remo", terrain: "Sprint ou attaque", relief: 55,
      hook: "Votre sprinteur a passé la Cipressa. Faut-il tenter le coup dans le Poggio ou tout miser sur le sprint via Roma ?" },
    { key: "angliru", name: "L’Angliru", terrain: "Mur final", relief: 92,
      hook: "Après le Cordal, les premières pentes de l’Angliru donnent presque envie d’attaquer. Les plus raides attendent encore." },
  ],
  Continental: [
    { key: "e3", name: "E3 Harelbeke", terrain: "Monts pavés", relief: 45,
      hook: "Sur les pavés du Paterberg, une cassure de trois vélos peut suffire. Derrière, qui acceptera de rouler pour les autres ?" },
    { key: "sestriere", name: "Finestre – Sestrières", terrain: "Haute montagne", relief: 92,
      hook: "Au sommet du Finestre, la course est loin d’être finie. Un équipier dans l’échappée peut servir de relais avant la remontée vers Sestrières." },
    { key: "champs2022", name: "Les Champs-Élysées", terrain: "Sprint royal", relief: 28,
      hook: "Un dernier virage, l’avenue en ligne de mire et un seul poisson-pilote encore frais. À qui le premier bouquet parisien de 2027 ?" },
  ],
} as const satisfies Record<(typeof GALA_S6.categories)[number], readonly {
  key: keyof typeof profiles; name: string; terrain: string; relief: number; hook: string;
}[]>;

export const GALA_S6_PRIZES = [
  ["1er", "Cadre d’avatar « Minuit d’or », 3 boosters et +1 sur une note secondaire au choix"],
  ["2e", "2 boosters et un Bloc haute intensité pour doubler la progression d’une séance collective"],
  ["3e", "2 boosters et une semaine de scouting à +20 % de qualité"],
  ["4e et 5e", "1 booster et une ration énergétique (+5 de forme, jusqu’à 100)"],
  ["6e à 10e", "1 booster Cyclo-Stickers"],
] as const;

export { profiles as GALA_S6_PROFILES };
