"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";

import { RaceResultTeamJersey } from "./race-result-identity";
import { RaceRiderConditionTrigger } from "./race-rider-condition";
import { buildRaceGapLine, type RaceGapLineEntry } from "@/lib/game/race-gap-line";
import { prioritizeOwnRaceGroupRiders } from "@/lib/game/race-group-display";
import { RACE_ROLE_LABELS, type RaceGroupSnapshot, type RiderSimulationInput } from "@/lib/game/race-simulation";
import { getRaceGroupDisplayLabel } from "@/lib/game/race-visual-layout";

import styles from "./race-gap-line.module.css";

const EMPTY_OWN_RIDER_IDS: ReadonlySet<string> = new Set();

type BoardProps = {
  groups: RaceGroupSnapshot[];
  onSelectGroup?: (groupId: string) => void;
  riderById: ReadonlyMap<string, RiderSimulationInput>;
  ownRiderIds?: ReadonlySet<string>;
};

function searchable(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function groupName(entry: RaceGapLineEntry) {
  const { group, gapToLeaderSeconds } = entry;
  return getRaceGroupDisplayLabel({
    type: group.type,
    riderCount: group.riderIds.length,
    gapToLeaderSeconds,
    fallbackLabel: group.label,
  });
}

function gapLabel(entry: RaceGapLineEntry) {
  if (entry.position === 1) return "Tête";
  const seconds = entry.gapToLeaderSeconds;
  const minutes = Math.floor(seconds / 60);
  return minutes ? `+${minutes}’${String(seconds % 60).padStart(2, "0")}”` : `+${seconds}”`;
}

function Chevron({ back = false }: { back?: boolean }) {
  return (
    <svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={back ? "m12.5 4-6 6 6 6" : "m7.5 4 6 6-6 6"} />
    </svg>
  );
}

// Frame interpolation preserves the membership arrays. Only redraw the board
// for a change that is actually visible at the precision of the race clock.
export const RaceGapLine = memo(function RaceGapLine({
  groups, riderById, onSelectGroup, ownRiderIds = EMPTY_OWN_RIDER_IDS,
}: BoardProps) {
  const board = useRef<HTMLElement>(null);
  const strip = useRef<HTMLOListElement>(null);
  const [columns, setColumns] = useState(3);
  const [ownOnly, setOwnOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [first, setFirst] = useState(0);
  const [selectedId, setSelectedId] = useState<string>();
  const term = searchable(query);
  const filtering = ownOnly || Boolean(term);
  const matches = useMemo(() => {
    if (!filtering) return null;
    const ids = new Set<string>();
    for (const [id, rider] of riderById) {
      if (ownOnly && !ownRiderIds.has(id)) continue;
      if (term && !searchable(`${rider.name} ${rider.teamName}`).includes(term)) continue;
      ids.add(id);
    }
    return ids;
  }, [term, filtering, ownOnly, ownRiderIds, riderById]);

  const entries = buildRaceGapLine(groups).filter(({ group }) =>
    !matches || group.riderIds.some(id => matches.has(id)),
  );
  const last = Math.max(0, entries.length - columns);
  const start = Math.min(first, last);
  const visible = entries.slice(start, start + columns);
  function show(index: number) {
    const id = entries[index]?.group.id;
    if (!id) return;
    setFirst(Math.min(index, last));
    setSelectedId(id);
    onSelectGroup?.(id);
  }
  const perCard = Math.max(1, Math.floor(columns / Math.max(1, visible.length)));

  useEffect(() => {
    if (!board.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      setColumns(width >= 1360 ? 4 : width >= 980 ? 3 : width >= 644 ? 2 : 1);
    });
    observer.observe(board.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const rail = strip.current;
    const item = rail?.children[start] as HTMLElement | undefined;
    if (!rail || !item || rail.scrollWidth <= rail.clientWidth) return;
    rail.scrollTo({ left: item.offsetLeft - (rail.clientWidth - item.offsetWidth) / 2 });
  }, [start, columns, entries.length]);

  return (
    <section ref={board} className={styles.board} aria-labelledby="race-gap-line-title">
      <header className={styles.heading}>
        <div className={styles.title}>
          <h3 id="race-gap-line-title">Ordre et écarts en course</h3>
          <p>{entries.length} groupe{entries.length === 1 ? "" : "s"} · écarts depuis la tête</p>
        </div>
        <div className={styles.actions}>
          <label className={styles.search}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="8.5" cy="8.5" r="6" /><path d="m13 13 5 5" />
            </svg>
            <input type="search" placeholder="Coureur ou équipe" aria-label="Rechercher un coureur ou une équipe"
              value={query} onChange={(event) => { setQuery(event.target.value); setFirst(0); }} />
          </label>
          {ownRiderIds.size > 0 ? (
            <button type="button" className={styles.filter} aria-pressed={ownOnly}
              onClick={() => { setOwnOnly(!ownOnly); setFirst(0); }}>
              <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
                <path d="M8 3a4 4 0 0 0 8 0l6 4-3 5-2-1v10H7V11l-2 1-3-5z" />
              </svg>
              Mes coureurs
            </button>
          ) : null}
        </div>
        {last > 0 ? (
          <div className={styles.pager}>
            <button type="button" aria-label="Groupe précédent" disabled={start === 0} onClick={() => show(start - 1)}><Chevron back /></button>
            <button type="button" aria-label="Groupe suivant" disabled={start === last} onClick={() => show(start + 1)}><Chevron /></button>
          </div>
        ) : null}
      </header>
      {entries.length > 1 ? (
        <ol ref={strip} className={styles.strip} aria-label="Groupes classés de la tête vers l’arrière de la course">
          {entries.map((entry, index) => {
            const { group, position } = entry;
            const code = group.type === "peloton" ? "P" : group.label.match(/\b[EA]\d+$/)?.[0] ?? position;
            return (
              <li key={group.id}>
                <button type="button" className={styles.marker} data-leading={position === 1}
                  data-visible={index >= start && index < start + columns}
                  aria-label={`${groupName(entry)} · ${gapLabel(entry)}`}
                  aria-pressed={selectedId === group.id}
                  onClick={() => show(index)}>
                  <strong>{code}</strong>
                  <span>{gapLabel(entry)}</span>
                  {group.riderIds.some(id => ownRiderIds.has(id)) && <i aria-hidden="true" />}
                </button>
                {index < entries.length - 1 ? (
                  <span aria-hidden="true" className={styles.connector}>
                    <span data-race-gap-arrow="on-line" className="absolute right-0 top-1/2 -translate-y-1/2 rotate-45" />
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : null}
      {visible.length ? (
        <div className={styles.cards} style={{ gridTemplateColumns: `repeat(${visible.length}, minmax(0, 1fr))` }}>
          {visible.map(entry => (
            <GroupCard key={`${entry.group.id}:${ownOnly}:${term}`} entry={entry} riderById={riderById} ownRiderIds={ownRiderIds}
              matches={matches} columns={perCard} selected={selectedId === entry.group.id} />
          ))}
        </div>
      ) : (
        <div className={styles.empty}>
          Aucun coureur dans ces groupes.
          {filtering && <button type="button" onClick={() => { setQuery(""); setOwnOnly(false); setFirst(0); }}>Tout afficher</button>}
        </div>
      )}
    </section>
  );
}, (a, b) => a.onSelectGroup === b.onSelectGroup && a.riderById === b.riderById && a.ownRiderIds === b.ownRiderIds &&
  a.groups.length === b.groups.length && a.groups.every((g, index) => {
    const next = b.groups[index];
    return g === next || (g.id === next.id && g.type === next.type && g.label === next.label &&
      g.riderIds === next.riderIds && Math.round(g.averageEnergy) === Math.round(next.averageEnergy) &&
      Math.round(g.gapToLeaderSeconds) === Math.round(next.gapToLeaderSeconds));
  }),
);

function GroupCard({ entry, riderById, ownRiderIds, columns, matches, selected }: {
  selected: boolean;
  entry: RaceGapLineEntry;
  riderById: BoardProps["riderById"];
  ownRiderIds: ReadonlySet<string>;
  columns: number;
  matches: ReadonlySet<string> | null;
}) {
  const { group, position } = entry;
  const label = groupName(entry);
  const energy = Math.round(group.averageEnergy);
  const ids = useMemo(() => prioritizeOwnRaceGroupRiders(
    group.riderIds.filter(id => riderById.has(id) && (!matches || matches.has(id))), ownRiderIds,
  ), [group.riderIds, matches, ownRiderIds, riderById]);
  const [page, setPage] = useState(0);
  const pageSize = columns * 5;
  const pages = Math.ceil(ids.length / pageSize);
  const active = Math.max(0, Math.min(page, pages - 1));
  const offset = active * pageSize;
  const total = group.riderIds.length;

  return (
    <article aria-label={`${label}, ${gapLabel(entry)}`} data-selected={selected} data-race-card={position}
      data-leading={position === 1} className={styles.card}>
      <header className={styles.groupHeading}>
        <h4>{label}</h4>
        <strong>{gapLabel(entry)}</strong>
        <span>{matches ? `${ids.length} / ` : ""}{total} coureur{total === 1 ? "" : "s"}</span>
        <span className={styles.energy}>
          Énergie moy. <b>{energy} %</b>
          <span aria-hidden="true"><i style={{ width: `${energy}%`, backgroundColor: energy < 25 ? "#ff9992" : energy < 50 ? "#f5c862" : "#75d7b6" }} /></span>
        </span>
      </header>
      <ul className={styles.list} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {ids.slice(offset, offset + pageSize).map(id => (
          <RiderRow key={id} rider={riderById.get(id)!} own={ownRiderIds.has(id)} />
        ))}
      </ul>
      {pages > 1 && (
        <div className={styles.footer}>
          <button type="button" aria-label={`Coureurs précédents · ${label}`} disabled={active === 0} onClick={() => setPage(active - 1)}><Chevron back /></button>
          <span>{offset + 1}–{Math.min(offset + pageSize, ids.length)} / {ids.length}</span>
          <button type="button" aria-label={`Coureurs suivants · ${label}`} disabled={active + 1 === pages} onClick={() => setPage(active + 1)}><Chevron /></button>
        </div>
      )}
    </article>
  );
}

const RiderRow = memo(function RiderRow({ rider, own }: { rider: RiderSimulationInput; own: boolean }) {
  return (
    <li data-race-group-rider={rider.id} data-race-group-own-rider={own ? "true" : undefined}>
      <RaceRiderConditionTrigger rider={rider} className={styles.rider}>
        <RaceResultTeamJersey identity={rider} teamName={rider.teamName} className={styles.jersey} />
        <span className={styles.identity}>
          <strong>{rider.name}</strong>
          <span>{rider.teamName}</span>
        </span>
        <span className={styles.role}>{RACE_ROLE_LABELS[rider.role]}</span>
      </RaceRiderConditionTrigger>
    </li>
  );
});
