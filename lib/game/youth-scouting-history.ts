import type { YouthScoutingCandidateStatus } from "./youth-scouting-candidate-age";
import { getScoutingSupervisionPercentageForReport, type ScoutingSupervisionStatus } from "./scouting-supervision";
import { getYouthScoutingCompletionDay, getYouthScoutingDurationOptionsForDay, isValidYouthScoutingDuration } from "./youth-scouting-duration";
import type { YouthMission, YouthScout } from "@/services/youth-development";

type MissionHistoryEntry = Pick<YouthMission, "scoutContractId" | "countryId" | "countryCode" | "countryName" | "durationDays" | "status">;

export type YouthScoutingRepeatPlan = {
  mission: { scoutContractId: string; countryId: string; durationDays: number };
  countryCode: string;
  countryName: string;
  reportDay: number | null;
  supervision: number;
  supervisionExpires: boolean;
};

export function getYouthScoutingRepeatPlans(
  scouts: readonly Pick<YouthScout, "contractId" | "activeMissionId">[],
  missions: readonly MissionHistoryEntry[],
  currentDayNumber: number,
  seasonLength: number,
  supervision: ScoutingSupervisionStatus,
) {
  // The overview is newest first, including reports already archived by the DS.
  const last = new Map<string, MissionHistoryEntry>();
  for (const mission of missions) {
    if (mission.status === "completed" && !last.has(mission.scoutContractId)) {
      last.set(mission.scoutContractId, mission);
    }
  }

  const durations = getYouthScoutingDurationOptionsForDay(currentDayNumber, seasonLength);
  const plans = new Map<string, YouthScoutingRepeatPlan>();
  for (const { contractId, activeMissionId } of scouts) {
    const previous = last.get(contractId);
    if (activeMissionId || !previous?.countryId || !isValidYouthScoutingDuration(previous.durationDays)) continue;
    const { countryId, countryCode, countryName, durationDays } = previous;
    const reportDay = durations.includes(durationDays)
      ? getYouthScoutingCompletionDay(currentDayNumber, durationDays)
      : null;
    const percentage = reportDay === null ? 0 : getScoutingSupervisionPercentageForReport(supervision.effects, reportDay);
    plans.set(contractId, {
      mission: { scoutContractId: contractId, countryId, durationDays },
      countryCode, countryName, reportDay,
      supervision: percentage,
      supervisionExpires: reportDay !== null && supervision.currentPercentage > 0 && percentage === 0,
    });
  }
  return plans;
}

type YouthScoutingMissionArchiveCandidate = {
  status: "active" | "completed" | "cancelled";
  viewedAt: string | null;
  candidates: ReadonlyArray<{ status: YouthScoutingCandidateStatus }>;
};

export function isYouthScoutingCandidateReviewed(status: YouthScoutingCandidateStatus) {
  return status === "signed" || status === "rejected";
}

export function isYouthScoutingMissionArchived(
  mission: YouthScoutingMissionArchiveCandidate,
): boolean {
  if (mission.status !== "completed") {
    return false;
  }

  return mission.viewedAt !== null || (
    mission.candidates.length > 0 &&
    mission.candidates.every(({ status }) => isYouthScoutingCandidateReviewed(status))
  );
}
