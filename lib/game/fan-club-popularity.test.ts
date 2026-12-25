import { describe, expect, it } from "vitest";

import {
  calculateFanClubAudience,
  calculateFanClubRiderPopularity,
  calculateFanClubRiderAudience,
  type FanClubSportingEvent,
} from "./fan-club-popularity";

function event(
  overrides: Partial<FanClubSportingEvent> = {},
): FanClubSportingEvent {
  return {
    id: "result-1",
    kind: "race_result",
    season: 3,
    day: 12,
    reason: "Tour test — Victoire",
    rank: 1,
    prestigeRank: 3,
    forCurrentTeam: true,
    ...overrides,
  };
}

function rider(
  events: FanClubSportingEvent[] = [],
  communityGrowthBonusPercentage = 0,
) {
  return calculateFanClubRiderPopularity({
    id: "rider-1",
    name: "Alice Martin",
    initials: "AM",
    role: "Puncheuse",
    country: "France",
    nationalityMatchesTeam: true,
    activeSeason: 3,
    activeDay: 20,
    careerSeasons: [1, 2, 3],
    clubSeasons: [2, 3],
    events,
    communityGrowthBonusPercentage,
  });
}

describe("popularité réelle des coureurs", () => {
  it("transforme un résultat sportif en facteur et en historique explicite", () => {
    const popularity = rider([event()]);

    expect(popularity.factors[0]).toEqual({
      label: "Résultats récents",
      value: 7,
      maximum: 25,
    });
    expect(popularity.history.find((entry) => entry.reason === "Tour test — Victoire")).toMatchObject({
      reason: "Tour test — Victoire",
      season: 3,
      day: 12,
      category: "result",
    });
  });

  it("fait expirer la composante récente au changement de saison", () => {
    const popularity = calculateFanClubRiderPopularity({
      id: "rider-2",
      name: "Benoît Leroy",
      initials: "BL",
      role: "Rouleur",
      country: "Belgique",
      nationalityMatchesTeam: false,
      activeSeason: 3,
      activeDay: 10,
      careerSeasons: [1, 2, 3],
      clubSeasons: [1, 2, 3],
      events: [
        event({
          id: "old-result",
          season: 2,
          day: 24,
          reason: "Ancienne victoire",
        }),
      ],
    });

    expect(popularity.factors[0].value).toBe(0);
    expect(
      popularity.history.some(
        (entry) => entry.category === "decay" && entry.delta < 0,
      ),
    ).toBe(true);
  });

  it("autorise une première saison phénoménale à dépasser le plafond normal", () => {
    const events = Array.from({ length: 8 }, (_, index) =>
      event({
        id: `elite-${index}`,
        season: 1,
        day: index + 2,
        prestigeRank: 1,
      }),
    ).concat(
      Array.from({ length: 10 }, (_, index) =>
        event({
          id: `attack-${index}`,
          kind: "breakaway",
          season: 1,
          day: index + 2,
          rank: null,
          prestigeRank: 1,
        }),
      ),
    );
    const popularity = calculateFanClubRiderPopularity({
      id: "phenomenal",
      name: "Chloé Roy",
      initials: "CR",
      role: "Grimpeuse",
      country: "France",
      nationalityMatchesTeam: true,
      activeSeason: 1,
      activeDay: 20,
      careerSeasons: [1],
      clubSeasons: [1],
      events,
    });

    expect(popularity.phenomenalSeason).toBe(true);
    expect(popularity.popularity).toBeGreaterThan(60);
  });

  it("applique le trait du community manager aux gains sportifs et média", () => {
    const withoutTrait = rider([event()]);
    const withTrait = calculateFanClubRiderPopularity({
      id: "rider-community",
      name: "Diane Petit",
      initials: "DP",
      role: "Grimpeuse",
      country: "France",
      nationalityMatchesTeam: true,
      activeSeason: 3,
      activeDay: 20,
      careerSeasons: [1, 2, 3],
      clubSeasons: [2, 3],
      events: [event()],
      communityGrowthBonusPercentage: 15,
      mediaPopularityPoints: 4.5,
    });

    expect(withTrait.factors[0].value).toBeGreaterThan(
      withoutTrait.factors[0].value,
    );
    expect(withTrait.factors).toContainEqual({
      label: "Rayonnement média",
      value: 5,
      maximum: 15,
    });
  });
});

describe("audience réelle du Fan Club", () => {
  it("ajoute les résultats au public historique du club", () => {
    const currentRider = rider();
    const withoutResults = calculateFanClubAudience({
      riders: [currentRider],
      legacySupporters: 10,
      headquartersLevel: 1,
      activeSeason: 3,
      activeDay: 20,
      events: [],
    });
    const withResults = calculateFanClubAudience({
      riders: [currentRider],
      legacySupporters: 50,
      headquartersLevel: 1,
      activeSeason: 3,
      activeDay: 20,
      events: [event()],
    });

    expect(withResults.supporterCount).toBeGreaterThan(
      withoutResults.supporterCount,
    );
    expect(withoutResults.breakdown.reputation).toBe(10);
    expect(withResults.breakdown.recentResults).toBeGreaterThan(0);
  });

  it("augmente les nouveaux supporters grâce au trait du community manager", () => {
    const currentRider = rider([event()]);
    const withoutTrait = calculateFanClubAudience({
      riders: [currentRider],
      legacySupporters: 10,
      headquartersLevel: 1,
      activeSeason: 3,
      activeDay: 20,
      events: [event()],
    });
    const withTrait = calculateFanClubAudience({
      riders: [currentRider],
      legacySupporters: 10,
      headquartersLevel: 1,
      activeSeason: 3,
      activeDay: 20,
      events: [event()],
      communityGrowthBonusPercentage: 15,
    });

    expect(withTrait.breakdown.recentResults).toBeGreaterThan(
      withoutTrait.breakdown.recentResults,
    );
  });

  it("conserve le public du club après une dépense de réputation et un transfert", () => {
    const input = {
      riders: [], legacySupporters: 42500, headquartersLevel: 1, activeSeason: 4, activeDay: 1,
      events: [event({ season: 3 }), event({ season: 3, forCurrentTeam: false })],
    };
    const before = calculateFanClubAudience({ ...input, riders: [rider()] });
    const after = calculateFanClubAudience(input);
    expect(after.breakdown.reputation).toBe(42500 - Math.floor(0.75 * after.breakdown.recentResults));
    expect(after.breakdown.recentResults).toBe(Math.round(300 * Math.sqrt(7)));
    expect(before.supporterCount - after.supporterCount).toBe(before.breakdown.riders);
  });

  it("récompense encore un résultat après 40 points et garde sept jours de ferveur", () => {
    const data = { riders: [], legacySupporters: 0, headquartersLevel: 1, activeSeason: 3, activeDay: 20 };
    const events = Array.from({length: 30}, (_, i) => event({id: String(i), day: 19}));
    const first = calculateFanClubAudience({...data, events});
    const second = calculateFanClubAudience({...data, events: [...events, event({day: 20})]});
    expect(second.breakdown.recentResults).toBeGreaterThan(first.breakdown.recentResults);
    expect(first.fervor).toBeLessThan(95);
    const mood = (day: number) => calculateFanClubAudience({...data, events: [event({day})]}).fervor;
    expect(mood(14)).toBeGreaterThan(mood(13));
    expect(mood(13)).toBe(mood(21));
  });

  it("sépare la ferveur récente du public acquis", () => {
    const popularRider = rider();
    const withoutRecentResult = calculateFanClubAudience({
      riders: [popularRider],
      legacySupporters: 40,
      headquartersLevel: 1,
      activeSeason: 3,
      activeDay: 20,
      events: [event({ day: 5 })],
    });
    const withRecentResult = calculateFanClubAudience({
      riders: [popularRider],
      legacySupporters: 40,
      headquartersLevel: 1,
      activeSeason: 3,
      activeDay: 20,
      events: [event({ day: 18 })],
    });

    expect(withRecentResult.fervor).toBeGreaterThan(
      withoutRecentResult.fervor,
    );
    expect(withRecentResult.supporterCount).toBe(withoutRecentResult.supporterCount);
  });

  it("renforce seulement la ferveur issue des podiums à domicile", () => {
    const popularRider = rider();
    const homePodium = event({ day: 19, rank: 2, homeRace: true });
    const withoutFederalProgram = calculateFanClubAudience({
      riders: [popularRider],
      legacySupporters: 40,
      headquartersLevel: 1,
      activeSeason: 3,
      activeDay: 20,
      events: [homePodium],
    });
    const withFederalProgram = calculateFanClubAudience({
      riders: [popularRider],
      legacySupporters: 40,
      headquartersLevel: 1,
      activeSeason: 3,
      activeDay: 20,
      events: [homePodium],
      homePodiumFervorGainBonusPercentage: 5,
    });
    const awayPodium = calculateFanClubAudience({
      riders: [popularRider],
      legacySupporters: 40,
      headquartersLevel: 1,
      activeSeason: 3,
      activeDay: 20,
      events: [{ ...homePodium, homeRace: false }],
      homePodiumFervorGainBonusPercentage: 5,
    });

    expect(withFederalProgram.fervor).toBeGreaterThan(
      withoutFederalProgram.fervor,
    );
    expect(awayPodium.fervor).toBe(withoutFederalProgram.fervor);
  });
});

describe("prestige de carrière des coureurs", () => {
  const subject = {
    id: "star", name: "Camille", country: "France", role: "Leader", initials: "C",
    nationalityMatchesTeam: true, activeSeason: 5, activeDay: 15,
    careerSeasons: [1, 2, 3, 4, 5], clubSeasons: [1, 2, 3, 4, 5],
    events: [] as FanClubSportingEvent[],
  };

  it("cumule les résultats et le panache de tous les clubs, sans compter le futur", () => {
    const events = [
      event({ id: "stage", season: 5, day: 15, kind: "stage_result", rank: 10 }),
      event({ id: "future", season: 5, day: 16, prestigeRank: 1 }),
      event({ id: "previous", season: 3, day: 4, forCurrentTeam: false, prestigeRank: 1 }),
      event({ id: "escape", season: 3, day: 20, kind: "breakaway", rank: null, prestigeRank: 2 }),
      event({ id: "newTeam", season: 5, day: 15, rank: 20 }),
      event({ id: "no-bonus", season: 5, day: 15, rank: 21 }),
    ];
    const result = calculateFanClubRiderPopularity({ ...subject, events });
    expect(result.prestige).toEqual({ points: 13, supporters: 36, nextMilestone: 25, mediaPoints: 0 });
    expect(result.history.some(({ id }) => id === "future")).toBe(false);
    const transfer = calculateFanClubRiderAudience({
      ...subject, clubSeasons: [5], events, communityGrowthBonusPercentage: 30,
    });
    expect(transfer.prestige).toEqual(result.prestige);
  });

  it("préserve les fractions et le bonus de la Nations Cup au-delà des plafonds", () => {
    const before = calculateFanClubRiderPopularity({ ...subject, mediaPopularityPoints: 24.75 });
    const after = calculateFanClubRiderPopularity({ ...subject, mediaPopularityPoints: 25 });
    expect(before.prestige).toMatchObject({ points: 24.75, supporters: 50, nextMilestone: 25 });
    expect(after.prestige).toMatchObject({ points: 25, supporters: 70, nextMilestone: 50 });
    expect(after.factors.at(-1)).toMatchObject({ value: 15, maximum: 15 });
    expect(after.popularity).toBe(before.popularity);
  });

  it("continue de gagner des supporters à 100 de popularité sans augmenter Coup de pression", () => {
    const events = Array.from({ length: 10 }, (_, i) =>
      event({ id: `win-${i}`, prestigeRank: 1, season: 5, day: 15 }),
    );
    const first = calculateFanClubRiderPopularity({ ...subject, events, mediaPopularityPoints: 17 });
    const next = calculateFanClubRiderPopularity({
      ...subject, events: [...events, event({ id: "bonus", season: 5, day: 15 })], mediaPopularityPoints: 25,
    });
    expect(first.popularity).toBe(100);
    expect(next.popularity).toBe(100);
    expect(next.prestige!.points - first.prestige!.points).toBe(15);
    expect(next.prestige!.supporters).toBeGreaterThan(first.prestige!.supporters);
    expect(calculateFanClubRiderAudience({ ...subject, events, mediaPopularityPoints: 710 }).prestige)
      .toEqual({ points: 800, mediaPoints: 710, supporters: 403, nextMilestone: 1600 });
  });

  it("donne le même score en calcul groupé et dans le Fan Club sur plusieurs saisons", () => {
    const events = Array.from({ length: 150 }, (_, i) =>
      event({ id: String(i), season: i % 5 + 1, day: i % 28 + 1,
        kind: i % 3 === 0 ? "breakaway" : i % 2 === 0 ? "stage_result" : "race_result",
        rank: i % 19 + 1, prestigeRank: i % 4 + 1 }),
    ).reverse();
    for (const activeDay of [1, 6, 12, 21, 28]) {
      const input = {
        ...subject, events, activeDay, careerSeasons: [1, 1, 2, 3, 4, 5], clubSeasons: [4, 5, 5],
        mediaPopularityPoints: 8.25, resultPopularityBonusPercentage: 10,
      };
      const detail = calculateFanClubRiderPopularity(input);
      expect(calculateFanClubRiderAudience(input)).toEqual({ popularity: detail.popularity, prestige: detail.prestige });
      expect(detail.history[0].scoreAfter).toBe(detail.popularity);
      expect(detail.history).toHaveLength(12);
    }
  });
});
