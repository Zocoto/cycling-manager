type TourRow = {
  id: string;
  race_edition_id: string;
  stage_id: string | null;
  result_scope: "stage" | "general";
  competitor_key: string;
  elapsed_time_seconds: number;
};

export type TourCheckpoint = { rank: number; seconds: number };

// Match the official SQL ordering, including virtual riders and exact ties.
// Only the two numbers attached to each stage row need to reach the browser.
export function buildTourCheckpoints(
  race: { id: string; stages: { id: string; number: number }[] },
  rows: TourRow[],
): Map<string, TourCheckpoint> {
  const checkpoints = new Map<string, TourCheckpoint>();
  const legs = new Map<string, TourRow[]>();
  let final = false;
  for (const row of rows) {
    if (row.race_edition_id !== race.id) continue;
    if (row.result_scope === "general") final = true;
    else if (row.stage_id) {
      const leg = legs.get(row.stage_id) ?? [];
      leg.push(row);
      legs.set(row.stage_id, leg);
    }
  }

  const stages = [...race.stages].sort((a, b) => a.number - b.number);
  let previous = new Map<string, number>();
  for (const [index, stage] of stages.entries()) {
    if (final && index === stages.length - 1) break;
    const leg = legs.get(stage.id);
    if (!leg || stage.number !== index + 1) break;
    const totals = new Map<string, number>();
    const ranked = [];
    for (const row of leg) {
      const key = row.competitor_key;
      const prior = index === 0 ? 0 : previous.get(key);
      if (!key || prior === undefined) continue;
      const seconds = prior + row.elapsed_time_seconds;
      totals.set(key, seconds);
      ranked.push({ id: row.id, key, seconds });
    }
    ranked.sort((a, b) => a.seconds - b.seconds || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    ranked.forEach(({ id, seconds }, i) => checkpoints.set(id, { rank: i + 1, seconds }));
    previous = totals;
  }
  return checkpoints;
}
