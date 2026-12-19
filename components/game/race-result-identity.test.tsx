import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  buildRaceResultIdentityDirectory,
  type RaceResultRiderIdentity,
} from "@/lib/game/race-result-identity";
import {
  RaceResultRiderAvatar,
  RaceResultTeamJersey,
} from "./race-result-identity";

const identity: RaceResultRiderIdentity = {
  id: "rider-one",
  teamId: "historic-team",
  avatarProfileKey: "europe_west",
  avatarSeed: "-1000000000099",
  age: 31,
  teamPrimaryColor: "#123456",
  teamSecondaryColor: "#FAFAFA",
  teamJersey: {
    primaryColor: "#123456",
    secondaryColor: "#FAFAFA",
    accentColor: "#DDBB33",
    pattern: "diagonal",
    status: "sponsored",
    imagePath: "/images/sponsors/historic-team/jersey-classic.webp",
  },
};

describe("race result identity", () => {
  it("keeps the official appearance after a transfer and serializes only identity fields", () => {
    const current = { ...identity, teamId: "new-team", age: 32, teamJersey: { ...identity.teamJersey!, imagePath: "/images/sponsors/new-team/jersey-modern.webp" } };
    const locked = { ...identity, ratings: { sprint: 99 }, form: 28 };
    const directory = buildRaceResultIdentityDirectory({ riders: [locked], fallbackRiders: [current] });
    const serialized = JSON.stringify(directory);

    expect(Object.getPrototypeOf(directory)).toBe(Object.prototype);
    expect(JSON.parse(serialized)[identity.id]).toEqual(identity);
    expect(serialized).not.toContain('"ratings"');
    expect(serialized).not.toContain('"form"');
    expect(serialized).not.toContain("new-team");
  });

  it("uses the available startlist for historical riders without a locked appearance, and shares repeated kits", () => {
    const second = { ...identity, id: "rider-two", teamJersey: { ...identity.teamJersey! } };
    const directory = buildRaceResultIdentityDirectory({ riders: [identity], fallbackRiders: [second] });
    expect(Object.keys(directory)).toEqual(["rider-two", "rider-one"]);
    expect(directory[second.id].teamJersey).toBe(directory[identity.id].teamJersey);
  });

  it("renders the existing compact portrait without any portrait network request", () => {
    const markup = renderToStaticMarkup(<RaceResultRiderAvatar identity={identity} riderId={identity.id} riderName="Jean Martin" />);
    expect(markup).toContain('data-avatar-render-mode="compact"');
    expect(markup).toContain("Portrait de Jean Martin");
    expect(markup).not.toContain("<img");
    expect(markup).not.toContain("/api/");
  });

  it("does not give a different rider's face to an unknown historic identity", () => {
    const markup = renderToStaticMarkup(<RaceResultRiderAvatar identity={identity} riderId="missing-rider" riderName="Marie Dupont" />);
    expect(markup).toContain("Portrait indisponible : Marie Dupont");
    expect(markup).toContain(">MD</span>");
    expect(markup).not.toContain('data-avatar-render-mode="compact"');
  });

  it("reuses a lazy, static thumbnail without paid image transformation", () => {
    const markup = renderToStaticMarkup(<RaceResultTeamJersey identity={identity} teamName="Historic Team" />);
    expect(markup).toContain('src="/images/sponsor-mini/historic-team/jersey-classic.webp"');
    expect(markup).not.toContain("/images/sponsors/");
    expect(markup).toContain('loading="lazy"');
    expect(markup).toContain('decoding="async"');
    expect(markup).toContain('width="72"');
    expect(markup).toContain('height="90"');
    expect(markup).not.toContain("/_next/image");
    expect(markup).not.toContain("<svg");
  });

  it.each(["/api/jerseys/team-one", "https://example.com/jersey.webp", "//example.com/jersey.webp", "/images/../api/jersey.webp"])("does not request unapproved jersey source %s", (imagePath) => {
    const markup = renderToStaticMarkup(<RaceResultTeamJersey identity={{ ...identity, teamJersey: { ...identity.teamJersey!, imagePath } }} teamName="Historic Team" />);
    expect(markup).not.toContain("<img");
    expect(markup).toContain("<svg");
  });

  it.each(["classic", "bold", "modern"])("keeps the sponsor jersey revision for %s", (style) => {
    const file = `windmill-foods/jersey-${style}-v2.webp`;
    const teamJersey = { ...identity.teamJersey!, imagePath: `/images/sponsors/${file}?v=2` };
    const markup = renderToStaticMarkup(<RaceResultTeamJersey identity={{ ...identity, teamJersey }} teamName="Windmill Foods" />);
    expect(markup).toContain(`src="/images/sponsor-mini/${file}"`);
  });

  it("uses the same rider's registered kit only when the team still matches", () => {
    const missing = { ...identity, teamJersey: undefined };
    const palette = { ...identity, teamJersey: { ...identity.teamJersey!, imagePath: undefined } };
    const resolve = (rider: RaceResultRiderIdentity) => buildRaceResultIdentityDirectory({
      riders: [rider], fallbackRiders: [identity],
    })[rider.id].teamJersey;
    expect(resolve(missing)).toEqual(identity.teamJersey);
    expect(resolve(palette)).toEqual(identity.teamJersey);
    expect(resolve({ ...missing, teamId: "another-team" })).toBeUndefined();
    expect(resolve({ ...palette, teamJersey: { ...palette.teamJersey, pattern: "hoops" } })?.imagePath).toBeUndefined();
  });

  it("keeps the vector design for a team without a sponsor", () => {
    const teamJersey = { ...identity.teamJersey!, status: "amateur" as const, imagePath: undefined };
    const markup = renderToStaticMarkup(<RaceResultTeamJersey identity={{ ...identity, teamJersey }} teamName="Historic Team" />);
    expect(markup).not.toContain("<img");
    expect(markup).toContain('fill="#123456"');
    expect(markup).toContain('fill="#FAFAFA"');
  });

  it("keeps a frozen national team design instead of a current club shirt", () => {
    const national: RaceResultRiderIdentity = {
      ...identity,
      teamJersey: {
        primaryColor: "#112233", secondaryColor: "#FFFFFF", accentColor: "#EECC33", pattern: "solid", status: "national-team", countryCode: "MU",
        nationalDesign: { schemaVersion: 2, baseColor: "#112233", elements: [] },
      },
    };
    const markup = renderToStaticMarkup(<RaceResultTeamJersey identity={national} teamName="Maurice" />);
    expect(markup).toContain('data-federation-jersey-kind="national_team"');
    expect(markup).toContain('data-country-code="MU"');
    expect(markup).toContain('fill="#112233"');
    expect(markup).not.toContain("/images/sponsors");
  });
});
