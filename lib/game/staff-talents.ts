import {
  TRAINER_SPECIALTY_LABELS,
  getPhysiotherapistRiderCapacity,
  isTrainerSpecialty,
  normalizeStaffLevel,
  type StaffRole,
  type TrainerSpecialty,
} from "@/lib/game/staff";
import {
  getStaffEducatorMentorshipReductionDays,
  getStaffEducatorTalentChoiceCount,
} from "@/lib/game/staff-academy";

export const STAFF_TALENT_SLOTS_MAX = 3;
export const STAFF_NATIONALITY_EFFICIENCY_BONUS_PERCENTAGE = 10;
export const ARCHITECT_BUILDING_EFFICIENCY_PERCENTAGE_PER_LEVEL = 2;
export const SCOUT_ACADEMY_TRAINING_PERCENTAGE_PER_LEVEL = 3;
export const COMMUNITY_GROWTH_BONUS_PERCENTAGE_PER_LEVEL = 3;
export const YOUTH_COACH_TALENT_PERCENTAGE_PER_LEVEL = 1;
export const NUTRITION_WEIGHT_PROGRAM_FORM_PRESERVATION_PERCENTAGE_PER_LEVEL = 5;

export const STAFF_TALENTS_BY_ROLE = {
  financial_director: [
    "finance_race_prizes",
    "finance_daily_income",
    "finance_main_sponsor",
    "finance_secondary_sponsor",
    "finance_rider_salary",
    "finance_shop_sales",
    "finance_shop_procurement",
  ],
  physiotherapist: [
    "physio_race_recovery",
    "physio_training_recovery",
    "physio_injury_prevention",
    "physio_rider_capacity",
    "physio_fatigue_recovery",
  ],
  mechanic: [
    "mechanic_incident_time",
    "mechanic_wheel_efficiency",
    "mechanic_frame_efficiency",
    "mechanic_wheel_interchangeability",
  ],
  architect: [
    "architect_construction_time",
    "architect_construction_cost",
    "architect_building_efficiency",
    "architect_parallel_construction",
  ],
  community_manager: [
    "community_victory_reputation",
    "community_breakaway_reputation",
    "community_daily_reputation",
    "community_rider_popularity_and_fans",
  ],
  scout: [
    "scout_report_size",
    "scout_youth_talent",
    "scout_youth_ratings",
    "scout_tuition_cost",
    "scout_academy_training",
  ],
  trainer: [
    "trainer_mountain",
    "trainer_hills",
    "trainer_flat",
    "trainer_sprint",
    "trainer_time_trial",
    "trainer_cobbles",
    "trainer_endurance",
  ],
  youth_coach: [
    "youth_coach_mountain",
    "youth_coach_hills",
    "youth_coach_flat",
    "youth_coach_sprint",
    "youth_coach_time_trial",
    "youth_coach_cobbles",
    "youth_coach_endurance",
  ],
  race_preparer: [
    "preparer_duration",
    "preparer_quality",
    "preparer_capacity",
    "preparer_reconnaissance_cost",
  ],
  nutritionist: [
    "nutrition_daily_form",
    "nutrition_supplement_cost",
    "nutrition_supplement_effectiveness",
    "nutrition_supplement_capacity",
    "nutrition_weight_program_form_preservation",
  ],
  doctor: [
    "doctor_recovery_time",
    "doctor_care_effectiveness",
    "doctor_care_cost",
    "doctor_injury_form_loss",
  ],
  research_engineer: [
    "research_time",
    "research_cost",
    "research_success",
    "research_setback_protection",
    "research_exceptional_chance",
  ],
  educator: [
    "educator_training_time",
    "educator_training_cost",
    "educator_parallel_training",
    "educator_training_effectiveness",
  ],
} as const satisfies Record<StaffRole, readonly string[]>;

export type StaffTalentCode = (typeof STAFF_TALENTS_BY_ROLE)[StaffRole][number];

export type StaffTalentDefinition = {
  role: StaffRole;
  label: string;
  minimumLevel?: number;
  description: (level: number) => string;
};

const percentage = (level: number, perLevel: number) =>
  normalizeStaffLevel(level) * perLevel;

export const STAFF_TALENT_DEFINITIONS: Record<
  StaffTalentCode,
  StaffTalentDefinition
> = {
  finance_race_prizes: {
    role: "financial_director", label: "Primes de performance",
    description: (level) => `+${percentage(level, 2)} % sur les prochaines dotations financières en course, hors XP et points UCI`,
  },
  finance_daily_income: {
    // Stable legacy identifier: preserve existing staff, slots and academy choices.
    // Daily income is now a base effect; this slot becomes payroll savings.
    role: "financial_director", label: "Optimisation des charges",
    description: (level) => `−${percentage(level, 2)} % sur les prochaines échéances salariales du staff, hors salaire du Directeur financier`,
  },
  finance_main_sponsor: {
    role: "financial_director", label: "Valorisation du partenaire principal",
    description: (level) => `+${percentage(level, 0.5)} % sur les prochaines échéances du sponsor principal, hors primes d’objectifs`,
  },
  finance_secondary_sponsor: {
    role: "financial_director", label: "Développement des partenaires secondaires",
    description: (level) => `+${percentage(level, 1)} % sur les prochaines primes du sponsor secondaire`,
  },
  finance_rider_salary: {
    role: "financial_director", label: "Optimisation des salaires coureurs",
    description: (level) => `−${percentage(level, 2)} % sur les prochaines échéances salariales des coureurs`,
  },
  finance_shop_sales: {
    role: "financial_director",
    label: "Merchandising",
    description: (level) =>
      `+${percentage(level, 3)} % de demande pour les articles de la boutique du Fan Club`,
  },
  finance_shop_procurement: {
    role: "financial_director",
    label: "Achats stratégiques",
    description: (level) =>
      `−${percentage(level, 2)} % sur les achats de stock de la boutique. Affiche les prix d’achat des 3 prochains jours de la saison.`,
  },
  physio_race_recovery: {
    role: "physiotherapist",
    label: "Récupération après course",
    description: () =>
      "+1 point de forme préservé après chaque course du coureur suivi",
  },
  physio_training_recovery: {
    role: "physiotherapist",
    label: "Récupération après entraînement",
    description: () =>
      "+1 point de forme préservé après un entraînement du coureur suivi",
  },
  physio_injury_prevention: {
    role: "physiotherapist",
    label: "Prévention des blessures",
    description: (level) =>
      `−${percentage(level, 3)} % de risque de blessure en cas de chute`,
  },
  physio_rider_capacity: {
    role: "physiotherapist",
    label: "Suivi élargi",
    description: (level) => {
      const bonus = getPhysiotherapistTalentRiderCapacityBonus(level);
      return `+${bonus} coureur${bonus > 1 ? "s" : ""} suivi${bonus > 1 ? "s" : ""}`;
    },
  },
  physio_fatigue_recovery: {
    role: "physiotherapist",
    label: "Spécialiste de la fatigue",
    description: (level) =>
      `−${getPhysiotherapistFatigueRecoveryHours(level)} h sur une blessure de fatigue pour les coureurs suivis`,
  },
  mechanic_incident_time: {
    role: "mechanic",
    label: "Intervention express",
    description: (level) =>
      `−${percentage(level, 3)} % de temps perdu supplémentaire lors d’une avarie`,
  },
  mechanic_wheel_efficiency: {
    role: "mechanic",
    label: "Expert roues",
    description: (level) =>
      `+${percentage(level, 4)} % d’efficacité sur les bonus des roues`,
  },
  mechanic_frame_efficiency: {
    role: "mechanic",
    label: "Expert cadres",
    description: (level) =>
      `+${percentage(level, 4)} % d’efficacité sur les bonus des cadres`,
  },
  mechanic_wheel_interchangeability: {
    role: "mechanic",
    label: "Roues interchangeables",
    minimumLevel: 4,
    description: () =>
      "Permet de monter une roue avant à l’arrière ou une roue arrière à l’avant : un coureur peut utiliser deux roues du même type",
  },
  architect_construction_time: {
    role: "architect",
    label: "Chantiers accélérés",
    description: (level) =>
      `−${percentage(level, 2)} % supplémentaire sur les délais de construction`,
  },
  architect_construction_cost: {
    role: "architect",
    label: "Achats optimisés",
    description: (level) =>
      `−${percentage(level, 2)} % supplémentaire sur les coûts de construction`,
  },
  architect_building_efficiency: {
    role: "architect",
    label: "Conception haute performance",
    minimumLevel: 2,
    description: (level) =>
      `+${getArchitectBuildingEfficiencyBonusPercentage(level)} % d’efficacité sur le prochain niveau de bâtiment livré avec cet architecte`,
  },
  architect_parallel_construction: {
    role: "architect",
    label: "Double chantier",
    minimumLevel: 3,
    description: () =>
      "Ajoute une ligne de construction : permet de construire deux bâtiments en même temps lorsque cet architecte est affecté à l’un des deux chantiers",
  },
  community_victory_reputation: {
    role: "community_manager",
    label: "Victoire médiatisée",
    description: (level) =>
      `+${percentage(level, 3)} % de réputation supplémentaire sur les victoires`,
  },
  community_breakaway_reputation: {
    role: "community_manager",
    label: "Échappées valorisées",
    description: (level) =>
      `+${percentage(level, 3)} % de réputation supplémentaire sur les échappées`,
  },
  community_daily_reputation: {
    role: "community_manager",
    label: "Présence quotidienne",
    description: (level) =>
      `+${(normalizeStaffLevel(level) * 0.2).toLocaleString("fr-FR", {
        maximumFractionDigits: 1,
      })} point de réputation par jour`,
  },
  community_rider_popularity_and_fans: {
    role: "community_manager",
    label: "Communauté engagée",
    description: (level) =>
      `+${percentage(level, COMMUNITY_GROWTH_BONUS_PERCENTAGE_PER_LEVEL)} % sur les gains de popularité des coureurs et de nouveaux supporters. Le bonus de supporters nécessite le Siège du Fan Club`,
  },
  scout_report_size: {
    role: "scout",
    label: "Carnet d’adresses",
    description: () => "+1 jeune présenté dans chaque rapport de scouting",
  },
  scout_youth_talent: {
    role: "scout",
    label: "Œil pour le talent",
    description: (level) =>
      `+${(normalizeStaffLevel(level) * 0.15).toLocaleString("fr-FR", {
        maximumFractionDigits: 2,
      })} palier de potentiel dans le calcul des jeunes trouvés`,
  },
  scout_youth_ratings: {
    role: "scout",
    label: "Évaluation précise",
    description: (level) =>
      `+${(normalizeStaffLevel(level) * 0.02).toLocaleString("fr-FR", {
        maximumFractionDigits: 2,
      })} point aux statistiques initiales des jeunes trouvés`,
  },
  scout_tuition_cost: {
    role: "scout",
    label: "Réseau de formation",
    description: (level) =>
      `−${percentage(level, 3)} % sur les frais de scolarité des jeunes trouvés`,
  },
  scout_academy_training: {
    role: "scout",
    label: "Pédagogie junior",
    description: (level) =>
      `+${getScoutAcademyTrainingBonusPercentage(level)} % d’efficacité sur les entraînements des jeunes trouvés tant qu’ils restent à l’école`,
  },
  trainer_mountain: trainerTalent("mountain"),
  trainer_hills: trainerTalent("hills"),
  trainer_flat: trainerTalent("flat"),
  trainer_sprint: trainerTalent("sprint"),
  trainer_time_trial: trainerTalent("time_trial"),
  trainer_cobbles: trainerTalent("cobbles"),
  trainer_endurance: trainerTalent("endurance"),
  youth_coach_mountain: youthCoachTalent("mountain"),
  youth_coach_hills: youthCoachTalent("hills"),
  youth_coach_flat: youthCoachTalent("flat"),
  youth_coach_sprint: youthCoachTalent("sprint"),
  youth_coach_time_trial: youthCoachTalent("time_trial"),
  youth_coach_cobbles: youthCoachTalent("cobbles"),
  youth_coach_endurance: youthCoachTalent("endurance"),
  preparer_duration: {
    role: "race_preparer",
    label: "Préparation express",
    description: () => "Réduit une reconnaissance de deux jours à un jour",
  },
  preparer_quality: {
    role: "race_preparer",
    label: "Repérage minutieux",
    description: (level) =>
      `+${percentage(level, 3)} % supplémentaire sur le bonus de reconnaissance`,
  },
  preparer_capacity: {
    role: "race_preparer",
    label: "Groupe élargi",
    description: () => "Peut préparer 2 coureurs supplémentaires au même prix",
  },
  preparer_reconnaissance_cost: {
    role: "race_preparer",
    label: "Logistique négociée",
    description: (level) =>
      `−${percentage(level, 4)} % sur le coût des reconnaissances`,
  },
  nutrition_daily_form: {
    role: "nutritionist",
    label: "Suivi quotidien",
    description: () =>
      "+1 point de forme quotidien supplémentaire pour chaque coureur de l’équipe",
  },
  nutrition_supplement_cost: {
    role: "nutritionist",
    label: "Achats de compléments",
    description: (level) =>
      `−${percentage(level, 2)} % supplémentaire sur le coût des compléments`,
  },
  nutrition_supplement_effectiveness: {
    role: "nutritionist",
    label: "Compléments optimisés",
    description: () =>
      "+1 point de forme supplémentaire sur chaque complément administré",
  },
  nutrition_supplement_capacity: {
    role: "nutritionist",
    label: "Suivi collectif",
    description: () =>
      "Peut administrer 2 compléments supplémentaires par jour",
  },
  nutrition_weight_program_form_preservation: {
    role: "nutritionist",
    label: "Préservation de la forme",
    description: (level) =>
      `Préserve ${getNutritionistWeightProgramFormPreservationPercentage(level)} % de la forme consommée par les affûtages et réathlétisations ; seul le meilleur bonus de l’équipe s’applique`,
  },
  doctor_recovery_time: {
    role: "doctor",
    label: "Diagnostic précoce",
    description: (level) =>
      `−${percentage(level, 3)} % supplémentaire sur la convalescence globale`,
  },
  doctor_care_effectiveness: {
    role: "doctor",
    label: "Protocoles renforcés",
    description: (level) =>
      `+${percentage(level, 3)} % d’efficacité sur les protocoles de soin`,
  },
  doctor_care_cost: {
    role: "doctor",
    label: "Réseau médical",
    description: (level) =>
      `−${percentage(level, 3)} % sur le coût des protocoles de soin`,
  },
  doctor_injury_form_loss: {
    role: "doctor",
    label: "Maintien de la condition",
    description: () =>
      "−1 point sur la perte de forme quotidienne pendant une blessure",
  },
  research_time: {
    role: "research_engineer",
    label: "Protocoles accélérés",
    description: (level) =>
      `−${percentage(level, 1)} jour${normalizeStaffLevel(level) > 1 ? "s" : ""} sur chaque recherche R&D`,
  },
  research_cost: {
    role: "research_engineer",
    label: "Optimisation des ressources",
    description: (level) =>
      `−${percentage(level, 5)} % sur la durée de chaque recherche R&D (recherche gratuite)`,
  },
  research_success: {
    role: "research_engineer",
    label: "Validation expérimentale",
    description: (level) =>
      `+${percentage(level, 3)} points sur la probabilité de réussite R&D`,
  },
  research_setback_protection: {
    role: "research_engineer",
    label: "Maîtrise des revers",
    description: () =>
      "Une recherche R&D infructueuse produit un résultat neutre plutôt qu’un malus de −1",
  },
  research_exceptional_chance: {
    role: "research_engineer",
    label: "Intuition de génie",
    description: (level) =>
      `+${(percentage(level, 0.5)).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} point${normalizeStaffLevel(level) > 2 ? "s" : ""} de chance d’obtenir un prototype R&D à +3 (base : 1 % ; plafond du matériel : +10)`,
  },
  educator_training_time: {
    role: "educator",
    label: "Pédagogie accélérée",
    description: (level) =>
      `−${percentage(level, 3)} % sur la durée des stages de l’Académie`,
  },
  educator_training_cost: {
    role: "educator",
    label: "Orientation professionnelle",
    description: (level) =>
      `Permet de choisir le nouveau talent parmi ${getStaffEducatorTalentChoiceCount(level)} propositions compatibles à la fin du stage`,
  },
  educator_parallel_training: {
    role: "educator",
    label: "Double cursus",
    minimumLevel: 3,
    description: () =>
      "Ajoute une place de formation simultanée à partir du niveau 2 de l’Académie des métiers",
  },
  educator_training_effectiveness: {
    role: "educator",
    label: "Mentorat ciblé",
    description: (level) =>
      `−${getStaffEducatorMentorshipReductionDays(level)} jour(s) sur les stages d’étoile ; réduction totale des formateurs plafonnée à 50 %`,
  },
};

export function getStaffTalentCodes(
  role: StaffRole,
): readonly StaffTalentCode[] {
  return STAFF_TALENTS_BY_ROLE[role] as readonly StaffTalentCode[];
}

export function isStaffTalentCode(value: string): value is StaffTalentCode {
  return Object.hasOwn(STAFF_TALENT_DEFINITIONS, value);
}

export function isStaffTalentForRole(
  value: string,
  role: StaffRole,
): value is StaffTalentCode {
  return (
    isStaffTalentCode(value) && STAFF_TALENT_DEFINITIONS[value].role === role
  );
}

export function isStaffTalentAvailableAtLevel(
  code: StaffTalentCode,
  level: number,
): boolean {
  return normalizeStaffLevel(level) >= getStaffTalentMinimumLevel(code);
}

export function getArchitectBuildingEfficiencyBonusPercentage(
  level: number,
): number {
  return (
    normalizeStaffLevel(level) *
    ARCHITECT_BUILDING_EFFICIENCY_PERCENTAGE_PER_LEVEL
  );
}

export function getScoutAcademyTrainingBonusPercentage(
  level: number,
): number {
  return (
    normalizeStaffLevel(level) *
    SCOUT_ACADEMY_TRAINING_PERCENTAGE_PER_LEVEL
  );
}

export function getNutritionistWeightProgramFormPreservationPercentage(
  level: number,
): number {
  return normalizeStaffLevel(level) * NUTRITION_WEIGHT_PROGRAM_FORM_PRESERVATION_PERCENTAGE_PER_LEVEL;
}

export function getPhysiotherapistTalentRiderCapacityBonus(
  level: number,
): number {
  return normalizeStaffLevel(level) >= 4 ? 2 : 1;
}

export function getPhysiotherapistFatigueRecoveryHours(level: number): number {
  return Math.min(30, normalizeStaffLevel(level) * 6);
}

export function getPhysiotherapistEffectiveRiderCapacity(
  level: number,
  hasCapacityTalent: boolean,
): number {
  return (
    getPhysiotherapistRiderCapacity(level) +
    (hasCapacityTalent
      ? getPhysiotherapistTalentRiderCapacityBonus(level)
      : 0)
  );
}

export function selectInitialStaffTalent({
  role,
  roll,
  trainerSpecialty,
  staffLevel,
}: {
  role: StaffRole;
  roll: number;
  trainerSpecialty?: TrainerSpecialty | null;
  staffLevel?: number;
}): StaffTalentCode {
  const candidates = getStaffTalentCodes(role).filter(
    (code) =>
      isStaffTalentAvailableAtLevel(code, staffLevel ?? 1) &&
      ((role !== "trainer" && role !== "youth_coach") ||
        !trainerSpecialty ||
        code !== `${role}_${trainerSpecialty}`),
  );
  const normalizedRoll = Number.isFinite(roll) ? Math.floor(roll) : 0;
  return candidates[
    ((normalizedRoll % candidates.length) + candidates.length) %
      candidates.length
  ]!;
}

export function describeStaffTalent(
  code: StaffTalentCode,
  level: number,
): string {
  return STAFF_TALENT_DEFINITIONS[code].description(level);
}

export function getStaffTalentMinimumLevel(code: StaffTalentCode): number {
  return STAFF_TALENT_DEFINITIONS[code].minimumLevel ?? 1;
}

export function getTrainerTalentSpecialty(
  value: string,
): TrainerSpecialty | null {
  if (!isStaffTalentForRole(value, "trainer")) return null;

  const specialty = value.slice("trainer_".length);
  return isTrainerSpecialty(specialty) ? specialty : null;
}

export function getYouthCoachTalentSpecialty(
  value: string,
): TrainerSpecialty | null {
  if (!isStaffTalentForRole(value, "youth_coach")) return null;

  const specialty = value.slice("youth_coach_".length);
  return isTrainerSpecialty(specialty) ? specialty : null;
}

export function getStaffNationalityAffinityDescription(): string {
  return `+${STAFF_NATIONALITY_EFFICIENCY_BONUS_PERCENTAGE} % d’efficacité grâce à l’affinité nationale`;
}

export function getScoutTalentBonuses(
  talentCodes: readonly StaffTalentCode[],
  level: number,
) {
  const safeLevel = normalizeStaffLevel(level);
  const has = (code: StaffTalentCode) => talentCodes.includes(code);

  return {
    reportSizeBonus: has("scout_report_size") ? 1 : 0,
    potentialBonus: has("scout_youth_talent") ? safeLevel * 0.15 : 0,
    initialRatingBonus: has("scout_youth_ratings") ? safeLevel * 0.02 : 0,
    tuitionReductionPercentage: has("scout_tuition_cost") ? safeLevel * 3 : 0,
    academyTrainingBonusPercentage: has("scout_academy_training")
      ? getScoutAcademyTrainingBonusPercentage(safeLevel)
      : 0,
  };
}

function trainerTalent(specialty: TrainerSpecialty): StaffTalentDefinition {
  return {
    role: "trainer",
    label: `Domaine ${TRAINER_SPECIALTY_LABELS[specialty]}`,
    description: (level) =>
      `+${percentage(level, 4)} % d’efficacité sur les entraînements ${TRAINER_SPECIALTY_LABELS[
        specialty
      ].toLocaleLowerCase("fr")}, cumulable avec la spécialité principale`,
  };
}

function youthCoachTalent(
  specialty: TrainerSpecialty,
): StaffTalentDefinition {
  return {
    role: "youth_coach",
    label: `Domaine ${TRAINER_SPECIALTY_LABELS[specialty]}`,
    description: (level) =>
      `+${percentage(level, YOUTH_COACH_TALENT_PERCENTAGE_PER_LEVEL)} % d’efficacité sur les entraînements juniors ${TRAINER_SPECIALTY_LABELS[
        specialty
      ].toLocaleLowerCase("fr")}`,
  };
}
