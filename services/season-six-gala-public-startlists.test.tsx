import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SeasonSixGalaPublicStartlists } from "@/components/game/season-six-gala-public-startlists";
import { SPONSORS } from "@/data/sponsors";
import { GALA_S6_COURSES, SEASON_SIX_GALA } from "@/lib/game/season-six-gala";
import { parseSeasonSixGalaPublicStartlistsPayload } from "@/lib/game/season-six-gala-public-startlists";
import { getSeasonSixGalaPublicStartlists } from "./season-six-gala-public-startlists";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const sponsor = SPONSORS.find(candidate => candidate.jerseys.length >= 2)!;
function team(index: number) {
  return {
    teamId: id(index + 1), name: "Ancien nom", futureName: "Équipe S7", identityReady: true,
    sponsorCatalogKey: sponsor.id as string | null, jerseyId: sponsor.jerseys[1].id, jerseyStyle: sponsor.jerseys[0].style,
    amateurJersey: { pattern: "diagonal", primaryColor: "#aabbcc", secondaryColor: "#ffffff", accentColor: "#567123" },
    riders: Array.from({ length: 8 }, (_, position) => ({
      riderId: id(1000 + index * 8 + position), firstName: "Jean", lastName: "Dupont", position: position + 1,
      mountain: 99,
    })),
    budget: 12345,
  };
}
function fixture() {
  return {
    editionId: id(2000), sourceSeason: 6, targetGameYear: 7, closesAt: SEASON_SIX_GALA.registrationClosesAt,
    courses: GALA_S6_COURSES.map((course, index) => ({
      eventKey: String(course.id), program: course.program, teams: index < 2 ? [team(0)] : [],
    })),
  };
}
function mockClient(data: unknown, error: null | string = null) {
  const abortSignal = vi.fn().mockResolvedValue({ data, error });
  const rpc = vi.fn(() => ({ abortSignal }));
  return { client: { rpc } as unknown as Parameters<typeof getSeasonSixGalaPublicStartlists>[0], rpc, abortSignal };
}

describe("Gala S6 · compositions publiques", () => {
  it("utilise un seul appel authentifié et projette la miniature S7 sans exposer de données privées", async () => {
    const { client, rpc, abortSignal } = mockClient(fixture());
    const data = await getSeasonSixGalaPublicStartlists(client);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("get_season_six_gala_startlists");
    expect(abortSignal).toHaveBeenCalledExactlyOnceWith(expect.any(AbortSignal));
    const first = data.courses[0].teams[0];
    const imagePath = sponsor.jerseys[1].imagePath.split("?")[0].replace("/sponsors/", "/sponsor-mini/");
    expect(first.jersey).toEqual({ kind: "sponsor", imagePath });
    expect(first.jersey).toBe(data.courses[1].teams[0].jersey);
    expect(first.futureName).toBe("Équipe S7");
    expect(JSON.stringify(data)).not.toMatch(/budget|mountain|sponsorCatalogKey|jerseyId/);
    const html = renderToStaticMarkup(<SeasonSixGalaPublicStartlists startlists={data} />);
    expect(html.match(/<details/g)).toHaveLength(6);
    expect(html).toContain("1 équipe inscrite");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("Dupont");
  });
  it("conserve un style sponsor valide si la référence manque, ou les couleurs amateur", async () => {
    const raw = fixture();
    raw.courses[0].teams[0].jerseyId = "unknown";
    const amateur = team(1);
    amateur.sponsorCatalogKey = null;
    amateur.riders.pop();
    raw.courses[0].teams.push(amateur);
    const data = await getSeasonSixGalaPublicStartlists(mockClient(raw).client);
    expect(data.courses[0].teams[0].jersey).toMatchObject({
      kind: "sponsor", imagePath: sponsor.jerseys[0].imagePath.split("?")[0].replace("/sponsors/", "/sponsor-mini/"),
    });
    expect(data.courses[0].teams[1].jersey).toMatchObject({
      kind: "amateur", jersey: { pattern: "diagonal", primaryColor: "#AABBCC" },
    });
  });
  it("accepte les 44 équipes sur les six courses sans tronquer les 1 056 engagements", async () => {
    const data = fixture();
    data.courses.forEach(c => { c.teams = Array.from({ length: 22 }, (_, i) => team(i + (c.program === "pro-tour" ? 0 : 22))); });
    const parsed = await getSeasonSixGalaPublicStartlists(mockClient(data).client);
    expect(parsed.courses.flatMap(course => course.teams.flatMap(item => item.riders))).toHaveLength(1056);
  });
  it("affiche 24 équipes différentes en Continental si chacune des trois courses en compte 22", async () => {
    const raw = fixture();
    raw.courses.filter(c => c.program === "continental").forEach((course, index) => {
      course.teams = [...Array.from({ length: 21 }, (_, i) => team(i + 1)), team(22 + index)];
    });
    const parsed = await getSeasonSixGalaPublicStartlists(mockClient(raw).client);
    const conti = parsed.courses.filter(c => c.program === "continental");
    expect(conti.map(c => c.teams.length)).toEqual([22, 22, 22]);
    expect(new Set(conti.flatMap(c => c.teams.map(t => t.teamId))).size).toBe(24);
  });
  it.each(["S5", "S6 jersey", "wrong key", "missing", "double entry", "duplicate rider", "wrong order", "two programs", "two teams", "capacity", "partial"])("refuse les incohérences · %s", issue => {
    const raw = fixture();
    const [first, second] = raw.courses;
    if (issue === "S5") raw.sourceSeason = 5;
    if (issue === "S6 jersey") raw.targetGameYear = 6;
    if (issue === "wrong key") first.eventKey = "pt-liege";
    if (issue === "missing") raw.courses.pop();
    if (issue === "double entry") first.teams.push(team(0));
    if (issue === "duplicate rider") first.teams[0].riders[1].riderId = first.teams[0].riders[0].riderId;
    if (issue === "wrong order") first.teams[0].riders.reverse();
    if (issue === "two programs") raw.courses[3].teams.push(team(0));
    if (issue === "two teams") second.teams[0].teamId = id(999);
    if (issue === "capacity") {
      first.teams = Array.from({ length: 23 }, (_, i) => team(i));
    }
    if (issue === "partial") first.teams[0].riders.splice(6);
    expect(parseSeasonSixGalaPublicStartlistsPayload(raw)).toBeNull();
  });
  it("distingue une panne d’un programme vide", async () => {
    await expect(getSeasonSixGalaPublicStartlists(mockClient(fixture(), "unavailable").client)).rejects.toThrow();
    const html = renderToStaticMarkup(<SeasonSixGalaPublicStartlists startlists={null} />);
    expect(html).toContain("Réessayer");
    expect(html).not.toContain("0 équipes");
  });
});
