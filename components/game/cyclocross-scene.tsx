"use client";

import { useEffect, useRef } from "react";
import type { CxRider, CxStanding } from "@/lib/game/cyclocross-types";

export const cxTags = ["#086649", "#a33916"];
const { PI, sin, cos } = Math;
const limit = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max));

interface SceneProps {
  riders: CxRider[];
  standings?: CxStanding[];
  teamId: string;
  sector: number;
  running: boolean;
}

// One track renderer for the calendar, the practice ride and the live race.
export function CyclocrossScene({ riders, standings, teamId, sector, running }: SceneProps) {
  const view = useRef<HTMLCanvasElement>(null);
  const position = useRef(new Map<string, number>());
  const elapsed = useRef(0);

  useEffect(() => {
    const canvas = view.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    const motion = riders.map(({ id }, index) => position.current.get(id) ?? index);
    const rank = riders.map((r, i) => standings?.findIndex(s => s.id === r.id) ?? i);
    let frame = 0;
    let previous = performance.now();
    let visible = true;
    const paint = () => render(context, canvas.clientWidth, canvas.clientHeight, riders, teamId, motion, sector, dark.matches, elapsed.current);
    const update = (now: number) => {
      if (!visible) return;
      const delta = Math.min(80, now - previous);
      if (delta < 32 && !reduced.matches) {
        frame = requestAnimationFrame(update);
        return;
      }
      previous = now;
      if (running && !reduced.matches) elapsed.current += delta / 1000;
      let moving = false;
      rank.forEach((place, i) => {
        const d = place - motion[i];
        if (reduced.matches || Math.abs(d) < 0.02) motion[i] = place;
        else {
          motion[i] += d * (1 - Math.exp(-delta / 145));
          moving = true;
        }
        position.current.set(riders[i].id, motion[i]);
      });
      paint();
      if ((running || moving) && !reduced.matches) frame = requestAnimationFrame(update);
    };
    const refresh = () => {
      cancelAnimationFrame(frame);
      previous = performance.now() - 34;
      update(performance.now());
    };
    const observer = new ResizeObserver(() => {
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(canvas.clientWidth * ratio);
      canvas.height = Math.round(canvas.clientHeight * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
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
    const positions = position.current;
    return () => {
      observer.disconnect();
      inView.disconnect();
      cancelAnimationFrame(frame);
      reduced.removeEventListener("change", refresh);
      dark.removeEventListener("change", refresh);
      if (positions.size > 60) positions.clear();
    };
  }, [riders, standings, sector, running, teamId]);

  return <canvas aria-hidden="true" ref={view} />;
}

function render(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  list: CxRider[],
  teamId: string,
  motion: number[],
  leg: number,
  night: boolean,
  elapsed: number,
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
  const shirt=list[i].color, active=list[i].teamId===teamId, darkKit='#18242a',skin=['#efaa74','#ac654b','#d68c5e','#f7bd83'][i%4];
  const angle=t*8.6+1.93*i;
  const hip=-14+sin(angle*2)*.7;
  ctx.save();ctx.translate(x,y);ctx.rotate(slope);ctx.scale(s,s);
  oval(-2,10,26,2.4,'#291a154d');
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
  }
  function pedal(a:number,far:boolean){
    const px=cos(a)*4.7,py=sin(a)*4.7;
    const dx=px+5,dy=py-hip, dist=Math.hypot(dx,dy),extension=Math.sqrt(Math.max(0,110-dist*dist*.25));
    const kx=(px-5)/2+dy/dist*extension, ky=(py+hip)/2-dx/dist*extension;
    path(far?'#543d38':skin,3,kx,ky,px-1,py);
    path(far?'#111b24':darkKit,4.6,-5,hip,kx,ky);
    path(far?'#b4b1a7':'#fff3d4',2.1,px-1.6,py,px+2.9,py);
  }
  pedal(angle+PI,true);
  path(active?'#fff5cd':'#edc586',1.7,-14,0,-5,-10,10,-11,0,0,-14,0);
  path('#272829',1.6,-7,-15,0,0,cos(angle)*4.7,sin(angle)*4.7);
  path('#211f28',1.8,-10,-15,-4,-15);path('#272829',1.8,14,0,9,-14,14,-15,15,-12,13,-11);
  pedal(angle,false);
  const by=hip-9;
  path(darkKit,7,-5,hip,-2,hip-3);
  path(shirt,8,-4,hip-3,5,by);
  path('#fff4d8',1.8,-3.5,hip-7,.1,hip-2);
  path(skin,2.6,5,by,9,by+7,14,-14);
  path(shirt,5.3,4,by,7.5,by+4);
  path(darkKit,2.4,13,-14,15,-14);
  oval(9,by-4,3.9,4.6,skin,-.5);
  path('#161f2b',1.5,9,by-5,13,by-4);
  oval(8,by-7,5.9,3.2,active?'#ffe177':shirt,.16);
  path(active?'#1a3b30':'#fff4d6',1.1,5,by-8,11,by-7);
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
  const track=(x:number)=>{
    const f=x/W;
    if(leg===2)return H*(.50-.103*Math.tanh((f-.52)*7)+.025*Math.sin(f*11)+.015*Math.sin(f*18));
    if(leg===1)return H*.504+4*sin(x*.016)+2*sin(x*.05);
    if(leg===3)return H*.49+8*sin(x*.016+.8)+3*sin(x*.041);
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
    const x=(W+65)*((z*.618-t*.12+400)%1)-45;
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
  tape(-6,42);
  const boards:number[]=[];
  if(leg===3||leg===2){
    const every=leg===2?310:225;
    for(let x=every*.6-t*64%every;x<W+50;x+=every){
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
  const margin=W<490?28:40,s=limit(W/552,.69,1.23);
  const points=list.map((_,i)=>{
    const index=motion[i];
    const x=W-margin-index*(W-2*margin)/Math.max(1,list.length-1);
    const jump=boards.reduce((v,a)=>Math.max(v,Math.max(0,1-((x-a)/(27*s))**2)),0);
    const y=track(x)+H*(.166+.056*([0,2,1,3,2,0,1,3,0,2][i%10]))-jump*(leg===3?12:3);
    return {i,x,y};
  });
  points.slice().sort((a,b)=>a.y-b.y).forEach(({i,x,y})=>cyclist(i,x,y,s,t,Math.atan((track(x+13*s)-track(x-13*s))/(26*s)),leg));
  const own=points.filter(({i})=>list[i].teamId===teamId);
  ctx.font='bold 11px system-ui, sans-serif';
  own.forEach(({i,x,y},n)=>{
    const label=(n+1)+' '+list[i].name.split(' ')[0];
    const w=Math.min(W*.46,ctx.measureText(label).width+14);
    const tx=limit(x+8*s,w/2+2,W-w/2-2);
    const ty=H*.49-s*32-(n===0?9:-13);
    const c=cxTags[n%2];
    path('#fff4da',2.8,tx,ty+8,x+8*s,y-35*s);
    path(c,1.4,tx,ty+8,x+8*s,y-35*s);
    ctx.beginPath();ctx.roundRect(tx-w/2,ty-9,w,18,5);ctx.fillStyle=c;ctx.fill();
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fffcf5';
    ctx.fillText(label,tx,ty+.25,w-8);
  });
  ground('#687d37',H*.45);
  tape(H*.455,75);
  if(night)box(0,0,W,H,'#21152c19');
}

 draw(elapsed);
}
