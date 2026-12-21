import { afterEach, describe, expect, it, vi } from "vitest";

import { panRaceViewport } from "./use-race-camera";

describe("race camera framing", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("frames the first sprint train immediately without calling browser scrolling APIs", () => {
    const matchMedia = vi.fn();
    vi.stubGlobal("window", { matchMedia });
    const region = { scrollLeft: 0, scrollTo: vi.fn() };

    panRaceViewport(region as unknown as HTMLElement, -327.5, false);

    expect(region.scrollLeft).toBe(-327.5);
    expect(region.scrollTo).not.toHaveBeenCalled();
    expect(matchMedia).not.toHaveBeenCalled();
  });

  it("pans smoothly between phases when supported and motion is allowed", () => {
    const matchMedia = vi.fn(() => ({ matches: false }));
    vi.stubGlobal("window", { matchMedia });
    const region = { scrollLeft: -320, scrollTo: vi.fn() };

    panRaceViewport(region as unknown as HTMLElement, -111, true);

    expect(matchMedia).toHaveBeenCalledWith("(prefers-reduced-motion: reduce)");
    expect(region.scrollTo).toHaveBeenCalledWith({ left: -111, behavior: "smooth" });
    expect(region.scrollLeft).toBe(-320);
  });

  it.each([
    ["reduced motion", () => ({ matches: true })],
    ["matchMedia missing", undefined],
    ["matchMedia throwing", () => { throw new Error("Media queries unavailable"); }],
  ] as const)("uses the direct offset with %s", (_, matchMedia) => {
    vi.stubGlobal("window", { matchMedia });
    const region = { scrollLeft: -320, scrollTo: vi.fn() };

    panRaceViewport(region as unknown as HTMLElement, -90, true);

    expect(region.scrollLeft).toBe(-90);
    expect(region.scrollTo).not.toHaveBeenCalled();
  });

  it.each([
    ["missing", undefined],
    ["rejecting scroll options", () => { throw new TypeError("Unsupported scroll behavior"); }],
  ] as const)("keeps following the race with scrollTo %s", (_, scrollTo) => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    const region = { scrollLeft: -90, scrollTo };

    panRaceViewport(region as unknown as HTMLElement, -50, true);

    expect(region.scrollLeft).toBe(-50);
  });
});
