import { describe, expect, it } from "vitest";
import { getNationsCupShowcaseWindow, isNationsCupShowcaseSeason, normalizeNationsCupEditionScope } from "./nations-cup-schedule";

describe("Nations Cup hourly showcase", () => {
  it("uses Paris-local windows in winter and summer", () => {
    expect(getNationsCupShowcaseWindow("winter-pre", new Date("2027-01-24T13:55:00Z"))).toEqual({ kind: "simulation", slotKey: "nc-hills", parisDate: "2027-01-24" });
    expect(getNationsCupShowcaseWindow("summer-pre", new Date("2027-07-24T12:55:00Z"))).toEqual({ kind: "simulation", slotKey: "nc-hills", parisDate: "2027-07-24" });
    expect(getNationsCupShowcaseWindow("winter-settle", new Date("2027-01-24T15:20:00Z"))?.slotKey).toBe("nc-sprint");
    expect(getNationsCupShowcaseWindow("summer-settle", new Date("2027-07-24T15:10:00Z"))?.slotKey).toBe("nc-cobbles");
  });
  it("leaves native 14/18 h jobs and inactive variants untouched", () => {
    expect(getNationsCupShowcaseWindow("summer-pre", new Date("2027-01-24T13:55:00Z"))).toBeNull();
    expect(getNationsCupShowcaseWindow("winter-pre", new Date("2027-01-24T12:55:00Z"))).toBeNull();
    expect(getNationsCupShowcaseWindow("winter-pre", new Date("2027-01-24T16:55:00Z"))).toBeNull();
    expect(getNationsCupShowcaseWindow("winter-settle", new Date("2027-01-24T14:15:00Z"))).toBeNull();
  });
  it("excludes old seasons and the two Olympic events", () => {
    expect([5,6,7,8,9].map(isNationsCupShowcaseSeason)).toEqual([false,true,true,false,true]);
  });
  it("bounds, deduplicates and preserves explicit empty scopes", () => {
    expect(normalizeNationsCupEditionScope(undefined)).toBeUndefined();
    expect(normalizeNationsCupEditionScope([])).toEqual([]);
    expect(normalizeNationsCupEditionScope(["a","a","b"])).toEqual(["a","b"]);
    expect(() => normalizeNationsCupEditionScope(Array.from({length:17},(_,i)=>String(i)))).toThrow(/bounded limit/);
  });
});
