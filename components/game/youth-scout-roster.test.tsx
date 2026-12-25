import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EMPTY_SCOUTING_SUPERVISION_STATUS, getScoutingSupervisionStatus } from "@/lib/game/scouting-supervision";
import { getYouthScoutingRepeatPlans } from "@/lib/game/youth-scouting-history";
import { YouthScoutRoster } from "./youth-scout-roster";

vi.mock("@/app/jeu/centre-de-formation/actions", () => ({ repeatYouthScoutingAction: vi.fn() }));

const scouts = [
  { contractId: "a", activeMissionId: null },
  { contractId: "b", activeMissionId: null },
  { contractId: "busy", activeMissionId: "current" },
  { contractId: "new", activeMissionId: null },
];
const trip = {
  status: "completed" as const, scoutContractId: "a", countryCode: "BE",
  countryName: "Belgique", countryId: "be", durationDays: 5, viewedAt: "2026-10-12",
};
const history = [
  { ...trip, status: "cancelled" as const, countryId: "es" },
  trip,
  { ...trip, countryId: "de", durationDays: 6 },
  { ...trip, scoutContractId: "b", countryId: "it", countryName: "Italie", countryCode: "IT", durationDays: 7 },
  { ...trip, scoutContractId: "busy" },
  { ...trip, scoutContractId: "former" },
];

function renderRoster(day: number, seasonLength: number) {
  const plans = getYouthScoutingRepeatPlans(scouts, history, day, seasonLength, EMPTY_SCOUTING_SUPERVISION_STATUS);
  return renderToStaticMarkup(<YouthScoutRoster cards={scouts.map(({ contractId, activeMissionId }) => ({
    contractId, name: "Scout", active: Boolean(activeMissionId), profile: <h3>Scout</h3>,
    current: activeMissionId ? {
      countryName: "Canada", countryCode: "CA", durationDays: 4, reportDay: day + 1, supervision: 10,
    } : undefined,
    plan: plans.get(contractId) ?? null,
  }))} />);
}

describe("Relance de scouting", () => {
  it("retrouve le dernier rapport par contrat, même archivé, et recalcule la supervision au retour", () => {
    const status = getScoutingSupervisionStatus([{ startsDayNumber: 1, endsDayNumber: 9, percentage: 20 }], 6);
    const plans = getYouthScoutingRepeatPlans(scouts, history, 6, 28, status);
    expect([...plans.keys()]).toEqual(["a", "b"]);
    expect(plans.get("a")).toMatchObject({
      mission: { scoutContractId: "a", countryId: "be", durationDays: 5 },
      reportDay: 10, supervision: 20, supervisionExpires: false,
    });
    expect(plans.get("b")).toMatchObject({ reportDay: 12, supervision: 0, supervisionExpires: true });
  });

  it("ne substitue pas un ancien séjour si la destination ou la durée ne sont plus valides", () => {
    const plans = getYouthScoutingRepeatPlans(scouts, [
      { ...trip, countryId: null }, { ...trip, scoutContractId: "b", durationDays: 2 }, ...history,
    ], 1, 35, EMPTY_SCOUTING_SUPERVISION_STATUS);
    expect(plans.size).toBe(0);
  });

  it("envoie les mêmes paramètres en individuel et en groupe et exclut les autres scouts", () => {
    const html = renderRoster(23, 35);
    const requests = Array.from(html.matchAll(/<button(?=[^>]*name="missions")[^>]*value="([^"]+)"/g), (match) =>
      JSON.parse(match[1].replaceAll("&quot;", '"')),
    );
    const first = { scoutContractId: "a", countryId: "be", durationDays: 5 };
    const second = { scoutContractId: "b", countryId: "it", durationDays: 7 };
    expect(requests).toEqual([[first], [second], [first, second]]);
    expect(html).toContain("Belgique");
    expect(html).toContain("Mission en cours");
    expect(html).toContain("Canada");
    expect(html).toContain("4 jours · Rapport J24");
    expect(html).toContain("7 jours · Rapport J29");
    expect(html).toContain("Renvoyer les 2 scouts");
  });

  it.each([28, 35])("respecte J%i inclus sans raccourcir les missions trop longues", (last) => {
    const html = renderRoster(last - 4, last);
    expect(html).toContain(`5 jours · Rapport J${last}`);
    expect(html).toContain("Durée trop longue");
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).not.toContain("Renvoyer les");
    expect(renderRoster(last - 3, last)).not.toContain("<form");
  });
});
