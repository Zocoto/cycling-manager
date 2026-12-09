import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CollectorAlbumLeaderboard } from "./collector-album-leaderboard";

describe("CollectorAlbumLeaderboard", () => {
  it("explique le trophée de fin de saison et son départage sans modifier le classement reçu", () => {
    const leaderboard = {
      entries: [{ rank: 1, displayName: "Camille", pastedCount: 30, isViewer: true }],
      viewer: { rank: 1, displayName: "Camille", pastedCount: 30, isViewer: true },
    };
    const before = structuredClone(leaderboard);
    const markup = renderToStaticMarkup(<CollectorAlbumLeaderboard leaderboard={leaderboard} total={72} />);

    expect(markup).toContain("Le Collectionneur récompense en fin de saison");
    expect(markup).toContain("l’album de la saison précédente");
    expect(markup).toContain("Les doublons ne comptent pas");
    expect(markup).toContain("vignettes holographiques, puis or, puis argent, puis nom du DS");
    expect(markup).toContain("Camille");
    expect(markup).toContain('<strong>30</strong> / 72');
    expect(leaderboard).toEqual(before);
  });
});
