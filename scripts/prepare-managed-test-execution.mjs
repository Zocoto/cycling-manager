// Compile only the reviewed initial actions. Preparations use fresh live rosters.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {compileManagedTestBatchSql} from './lib/managed-test-action-sql.mjs';
const folder=process.argv[2];assert.ok(folder);
const identities=JSON.parse(readFileSync(path.join(folder,'identity.json'),'utf8')).rows;
const plan=JSON.parse(readFileSync(path.join(folder,'season-plan.json'),'utf8'));
const teams=identities.map(team=>({team_id:team.team_id,name:team.requested,actions:[]}));
const byTeam=new Map(teams.map(team=>[team.team_id,team]));
for(const entry of plan.registrations)byTeam.get(entry.team_id).actions.push({key:entry.key,team_id:entry.team_id,
  rpc:'save_current_team_competition_roster_with_roles',args:{p_race_edition_id:entry.race_edition_id,p_roster:entry.roles,p_commitment_amount:0},max_cash_cost:0});
for(const camp of plan.camp_proposals)byTeam.get(camp.team_id).actions.push({key:camp.key,team_id:camp.team_id,rpc:'book_current_team_form_camps',
  args:{p_rider_ids:camp.rider_ids,p_camp_type:camp.camp_type,p_start_day_number:camp.start_day,p_end_day_number:camp.end_day},
  max_cash_cost:camp.expected_cost,min_cash:30000,min_projected:25000});
for(const recon of plan.reconnaissance_proposals)byTeam.get(recon.team_id).actions.push({key:recon.key,team_id:recon.team_id,rpc:'book_current_team_stage_reconnaissance',
  args:{p_stage_id:recon.target_stage_id,p_rider_ids:recon.rider_ids,p_start_day_number:recon.start_day,p_preparer_contract_id:recon.preparer_contract_id},
  max_cash_cost:recon.expected_cost,min_cash:30000,min_projected:25000});
const execution={season_id:plan.season_id,current_day:plan.current_day,teams};
for(const team of teams)for(let index=0;index<team.actions.length;index+=4)
  compileManagedTestBatchSql({identities,seasonId:plan.season_id,currentDay:plan.current_day,actions:team.actions.slice(index,index+4)});
const text=JSON.stringify(execution,null,2)+'\n';writeFileSync(path.join(folder,'execution-actions.json'),text);
console.log(JSON.stringify({file:'execution-actions.json',sha256:createHash('sha256').update(text).digest('hex'),teams:teams.length,actions:teams.reduce((sum,t)=>sum+t.actions.length,0)}));
