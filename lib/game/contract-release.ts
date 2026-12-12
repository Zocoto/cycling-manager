import { isStaffRole, STAFF_ROLE_DEFINITIONS } from "@/lib/game/staff";

export type ContractReleaseTargetType = "staff" | "rider";

export type ContractReleaseTarget = {
  id: string;
  name: string;
  eligible: boolean;
  reason: string | null;
  roleLabel?: string;
  level?: number;
};

export type ContractReleaseTargets = {
  riders: ContractReleaseTarget[];
  staffMembers: ContractReleaseTarget[];
};

export type ContractReleaseTargetsResult =
  | { status: "ready"; targets: ContractReleaseTargets }
  | { status: "error"; message: string };

export type ContractReleaseResult =
  | { status: "success"; message: string }
  | { status: "error"; message: string; uncertain?: boolean };

export function isContractReleaseUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function parseContractReleaseRequest(form: FormData) {
  const targetType = form.get("targetType");
  const targetId = form.get("targetId");
  const requestId = form.get("requestId");
  if (
    form.getAll("targetType").length !== 1 ||
    form.getAll("targetId").length !== 1 ||
    form.getAll("requestId").length !== 1 ||
    form.getAll("confirmation").length !== 1 ||
    form.getAll("quantity").length !== 1 ||
    form.get("quantity") !== "1" ||
    form.get("confirmation") !== "release" ||
    (targetType !== "staff" && targetType !== "rider") ||
    typeof targetId !== "string" || !isContractReleaseUuid(targetId) ||
    typeof requestId !== "string" || !isContractReleaseUuid(requestId)
  ) return null;
  return { targetType, targetId, requestId };
}

export function normalizeContractReleaseTargets(value: unknown): ContractReleaseTargets {
  const row = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return {
    riders: normalizeTargets(row.riders),
    staffMembers: normalizeTargets(row.staffMembers),
  };
}

function normalizeTargets(value: unknown): ContractReleaseTarget[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const row = entry as Record<string, unknown>;
    if (typeof row.id !== "string" || !isContractReleaseUuid(row.id) ||
        typeof row.name !== "string" || !row.name.trim()) return [];
    return [{
      id: row.id,
      name: row.name.trim(),
      eligible: row.eligible === true,
      reason: typeof row.reason === "string" ? row.reason : null,
      ...(typeof row.role === "string" && isStaffRole(row.role) ? { roleLabel: STAFF_ROLE_DEFINITIONS[row.role].label } : {}),
      ...(typeof row.level === "number" && row.level >= 1 && row.level <= 5 ? { level: row.level } : {}),
    }];
  });
}
