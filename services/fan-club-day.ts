import "server-only";

import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  calculateFanClubAudience, calculateFanClubRiderAudience,
  type FanClubSportingEvent, type FanClubAudience,
} from "@/lib/game/fan-club-popularity";
import { getFanClubHeadquartersSpecializationEffects, isFanClubHeadquartersSpecializationCode } from "@/lib/game/fan-club-specialization";
import { getHomeAdvantageProgramEffects, isHomeAdvantageProgramSpecializationCode } from "@/lib/game/federation-infrastructure-effects";

type Admin = ReturnType<typeof createSupabaseAdminClient>;
type RiderFacts = { id: string; startYear: number; national: boolean; careerYears: number[]; media: number };
export type FanClubDailyFacts = {
  season: number; day: number; legacy: number; headquarters: number;
  specialization: string | null; homeLevel: number; homeSpecialization: string | null;
  community: number; mediaFans: number; mediaFervor: number;
  riders: RiderFacts[];
  events: [string,number,number,FanClubSportingEvent["kind"],number|null,number,boolean,boolean,string?,number?,string?][];
};

export function prepareFanClubDay(facts: FanClubDailyFacts) {
  const effects = getFanClubHeadquartersSpecializationEffects(
    isFanClubHeadquartersSpecializationCode(facts.specialization) ?
      { code: facts.specialization, infrastructureLevel: facts.headquarters } : null,
  );
  const home = getHomeAdvantageProgramEffects({
    specialization: facts.homeLevel >= 3 && isHomeAdvantageProgramSpecializationCode(facts.homeSpecialization)
      ? { code: facts.homeSpecialization, infrastructureLevel: facts.homeLevel } : null,
  });
  const byRider = new Map<string, FanClubSportingEvent[]>();
  const team: FanClubSportingEvent[] = [];
  for (const [riderId,season,day,kind,rank,prestigeRank,forCurrentTeam,homeRace,name,stage,id] of facts.events) {
    const event: FanClubSportingEvent = {
      id: id ? kind + ":" + id : "", season, day, kind, rank, prestigeRank, forCurrentTeam, homeRace,
      reason: name ? describePlacement(name, kind, rank, stage) : "",
    };
    if (forCurrentTeam) team.push(event);
    const entries = byRider.get(riderId) ?? [];
    entries.push(event);
    byRider.set(riderId, entries);
  }
  const riders = facts.riders.map(rider => ({
    id: rider.id, nationalityMatchesTeam: rider.national,
    activeSeason: facts.season, activeDay: facts.day,
    careerSeasons: rider.careerYears,
    clubSeasons: Array.from({ length: facts.season - rider.startYear + 1 }, (_, index) => rider.startYear + index),
    events: byRider.get(rider.id) ?? [],
    communityGrowthBonusPercentage: facts.community,
    mediaPopularityPoints: rider.media,
    resultPopularityBonusPercentage: effects.riderPopularityGainBonusPercentage,
  }));
  function audience(): FanClubAudience {
    return calculateFanClubAudience({
      riders: riders.map(calculateFanClubRiderAudience),
      legacySupporters: facts.legacy,
      headquartersLevel: facts.headquarters, activeSeason: facts.season, activeDay: facts.day, events: team,
      communityGrowthBonusPercentage: facts.community,
      supporterGrowthBonusPercentage: effects.supporterGrowthBonusPercentage,
      homeVictorySupporterBonusPercentage: effects.homeVictorySupporterBonusPercentage,
      fervorGainBonusPercentage: effects.fervorGainBonusPercentage,
      homePodiumFervorGainBonusPercentage: home.homePodiumFervorGainBonusPercentage,
      directSupporterBonus: facts.mediaFans, directFervorBonus: facts.mediaFervor,
    });
  }
  return { riders, effects, audience };
}

function describePlacement(name: string, kind: FanClubSportingEvent["kind"], rank: number | null, stage?: number) {
  if (kind === "breakaway") return name + " — Échappée sur l’étape " + stage;
  const victory = kind === "stage_result" ? "Victoire d’étape" : "Victoire";
  const position = rank === 1 ? victory : rank + "e place";
  return name + " — " + (kind === "stage_result" ? "Étape " + stage + " · " : "") + position;
}

export async function readClubFacts(admin: Admin, teamId: string, detail = false): Promise<FanClubDailyFacts> {
  const { data, error } = await admin.rpc("get_fan_club_daily_facts", { p_team_id: teamId, p_detail: detail });
  if (error || !data || !Array.isArray(data.riders) || !Array.isArray(data.events) || !data.day || !data.season) {
    throw new Error(error?.message ?? "Bilan du Fan Club indisponible.");
  }
  return data;
}

export async function publishClubDay(admin: Admin, teamId: string, facts: FanClubDailyFacts, day = prepareFanClubDay(facts)) {
  const snapshot = day.audience();
  const { data, error } = await admin.rpc("publish_fan_club_audience", {
    p_team_id: teamId, p_season: facts.season, p_day: facts.day,
    p_supporters: snapshot.supporterCount, p_fervor: snapshot.fervor,
    p_breakdown: snapshot.breakdown, p_capacity_bonus: day.effects.carCapacityBonusPercentage,
    p_media_total: facts.mediaFans,
  });
  if (error) throw new Error(error.message);
  return data === true ? snapshot : null;
}

// Once per game day, before the existing shop settlement. Process one club at
// a time. Failure for one team must not prevent the rest from receiving sales.
export async function refreshDailyFanClubs(admin: Admin) {
  const { data, error } = await admin.rpc("fan_club_teams_due");
  if (error || !Array.isArray(data)) throw new Error(error?.message ?? "Liste des Fan Clubs indisponible.");
  let published = 0;
  let failed = 0;
  for (const { team_id } of data) {
    try {
      const facts = await readClubFacts(admin, team_id);
      if (await publishClubDay(admin, team_id, facts)) {
        published++;
      } else {
        // A media award may have arrived after the read. The conditional
        // write also prevents a duplicate if another worker finished first.
        const current = await readClubFacts(admin, team_id);
        if (await publishClubDay(admin, team_id, current)) published++;
      }
    } catch (reason) {
      failed++;
      console.error("fan_club_snapshot_failed", team_id, reason);
    }
  }
  return { published, failed };
}
