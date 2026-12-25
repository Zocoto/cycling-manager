import type {
  DevelopmentRace,
  DevelopmentRaceResult,
  DevelopmentRaceStage,
  DevelopmentTeamOverview,
} from "@/services/development-team";

export function getPublishedDevelopmentRaces(
  races: DevelopmentRace[],
  results: DevelopmentRaceResult[],
): DevelopmentRace[] {
  const finals = new Set<string>();
  const publishedStages = new Set<string>();
  for (const result of results) {
    if (result.scope === "general") finals.add(result.raceEditionId);
    else if (result.stageId) publishedStages.add(result.stageId);
  }

  return races
    .map((race) => ({
      race,
      day: finals.has(race.id)
        ? race.endDayNumber
        : Math.max(0, ...race.stages.filter((stage) => publishedStages.has(stage.id)).map((stage) => stage.dayNumber)),
    }))
    .filter(({ day }) => day > 0)
    .sort((a, b) => b.day - a.day || (b.race.simulatedAt ?? "").localeCompare(a.race.simulatedAt ?? ""))
    .map(({ race }) => race);
}

export function getSelectedDevelopmentRace(
  publishedRaces: DevelopmentRace[],
  initialRaceSlug?: string,
): DevelopmentRace | undefined {
  return publishedRaces.find((race) => race.slug === initialRaceSlug) ?? publishedRaces[0];
}

export type DevelopmentStandings = {
  stage: DevelopmentRaceStage | null;
  rows: (DevelopmentRaceResult & { own: boolean })[];
  highlight: string | null;
};

// A checkpoint is a view of one published stage, never another rewarded result.
export function getInterimStandings(stage: DevelopmentStandings): DevelopmentStandings | undefined {
  if (!stage.stage) return;
  const ranked = stage.rows.filter(row => row.checkpoint).sort((a, b) => a.checkpoint!.rank - b.checkpoint!.rank);
  const first = ranked[0]?.checkpoint;
  if (!first) return;
  return {
    stage: stage.stage,
    highlight: null,
    rows: ranked.map(row => ({
      ...row,
      rank: row.checkpoint!.rank,
      elapsedTimeSeconds: row.checkpoint!.seconds,
      gapToWinnerSeconds: row.checkpoint!.seconds - first.seconds,
      points: 0,
      podiumProgression: null,
    })),
  };
}

type ResultsOverview = Pick<DevelopmentTeamOverview, "team" | "roster" | "races" | "results" | "previousWinningRiderIds">;

export function getDevelopmentStandings(
  overview: ResultsOverview,
  race: DevelopmentRace,
): DevelopmentStandings[] {
  const rosterIds = new Set(overview.roster.map((rider) => rider.id));
  const results = overview.results
    .filter((result) => result.raceEditionId === race.id)
    .sort((a, b) => a.rank - b.rank)
    .map((result) => ({
      ...result,
      own: result.developmentTeamId === overview.team?.id ||
        (!!result.academyRiderId && rosterIds.has(result.academyRiderId)),
    }));

  const finals = results.filter((result) => result.scope === "general");
  const boards: DevelopmentStandings[] = [];
  function addBoard(stage: DevelopmentRaceStage | null, rows: DevelopmentStandings["rows"]) {
    if (!rows.length) return;
    const best = rows.find((row) => row.own);
    const highlight = best ? getHighlight(overview, race, stage, best) : null;
    boards.push({ stage, rows, highlight });
  }

  if (race.raceFormat === "one_day") {
    addBoard(null, finals.length ? finals : results);
  } else {
    addBoard(null, finals);
    for (const stage of [...race.stages].sort((a, b) => a.number - b.number)) {
      addBoard(stage, results.filter((row) => row.scope === "stage" && row.stageId === stage.id));
    }
  }
  return boards;
}

// Compare like with like and exclude later results when revisiting an earlier race.
function getHighlight(
  overview: ResultsOverview,
  race: DevelopmentRace,
  stage: DevelopmentRaceStage | null,
  best: DevelopmentRaceResult,
) {
  if (!best.academyRiderId) return null;
  if (!stage && best.rank === 1 && best.scope === "general" &&
      overview.previousWinningRiderIds &&
      !overview.previousWinningRiderIds.includes(best.academyRiderId) &&
      overview.roster.some((rider) => rider.id === best.academyRiderId)) {
    const previousRaces = new Set(overview.races
      .filter((other) => other.id !== race.id && other.endDayNumber <= race.endDayNumber)
      .map((other) => other.id));
    const previousWin = overview.results.some((result) =>
      result.academyRiderId === best.academyRiderId && result.scope === "general" &&
      result.rank === 1 && previousRaces.has(result.raceEditionId),
    );
    if (!previousWin) return "Première victoire finale de sa carrière junior";
  }
  const earlier = new Set<string>();
  for (const other of overview.races) {
    if (other.raceFormat !== race.raceFormat) continue;
    if (stage) {
      for (const leg of other.stages) {
        if (leg.dayNumber < stage.dayNumber) earlier.add(leg.id);
      }
    } else if (other.endDayNumber < race.endDayNumber) {
      earlier.add(other.id);
    }
  }
  let record = Infinity;
  for (const result of overview.results) {
    if (result.academyRiderId !== best.academyRiderId || result.scope !== best.scope) continue;
    const id = stage ? result.stageId : result.raceEditionId;
    if (id && earlier.has(id)) record = Math.min(record, result.rank);
  }

  const tour = race.raceFormat === "stage_race";
  if (best.rank === 1 && record > 1) {
    if (stage) return "Première victoire d’étape de la saison";
    return tour ? "Premier tour remporté cette saison" : "Première victoire de la saison sur une course d’un jour";
  }
  if (best.rank <= 3 && record > 3) {
    if (stage) return "Premier podium d’étape de la saison";
    return tour ? "Premier podium au général cette saison" : "Premier podium de la saison sur une course d’un jour";
  }
  if (record < Infinity && best.rank < record) {
    if (stage) return "Son meilleur classement d’étape cette saison";
    return tour ? "Son meilleur général de la saison" : "Son meilleur résultat de la saison sur une course d’un jour";
  }
  if (best.rank > 1 && best.gapToWinnerSeconds === 0) return "Dans le même temps que le vainqueur";
  return null;
}
