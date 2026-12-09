// Offline native-delta ordering. Search never opens a database or writes gameplay.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const stageSlots=stages=>new Set(stages.map(stage=>{const day=stage.day??stage.day_number??stage.season_day_id,slot=stage.slot??stage.day_slot;
  assert.ok(day!=null&&slot!=null,'A current stage day/slot is required for correction ordering');return `${day}:${slot}`;}));
const overlap=(a,b)=>[...a].some(slot=>b.has(slot));

export function orderManagedTestCorrectionActions(team,actions,snapshot,races,{maxStates=20000}={}){
  const initial=new Map(),slots=new Map([...races].map(([id,race])=>[id,stageSlots(race.stages)]));
  for(const reg of snapshot.registrations??[])if(reg.team_id===team.team_id&&reg.status==='accepted'){
    const stages=races.get(reg.race_edition_id)?.stages??snapshot.busy?.find(row=>row.registration_id===reg.id)?.stages;
    if(stages?.length)initial.set(reg.race_edition_id,{roles:structuredClone(reg.roles??[]),ids:new Set(reg.rider_ids??[]),slots:stageSlots(stages)});
  }
  for(const busy of snapshot.busy??[])if(busy.registration_status==='accepted'&&!initial.has(busy.race_edition_id)
    &&snapshot.riders.some(rider=>rider.id===busy.rider_id&&rider.team_id===team.team_id)){
    const rows=snapshot.busy.filter(row=>row.race_edition_id===busy.race_edition_id&&row.registration_status==='accepted');
    initial.set(busy.race_edition_id,{roles:[],ids:new Set(rows.map(row=>row.rider_id)),slots:stageSlots(busy.stages)});
  }
  const withdrawalNames=new Set(['withdraw_current_team_national_championship_rider','withdraw_current_team_from_race']);
  const prefix=actions.filter(action=>withdrawalNames.has(action.rpc));
  for(const action of prefix)if(action.rpc==='withdraw_current_team_from_race')initial.delete(action.args.p_race_edition_id);
  else{const current=initial.get(action.args.p_race_edition_id);current?.ids.delete(action.args.p_rider_id);if(current)current.roles=current.roles.filter(row=>row.riderId!==action.args.p_rider_id);}
  const pendingInitial=structuredClone(actions.filter(action=>!withdrawalNames.has(action.rpc)));
  const published=new Set((snapshot.press??[]).filter(row=>row.status==='published'&&row.team_id===team.team_id).map(row=>`${row.race_edition_id}:${row.leader_rider_id}`));
  const finalReservations=new Map(),initialRosters=new Map([...initial].map(([id,entry])=>[id,new Set(entry.ids)]));
  for(const reg of snapshot.registrations??[])if(reg.team_id===team.team_id&&['accepted','pending'].includes(reg.status)){
    const action=pendingInitial.find(action=>action.args.p_race_edition_id===reg.race_edition_id);
    if(prefix.some(action=>action.rpc==='withdraw_current_team_from_race'&&action.args.p_race_edition_id===reg.race_edition_id))continue;
    for(const id of action?.args.p_roster.map(row=>row.riderId)??reg.rider_ids){if(!finalReservations.has(id))finalReservations.set(id,new Set());for(const slot of slots.get(reg.race_edition_id)??[])finalReservations.get(id).add(slot);}
  }
  // Owner's persistent sprint-only instruction: never borrow Amen as a buffer.
  const excludedHelpers=new Set(['a1c0d330-7e95-4f05-b4f2-bc4ad9a7fb5f']);
  const own=snapshot.riders.filter(rider=>rider.team_id===team.team_id&&rider.status==='active'&&!excludedHelpers.has(rider.id));
  const helperHealthy=(rider,race)=>{
    const campDays=new Set((rider.camps??[]).flatMap(c=>Array.from({length:Math.max(0,Math.min(c.end_day_number,(c.interruption_effective_day_number??99)-1)-c.start_day_number+1)},(_,i)=>c.start_day_number+i)));
    if(!(rider.camps??[]).length)for(const day of rider.camp_days??[])campDays.add(day);
    return !race.stages.some(stage=>campDays.has(stage.day??stage.day_number))
      &&!(Date.parse(rider.injury_until)>Math.min(...race.stages.map(stage=>Date.parse(stage.departure_at))))
      &&!(snapshot.unavailabilities??[]).includes(`${race.id}:${rider.id}`);
  };

  const dependency=(action,current)=>{const edition=action.args.p_race_edition_id,old=current.get(edition)?.ids??new Set();return action.args.p_roster.filter(row=>!old.has(row.riderId)).map(row=>({id:row.riderId,sources:[...current].filter(([other,entry])=>other!==edition&&entry.ids.has(row.riderId)&&overlap(slots.get(edition),entry.slots)).map(([other])=>other)}));};
  const current=new Map(initial),pending=structuredClone(pendingInitial),ordered=[...prefix],buffers=new Map(),relayedSources=new Set();let moves=0;
  const ready=action=>dependency(action,current).every(dep=>!dep.sources.length);
  const isObjective=edition=>snapshot.objectives?.some(objective=>objective.team_id===team.team_id&&!['achieved','completed','failed','cancelled','expired'].includes(objective.status)
    &&(objective.race_edition_id===edition||objective.target_details?.raceEditionId===edition||objective.target_details?.raceId===races.get(edition).race_id));
  function relayLoan(){
    // Relay only through a one-day which ALREADY belongs to the reviewed plan.
    // Its former final write becomes a reviewed helper interim; the identical
    // final write is delayed until the borrowed rider has returned from the cycle.
    for(const action of pending){const edition=action.args.p_race_edition_id,entry=current.get(edition),race=races.get(edition),wanted=new Set(action.args.p_roster.map(row=>row.riderId));
      if(action.rpc!=='update_current_team_race_roster_with_roles'||!entry||buffers.has(edition)&&entry.ids.has(buffers.get(edition)))continue;
      const outgoing=entry.roles.filter(row=>!wanted.has(row.riderId)&&!published.has(edition+':'+row.riderId)&&depsFor(row.riderId,edition));
      if(!outgoing.length)continue;
      for(const helper of own){
        if(entry.ids.has(helper.id)||initialRosters.get(edition)?.has(helper.id)||wanted.has(helper.id)||!helperHealthy(helper,race))continue;
        if(pending.some(other=>other!==action&&other.args.p_roster.some(row=>row.riderId===helper.id)&&overlap(entry.slots,slots.get(other.args.p_race_edition_id))))continue;
        const sources=[...current].filter(([other,source])=>other!==edition&&source.ids.has(helper.id)&&overlap(entry.slots,source.slots));
        if(!sources.length)continue;
        const relays=[];let valid=true;
        for(const [source,sourceEntry]of sources){const sourceRace=races.get(source),finalAction=pendingInitial.find(other=>other.args.p_race_edition_id===source);
          if(!finalAction||relayedSources.has(source)||new Set(sourceRace.stages.map(stage=>stage.day??stage.day_number)).size!==1||sourceRace.competition_type!=='standard'||pending.some(other=>other.args.p_race_edition_id===source)||isObjective(source)
            ||published.has(source+':'+helper.id)||(snapshot.reconnaissance_rows??[]).some(row=>sourceRace.stages.some(stage=>row.target?.target_stage_id===stage.id)&&row.rider?.rider_id===helper.id)){valid=false;break;}
          const index=ordered.findLastIndex(other=>other.args.p_race_edition_id===source&&!other.skip_if_final_roster);if(index<0){valid=false;break;}
          const before=new Map(initial);for(const earlier of ordered.slice(0,index))if(earlier.args.p_roster)before.set(earlier.args.p_race_edition_id,{roles:earlier.args.p_roster,ids:new Set(earlier.args.p_roster.map(row=>row.riderId)),slots:slots.get(earlier.args.p_race_edition_id)});
          const substitute=own.find(rider=>rider.id!==helper.id&&!sourceEntry.ids.has(rider.id)&&!initialRosters.get(source)?.has(rider.id)
            &&!finalAction.args.p_roster.some(row=>row.riderId===rider.id)&&helperHealthy(rider,sourceRace)&&!overlap(slots.get(source),finalReservations.get(rider.id)??new Set())
            &&![...before].some(([other,state])=>other!==source&&state.ids.has(rider.id)&&overlap(slots.get(source),state.slots))
            &&!ordered.slice(index+1).some(later=>later.args.p_roster?.some(row=>row.riderId===rider.id)&&overlap(slots.get(source),slots.get(later.args.p_race_edition_id)))
            &&!relays.some(relay=>relay.substitute.id===rider.id&&overlap(slots.get(source),slots.get(relay.source))));
          if(!substitute){valid=false;break;}relays.push({source,sourceEntry,index,finalAction,substitute});
        }
        if(!valid)continue;
        for(const {source,sourceEntry,index,finalAction,substitute}of relays.sort((a,b)=>b.index-a.index)){const old=ordered[index],interim=sourceEntry.roles.filter(row=>row.riderId!==helper.id)
          .map(row=>({riderId:row.riderId,role:old.args.p_expected_roster.find(existing=>existing.riderId===row.riderId)?.role??'domestique'}));
          interim.push({riderId:substitute.id,role:'domestique'});
          const canonical=rows=>JSON.stringify([...rows].sort((a,b)=>a.riderId.localeCompare(b.riderId)));
          if(canonical(interim)===canonical(old.args.p_expected_roster))ordered.splice(index,1);
          else ordered[index]={key:'managed-test:relay:'+digest([old.key,interim]).slice(0,32),team_id:team.team_id,rpc:'update_current_team_race_roster_with_roles',max_cash_cost:0,
            args:{p_race_edition_id:source,p_roster:interim,p_expected_roster:old.args.p_expected_roster},skip_if_final_roster:structuredClone(finalAction.args.p_roster)};
          pending.push({...structuredClone(finalAction),args:{...structuredClone(finalAction.args),p_expected_roster:interim}});
          current.set(source,{roles:interim,ids:new Set(interim.map(row=>row.riderId)),slots:slots.get(source)});relayedSources.add(source);
        }
        const interim=entry.roles.filter(row=>row.riderId!==outgoing[0].riderId);interim.push({riderId:helper.id,role:'domestique'});
        ordered.push({key:'managed-test:loan:'+digest([action.key,interim]).slice(0,32),team_id:team.team_id,rpc:'update_current_team_race_roster_with_roles',max_cash_cost:0,
          args:{p_race_edition_id:edition,p_roster:interim,p_expected_roster:entry.roles},skip_if_final_roster:structuredClone(action.args.p_roster)});
        action.args={...action.args,p_expected_roster:interim};current.set(edition,{roles:interim,ids:new Set(interim.map(row=>row.riderId)),slots:entry.slots});buffers.set(edition,helper.id);return true;
      }
    }
    return false;
  }
  function depsFor(id,edition){return pending.some(action=>dependency(action,current).some(dep=>dep.id===id&&dep.sources.includes(edition)));}
  while(pending.length){
    let index;while((index=pending.findIndex(ready))>=0){const[action]=pending.splice(index,1);ordered.push(action);current.set(action.args.p_race_edition_id,{roles:action.args.p_roster,ids:new Set(action.args.p_roster.map(row=>row.riderId)),slots:slots.get(action.args.p_race_edition_id)});}
    if(!pending.length)break;
    if(++moves>maxStates)throw new Error('Correction move budget exceeded');
    const deps=pending.flatMap(action=>dependency(action,current)),choices=[];
    for(const action of pending){const edition=action.args.p_race_edition_id,entry=current.get(edition),race=races.get(edition);if(action.rpc!=='update_current_team_race_roster_with_roles'||!entry)continue;
      const wanted=new Set(action.args.p_roster.map(row=>row.riderId)),outgoing=entry.roles.filter(row=>!wanted.has(row.riderId)&&!published.has(edition+':'+row.riderId));
      const additions=action.args.p_roster.filter(row=>!entry.ids.has(row.riderId)&&![...current].some(([other,source])=>other!==edition&&source.ids.has(row.riderId)&&overlap(entry.slots,source.slots)));
      const edgeCount=id=>deps.filter(dep=>dep.id===id&&dep.sources.includes(edition)).length;
      for(const row of outgoing){
        const edges=edgeCount(row.riderId);
        if(additions.length){for(const added of additions){const interim=entry.roles.filter(role=>role.riderId!==row.riderId);interim.push({riderId:added.riderId,role:'domestique'});choices.push({action,edition,entry,interim,priority:100000+edges*100-race.stages.length});}}
        if(edges&&entry.ids.size>race.minimum_roster_size)choices.push({action,edition,entry,interim:entry.roles.filter(role=>role.riderId!==row.riderId),priority:10000+edges*100-race.stages.length});
        if(edges&&(!buffers.has(edition)||!entry.ids.has(buffers.get(edition)))){
          const helpers=own.filter(rider=>!entry.ids.has(rider.id)&&!initialRosters.get(edition)?.has(rider.id)&&!wanted.has(rider.id)&&helperHealthy(rider,race)&&!overlap(entry.slots,finalReservations.get(rider.id)??new Set())&&![...current].some(([other,source])=>other!==edition&&source.ids.has(rider.id)&&overlap(entry.slots,source.slots)))
            .sort((a,b)=>(Number(a.projected_season_race_days??30)+race.stages.length>35)-(Number(b.projected_season_race_days??30)+race.stages.length>35)||(Number(a.projected_season_race_days??30)+race.stages.length>30)-(Number(b.projected_season_race_days??30)+race.stages.length>30)||a.id.localeCompare(b.id));
          const helper=helpers[0];if(helper){const interim=entry.roles.filter(role=>role.riderId!==row.riderId);interim.push({riderId:helper.id,role:'domestique'});choices.push({action,edition,entry,interim,helper,priority:edges*100-race.stages.length});}
        }
      }
      if(additions.length&&entry.ids.size<race.maximum_roster_size){const interim=[...entry.roles,{riderId:additions[0].riderId,role:'domestique'}];choices.push({action,edition,entry,interim,priority:100000-race.stages.length});}
    }
    const choice=choices.sort((a,b)=>b.priority-a.priority)[0];
    if(!choice){if(relayLoan())continue;const error=new Error('Correction dependency cycle has no native minimum-preserving step for team '+team.team_id);error.details={team_id:team.team_id,moves,ordered_actions:ordered.map(action=>({key:action.key,rpc:action.rpc,edition:races.get(action.args.p_race_edition_id)?.name})),pending:pending.map(action=>({race:races.get(action.args.p_race_edition_id).name,blocked:dependency(action,current).filter(dep=>dep.sources.length),current_count:current.get(action.args.p_race_edition_id)?.ids.size,minimum:races.get(action.args.p_race_edition_id).minimum_roster_size})),current_rosters:[...current].map(([id,entry])=>({race_edition_id:id,roles:entry.roles}))};throw error;}
    const {action,edition,entry,interim,helper}=choice;assert.ok(interim.length>=races.get(edition).minimum_roster_size&&interim.length<=races.get(edition).maximum_roster_size,'Every native intermediate roster respects category bounds');
    ordered.push({key:'managed-test:release:'+digest([action.key,interim]).slice(0,32),team_id:team.team_id,rpc:'update_current_team_race_roster_with_roles',max_cash_cost:0,args:{p_race_edition_id:edition,p_roster:interim,p_expected_roster:entry.roles},skip_if_final_roster:structuredClone(action.args.p_roster)});
    action.args={...action.args,p_expected_roster:structuredClone(interim)};current.set(edition,{roles:interim,ids:new Set(interim.map(row=>row.riderId)),slots:entry.slots});if(helper)buffers.set(edition,helper.id);
  }
  for(let index=0;index<ordered.length;index++){const action=ordered[index];if(!action.skip_if_final_roster)continue;const later=ordered.slice(index+1).filter(next=>next.args.p_race_edition_id===action.args.p_race_edition_id&&next.skip_if_final_roster).map(next=>next.args.p_roster);if(later.length)action.skip_if_reviewed_rosters=structuredClone(later);}
  return ordered;
}
