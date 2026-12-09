import test from 'node:test';
import assert from 'node:assert/strict';
import { getRaceFavoriteScore } from '../../lib/game/race-favorites.ts';
import { buildRaceSegments } from '../../lib/game/race-profiles.ts';
import { isUrbanCobbles, normalizeUrbanCobblesSegments } from '../../lib/game/urban-cobbles.ts';
import { createManagedSportingScorer } from './managed-test-sporting-score.mjs';

const rider=(more={})=>({id:'r',name:'Test',mountain:60,hills:65,flat:60,cobbles:60,sprint:55,
  acceleration:60,downhill:60,endurance:65,resistance:65,recovery:60,breakaway:50,time_trial:50,prologue:50,...more});
const stage=(more={})=>({id:'arctic-stage',stage_number:1,stage_type:'road',profile_type:'hilly',profile_variant:null,distance_km:289,...more});
const race=s=>({id:'race',race_id:'base-race',race_format:'one_day',stages:[s]});
const segments=parts=>parts.map(([distanceKm,terrain,surface,averageGradientPct],index)=>({segmentNumber:index+1,
  distanceKm,terrain,surface,averageGradientPct,prime:null}));
const rows=(s,parts)=>parts.map(part=>({stage_id:s.id,segment:{segment_number:part.segmentNumber,distance_km:part.distanceKm,
  terrain_type:part.terrain,surface_type:part.surface,average_gradient_pct:part.averageGradientPct,cobbles_style:part.cobblesStyle}}));
const score=(s,parts,r)=>createManagedSportingScorer({calendar:[race(s)]},rows(s,parts))(r,race(s));
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,`${actual} != ${expected}`);
function nativeScore(s,parts,r,profileType=s.profile_type){
  const {time_trial:timeTrial,...ratings}=r;
  return getRaceFavoriteScore({raceFormat:'one_day',stages:[{id:s.id,stageNumber:1,stageType:s.stage_type,
    profileType,distanceKm:s.distance_km,segments:parts}]},{id:r.id,name:r.name,ratings:{...ratings,timeTrial}});
}

// Authored Arctic geometry: 289 km, 50 km rough cobbles and 52 km climbing.
const arctic=segments([[40,'flat','asphalt',0],[25,'flat','cobbles',0],[30,'flat','asphalt',0],
  [20,'climb','asphalt',2.5],[15,'descent','asphalt',-2.8],[35,'flat','asphalt',0],[25,'flat','cobbles',0],
  [18,'climb','asphalt',4],[15,'descent','asphalt',-4],[26,'flat','asphalt',0],[10,'climb','asphalt',6],
  [26,'flat','asphalt',0],[4,'climb','asphalt',8.4]]);

test('Arctic HIL without variant uses native route geometry and values its cobbled specialist',()=>{
  const s=stage(),puncheur=rider({id:'hills',mountain:57,hills:81,flat:47,cobbles:67,endurance:68}),
    paver=rider({id:'pave',mountain:72,hills:69,flat:76,cobbles:76,endurance:73});
  assert.ok(nativeScore(s,arctic,puncheur)>nativeScore(s,arctic,paver),'Pure HIL forecast hides the pavé demand');
  close(score(s,arctic,paver),nativeScore(s,arctic,paver,'mixed'));
  assert.ok(score(s,arctic,paver)>score(s,arctic,puncheur));
  assert.equal(s.profile_type,'hilly'); assert.equal(s.profile_variant,null);
});

test('stale rough-cobble segments cannot switch a regenerated ordinary HIL stage',()=>{
  const s=stage({id:'stale-hilly',distance_km:72}),r=rider({cobbles:85});
  const stale=segments([[240,'flat','cobbles',0]]);
  const regenerated=buildRaceSegments({distanceKm:72,profileType:'hilly',seed:s.id});
  close(score(s,stale,r),score(s,[],r));
  close(score(s,stale,r),nativeScore(s,regenerated,r));
});

test('ordinary asphalt HIL scoring stays unchanged and does not gain a PAV preference',()=>{
  const s=stage({distance_km:60}),parts=segments([[30,'flat','asphalt',0],[10,'climb','asphalt',4],
    [10,'descent','asphalt',-4],[10,'climb','asphalt',4]]);
  const r=rider();
  close(score(s,parts,r),nativeScore(s,parts,r));
  close(score(s,parts,r),score(s,parts,{...r,cobbles:85}));
});

test('native urban rolling cobbles keep their existing flat scoring',()=>{
  const s=stage({id:'urban-stage',profile_type:'flat',distance_km:164});
  const parts=segments([[128,'flat','asphalt',0],[3,'flat','cobbles',0],[5,'flat','asphalt',0],
    [3,'flat','cobbles',0],[5,'flat','asphalt',0],[3,'flat','cobbles',0],[5,'flat','asphalt',0],
    [3,'flat','cobbles',0],[5,'flat','asphalt',0],[4,'flat','cobbles',0]]);
  const normalized=normalizeUrbanCobblesSegments({stageType:'road',profileType:'flat',segments:parts});
  assert.equal(normalized.filter(isUrbanCobbles).length,5);
  const r=rider({sprint:78});
  close(score(s,parts,r),nativeScore(s,normalized,r));
  close(score(s,parts,r),score(s,parts,{...r,cobbles:85}));
});

test('actual rough cobbles are honored after the native profile resolves to HIL',()=>{
  const s=stage({profile_type:'flat',distance_km:30}),r=rider({cobbles:78});
  const parts=segments([[10,'flat','cobbles',0],[16,'flat','asphalt',0],[4,'climb','asphalt',5]]);
  close(score(s,parts,r),nativeScore(s,parts,r,'mixed'));
});

test('rough HIL route selection has no added cobbled-distance threshold',()=>{
  const s=stage({distance_km:60}),r=rider({cobbles:78});
  const parts=segments([[0.1,'flat','cobbles',0],[55.9,'flat','asphalt',0],[4,'climb','asphalt',5]]);
  close(score(s,parts,r),nativeScore(s,parts,r,'mixed'));
});

test('untrusted urban tags cannot conceal Arctic rough cobbles and inputs stay untouched',()=>{
  const s=stage(),parts=arctic.map(part=>({...part,...(part.surface==='cobbles'?{cobblesStyle:'urban'}:{})}));
  const snapshot={calendar:[race(s)]},loaded=rows(s,parts),before=JSON.stringify({snapshot,loaded});
  const r=rider({cobbles:78});
  close(createManagedSportingScorer(snapshot,loaded)(r,snapshot.calendar[0]),nativeScore(s,arctic,r,'mixed'));
  assert.equal(JSON.stringify({snapshot,loaded}),before);
});
