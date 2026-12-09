// Offline ownership proof follows the native registration contract-year checks.
import assert from 'node:assert/strict';
const uuid=value=>{assert.match(value??'',/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i,'Expected ownership UUID');return value;};
const q=value=>`'${uuid(value)}'::uuid`;
const pair=(team,rider)=>`${team}:${rider}`;

export function buildManagedTestCurrentContractsSql(identities,{outOfPeriodOnly=false}={}){
  assert.equal(identities.length,20,'Exactly twenty ownership identities required');
  for(const field of ['team_id','team_season_id','director_id','auth_user_id'])assert.equal(new Set(identities.map(row=>uuid(row[field]))).size,20,`Duplicate ${field}`);
  const seasonId=uuid(identities[0].season_id),year=Number(identities[0].game_year),day=Number(identities[0].current_day_number);
  assert.equal(year,6,'Reviewed S6 required');assert.ok(Number.isInteger(day)&&day>=1&&day<=28);
  assert.ok(identities.every(row=>row.season_id===seasonId&&Number(row.game_year)===year&&Number(row.current_day_number)===day),'Mixed ownership season/day');
  return `BEGIN READ ONLY;SET LOCAL statement_timeout='5s';SET LOCAL lock_timeout='250ms';
WITH requested(team_id,team_season_id,director_id,auth_user_id) AS(VALUES
${identities.map(row=>`(${q(row.team_id)},${q(row.team_season_id)},${q(row.director_id)},${q(row.auth_user_id)})`).join(',\n')}),
scope AS MATERIALIZED(SELECT wanted.team_id,wanted.team_season_id,s.id season_id,s.game_year FROM requested wanted
JOIN public.team_manager_assignments a ON a.team_id=wanted.team_id AND a.sporting_director_id=wanted.director_id AND a.role='general_manager' AND a.status='active'
JOIN public.sporting_directors d ON d.id=wanted.director_id AND d.auth_user_id=wanted.auth_user_id AND d.status='active'
JOIN public.team_seasons ts ON ts.id=wanted.team_season_id AND ts.team_id=wanted.team_id
JOIN public.seasons s ON s.id=ts.season_id AND s.id=${q(seasonId)} AND s.game_year=${year} AND s.status='active' AND s.current_day_number=${day}),
contracts AS MATERIALIZED(SELECT rc.id contract_id,rc.team_id,scope.team_season_id,rc.rider_id,r.first_name,r.last_name,rc.status contract_status,
scope.season_id,scope.game_year current_game_year,starts.game_year start_game_year,ends.game_year end_game_year,
coalesce(starts.game_year<=scope.game_year AND ends.game_year>=scope.game_year,false) is_current,
CASE WHEN starts.id IS NULL OR ends.id IS NULL THEN 'missing_contract_period' WHEN starts.game_year>scope.game_year THEN 'future_contract' WHEN ends.game_year<scope.game_year THEN 'expired_contract' ELSE NULL END out_of_period_reason
FROM scope JOIN public.rider_contracts rc ON rc.team_id=scope.team_id AND rc.status='active'
JOIN public.riders r ON r.id=rc.rider_id LEFT JOIN public.seasons starts ON starts.id=rc.start_season_id LEFT JOIN public.seasons ends ON ends.id=rc.end_season_id)
SELECT * FROM contracts ${outOfPeriodOnly?'WHERE NOT is_current':''} ORDER BY team_id,rider_id,contract_id LIMIT 2001;
COMMIT;\n`;
}

export function normalizeManagedTestOwnedRows(rawRiders,contractRows,identities){
  assert.ok(Array.isArray(rawRiders));
  if(contractRows===null){
    assert.ok(rawRiders.every(row=>row.current_contract_owner===true),'Refresh current-contracts.json or the season-filtered riders snapshot');
    return rawRiders;
  }
  assert.ok(Array.isArray(contractRows)&&contractRows.length<=2000,'Unexpected current-contract audit size');
  const teams=new Map(identities.map(row=>[row.team_id,row])),eligible=new Set();
  for(const source of contractRows){
    const team=teams.get(source.team_id);assert.ok(team,'Foreign contract ownership');
    // The existing bounded contract-validity audit uses these shorter aliases.
    const row=Object.hasOwn(source,'eligible_this_season')?{...source,contract_status:source.status,is_current:source.eligible_this_season,
      start_game_year:source.start_year,end_game_year:source.end_year,current_game_year:team.game_year,season_id:team.season_id,team_season_id:team.team_season_id}:source;
    assert.equal(row.team_season_id,team.team_season_id,'Contract team-season mismatch');assert.equal(row.season_id,team.season_id,'Contract season mismatch');
    assert.equal(Number(row.current_game_year),Number(team.game_year),'Contract game-year mismatch');
    const current=row.contract_status==='active'&&row.start_game_year!==null&&row.end_game_year!==null
      &&Number(row.start_game_year)<=Number(team.game_year)&&Number(row.end_game_year)>=Number(team.game_year);
    assert.equal(row.is_current,current,'Native contract-year proof mismatch');
    if(current)eligible.add(pair(row.team_id,uuid(row.rider_id)));
  }
  const present=new Set(rawRiders.map(row=>pair(row.team_id,row.rider.id)));
  assert.ok([...eligible].every(key=>present.has(key)),'Current owned rider missing from snapshot; refresh riders');
  return rawRiders.filter(row=>eligible.has(pair(row.team_id,row.rider.id)));
}
