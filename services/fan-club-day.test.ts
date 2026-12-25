import { describe, expect, it, vi } from "vitest";
import { prepareFanClubDay, refreshDailyFanClubs, type FanClubDailyFacts } from "./fan-club-day";
import { calculateFanClubRiderPopularity } from "@/lib/game/fan-club-popularity";

vi.mock("server-only", () => ({}));

const facts: FanClubDailyFacts = {
  season: 6, day: 12, legacy: 0, headquarters: 3, specialization: "loyalty_program",
  homeLevel: 0, homeSpecialization: null, community: 3, mediaFans: 75, mediaFervor: 1,
  riders: [{id:"A", national:true, media:18, startYear:5, careerYears:[4,5,6]}],
  events: [
    ["A", 4, 20, "race_result", 1, 2, false, false],
    ["B", 5, 6, "race_result", 1, 1, true, true],
    ["A", 6, 11, "stage_result", 1, 3, true, false],
    ["A", 6, 12, "breakaway", null, 2, true, false],
  ],
};

describe("bilan commun du Fan Club", () => {
  it("sépare le palmarès de l’équipe des résultats individuels, même après un transfert", () => {
    const day = prepareFanClubDay(facts);
    const detail = calculateFanClubRiderPopularity({...day.riders[0],name:"A",role:"",initials:"",country:""});
    const report = day.audience();
    expect(report.breakdown.recentResults).toBe(900 + Math.round(300*Math.sqrt(3)*1.03));
    expect(report.breakdown.riders).toBe(Math.round(3*detail.popularity**1.35) + detail.prestige!.supporters);
    expect(detail.prestige?.points).toBe(31);
    expect(report.supporterCount).toBe(Object.values(report.breakdown).reduce((a,b)=>a+b,0));
    expect(day.effects.carCapacityBonusPercentage).toBeGreaterThan(0);
    const next = prepareFanClubDay({...facts, season:7,day:1,mediaFervor:0,riders:[]}).audience();
    expect(next.fervor).toBe(30);
    expect(next.breakdown.mediaInterventionBonus).toBe(75);
    expect(next.breakdown.recentResults).toBe(900 + Math.round(300*Math.sqrt(3)));
  });

  it("permet à un nouveau club de rejoindre un ancien à performances égales", () => {
    const events = Array.from({length: 8}, (_,index) => Array.from({length:150}, () =>
      ["A",index+1,1,"race_result",1,1,true,false] as FanClubDailyFacts["events"][number])).flat();
    const historic = prepareFanClubDay({...facts,season:8,events,legacy:40000}).audience();
    expect(historic.breakdown.reputation).toBe(0);
    expect(prepareFanClubDay({...facts,season:8,events}).audience()).toEqual(historic);
  });

  it("traite un club sans visite, reprend après une erreur et ne republie pas le même jour", async () => {
    const targets = [{team_id:"a"},{team_id:"b"}];
    const rpc = vi.fn(async (method:string, params?:Record<string,unknown>) => {
      if(method === "fan_club_teams_due") return {data:targets};
      if(method === "get_fan_club_daily_facts") return params?.p_team_id === "a"
        ? {error:{message:"indisponible"}} : {data:facts};
      return {data:true};
    });
    const error = vi.spyOn(console,"error").mockImplementation(()=>{});
    try {
      expect(await refreshDailyFanClubs({rpc} as never)).toEqual({published:1,failed:1});
      expect(rpc).toHaveBeenCalledWith("publish_fan_club_audience", expect.objectContaining({
        p_team_id:"b",p_supporters:prepareFanClubDay(facts).audience().supporterCount,p_day:12,p_media_total:75,
      }));
      targets.length=0;
      expect(await refreshDailyFanClubs({rpc} as never)).toEqual({published:0, failed:0});
      expect(rpc.mock.calls.filter(([name])=>name==="publish_fan_club_audience")).toHaveLength(1);
    } finally {error.mockRestore();}
  });
});
