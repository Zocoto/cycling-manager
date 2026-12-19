import { afterEach, describe, expect, it, vi } from "vitest";
import { SPONSORS } from "@/data/sponsors";
import { cxFallbackKit, cxKitImages, cxKitSource } from "./cyclocross-kit";

afterEach(() => vi.unstubAllGlobals());

describe("Cyclocross side kits", () => {
  it("uses the lightweight, versioned shirt and original logo for the catalogue", () => {
    for (const sponsor of SPONSORS) {
      expect(cxKitSource(sponsor.logoPath)).toBe(sponsor.logoPath);
      for (const jersey of sponsor.jerseys) {
        expect(cxKitSource(jersey.imagePath)).toBe(jersey.imagePath.split("?")[0].replace("/sponsors/", "/sponsor-mini/"));
      }
    }
  });

  it.each(["https://example.com/logo.webp", "//example.com/jersey-bold.webp",
    "/images/sponsors/../../logo.webp", "/images/sponsors/team/unknown.webp",
    "/images/sponsors/team/jersey-bold.webp#other", undefined])("ignores non-catalogue source %s", source => {
    expect(cxKitSource(source)).toBeUndefined();
  });

  it("keeps a consistent fictional design without inventing sponsorship", () => {
    const rider = { teamId: "bot-2", color: "#b7421b" };
    const kit = cxFallbackKit(rider);
    expect(kit.primaryColor).toBe(rider.color);
    expect(cxFallbackKit({ ...rider })).toEqual(kit);
    expect(cxKitImages(kit, new Map())).toEqual([undefined, undefined, undefined]);
  });

  it("shares pending image loads and can dress a team even if a logo is missing", async () => {
    const requested: string[] = [];
    vi.stubGlobal("Image", class {
      onload!: () => void;
      onerror!: () => void;
      set src(path: string) {
        requested.push(path);
        queueMicrotask(() => path.endsWith("logo.webp") ? this.onerror() : this.onload());
      }
    });
    const kit = {
      ...cxFallbackKit({ teamId: "team", color: "#8a953d" }),
      imagePath: "/images/sponsors/kriti-gea/jersey-bold.webp?v=1",
      logoPath: "/images/sponsors/kriti-gea/logo.webp",
    };
    const cache = new Map();
    const images = cxKitImages(kit, cache);
    expect(cxKitImages(kit, cache)[0]).toBe(images[0]);
    const [jersey, logo, partner] = await Promise.all(images);
    expect(jersey).toBeDefined();
    expect(logo).toBeUndefined();
    expect(partner).toBeUndefined();
    expect(requested).toEqual(["/images/sponsor-mini/kriti-gea/jersey-bold.webp", kit.logoPath]);
  });
});
