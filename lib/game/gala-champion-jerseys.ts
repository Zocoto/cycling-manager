import gallery from "@/data/gala-champion-jerseys.json";

type NationalTitle = {
  seasonId: string;
  countryCode: string;
  type: "road" | "time_trial";
  isActive: boolean;
};

type GalaChampionJersey = (typeof gallery)[keyof typeof gallery][number];

const jerseysByRider: Partial<Record<string, readonly GalaChampionJersey[]>> = gallery;

export function getRiderNationalChampionJerseys<Title extends NationalTitle>(
  riderId: string,
  titles: readonly Title[],
) {
  const galaJerseys = jerseysByRider[riderId] ?? [];

  return titles
    .flatMap<{ title: Title; galaJersey: GalaChampionJersey | null }>((title) => {
      const matches = galaJerseys.filter(
        (jersey) => jersey.seasonId === title.seasonId &&
          jersey.countryCode === title.countryCode && jersey.type === title.type,
      );

      if (matches.length > 0) {
        return matches.map((galaJersey) => ({ title, galaJersey }));
      }

      return title.isActive ? [{ title, galaJersey: null }] : [];
    })
    .sort((left, right) => Number(right.title.isActive) - Number(left.title.isActive));
}
