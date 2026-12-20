import { useId, useState } from "react";
import { cxSectorIndex, cxSectorProfiles, cxSectorWeights } from "@/lib/game/cyclocross-terrain";
import { CX_SECTOR_TICKS, CX_TICKS, type CxCourse, type CxRider } from "@/lib/game/cyclocross-types";
import { CxSectorDetails, CxTerrainRating } from "./cyclocross-rating";
import css from "./cyclocross-terrain-preview.module.css";

const skillNames = {
  ter: "Pilotage sur terre", rel: "Relance", flat: "Plat", sprint: "Sprint",
  acceleration: "Accélération", resistance: "Résistance", endurance: "Endurance",
  hills: "Vallons", mountain: "Montagne", downhill: "Descente",
};

const decimal = (n: number) => n.toFixed(1).replace(".", ",");

type Props = {
  tick: number;
  rider: CxRider;
  course: CxCourse;
  own: CxRider[];
  onSelect: (id: string) => void;
};

export function TerrainPreview({ tick, rider, course, own, onSelect }: Props) {
  const panel = useId();
  // Pin the chosen surface while the race moves on. The live cards keep updating.
  const [picked, setPicked] = useState<string>();
  const [hover, setHover] = useState<string>();
  const active = cxSectorIndex(tick);
  const next = tick + CX_SECTOR_TICKS < CX_TICKS ? cxSectorIndex(tick + CX_SECTOR_TICKS) : null;
  const sectors = cxSectorProfiles(course);
  const selected = sectors.find(p => p.label === picked);
  const peek = hover !== picked && sectors.find(p => p.label === hover);

  function close() { setPicked(undefined); setHover(undefined); }
  return <div className={css.preview} onPointerLeave={() => setHover(undefined)}
    onKeyDown={e => { if (e.key === "Escape") close(); }}>
    <div className={css.cards} role="group" aria-label="Aptitudes par terrain">
      {sectors.map((part, index) => {
        const current = index === active;
        const upcoming = index === next;
        const open = part.label === picked || part.label === hover;
        return <div key={part.label} role="group" data-current={current} data-next={upcoming}
          aria-label={current ? "Passage actuel" : upcoming ? "Prochain passage" : part.label}>
          <button type="button" aria-expanded={open} aria-controls={open ? (part.label === picked ? panel : panel + "-tip") : undefined}
            onPointerEnter={e => { if (e.pointerType === "mouse") setHover(part.label); }}
            onPointerLeave={() => setHover(undefined)}
            onClick={() => {
              if (picked === part.label) close();
              else { setHover(undefined); setPicked(part.label); }
            }}>
            <span>{part.label}</span>
            <CxTerrainRating rider={rider} course={course} part={part} scale />
            {current ? <em>En cours</em> : upcoming ? <em>À suivre</em> : null}
          </button>
        </div>;
      })}
    </div>
    {peek && <div id={panel + "-tip"} role="tooltip" className={css.peek}>
      <strong>{peek.label} · <CxTerrainRating rider={rider} course={course} part={peek} scale /></strong>
      <CxSectorDetails rider={rider} course={course} part={peek} />
      {cxSectorWeights(rider, course, peek).map(({ key, label, value, weight }) =>
        <span key={key}>{label} {Math.round(value)} × <strong>{decimal(weight * 100)} %</strong></span>)}
    </div>}
    {selected && <div id={panel} className={css.detail}>
      <div className={css.header}>
        <strong>{selected.label} · <CxTerrainRating rider={rider} course={course} part={selected} scale /></strong>
        <button type="button" onClick={close}>Fermer</button>
      </div>
      <CxSectorDetails rider={rider} course={course} part={selected} />
      <div className={css.team} role="group" aria-label="Comparer mes coureurs">
        {own.map((r, i) => <button type="button" key={r.id} aria-pressed={r.id === rider.id}
          onClick={() => onSelect(r.id)} title={r.name}>
          <span>{i + 1} · {r.name}</span>
          <CxTerrainRating rider={r} course={course} part={selected} />
        </button>)}
      </div>
      <div className={css.header}><b>{rider.name}</b><span>Poids des notes</span></div>
      {cxSectorWeights(rider, course, selected).map(({ key, label, value, weight }) =>
        <div className={css.row} key={key}>
          <b>{label}</b><span>{skillNames[key]}</span><b>{Math.round(value)}</b>
          <span className={css.bar} aria-hidden="true"><i style={{ width: weight * 100 + "%" }} /></span>
          <strong>{decimal(weight * 100)} %</strong>
        </div>)}
      <p>Le circuit et le passage déterminent cette note sur 100. L’effort, la fatigue et la position modifient ensuite la performance.</p>
      <p>ACC aide à attaquer et à contrer, SPR à sprinter. END et RES limitent la fatigue. RES aide aussi à récupérer la réserve d’attaque.</p>
    </div>}
  </div>;
}
