import { describe, expect, it } from "vitest";
import { loadRaceStaffEffects } from "./staff-race-effects";

type Admin = Parameters<typeof loadRaceStaffEffects>[0];
type Call = {
  table: string;
  ids: string[];
  columns: string;
  order: string[];
  range: [number, number];
  roles: string[];
};

function fixture(failingTable?: string) {
  const calls: Call[] = [];
  const teamIds = Array.from({ length: 205 }, (_, i) => `team-${i}`);
  const teamRegistrationCountries = Promise.resolve(teamIds.map((team_id) => ({
    team_id, registration_country_id: `country-${team_id}`,
  })));
  const contracts = teamIds.flatMap((team_id) => [
    { role: "mechanic", talent_code: "mechanic_frame_efficiency" },
    { role: "physiotherapist", talent_code: "physio_injury_prevention" },
    { role: "physiotherapist", talent_code: "other" },
  ].map(({ role, talent_code }) => ({
    id: `${team_id}-${talent_code}`, team_id,
    staff_members: {
      id: `member-${team_id}-${talent_code}`, country_id: `country-${team_id}`, role, level: 3,
      staff_member_talents: [{ talent_code }],
    },
  })));
  const admin = {
    from(table: string) {
      const call: Call = { table, ids: [], columns: "", order: [], range: [0, 0], roles: [] };
      calls.push(call);
      const builder = {
        eq: () => builder,
        select(columns: string) { call.columns = columns; return builder; },
        in(key: string, ids: string[]) {
          if (key === "staff_members.role") call.roles = ids;
          else call.ids = ids;
          return builder;
        },
        order(column: string) { call.order.push(column); return builder; },
        range(from: number, to: number) { call.range = [from, to]; return builder; },
        async returns() {
          if (table === failingTable && call.ids.length < 80) {
            return { data: null, error: { message: "Bad Request" } };
          }
          const rows = table === "staff_contracts"
            ? contracts.filter((row) => call.ids.includes(row.team_id))
            : table === "staff_rider_assignments"
              ? call.ids.flatMap((staff_contract_id) =>
                  Array.from({ length: 14 }, (_, i) => ({ staff_contract_id, rider_id: `${staff_contract_id}-${i}` })))
              : [];
          return { data: rows.slice(call.range[0], call.range[1] + 1), error: null };
        },
      };
      return builder;
    },
  } as unknown as Admin;
  return {
    calls,
    run: () => loadRaceStaffEffects(admin, {
      teamIds, teamRegistrationCountries,
      riderIds: teamIds.map((team) => `${team}-physio_injury_prevention-13`),
    }),
  };
}

describe("staff effects on large start lists", () => {
  it("uses a bounded joined request, keeps the full roster and paginates physiotherapists", async () => {
    const { run, calls } = fixture();
    const effects = await run();
    expect(effects.byTeamId.size).toBe(205);
    expect(effects.byTeamId.get("team-204")?.frameEfficiencyPercentage).toBeCloseTo(13.2);
    expect(effects.injuryPreventionByRiderId.size).toBe(205);
    expect(effects.injuryPreventionByRiderId.get("team-79-physio_injury_prevention-13")).toBeCloseTo(9.9);
    expect(calls.every((call) => call.ids.length <= 80 && call.order.length > 0)).toBe(true);
    expect(calls.some(({ table }) => ["staff_members", "staff_member_talents", "team_seasons"].includes(table))).toBe(false);
    const contractCalls = calls.filter(({ table }) => table === "staff_contracts");
    expect(contractCalls.map(({ ids }) => ids.length)).toEqual([80, 80, 45]);
    expect(contractCalls[0].columns).toContain("staff_members!inner");
    expect(contractCalls[0].columns).toContain("staff_member_talents(talent_code)");
    expect(contractCalls[0].roles).toEqual(["mechanic", "physiotherapist"]);
    const assignments = calls.filter(({ table }) => table === "staff_rider_assignments");
    expect(assignments.some(({ range }) => range[0] === 1000)).toBe(true);
    expect(assignments.every(({ ids }) => ids.every((id) => id.endsWith("physio_injury_prevention")))).toBe(true);
  });

  it.each(["staff_contracts", "staff_rider_assignments", "country_adjacencies"])(
    "rejects a partial response from %s before applying bonuses", async (table) => {
      await expect(fixture(table).run()).rejects.toThrow("Bad Request");
    },
  );
});
