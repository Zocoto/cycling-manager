import { CX_SECTOR_TICKS, CX_TICK_MS, type CxCourse, type CxRider } from "@/lib/game/cyclocross-types";
import { cxAbility, cxSectorScore, type CxSectorProfile, type Terrain } from "@/lib/game/cyclocross-terrain";
import { getRiderRatingColorClasses } from "@/lib/game/rider-rating-colors";
import css from "./cyclocross-rating.module.css";

export function CxTerrainRating({ rider, course, part, scale }: {
  rider: CxRider; course: CxCourse; part: CxSectorProfile; scale?: boolean;
}) {
  // Choose the same tier as the displayed tenth, including at a rounding boundary.
  const score = cxSectorScore(rider, course, part).toFixed(1);
  return <b className={css.value + " " + getRiderRatingColorClasses(Number(score))}>
    {score.replace(".", ",")}{scale && <span>/100</span>}
  </b>;
}

export function CxSectorDetails({ rider, course, part, compact }: {
  rider: CxRider; course: CxCourse; part: CxSectorProfile; compact?: boolean;
}) {
  const rating = (terrain: Terrain) => cxAbility(rider, course, terrain).score.toFixed(1).replace(".", ",");
  if (part.finish) return <span className={css.parts}>Sprint final · {rating(part.finish)}</span>;
  if (part.parts.length < 2) return null;
  return <span className={css.parts}>
    {part.parts.map(({ terrain, share }) => <span key={terrain.label}>
      {terrain.label} {terrain.grade > 0 ? "+" : "−"}{Math.abs(terrain.grade)} %
      {!compact && <> · {share * CX_SECTOR_TICKS * CX_TICK_MS / 1000} s</>} · <b>{rating(terrain)}</b>
    </span>)}
  </span>;
}
