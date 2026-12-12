import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ load: vi.fn(), redeem: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("@/app/jeu/inventaire/contract-release-actions", () => ({ loadContractReleaseTargetsAction: mocks.load, redeemContractReleaseAction: mocks.redeem }));
import { ContractReleaseForm } from "./contract-release-form";

describe("ContractReleaseForm", () => {
  it("loads no targets before the player opens the single-person selection", () => {
    const markup = renderToStaticMarkup(<ContractReleaseForm availableQuantity={3} />);
    expect(markup).toContain("Choisir une personne");
    expect(markup).toContain("Sélectionnez une seule personne");
    expect(markup).toContain("Un Bon de sortie sera consommé");
    expect(markup).not.toContain("<select");
    expect(markup).not.toContain('type="number"');
    expect(mocks.load).not.toHaveBeenCalled();
    expect(mocks.redeem).not.toHaveBeenCalled();
  });
  it("disables opening the selector without stock", () => {
    expect(renderToStaticMarkup(<ContractReleaseForm availableQuantity={0} />)).toMatch(/<button[^>]*disabled=""/);
  });
});
