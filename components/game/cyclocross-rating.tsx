import type { CxCourse, CxRider } from "@/lib/game/cyclocross-types";
import { cxAbility, type Terrain } from "@/lib/game/cyclocross-terrain";
import { getRiderRatingColorClasses } from "@/lib/game/rider-rating-colors";
import css from "./cyclocross-rating.module.css";

export function CxTerrainRating({ rider, course, part, scale }: {
  rider: CxRider; course: CxCourse; part: Terrain; scale?: boolean;
}) {
  // Choose the same tier as the displayed tenth, including at a rounding boundary.
  const score = cxAbility(rider, course, part).score.toFixed(1);
  return <b className={css.value + " " + getRiderRatingColorClasses(Number(score))}>
    {score.replace(".", ",")}{scale && <span>/100</span>}
  </b>;
}
