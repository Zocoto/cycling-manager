import { cxGroups } from "@/lib/game/cyclocross-groups";
import { CX_SECTORS, cxSectorIndex, cxTerrain } from "@/lib/game/cyclocross-terrain";
import { CX_SECTOR_TICKS, CX_TICK_MS, type CxCourse, type CxState } from "@/lib/game/cyclocross-types";
import { cxGroupEffort } from "./cyclocross-gaps";
import { actions } from "./cyclocross-model";
import css from "./cyclocross-trend.module.css";

type Frame = Pick<CxState, "tick" | "standings">;
export function cxRemember(history: Frame[], { tick, standings }: Frame) {
  // Keep the last 30 seconds in the browser, including all intermediate
  // steps of a fast-forwarded practice sector. Never invent missing frames.
  const recent = history.filter(f => f.tick >= tick - CX_SECTOR_TICKS && f.tick < tick);
  return [...recent, { tick, standings }];
}

function sample(frame: Frame, id: string) {
  const groups = cxGroups(frame.standings);
  const group = groups.find(g => g.members.some(s => s.id === id));
  if (!group) return;
  const rider = group.members.find(s => s.id === id)!;
  // Always report the group's deficit to G1. Only for G1, report the
  // advantage over G2 instead. Compare identities across splits and catches.
  const other = groups[group.index ? 0 : 1];
  const pace = other && cxGroupEffort(other);
  const action = rider.action === "place" || rider.action === "launch" ? "manage" : rider.action;
  return {
    tick: frame.tick, group, other, pace, effort: rider.appliedEffort ?? rider.effort,
    action: action === "solo" ? "Solo" : action === "manage" ? "Position" : actions[action].label,
    gap: group.index ? -group.gap : other?.gap ?? 0,
  };
}

type Sample = NonNullable<ReturnType<typeof sample>>;
const seconds = (n: number) => Math.abs(n).toFixed(1).replace(".", ",") + " s";

function change(prev: Sample, now: Sample) {
  if (prev.group.index && !now.group.index) return "Retour en tête";
  if (!prev.group.index && now.group.index) return "Contact perdu avec la tête";
  if (!prev.group.index && prev.other) {
    const caught = prev.other.members.some(p => now.group.members.some(r => r.id === p.id));
    if (caught) return "Retour des poursuivants";
    if (now.other && !prev.other.members.some(p => now.other!.members.some(r => r.id === p.id))) {
      return "Nouvelle poursuite";
    }
  }
  if (!prev.other && now.other) return "Cassure derrière";
  if (!now.other) return "Écarts · 30 s";
  const delta = now.gap - prev.gap;
  const duration = (now.tick - prev.tick) * CX_TICK_MS / 1000;
  if (Math.abs(delta) < .05) return "Écart stable";
  return (delta > 0 ? "Gain de " : "Perte de ") + seconds(delta) + " en " + duration + " s";
}

function distance(s: Sample) {
  if (!s.other) return "Peloton groupé";
  return seconds(s.gap) + (s.group.index ? " de retard sur G1" : " d’avance sur G2");
}

function section(course: CxCourse, tick: number) {
  const name = CX_SECTORS[cxSectorIndex(tick)];
  const terrain = cxTerrain(course, tick);
  if (terrain.grade) return name + (terrain.grade > 0 ? " ↗" : " ↘");
  return terrain.label === name ? name : name + " · " + terrain.label;
}

export function CxTrend({ history, id, course }: { history: Frame[]; id: string; course: CxCourse }) {
  const frames = history.map(f => sample(f, id)).filter((s): s is Sample => !!s);
  const last = frames.at(-1), before = frames.at(-2);
  if (!last || !last.tick) return null;
  const rows = frames.filter(f => f.tick > 0 && last.tick - f.tick < CX_SECTOR_TICKS);
  return <details className={css.log}>
    <summary>
      <span>{distance(last)}</span>
      <strong>{before ? change(before, last) : "Évolution des écarts"}</strong>
    </summary>
    <div className={css.title}>Évolution des écarts · 30 s</div>
    {rows.map(f => <div key={f.tick} className={css.step}>
      <span>{last.tick === f.tick ? "Actuel" : "−" + (last.tick - f.tick) * CX_TICK_MS / 1000 + " s"}</span>
      <span>{section(course, f.tick - 1)}<b>{f.action} {f.effort} %</b></span>
      <span>G{f.group.index + 1}<b>{!f.other ? "Groupés" : f.group.index ? "Retard " + seconds(f.gap) : "Avance " + seconds(f.gap)}</b></span>
      <span>{f.other && <>G{f.other.index + 1}<b>{f.pace.relay ? "Relais" : f.pace.source === "solo" ? "Solo" : "Rythme"} {f.pace.effort} %</b></>}</span>
    </div>)}
    <p>Ton groupe est comparé à la tête ou, si tu es devant, au premier groupe de poursuite. La caméra adapte le zoom aux groupes.</p>
  </details>;
}
