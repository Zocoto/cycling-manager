import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { DailyRewardInventoryItem } from "@/lib/game/daily-rewards";
import { EMPTY_SCOUTING_SUPERVISION_STATUS } from "@/lib/game/scouting-supervision";
import { DailyRewardRedemptionForm } from "./daily-reward-redemption-form";

vi.mock("@/app/jeu/objectifs/actions", () => ({ redeemDailyRewardAction: vi.fn() }));

const square: DailyRewardInventoryItem = {
  id: "owned-square", key: "construction-square", name: "Équerre de chantier",
  effectKind: "construction_time_reduction", payload: { days: 2 }, quantity: 8,
  acquiredAt: "2026-12-19T15:00:00Z", expiresAfterGameYear: 7,
  description: "", effectSummary: "", importance: 4, iconKey: "architect",
};
const badge: DailyRewardInventoryItem = {
  ...square, id: "badge", key: "staff-expertise-badge", effectKind: "staff_level_boost", payload: {},
};

function render(item: DailyRewardInventoryItem, remainingDays = [10], level = 2) {
  return renderToStaticMarkup(
    <DailyRewardRedemptionForm
      item={item}
      returnPath="/jeu/inventaire"
      constructionProjects={remainingDays.map((days, index) => ({
        id: `project-${index}`, name: "Soufflerie", targetLevel: 3, remainingDays: days,
      }))}
      staffMembers={[{ contractId: "member", name: "Anna Martin", roleLabel: "Architecte", level }]}
      riders={[]} abilities={[]} eligibleRaces={[]} academyRiders={[]} countries={[]}
      staffAcademyBuilt={false} scoutingSupervision={EMPTY_SCOUTING_SUPERVISION_STATUS}
    />,
  );
}

describe("management consumable quantities", () => {
  it("limits the square to useful copies and submits the actual stock identifier and initial delay", () => {
    const markup = render(square);
    expect(markup).toContain('name="inventoryId" value="owned-square"');
    expect(markup).toContain('name="effectKind" value="construction_time_reduction"');
    expect(markup).toContain('name="returnPath" value="/jeu/inventaire"');
    expect(markup).toContain('name="constructionProjectId"');
    expect(markup).toContain('name="expectedRemaining" value="10"');
    expect(markup.match(/name="quantity"/g)).toHaveLength(1);
    expect(markup).toMatch(/<input(?=[^>]*name="quantity")(?=[^>]*min="1" max="5")/);
    expect(markup).toContain("Jours retirés : 2 · Jours restants : 8");
    expect(markup).not.toMatch(/type="submit"[^>]*disabled=""/);
  });

  it("caps a seven-day tool at one day remaining and accepts historical items without days", () => {
    const tee = { ...square, key: "precision-architect-tee", payload: {} };
    expect(render(tee, [15])).toContain('min="1" max="2"');
    expect(render(tee, [5])).toContain("Jours retirés : 4 · Jours restants : 1");
    expect(render({ ...square, payload: {}, quantity: 3 }, [25])).toContain('min="1" max="3"');
  });

  it("requires a target before enabling a stack and never consumes the last day", () => {
    for (const days of [[], [1], [3, 5]]) {
      const markup = render(square, days);
      expect(markup).toMatch(/type="submit"[^>]*disabled=""/);
      expect(markup).not.toContain('name="quantity"');
    }
    expect(render({ ...square, quantity: 0 })).toMatch(/type="submit"[^>]*disabled=""/);
    expect(render(square, [1, 2])).toContain("Jours retirés : 1 · Jours restants : 1");
  });

  it("allows several badges on one staff member up to five stars", () => {
    const markup = render(badge);
    expect(markup).toContain('name="staffContractId"');
    expect(markup).toContain('name="expectedRemaining" value="2"');
    expect(markup.match(/name="quantity"/g)).toHaveLength(1);
    expect(markup).toContain('min="1" max="3"');
    expect(markup).toContain("2★ → 3★");
    expect(render({ ...badge, quantity: 2 })).toContain('min="1" max="2"');
    expect(render(badge, [], 5)).toMatch(/type="submit"[^>]*disabled=""/);
  });
});
