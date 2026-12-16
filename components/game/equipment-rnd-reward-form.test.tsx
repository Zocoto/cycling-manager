import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ load: vi.fn(), redeem: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("@/app/jeu/inventaire/equipment-rnd-reward-actions", () => ({ loadEquipmentRndRewardTargetsAction: mocks.load, redeemEquipmentRndTimeRewardAction: mocks.redeem }));
import { EquipmentRndRewardForm } from "./equipment-rnd-reward-form";

describe("R&D reward lazy form", () => {
  beforeEach(() => vi.clearAllMocks());
  it("does not load targets on inventory render and labels the seven-day variant correctly", () => {
    const markup = renderToStaticMarkup(<EquipmentRndRewardForm rewardKey="rnd-innovation-protocol" availableQuantity={3} />);
    expect(markup).toContain("Choisir une recherche");
    expect(markup).toContain("jusqu’à 7 jours d’essais");
    expect(markup).toContain("toujours au moins un jour");
    expect(markup).not.toContain("<select");
    expect(markup).not.toContain("licenciement");
    expect(mocks.load).not.toHaveBeenCalled();
    expect(mocks.redeem).not.toHaveBeenCalled();
  });
  it("uses the two-day variant and prevents opening with no stock", () => {
    const markup = renderToStaticMarkup(<EquipmentRndRewardForm rewardKey="rnd-test-notebook" availableQuantity={0} />);
    expect(markup).toContain("jusqu’à 2 jours d’essais");
    expect(markup).toMatch(/<button[^>]*disabled=""/);
  });
});
