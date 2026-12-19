import type { CxStanding } from "./cyclocross-types";

// The gap to the head of the group is bounded. Riding in a long chain of
// small gaps must not give someone several seconds down a free wheel.
export const CX_SPLIT = 1.35;
export const CX_CONTACT = 0.62;

export function cxSameGroup(a: CxStanding, b: CxStanding) {
  return (a.group ?? 0) === (b.group ?? 0) && Math.abs(a.time - b.time) <= CX_SPLIT + 1e-6;
}

export type CxGroup = {
  index: number;
  members: CxStanding[];
  gap: number;
  label: string;
};

export function cxGroups(standings: CxStanding[]): CxGroup[] {
  const groups: CxGroup[] = [];
  for (const rider of standings) {
    const current = groups.at(-1);
    if (!current || !cxSameGroup(current.members[0], rider)) {
      groups.push({
        index: groups.length, members: [rider],
        gap: Math.round((rider.time - standings[0].time) * 1000) / 1000, label: "",
      });
    } else {
      current.members.push(rider);
    }
  }
  const main = groups.reduce<CxGroup | undefined>((best, g) =>
    !best || g.members.length > best.members.length ? g : best, undefined);
  for (const g of groups) {
    if (groups.length === 1 || (g === main && g.members.length >= 3)) g.label = "Peloton";
    else if (!g.index) g.label = g.members.length === 1 ? "Tête" : "Échappée";
    else if (g.index === 1 && g.members.length >= 2 && main?.index !== 0) g.label = "Poursuite";
    else if (g.members.length === 1) g.label = "Isolé";
    else g.label = "Groupe " + (g.index + 1);
  }
  return groups;
}
