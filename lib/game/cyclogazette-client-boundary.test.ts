import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sidebar = readFileSync(new URL("../../components/game/cyclogazette-games-sidebar.tsx",import.meta.url),"utf8").replaceAll("\r","");

describe("Cyclogazette presentation and client boundary", () => {
  it("preserves the games layout with wrapping answer grids on small screens", () => {
    expect(createHash("sha256").update(sidebar.slice(sidebar.indexOf("type GameTab ="))).digest("hex")).toBe("0394a52ea94b86935eb3268f17f2964abea195190ab0743437ce0e901381588a");
  });
  it("does not pull the game bank service into the browser", () => {
    expect(sidebar).toContain('import { applyCyclogazettePollVote } from "@/lib/game/cyclogazette-poll-vote"');
    expect(sidebar).not.toMatch(/import\s*\{[^}]*applyCyclogazettePollVote[^}]*\}\s*from\s*"@\/services\/cyclogazette-games"/);
    const helper=readFileSync(new URL("./cyclogazette-poll-vote.ts",import.meta.url),"utf8");
    expect(helper.match(/^import.*$/gm)?.every(line=>line.startsWith("import type "))).toBe(true);
  });
});
