import { useId, useState } from "react";
import {
  cxAbility, cxCoursePassages, cxTerrain, cxTerrainWeights, type Terrain,
} from "@/lib/game/cyclocross-terrain";
import { CX_TICKS, type CxCourse, type CxRider } from "@/lib/game/cyclocross-types";
import css from "./cyclocross-terrain-preview.module.css";

const skillNames = {
  ter: "Pilotage sur terre", rel: "Relance", flat: "Plat", sprint: "Sprint",
  acceleration: "Accélération", resistance: "Résistance", endurance: "Endurance",
  hills: "Vallons", mountain: "Montagne", downhill: "Descente",
};

function title(part: Terrain) {
  return part.label + (part.grade ? " " + (part.grade > 0 ? "+" : "−") + Math.abs(part.grade) + " %" : "");
}

const decimal = (n: number) => n.toFixed(1).replace(".", ",");

type Props = {
  terrain: Terrain;
  rider: CxRider;
  course: CxCourse;
  own: CxRider[];
  onSelect: (id: string) => void;
};

export function TerrainPreview({ terrain, rider, course, own, onSelect }: Props) {
  const panel = useId();
  // Pin the chosen surface while the race moves on. The live cards keep updating.
  const [picked, setPicked] = useState<string>();
  const [hover, setHover] = useState<string>();
  const next = terrain.nextTick < CX_TICKS ? cxTerrain(course, terrain.nextTick) : null;
  const passages = cxCoursePassages(course);
  const selected = passages.find(p => p.label === picked);
  const peek = hover !== picked && passages.find(p => p.label === hover);
  const rating = (r: CxRider, p: Terrain) => decimal(cxAbility(r, course, p).score);

  function close() { setPicked(undefined); setHover(undefined); }
  return <div className={css.preview} onPointerLeave={() => setHover(undefined)}
    onKeyDown={e => { if (e.key === "Escape") close(); }}>
    <div className={css.cards} role="group" aria-label="Aptitudes par terrain">
      {passages.map(part => {
        const current = part.label === terrain.label;
        const upcoming = part.label === next?.label;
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
            <span>{title(part)}</span>
            <b>{rating(rider, part)}<span>/100</span></b>
            {current ? <em>En cours</em> : upcoming ? <em>À suivre</em> : null}
          </button>
        </div>;
      })}
    </div>
    {peek && <div id={panel + "-tip"} role="tooltip" className={css.peek}>
      <b>{title(peek)} · {rating(rider, peek)}/100</b>
      {cxTerrainWeights(rider, course, peek).map(({ key, label, value, weight }) =>
        <span key={key}>{label} {Math.round(value)} × <strong>{decimal(weight * 100)} %</strong></span>)}
    </div>}
    {selected && <div id={panel} className={css.detail}>
      <div className={css.header}>
        <strong>{title(selected)} · {rating(rider, selected)}/100</strong>
        <button type="button" onClick={close}>Fermer</button>
      </div>
      <div className={css.team} role="group" aria-label="Comparer mes coureurs">
        {own.map((r, i) => <button type="button" key={r.id} aria-pressed={r.id === rider.id}
          onClick={() => onSelect(r.id)} title={r.name}>
          <span>{i + 1} · {r.name}</span>
          <b>{rating(r, selected)}</b>
        </button>)}
      </div>
      <div className={css.header}><b>{rider.name}</b><span>Poids des notes</span></div>
      {cxTerrainWeights(rider, course, selected).map(({ key, label, value, weight }) =>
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
