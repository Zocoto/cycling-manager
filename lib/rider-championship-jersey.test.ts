import { describe, expect, it } from "vitest";
import { FREE_AGENT_RIDER_JERSEY } from "./rider-jersey";
import { resolveRiderChampionshipJersey } from "./rider-championship-jersey";

describe("maillot distinctif prioritaire", () => {
  const nationalTitle = { countryCode: "NE", championshipType: "road" as const };
  it("reprend la tenue nationale habituelle et garde le maillot de club en l’absence de titre", () => {
    expect(resolveRiderChampionshipJersey({ fallbackJersey: FREE_AGENT_RIDER_JERSEY, nationalTitle })).toMatchObject({ status: "national-champion", countryCode: "NE" });
    expect(resolveRiderChampionshipJersey({ fallbackJersey: FREE_AGENT_RIDER_JERSEY })).toBe(FREE_AGENT_RIDER_JERSEY);
  });
  it("conserve la priorité Jeux, monde, continent et national sans réutiliser l’image du titre inférieur", () => {
    const titles = {
      fallbackJersey: FREE_AGENT_RIDER_JERSEY,
      nationalTitle,
      continentalTitle: { continentCode: "africa" as const, championshipType: "road" as const },
      worldTitle: { championshipType: "road" as const },
      quadrennialTitle: { championshipType: "road" as const },
    };
    expect(resolveRiderChampionshipJersey(titles).status).toBe("quadrennial-champion");
    const world = resolveRiderChampionshipJersey({ ...titles, quadrennialTitle: null });
    expect(world.status).toBe("world-champion");
    expect(world.imagePath).toBeUndefined();
    const continental = resolveRiderChampionshipJersey({ ...titles, quadrennialTitle: null, worldTitle: null });
    expect(continental.status).toBe("continental-champion");
    expect(continental.imagePath).toBeUndefined();
  });
});
