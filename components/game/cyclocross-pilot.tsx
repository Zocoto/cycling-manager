"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createCxState, cxCourseFit } from "@/lib/game/cyclocross-engine";
import {
  CX_TICKS, CX_TICK_MS, type CxCourse, type CxFrame, type CxPilotData, type CxRace,
  type CxRequest, type CxRider, type CxState,
} from "@/lib/game/cyclocross-types";
import { courses, practiceField, standingsFor } from "./cyclocross-model";
import { CyclocrossScene, CxTeamKits, CxRiderSkins, cxTags } from "./cyclocross-scene";
import { RaceRoom } from "./cyclocross-room";
import css from "./cyclocross-pilot.module.css";

const formatRace = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
});

function inProgress(race: CxRace) {
  return race.state && race.state.tick < CX_TICKS;
}

export function mergeCxFrame(data: CxPilotData, delta: CxFrame): CxPilotData {
  if (data.teamId !== delta.teamId) return data;
  return {
    ...data, now: delta.now,
    races: data.races.map(race => {
      if (race.id !== delta.raceId || !race.state || race.state.tick > delta.frame.tick) return race;
      return { ...race, myOrders: delta.myOrders, state: { ...race.state, ...delta.frame } };
    }),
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

function Calendar({ pilot }: { pilot: Pilot }) {
  const { data, request, saving } = pilot;
  const preferred = data.races.find(inProgress) ?? data.races.find(r => r.start > data.now) ?? data.races.at(-1);
  const [selection, select] = useState(preferred?.id);
  const race = data.races.find(r => r.id === selection) ?? preferred;
  if (!race) return <div className={css.pad}>Aucune manche programmée. L’essai solo est disponible.</div>;
  const myRiders = (r: CxRace) => r.riders.filter(rider => rider.teamId === data.teamId);
  const registered = myRiders(race);
  const status = (r: CxRace) => {
    if (inProgress(r)) return "En direct";
    if (r.state) return "Résultats";
    if (r.start <= data.now) return "Sans partants";
    return myRiders(r).length ? "Inscrit" : "À venir";
  };
  return <div className={css.layout}>
    <aside className={css.calendar}>
      <small>Calendrier · Heure de Paris</small>
      <select aria-label="Manche du calendrier" value={race.id} onChange={event => select(event.target.value)}>
        {data.races.map(r => <option key={r.id} value={r.id}>{formatRace.format(r.start)} · {r.name} · {status(r)}</option>)}
      </select>
      <div>
        {data.races.map(r => <button key={r.id} onClick={() => select(r.id)} aria-pressed={r.id === race.id}>
          <span>{formatRace.format(r.start)}</span><b>{r.name}</b>
          <span>{courses[r.course].name} · {status(r)}</span>
        </button>)}
      </div>
    </aside>
    <article key={race.id} className={css.card}>
      {race.state ? <RaceRoom key={race.id} teamId={data.teamId} name={race.name} initial={race.state}
        live={{ race, request, now: pilot.now }} /> :
        <>
          <Preview course={race.course} name={race.name} subtitle={formatRace.format(race.start) + " · Paris"} />
          {race.start > data.now ? <>
            <Lineup key={registered.map(r => r.id).join()} course={race.course} roster={data.roster} registered={registered}
              saving={saving} onPick={team => request({ kind: "register", raceId: race.id, riderIds: team.map(r => r.id) })}
              withdraw={() => request({ kind: "register", raceId: race.id, riderIds: [] })} />
            <details className={css.details}>
              <summary>Liste de départ · {race.riders.length} coureurs</summary>
              {race.riders.map(r => <div key={r.id} className={css.row}><b>{r.name}</b><span>{r.teamName}</span></div>)}
            </details>
          </> : <p className={css.pad}>Aucune équipe engagée sur cette manche.</p>}
        </>}
    </article>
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
      onPick={team => setRide(createCxState(course, [...team, ...field.slice(4)]))} />
  </article>;
}

function Ranking({ data }: { data: CxPilotData }) {
  const [teams, setTeams] = useState(false);
  const rows = standingsFor(data.races, teams);
  return <article className={css.card}>
    <div className={css.buttons}>
      <button aria-pressed={!teams} onClick={() => setTeams(false)}>Coureurs</button>
      <button aria-pressed={teams} onClick={() => setTeams(true)}>Équipes</button>
    </div>
    <div className={css.heading}><h2>Coupe de cyclocross</h2><strong>Vic. · Points CX</strong></div>
    {!rows.length && <p className={css.pad}>Le classement s’ouvrira à l’arrivée de la première manche.</p>}
    {rows.map((row, i) => <div key={row.id} className={css.row} data-own={data.teamId === row.teamId}>
      <strong>{i + 1}. {row.name}</strong><span>{row.wins} · <b>{row.points} pts</b></span>
    </div>)}
    <p className={css.comment}>Seuls les coureurs des équipes inscrites cumulent des points. Les équipiers virtuels sont hors classement.</p>
  </article>;
}

export function CyclocrossPilot({ initial }: { initial: CxPilotData }) {
  const pilot = usePilot(initial);
  const [tab, setTab] = useState("Calendrier");
  const live = pilot.data.races.find(inProgress);
  if (pilot.denied) return <p>Accès indisponible.</p>;
  return <div className={css.pilot}>
    <header className={css.banner}>
      <div>
        <span className={css.badge}>Test privé</span>
        <h1>Cyclocross</h1>
      </div>
      <p>Points et énergie propres au cyclocross. Aucun impact sur la route.</p>
    </header>
    <nav className={css.buttons} aria-label="Cyclocross">
      {["Calendrier", "Essai solo", "Classement"].map(label =>
        <button key={label} aria-pressed={tab === label} onClick={() => setTab(label)}>
          {label}{label === "Calendrier" && live ? " • Direct" : ""}
        </button>)}
    </nav>
    {pilot.error && <div className={css.alert} role="alert">{pilot.error}
      <button onClick={() => pilot.request()}>Actualiser</button>
    </div>}
    <CxTeamKits.Provider value={pilot.data.kits}>
      <CxRiderSkins.Provider value={pilot.data.skins}>
        {tab === "Calendrier" ? <Calendar pilot={pilot} /> : tab === "Essai solo" ?
          <Practice data={pilot.data} /> : <Ranking data={pilot.data} />}
      </CxRiderSkins.Provider>
    </CxTeamKits.Provider>
  </div>;
}
