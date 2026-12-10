import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks=vi.hoisted(()=>({calendar:vi.fn(),due:vi.fn(),incomplete:vi.fn(),settle:vi.fn(),rpc:vi.fn(),from:vi.fn()}));
vi.mock("@/lib/supabase/admin",()=>({createSupabaseAdminClient:()=>({rpc:mocks.rpc,from:mocks.from})}));
vi.mock("./race-calendar",()=>({getActiveSeasonRaceCalendar:mocks.calendar,getDueRaceJobEditionIds:mocks.due}));
vi.mock("./race-results",()=>({loadIncompleteCompletedEditionIds:mocks.incomplete,settleFinishedRaceResults:mocks.settle}));
import { settleDueStandardRaceResults } from "./race-settlement-runner";
beforeEach(()=>{vi.resetAllMocks();mocks.incomplete.mockResolvedValue(new Set());});
describe("Nations Cup settlement allowlist",()=>{
  const now=new Date("2027-01-24T14:10:00Z");
  const nc=(engagedRiderCount=0,status="registration_closed")=>({id:"nc",name:"Nations Cup · Vallons",slug:"nations-cup-vallons",competitionType:"nations_cup",status,engagedRiderCount,
    stages:[{id:"stage-nc",stageNumber:1,status:status==="completed"?"completed":"planned",departureAt:"2027-01-24T14:00:00Z",distanceKm:55}]});

  it("checks federation prizes after the last empty heat cancellation commits, before returning an empty pack",async()=>{
    const order:string[]=[];
    mocks.calendar.mockResolvedValue({gameYear:6,editions:[nc()]});
    mocks.from.mockImplementation((table:string)=>{
      const query={update:()=>query,in:()=>query,select:()=>query,
        then:(resolve:(value:unknown)=>unknown)=>Promise.resolve({error:null}).then(resolve),
        returns:async()=>{await Promise.resolve();order.push(`committed:${table}`);return{data:[{id:"nc"}],error:null};}};
      return query;
    });
    mocks.rpc.mockImplementation((name:string)=>({abortSignal:async()=>{expect(name).toBe("settle_nations_cup_federation_prizes");order.push("prizes");return{error:null};}}));
    const result=await settleDueStandardRaceResults({now,raceEditionIds:["nc"]});
    expect(result).toMatchObject({cancelledUnviableEditions:1,targetedEditions:0});
    expect(order).toEqual(["committed:race_editions","prizes"]);
    expect(mocks.settle).not.toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("checks again after race settlement commits, closing the concurrent completion/cancellation gap",async()=>{
    const order:string[]=[];
    mocks.calendar.mockResolvedValue({gameYear:6,editions:[nc(1)]});
    mocks.from.mockImplementation(()=>{const query={select:()=>query,in:()=>query,returns:async()=>({data:[],error:null})};return query;});
    mocks.rpc.mockImplementation((name:string)=>name==="claim_race_editions_for_settlement"
      ? Promise.resolve({data:[{race_edition_id:"nc"}],error:null})
      : {abortSignal:async()=>{expect(name).toBe("settle_nations_cup_federation_prizes");order.push("prizes");return{error:null};}});
    mocks.settle.mockImplementation(async()=>{await Promise.resolve();order.push("settlement-committed");return{processedStages:1,completedEditions:1,failedEditions:0};});
    const result=await settleDueStandardRaceResults({now,raceEditionIds:["nc"]});
    expect(result.completedEditions).toBe(1);
    expect(order).toEqual(["prizes","settlement-committed","prizes"]);
    expect(mocks.calendar).toHaveBeenNthCalledWith(2, expect.anything(), now, expect.objectContaining({includeCurrentRaceForm:true,raceEditionIds:["nc"]}));
    expect(mocks.rpc.mock.calls.filter(([name])=>name==="settle_nations_cup_federation_prizes")).toHaveLength(2);
  });

  it("does not add federation prize RPCs to S5 completed heats",async()=>{
    mocks.calendar.mockResolvedValue({gameYear:5,editions:[nc(1,"completed")]});
    await settleDueStandardRaceResults({now,raceEditionIds:["nc"]});
    expect(mocks.rpc).not.toHaveBeenCalled();expect(mocks.from).not.toHaveBeenCalled();
  });
  it("never discovers or cancels an ordinary race supplied by a stray calendar result",async()=>{
    mocks.calendar.mockResolvedValue({editions:[{id:"ordinary",competitionType:"standard",engagedRiderCount:0,stages:[]}]});
    const result=await settleDueStandardRaceResults({raceEditionIds:["ordinary"]});
    expect(result.targetedEditions).toBe(0);expect(mocks.due).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();expect(mocks.from).not.toHaveBeenCalled();expect(mocks.settle).not.toHaveBeenCalled();
  });
  it("rejects a mixed slug/allowlist instead of silently broadening the query",async()=>{
    await expect(settleDueStandardRaceResults({raceSlug:"ordinary",raceEditionIds:["nc"]})).rejects.toThrow(/cannot be combined/);
    expect(mocks.calendar).not.toHaveBeenCalled();
  });
});
