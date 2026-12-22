import { describe, expect, it } from "vitest";

import { resolveSponsorSportingPhilosophy, SPONSOR_SPORTING_PHILOSOPHIES } from "@/lib/game/sponsor-philosophy";
import { SPONSOR_PRESTIGE_REPUTATION_THRESHOLDS } from "@/lib/game/sponsor-prestige";
import { generateSponsorProposals } from "@/services/sponsor-proposals";
import { SPONSORS } from "./index";
import { RENEWAL_DIVERSITY_BATCH_27_SPONSORS as first } from "./renewal-diversity-batch-27";
import { RENEWAL_DIVERSITY_BATCH_28_SPONSORS as second } from "./renewal-diversity-batch-28";

const additions = [...first, ...second];

describe("Partenariats de J21", () => {
  it("répartit les deux lots entre les pays ciblés et les cinq niveaux de prestige", () => {
    expect(first.map((s) => s.countryCode).sort()).toEqual([...Array(4).fill("BE"), ...Array(6).fill("FR")]);
    expect(second.map((s) => s.countryCode).sort()).toEqual(["BE", "BE", "FR", "FR", "FR", "FR", "PT", "PT", "RW", "RW"]);
    for (const country of ["FR", "BE"]) {
      expect(new Set(additions.filter((s) => s.countryCode === country).map((s) => s.prestige)))
        .toEqual(new Set([1, 2, 3, 4, 5]));
    }
    expect(new Set(additions.map((s) => resolveSponsorSportingPhilosophy(s.id))))
      .toEqual(new Set(SPONSOR_SPORTING_PHILOSOPHIES));
    expect(new Set(additions.map((s) => s.id)).size).toBe(20);
    expect(new Set(additions.flatMap((s) => s.jerseys.map((jersey) => jersey.imagePath))).size).toBe(60);
  });

  it.each(additions)("peut proposer $name au seuil prévu quand les autres marques nationales sont prises", (sponsor) => {
    const { id, prestige, countryCode, minimumReputation, jerseys } = sponsor;
    expect(SPONSORS.filter((s) => s.id === id)).toEqual([sponsor]);
    expect(minimumReputation).toBe(SPONSOR_PRESTIGE_REPUTATION_THRESHOLDS[prestige]);
    expect(jerseys.map((j) => j.style)).toEqual(["classic", "modern", "bold"]);
    const nationalCompetitors = SPONSORS.filter((s) => s.countryCode === countryCode && s.id !== id);
    const options = {
      teamCountryCode: countryCode,
      directorReputation: minimumReputation,
      unavailableSponsorIds: nationalCompetitors.map((s) => s.id),
      random: () => 0.5,
    };
    expect(generateSponsorProposals(options)[0]?.sponsor.id).toBe(id);
    expect(generateSponsorProposals({ ...options, unavailableSponsorIds: [id] })
      .some((offer) => offer.sponsor.id === id)).toBe(false);
  });
});
