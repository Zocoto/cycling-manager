export const EQUIPMENT_RND_TIME_REWARDS = {
  "rnd-test-notebook": { name: "Carnet d’essais", days: 2, level: 4 },
  "rnd-innovation-protocol": { name: "Protocole d’innovation", days: 7, level: 7 },
} as const;

export type EquipmentRndTimeRewardKey = keyof typeof EQUIPMENT_RND_TIME_REWARDS;
export type EquipmentRndRewardTarget = {
  id: string;
  name: string;
  engineerName: string | null;
  remainingDays: number;
  completesGameDayIndex: number;
};
export type EquipmentRndRewardTargetsResult =
  | { status: "ready"; projects: EquipmentRndRewardTarget[] }
  | { status: "error"; message: string };
export type EquipmentRndRewardRequest = {
  rewardKey: EquipmentRndTimeRewardKey;
  projectId: string;
  quantity: number;
  requestId: string;
};
export type EquipmentRndRewardReceipt = {
  projectId: string;
  rewardKey: EquipmentRndTimeRewardKey;
  quantityApplied: number;
  daysRemoved: number;
  remainingDays: number;
  alreadyApplied: boolean;
};
export type EquipmentRndRewardResult =
  | ({ status: "success"; message: string } & EquipmentRndRewardReceipt)
  | { status: "error"; message: string; uncertain?: boolean };

export function isEquipmentRndTimeRewardKey(value: unknown): value is EquipmentRndTimeRewardKey {
  return typeof value === "string" && Object.hasOwn(EQUIPMENT_RND_TIME_REWARDS, value);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function isNonnegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function parseEquipmentRndRewardRequest(form: FormData): EquipmentRndRewardRequest | null {
  if (["rewardKey", "projectId", "quantity", "requestId"].some((key) => form.getAll(key).length !== 1)) return null;
  const rewardKey = form.get("rewardKey");
  const projectId = form.get("projectId");
  const requestId = form.get("requestId");
  const rawQuantity = form.get("quantity");
  if (!isEquipmentRndTimeRewardKey(rewardKey) || !isUuid(projectId) || !isUuid(requestId) ||
    typeof rawQuantity !== "string" || !/^[1-9]\d*$/.test(rawQuantity)) return null;
  const quantity = Number(rawQuantity);
  if (!Number.isSafeInteger(quantity) || quantity > 1000) return null;
  return { rewardKey, projectId, quantity, requestId };
}

export function normalizeEquipmentRndRewardTargets(value: unknown): EquipmentRndRewardTarget[] {
  if (!value || typeof value !== "object") return [];
  const projects = (value as Record<string, unknown>).projects;
  if (!Array.isArray(projects)) return [];
  const seen = new Set<string>();
  return projects.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const row = entry as Record<string, unknown>;
    if (!isUuid(row.id) || seen.has(row.id) || typeof row.name !== "string" || !row.name.trim() ||
      !isNonnegativeInteger(row.remainingDays) || !isNonnegativeInteger(row.completesGameDayIndex)) return [];
    seen.add(row.id);
    return [{ id: row.id, name: row.name.trim(),
      engineerName: typeof row.engineerName === "string" && row.engineerName.trim() ? row.engineerName.trim() : null,
      remainingDays: row.remainingDays, completesGameDayIndex: row.completesGameDayIndex }];
  });
}

export function getEquipmentRndRewardPreview(rewardKey: EquipmentRndTimeRewardKey, remainingDays: number, stock: number, quantity: number) {
  const days = EQUIPMENT_RND_TIME_REWARDS[rewardKey].days;
  const remaining = Number.isSafeInteger(remainingDays) ? Math.max(0, remainingDays) : 0;
  const owned = Number.isSafeInteger(stock) ? Math.max(0, stock) : 0;
  const maximumQuantity = Math.min(owned, 1000, Math.ceil(Math.max(0, remaining - 1) / days));
  const eligible = Number.isSafeInteger(quantity) && quantity > 0 && quantity <= maximumQuantity;
  const daysRemoved = eligible ? Math.min(quantity * days, Math.max(0, remaining - 1)) : 0;
  return { maximumQuantity, eligible, daysRemoved, remainingDays: remaining - daysRemoved };
}

export function formatEquipmentRndRewardTarget(project: EquipmentRndRewardTarget) {
  const name = [project.name, project.engineerName].filter(Boolean).join(" · ");
  return project.remainingDays === 1
    ? `${name} · 1 jour restant`
    : `${name} · ${project.remainingDays} jours restants`;
}

export function readEquipmentRndRewardReceipt(value: unknown, request: EquipmentRndRewardRequest): EquipmentRndRewardReceipt | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (row.projectId !== request.projectId || row.rewardKey !== request.rewardKey || row.quantityApplied !== request.quantity ||
    !isNonnegativeInteger(row.daysRemoved) || row.daysRemoved < 1 ||
    row.daysRemoved > EQUIPMENT_RND_TIME_REWARDS[request.rewardKey].days * request.quantity ||
    !isNonnegativeInteger(row.remainingDays) || row.remainingDays < 1 || typeof row.alreadyApplied !== "boolean") return null;
  return { projectId: request.projectId, rewardKey: request.rewardKey, quantityApplied: request.quantity,
    daysRemoved: row.daysRemoved, remainingDays: row.remainingDays, alreadyApplied: row.alreadyApplied };
}
