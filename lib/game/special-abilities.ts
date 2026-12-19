export const RIDER_SPECIAL_ABILITIES = [
  "flahute",
  "panache",
  "bottle_carrier",
  "locomotive",
  "giclette",
  "chase_potato",
  "sandwich_man",
  "iron_health",
  "first_in_class",
  "homegrown",
  "pistard",
  "three_lungs",
  "cyclocrossman",
  "metronome",
  "etapovore",
  "locker_room_favorite",
  "nail_layer",
  "crowd_surge",
  "tour_resilience",
  "force_du_gabarit",
  "plume_du_peloton",
] as const;

export type RiderSpecialAbility =
  (typeof RIDER_SPECIAL_ABILITIES)[number];

export type SpecialAbilityDefinition = {
  code: RiderSpecialAbility;
  name: string;
  effect: string;
  icon:
    | "thigh"
    | "fireworks"
    | "bottle"
    | "locomotive"
    | "pump"
    | "potato"
    | "sandwich"
    | "walking_cane"
    | "ruler"
    | "baby_bottle"
    | "velodrome"
    | "lungs"
    | "cyclocross"
    | "metronome"
    | "stage_course"
    | "team_spirit"
    | "nails"
    | "beer_mug"
    | "iron_weight"
    | "feather";
  tone:
    | "silver"
    | "gold"
    | "copper"
    | "anthracite"
    | "red"
    | "purple"
    | "green"
    | "slate"
    | "teal"
    | "pink"
    | "cobalt"
    | "lime"
    | "earth_sky"
    | "iridescent"
    | "amber"
    | "sunrise"
    | "steel_blue"
    | "aqua";
};

export const PISTARD_SHORT_TIME_TRIAL_MAX_KM = 12;
export const PISTARD_TIME_TRIAL_MAX_KM = 25;
export const FLAHUTE_ENERGY_COST_REDUCTION = 0.08;
export const THREE_LUNGS_FORM_REDUCTION = 0.25;
export const THREE_LUNGS_MAX_FORM_SAVING = 4;
export const CYCLOCROSSMAN_TERRAIN_BONUS = 3;
export const CYCLOCROSSMAN_COBBLED_CRASH_AVOIDANCE = 0.2;
export const METRONOME_BAD_DAY_MULTIPLIER = 0.5;
export const NAIL_LAYER_PUNCTURE_CHANCE = 0.2;
export const NAIL_LAYER_MIN_GAP_SECONDS = 20;
export const NAIL_LAYER_MIN_ESCAPE_KM = 5;

export const SPECIAL_ABILITY_CATALOG: SpecialAbilityDefinition[] = [
  {
    code: "flahute",
    name: "Flahute",
    effect: `Réduit de ${FLAHUTE_ENERGY_COST_REDUCTION * 100} % la dépense d’énergie dans la seconde moitié de course et sur les secteurs les plus exigeants.`,
    icon: "thigh",
    tone: "silver",
  },
  {
    code: "panache",
    name: "Panache",
    effect: "Augmente fortement les chances de prendre l’échappée et autorise les contre-attaques audacieuses.",
    icon: "fireworks",
    tone: "gold",
  },
  {
    code: "bottle_carrier",
    name: "Porteur de bidon",
    effect: "Réduit de 3 % la dépense d’énergie des équipiers présents dans le même groupe.",
    icon: "bottle",
    tone: "copper",
  },
  {
    code: "locomotive",
    name: "Locomotive",
    effect: "Réduit de 16 % la dépense d’énergie lorsque le coureur travaille pour son groupe ou son équipe.",
    icon: "locomotive",
    tone: "anthracite",
  },
  {
    code: "giclette",
    name: "Giclette",
    effect: "Accorde un bonus lors des attaques décisives dans les arrivées qui ne se terminent pas par un sprint massif.",
    icon: "pump",
    tone: "red",
  },
  {
    code: "chase_potato",
    name: "Chasse patate",
    effect: "Permet de sortir seul du peloton pour tenter de rejoindre une échappée déjà formée.",
    icon: "potato",
    tone: "purple",
  },
  {
    code: "sandwich_man",
    name: "Homme Sandwich",
    effect: "Accorde +0,5 réputation après une échappée ou une victoire.",
    icon: "sandwich",
    tone: "green",
  },
  {
    code: "iron_health",
    name: "Santé de fer",
    effect: "Repousse le déclin d’un an et réduit ensuite de 30 % la perte naturelle de caractéristiques.",
    icon: "walking_cane",
    tone: "slate",
  },
  {
    code: "first_in_class",
    name: "Premier de la classe",
    effect: "Accorde +50 % de progression des caractéristiques lors des entraînements.",
    icon: "ruler",
    tone: "teal",
  },
  {
    code: "homegrown",
    name: "Formé au club",
    effect: "À partir de la Saison 3, divise par deux le salaire du coureur tant qu’il reste dans son club formateur ; cette capacité est perdue définitivement en cas de départ ou de non-renouvellement.",
    icon: "baby_bottle",
    tone: "pink",
  },
  {
    code: "pistard",
    name: "Pistard",
    effect: "Améliore le placement dans les sprints massifs, empêche de perdre la bonne roue et accorde un bonus décroissant sur les prologues et CLM jusqu’à 25 km.",
    icon: "velodrome",
    tone: "cobalt",
  },
  {
    code: "three_lungs",
    name: "Trois poumons",
    effect: "Réduit de 25 % la perte de forme provoquée par les courses et les entraînements, dans la limite de 4 points économisés par événement.",
    icon: "lungs",
    tone: "lime",
  },
  {
    code: "cyclocrossman",
    name: "Cyclocrossman",
    effect: "Accorde +3 de performance de terrain sur les pavés et les bosses courtes ou roulantes, et réduit de 20 % le risque de chute sur les pavés.",
    icon: "cyclocross",
    tone: "earth_sky",
  },
  {
    code: "metronome",
    name: "Métronome",
    effect: "Divise par deux les malus des mauvais jours de course sans réduire les bonus des bons jours.",
    icon: "metronome",
    tone: "iridescent",
  },
  {
    code: "etapovore",
    name: "Étapovore",
    effect: "Remplace le malus habituel par +0,5 point de moral par jour de course, dès le 31e de la saison.",
    icon: "stage_course",
    tone: "amber",
  },
  {
    code: "locker_room_favorite",
    name: "Coqueluche du vestiaire",
    effect: "À l’arrivée d’une classique ou d’un tour, donne +1 point de moral aux coéquipiers qui ont pris le départ avec lui sur au moins une étape. Le bonus est limité à 1 point par course, même avec plusieurs porteurs.",
    icon: "team_spirit",
    tone: "sunrise",
  },
  {
    code: "nail_layer",
    name: "Poseur de clous",
    effect: "Une échappée installée donne 20 % de chance de provoquer une crevaison chez un poursuivant. Une seule tentative par étape.",
    icon: "nails",
    tone: "anthracite",
  },
  {
    code: "crowd_surge",
    name: "Coup de pression",
    effect: "Sur le secteur décisif, gagne jusqu’à +4 de performance selon sa popularité (+6 avec un car de supporters).",
    icon: "beer_mug",
    tone: "amber",
  },
  {
    code: "tour_resilience",
    name: "Dépassement",
    effect: "Repousse le seuil d’abandon par usure à 110 % sur les courses par étapes.",
    icon: "stage_course",
    tone: "copper",
  },
  {
    code: "force_du_gabarit",
    name: "Force du gabarit",
    effect: "Un léger surpoids améliore la performance des sprinteurs, rouleurs et pavémen sur le plat, au sprint, sur les pavés et les chemins, ainsi qu’en contre-la-montre.",
    icon: "iron_weight",
    tone: "steel_blue",
  },
  {
    code: "plume_du_peloton",
    name: "Plume du peloton",
    effect: "Neutralise, chez les grimpeurs et les puncheurs, la perte de puissance liée aux 2 premiers points d’IMC sous leur seuil de sous-poids, sur le plat, au sprint, sur les pavés et les chemins, ainsi qu’en contre-la-montre.",
    icon: "feather",
    tone: "aqua",
  },
];

export function getCrowdSurgeBonus({
  popularity,
  hasTravelingSupporters,
}: {
  popularity: number;
  hasTravelingSupporters: boolean;
}) {
  const safePopularity = Number.isFinite(popularity)
    ? Math.min(100, Math.max(0, popularity))
    : 0;
  return (safePopularity / 25) * (hasTravelingSupporters ? 1.5 : 1);
}

export function getPistardTimeTrialBonus({
  hasPistard,
  distanceKm,
}: {
  hasPistard: boolean;
  distanceKm: number;
}) {
  if (!hasPistard) return 0;
  if (distanceKm <= PISTARD_SHORT_TIME_TRIAL_MAX_KM) return 3;
  if (distanceKm <= PISTARD_TIME_TRIAL_MAX_KM) return 2;
  return 0;
}

export function reduceThreeLungsFormLoss({
  hasThreeLungs,
  formDelta,
}: {
  hasThreeLungs: boolean;
  formDelta: number;
}) {
  if (!hasThreeLungs || formDelta >= 0) return formDelta;

  const loss = Math.abs(formDelta);
  const saving = Math.min(
    loss * THREE_LUNGS_FORM_REDUCTION,
    THREE_LUNGS_MAX_FORM_SAVING,
  );
  return -Math.round(Math.max(1, loss - saving) * 10) / 10;
}

export function getCyclocrossmanTerrainBonus({
  hasCyclocrossman,
  terrain,
  surface,
  distanceKm,
  averageGradientPct,
}: {
  hasCyclocrossman: boolean;
  terrain: "flat" | "climb" | "descent";
  surface: "asphalt" | "cobbles";
  distanceKm: number;
  averageGradientPct: number;
}) {
  if (!hasCyclocrossman) return 0;
  if (surface === "cobbles") return CYCLOCROSSMAN_TERRAIN_BONUS;

  const isShortOrRollingClimb =
    terrain === "climb" &&
    (distanceKm <= 12 || Math.abs(averageGradientPct) < 5.8);
  return isShortOrRollingClimb ? CYCLOCROSSMAN_TERRAIN_BONUS : 0;
}

export function doesCyclocrossmanAvoidCobbledCrash({
  hasCyclocrossman,
  isCobbled,
  roll,
}: {
  hasCyclocrossman: boolean;
  isCobbled: boolean;
  roll: number;
}) {
  return (
    hasCyclocrossman &&
    isCobbled &&
    Math.min(1, Math.max(0, roll)) < CYCLOCROSSMAN_COBBLED_CRASH_AVOIDANCE
  );
}

export function applyMetronomeToRaceDaySwing({
  hasMetronome,
  swing,
}: {
  hasMetronome: boolean;
  swing: number;
}) {
  return hasMetronome && swing < 0
    ? swing * METRONOME_BAD_DAY_MULTIPLIER
    : swing;
}

export function isRiderSpecialAbility(
  value: string
): value is RiderSpecialAbility {
  return (RIDER_SPECIAL_ABILITIES as readonly string[]).includes(value);
}

export function getSpecialAbilityDefinition(
  value: unknown,
): SpecialAbilityDefinition | null {
  if (typeof value !== "string") return null;
  const code = value.trim();
  if (!isRiderSpecialAbility(code)) return null;
  return (
    SPECIAL_ABILITY_CATALOG.find((ability) => ability.code === code) ?? null
  );
}

export function hasSpecialAbility(
  rider: {
    specialAbility?: RiderSpecialAbility | null;
    specialAbilities?: RiderSpecialAbility[];
  },
  ability: RiderSpecialAbility
): boolean {
  return (
    rider.specialAbility === ability ||
    rider.specialAbilities?.includes(ability) === true
  );
}
