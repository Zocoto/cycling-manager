import type { CxStanding } from "@/lib/game/cyclocross-types";
import css from "./cyclocross-signals.module.css";

// Only the confirmed, public response window belongs on the course. Never
// reveal a planned move, a counter target or an opponent's remaining energy.
export function cxSignal(row: CxStanding) {
  return row.attacking ? "attack" : row.dropping ? "drop" : undefined;
}

export type CxSignal = NonNullable<ReturnType<typeof cxSignal>>;
export const cxSignalTitle = { attack: "Attaque en cours", drop: "En difficulté" };

export function CxSignalIcon({ signal }: { signal: CxSignal }) {
  return <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
    {signal === "attack"
      ? <path fill="currentColor" d="M7 1h6L9 6h5L4 16l2-7H2Z" />
      : <path fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
        d="m3 3 5 4 5-4M3 9l5 4 5-4" />}
  </svg>;
}

export function CxSignalLabel({ signal, count }: { signal: CxSignal; count?: number }) {
  return <span className={css.badge} data-signal={signal}>
    <CxSignalIcon signal={signal} />
    {cxSignalTitle[signal]}
    {count !== undefined && <b>{count}</b>}
  </span>;
}
