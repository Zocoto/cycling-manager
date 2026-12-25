import type { ChristmasAvatarItemId } from "@/lib/game/christmas-avatar";
const ivory="#fff7e8",brass="#e4bd74",cranberry="#ad3446";
function Star({x,y,r=2,color=brass}:{x:number;y:number;r?:number;color?:string}) {
  const points=Array.from({length:10},(_,i)=>{const a=-Math.PI/2+i*Math.PI/5,d=i%2?r*.44:r;return `${x+Math.cos(a)*d},${y+Math.sin(a)*d}`;}).join(" ");
  return <polygon points={points} fill={color}/>;
}
function Snow(){return <g fill="#fff9ec" opacity=".73">{Array.from({length:39},(_,i)=><circle key={i} cx={(i*37+7)%120} cy={(i*19+9)%93} r={.5+i%3*.16}/>)}</g>;}
function Fir({x,y,h}:{x:number;y:number;h:number}){return <g><path d={`M${x} ${y-h}l${h*.32} ${h}h${-h*.64}Z`} fill="#1f534f"/><path d={`M${x-h*.12} ${y-h*.56}l${h*.12} ${-h*.19} ${h*.12} ${h*.19}`} fill="none" stroke="#dcebe3" strokeWidth="1.7"/></g>;}
/** Geometry and colours follow the approved Canvas portrait, in its native 120-unit coordinates. */
export function ChristmasAvatarBackground({arts}:{arts:ChristmasAvatarItemId[]}){
  const id=arts.find(id=>["lueurs-velodrome","fond-neige","avent-nuit-lanternes"].includes(id));
  if(!id)return null;
  const lantern=id==="avent-nuit-lanternes";
  return <g data-christmas-art={id}><circle cx="60" cy="60" r="60" fill={lantern?"#35223f":"#172c44"}/><path d="M0 48H120V120H0Z" fill={lantern?"#9d7384":id==="fond-neige"?"#668e9c":"#285549"}/><circle cx="94" cy="23" r={lantern?8:10} fill="#fbedd0"/>
    <path d="M0 65 20 39 42 62 65 33 92 59 120 46V120H0Z" fill={lantern?"#69546e":"#88aab6"}/><path d="m9 54 11-15 13 14-9-3-5 2-3-4Zm41-7 15-14 14 13-13-3-4 3-3-4Z" fill="#f5faf5"/>
    <Fir x={8} y={85} h={32}/><Fir x={109} y={92} h={43}/><Fir x={22} y={84} h={23}/><Fir x={97} y={85} h={27}/><path d="M0 86Q29 77 59 89Q92 77 120 86V120H0Z" fill="#e5eeea"/>
    {id==="lueurs-velodrome"?<g fill="none"><path d="M-10 107Q60 65 130 107M-10 113Q60 73 130 113" stroke="#b9ceca" strokeWidth="1.5"/><path d="M0 28Q60 48 120 28" stroke="#b8af85"/>{Array.from({length:11},(_,i)=><ellipse key={i} cx={i*12} cy={28+Math.sin(i/10*Math.PI)*10} rx="1.2" ry="1.6" fill={i%2?ivory:brass}/>)}</g>:<g>{[17,88].map(x=><g key={x}><rect x={x} y="65" width="17" height="17" rx="1" fill="#6c5450"/><path d={`M${x-3} 66l11.5-10 11.5 10Z`} fill={ivory}/><rect x={x+6} y="69" width="5" height="6" fill="#efcf89"/></g>)}</g>}
    {lantern?<g><path d="M0 28Q60 52 120 28" fill="none" stroke="#e2b483" strokeWidth=".6"/>{[[18,34],[37,40],[84,40],[104,32]].map(([x,y])=><g key={x}><path d={`M${x} ${y-4}v6`} stroke="#e2b483"/><ellipse cx={x} cy={y+5} rx="3.6" ry="4.8" fill="#ffd79c"/><path d={`M${x-2.5} ${y+2}h5m-5 6h5`} stroke="#b77752" strokeWidth=".7"/></g>)}</g>:null}<Snow/></g>;
}
const outfitPalettes: Partial<Record<ChristmasAvatarItemId, [string, string]>> = {
  "tenue-facteur": ["#913745", "#efe4ce"],
  "tenue-pere-noel": ["#b23446", "#fff3df"],
  "tenue-lutin": ["#15573f", "#ddbc73"],
  "tenue-aurore": ["#213b56", "#bdede0"],
  "avent-manteau-casse-noisette": ["#225b70", "#f4e0b0"],
};

export function ChristmasAvatarOutfit({ arts }: { arts: ChristmasAvatarItemId[] }) {
  const outfit = arts.find(id => outfitPalettes[id]);
  const palette = outfit && outfitPalettes[outfit];
  if (!palette) return null;
  return (
    <g data-christmas-art={outfit} strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 121C14 93 31 78 60 78C89 78 106 93 109 121Z" fill={palette[0]}/><path d="M40 84 60 105 80 84Q60 70 40 84Z" fill={palette[1]}/>
      {outfit==="tenue-pere-noel"?<g><path d="M40 84Q60 103 80 84M60 101V121" fill="none" stroke={ivory} strokeWidth="4.5"/><path d="M20 111Q60 119 100 111" fill="none" stroke="#273331" strokeWidth="6"/><rect x="54" y="110" width="12" height="9" rx="1.4" fill={brass}/><rect x="57" y="112" width="6" height="5" fill="#273331"/></g>:null}
      {outfit==="tenue-lutin"?<g><path d="m40 84 7 12 6-7 7 11 7-11 6 7 7-12-10 4-10 3-10-3Z" fill="#e1bd6c"/><path d="M60 100V120" stroke="#a5bf7d"/>{[104,110,116].map(y=><circle key={y} cx="64" cy={y} r="1.4" fill={brass}/>)}</g>:null}
      {outfit==="tenue-aurore"?<g><path d="M21 115Q40 85 60 111T102 106" fill="none" stroke="#54bca3" strokeWidth="3"/><path d="M19 119Q42 93 62 117T104 112" fill="none" stroke="#b1a2e0" strokeWidth="2"/><Star x={34} y={100} color={ivory}/><Star x={82} y={98} color={ivory}/><Star x={74} y={113} color={ivory}/></g>:null}
      {outfit==="avent-manteau-casse-noisette"?<g><path d="m42 83 9 9 9 3 9-3 9-9-5 12-13 6-13-6Z" fill="#ead09a"/><path d="M60 101V120" stroke="#e7c781"/>{[102,109,116].map(y=><g key={y}><path d={`M47 ${y}Q53 ${y-4} 60 ${y}Q67 ${y-4} 73 ${y}`} fill="none" stroke={brass}/><circle cx="47" cy={y} r="1.4" fill={brass}/><circle cx="73" cy={y} r="1.4" fill={brass}/></g>)}</g>:null}
      {outfit==="tenue-facteur"?<g><path d="m40 85 20 19 20-19M60 105V120" fill="none" stroke={brass}/><rect x="77" y="106" width="14" height="7" rx="1.3" fill="#d38572"/><Star x={84} y={109} r={2.6}/></g>:null}
    </g>
  );
}

export function ChristmasAvatarOverlay({arts}:{arts:ChristmasAvatarItemId[]}){
  const has=(id:string)=>arts.includes(id);
  return <g data-christmas-avatar={arts.join(",")} strokeLinecap="round" strokeLinejoin="round">
    {has("bonnet-relais")?<g data-christmas-art="bonnet-relais"><path d="M33 31Q36 9 57 6Q78 2 88 17L96 29 85 26Q75 12 66 18L83 33Z" fill={cranberry}/><path d="M37 28Q47 12 60 10Q48 21 49 30Z" fill="#d75d64"/><circle cx="95" cy="29" r="6" fill={ivory}/><path d="M34 31Q60 22 86 31" fill="none" stroke={ivory} strokeWidth="7.5"/></g>:null}
    {has("avent-bonnet-constellation")?<g data-christmas-art="avent-bonnet-constellation"><path d="M33 30Q33 16 44 10Q60 0 72 12L84 29Z" fill="#375481"/><path d="M35 28Q41 13 56 8Q46 18 47 28Z" fill="#5c75a0"/><circle cx="57" cy="7" r="4.9" fill="#dbe7ec"/><path d="M34 31Q60 23 85 31" fill="none" stroke="#dce7e9" strokeWidth="6"/><Star x={48} y={18} r={2.4}/><Star x={62} y={16}/><Star x={73} y={23}/></g>:null}
    {has("couronne-noel")?<g data-christmas-art="couronne-noel"><path d="M30 33Q60 10 90 33" fill="none" stroke="#164b37" strokeWidth="6"/>{Array.from({length:13},(_,i)=>{const a=Math.PI+i/12*Math.PI,x=60+Math.cos(a)*28,y=33+Math.sin(a)*13;return <g key={i}><ellipse cx={x} cy={y} rx="5.5" ry="2" transform={`rotate(${(a+.6)*180/Math.PI} ${x} ${y})`} fill={i%2?"#2e8756":"#63a66c"}/>{i%3===0?<circle cx={x+1} cy={y+1} r="1.8" fill="#cf4556"/>:null}</g>})}<Star x={60} y={18} r={4.2}/></g>:null}
    {has("bois-renne")?<g data-christmas-art="bois-renne"><path d="M34 31Q60 21 86 31" fill="none" stroke={cranberry} strokeWidth="3.5"/><path d="m36 29-7-10V7m0 10-9-7m9 2 7-8m48 25 7-10V7m0 10 9-7m-9 2-7-8" fill="none" stroke="#b78954" strokeWidth="3"/><circle cx="34" cy="32" r="2.6" fill={brass}/><circle cx="86" cy="32" r="2.6" fill={brass}/></g>:null}
    {has("barbe-pere-noel")?<g data-christmas-art="barbe-pere-noel"><path d="M37 60Q38 71 44 74Q58 67 76 61H83Q84 83 72 91L60 100Q42 88 37 74Z" fill="#e9e7dc"/><path d="M41 65Q47 74 60 72Q72 73 79 65Q78 85 60 95Q44 84 41 65Z" fill="#fffaf0"/><path d="M60 64Q49 58 43 67Q48 72 60 67Q72 73 78 66Q70 58 60 64Z" fill="#fffdf5"/></g>:null}
    {has("cache-cou-renne")?<g data-christmas-art="cache-cou-renne"><path d="M36 64Q60 73 84 64L80 81Q60 94 40 81Z" fill="#175447"/><path d="M39 69Q60 78 81 69M41 79Q60 88 79 79" fill="none" stroke="#71aa87"/><ellipse cx="60" cy="79" rx="3.5" ry="2.7" fill="#d55757"/><path d="m53 76-4-5m18 5 4-5" stroke={brass}/></g>:null}
    {has("avent-echarpe-pain-epices")?<g data-christmas-art="avent-echarpe-pain-epices"><path d="M37 66Q60 77 83 66L80 80Q61 92 40 81Z" fill="#b87548"/><path d="m74 80 11-3-1 25-11 4Z" fill="#a76240"/><path d="M39 71Q60 82 81 71M41 78Q60 88 79 79m-5 22v6m3-5v6m3-7v6m3-7v6" fill="none" stroke="#f5dfb7" strokeWidth="1.3"/><circle cx="79" cy="88" r="1.7" fill="#f9dfad"/><path d="M79 90V96M76 91H82M79 95l-3 3m3-3 3 3" stroke="#f9dfad" strokeWidth="1.6"/></g>:null}
    {has("lunettes-givre")?<g data-christmas-art="lunettes-givre"><path d="M36 46H84" stroke="#274c57" strokeWidth="2.3"/><path d="M39 44H57L56 53Q47 59 41 52ZM63 44H81L79 52Q73 59 64 53Z" fill="#8ccfd7" stroke="#f5dd9a" strokeWidth=".9"/><path d="m44 48 6-3m18 3 6-3" stroke="#f4fffa"/></g>:null}
    {arts.filter(id=>["couronne-rayons","halo-etoiles","cadre-grand-sapin","avent-cadre-givre"].includes(id)).map(id=>{const grand=id==="cadre-grand-sapin",ice=id==="avent-cadre-givre",radius=grand?55:57,count=id==="halo-etoiles"?16:grand?34:ice?12:22;return <g key={id} data-christmas-art={id}><circle cx="60" cy="60" r={radius} fill="none" stroke={grand?"#27694c":ice?"#acc7d7":brass} strokeWidth={grand?4:ice?3:1.1}/>{Array.from({length:count},(_,i)=>{const a=i/count*Math.PI*2,x=60+Math.cos(a)*radius,y=60+Math.sin(a)*radius;return ice?<g key={i} transform={`translate(${x} ${y})`} stroke="#f5ffff" strokeWidth=".8"><path d="M-4 0H4M0-4V4m-3-3 6 6m-6 0 6-6"/></g>:id==="halo-etoiles"?<Star key={i} x={x} y={y} r={i%2?1.8:2.6} color={i%2?ivory:brass}/>:<g key={i}><ellipse cx={x} cy={y} rx={grand?4.8:3.1} ry="1.8" transform={`rotate(${(a+.7)*180/Math.PI} ${x} ${y})`} fill={i%2?"#75a884":"#27694c"}/>{i%4===0?<circle cx={x+1} cy={y} r="1.5" fill={cranberry}/>:null}</g>})}{grand?<g><path d="M59 108Q40 96 41 107Q42 118 59 112M61 108Q80 96 79 107Q78 118 61 112Z" fill={cranberry}/><circle cx="60" cy="110" r="3.2" fill="#d25760"/><Star x={60} y={6} r={4.8}/></g>:null}</g>})}
  </g>;
}
