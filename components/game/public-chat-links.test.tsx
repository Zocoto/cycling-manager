import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { splitChatMessageForTranslation } from "@/lib/game/chat-translation";
import { hasForbiddenGlobalChatLink, splitPublicChatLinks } from "@/lib/game/global-chat";
import { PublicChatLinks } from "./public-chat-links";

const owner = "3161715a-ad6a-4335-b820-45fc1969a849";
const shared = "https://video.example/watch?v=123&lang=fr#sprint";
const render = (text: string, authorDirectorId = owner, original?: string) =>
  renderToStaticMarkup(<PublicChatLinks text={text} authorDirectorId={authorDirectorId} original={original} inverted={false} />);

describe("Liens du chat public", () => {
  it("uses the author identity and preserves punctuation and full URLs", () => {
    const message = "Replay (" + shared + "). Infos sur www.info.example et test.example/guide !";
    const parts = splitPublicChatLinks(message, owner);
    expect(parts.map(part => part.text).join("")).toBe(message);
    expect(parts.filter(part => part.external).map(part => part.href))
      .toEqual([shared, "https://www.info.example/", "https://test.example/guide"]);
    const html = render(message);
    expect(html).toContain('href="https://video.example/watch?v=123&amp;lang=fr#sprint"');
    expect(html).toContain('target="_blank" rel="noopener noreferrer nofollow ugc"');
    expect(render(message, "Zocoto")).not.toContain("href=");
    expect(hasForbiddenGlobalChatLink(message)).toBe(true);
    expect(hasForbiddenGlobalChatLink(message, true)).toBe(false);
  });

  it("keeps a profile separate from an external URL using the same path", () => {
    const profile = "/jeu/directeurs-sportifs/Camille";
    const url = "https://video.example" + profile;
    const parts = splitPublicChatLinks(url + " puis https://cyclostratege.fr" + profile, owner);
    expect(parts.filter(part => part.href).map(part => part.href)).toEqual([url, profile]);
  });

  it("keeps the query and fragment out of translation and ignores invented destinations", () => {
    const original = "Salut @Camille, voici " + shared;
    expect(splitChatMessageForTranslation(original)).toContainEqual({ text: shared, translate: false });
    expect(render("Replay " + shared, owner, original)).toContain('href="https://video.example/');
    expect(render("Replay https://invented.example/", owner, original)).not.toContain("href=");
  });

  it.each(["javascript:alert(1)", "data:text/html,test", "https://alice:secret@example.com/",
    "https://bad.example:99999/", "file:///tmp/video", "https://invalid", "https:///example.org", "https://bad.example/\u202eabc"])(
    "never makes %s clickable", link => {
      expect(hasForbiddenGlobalChatLink(link, true)).toBe(true);
      expect(render(link)).not.toContain("href=");
    },
  );

  it("does not turn ordinary addresses into links", () => {
    expect(render("Contact ds@example.com et contact@www.example.org")).not.toContain("href=");
  });
});
