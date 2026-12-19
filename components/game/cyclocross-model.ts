import type { CxAction, CxOrders, CxRace, CxState } from "@/lib/game/cyclocross-types";
import { CX_TICKS } from "@/lib/game/cyclocross-types";
import { cxMaxEffort, cxPoints } from "@/lib/game/cyclocross-engine";

export const courses = {
  prairie: { name: "Prairie rapide", hint: "Les longues lignes droites favorisent la vitesse et les relances.", sector: 0 },
  forest: { name: "Sous-bois boueux", hint: "Les ornières exigent du pilotage et de la résistance.", sector: 1 },
  hills: { name: "Talus escarpés", hint: "Les pentes courtes favorisent les puncheurs à l’aise sur terre.", sector: 2 },
};

export const actions = {
  manage: { label: "Gérer", hint: "Tiens ton rythme pour garder de l’énergie.", effort: 70 },
  place: { label: "Placer", hint: "À partir de 50 %, évite le bouchon du prochain secteur.", effort: 78 },
  pull: { label: "Rouler", hint: "Emmène ton groupe, adversaires compris.", effort: 75 },
  attack: { label: "Attaquer", hint: "Accélère au prochain décompte. Une attaque par secteur.", effort: 90 },
  follow: { label: "Suivre", hint: "Réponds aux attaques à 3 s ou moins.", effort: 80 },
  protect: { label: "Protéger", hint: "Économise l’énergie de ton équipier à 3 s ou moins.", effort: 70 },
  launch: { label: "Lancer", hint: "Lance ton équipier à 5 s ou moins puis écarte-toi.", effort: 85 },
};
export const actionKeys = Object.keys(actions) as CxAction[];

interface Choice {
  action: CxAction | null;
  tick: number;
  efforts: Partial<Record<CxAction, number>>;
}
export type Choices = Record<string, Choice>;

export function choose(current: Choices, id: string, tick: number, action: CxAction | null, effort?: number): Choices {
  const efforts = current[id]?.efforts ?? {};
  return {
    ...current,
    [id]: {
      action,
      tick,
      efforts: action && effort !== undefined ? { ...efforts, [action]: effort } : efforts,
    },
  };
}

export function orderFor(choice: Choice | undefined, tick: number): CxAction | null {
  if (!choice?.action) return null;
  if (tick > choice.tick && ["place", "launch", "attack"].includes(choice.action)) return "manage";
  return choice.action;
}

export function teamOrders(state: CxState, teamId: string, choices: Choices): CxOrders {
  const own = state.riders.filter(r => r.teamId === teamId);
  const orders: CxOrders = {};
  for (const rider of own) {
    const choice = choices[rider.id];
    const command = orderFor(choice, state.tick);
    if (!command) continue;
    const pos = state.standings.find(s => s.id === rider.id)!;
    const mate = state.standings.find(s => s.id !== rider.id && own.some(r => r.id === s.id));
    const gap = mate ? Math.abs(mate.time - pos.time) : Infinity;
    const unavailable = (command === "attack" && pos.burst)
      || (command === "protect" && gap > 3)
      || (command === "launch" && gap > 5);
    const action = unavailable ? "manage" : command;
    const preset = choice.efforts[action] ?? actions[action].effort;
    orders[rider.id] = { action, effort: Math.min(preset, cxMaxEffort(action, pos.energy, rider, pos, state.tick)) };
  }
  return orders;
}

export { practiceField } from "@/lib/game/cyclocross-practice";

export function standingsFor(races: CxRace[], byTeam: boolean) {
  const scores = new Map<string, { id: string; name: string; teamId: string; points: number; wins: number }>();
  for (const { state } of races) {
    if (!state || state.tick < CX_TICKS) continue;
    state.standings.forEach(({ id }, index) => {
      const rider = state.riders.find(r => r.id === id);
      if (!rider || rider.teamId.startsWith("bot-")) return;
      const key = byTeam ? rider.teamId : rider.id;
      const row = scores.get(key) ?? {
        id: key, teamId: rider.teamId, name: byTeam ? rider.teamName : rider.name, points: 0, wins: 0,
      };
      row.points += cxPoints(index + 1);
      if (!index) row.wins++;
      scores.set(key, row);
    });
  }
  return [...scores.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || a.name.localeCompare(b.name, "fr"));
}
