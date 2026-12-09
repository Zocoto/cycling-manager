// Read-only/offline sporting audit. This module never executes gameplay actions.
import { getRiderSportingProfile } from '../../lib/game/rider-profile.ts';
import { normalizeUrbanCobblesSegments, isUrbanCobbles } from '../../lib/game/urban-cobbles.ts';
import { ensureCompleteRaceSegments, resolveRaceProfileType } from '../../lib/game/race-profiles.ts';

const KEYS = ['mountain','hills','flat','cobbles','sprint','acceleration','downhill','endurance','resistance','recovery','breakaway','time_trial','prologue'];
const LABELS = { Grimpeur:'mountain',Puncheur:'hills','Coureur de tour':'tour',Rouleur:'time_trial',Sprinteur:'sprint','Coureur de pavés':'cobbles',Baroudeur:'breakaway' };
const MAIN = ['mountain','hills','cobbles','time_trial','sprint'];
const n = v => Number(v ?? 0);
const sum = a => a.reduce((x,y)=>x+y,0);
const round = x => Math.round(x*100)/100;

export const ACTUAL_ORIENTATION_RULES = {
  native_profile:'Exact native getRiderSportingProfile on natural ratings: threshold62; native double profile within4; Tour requires MO and TT62.',
  secondary:'A useful secondary needs natural terrain62, within8 of the rider’s strongest road/TT terrain and within8 in the native weighted family forecast. No fixed overall score or low-rating exemption.',
  helper:'A named domestique may support on a terrain at natural65, END or RES60, within12 in both terrain rating and weighted family forecast. This broader helper use is explicitly costed as support, never leadership.',
  long_hilly_climbs:'A native climber/GT may support a hilly stage only when actual climbs cover30% of its distance and the simulator’s length/gradient formula gives MO at least40% of climbing selection. Short punchy hills remain separate.',
  weak_riders:'Balanced and BAR-only public profiles use weighted terrain performance relative to their own best (within4); BAR is tactical and must not hide terrain aptitude. They never get all terrains by default.',
  rolling_support:'Rolling road support needs natural PLA65, END or RES60, and PLA within8 of the strongest road/TT terrain. It is not sprint leadership.',
  hybrids:'PAV remains primary on rough paved hybrids (native terrain64%PAV); hills are an extra selection/burden, not a mandatory second specialty for a true pavéman. Pure hills never substitute for PAV. Urban sprint cobbles use native geometry.',
  tours:'Every stage is classified separately. At least one real opportunity is necessary; less than half the stages is a limited stage-hunting programme requiring review, not unconditional compatibility.',
  exceptions:'Automatic CN, sponsor objectives, already-started/closed races and locked tour leaders remain explicit protected exceptions, not sporting matches.',
};

export function toActualNaturalRatings(rider) {
  const raw = rider.ratings ?? rider;
  return Object.fromEntries(KEYS.map(k=>[k,n(raw[k] ?? raw[k==='time_trial'?'timeTrial':k])]));
}

export function classifyActualRider(rider) {
  const r=toActualNaturalRatings(rider);
  const nativeProfile=getRiderSportingProfile({...r,timeTrial:r.time_trial});
  const nativeFamilies=nativeProfile.split(' / ').map(x=>LABELS[x]).filter(Boolean);
  // These are the game's family forecast weights, not a highest-stat classifier.
  const scores={
    mountain:.67*r.mountain+.11*r.hills+.09*r.endurance+.07*r.resistance+.03*r.acceleration+.03*r.downhill,
    hills:.62*r.hills+.13*r.acceleration+.09*r.resistance+.07*r.endurance+.06*r.mountain+.03*r.sprint,
    cobbles:.60*r.cobbles+.14*r.resistance+.10*r.endurance+.08*r.flat+.04*r.sprint+.04*r.acceleration,
    time_trial:.66*r.time_trial+.11*r.endurance+.08*r.flat+.07*r.resistance+.05*r.prologue+.03*r.acceleration,
    sprint:.68*r.sprint+.15*r.acceleration+.07*r.flat+.06*r.resistance+.04*r.endurance,
    rolling:.60*r.flat+.20*r.endurance+.20*r.resistance,
  };
  // BAR has no race terrain. Keep the UI label but measure road aptitude
  // separately so an 80BAR/70VAL rider is not prohibited from every course.
  const benchmark=Math.max(...MAIN.map(k=>r[k]),r.flat);
  const scoreBenchmark=Math.max(...MAIN.map(k=>scores[k]));
  const strongSecondary=MAIN.filter(k=>r[k]>=62&&benchmark-r[k]<=8&&scoreBenchmark-scores[k]<=8&&!nativeFamilies.includes(k));
  const needsTerrainInference=nativeFamilies.length===0||nativeFamilies.every(f=>f==='breakaway');
  const balancedFamilies=needsTerrainInference?MAIN.filter(k=>scoreBenchmark-scores[k]<=4):[];
  const rollingSupport=r.flat>=65&&(r.endurance>=60||r.resistance>=60)&&benchmark-r.flat<=8;
  return {native_profile:nativeProfile,native_families:nativeFamilies,natural:r,
    family_scores:Object.fromEntries(Object.entries(scores).map(([k,v])=>[k,round(v)])),
    strong_secondary_families:strongSecondary,balanced_relative_families:balancedFamilies,rolling_support:rollingSupport,
    strongest_terrain_rating:benchmark,strongest_weighted_family_score:round(scoreBenchmark)};
}

export function describeActualStage(stage, rawSegments=[]) {
  const loaded=rawSegments.map((x,i)=>({id:x.id,segmentNumber:n(x.segment_number??x.segmentNumber??i+1),
      terrain:x.terrain_type??x.terrain,surface:x.surface_type??x.surface,distanceKm:n(x.distance_km??x.distanceKm),
      averageGradientPct:n(x.average_gradient_pct??x.averageGradientPct),cobblesStyle:x.cobbles_style??x.cobblesStyle,prime:null}))
      .sort((a,b)=>a.segmentNumber-b.segmentNumber);
  const loadedDistance=sum(loaded.map(x=>x.distanceKm));
  const complete=ensureCompleteRaceSegments({segments:loaded,distanceKm:n(stage.distance_km),profileType:stage.profile_type,seed:stage.id});
  const resolvedProfile=resolveRaceProfileType(stage.profile_type,complete);
  const segments=normalizeUrbanCobblesSegments({stageType:stage.stage_type??'road',profileType:resolvedProfile,segments:complete});
  const distance=sum(segments.map(x=>x.distanceKm))||n(stage.distance_km);
  const climbs=segments.filter(x=>x.terrain==='climb'&&x.averageGradientPct>0);
  const roughKm=sum(segments.filter(x=>x.surface==='cobbles'&&!isUrbanCobbles(x)).map(x=>x.distanceKm));
  const urbanKm=sum(segments.filter(x=>isUrbanCobbles(x)).map(x=>x.distanceKm));
  const climbKm=sum(climbs.map(x=>x.distanceKm));
  const ascent=sum(climbs.map(x=>x.distanceKm*x.averageGradientPct*10));
  const longClimbs=climbs.filter(x=>x.distanceKm>=5&&x.averageGradientPct>=4);
  const maxClimb=Math.max(0,...climbs.map(x=>x.distanceKm));
  const mountainClimbWeight=climbKm?sum(climbs.map(x=>x.distanceKm*Math.max(.18,Math.min(.82,
    .18+Math.max(0,Math.abs(x.averageGradientPct)-3)*.07+Math.max(0,x.distanceKm-5)*.025))))/climbKm:0;
  const variant=stage.profile_variant??'';
  const tt=/time_trial|prologue/.test(stage.stage_type??'')||/time_trial|prologue/.test(stage.profile_type??'');
  let family,required;
  if(tt){family='time_trial';required=['time_trial'];}
  else if(roughKm>0||/cobbl/.test(variant)||resolvedProfile==='cobbles'){
    const hilly=climbKm>0&&(/hilly/.test(variant)||climbs.length>=3||ascent>=500);
    family=hilly?'hilly_cobbles':'cobbles';required=['cobbles'];
  }else if(resolvedProfile==='mountain'){family='mountain';required=['mountain'];}
  else if(resolvedProfile==='hilly'){family='hills';required=['hills'];}
  else if(['flat','sprint'].includes(resolvedProfile)){family='sprint';required=['sprint'];}
  else if(resolvedProfile==='mixed'){
    family=climbKm>0?'hills':'rolling';required=[family==='hills'?'hills':'rolling'];
  }else{family='unknown';required=[];}
  return {id:stage.id,day:n(stage.day??stage.day_number),slot:stage.day_slot??stage.slot,stage_type:stage.stage_type,
    profile_type:stage.profile_type,resolved_profile_type:resolvedProfile,profile_variant:stage.profile_variant??null,family,required_families:required,
    secondary_demands:family==='hilly_cobbles'?['hills']:[],
    distance_km:round(distance),rough_cobbles_km:round(roughKm),urban_cobbles_km:round(urbanKm),
    climb_km:round(climbKm),ascent_m:round(ascent),long_climbs:longClimbs.length,max_climb_km:maxClimb,segment_count:segments.length,
    mountain_climb_weight:round(mountainClimbWeight),
    loaded_distance_km:round(loadedDistance),route_evidence:complete===loaded?'actual_segments':'native_regenerated_route',
    sprint_opportunity:!tt&&family==='sprint'};
}

function familyMatch(profile,family,{support=false}={}) {
  const native=profile.native_families;
  if(native.includes(family)||(family==='mountain'&&native.includes('tour'))||(family==='time_trial'&&native.includes('tour'))) return 'native';
  if(profile.strong_secondary_families.includes(family)) return 'secondary';
  if(profile.balanced_relative_families.includes(family)) return 'balanced_relative';
  if(family==='rolling'&&profile.rolling_support) return 'rolling_support';
  if(support&&profile.natural[family]>=65&&(profile.natural.endurance>=60||profile.natural.resistance>=60)&&
    profile.strongest_terrain_rating-profile.natural[family]<=12&&
    profile.strongest_weighted_family_score-profile.family_scores[family]<=12) return 'terrain_support';
  return null;
}

export function assessActualRaceSuitability(rider,race,{role='domestique',stageDescriptions,profile}={}) {
  profile??=classifyActualRider(rider);
  const stages=stageDescriptions??race.stages.map(st=>describeActualStage(st,st.segments??[]));
  const leader=/leader/.test(role);
  const evaluated=stages.map(stage=>{
    const matches=stage.required_families.map(f=>({family:f,match:familyMatch(profile,f,{support:!leader})}));
    let match=matches.length&&matches.every(x=>x.match)?'oriented':null;
    if(match&&matches.some(x=>x.match==='terrain_support'))match='terrain_support';
    if(stage.family==='sprint'&&!leader&&profile.rolling_support) match='rolling_support';
    if(!match&&stage.family==='hills'&&!leader&&stage.climb_km>=stage.distance_km*.30&&stage.mountain_climb_weight>=.40&&
      (profile.native_families.includes('mountain')||profile.native_families.includes('tour'))&&
      (profile.natural.endurance>=60||profile.natural.resistance>=60))match='terrain_support';
    const secondaryDemands=(stage.secondary_demands??[]).map(f=>({family:f,match:familyMatch(profile,f,{support:!leader})}));
    return {...stage,matches,secondary_demands:secondaryDemands,match};
  });
  const oriented=evaluated.filter(x=>x.match==='oriented').length;
  const support=evaluated.filter(x=>['rolling_support','terrain_support'].includes(x.match)).length;
  const secondary=evaluated.filter(x=>x.match==='secondary_hybrid').length;
  const favorable=oriented+support+secondary;
  let verdict=favorable===0?'antagonistic':favorable===evaluated.length?'oriented':favorable*2>=evaluated.length?'mixed_appropriate':'limited_opportunities';
  if(evaluated.some(x=>x.family==='unknown'))verdict='unknown_route';
  if(favorable===evaluated.length&&secondary>0)verdict='secondary_hybrid_review';
  const reasons=[];
  if(verdict==='antagonistic')reasons.push('Aucune étape ne correspond au profil natif, à une vraie spécialité secondaire ou à un soutien roulant identifié.');
  if(verdict==='limited_opportunities')reasons.push(`${favorable}/${evaluated.length} étapes favorables seulement : chasseur d’étapes limité, vérifier le coût des autres étapes.`);
  if(support)reasons.push(`${support} étape(s) de soutien explicite ; aptitude à diriger la course non présumée.`);
  const hillBurden=evaluated.filter(st=>st.family==='hilly_cobbles'&&st.match&&st.secondary_demands.some(d=>!d.match)).length;
  if(hillBurden)reasons.push(`${hillBurden} profil(s) pavés/vallons : aptitude PAV pertinente, mais les bosses augmentent sa difficulté sans en faire un pur puncheur.`);
  if(secondary)reasons.push('Pavés cohérents, vallon secondaire qualifié mais inférieur au profil natif : rôle de soutien à vérifier.');
  if(leader&&verdict==='mixed_appropriate')reasons.push('Aptitude partielle : le rôle de leader du général doit être évalué séparément.');
  const badFamilies=[...new Set(evaluated.filter(x=>!x.match).map(x=>x.family))];
  if(badFamilies.length)reasons.push(`Étapes hors orientation : ${badFamilies.join(', ')}.`);
  const allNative=evaluated.every(x=>x.matches.length&&x.matches.every(y=>y.match==='native'));
  // Forbid only demonstrated antagonism, not uncertain secondary use. The
  // optimizer may keep an existing poor start at a high explicit penalty.
  const certainAntagonism=verdict==='antagonistic'&&evaluated.every(st=>st.required_families.length&&
    st.required_families.every(f=>f!=='rolling'&&profile.natural[f]<62&&profile.strongest_terrain_rating-profile.natural[f]>=12));
  if(verdict==='antagonistic'&&!certainAntagonism){verdict='secondary_review';
    reasons[0]='Aucune adéquation confirmée par les règles fortes ; spécialité secondaire/rôle de soutien à examiner, sans interdiction automatique.';}
  const kind=verdict==='antagonistic'?'antagonistic':verdict==='unknown_route'?'unknown':
    verdict==='limited_opportunities'?'limited':support===evaluated.length?'support':allNative?'primary':'secondary';
  const cost=(verdict==='secondary_review'?8:{primary:0,secondary:2,support:3,limited:15,antagonistic:100,unknown:100}[kind])+(hillBurden?2:0);
  return {kind,cost,forbidden:certainAntagonism,certain_antagonism:certainAntagonism,favourableStages:favorable,totalStages:evaluated.length,
    verdict,strict_compatible:['oriented','mixed_appropriate'].includes(verdict),native_profile:profile.native_profile,
    role,stage_count:evaluated.length,oriented_stages:oriented,support_stages:support,secondary_stages:secondary,
    favorable_stages:favorable,sprint_opportunities:evaluated.filter(x=>x.sprint_opportunity).length,
    reasons,stages:evaluated};
}

export function createActualSpecialtyAuditor(snapshot,segmentRows=[]) {
  const grouped=new Map();
  for(const row of segmentRows){const s=row.segment??row;const id=row.stage_id??s.stage_id;if(!grouped.has(id))grouped.set(id,[]);grouped.get(id).push(s);}
  const profiles=new Map(snapshot.riders.map(r=>[r.id,classifyActualRider(r)]));
  const stages=new Map(snapshot.calendar.map(r=>[r.id,r.stages.map(st=>describeActualStage(st,grouped.get(st.id)??st.segments??[]))]));
  const assess=(rider,race,options={})=>assessActualRaceSuitability(rider,race,{...options,profile:profiles.get(rider.id)??classifyActualRider(rider),stageDescriptions:stages.get(race.id)});
  return {profiles,stages,assess};
}

export function buildActualOrientationAudit(snapshot,segmentRows=[]) {
  const auditor=createActualSpecialtyAuditor(snapshot,segmentRows),races=new Map(snapshot.calendar.map(r=>[r.id,r]));
  const rows=snapshot.riders.map(rider=>{
    const entries=snapshot.registrations.filter(reg=>['accepted','pending'].includes(reg.status)&&reg.rider_ids.includes(rider.id)).map(reg=>{
      const race=races.get(reg.race_edition_id);if(!race)return {race_edition_id:reg.race_edition_id,missing_calendar:true};
      const role=reg.roles.find(x=>(x.riderId??x.rider_id)===rider.id)?.role??'auto';
      return {registration_id:reg.id,race_edition_id:race.id,name:race.name,category:race.category,status:reg.status,
        competition_type:race.competition_type,entry_method:reg.entry_method,mutable:reg.mutable,
        protection_reasons:reg.protection_reasons??[],first_day:race.first_day,last_day:race.last_day,
        ...auditor.assess(rider,race,{role})};
    });
    for(const entry of snapshot.external_engagements??[]){
      if(entry.rider_id!==rider.id)continue;
      const race=races.get(entry.race_edition_id);if(!race)continue;
      entries.push({registration_id:entry.registration_id,race_edition_id:race.id,name:race.name,category:race.category,
        status:entry.status,competition_type:race.competition_type,entry_method:entry.registration.entry_method,
        external_to_club:true,mutable:false,protection_reasons:['external_national_registration'],first_day:race.first_day,last_day:race.last_day,
        ...auditor.assess(rider,race,{role:entry.roster.race_role??entry.roster.role??'auto'})});
    }
    const counts={};for(const entry of entries)counts[entry.verdict]=(counts[entry.verdict]??0)+1;
    return {rider_id:rider.id,name:rider.name,team_id:rider.team_id,bot_key:snapshot.context.find(t=>t.team_id===rider.team_id)?.bot_key,
      projected_season_race_days:rider.projected_season_race_days,season_race_days:rider.season_race_days,
      ...auditor.profiles.get(rider.id),equipment_bonus:rider.equipment_bonus,entry_counts:counts,entries};
  });
  const teams=snapshot.context.map(team=>{
    const riders=rows.filter(r=>r.team_id===team.team_id),entries=riders.flatMap(r=>r.entries);
    return {bot_key:team.bot_key,team_id:team.team_id,rider_count:riders.length,entry_rider_pairs:entries.length,
      antagonistic_pairs:entries.filter(e=>e.verdict==='antagonistic').length,
      mutable_antagonistic_pairs:entries.filter(e=>e.verdict==='antagonistic'&&e.mutable).length,
      limited_pairs:entries.filter(e=>e.verdict==='limited_opportunities').length,
      native_jdc_below25:riders.filter(r=>r.projected_season_race_days<25).map(r=>r.name),
      native_jdc_above30:riders.filter(r=>r.projected_season_race_days>30).map(r=>({name:r.name,total:r.projected_season_race_days}))};
  });
  return {generated_at:new Date().toISOString(),source_now:snapshot.now,rules:ACTUAL_ORIENTATION_RULES,
    rider_count:rows.length,team_count:teams.length,teams,riders:rows};
}
