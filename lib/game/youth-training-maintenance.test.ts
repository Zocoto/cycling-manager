import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const youthDevelopment = readFileSync(
  new URL("../../services/youth-development.ts", import.meta.url),
  "utf8",
);
const maintenance = readFileSync(
  new URL("../../services/game-state-settlement.ts", import.meta.url),
  "utf8",
);
const selector = readFileSync(
  new URL("../../supabase/migrations/20261209130500_select_due_youth_training_teams.sql", import.meta.url),
  "utf8",
);

describe("automatic youth training maintenance", () => {
  it("applies the final talent clamp without lowering existing ratings", () => {
    expect(youthDevelopment).toContain("const next = getYouthTrainingNextRawRating({");
    expect(youthDevelopment).toContain("potentialSteps: rider.potential_steps");
  });
  it("does not generate the current youth session before 08:00 Paris", () => {
    expect(youthDevelopment).toContain(
      "export async function settleDueYouthAutomaticTrainingSessions",
    );
    expect(youthDevelopment).toContain("p_include_due_teams: getParisHour(now) >= 8");
  });

  it("only settles teams with a missing automatic session or a due mode change", () => {
    expect(youthDevelopment).toContain('.rpc("get_current_youth_automatic_training_work"');
    expect(selector).toContain("session.season_day_id = day.id");
    expect(selector).toContain("rider.pending_training_mode is not null");
    expect(selector).toContain("rider.training_mode = 'automatic' and not exists");
    expect(youthDevelopment).toContain("for (const teamId of dueTeamIds)");
  });

  it("runs juniors behind the monitored training cron and reports failures", () => {
    expect(maintenance).toContain(
      "settleDueYouthAutomaticTrainingSessions()",
    );
    expect(maintenance).toContain("youth_training: youthTraining");
    expect(maintenance).toContain('status: "failed"');
    expect(maintenance.indexOf("settleDueYouthAutomaticTrainingSessions()"))
      .toBeLessThan(maintenance.indexOf("const completed = await admin"));
  });
});
