import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SportingDirectorAvatar } from "@/components/game/sporting-director-avatar";
import { CHRISTMAS_AVATAR_ITEMS, composeChristmasAvatarKey } from "@/lib/game/christmas-avatar";
import {
  AMBULANCIER_AVATAR_OUTFIT_KEY,
  ASSIDU_AVATAR_GLASSES_KEY,
  DEFAULT_SPORTING_DIRECTOR_AVATAR,
  EL_PRESIDENTE_AVATAR_OUTFIT_KEY,
  EMERGENCY_DOCTOR_AVATAR_OUTFIT_KEY,
  decodeCustomSportingDirectorAvatar,
  encodeSportingDirectorAvatar,
  getNationalFlagAvatarBackground,
  HIDDEN_SWITCHBACK_AVATAR_GLASSES_KEY,
  INVETERATE_PLAYER_AVATAR_OUTFIT_KEY,
  NIGHT_AUCTION_AVATAR_CHEEK_KEY,
  PATRON_HAT_AVATAR_OUTFIT_KEY,
  SPONSOR_AMBASSADOR_AVATAR_OUTFIT_KEY,
} from "@/lib/sporting-director-avatar";

describe("SportingDirectorAvatar", () => {
  it.each(CHRISTMAS_AVATAR_ITEMS.filter(item => item.slot === "tenue"))(
    "keeps the beard above $id and below face accessories",
    ({ id }) => {
      const base = encodeSportingDirectorAvatar({ ...DEFAULT_SPORTING_DIRECTOR_AVATAR, facialHair: "full" });
      const avatarKey = composeChristmasAvatarKey(base, [id, "cache-cou-renne", "lunettes-givre"]);
      const html = renderToStaticMarkup(<SportingDirectorAvatar avatarKey={avatarKey} size="chat" />);
      const layers = html.split('data-avatar-facial-hair="full"');
      expect(layers).toHaveLength(2);
      expect(layers[0]).toContain(`data-christmas-art="${id}"`);
      expect(layers[1]).not.toContain(`data-christmas-art="${id}"`);
      expect(layers[1]).toContain('data-christmas-art="cache-cou-renne"');
      expect(layers[1]).toContain('data-christmas-art="lunettes-givre"');
    },
  );

  it.each(["vlad", "vampire", "headless"])("draws the short beard once over career and %s outfits", (art) => {
    const key = encodeSportingDirectorAvatar({
      ...DEFAULT_SPORTING_DIRECTOR_AVATAR, outfit: "career-shopkeeper", facialHair: "short",
    });
    const html = renderToStaticMarkup(<SportingDirectorAvatar avatarKey={`${key}~halloween~${art}`} size="hero" />);
    const layers = html.split('data-avatar-facial-hair="short"');
    expect(layers).toHaveLength(2);
    expect(layers[0]).toContain('data-avatar-career-outfit="shopkeeper"');
    expect(layers[0]).toContain(`data-halloween-outfit="${art}"`);
    expect(layers[1]).toContain(`data-halloween-avatar="${art}"`);
  });

  it("keeps a clean-shaven portrait clean-shaven when dressed", () => {
    const base = encodeSportingDirectorAvatar({ ...DEFAULT_SPORTING_DIRECTOR_AVATAR, facialHair: "none" });
    const html = renderToStaticMarkup(<SportingDirectorAvatar avatarKey={composeChristmasAvatarKey(base, ["tenue-lutin"])} />);
    expect(html).toContain('data-christmas-art="tenue-lutin"');
    expect(html).not.toContain("data-avatar-facial-hair");
  });

  it("renders a saved national flag behind the existing portrait and accessories", () => {
    const background = getNationalFlagAvatarBackground("WS");
    expect(background).toBe("flag-ws");
    expect(getNationalFlagAvatarBackground("../ws")).toBeNull();
    const key = encodeSportingDirectorAvatar({ ...DEFAULT_SPORTING_DIRECTOR_AVATAR, background: background! });
    expect(decodeCustomSportingDirectorAvatar(key)?.background).toBe("flag-ws");
    expect(decodeCustomSportingDirectorAvatar(key.replace("flag-ws", "flag-zzz"))).toBeNull();

    const html = renderToStaticMarkup(<SportingDirectorAvatar avatarKey={`${key}~halloween~cap`} frameKey="alpha_tester" size="chat" />);
    expect(html).toContain('data-avatar-national-flag="ws"');
    expect(html).toContain('href="/images/flags/4x3/ws.svg"');
    expect(html.indexOf('data-avatar-national-flag="ws"')).toBeLessThan(html.indexOf("data-avatar-hair-back"));
    expect(html).toContain('data-avatar-frame="alpha_tester"');
    expect(html).toContain('data-halloween-avatar="cap"');
  });

  it("keeps a Swiss flag and an equipped Halloween background from stacking", () => {
    const key = encodeSportingDirectorAvatar({ ...DEFAULT_SPORTING_DIRECTOR_AVATAR, background: "flag-ch" });
    const flag = renderToStaticMarkup(<SportingDirectorAvatar avatarKey={key} size="hero" />);
    const moon = renderToStaticMarkup(<SportingDirectorAvatar avatarKey={`${key}~halloween~moon`} />);
    expect(flag).toContain('data-avatar-national-flag="ch"');
    expect(moon).toContain('data-halloween-art="moon"');
    expect(moon).not.toContain("data-avatar-national-flag");
  });

  it("gives the dashboard a large responsive portrait without changing other avatar sizes", () => {
    const dashboard = renderToStaticMarkup(
      <SportingDirectorAvatar
        avatarKey="director_m_01"
        size="dashboard"
        frameKey="alpha_tester"
        label="Avatar du bureau"
      />,
    );
    const standard = renderToStaticMarkup(
      <SportingDirectorAvatar avatarKey="director_m_01" />,
    );
    expect(dashboard).toContain("h-24 w-24 sm:h-32 sm:w-32");
    expect(dashboard).toContain('data-avatar-frame="alpha_tester"');
    expect(dashboard).toContain('aria-label="Avatar du bureau"');
    expect(standard).toContain("h-16 w-16");
    expect(standard).not.toContain("sm:h-32");
  });

  it("renders the subtle Alphatesteur frame only when it is activated", () => {
    const framed = renderToStaticMarkup(
      <SportingDirectorAvatar
        avatarKey="director_m_01"
        frameKey="alpha_tester"
        label="Avatar Alphatesteur"
      />
    );
    const plain = renderToStaticMarkup(
      <SportingDirectorAvatar avatarKey="director_m_01" />
    );

    expect(framed).toContain('data-avatar-frame="alpha_tester"');
    expect(framed).toContain("conic-gradient");
    expect(plain).not.toContain("data-avatar-frame");
    expect(plain).not.toContain("conic-gradient");
  });

  it("renders the Premier de la classe glasses unlocked by Assidu", () => {
    const avatarKey = encodeSportingDirectorAvatar({
      ...DEFAULT_SPORTING_DIRECTOR_AVATAR,
      glasses: ASSIDU_AVATAR_GLASSES_KEY,
    });
    const markup = renderToStaticMarkup(
      <SportingDirectorAvatar avatarKey={avatarKey} label="Avatar Assidu" />,
    );

    expect(markup).toContain('data-avatar-accessory="assidu-glasses"');
    expect(markup).toContain("#D7A928");
  });

  it("renders the spy glasses unlocked by the hidden switchback", () => {
    const avatarKey = encodeSportingDirectorAvatar({
      ...DEFAULT_SPORTING_DIRECTOR_AVATAR,
      glasses: HIDDEN_SWITCHBACK_AVATAR_GLASSES_KEY,
    });
    const markup = renderToStaticMarkup(
      <SportingDirectorAvatar avatarKey={avatarKey} label="Avatar espion" />,
    );

    expect(markup).toContain('data-avatar-accessory="spy-glasses"');
    expect(markup).toContain("#8057B5");
  });

  it("renders the Maillot d’Or unlocked by a perfect sponsor season", () => {
    const avatarKey = encodeSportingDirectorAvatar({
      ...DEFAULT_SPORTING_DIRECTOR_AVATAR,
      outfit: SPONSOR_AMBASSADOR_AVATAR_OUTFIT_KEY,
    });
    const markup = renderToStaticMarkup(
      <SportingDirectorAvatar avatarKey={avatarKey} label="Avatar ambassadeur" />,
    );

    expect(markup).toContain('data-avatar-outfit="sponsor-ambassador"');
    expect(markup).toContain("#D6AE3B");
  });

  it("renders the Don fedora unlocked by 25 referrals", () => {
    const avatarKey = encodeSportingDirectorAvatar({
      ...DEFAULT_SPORTING_DIRECTOR_AVATAR,
      outfit: PATRON_HAT_AVATAR_OUTFIT_KEY,
    });
    const markup = renderToStaticMarkup(
      <SportingDirectorAvatar avatarKey={avatarKey} label="Avatar du Don" />,
    );

    expect(markup).toContain('data-avatar-headwear="patron-fedora"');
    expect(markup).toContain("#8F1730");
  });

  it("renders the nurse cap unlocked by the Ambulancier trophy", () => {
    const avatarKey = encodeSportingDirectorAvatar({
      ...DEFAULT_SPORTING_DIRECTOR_AVATAR,
      outfit: AMBULANCIER_AVATAR_OUTFIT_KEY,
    });
    const markup = renderToStaticMarkup(
      <SportingDirectorAvatar avatarKey={avatarKey} label="Avatar ambulancier" />,
    );

    expect(markup).toContain('data-avatar-headwear="nurse-cap"');
    expect(markup).toContain('data-avatar-outfit="medical-nurse"');
  });

  it("renders the doctor coat and stethoscope unlocked by the emergency trophy", () => {
    const avatarKey = encodeSportingDirectorAvatar({
      ...DEFAULT_SPORTING_DIRECTOR_AVATAR,
      outfit: EMERGENCY_DOCTOR_AVATAR_OUTFIT_KEY,
    });
    const markup = renderToStaticMarkup(
      <SportingDirectorAvatar avatarKey={avatarKey} label="Avatar urgentiste" />,
    );

    expect(markup).toContain('data-avatar-outfit="emergency-doctor"');
    expect(markup).toContain("#B62F46");
  });

  it("renders poker-chip stacks over the bust for the inveterate player", () => {
    const avatarKey = encodeSportingDirectorAvatar({
      ...DEFAULT_SPORTING_DIRECTOR_AVATAR,
      outfit: INVETERATE_PLAYER_AVATAR_OUTFIT_KEY,
    });
    const markup = renderToStaticMarkup(
      <SportingDirectorAvatar avatarKey={avatarKey} label="Avatar joueur" />,
    );

    expect(markup).toContain('data-avatar-outfit="poker-chips"');
    expect(markup).toContain("#D7A928");
  });

  it("renders the official sash unlocked by a federation presidency", () => {
    const avatarKey = encodeSportingDirectorAvatar({
      ...DEFAULT_SPORTING_DIRECTOR_AVATAR,
      outfit: EL_PRESIDENTE_AVATAR_OUTFIT_KEY,
    });
    const markup = renderToStaticMarkup(
      <SportingDirectorAvatar
        avatarKey={avatarKey}
        label="Avatar El Presidente"
      />,
    );

    expect(markup).toContain('data-avatar-outfit="el-presidente"');
    expect(markup).toContain("#D7A928");
    expect(markup).toContain("#176951");
  });

  it("renders the Cernes skin unlocked by a night auction", () => {
    const avatarKey = encodeSportingDirectorAvatar({
      ...DEFAULT_SPORTING_DIRECTOR_AVATAR,
      cheekStyle: NIGHT_AUCTION_AVATAR_CHEEK_KEY,
    });
    const markup = renderToStaticMarkup(
      <SportingDirectorAvatar avatarKey={avatarKey} label="Avatar noctambule" />,
    );

    expect(markup).toContain('data-avatar-skin="dark-circles"');
    expect(markup).toContain("#555B78");
  });

  it.each(["pixie", "undercut", "lob", "curtain", "twists", "locs", "double-buns"] as const)(
    "renders the new hairstyle %s",
    (hairStyle) => {
      const avatarKey = encodeSportingDirectorAvatar({
        ...DEFAULT_SPORTING_DIRECTOR_AVATAR,
        hairStyle,
      });
      const markup = renderToStaticMarkup(
        <SportingDirectorAvatar avatarKey={avatarKey} label={hairStyle} />,
      );

      expect(markup).toContain(`data-avatar-hair-front="${hairStyle}"`);
    },
  );

  it("offers a larger chat portrait without changing compact avatars", () => {
    const chat = renderToStaticMarkup(
      <SportingDirectorAvatar size="chat" label="Avatar du chat" />,
    );
    const compact = renderToStaticMarkup(
      <SportingDirectorAvatar size="small" label="Avatar compact" />,
    );

    expect(chat).toContain("h-12 w-12 sm:h-14 sm:w-14");
    expect(compact).toContain("h-10 w-10");
  });
});
