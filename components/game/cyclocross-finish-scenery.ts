import { CX_TICKS, CX_TICK_MS } from "@/lib/game/cyclocross-types";

// Keep the last part of the lap in sync with the same deadline as the DS
// countdown. In practice, resuming starts a new timer for the unfinished tick.
export type CxApproach = { tick: number; next: number; start: number; fraction: number };

export function cxApproach(previous: CxApproach | undefined, tick: number, next: number, now: number): CxApproach {
  const prior = previous?.tick === tick ? previous : undefined;
  const start = prior && prior.next === next ? prior.start : prior?.fraction ?? 0;
  const remaining = next ? Math.max(0, Math.min(1, (next - now) / CX_TICK_MS)) : 1;
  return { tick, next, start, fraction: Math.max(prior?.fraction ?? 0, 1 - remaining * (1 - start)) };
}

export function cxFinishScenery(phase: number, width: number, reduced: boolean) {
  // The tracking camera passes the red pennant, then cuts to the stationary
  // finish camera shortly before the result. No crossing until the final tick.
  const ticks = Math.max(0, CX_TICKS - phase);
  const seconds = ticks * CX_TICK_MS / 1000;
  const fixed = reduced ? ticks <= 1 : seconds <= 0.8;
  const flag = width * (0.63 + (ticks - 3) * 0.95);
  return {
    flag, fixed,
    leadIn: fixed && !reduced ? seconds * width * 0.26 : 0,
    barriers: fixed ? -width : flag + width * 0.31,
    relief: Math.min(1, Math.max(0, (ticks - 2) / 1.4)),
  };
}

type Finish = ReturnType<typeof cxFinishScenery>;

/** Both verges and the paint sit behind the bikes and the bib callouts. */
export function drawCxFinish(ctx: CanvasRenderingContext2D, w: number, h: number,
  track: (x: number) => number, finish: Finish) {
  const ink = "#123b36", paper = "#fff8df", gold = "#ffc658", red = "#d03c2d";
  const panel = Math.round(h * 0.31);
  const height = Math.round(h * 0.07);
  const rect = (color: string, x: number, y: number, width: number, height: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
  };
  const shape = (color: string, ...p: number[]) => {
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };
  ctx.save();
  // Modular sponsor boards follow the same grade on both sides. Anchor the
  // pattern to the finish post once the camera stops tracking the bunch.
  const line = w * 0.62;
  const origin = finish.fixed ? line : finish.barriers;
  const first = finish.fixed ? Math.floor(-origin / panel) : Math.max(0, Math.floor(-origin / panel));
  for (let i = first; origin + i * panel < w; i++) {
    const x = origin + i * panel, y = track(x), rise = track(x + panel) - y;
    const style = (i % 4 + 4) % 4;
    const color = [ink, paper, "#a83525", paper][style];
    const stripe = [gold, red, paper, ink][style];
    ctx.save();
    ctx.transform(1, rise / panel, 0, 1, x, y);
    if (style === 0 || style === 2) {
      rect(ink, 7, -height * 2.45, 1.8, height * 1.6);
      shape(style === 0 ? gold : red, 8, -height * 2.45, 25, -height * 2.2, 8, -height * 1.8);
    }
    for (const top of [-height + 1, h * 0.444]) {
      rect("#384846", 0, top, panel + 0.5, height + 3);
      rect(color, 1, top + 1, panel - 2, height - 1);
      rect("#fffce1", 0, top, panel, 1.2);
      rect("#ffffff65", 1, top + 2, 1.5, height - 3);
      for (let j = 0; j < 3; j++) {
        const a = panel / 2 + (j - 1.6) * height * 0.65;
        const b = top + height * 0.54;
        shape(stripe, a, b - height * 0.28, a + 4, b - height * 0.28,
          a + 7, b, a + 4, b + height * 0.28, a, b + height * 0.28, a + 3, b);
      }
    }
    ctx.restore();
  }
  const belowBibs = Math.max(51, h * 0.29) + 13;
  if (finish.flag > -35 && finish.flag < w + 35) {
    const x = finish.flag, y = track(x), size = h * 0.16;
    const top = Math.max(belowBibs, y - size - 3);
    rect(ink, x - 1.5, top - 1, 3, y - top + 3);
    ctx.translate(x, top);
    ctx.scale(size / 30, Math.max(15, y - top) / 30);
    rect(ink, -20, -2, 40, 4);
    shape(paper, -19, 0, 19, 0, 0, 30);
    shape("#ed3125", -16, 1, 16, 1, 0, 26);
    shape("#a21f1c", 16, 1, 0, 26, 2, 7);
    shape(paper, -9, 5, 0, 9, 9, 5, 0, 15);
  } else if (finish.fixed) {
    const y = track(line), depth = h * 0.45;
    const unit = Math.round(h * 0.03);
    // Crisp paint across the track. The middle seam is the timing line.
    rect("#132c29", line - 2 * unit - 2, y, unit * 4 + 4, depth);
    rect(paper, line - 2 * unit - 1, y, 4 * unit + 2, depth);
    for (let r = 0; r < depth / unit; r++) {
      for (let c = r % 2; c < 4; c += 2) {
        rect("#16272a", line + (c - 2) * unit, y + r * unit, unit, Math.min(unit, depth - r * unit));
      }
    }
    rect("#ffbb42", line - 1, y, 2, depth);
    // Set the flag and its mast on the far verge so the winner stays visible.
    const top = Math.max(belowBibs, y - h * 0.19);
    rect(ink, line - 3.5, top - 4, 7, y - top + 6);
    rect(gold, line - 1.5, top - 4, 3, y - top + 4);
    rect(ink, line - 7, y - 5, 14, 7);
    rect(gold, line - 4, y - 4, 8, 3);
    rect(ink, line - 6, y + depth - 2, 12, height + 2);
    rect(gold, line - 3, y + depth, 6, height);
    ctx.translate(line + 2, top);
    ctx.scale(h / 190, (y - top - height * 0.45) / 24);
    const wave = [0, -1.5, -2.2, -2, -1, 1, 2, 2.2, 1];
    for (let i = 0; i < 8; i++) {
      const x = 5 * i;
      const a = wave[i], b = wave[i + 1];
      shape(paper, x, a, x + 5.3, b, x + 5.3, b + 24, x, a + 24);
      for (let j = i % 2; j < 4; j += 2) {
        const t = 2 + j * 5;
        shape("#142324", x, t + a, x + 5.2, t + b, x + 5.2, t + b + 5, x, t + a + 5);
      }
    }
  }
  ctx.restore();
}
