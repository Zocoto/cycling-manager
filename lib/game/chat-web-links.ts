// Public DS identifier, used only for the composer and display. The server
// and database independently check the signed-in account on every write.
export function isPublicChatLinkAuthor(directorId: string) {
  return directorId === "3161715a-ad6a-4335-b820-45fc1969a849";
}

// Keep the boundary outside bare domains so an email address never becomes a link.
const WEB_TOKEN = /https?:\/\/[^\s<>"«»]+|(?:^|[\s<([«"'])((?:[a-z0-9-]+\.)+[a-z]{2,}(?::[0-9]+)?(?:[/?#][^\s<>"«»]*)?)/gi;

function webHref(text: string) {
  if (/^https?:\/\/[/?#@]/i.test(text)) return null;
  if (/[\\\p{Cc}\p{Cf}]/u.test(text)) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : "https://" + text);
    if ((url.protocol !== "https:" && url.protocol !== "http:") ||
        url.username || url.password ||
        !/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(url.hostname)) return null;
    return url.href;
  } catch {
    return null;
  }
}

// Never fetch or preview the remote destination. Reuse the same boundaries
// for validation, translation and plain-text rendering.
export function* chatWebTokens(value: string) {
  if (!value.includes(".")) return;
  for (const match of value.matchAll(WEB_TOKEN)) {
    const raw = match[1] ?? match[0];
    const start = match.index + match[0].length - raw.length;
    let text = raw.replace(/[.,;:!?…'’\]]+$/, "");
    if (text.endsWith(")") && !text.includes("(")) text = text.replace(/\)+$/, "");
    yield { start, text, href: webHref(text) };
  }
}
