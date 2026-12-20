import "server-only";

import {
  getFederalStaffInstituteBonusPercentage,
  isFederalStaffInstituteSpecializationCode,
} from "@/lib/game/federation-infrastructure-effects";
import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { collectChunkedPaginatedRows } from "@/lib/supabase/pagination";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

// Keep every PostgREST URL bounded, even with multiple international fields.
// The stable order defined at each call site also covers the 1,000-row cap.
function loadStaffRows<T>(
  ids: string[],
  page: (chunk: string[], from: number, to: number) => PromiseLike<{
    data: T[] | null;
    error: { message: string } | null;
  }>,
) {
  return collectChunkedPaginatedRows<T, { message: string }, string>({
    values: unique(ids),
    chunkSize: 80,
    maxConcurrency: 2,
    fetchPage: async (chunk, from, to) => page(chunk, from, to),
  });
}

type TeamSeasonRow = {
  team_id: string;
  registration_country_id: string;
};

type WelcomeCenterRow = { team_id: string; level: number };
type CountryContinentRow = { id: string; continent_code: string | null };
type CountryAdjacencyRow = { country_id: string; adjacent_country_id: string };
type FederalStaffInstituteRow = { country_id: string; level: number };
type FederalStaffSpecializationRow = {
  country_id: string;
  active_specialization_code: string | null;
};

type ContractRow = {
  id: string;
  team_id: string;
  staff_members: MemberRow;
};

type MemberRow = {
  id: string;
  country_id: string;
  role: string;
  level: number;
  staff_member_talents: Array<{ talent_code: string }>;
};

type AssignmentRow = {
  staff_contract_id: string;
  rider_id: string;
};

export type TeamRaceStaffEffects = {
  incidentTimeReductionPercentage: number;
  wheelEfficiencyPercentage: number;
  frameEfficiencyPercentage: number;
};

export type RaceStaffEffects = {
  byTeamId: Map<string, TeamRaceStaffEffects>;
  injuryPreventionByRiderId: Map<string, number>;
};

const EMPTY_TEAM_EFFECTS: TeamRaceStaffEffects = {
  incidentTimeReductionPercentage: 0,
  wheelEfficiencyPercentage: 0,
  frameEfficiencyPercentage: 0,
};

export async function loadRaceStaffEffects(
  admin: AdminClient,
  {
    teamRegistrationCountries,
    teamIds,
    riderIds,
  }: {
    teamRegistrationCountries: Promise<readonly TeamSeasonRow[]>;
    teamIds: string[];
    riderIds: string[];
  },
): Promise<RaceStaffEffects> {
  if (teamIds.length === 0) {
    return {
      byTeamId: new Map(),
      injuryPreventionByRiderId: new Map(),
    };
  }

  const [teamSeasons, contractsResult] = await Promise.all([
    teamRegistrationCountries,
    loadStaffRows<ContractRow>(teamIds, (chunk, from, to) => admin
      .from("staff_contracts")
      .select("id, team_id, staff_members!inner(id, country_id, role, level, staff_member_talents(talent_code))")
      .eq("status", "active")
      .in("staff_members.role", ["mechanic", "physiotherapist"])
      .in("team_id", chunk)
      .order("id", { ascending: true })
      .range(from, to)
      .returns<ContractRow[]>()),
  ]);
  assertQuery(contractsResult.error, "les contrats du staff de course");

  const contracts = contractsResult.data;
  if (contracts.length === 0) {
    return {
      byTeamId: new Map(),
      injuryPreventionByRiderId: new Map(),
    };
  }
  const talentCodesByMemberId = new Map(contracts.map(({ staff_members: member }) => [
    member.id, new Set(member.staff_member_talents.map((talent) => talent.talent_code)),
  ]));
  const teamCountryById = new Map(
    teamSeasons.map((team) => [
      team.team_id,
      team.registration_country_id,
    ]),
  );
  const teamCountryIds = unique(teamSeasons.map((team) => team.registration_country_id));
  const relevantCountryIds = unique([
    ...contracts.map((contract) => contract.staff_members.country_id),
    ...teamCountryIds,
  ]);
  const [
    welcomeCentersResult,
    countriesResult,
    adjacenciesResult,
    federalStaffInstitutesResult,
    federalStaffSpecializationsResult,
  ] = await Promise.all([
    loadStaffRows<WelcomeCenterRow>(teamIds, (chunk, from, to) => admin
      .from("team_infrastructures")
      .select("team_id, level")
      .eq("infrastructure_code", "international_welcome_center")
      .in("team_id", chunk)
      .order("team_id")
      .range(from, to)
      .returns<WelcomeCenterRow[]>()),
    loadStaffRows<CountryContinentRow>(relevantCountryIds, (chunk, from, to) => admin
      .from("countries")
      .select("id, continent_code")
      .in("id", chunk)
      .order("id")
      .range(from, to)
      .returns<CountryContinentRow[]>()),
    loadStaffRows<CountryAdjacencyRow>(relevantCountryIds, (chunk, from, to) => admin
      .from("country_adjacencies")
      .select("country_id, adjacent_country_id")
      .in("country_id", chunk)
      .order("country_id")
      .order("adjacent_country_id")
      .range(from, to)
      .returns<CountryAdjacencyRow[]>()),
    loadStaffRows<FederalStaffInstituteRow>(teamCountryIds, (chunk, from, to) => admin
      .from("national_federation_infrastructures")
      .select("country_id, level")
      .eq("infrastructure_code", "federal_staff_institute")
      .in("country_id", chunk)
      .order("country_id")
      .range(from, to)
      .returns<FederalStaffInstituteRow[]>()),
    loadStaffRows<FederalStaffSpecializationRow>(teamCountryIds, (chunk, from, to) => admin
      .from("national_federation_infrastructure_specializations")
      .select("country_id, active_specialization_code")
      .eq("infrastructure_code", "federal_staff_institute")
      .in("country_id", chunk)
      .order("country_id")
      .range(from, to)
      .returns<FederalStaffSpecializationRow[]>()),
  ]);
  assertQuery(
    welcomeCentersResult.error,
    "les Centres d’accueil internationaux",
  );
  assertQuery(countriesResult.error, "les continents du staff");
  assertQuery(adjacenciesResult.error, "les pays adjacents du staff");
  assertQuery(
    federalStaffInstitutesResult.error,
    "les Instituts fédéraux du staff",
  );
  assertQuery(
    federalStaffSpecializationsResult.error,
    "les orientations des Instituts fédéraux du staff",
  );
  const welcomeLevelByTeamId = new Map(
    (welcomeCentersResult.data ?? []).map((row) => [
      row.team_id,
      Number(row.level),
    ]),
  );
  const continentByCountryId = new Map(
    (countriesResult.data ?? []).map((row) => [row.id, row.continent_code]),
  );
  const adjacentPairs = new Set(
    (adjacenciesResult.data ?? []).map(
      (row) => `${row.country_id}:${row.adjacent_country_id}`,
    ),
  );
  const federalStaffInstituteLevelByCountryId = new Map(
    (federalStaffInstitutesResult.data ?? []).map((row) => [
      row.country_id,
      Number(row.level),
    ]),
  );
  const federalStaffSpecializationByCountryId = new Map(
    (federalStaffSpecializationsResult.data ?? []).map((row) => [
      row.country_id,
      isFederalStaffInstituteSpecializationCode(
        row.active_specialization_code,
      )
        ? row.active_specialization_code
        : null,
    ]),
  );
  const getFederalStaffMultiplier = (
    contract: ContractRow,
    member: MemberRow,
  ) => {
    const teamCountryId = teamCountryById.get(contract.team_id);
    const role =
      member.role === "mechanic" ? "mechanic" : "physiotherapist";
    return (
      1 +
      getFederalStaffInstituteBonusPercentage({
        level: teamCountryId
          ? (federalStaffInstituteLevelByCountryId.get(teamCountryId) ?? 0)
          : 0,
        specializationCode: teamCountryId
          ? (federalStaffSpecializationByCountryId.get(teamCountryId) ?? null)
          : null,
        role,
        isNationalStaff: member.country_id === teamCountryId,
      }) /
        100
    );
  };
  const affinityByContractId = new Map(
    contracts.map((contract) => {
      const member = contract.staff_members;
      const teamCountryId = teamCountryById.get(contract.team_id);
      const welcomeLevel = welcomeLevelByTeamId.get(contract.team_id) ?? 0;
      const sameCountry = member.country_id === teamCountryId;
      const adjacentCountry =
        welcomeLevel >= 3 &&
        Boolean(teamCountryId) &&
        adjacentPairs.has(`${member.country_id}:${teamCountryId}`);
      const memberContinent = continentByCountryId.get(member.country_id);
      const sameContinent =
        welcomeLevel >= 4 &&
        Boolean(teamCountryId) &&
        Boolean(memberContinent) &&
        memberContinent === continentByCountryId.get(teamCountryId!);
      return [
        contract.id,
        sameCountry || adjacentCountry || sameContinent ? 1.1 : 1,
      ] as const;
    }),
  );
  const byTeamId = new Map<string, TeamRaceStaffEffects>();

  for (const contract of contracts) {
    const member = contract.staff_members;
    if (member.role !== "mechanic") continue;
    const affinity =
      affinityByContractId.get(contract.id) ??
      (member.country_id === teamCountryById.get(contract.team_id) ? 1.1 : 1);
    const federalStaffMultiplier = getFederalStaffMultiplier(contract, member);
    const talentCodes =
      talentCodesByMemberId.get(member.id) ?? new Set();
    const current = byTeamId.get(contract.team_id) ?? {
      ...EMPTY_TEAM_EFFECTS,
    };

    current.incidentTimeReductionPercentage +=
      member.level * 8 * affinity * federalStaffMultiplier;
    if (talentCodes.has("mechanic_incident_time")) {
      current.incidentTimeReductionPercentage +=
        member.level * 3 * affinity * federalStaffMultiplier;
    }
    if (talentCodes.has("mechanic_wheel_efficiency")) {
      current.wheelEfficiencyPercentage +=
        member.level * 4 * affinity * federalStaffMultiplier;
    }
    if (talentCodes.has("mechanic_frame_efficiency")) {
      current.frameEfficiencyPercentage +=
        member.level * 4 * affinity * federalStaffMultiplier;
    }
    byTeamId.set(contract.team_id, current);
  }

  for (const [teamId, effects] of byTeamId) {
    byTeamId.set(teamId, {
      incidentTimeReductionPercentage: clamp(
        effects.incidentTimeReductionPercentage,
        0,
        80,
      ),
      wheelEfficiencyPercentage: clamp(
        effects.wheelEfficiencyPercentage,
        0,
        50,
      ),
      frameEfficiencyPercentage: clamp(
        effects.frameEfficiencyPercentage,
        0,
        50,
      ),
    });
  }

  const physiotherapistContracts = contracts.filter(
    ({ staff_members: member }) => member.role === "physiotherapist"
      && talentCodesByMemberId.get(member.id)?.has("physio_injury_prevention"),
  );
  const requestedRiderIds = new Set(riderIds);
  const assignmentsResult = await loadStaffRows<AssignmentRow>(
    riderIds.length ? physiotherapistContracts.map((contract) => contract.id) : [],
    (chunk, from, to) => admin
      .from("staff_rider_assignments")
      .select("staff_contract_id, rider_id")
      .eq("status", "active")
      .in("staff_contract_id", chunk)
      .order("staff_contract_id")
      .order("rider_id")
      .range(from, to)
      .returns<AssignmentRow[]>(),
  );
  assertQuery(assignmentsResult.error, "les affectations des kinés");
  const contractsById = new Map(
    physiotherapistContracts.map((contract) => [contract.id, contract]),
  );
  const injuryPreventionByRiderId = new Map<string, number>();

  for (const assignment of assignmentsResult.data ?? []) {
    if (!requestedRiderIds.has(assignment.rider_id)) continue;

    const contract = contractsById.get(assignment.staff_contract_id);
    if (!contract) continue;
    const member = contract.staff_members;
    const affinity =
      affinityByContractId.get(contract.id) ??
      (member.country_id === teamCountryById.get(contract.team_id) ? 1.1 : 1);
    const federalStaffMultiplier = getFederalStaffMultiplier(contract, member);
    const prevention = clamp(
      member.level * 3 * affinity * federalStaffMultiplier,
      0,
      30,
    );
    injuryPreventionByRiderId.set(
      assignment.rider_id,
      Math.max(
        injuryPreventionByRiderId.get(assignment.rider_id) ?? 0,
        prevention,
      ),
    );
  }

  return { byTeamId, injuryPreventionByRiderId };
}

function unique(values: string[]) {
  return [...new Set(values)];
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function assertQuery(
  error: { message: string } | null | undefined,
  resource: string,
) {
  if (error) {
    throw new Error(`Impossible de charger ${resource} : ${error.message}`);
  }
}
