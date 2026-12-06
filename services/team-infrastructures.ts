import "server-only";

import { gameDateFromDayIndex, gameDayIndex } from "@/lib/game/season-clock";
import { COUNTRY_MAP_COORDINATES } from "@/data/country-map-coordinates";
import {
  ARCHITECT_SPECIALTY_LABELS,
  INFRASTRUCTURE_UNLOCK_LEVEL,
  TEAM_INFRASTRUCTURE_DEFINITIONS,
  applyInfrastructureEfficiencyBonus,
  getInternationalCenterNetworkEffects,
  getInternationalCenterLevelDefinition,
  getTeamInfrastructureLevelDefinition,
  isArchitectSpecialty,
  type ArchitectSpecialty,
  type InternationalCenterNetworkEffects,
  type TeamInfrastructureCode,
} from "@/lib/game/infrastructure";
import { calculateSportingDirectorProgression } from "@/lib/game/sporting-director-progression";
import type { InfrastructureSpecializationSelection } from "@/lib/game/infrastructure-specializations";
import {
  calculateConstructionWithArchitect,
  getArchitectConstructionBonuses,
} from "@/lib/game/staff";
import { getArchitectBuildingEfficiencyBonusPercentage } from "@/lib/game/staff-talents";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

type CountryRow = {
  id: string;
  name: string;
  iso_alpha2: string;
  is_active: boolean;
};

type CenterRow = {
  id: string;
  team_id: string;
  country_id: string;
  quality_level: number;
  efficiency_bonus_percentage: number;
  completed_at: string;
};

type ProjectRow = {
  id: string;
  team_id: string;
  infrastructure_code: TeamInfrastructureCode | "international_youth_center";
  country_id: string | null;
  target_level: number;
  architect_contract_id: string | null;
  architect_specialty: string | null;
  architect_level: number | null;
  base_cost: number | string;
  final_cost: number | string;
  base_duration_days: number;
  final_duration_days: number;
  cost_reduction_percentage: number;
  duration_reduction_percentage: number;
  efficiency_bonus_percentage: number;
  started_day_number: number;
  starts_game_day_index: number;
  completes_game_day_index: number;
  status: "active" | "completed" | "cancelled";
  completed_at: string | null;
  created_at: string;
};

type InfrastructureSpecializationRow = {
  infrastructure_code: string;
  active_specialization_code: string;
  pending_specialization_code: string | null;
  effective_game_day_index: number;
  last_selected_season_id: string;
};

export type InfrastructureArchitect = {
  contractId: string;
  firstName: string;
  lastName: string;
  level: number;
  specialty: ArchitectSpecialty;
  specialtyLabel: string;
  costReductionPercentage: number;
  durationReductionPercentage: number;
  hasParallelConstructionTalent: boolean;
  buildingEfficiencyBonusPercentage: number;
};

type ArchitectEffectiveQuoteRow = {
  contractId: string;
  costReductionPercentage: number;
  durationReductionPercentage: number;
};

export type InternationalCenterOwner = {
  id: string;
  qualityLevel: number;
  efficiencyBonusPercentage: number;
  teamId: string;
  teamName: string;
  directorName: string;
  directorIdentifier: string | null;
  completedAt: string;
  isCurrentTeam: boolean;
};

export type InfrastructureCountry = {
  id: string;
  name: string;
  code: string;
  latitude: number;
  longitude: number;
  totalQualityStars: number;
  networkEffects: InternationalCenterNetworkEffects;
  currentTeamLevel: number;
  centers: InternationalCenterOwner[];
};

export type InfrastructureProject = {
  id: string;
  code: ProjectRow["infrastructure_code"];
  name: string;
  countryId: string | null;
  countryName: string | null;
  targetLevel: number;
  architectContractId: string | null;
  finalCost: number;
  finalDurationDays: number;
  costReductionPercentage: number;
  durationReductionPercentage: number;
  efficiencyBonusPercentage: number;
  architectSpecialtyLabel: string | null;
  startedDayNumber: number;
  remainingDays: number;
  completionGameYear: number;
  completionDayNumber: number;
  status: ProjectRow["status"];
  completedAt: string | null;
};

export type InfrastructureNotification = {
  id: string;
  title: string;
  message: string;
  createdAt: string;
  unread: boolean;
};

export type TeamInfrastructureOverview = {
  teamId: string;
  teamName: string;
  seasonName: string;
  gameYear: number;
  currentDayNumber: number;
  directorLevel: number;
  isUnlocked: boolean;
  balance: number;
  currency: string;
  infrastructureLevels: Record<TeamInfrastructureCode, number>;
  infrastructureEfficiencyBonuses: Record<TeamInfrastructureCode, number>;
  infrastructureSpecializations: Record<
    TeamInfrastructureCode,
    InfrastructureSpecializationSelection
  >;
  dataRoomLevel: number;
  dataRoomNextLevel: ReturnType<typeof getTeamInfrastructureLevelDefinition>;
  architectCount: number;
  architects: InfrastructureArchitect[];
  activeProjects: InfrastructureProject[];
  activeProject: InfrastructureProject | null;
  recentProjects: InfrastructureProject[];
  countries: InfrastructureCountry[];
  notifications: InfrastructureNotification[];
};

export async function getTeamInfrastructureOverview(
  supabase: ServerClient,
  authUserId: string,
): Promise<TeamInfrastructureOverview | null> {
  const financeSettlement = await supabase.rpc("settle_current_team_finances");
  assertQuery(financeSettlement.error, "l’actualisation des finances");

  const admin = createSupabaseAdminClient();
  const context = await loadContext(admin, authUserId);
  if (!context) return null;

  const specializationSettlement = await admin.rpc(
    "settle_due_infrastructure_specializations",
  );
  assertQuery(
    specializationSettlement.error,
    "les transitions de spécialisation",
  );

  const [
    infrastructureResult,
    specializationsResult,
    projectsResult,
    contractsResult,
    architectQuotesResult,
    countriesResult,
    centersResult,
    teamSeasonsResult,
    assignmentsResult,
    notificationsResult,
  ] = await Promise.all([
    admin
      .from("team_infrastructures")
      .select("infrastructure_code, level, efficiency_bonus_percentage")
      .eq("team_id", context.teamId)
      .returns<
        Array<{
          infrastructure_code: string;
          level: number;
          efficiency_bonus_percentage: number;
        }>
      >(),
    admin
      .from("team_infrastructure_specializations")
      .select(
        "infrastructure_code, active_specialization_code, pending_specialization_code, effective_game_day_index, last_selected_season_id",
      )
      .eq("team_id", context.teamId)
      .returns<InfrastructureSpecializationRow[]>(),
    admin
      .from("infrastructure_projects")
      .select(
        "id, team_id, infrastructure_code, country_id, target_level, architect_contract_id, architect_specialty, architect_level, base_cost, final_cost, base_duration_days, final_duration_days, cost_reduction_percentage, duration_reduction_percentage, efficiency_bonus_percentage, started_day_number, starts_game_day_index, completes_game_day_index, status, completed_at, created_at",
      )
      .eq("team_id", context.teamId)
      .order("created_at", { ascending: false })
      .limit(12)
      .returns<ProjectRow[]>(),
    admin
      .from("staff_contracts")
      .select("id, staff_member_id")
      .eq("team_id", context.teamId)
      .eq("status", "active")
      .returns<Array<{ id: string; staff_member_id: string }>>(),
    admin.rpc("get_team_architect_effective_quotes", {
      p_team_id: context.teamId,
    }),
    admin
      .from("countries")
      .select("id, name, iso_alpha2, is_active")
      .eq("is_active", true)
      .order("name")
      .returns<CountryRow[]>(),
    admin
      .from("international_youth_centers")
      .select(
        "id, team_id, country_id, quality_level, efficiency_bonus_percentage, completed_at",
      )
      .order("completed_at", { ascending: true })
      .returns<CenterRow[]>(),
    admin
      .from("team_seasons")
      .select("team_id, display_name")
      .eq("season_id", context.seasonId)
      .returns<Array<{ team_id: string; display_name: string }>>(),
    admin
      .from("team_manager_assignments")
      .select("team_id, sporting_director_id")
      .eq("role", "general_manager")
      .eq("status", "active")
      .returns<Array<{ team_id: string; sporting_director_id: string }>>(),
    admin
      .from("infrastructure_notifications")
      .select("id, title, message, read_at, created_at")
      .eq("team_id", context.teamId)
      .order("created_at", { ascending: false })
      .limit(10)
      .returns<
        Array<{
          id: string;
          title: string;
          message: string;
          read_at: string | null;
          created_at: string;
        }>
      >(),
  ]);

  for (const [result, label] of [
    [infrastructureResult, "les infrastructures de l’équipe"],
    [specializationsResult, "les spécialisations de l’équipe"],
    [projectsResult, "les chantiers"],
    [contractsResult, "les architectes"],
    [architectQuotesResult, "les devis effectifs des architectes"],
    [countriesResult, "les pays"],
    [centersResult, "les centres internationaux"],
    [teamSeasonsResult, "les équipes propriétaires"],
    [assignmentsResult, "les Directeurs Sportifs propriétaires"],
    [notificationsResult, "les notifications d’infrastructure"],
  ] as const) {
    assertQuery(result.error, label);
  }

  const contracts = contractsResult.data ?? [];
  const contractIds = contracts.map((contract) => contract.id);
  const federationAssignmentsResult = contractIds.length
    ? await admin
        .from("national_federation_project_architects")
        .select("staff_contract_id, project_id")
        .in("staff_contract_id", contractIds)
        .returns<Array<{ staff_contract_id: string; project_id: string }>>()
    : { data: [], error: null };
  assertQuery(
    federationAssignmentsResult.error,
    "les missions fédérales des architectes",
  );
  const assignedFederationProjectIds = [
    ...new Set(
      (federationAssignmentsResult.data ?? []).map(
        (assignment) => assignment.project_id,
      ),
    ),
  ];
  const activeFederationProjectsResult = assignedFederationProjectIds.length
    ? await admin
        .from("national_federation_infrastructure_projects")
        .select("id")
        .in("id", assignedFederationProjectIds)
        .eq("status", "active")
        .returns<Array<{ id: string }>>()
    : { data: [], error: null };
  assertQuery(
    activeFederationProjectsResult.error,
    "les chantiers fédéraux actifs",
  );
  const activeFederationProjectIds = new Set(
    (activeFederationProjectsResult.data ?? []).map((project) => project.id),
  );
  const federallyBusyContractIds = new Set(
    (federationAssignmentsResult.data ?? []).flatMap((assignment) =>
      activeFederationProjectIds.has(assignment.project_id)
        ? [assignment.staff_contract_id]
        : [],
    ),
  );
  const architectQuoteByContractId = new Map(
    normalizeArchitectEffectiveQuotes(architectQuotesResult.data).map(
      (quote) => [quote.contractId, quote],
    ),
  );
  const memberIds = contracts.map((contract) => contract.staff_member_id);
  const membersResult = memberIds.length
    ? await admin
        .from("staff_members")
        .select("id, first_name, last_name, role, level, architect_specialty")
        .in("id", memberIds)
        .eq("role", "architect")
        .returns<
          Array<{
            id: string;
            first_name: string;
            last_name: string;
            role: string;
            level: number;
            architect_specialty: string | null;
          }>
        >()
    : { data: [], error: null };
  assertQuery(membersResult.error, "les profils des architectes");

  const talentsResult = memberIds.length
    ? await admin
        .from("staff_member_talents")
        .select("staff_member_id, talent_code")
        .in("staff_member_id", memberIds)
        .in("talent_code", [
          "architect_parallel_construction",
          "architect_building_efficiency",
        ])
        .returns<Array<{ staff_member_id: string; talent_code: string }>>()
    : { data: [], error: null };
  assertQuery(talentsResult.error, "les talents des architectes");
  const talentsByArchitectMemberId = groupBy(
    talentsResult.data ?? [],
    (talent) => talent.staff_member_id,
  );

  const directorIds = [
    ...new Set(
      (assignmentsResult.data ?? []).map(
        (assignment) => assignment.sporting_director_id,
      ),
    ),
  ];
  const directorsResult = directorIds.length
    ? await admin
        .from("sporting_directors")
        .select("id, display_name, username")
        .in("id", directorIds)
        .returns<
          Array<{ id: string; display_name: string; username: string }>
        >()
    : { data: [], error: null };
  assertQuery(directorsResult.error, "les identités des Directeurs Sportifs");

  const memberById = new Map(
    (membersResult.data ?? []).map((member) => [member.id, member]),
  );
  const architects = contracts.flatMap(
    (contract): InfrastructureArchitect[] => {
      const member = memberById.get(contract.staff_member_id);
      if (!member || federallyBusyContractIds.has(contract.id)) return [];
      const rawSpecialty = member.architect_specialty ?? "";
      const specialty: ArchitectSpecialty = isArchitectSpecialty(rawSpecialty)
        ? rawSpecialty
        : "balanced";
      const bonuses = getArchitectConstructionBonuses(member.level, specialty);
      const effectiveBonuses = architectQuoteByContractId.get(contract.id);
      const talentCodes = new Set(
        (talentsByArchitectMemberId.get(member.id) ?? []).map(
          (talent) => talent.talent_code,
        ),
      );
      return [
        {
          contractId: contract.id,
          firstName: member.first_name,
          lastName: member.last_name,
          level: member.level,
          specialty,
          specialtyLabel: ARCHITECT_SPECIALTY_LABELS[specialty],
          hasParallelConstructionTalent: talentCodes.has(
            "architect_parallel_construction",
          ),
          buildingEfficiencyBonusPercentage: talentCodes.has(
            "architect_building_efficiency",
          )
            ? getArchitectBuildingEfficiencyBonusPercentage(member.level)
            : 0,
          costReductionPercentage:
            effectiveBonuses?.costReductionPercentage ??
            bonuses.costReductionPercentage,
          durationReductionPercentage:
            effectiveBonuses?.durationReductionPercentage ??
            bonuses.durationReductionPercentage,
        },
      ];
    },
  );

  const countryById = new Map(
    (countriesResult.data ?? []).map((country) => [country.id, country]),
  );
  const teamNameById = new Map(
    (teamSeasonsResult.data ?? []).map((team) => [
      team.team_id,
      team.display_name,
    ]),
  );
  const directorById = new Map(
    (directorsResult.data ?? []).map((director) => [director.id, director]),
  );
  const directorByTeamId = new Map(
    (assignmentsResult.data ?? []).flatMap((assignment) => {
      const director = directorById.get(assignment.sporting_director_id);
      return director ? [[assignment.team_id, director] as const] : [];
    }),
  );
  const centersByCountryId = groupBy(
    centersResult.data ?? [],
    (center) => center.country_id,
  );
  const countries = (countriesResult.data ?? []).flatMap(
    (country): InfrastructureCountry[] => {
      const coordinate =
        COUNTRY_MAP_COORDINATES[country.iso_alpha2.toUpperCase()];
      if (!coordinate) return [];
      const centers = (centersByCountryId.get(country.id) ?? []).map(
        (center): InternationalCenterOwner => {
          const director = directorByTeamId.get(center.team_id);
          return {
            id: center.id,
            qualityLevel: center.quality_level,
            efficiencyBonusPercentage: center.efficiency_bonus_percentage,
            teamId: center.team_id,
            teamName: teamNameById.get(center.team_id) ?? "Équipe cycliste",
            directorName: director?.display_name ?? "Directeur Sportif",
            directorIdentifier: director?.username ?? null,
            completedAt: center.completed_at,
            isCurrentTeam: center.team_id === context.teamId,
          };
        },
      );
      const totalQualityStars = centers.reduce(
        (total, center) =>
          total +
          applyInfrastructureEfficiencyBonus(
            center.qualityLevel,
            center.efficiencyBonusPercentage,
          ),
        0,
      );
      return [
        {
          id: country.id,
          name: country.name,
          code: country.iso_alpha2,
          latitude: coordinate.latitude,
          longitude: coordinate.longitude,
          totalQualityStars,
          networkEffects:
            getInternationalCenterNetworkEffects(totalQualityStars),
          currentTeamLevel:
            centers.find((center) => center.isCurrentTeam)?.qualityLevel ?? 0,
          centers,
        },
      ];
    },
  );

  const currentGameDay = gameDayIndex(context.gameYear, context.currentDayNumber);
  const projects = (projectsResult.data ?? []).map((project) =>
    toProject(project, currentGameDay, countryById),
  );
  const activeProjects = projects.filter(
    (project) => project.status === "active",
  );
  const getInfrastructureLevel = (code: TeamInfrastructureCode) =>
    (infrastructureResult.data ?? []).find(
      (infrastructure) => infrastructure.infrastructure_code === code,
    )?.level ?? 0;
  const infrastructureLevels: Record<TeamInfrastructureCode, number> = {
    recruitment_data_room: getInfrastructureLevel("recruitment_data_room"),
    staff_academy: getInfrastructureLevel("staff_academy"),
    training_center: getInfrastructureLevel("training_center"),
    roster_management_center: getInfrastructureLevel(
      "roster_management_center",
    ),
    indoor_track: getInfrastructureLevel("indoor_track"),
    cryotherapy_center: getInfrastructureLevel("cryotherapy_center"),
    wind_tunnel: getInfrastructureLevel("wind_tunnel"),
    cobbles_center: getInfrastructureLevel("cobbles_center"),
    hills_circuit: getInfrastructureLevel("hills_circuit"),
    mountain_base: getInfrastructureLevel("mountain_base"),
    research_lab: getInfrastructureLevel("research_lab"),
    international_welcome_center: getInfrastructureLevel(
      "international_welcome_center",
    ),
    weather_center: getInfrastructureLevel("weather_center"),
    tactical_center: getInfrastructureLevel("tactical_center"),
    media_center: getInfrastructureLevel("media_center"),
    fan_club_headquarters: getInfrastructureLevel("fan_club_headquarters"),
    club_shop: getInfrastructureLevel("club_shop"),
  };
  const getInfrastructureEfficiencyBonus = (code: TeamInfrastructureCode) =>
    (infrastructureResult.data ?? []).find(
      (infrastructure) => infrastructure.infrastructure_code === code,
    )?.efficiency_bonus_percentage ?? 0;
  const infrastructureEfficiencyBonuses = Object.fromEntries(
    Object.keys(infrastructureLevels).map((code) => [
      code,
      getInfrastructureEfficiencyBonus(code as TeamInfrastructureCode),
    ]),
  ) as Record<TeamInfrastructureCode, number>;
  const specializationByCode = new Map(
    (specializationsResult.data ?? []).map((specialization) => [
      specialization.infrastructure_code,
      specialization,
    ]),
  );
  const infrastructureSpecializations = Object.fromEntries(
    Object.keys(infrastructureLevels).map((rawCode) => {
      const code = rawCode as TeamInfrastructureCode;
      const specialization = specializationByCode.get(code);
      return [
        code,
        {
          activeCode: specialization?.active_specialization_code ?? null,
          pendingCode: specialization?.pending_specialization_code ?? null,
          effectiveGameDayIndex:
            specialization?.effective_game_day_index ?? null,
          canSelectThisSeason:
            specialization?.last_selected_season_id !== context.seasonId,
          reorientationCost: infrastructureLevels[code] * 50_000,
        } satisfies InfrastructureSpecializationSelection,
      ];
    }),
  ) as Record<TeamInfrastructureCode, InfrastructureSpecializationSelection>;
  const dataRoomLevel = infrastructureLevels.recruitment_data_room;
  const directorLevel = calculateSportingDirectorProgression(
    context.experiencePoints,
  ).level;

  return {
    teamId: context.teamId,
    teamName: context.teamName,
    seasonName: context.seasonName,
    gameYear: context.gameYear,
    currentDayNumber: context.currentDayNumber,
    directorLevel,
    isUnlocked: directorLevel >= INFRASTRUCTURE_UNLOCK_LEVEL,
    balance: context.balance,
    currency: context.currency,
    infrastructureLevels,
    infrastructureEfficiencyBonuses,
    infrastructureSpecializations,
    dataRoomLevel,
    dataRoomNextLevel: getTeamInfrastructureLevelDefinition(
      TEAM_INFRASTRUCTURE_DEFINITIONS.recruitment_data_room.code,
      dataRoomLevel + 1,
    ),
    architectCount: memberById.size,
    architects,
    activeProjects,
    activeProject: activeProjects[0] ?? null,
    recentProjects: projects.filter((project) => project.status !== "active"),
    countries,
    notifications: (notificationsResult.data ?? []).map((notification) => ({
      id: notification.id,
      title: notification.title,
      message: notification.message,
      createdAt: notification.created_at,
      unread: !notification.read_at,
    })),
  };
}

export function quoteConstruction({
  baseCost,
  baseDurationDays,
  architect,
}: {
  baseCost: number;
  baseDurationDays: number;
  architect?: InfrastructureArchitect | null;
}) {
  return calculateConstructionWithArchitect({
    baseCost,
    baseDurationDays,
    architectLevel: architect?.level,
    architectSpecialty: architect?.specialty,
    costReductionPercentage: architect?.costReductionPercentage,
    durationReductionPercentage: architect?.durationReductionPercentage,
  });
}

export function getInternationalCenterNextLevel(level: number) {
  return getInternationalCenterLevelDefinition(level + 1);
}

async function loadContext(admin: AdminClient, authUserId: string) {
  const directorResult = await admin
    .from("sporting_directors")
    .select("id, experience_points")
    .eq("auth_user_id", authUserId)
    .eq("status", "active")
    .maybeSingle<{ id: string; experience_points: number | string }>();
  assertQuery(directorResult.error, "le Directeur Sportif");
  if (!directorResult.data) return null;

  const [assignmentResult, seasonResult] = await Promise.all([
    admin
      .from("team_manager_assignments")
      .select("team_id")
      .eq("sporting_director_id", directorResult.data.id)
      .eq("role", "general_manager")
      .eq("status", "active")
      .maybeSingle<{ team_id: string }>(),
    admin
      .from("seasons")
      .select("id, name, game_year, current_day_number")
      .eq("status", "active")
      .maybeSingle<{
        id: string;
        name: string;
        game_year: number;
        current_day_number: number | null;
      }>(),
  ]);
  assertQuery(assignmentResult.error, "l’équipe du Directeur Sportif");
  assertQuery(seasonResult.error, "la saison active");
  if (!assignmentResult.data || !seasonResult.data) return null;

  const teamSeasonResult = await admin
    .from("team_seasons")
    .select("display_name, cash_balance, currency")
    .eq("team_id", assignmentResult.data.team_id)
    .eq("season_id", seasonResult.data.id)
    .maybeSingle<{
      display_name: string;
      cash_balance: number | string;
      currency: string;
    }>();
  assertQuery(teamSeasonResult.error, "la saison de l’équipe");
  if (!teamSeasonResult.data) return null;

  return {
    teamId: assignmentResult.data.team_id,
    teamName: teamSeasonResult.data.display_name,
    seasonId: seasonResult.data.id,
    seasonName: seasonResult.data.name,
    gameYear: seasonResult.data.game_year,
    currentDayNumber: seasonResult.data.current_day_number ?? 1,
    experiencePoints: toNumber(directorResult.data.experience_points),
    balance: toNumber(teamSeasonResult.data.cash_balance),
    currency: teamSeasonResult.data.currency,
  };
}

function toProject(
  project: ProjectRow,
  currentGameDay: number,
  countryById: Map<string, CountryRow>,
): InfrastructureProject {
  const { gameYear: completionGameYear, dayNumber: completionDayNumber } =
    gameDateFromDayIndex(project.completes_game_day_index);
  const specialty =
    project.architect_specialty &&
    isArchitectSpecialty(project.architect_specialty)
      ? project.architect_specialty
      : null;
  return {
    id: project.id,
    code: project.infrastructure_code,
    name:
      project.infrastructure_code === "international_youth_center"
        ? "École de cyclisme internationale"
        : TEAM_INFRASTRUCTURE_DEFINITIONS[project.infrastructure_code].name,
    countryId: project.country_id,
    countryName: project.country_id
      ? (countryById.get(project.country_id)?.name ?? "Pays")
      : null,
    targetLevel: project.target_level,
    architectContractId: project.architect_contract_id,
    finalCost: toNumber(project.final_cost),
    finalDurationDays: project.final_duration_days,
    costReductionPercentage: project.cost_reduction_percentage,
    durationReductionPercentage: project.duration_reduction_percentage,
    efficiencyBonusPercentage: project.efficiency_bonus_percentage,
    architectSpecialtyLabel: specialty
      ? ARCHITECT_SPECIALTY_LABELS[specialty]
      : null,
    startedDayNumber: project.started_day_number,
    remainingDays:
      project.status === "active"
        ? Math.max(0, project.completes_game_day_index - currentGameDay)
        : 0,
    completionGameYear,
    completionDayNumber,
    status: project.status,
    completedAt: project.completed_at,
  };
}

function groupBy<T>(rows: T[], key: (row: T) => string) {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    grouped.set(key(row), [...(grouped.get(key(row)) ?? []), row]);
  }
  return grouped;
}

function normalizeArchitectEffectiveQuotes(
  value: unknown,
): ArchitectEffectiveQuoteRow[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const row = entry as Record<string, unknown>;
    const contractId = String(row.contractId ?? "");
    const costReductionPercentage = Number(row.costReductionPercentage);
    const durationReductionPercentage = Number(
      row.durationReductionPercentage,
    );
    if (
      !contractId ||
      !Number.isFinite(costReductionPercentage) ||
      !Number.isFinite(durationReductionPercentage)
    ) {
      return [];
    }

    return [
      {
        contractId,
        costReductionPercentage,
        durationReductionPercentage,
      },
    ];
  });
}

function toNumber(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function assertQuery(
  error: { message: string } | null,
  label: string,
): asserts error is null {
  if (error) {
    throw new Error(`Impossible de charger ${label} : ${error.message}`);
  }
}
