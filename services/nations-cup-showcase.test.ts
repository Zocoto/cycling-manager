import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ createAdmin: vi.fn(), simulate: vi.fn(), settle: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: mocks.createAdmin }));
vi.mock("@/services/race-simulation-runner", () => ({ precomputeDueOfficialRaceSimulations: mocks.simulate }));
vi.mock("@/services/race-settlement-runner", () => ({ settleDueStandardRaceResults: mocks.settle }));
import { runNationsCupShowcase } from "./nations-cup-showcase";

const winterPre = new Date("2027-01-24T13:55:00Z");
function fixture(gameYear = 6, activeDay = true, count = 8) {
  const filters: Array<[string,string,unknown]> = [];
  const from = vi.fn((table: string) => {
    const query = {
      select: () => query,
      eq: (key: string,value: unknown) => { filters.push([table,key,value]); return query; },
      maybeSingle: async () => ({ data: activeDay ? { season_id:"s6", season:{game_year:gameYear,status:"active"} } : null, error:null }),
      limit: () => query,
      returns: async () => ({ data:Array.from({length:count},(_,i)=>({race_edition_id:`nc-${i}`})), error:null }),
    }; return query;
  });
  mocks.createAdmin.mockReturnValue({from});
  return {from,filters};
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.simulate.mockImplementation(async (_now, options) => ({ pack:options.packIndex+1,targetedEditions:1,loadedStages:1,deferredEditions:0 }));
  mocks.settle.mockImplementation(async options => ({ pack:options.packIndex+1,targetedEditions:1,completedEditions:1,failedEditions:0,deferredEditions:0 }));
});
describe("sparse Nations Cup dispatcher", () => {
  it("does no database work outside a valid Paris window or in the wrong DST variant", async () => {
    expect((await runNationsCupShowcase("summer-pre",winterPre)).skipped).toBe(true);
    expect((await runNationsCupShowcase("winter-pre",new Date("2027-01-24T12:55:00Z")))).toMatchObject({skipped:true});
    expect(mocks.createAdmin).not.toHaveBeenCalled();
  });
  it.each([[5,true],[8,true],[6,false]] as const)("does only one light lookup for a non-showcase date/season %s", async (year, activeDay) => {
    const f=fixture(year,activeDay);
    expect((await runNationsCupShowcase("winter-pre",winterPre)).skipped).toBe(true);
    expect(f.from.mock.calls).toEqual([["season_days"]]);
    expect(mocks.simulate).not.toHaveBeenCalled();
    expect(mocks.settle).not.toHaveBeenCalled();
  });
  it("runs three sequential bounded packs for exactly one discipline", async () => {
    const f=fixture();let active=0,maximum=0;
    mocks.simulate.mockImplementation(async (_now,options) => { active++;maximum=Math.max(maximum,active);await Promise.resolve();active--;return {pack:options.packIndex+1,targetedEditions:1,loadedStages:1,deferredEditions:0}; });
    expect(await runNationsCupShowcase("winter-pre",winterPre)).toMatchObject({skipped:false,kind:"simulation",slotKey:"nc-hills",editionCount:8});
    expect(f.filters).toEqual(expect.arrayContaining([["season_days","day_number",24],["season_days","calendar_date","2027-01-24"],["season_days","season.status","active"],["national_federation_nations_cup_heats","slot_key","nc-hills"]]));
    expect(mocks.simulate.mock.calls.map(([,options])=>options.packIndex)).toEqual([0,1,2]);
    expect(mocks.simulate.mock.calls.every(([,options])=>options.raceEditionIds.length===8&&options.packCount===3&&options.maxEditions===16)).toBe(true);
    expect(maximum).toBe(1);
  });
  it("reuses idempotent settlement at H+10 and its H+20 retry", async () => {
    fixture();await runNationsCupShowcase("winter-settle",new Date("2027-01-24T15:10:00Z"));
    await runNationsCupShowcase("winter-settle",new Date("2027-01-24T15:20:00Z"));
    expect(mocks.settle).toHaveBeenCalledTimes(6);
    expect(mocks.simulate).not.toHaveBeenCalled();
    expect(mocks.settle.mock.calls.every(([options])=>options.raceEditionIds.length===8)).toBe(true);
  });
  it("refuses oversized cohorts before any gameplay mutation", async () => {
    fixture(6,true,17);
    await expect(runNationsCupShowcase("winter-pre",winterPre)).rejects.toThrow(/too many heats/);
    expect(mocks.simulate).not.toHaveBeenCalled();expect(mocks.settle).not.toHaveBeenCalled();
  });
});
