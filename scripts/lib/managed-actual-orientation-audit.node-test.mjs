import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyActualRider, describeActualStage, assessActualRaceSuitability, createActualSpecialtyAuditor } from './managed-actual-orientation-audit.mjs';
import { createManagedSportingScorer } from './managed-test-sporting-score.mjs';

const rider=(more={})=>({id:'r',name:'Test',mountain:45,hills:45,flat:55,cobbles:45,sprint:45,time_trial:45,
  acceleration:55,downhill:55,endurance:60,resistance:60,recovery:55,breakaway:45,prologue:45,...more});
const stage=(profile,more={})=>({id:`stage-${profile}`,distance_km:60,stage_number:1,stage_type:profile==='time_trial'?'individual_time_trial':'road',profile_type:profile,...more});
const race=(stages)=>({id:'race',race_id:'base-race',race_format:stages.length>1?'stage_race':'one_day',stages});
const flat=stage('sprint');

test('native label is exact; equipment never changes intrinsic specialty',()=>{
  const p=classifyActualRider(rider({sprint:83,acceleration:84,cobbles:74,equipment_bonus:{mountain:30}}));
  assert.equal(p.native_profile,'Sprinteur');assert.deepEqual(p.native_families,['sprint']);
});

test('BAR label does not hide an independently inferred terrain orientation',()=>{
  const p=classifyActualRider(rider({breakaway:82,hills:70,mountain:51,sprint:50}));
  assert.equal(p.native_profile,'Baroudeur');assert.ok(p.balanced_relative_families.includes('hills'));
  assert.equal(assessActualRaceSuitability(rider({breakaway:82,hills:70}),race([stage('hilly')])).forbidden,false);
});

test('sub62 balanced riders do not receive every terrain automatically',()=>{
  const p=classifyActualRider(rider({sprint:61,acceleration:65,mountain:35,hills:36,time_trial:38}));
  assert.equal(p.native_profile,'Coureur équilibré');assert.ok(p.balanced_relative_families.includes('sprint'));
  assert.ok(!p.balanced_relative_families.includes('mountain'));
});

test('sprinter cannot become a climber because of absolute forecast or low ratings',()=>{
  const assessment=assessActualRaceSuitability(rider({sprint:87,acceleration:89,mountain:48}),race([stage('mountain')]));
  assert.equal(assessment.kind,'antagonistic');assert.equal(assessment.forbidden,true);
});

test('a rouleur can support a rolling road race without becoming its sprint leader',()=>{
  const r=rider({time_trial:78,flat:77,sprint:45,endurance:70,resistance:71});
  assert.equal(assessActualRaceSuitability(r,race([flat]),{role:'domestique'}).kind,'support');
  assert.equal(assessActualRaceSuitability(r,race([flat]),{role:'leader_sprinter'}).kind,'antagonistic');
});

test('a useful secondary pavé aptitude is allowed as helper and remains explicit',()=>{
  const r=rider({sprint:83,cobbles:74,flat:82,endurance:60,resistance:75,acceleration:84});
  const assessment=assessActualRaceSuitability(r,race([stage('cobbles')]),{role:'domestique'});
  assert.equal(assessment.kind,'support');assert.equal(assessment.forbidden,false);
});

test('poor TT is a certain mismatch, distinct from a genuinely strong secondary',()=>{
  assert.equal(assessActualRaceSuitability(rider({hills:80,time_trial:50}),race([stage('time_trial')])).forbidden,true);
  assert.equal(assessActualRaceSuitability(rider({hills:80,time_trial:75}),race([stage('time_trial')])).forbidden,false);
});

test('mixed tour opportunities are counted, never upgraded by one favorable stage',()=>{
  const r=rider({sprint:85,mountain:45,hills:45,time_trial:45});
  const assessment=assessActualRaceSuitability(r,race([flat,stage('mountain'),stage('mountain',{id:'m2'}),stage('time_trial')]));
  assert.equal(assessment.kind,'limited');assert.equal(assessment.favourableStages,1);assert.equal(assessment.totalStages,4);
});

test('hybrid paved hills retain PAV priority and expose the extra climb burden',()=>{
  const s=stage('hilly',{distance_km:20,profile_variant:'hilly_cobbles'});
  const desc=describeActualStage(s,[{segment_number:1,distance_km:10,terrain_type:'flat',surface_type:'cobbles',average_gradient_pct:0},
    {segment_number:2,distance_km:3,terrain_type:'climb',surface_type:'cobbles',average_gradient_pct:5},
    {segment_number:3,distance_km:7,terrain_type:'flat',surface_type:'asphalt',average_gradient_pct:0}]);
  assert.equal(desc.family,'hilly_cobbles');assert.equal(desc.rough_cobbles_km,13);
  assert.deepEqual(desc.required_families,['cobbles']);assert.deepEqual(desc.secondary_demands,['hills']);
  const paver=rider({cobbles:69,hills:42,mountain:56,resistance:67});
  const assessment=assessActualRaceSuitability(paver,race([s]),{stageDescriptions:[desc]});
  assert.equal(assessment.kind,'primary');assert.equal(assessment.forbidden,false);assert.equal(assessment.cost,2);
  assert.equal(assessActualRaceSuitability(rider({hills:80,cobbles:42}),race([s]),{stageDescriptions:[desc]}).forbidden,true);
});

test('long hilly ascents can use a climber helper without merging hills and mountains',()=>{
  const s=stage('hilly',{distance_km:30});
  const segments=[{segment_number:1,distance_km:10,terrain_type:'climb',surface_type:'asphalt',average_gradient_pct:5},
    {segment_number:2,distance_km:10,terrain_type:'descent',surface_type:'asphalt',average_gradient_pct:-5},
    {segment_number:3,distance_km:10,terrain_type:'flat',surface_type:'asphalt',average_gradient_pct:0}];
  const desc=describeActualStage(s,segments),r=rider({mountain:75,hills:48,endurance:70});
  assert.equal(assessActualRaceSuitability(r,race([s]),{stageDescriptions:[desc],role:'domestique'}).kind,'support');
  assert.equal(assessActualRaceSuitability(r,race([s]),{stageDescriptions:[desc],role:'leader'}).kind,'antagonistic');
  const short=describeActualStage(s,[{...segments[0],distance_km:3},{...segments[1],distance_km:3},{...segments[2],distance_km:24}]);
  assert.equal(assessActualRaceSuitability(r,race([s]),{stageDescriptions:[short]}).kind,'antagonistic');
});

test('stale distance segments are replaced by the identical native application path',()=>{
  const s=stage('sprint',{id:'littoral-regression',distance_km:72});
  const bad=[{segment_number:1,distance_km:240,terrain_type:'climb',surface_type:'asphalt',average_gradient_pct:8}];
  const desc=describeActualStage(s,bad);
  assert.equal(desc.route_evidence,'native_regenerated_route');assert.equal(desc.distance_km,72);
  assert.equal(desc.family,'sprint');
  const snapshot={riders:[rider({sprint:85})],calendar:[race([s])]};
  const withStale=createManagedSportingScorer(snapshot,bad.map(segment=>({stage_id:s.id,segment})));
  const withoutStale=createManagedSportingScorer(snapshot,[]);
  assert.equal(withStale(snapshot.riders[0],snapshot.calendar[0]),withoutStale(snapshot.riders[0],snapshot.calendar[0]));
});

test('auditor assessment caches descriptors without mutating snapshot',()=>{
  const snapshot={riders:[rider({sprint:85})],calendar:[race([flat])]};
  const copy=JSON.stringify(snapshot),a=createActualSpecialtyAuditor(snapshot,[]);
  assert.equal(a.assess(snapshot.riders[0],snapshot.calendar[0],{role:'leader_sprinter'}).kind,'primary');
  assert.equal(JSON.stringify(snapshot),copy);
});
