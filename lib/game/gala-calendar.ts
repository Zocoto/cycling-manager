// Shared by the two client menus and the server-rendered office. Keep course data
// and artwork out of this module. Add each new gala here when its page is ready.
export type GalaEdition = {
  sourceSeason: number;
  route: string;
  name: string;
  englishName: string;
  registrationOpensAt: string | null; // Public opening only. A private preview stays null.
  closesAt: string;
  liveAt: string;
};

export const GALA_CALENDAR = {
  5: {
    sourceSeason: 5,
    route: "/jeu/gala-saison-5",
    name: "Le Gala des Lumières",
    englishName: "The Gala of Lights",
    registrationOpensAt: "2026-11-20T23:00:00.000Z",
    closesAt: "2026-12-03T17:00:00.000Z",
    liveAt: "2026-12-04T17:30:00.000Z",
  },
  6: {
    sourceSeason: 6,
    route: "/jeu/gala-saison-6",
    name: "Le Gala du Nouvel An 2027",
    englishName: "New Year’s Gala 2027",
    registrationOpensAt: "2026-12-19T23:00:00.000Z",
    closesAt: "2026-12-31T17:00:00.000Z",
    liveAt: "2027-01-01T17:00:00.000Z",
  },
} as const satisfies Record<number, GalaEdition>;

const editions = Object.values(GALA_CALENDAR);

// Closing registration and playing the race never bring back an older menu entry.
export function getCurrentGala(now: number, calendar: readonly GalaEdition[] = editions) {
  let current: GalaEdition | null = null;
  for (const gala of calendar) {
    if (gala.registrationOpensAt && Date.parse(gala.registrationOpensAt) <= now &&
        (!current || gala.sourceSeason > current.sourceSeason)) {
      current = gala;
    }
  }
  return current;
}
