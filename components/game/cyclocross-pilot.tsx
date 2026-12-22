"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createCxState, cxCourseFit } from "@/lib/game/cyclocross-engine";
import {
  CX_TICKS, CX_TICK_MS, type CxCourse, type CxFrame, type CxPilotData, type CxRace,
  type CxRequest, type CxRider, type CxState,
} from "@/lib/game/cyclocross-types";
import { courses, practiceField, standingsFor } from "./cyclocross-model";
import { CyclocrossScene, CxTeamKits, CxRiderSkins, cxTags } from "./cyclocross-scene";
import { CxStartPlan } from "./cyclocross-team-plan";
import { RaceRoom } from "./cyclocross-room";
import css from "./cyclocross-pilot.module.css";

const formatRace = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
});

function inProgress(race: CxRace) {
  return race.state && race.state.tick < CX_TICKS;
}

export function mergeCxFrame(data: CxPilotData, delta: CxFrame): CxPilotData {
  const race = data.races.find(item => item.id === delta.raceId);
  if (data.teamId !== delta.teamId || !race?.state || race.state.tick > delta.frame.tick ||
      delta.now < data.now) return data;
  // Compact frames do not contain the new calendar. Remove the older
  // result on the finish tick without interrupting the finish animation.
  const visible = delta.frame.tick >= CX_TICKS
    ? data.races.filter(item => item.id === race.id || item.state?.tick !== CX_TICKS)
    : data.races;
  return {
    ...data, now: delta.now,
    races: visible.map(item => item.id !== race.id ? item :
      { ...race, myOrders: delta.myOrders, state: { ...race.state!, ...delta.frame } }),
  };
}

function usePilot(initial: CxPilotData) {
  const [data, setData] = useState(initial);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState(false);
  const [saving, setSaving] = useState(false);
  const queue = useRef(Promise.resolve());
  // Reload artwork for any late entries at the start. Once the field is
  // frozen, neither the live polls nor the riders' orders need artwork.
  const liveKits = useRef(initial.kits ? initial.races.find(inProgress)?.id : undefined);
  const clock = useRef({ server: initial.now, local: 0 });
  const now = useCallback(() => clock.current.server + (clock.current.local ? performance.now() - clock.current.local : 0), []);

  // Serialize changes to all of the team's orders. An older response must
  // never replace a newer order, even when the network is slow.
  const request = useCallback((body?: CxRequest, obsolete?: AbortSignal) => {
    async function send(refresh = false) {
      if (obsolete?.aborted || (document.hidden && body?.kind !== "register")) return;
      const update = refresh ? undefined : body;
      const raceId = liveKits.current;
      const headers = new Headers();
      if (update) {
        headers.set("Content-Type", "application/json");
        if (update.kind === "orders") headers.set("X-CX-Compact", "1");
      } else if (raceId && !refresh) headers.set("X-CX-Race", raceId);
      else headers.set("X-CX-Kits", "1");
      if (update?.kind === "register") setSaving(true);
      try {
        const response = await fetch("/api/cyclocross", {
          method: update ? "POST" : "GET",
          cache: "no-store",
          headers,
          body: update && JSON.stringify(update),
          signal: AbortSignal.timeout(8000),
        });
        if ([401, 403, 404].includes(response.status)) {
          setDenied(true);
          return;
        }
        const result = await response.json();
        if (!response.ok) {
          if (response.status === 409 && update) await send(true);
          if (!refresh) setError(result.error || "La demande a échoué. Réessaie.");
          return;
        }
        if (result.teamId !== initial.teamId) {
          setDenied(true);
          return;
        }
        if (result.accepted) return;
        if (result.frame) {
          if (result.frame.tick >= CX_TICKS) liveKits.current = undefined;
          clock.current = { server: result.now, local: performance.now() };
          setData(previous => mergeCxFrame(previous, result));
          setError("");
        } else apply(result);
      } catch {
        setError("Connexion interrompue. L’IA prend le relais en course.");
      } finally {
        if (update?.kind === "register") setSaving(false);
      }
    }

    function apply(result: CxPilotData) {
      clock.current = { server: result.now, local: performance.now() };
      const liveId = result.races.find(inProgress)?.id;
      if (result.kits || liveId !== liveKits.current) liveKits.current = result.kits ? liveId : undefined;
      setData(previous => ({
        ...result,
        kits: result.kits ? { ...previous.kits, ...result.kits } : previous.kits,
        skins: result.skins ? { ...previous.skins, ...result.skins } : previous.skins,
      }));
      setError("");
    }

    queue.current = queue.current.then(() => send());
    return queue.current;
  }, [initial.teamId]);

  useEffect(() => {
    clock.current = { server: initial.now, local: performance.now() };
    function visible() {
      if (!document.hidden) void request();
    }
    document.addEventListener("visibilitychange", visible);
    return () => document.removeEventListener("visibilitychange", visible);
  }, [initial.now, request]);

  useEffect(() => {
    if (denied) return;
    const live = data.races.find(inProgress);
    const next = data.races.find(r => r.start > data.now);
    let timer: ReturnType<typeof setTimeout>;
    const deadline = live?.state
      ? live.start + (live.state.tick + 1) * CX_TICK_MS
      : next?.start;
    if (!deadline && !error) return;
    // Nothing changes between two closed five-second windows. Stagger clients
    // slightly after the deadline and only fetch another frame then.
    const wait = error ? 3000 : Math.max(250, Math.min(2_000_000_000, deadline! - now() + 60 + Math.random() * 150));
    let active = true;
    async function refresh() {
      if (document.hidden) return;
      await request();
      // Fallback when consecutive network errors leave the visible state identical.
      if (active) timer = setTimeout(refresh, 4000);
    }
    timer = setTimeout(refresh, wait);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [data, denied, error, now, request]);

  return { data, error, denied, saving, now, request };
}

type Pilot = ReturnType<typeof usePilot>;

function Lineup({ course, roster, registered, onPick, saving, withdraw }: {
  course: CxCourse;
  roster: CxRider[];
  registered?: CxRider[];
  onPick: (team: CxRider[]) => void;
  saving?: boolean;
  withdraw?: () => void;
}) {
  const sorted = roster.map(rider => ({ rider, fit: cxCourseFit(course, rider) }))
    .sort((a, b) => b.fit - a.fit).map(entry => entry.rider);
  const [size, setSize] = useState(registered?.length || 4);
  const [selection, select] = useState(() => (registered?.length ? registered : sorted.slice(0, 4)).map(r => r.id));
  // Retain the reserved bibs when reducing and then expanding a line-up.
  const available = selection.filter(id => sorted.some(r => r.id === id));
  const order = [...available, ...sorted.filter(r => !available.includes(r.id)).map(r => r.id)];
  const count = Math.min(size, order.length);
  const team = order.slice(0, count).map(id => sorted.find(r => r.id === id)!);
  const valid = team.length >= 2 && team.length <= 4 && new Set(team.map(r => r.id)).size === team.length;
  const unchanged = registered?.length === team.length && registered.every((r, i) => r.id === team[i].id);
  function replace(index: number, riderId: string) {
    const from = order.indexOf(riderId);
    if (from < count) return;
    const next = order.slice();
    [next[index], next[from]] = [next[from], next[index]];
    select(next.slice(0, 4));
  }
  return (
    <section className={css.pad}>
      <div className={css.split}>
        <h3>{registered?.length ? "Équipe inscrite" : "Choisis ton équipe"}</h3>
        <span className={css.muted}>Trié par affinité avec le circuit</span>
      </div>
      {roster.length > 2 && <div className={css.buttons} role="group" aria-label="Nombre de coureurs">
        <span className={css.muted} style={{ alignSelf: "center" }}>Nombre de coureurs</span>
        {[2, 3, 4].filter(n => n <= roster.length).map(n =>
          <button key={n} disabled={saving} aria-pressed={count === n} onClick={() => setSize(n)}>{n}</button>)}
      </div>}
      {roster.length < 2 ? <p>Il faut deux coureurs disponibles pour s’inscrire.</p> :
        <div className={css.pair}>
          {(unchanged ? registered : team).map((rider, i) => (
            <div key={i} className={css.pick}>
              <label>
                <span className={css.bib} style={{ background: cxTags[i] }}>{i + 1}</span>
                <select aria-label={"Coureur " + (i + 1)} value={rider.id} disabled={saving}
                  onChange={event => replace(i, event.target.value)}>
                  {sorted.map(r => <option key={r.id} value={r.id} disabled={r.id !== rider.id && team.some(t => t.id === r.id)}>
                    {r.name} · TER {r.ter} · REL {r.rel}
                  </option>)}
                </select>
              </label>
              <div className={css.attributes}>
                <span className={css.ratings}>TER {rider.ter} · REL {rider.rel}</span>
                <span>PLA {Math.round(rider.flat)} · ACC {Math.round(rider.acceleration)} · SPR {Math.round(rider.sprint)}</span>
                <span>VAL {Math.round(rider.hills)} · MON {Math.round(rider.mountain)} · DES {Math.round(rider.downhill ?? rider.ter)}</span>
                <span>END {Math.round(rider.endurance)} · RES {Math.round(rider.resistance)}</span>
              </div>
            </div>
          ))}
        </div>}
      <p className={css.muted}>Notes expérimentales · TER pour le pilotage sur terre, REL pour les relances.</p>
      <div className={css.footer}>
        {!unchanged && <button className={css.cta} disabled={saving || !valid} onClick={() => valid && onPick(team)}>
          {!registered ? "Démarrer l’essai" : registered.length ? "Modifier mon équipe" : "Inscrire mon équipe"}
        </button>}
        {!!registered?.length && <button disabled={saving} onClick={withdraw}>Retirer mon équipe</button>}
        {registered && <small>Notes figées à l’inscription. L’IA dirige tes coureurs en ton absence.</small>}
      </div>
    </section>
  );
}

function Preview({ course, name, subtitle }: { course: CxCourse; name: string; subtitle: string }) {
  return <>
    <div className={css.heading}>
      <div><small>{subtitle}</small><h2>{name}</h2></div>
      <strong>4 tours · 8 min</strong>
    </div>
    <div className={css.preview}>
      <CyclocrossScene riders={[]} teamId="" sector={courses[course].sector} running={false} />
    </div>
    <div className={css.comment}>
      <strong>{courses[course].name}</strong> · {courses[course].hint}
    </div>
  </>;
}

const slotDay = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris", weekday: "short", day: "numeric", month: "short",
});
const slotHour = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit" });

function RaceMenu({ data, current, onChoose }: {
  data: CxPilotData;
  current?: string;
  onChoose: (id: string) => void;
}) {
  const starts = data.races.filter(r => r.start > data.now).slice(0, 2);
  const live = data.races.find(inProgress);
  const [expanded, setExpanded] = useState(false);
  const compact = !!live && current === live.id;
  const latest = data.races.findLast(r => r.state?.tick === CX_TICKS);
  const winner = latest?.state?.riders.find(r => r.id === latest.state?.standings[0]?.id);
  return <aside className={css.calendar} data-compact={compact} data-open={expanded} aria-label="Calendrier et résultats du cyclo-cross">
    <div className={css.cxBrand}>
      <div>
        <span className={css.pilotLabel}>Test privé</span>
        <h1>Cyclo-cross</h1>
      </div>
      {compact && <button className={css.toggleProgram} type="button" aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}>Calendrier {expanded ? "▴" : "▾"}</button>}
      <button type="button" className={css.practiceButton} aria-pressed={current === "practice"} onClick={() => onChoose("practice")}>
        Essai solo
      </button>
    </div>
    <div className={css.program}>
      <div className={css.sectionLabel}><b>Calendrier</b><span>Heure de Paris</span></div>
      {live && <button className={css.liveSlot} aria-pressed={current === live.id} onClick={() => { setExpanded(false); onChoose(live.id); }}>
        <span>En direct</span><b>{live.name}</b>
      </button>}
      {starts.length ? <div className={css.slots}>
        {starts.map(race => {
          const entered = race.riders.some(r => r.teamId === data.teamId);
          return <button key={race.id} className={css.slot} onClick={() => onChoose(race.id)}
            aria-pressed={current === race.id}>
            <span>{slotDay.format(race.start)}</span>
            <time dateTime={new Date(race.start).toISOString()}>{slotHour.format(race.start)}</time>
            <span>{entered && <span aria-hidden="true">✓ </span>}{entered ? "Inscrit" : "À venir"}</span>
          </button>;
        })}
      </div> : <p className={css.muted}>Aucun autre départ cette saison.</p>}
      {starts.length > 0 && <p className={css.courseName}>{starts[0].name}</p>}
      <div className={css.sectionLabel}><b>Résultats</b>{latest && <span>{slotDay.format(latest.start)} · {slotHour.format(latest.start)}</span>}</div>
      {latest && winner ? <button className={css.resultSlot} onClick={() => onChoose(latest.id)}
        aria-pressed={current === latest.id}>
        <span className={css.firstPlace} aria-hidden="true">1</span>
        <span><b>{winner.name}</b><span>{latest.name}</span></span>
        <span aria-hidden="true">›</span>
      </button> : <p className={css.muted}>Aucune manche terminée.</p>}
    </div>
    <p className={css.pilotNote}>Les résultats sont remplacés à chaque arrivée. Aucun impact sur la route.</p>
  </aside>;
}

function Calendar({ pilot }: { pilot: Pilot }) {
  const { data, request, saving } = pilot;
  const preferred = data.races.find(inProgress) ?? data.races.find(r => r.start > data.now) ?? data.races.at(-1);
  const [selection, select] = useState(preferred?.id);
  const race = data.races.find(r => r.id === selection) ?? preferred;
  const practice = selection === "practice";
  const registered = race?.riders.filter(rider => rider.teamId === data.teamId) ?? [];
  return <div className={css.layout}>
    <RaceMenu key={"program-" + (practice ? "practice" : race?.id)} data={data} current={practice ? "practice" : race?.id} onChoose={select} />
    {practice ? <Practice data={data} /> : !race ?
      <p className={css.pad}>Aucune manche programmée. L’essai solo est disponible.</p> :
      <article key={race.id} className={css.card}>
        {race.state ? <>
          <RaceRoom key={race.id} teamId={data.teamId} name={race.name} initial={race.state}
            live={{ race, request, now: pilot.now }} />
          {race.state.tick === CX_TICKS && <Ranking race={race} teamId={data.teamId} />}
        </> : <>
          <Preview course={race.course} name={race.name} subtitle={formatRace.format(race.start) + " · Paris"} />
          {race.start > data.now ? <>
            {!!registered.length && <CxStartPlan key={"plan-" + registered.map(r => r.id).join()} teamId={data.teamId} raceId={race.id} own={registered} />}
            <Lineup key={registered.map(r => r.id).join()} course={race.course} roster={data.roster} registered={registered}
              saving={saving} onPick={team => request({ kind: "register", raceId: race.id, riderIds: team.map(r => r.id) })}
              withdraw={() => request({ kind: "register", raceId: race.id, riderIds: [] })} />
            <details className={css.details}>
              <summary>Liste de départ · {race.riders.length} coureurs</summary>
              {race.riders.map(r => <div key={r.id} className={css.row}><b>{r.name}</b><span>{r.teamName}</span></div>)}
            </details>
          </> : <p className={css.pad}>Aucune équipe engagée sur cette manche.</p>}
        </>}
      </article>}
  </div>;
}

function Practice({ data }: { data: CxPilotData }) {
  const [course, change] = useState<CxCourse>("prairie");
  const [ride, setRide] = useState<CxState>();
  const field = practiceField();
  const fallback = data.roster.length < 2;
  if (ride) return <article className={css.card}>
    <RaceRoom initial={ride} name={courses[course].name} teamId={ride.riders[0].teamId} exit={() => setRide(undefined)} />
  </article>;
  return <article className={css.card}>
    <div className={css.buttons} role="group" aria-label="Parcours d’essai">
      {(Object.keys(courses) as CxCourse[]).map(id =>
        <button key={id} aria-pressed={course === id} onClick={() => change(id)}>{courses[id].name}</button>)}
    </div>
    <Preview course={course} name="Cross du Moulin" subtitle="Essai solo · Hors classement" />
    {fallback && <p className={css.comment}>Quatre coureurs fictifs sont disponibles pour cet essai.</p>}
    <Lineup key={course} course={course} roster={fallback ? field.slice(0, 4) : data.roster}
      onPick={team => setRide(createCxState(course, [...team, ...field.slice(4)], 4))} />
  </article>;
}

function Ranking({ race, teamId }: { race: CxRace; teamId: string }) {
  const [teams, setTeams] = useState(true);
  const rows = standingsFor([race], teams);
  return <details className={css.details}>
    <summary>Points de la manche</summary>
    <div className={css.buttons}>
      <button aria-pressed={teams} onClick={() => setTeams(true)}>Équipes</button>
      <button aria-pressed={!teams} onClick={() => setTeams(false)}>Coureurs</button>
    </div>
    {rows.map((row, i) => <div key={row.id} className={css.row} data-own={teamId === row.teamId}>
      <strong>{i + 1}. {row.name}</strong><b>{row.points} pts</b>
    </div>)}
    <p className={css.comment}>Les équipes virtuelles ne marquent pas de points.</p>
  </details>;
}

export function CyclocrossPilot({ initial }: { initial: CxPilotData }) {
  const pilot = usePilot(initial);
  if (pilot.denied) return <p>Accès indisponible.</p>;
  return <div className={css.pilot}>
    {pilot.error && <div className={css.alert} role="alert">{pilot.error}
      <button onClick={() => pilot.request()}>Actualiser</button>
    </div>}
    <CxTeamKits.Provider value={pilot.data.kits}>
      <CxRiderSkins.Provider value={pilot.data.skins}>
        <Calendar pilot={pilot} />
      </CxRiderSkins.Provider>
    </CxTeamKits.Provider>
  </div>;
}
