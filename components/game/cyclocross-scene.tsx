"use client";

import { createContext, useCallback, useContext, useEffect, useRef } from "react";
import { cxGroups } from "@/lib/game/cyclocross-groups";
import { CX_TICKS, type CxCourse, type CxKit, type CxRider, type CxSkin, type CxStanding } from "@/lib/game/cyclocross-types";
import { cxFallbackKit, cxKitImages, makeCxKit, type CxKitArt } from "./cyclocross-kit";
import { cxFinishFrame, cxFinishPlan, type CxFinishPlayback } from "./cyclocross-finish";
import { cxApproach, cxFinishScenery, drawCxFinish, type CxApproach } from "./cyclocross-finish-scenery";
import { CxInspector, type CxInspection } from "./cyclocross-inspect";
import { cxSignal, type CxSignal } from "./cyclocross-signals";

export const CxTeamKits = createContext<Record<string, CxKit> | undefined>(undefined);
export const CxRiderSkins = createContext<Record<string, CxSkin> | undefined>(undefined);
type ArtEntry = { key: string; art: CxKitArt; ready?: Promise<void> };

export const cxTags = ["#086649", "#a33916", "#2a55a1", "#78409a"];
const { PI, sin, cos } = Math;
const limit = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max));

interface SceneProps {
  riders: CxRider[];
  standings?: CxStanding[];
  teamId: string;
  sector: number;
  running: boolean;
  focusedId?: string;
  onSelectRider?: (id: string) => void;
  groupFocus?: boolean;
  course?: CxCourse;
  grade?: number;
  tick?: number;
  next?: number;
  now?: () => number;
  finish?: CxFinishPlayback;
}

// Keep the original +8% bank as the preview. Limit its visual height so the
// outermost lane and the name tags still fit, even on a steep descent.
export function cxTalusProfile(grade = 8) {
  const rise = .103 * limit(grade / 8, -1.15, 1.15);
  const relief = limit(grade / 2, -1, 1);
  return (f: number) => .50 - rise * Math.tanh((f - .52) * 7) + relief * (.025 * sin(f * 11) + .015 * sin(f * 18));
}

interface ScenePosition {
  x: number;
  lane: number;
  scale: number;
}

function takingTurn(row: CxStanding) {
  return !row.dropping && row.action === "pull" && (row.appliedEffort ?? row.effort) > 0;
}

// Arrange each bunch independently. The official time order still determines
// the gaps and the finishing sequence. Never infer fatigue from a hidden gauge.
function formation(members: CxStanding[]) {
  const front: CxStanding[] = [];
  const bunch: CxStanding[] = [];
  const rear: CxStanding[] = [];
  for (const row of members) {
    if (row.dropping) rear.push(row);
    else if (takingTurn(row)) front.push(row);
    else bunch.push(row);
  }
  return { line: [...front, ...bunch, ...rear], turns: front.length };
}

// A bicycle occupies 48 drawing units. Fit the whole field into the camera,
// then spend spare width on the real breaks between groups, not on rank.
export function cxFieldPositions(standings: CxStanding[], width: number, height: number, sector: number, focusedId?: string, groupFocus = false) {
  const groups = cxGroups(standings);
  const positions = new Map<string, ScenePosition>();
  if (!groups.length || width <= 12 || height <= 0) return positions;
  const narrow = sector === 1 || sector === 2;
  const side = 28;
  const separation = 74;
  let length = 2 * side + (groups.length - 1) * separation;
  let weight = 0;
  const rows = groups.map(({ members }, groupIndex) => {
    const previous = groups[groupIndex - 1]?.members.at(-1);
    const gap = previous ? Math.sqrt(Math.max(0.05, members[0].time - previous.time)) : 0;
    weight += gap;
    // Stagger the bunch across the road. Keep a little more room in single
    // file on the steep bank and in the mud. Protected pairs share a lane.
    const spacing = members.length <= 2 ? 40 : members.length <= 5 ? 29 : members.length <= 10 ? 21 : 17;
    let laneIndex = 0;
    let lane = 0;
    const { line, turns } = formation(members);
    const slots = line.map(({ id, protectedBy, followingId, dropping }, index) => {
      const ahead = line[index - 1]?.id;
      const onWheel = ahead && (ahead === protectedBy || ahead === followingId);
      const inLine = index < turns || dropping;
      const pitch = inLine || index === turns ? 51 + (narrow ? 2 : 0) : spacing + (narrow ? 4 : 0);
      const distance = !index ? 0 : onWheel ? 49 : pitch;
      if (inLine) {
        lane = 0;
      } else if (onWheel && !laneIndex) {
        // The last relay rider is already in the centre lane.
        laneIndex = 1;
      } else if (!onWheel) {
        lane = members.length === 2 ? (index ? 0.62 : -0.3) : [0, -1, 1][laneIndex % 3];
        laneIndex++;
      }
      length += distance;
      return { id, distance, lane };
    });
    return { slots, gap };
  });
  // Even with a full field on a phone, keep spare room for visible attacks.
  const reserve = standings.length > 10 ? Math.min((width - 12) * 0.16, 85) / Math.max(1, groups.length / 3) : 0;
  const scale = Math.min(limit(width / 540, 0.76, 1.36), height / 185, (width - 12 - reserve) / length);
  const space = Math.max(0, width - 12 - length * scale);
  const breaks = weight ? space * Math.min(0.94, 0.42 + 0.22 * Math.log1p(weight)) : 0;
  let x = width - 6 - side * scale - (space - breaks) * 0.44;
  for (const { slots, gap } of rows) {
    if (gap) x -= separation * scale + breaks * gap / weight;
    for (const slot of slots) {
      x -= slot.distance * scale;
      positions.set(slot.id, { x, lane: slot.lane, scale });
    }
  }
  // Anchor the lens to the rider, never to a group number. Keep both ends
  // of their current bunch in shot even when they attack or are caught.
  const rider = focusedId && positions.get(focusedId);
  const group = rider && groups.find(g => g.members.some(r => r.id === focusedId));
  if (rider && group) {
    const slots = rows[group.index].slots;
    const front = positions.get(slots[0].id)!.x;
    const back = positions.get(slots.at(-1)!.id)!.x;
    const span = (front - back) / scale + 2 * side;
    const closeUp = Math.max(scale, Math.min(height / 180, (width - 12) * 0.88 / span));
    const zoom = closeUp / scale;
    const padding = 6 + side * closeUp;
    const centre = groupFocus ? (front + back) / 2 : 0.7 * rider.x + 0.3 * (front + back) / 2;
    const pan = limit(width / 2 - centre * zoom, padding - back * zoom, width - padding - front * zoom);
    for (const point of positions.values()) {
      point.x = point.x * zoom + pan;
      point.scale = closeUp;
    }
  }
  return positions;
}

type Marker = { signal?: CxSignal; relay: boolean; solo: boolean };
type TagPoint = {
  id: string; name: string; n: number; hx: number; hy: number;
  signal?: CxSignal; focused: boolean;
};

// Keep the DS's bibs readable and identify rivals during a response window.
// In a very dense field, prioritise the inspected rider, then attackers.
// Riders without space for a label still have their signal on the bike.
export function cxSceneTags(points: TagPoint[], width: number, measure: (text: string) => number, active?: string) {
  const priority = (p: TagPoint) => p.n >= 0 ? 0 : p.id === active ? 1 : p.signal === "attack" ? 2 : 3;
  const spacing = 5;
  const maxTags = Math.max(4, Math.floor((width - 1) / 36));
  const shown = points.filter(p => p.n >= 0 || p.signal)
    .sort((a, b) => priority(a) - priority(b)).slice(0, maxTags);
  const maxWidth = Math.min(width * .46, (width - 6 - spacing * (shown.length - 1)) / Math.max(1, shown.length));
  const tags = shown.map(point => {
    const { n, name, signal } = point;
    const parts = name.trim().split(/\s+/);
    const own = n >= 0;
    const full = own ? (n + 1) + " " + parts[0] : parts.at(-1)!;
    const padding = signal ? 27 : 12;
    const fullWidth = measure(full) + padding;
    const short = fullWidth > maxWidth * 1.28;
    // On small displays a bib still identifies our own rider. Give an
    // opponent as many initials as will fit, even in a very tight pack.
    const label = !short ? full : own ? String(n + 1) : Array.from(full)
      .slice(0, Math.max(1, Math.floor((maxWidth - 21) / 7))).join("");
    const w = Math.min(maxWidth, Math.max(30, short ? measure(label) + padding : fullWidth));
    const color = own ? cxTags[n] : "#172f3a";
    return { ...point, label, w, color, tx: 0 };
  }).sort((a, b) => a.hx - b.hx);
  // Only pack tags that would collide. Centre each pack over its riders.
  const packs: { left: number; count: number }[] = [];
  let span = 0;
  for (const tag of tags) {
    const pack = { left: tag.hx - tag.w / 2 - span, count: 1 };
    while (packs.length && packs.at(-1)!.left > pack.left) {
      const prev = packs.pop()!;
      pack.left = (pack.left * pack.count + prev.left * prev.count) / (prev.count + pack.count);
      pack.count += prev.count;
    }
    packs.push(pack);
    tag.tx = span + tag.w / 2;
    span += tag.w + spacing;
  }
  let index = 0;
  for (const pack of packs) {
    const offset = limit(pack.left, 3, width - 3 - span + spacing);
    for (let n = 0; n < pack.count; n++) tags[index++].tx += offset;
  }
  return tags;
}

// One track renderer for the calendar, the practice ride and the live race.
export function CyclocrossScene({ riders, standings, teamId, sector, running, focusedId, onSelectRider, grade = 8,
  tick = 0, next = 0, now: clock = Date.now, finish, groupFocus, course = "prairie" }: SceneProps) {
  const view = useRef<HTMLCanvasElement>(null);
  const inspection = useRef<CxInspection>({ spots: [] });
  const highlight = useCallback((id?: string) => {
    inspection.current.active = id;
    inspection.current.refresh?.();
  }, []);
  const kits = useContext(CxTeamKits);
  const skins = useContext(CxRiderSkins);
  const wardrobe = useRef(new Map<string, ArtEntry>());
  const images = useRef(new Map<string, Promise<HTMLImageElement | undefined>>());
  const position = useRef(new Map<string, ScenePosition>());
  const size = useRef({ width: 0, height: 0 });
  const elapsed = useRef(0);
  const incline = useRef(grade);
  const approach = useRef<CxApproach | undefined>(undefined);
  const reported = useRef<{ startedAt: number; count: number; complete: boolean } | undefined>(undefined);

  useEffect(() => {
    const canvas = view.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    const positions = position.current;
    const artwork = wardrobe.current;
    let disposed = false;
    const selected = focusedId && !groupFocus ? riders.findIndex(rider => rider.id === focusedId) : -1;
    const inspector = inspection.current;
    const palette = riders.map(({ id }) => {
      if (skins?.[id]) return skins[id];
      // Fictional riders keep the same colour when their bib or rank changes.
      const key = id.replace(/^bot-/, "");
      const index = Array.from(key).reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 4, 0);
      return {
        skinTone: ["#efaa74", "#ac654b", "#d68c5e", "#f7bd83"][index],
        skinShadow: ["#cf8a54", "#82442b", "#b66c3e", "#d79d63"][index],
      };
    });
    const done = tick >= CX_TICKS;
    const markers = new Map(standings?.map((row): [string, Marker] => {
      const active = (row.appliedEffort ?? row.effort) > 0;
      return [row.id, { signal: done ? undefined : cxSignal(row),
        relay: takingTurn(row), solo: active && row.action === "solo" }];
    }));
    const replay = done ? finish : undefined;
    const preview = tick === CX_TICKS - 1 ? cxFinishPlan(standings ?? []) : undefined;
    const mud = new Map(standings?.map(r => [r.id, limit((r.mud ?? 0) / 100, 0, 1)]));
    const motion: ScenePosition[] = [];
    let targets: ScenePosition[] = [];
    let frame = 0;
    let previous = performance.now();
    let visible = true;
    const update = (now: number) => {
      if ((!visible && !replay) || targets.length !== riders.length) return;
      const delta = Math.min(80, now - previous);
      if (delta < 32 && !reduced.matches) {
        frame = requestAnimationFrame(update);
        return;
      }
      previous = now;
      const { width, height } = size.current;
      if (!width || !height) return;
      approach.current = cxApproach(approach.current, tick, running && !reduced.matches ? next : 0, clock());
      const final = tick >= CX_TICKS - 4
        ? cxFinishScenery(tick + approach.current.fraction, width, reduced.matches) : undefined;
      const finishCamera = !!final?.fixed && !done;
      if (canvas.hasAttribute("data-finish-camera") !== finishCamera) {
        canvas.toggleAttribute("data-finish-camera", finishCamera);
      }
      const crossing = replay
        ? cxFinishFrame(replay.plan, reduced.matches ? Infinity : Math.max(0, now - replay.startedAt), width, height)
        : final?.fixed && preview ? cxFinishFrame(preview, 0, width, height) : undefined;
      if (replay && crossing) {
        const { count, complete } = crossing;
        const last = reported.current;
        if (last?.startedAt !== replay.startedAt || last.count !== count || last.complete !== complete) {
          reported.current = { startedAt: replay.startedAt, count, complete };
          replay.onProgress(count, complete);
        }
      }
      const animating = done ? !!crossing && !crossing.complete : running;
      if (animating && !reduced.matches) elapsed.current += delta / 1000;
      let moving = false;
      const blend = 1 - Math.exp(-delta / (selected < 0 ? 260 : 175));
      if (sector === 2 && !reduced.matches && Math.abs(grade - incline.current) > 0.02) {
        incline.current += (grade - incline.current) * blend;
        moving = true;
      } else {
        incline.current = grade;
      }
      targets.forEach((target, i) => {
        if (final?.fixed) {
          const spot = crossing?.positions.get(riders[i].id);
          motion[i] = spot ? { ...spot, x: spot.x - final.leadIn } : { x: -100, lane: 0, scale: 1 };
          return;
        }
        const point = motion[i];
        if (reduced.matches || (Math.abs(target.x - point.x) < 0.35 &&
            Math.abs(target.lane - point.lane) < 0.02 && Math.abs(target.scale - point.scale) < 0.01)) {
          motion[i] = target;
        } else {
          motion[i] = {
            x: point.x + (target.x - point.x) * blend,
            lane: point.lane + (target.lane - point.lane) * blend,
            scale: point.scale + (target.scale - point.scale) * blend,
          };
          moving = true;
        }
        positions.set(riders[i].id, motion[i]);
      });
      if (visible) render(context, width, height, riders, teamId, motion, sector, dark.matches, elapsed.current, selected, mud, incline.current, artwork, inspector, markers, palette, final);
      if ((animating || moving) && !reduced.matches) frame = requestAnimationFrame(update);
    };
    const refresh = () => {
      cancelAnimationFrame(frame);
      previous = performance.now() - 34;
      update(performance.now());
    };
    // The effect restarts on every live update. Reuse decoded surfaces and
    // reconnect in-flight loads to the latest frame, including a paused race.
    const teams = new Set<string>();
    for (const rider of riders) {
      const id = rider.teamId;
      if (teams.has(id)) continue;
      teams.add(id);
      const kit = kits?.[id] ?? cxFallbackKit(rider);
      const key = JSON.stringify(kit);
      let entry = artwork.get(id);
      if (entry?.key !== key) {
        const next: ArtEntry = { key, art: makeCxKit(kit) };
        const sources = cxKitImages(kit, images.current);
        if (sources.some(Boolean)) {
          next.ready = Promise.all(sources).then(([shirt, brand, partner]) => {
            next.art = makeCxKit(kit, shirt, brand, partner);
            next.ready = undefined;
          });
        }
        entry = next;
        artwork.set(id, entry);
      }
      void entry.ready?.then(() => { if (!disposed) refresh(); });
    }
    inspector.refresh = refresh;
    const observer = new ResizeObserver(() => {
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const width = canvas.clientWidth, height = canvas.clientHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const resized = size.current.width !== width || size.current.height !== height;
      size.current = { width, height };
      const layout = cxFieldPositions(standings ?? [], width, height, sector, focusedId, groupFocus);
      targets = riders.map(({ id }) => layout.get(id) ?? { x: width / 2, lane: 0, scale: 1 });
      riders.forEach(({ id }, i) => {
        motion[i] = resized ? targets[i] : positions.get(id) ?? targets[i];
      });
      refresh();
    });
    const inView = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      refresh();
    });
    observer.observe(canvas);
    inView.observe(canvas);
    reduced.addEventListener("change", refresh);
    dark.addEventListener("change", refresh);
    return () => {
      disposed = true;
      inspector.refresh = undefined;
      observer.disconnect();
      inView.disconnect();
      cancelAnimationFrame(frame);
      reduced.removeEventListener("change", refresh);
      dark.removeEventListener("change", refresh);
      if (positions.size > 60) positions.clear();
    };
  }, [riders, standings, sector, running, teamId, focusedId, groupFocus, grade, kits, skins, tick, next, clock, finish]);

  return <>
    <canvas aria-hidden="true" ref={view} />
    {tick < CX_TICKS && !!standings?.length && <CxInspector
      teamId={teamId} onSelectRider={onSelectRider}
      inspection={inspection} riders={riders} standings={standings} course={course} tick={tick} highlight={highlight} />}
  </>;
}

function render(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  list: CxRider[],
  teamId: string,
  motion: ScenePosition[],
  leg: number,
  night: boolean,
  elapsed: number,
  selected: number,
  mud: ReadonlyMap<string, number>,
  grade: number,
  artwork: ReadonlyMap<string, ArtEntry>,
  inspection: CxInspection,
  markers: ReadonlyMap<string, Marker>,
  palette: CxSkin[],
  final?: ReturnType<typeof cxFinishScenery>,
) {

function box(x:number,y:number,w:number,h:number,c:string|CanvasGradient){ctx.fillStyle=c;ctx.fillRect(x,y,w,h)}
function oval(x:number,y:number,rx:number,ry:number,c:string,turn=0){
  ctx.fillStyle=c;ctx.beginPath();ctx.ellipse(x,y,rx,ry,turn,0,PI*2);ctx.fill();
}
function path(c:string,width:number,...points:number[]){
  ctx.beginPath();ctx.moveTo(points[0],points[1]);
  for(let n=2;n<points.length;n+=2)ctx.lineTo(points[n],points[n+1]);
  if(width){ctx.lineWidth=width;ctx.strokeStyle=c;ctx.stroke()}
  else{ctx.closePath();ctx.fillStyle=c;ctx.fill()}
}
function signalIcon(signal: CxSignal, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.roundRect(-8, -8, 16, 16, 4);
  ctx.fillStyle = signal === "attack" ? "#a33117" : "#503c8f";
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = "#fff9";
  ctx.stroke();
  if (signal === "attack") {
    path("#ffe678", 0, -1, -6, 5, -6, 1, -2, 6, -2, -4, 7, -2, 1, -6, 1);
  } else {
    for (const offset of [-4, 1]) path("#fff", 2, -4, offset, 0, offset + 3, 4, offset);
  }
  ctx.restore();
}
function terrain(color:string,base:number,height:number,shift:number){
  ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(-2,H);
  for(let x=-2;x<W+9;x+=8)ctx.lineTo(x,H*base+height*(sin(x*.013+shift)+.35*sin(x*.034+.2)));
  ctx.lineTo(W+8,H);ctx.closePath();ctx.fill();
}
function house(x:number,y:number,size:number){
  ctx.save();ctx.translate(x,y);ctx.scale(size,size);
  box(-17,-14,34,14,'#f1dbac');box(6,-14,11,14,'#c1a17d');
  box(-11,-9,6,9,'#553c31');box(10,-10,4,5,'#4e4b40');box(-9,-25,4,9,'#884535');
  path('#9e4028',0,-21,-14,-13,-23,10,-23,20,-14);
  path('#d57748',0,-21,-14,-13,-23,3,-23,9,-14);ctx.restore();
}
function mill(x:number,y:number,t:number){
  ctx.save();ctx.translate(x,y);
  path('#5f4039',0,-15,0,-8,-43,8,-43,14,0);
  path('#fff2cd',0,-15,0,-8,-43,3,-43,4,0);
  path('#764134',0,-11,-42,0,-53,11,-42);box(-5,-11,6,11,'#443531');box(-4,-25,4,6,'#584235');
  path('#513937',2,-14,-17,13,-17);path('#513937',1,-14,-20,13,-20);
  ctx.translate(-1,-39);ctx.rotate(.55+t*.16);
  for(let k=0;k<4;k++){
    path('#4c3a2f',1.5,0,0,0,-32);
    path('#fff6de',0,-.8,-7,-.8,-31,-6,-32,-4,-7);
    for(let n=10;n<33;n+=5)path('#ab8368',.6,-.8,-n,-(3+n*.09),-n);
    ctx.rotate(PI/2);
  }
  oval(0,0,3.3,3.3,'#49362c');ctx.restore();
}
function cyclist(i:number,x:number,y:number,s:number,t:number,slope:number,leg:number){
  const kit=artwork.get(list[i].teamId)!.art;
  const active=list[i].teamId===teamId, darkKit='#18242a', skin=palette[i].skinTone;
  const dirt=mud.get(list[i].id)??0, wet='#633a25', clay='#965d37', dry='#cc9864';
  const angle=t*8.6+1.93*i;
  const hip=-14+sin(angle*2)*.7;
  ctx.save();ctx.translate(x,y);ctx.rotate(slope);ctx.scale(s,s);
  oval(-2,10,26,2.4,'#291a154d');
  if(i===selected){
    oval(0,10,27,5,'#12352d');
    oval(0,10,25,3.8,'#ffde6e');
  }
  if(leg===1)for(let k=0;k<5;k++){
    const n=(t*3+i*.3+k*.22)%1;
    oval(-19-16*n,7-22*n*(1-n)*4,1.3,.9,'#533024');
  }
  for(const a of [-14,14]){
    for(let j=0;j<6;j++){
      const theta=t*13+j*PI/3;
      path('#ede6d89c',.65,a,0,a+cos(theta)*8,sin(theta)*8);
    }
    ctx.beginPath();ctx.arc(a,0,9,0,2*PI);ctx.strokeStyle='#202326';ctx.lineWidth=2.2;ctx.stroke();
    ctx.beginPath();ctx.arc(a,0,7.6,0,2*PI);ctx.strokeStyle='#ebd8b8';ctx.lineWidth=.85;ctx.stroke();
    if(dirt){
      // The same patches rotate with the spokes, spreading along the rim.
      const start=t*13+i*1.7+a;
      ctx.beginPath();ctx.arc(a,0,8.2,start,start+3.1*dirt);
      ctx.strokeStyle=clay;ctx.lineWidth=1.5+1.4*dirt;ctx.stroke();
      ctx.beginPath();ctx.arc(a,0,8.1,start+3.5,start+3.5+2.35*dirt);
      ctx.strokeStyle=wet;ctx.lineWidth=1.2+1.5*dirt;ctx.stroke();
    }
  }
  function pedal(a:number,far:boolean){
    const px=cos(a)*4.7,py=sin(a)*4.7;
    const dx=px+5,dy=py-hip, dist=Math.hypot(dx,dy),extension=Math.sqrt(Math.max(0,110-dist*dist*.25));
    const kx=(px-5)/2+dy/dist*extension, ky=(py+hip)/2-dx/dist*extension;
    path(far?palette[i].skinShadow:skin,3,kx,ky,px-1,py);
    path(far?palette[i].skinShadow:skin,3.8,-5,hip,kx,ky);
    ctx.save();ctx.translate(-5,hip);ctx.rotate(Math.atan2(ky-hip,kx+5));
    if(far)ctx.globalAlpha=.72;
    ctx.drawImage(kit.shorts,-2.8,-2.65,11.3,5.3);
    ctx.restore();
    path(far?'#b4b1a7':'#fff3d4',2.1,px-1.6,py,px+2.9,py);
    if(dirt){
      const calf=Math.min(.91,dirt*1.2);
      path(wet,2.1,px-1.6,py,px-1.6+4.4*calf,py);
      path(far?wet:clay,2.7,px-1,py,px-1+(kx-px+1)*calf,py+(ky-py)*calf);
      if(!far&&dirt>.28){
        oval(kx-.4,ky,1.9*dirt,1.3*dirt,wet);
        oval((kx-5)/2, (ky+hip)/2,1.8*dirt,1.4*dirt,clay);
        oval(px+.2,py-.4,1.2*dirt,.7*dirt,dry);
      }
    }
  }
  pedal(angle+PI,true);
  path(active?'#fff5cd':'#edc586',1.7,-14,0,-5,-10,10,-11,0,0,-14,0);
  path('#272829',1.6,-7,-15,0,0,cos(angle)*4.7,sin(angle)*4.7);
  path('#211f28',1.8,-10,-15,-4,-15);path('#272829',1.8,14,0,9,-14,14,-15,15,-12,13,-11);
  if(dirt){
    path(wet,2.1,-13*dirt,0,0,0,8*dirt,-8.8*dirt);
    if(dirt>.36){
      path(clay,2,14,0,14-3*dirt,-8.4*dirt);
      oval(-9,-5.7,1.15*dirt,2*dirt,wet,.72);
    }
  }
  pedal(angle,false);
  const by=hip-9;
  oval(-5,hip-1.6,3.2,2.4,darkKit);
  ctx.save();ctx.translate(-4.6,hip-2.2);ctx.rotate(.97);
  ctx.drawImage(kit.body,-4.8,-14,9.6,14);
  ctx.restore();
  // Spray spreads up from the saddle. Keep the shoulders and helmet clear.
  if(dirt>.12){
    const fleck=(i%5)*.24;
    oval(-5.4,hip-.3,3.2*dirt,2.4*dirt,wet,-.5);
    oval(-6+fleck,hip-2.6,2.5*dirt,1.9*dirt,clay,-.6);
    oval(-3.2,hip-1.3-fleck,1.1*dirt,1.4*dirt,dry);
    if(dirt>.48){
      oval(-3.8+fleck,hip-5,1.8*dirt,1.35*dirt,wet,-.5);
      oval(-1.3,hip-4+fleck,1.1*dirt,.9*dirt,clay);
      oval(-2.2+fleck,hip-7.5,.9*dirt,.8*dirt,dry);
    }
  }
  path(skin,2.6,5,by,9,by+7,14,-14);
  ctx.save();ctx.translate(5,by);ctx.rotate(-.53);
  ctx.drawImage(kit.arm,-2.7,-2.3,5.4,7.8);
  ctx.restore();
  path(darkKit,2.4,13,-14,15,-14);
  oval(9,by-4,3.9,4.6,skin,-.5);
  path('#161f2b',1.5,9,by-5,13,by-4);
  oval(8,by-7,5.9,3.2,kit.colors.primaryColor,.16);
  path(kit.colors.secondaryColor,1.3,4,by-7.9,11.8,by-6.7);
  path(kit.colors.accentColor,1.1,8,by-9,11,by-8.6);
  ctx.restore();
}
function draw(t:number){
  if(!W||!H)return;
  const sky=ctx.createLinearGradient(0,0,0,H*.48);
  sky.addColorStop(0,night?'#455978':'#9ec8d4');sky.addColorStop(1,night?'#f8bb81':'#f9ebc6');
  ctx.lineCap=ctx.lineJoin='round';
  box(0,0,W,H,sky);
  oval(W*.825,H*.19,17,17,'#fff5c3');
  for(let k=0;k<5;k++){
    const x=(W*(.14+k*.31)-t*1.1+W+130)%(W+130)-52,y=H*(.12+.05*(k%3));
    oval(x,y,39,3,'#fffcec72');oval(x+11,y-3,21,5,'#fffcec83');
  }
  terrain('#859c8d',.32,11,.3+leg);terrain('#618072',.37,8,2+leg);
  terrain('#b5b75f',.405,6,leg);
  const millX=W*(.64-.09*leg);
  for(let k=0;k<W/23;k++){
    const x=23*k+7,y=.42*H+5*sin(k),h=10+(1+cos(k*1.8))*10;
    box(x-1,y-h,2,h,'#4f4730');
    oval(x,y-h,h*.33,h*.78,['#667c46','#475f40','#b27630','#6b7b40'][k%4]);
  }
  house(millX-40,H*.415,1.16);house(millX+34,H*.425,.83);mill(millX,H*.407,t);
  terrain('#74863c',.445,6,2.6+leg);
  const bank=cxTalusProfile(grade);
  const track=(x:number)=>{
    if(leg===2)return H*bank(x/W);
    if(leg===1)return H*.504+4*sin(x*.016)+2*sin(x*.05);
    if(leg===3)return H*.49+(final?.relief??1)*(8*sin(x*.016+.8)+3*sin(x*.041));
    return H*.504+2.6*sin(x*.019)+1.2*sin(x*.05);
  };
  function ground(tint:string,off:number){
    ctx.fillStyle=tint;ctx.beginPath();ctx.moveTo(-2,H);
    for(let x=-2;x<W+6;x+=5)ctx.lineTo(x,track(x)+off);
    ctx.lineTo(W+7,H);ctx.closePath();ctx.fill();
  }
  if(leg===1||leg===2){
    ground('#64763b',-17);
    for(let k=0;k<W/16+1;k++){
      const x=k*16+8*cos(k*8),y=track(x)-4,h=(leg===1?52:30)+(1+cos(k*9.3))*28;
      box(x-1.6,y-h*.51,3.2,h*.51,'#513524');
      for(let j=0;j<3;j++){
        const w=h*(.12+j*.027),y0=y-h+h*j*.2;
        path(['#264634','#3d5d35','#344f2e','#526633'][k%4],0,x,y0,x+w,y0+h*.45,x-w,y0+h*.45);
        path('#b3b86950',0,x,y0,x-3,y0+h*.37,x-w,y0+h*.45);
      }
    }
  }
  ground(['#b58d58','#76523d','#a87045','#ba8756'][leg],0);
  for(let z=0;z<140;z++){
    const x=(W+65)*((z*.618-(final?.fixed?0:t*.12)+400)%1)-45;
    const d=(((z*37)%109)/109)*H*.445;
    const right=x+(z%3===0?2:6+z%34);
    path(['#efd5a444','#562f1e47','#6e422d4a'][z%3],1+z%3,x,track(x)+d,right,track(right)+d);
    if(z%6===1)oval(x,track(x)+d,2.1,1.3,'#5b402e99');
  }
  if(leg===1)for(let k=0;k<8;k++){
    const x=(k*87+W+100-(t*48)%(W+100))%(W+100)-30;
    const y=track(x)+H*(.07+.11*(k%4));
    oval(x,y,29,4.7,'#3f2a22aa');oval(x,y-.8,26,3.6,'#ad9881');
    oval(x-6,y-1,15,.8,'#dfd5ba');
  }
  function tape(offset:number,speed:number){
    const period=85;
    for(let x=-(t*speed%period);x<W+period;x+=period){
      const y=track(x)+offset;
      path('#63412c',3,x,y-4,x,y+12);
      for(let j=0;j<period;j+=17){
        const p=x+j;
        path('#fff8dc',3.3,p,track(p)+offset,p+17,track(p+17)+offset);
        path('#c14031',3.3,p,track(p)+offset,p+6,track(p+6)+offset);
      }
    }
  }
  const corridor=final&&final.barriers<W;
  if(corridor) {
    ground('#687d37',H*.45);
    ctx.save();ctx.beginPath();ctx.rect(0,0,Math.max(0,final.barriers),H);ctx.clip();
    tape(-6,42);tape(H*.455,75);ctx.restore();
  } else tape(-6,42);
  const boards:number[]=[];
  if(leg===3||leg===2){
    const every=leg===2?310:225;
    for(let x=every*.6-t*64%every;x<W+50;x+=every){
      if(final&&x>final.flag-45)continue;
      boards.push(x);
      const y=track(x)+2;
      if(leg===2){
        for(let k=0;k<3;k++){
          const a=x-9*k;
          path('#60432f',3.5,a,y,a-5,y+.11*H,a+5,y+.26*H,a-10,y+.4*H);
          path('#c1965c',1.4,a-1,y,a-6,y+.11*H,a+4,y+.26*H,a-11,y+.4*H);
        }
      }else{
        path('#593621',0,x-3,y-9,x+3,y-8,x+4,y+.41*H,x-2,y+.41*H);
        path('#e6ab55',3,x+3,y-8,x+4,y+.41*H-7);
        path('#fbe0aa',2,x+4,y+.08*H,x+4,y+.19*H);
      }
    }
  }
  if(final)drawCxFinish(ctx,W,H,track,final);
  let bib=0;
  const points=list.map((rider,i)=>{
    const {x:target,lane,scale:s}=motion[i];
    const x=target+(final?.fixed?0:1.55*s*sin(t*1.6+i*1.47));
    const jump=boards.reduce((v,a)=>Math.max(v,Math.max(0,1-((x-a)/(27*s))**2)),0);
    // Keep a helmet's clearance beneath the names when jumping the planks.
    const middle=limit(track(x)+H*.225,H*.66+(leg===3?10:0),H*.79);
    const y=middle+H*lane*.101+1.3*sin(t*2+i)-jump*(leg===3?12:3);
    const slope=Math.atan((track(x+13*s)-track(x-13*s))/(26*s));
    return {i,x,y,s,slope,n:rider.teamId===teamId?bib++:-1};
  });
  const visible = points.filter(p=>p.x>-40*p.s&&p.x<W+40*p.s);
  visible
    .sort((a,b)=>Number(a.i===selected)-Number(b.i===selected)||a.y-b.y)
    .forEach(({i,x,y,s,slope})=>cyclist(i,x,y,s,t,slope,leg));

  // Keep the original bib colours and align warning markers with the helmet
  // rather than the pedal sway. Never leave a target behind the finish camera.
  ctx.font='bold 11px system-ui, sans-serif';
  const tags = cxSceneTags(
    points.filter(({ i, n }) => motion[i].x >= 0 && motion[i].x <= W && (n >= 0 || markers.get(list[i].id)?.signal))
      .map(({ i, x, y, s, slope, n }) => ({
      id: list[i].id, name: list[i].name, n, focused: i === selected,
      signal: final?.fixed ? undefined : markers.get(list[i].id)?.signal,
      hx: x + s * (8 * cos(slope) + 35 * sin(slope)),
      hy: y + s * (8 * sin(slope) - 35 * cos(slope)),
    })), W, text => ctx.measureText(text).width, inspection.active
  );
  const ty = Math.max(51, H * .29);
  inspection.tags = final?.fixed ? [] : tags.map(tag => ({ id: tag.id, x: tag.tx, y: ty, width: tag.w }));
  inspection.spots = [];
  if (!final?.fixed) for (const { i, x, y, s, slope } of visible) {
    const id = list[i].id;
    const cx = x + sin(slope) * 12 * s, cy = y - cos(slope) * 12 * s;
    inspection.spots.push({ id, x: cx, y: cy, scale: s });
    if (inspection.active === id) {
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(12, 27 * s), 0, 2 * PI);
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#153931";
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#fff";
      ctx.stroke();
    }
    const marker = markers.get(id);
    if (marker?.signal && !tags.some(tag => tag.id === id)) {
      signalIcon(marker.signal, cx, cy + 19 * s);
    } else if (marker?.relay || marker?.solo) {
      // The single cyan arrow is independent riding. Only the two gold
      // chevrons signify that a rider is taking a turn for the group.
      ctx.save();
      ctx.translate(x + 16 * s, y + (8 + 14 * sin(slope)) * s);
      const factor = limit(s, .72, 1.12);
      ctx.scale(factor, factor);
      ctx.beginPath(); ctx.roundRect(-9, -6.5, 18, 13, 5);
      ctx.fillStyle = "#12352d"; ctx.fill();
      ctx.strokeStyle = marker.solo ? "#89f4ff" : "#ffe889"; ctx.lineWidth = 1; ctx.stroke();
      if (marker.solo) {
        path("#89f4ff", 2.3, -5, 0, 5, 0);
        path("#89f4ff", 2.3, 2, -3, 5, 0, 2, 3);
      } else {
        for (const a of [-5, 1]) path("#ffda58", 2.4, a,-3,a+3,0,a,3);
      }
      ctx.restore();
    }
  }

  const elbow=Math.max(ty+12,Math.min(...tags.map(tag=>tag.hy))-2);
  for(const {tx,color:c,hx,hy,focused} of tags){
    path(focused?'#ffde6e':'#fff4da',focused?5:3,tx,ty+8,hx,elbow,hx,hy);
    path(c,focused?2.5:1.5,tx,ty+8,hx,elbow,hx,hy);
    oval(hx,hy,2.4,2.4,c);
  }
  for (const { id, tx, w, color: c, label, focused, signal } of tags) {
    ctx.beginPath();ctx.roundRect(tx-w/2,ty-9,w,18,5);ctx.fillStyle=c;ctx.fill();
    if(focused || signal || id === inspection.active){
      ctx.strokeStyle=focused?'#ffde6e':'#fff';
      ctx.lineWidth=focused || id === inspection.active ? 2.5 : 1;
      ctx.stroke();
    }
    if (signal) signalIcon(signal, tx-w/2+9, ty);
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fffcf5';
    ctx.fillText(label,tx+(signal?8:0),ty+.25,Math.max(1,w-(signal?22:8)));
  }
  if(!corridor){
    ground('#687d37',H*.45);
    tape(H*.455,75);
  }
  if(night)box(0,0,W,H,'#21152c19');
}

 draw(elapsed);
}
