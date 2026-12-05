import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { getAchievementTrophyDefinition, isAchievementTrophyKey } from "@/lib/game/achievement-trophies";
import { GALA_GOLD_TROPHY_KEYS, GALA_MEDAL_DEFINITIONS } from "@/lib/game/season-five-gala-awards";
import { GALA_S5_COURSES } from "@/lib/game/season-five-gala";
import {
  decodeCustomSportingDirectorAvatar,
  DEFAULT_SPORTING_DIRECTOR_AVATAR,
  encodeSportingDirectorAvatar,
  GALA_MC_AVATAR_OUTFIT_KEY,
} from "@/lib/sporting-director-avatar";
import { SportingDirectorAvatar } from "./sporting-director-avatar";

describe("Gala avatar and race medals", () => {
  it("round-trips the frame and the microphone in the shared avatar renderer", () => {
    const config = { ...DEFAULT_SPORTING_DIRECTOR_AVATAR, outfit: GALA_MC_AVATAR_OUTFIT_KEY, galaFrame: true } as const;
    const key = encodeSportingDirectorAvatar(config);
    expect(decodeCustomSportingDirectorAvatar(key)).toEqual(config);
    expect(decodeCustomSportingDirectorAvatar(`${key}.unknown`)).toBeNull();
    const markup = renderToStaticMarkup(<SportingDirectorAvatar avatarKey={`${key}~halloween~moon`} />);
    expect(markup).toContain('data-avatar-frame="gala-lights"');
    expect(markup).toContain("data-avatar-gala-microphone");
  });

  it("registers each medal separately with the official course name and Gala season", () => {
    expect(Object.keys(GALA_MEDAL_DEFINITIONS)).toHaveLength(18);
    expect(GALA_GOLD_TROPHY_KEYS).toHaveLength(6);
    for (const course of GALA_S5_COURSES) {
      for (const medal of ["gold", "silver", "bronze"]) {
        const key = `gala_s6_${course.id.replaceAll("-", "_")}_${medal}`;
        if (!isAchievementTrophyKey(key)) throw new Error(`Missing Gala medal: ${key}`);
        expect(getAchievementTrophyDefinition(key)).toMatchObject({ competitionName: course.name, seasonName: "Saison 6" });
      }
    }
  });
});
