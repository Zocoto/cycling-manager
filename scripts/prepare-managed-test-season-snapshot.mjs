// Offline SQL generation only. Root runs the bounded read-only files serially.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import path from 'node:path';
const folder=process.argv[2];assert.ok(folder);
const identities=JSON.parse(readFileSync(path.join(folder,'identity.json'),'utf8')).rows;
assert.equal(identities.length,20);assert.equal(new Set(identities.map(t=>t.team_id)).size,20);
const uuid=s=>{assert.match(s,/^[\da-f-]{36}$/i);return `'${s}'::uuid`;};
const season=identities[0].season_id;assert.ok(identities.every(t=>t.season_id===season&&t.game_year===6));
const teamIds=identities.map(t=>uuid(t.team_id)).join(',');
const teamSeasonIds=identities.map(t=>uuid(t.team_season_id)).join(',');
const directorIds=identities.map(t=>uuid(t.director_id)).join(',');
const managedRaceEntry=`EXISTS(SELECT 1 FROM public.race_registrations managed_registration WHERE managed_registration.race_edition_id=e.id AND managed_registration.team_season_id IN(${teamSeasonIds}) AND managed_registration.status IN('accepted','pending'))`;
const owned=`owned AS MATERIALIZED(SELECT DISTINCT rc.rider_id,rc.team_id FROM public.rider_contracts rc
JOIN public.seasons active_season ON active_season.id=${uuid(season)} AND active_season.status='active'
JOIN public.seasons start_season ON start_season.id=rc.start_season_id AND start_season.game_year<=active_season.game_year
JOIN public.seasons end_season ON end_season.id=rc.end_season_id AND end_season.game_year>=active_season.game_year
WHERE rc.team_id IN (${teamIds}) AND rc.status='active')`;
const queries={
  context:`SELECT sd.id AS director_id,sd.display_name,sd.reputation_points,ts.team_id,ts.id AS team_season_id,to_jsonb(ts) AS team_season,
    to_jsonb(t) AS team,to_jsonb(d) AS division,c.iso_alpha2 AS country_code,c.continent_code,
    (SELECT coalesce(sum(f.amount),0) FROM public.team_finance_transactions f WHERE f.team_season_id=ts.id AND f.status='pending') AS pending_finance,
    (SELECT coalesce(jsonb_agg(to_jsonb(sc)),'[]') FROM public.team_sponsor_contracts sc WHERE sc.team_id=ts.team_id AND sc.status='active') AS sponsor_contracts,
    (SELECT coalesce(jsonb_agg(to_jsonb(sc)),'[]') FROM public.secondary_sponsor_contracts sc WHERE sc.team_id=ts.team_id AND sc.season_id=${uuid(season)} AND sc.status='active') AS secondary_contracts,
    (SELECT to_jsonb(s) FROM public.seasons s WHERE s.id=${uuid(season)}) AS season
    FROM public.sporting_directors sd JOIN public.team_manager_assignments a ON a.sporting_director_id=sd.id AND a.role='general_manager' AND a.status='active'
    JOIN public.team_seasons ts ON ts.team_id=a.team_id AND ts.season_id=${uuid(season)} JOIN public.teams t ON t.id=ts.team_id
    LEFT JOIN public.divisions d ON d.id=ts.division_id JOIN public.countries c ON c.id=ts.registration_country_id
    WHERE sd.id IN (${directorIds}) ORDER BY sd.id LIMIT 20`,
  riders:`WITH ${owned} SELECT o.team_id,true AS current_contract_owner,to_jsonb(r) AS rider,to_jsonb(rt) AS ratings,c.iso_alpha2 AS country_code,
    (SELECT to_jsonb(cs) FROM public.rider_condition_states cs JOIN public.season_days sd ON sd.id=cs.season_day_id
     WHERE cs.rider_id=r.id AND sd.season_id=${uuid(season)} AND sd.day_number<=6 ORDER BY sd.day_number DESC LIMIT 1) AS condition,
    (SELECT coalesce(jsonb_agg(ability_code),'[]') FROM public.rider_special_abilities a WHERE a.rider_id=r.id) AS abilities,
    (SELECT coalesce(jsonb_agg(to_jsonb(i)),'[]') FROM public.rider_injuries i WHERE i.rider_id=r.id AND i.status='active' AND i.expected_recovery_at>now()) AS injuries,
    (SELECT coalesce(jsonb_agg(to_jsonb(f)),'[]') FROM public.rider_favorite_races f WHERE f.rider_id=r.id AND f.season_id=${uuid(season)}) AS favorites,
    (SELECT coalesce(jsonb_agg(to_jsonb(cp)),'[]') FROM public.rider_form_camps cp WHERE cp.rider_id=r.id AND cp.season_id=${uuid(season)} AND cp.status IN('active','planned')) AS camps
    FROM owned o JOIN public.riders r ON r.id=o.rider_id JOIN public.countries c ON c.id=r.country_id
    LEFT JOIN public.rider_season_ratings rt ON rt.rider_id=r.id AND rt.season_id=${uuid(season)} ORDER BY o.team_id,r.id LIMIT 800`,
  objectives:`SELECT sc.team_id,'principal' AS role,to_jsonb(p) AS progress,to_jsonb(obj) AS objective
    FROM public.team_sponsor_contracts sc JOIN public.objective_progress p ON p.team_sponsor_contract_id=sc.id AND p.season_id=${uuid(season)}
    JOIN public.sponsor_objectives obj ON obj.id=p.sponsor_objective_id WHERE sc.team_id IN (${teamIds}) AND sc.status='active' AND sc.role='principal'
    UNION ALL SELECT sc.team_id,'secondary',null,to_jsonb(obj) FROM public.secondary_sponsor_contracts sc
    JOIN public.secondary_sponsor_objectives obj ON obj.offer_id=sc.offer_id WHERE sc.team_id IN (${teamIds}) AND sc.season_id=${uuid(season)} AND sc.status='active' LIMIT 350`,
  registrations:`SELECT to_jsonb(reg) AS registration,ts.team_id FROM public.race_registrations reg JOIN public.team_seasons ts ON ts.id=reg.team_season_id
    WHERE ts.id IN(${teamSeasonIds}) ORDER BY reg.id LIMIT 1500`,
  press:`SELECT to_jsonb(p) AS press FROM public.pre_race_press_conferences p WHERE p.team_id IN(${teamIds}) AND p.status IN('published','settled') LIMIT 400`,
  calendar:`SELECT to_jsonb(e) AS edition,to_jsonb(r) AS race,to_jsonb(cat) AS category,c.iso_alpha2 AS country_code,c.continent_code,cat.code IN('local','regional') AS preparation_only,
    (SELECT jsonb_agg(to_jsonb(st)||jsonb_build_object('day',sd.day_number) ORDER BY st.stage_number) FROM public.stages st JOIN public.season_days sd ON sd.id=st.season_day_id WHERE st.race_edition_id=e.id) AS stages,
    (SELECT count(*) FROM public.race_registrations reg WHERE reg.race_edition_id=e.id AND reg.status IN('pending','accepted')) AS entries
    FROM public.race_editions e JOIN public.races r ON r.id=e.race_id JOIN public.race_categories cat ON cat.id=e.race_category_id
    LEFT JOIN public.countries c ON c.id=coalesce(e.host_country_id,r.country_id)
    WHERE e.season_id=${uuid(season)} AND e.status<>'cancelled' AND r.competition_type='standard' AND (cat.code IN('elite','world','continental','national') OR ${managedRaceEntry})
      AND EXISTS(SELECT 1 FROM public.stages st JOIN public.season_days sd ON sd.id=st.season_day_id WHERE st.race_edition_id=e.id AND sd.day_number>=6)
    ORDER BY ${managedRaceEntry} DESC,e.id LIMIT 350`,
  engagements:`WITH ${owned} SELECT to_jsonb(reg) AS registration,to_jsonb(rr) AS roster,ts.team_id,
    (SELECT jsonb_agg(jsonb_build_object('id',st.id,'day',sd.day_number,'slot',st.day_slot,'status',st.status,'departure_at',st.departure_at) ORDER BY st.stage_number)
     FROM public.stages st JOIN public.season_days sd ON sd.id=st.season_day_id WHERE st.race_edition_id=reg.race_edition_id) AS stages
    FROM public.race_rosters rr JOIN owned o ON o.rider_id=rr.rider_id JOIN public.race_registrations reg ON reg.id=rr.race_registration_id
    JOIN public.team_seasons ts ON ts.id=reg.team_season_id
    WHERE ts.season_id=${uuid(season)} AND reg.status IN('accepted','pending') AND rr.status IN('selected','confirmed','did_not_start','abandoned','withdrawn')
    ORDER BY ts.team_id,reg.id,rr.rider_id LIMIT 5000`,
  preparations:`SELECT 'route_strategy' AS kind,to_jsonb(s) AS value FROM public.race_stage_strategies s JOIN public.race_registrations reg ON reg.id=s.race_registration_id WHERE reg.team_season_id IN(${teamSeasonIds})
    UNION ALL SELECT 'route_roles',to_jsonb(p) FROM public.race_roster_stage_roles p JOIN public.race_registrations reg ON reg.id=p.race_registration_id WHERE reg.team_season_id IN(${teamSeasonIds})
    UNION ALL SELECT 'time_trial',to_jsonb(p) FROM public.race_time_trial_rider_plans p JOIN public.race_registrations reg ON reg.id=p.race_registration_id WHERE reg.team_season_id IN(${teamSeasonIds}) LIMIT 9000`,
  staff:`SELECT c.team_id,to_jsonb(c) AS contract,to_jsonb(m) AS member FROM public.staff_contracts c JOIN public.staff_members m ON m.id=c.staff_member_id
    WHERE c.team_id IN(${teamIds}) AND c.status='active' AND m.role IN('race_preparer','doctor') ORDER BY c.team_id,m.role LIMIT 150`,
  reconnaissance:`SELECT cp.team_season_id,to_jsonb(t) AS target,to_jsonb(r) AS rider,to_jsonb(cp) AS camp
    FROM public.stage_reconnaissance_riders r JOIN public.rider_form_camps cp ON cp.id=r.form_camp_id
    JOIN public.stage_reconnaissance_targets t ON t.id=r.reconnaissance_id WHERE cp.team_season_id IN(${teamSeasonIds}) AND cp.season_id=${uuid(season)} LIMIT 800`,
  jdc:`WITH ${owned} SELECT * FROM public.get_registration_season_race_days_v3(${uuid(season)},ARRAY(SELECT rider_id FROM owned)) LIMIT 800`,
  opposition:`SELECT reg.race_edition_id,rr.rider_id,ts.team_id,to_jsonb(rt) AS ratings FROM public.race_registrations reg
    JOIN public.race_editions e ON e.id=reg.race_edition_id JOIN public.races r ON r.id=e.race_id JOIN public.race_categories cat ON cat.id=e.race_category_id
    JOIN public.race_rosters rr ON rr.race_registration_id=reg.id AND rr.status IN('selected','confirmed')
    JOIN public.team_seasons ts ON ts.id=reg.team_season_id JOIN public.rider_season_ratings rt ON rt.rider_id=rr.rider_id AND rt.season_id=e.season_id
    WHERE e.season_id=${uuid(season)} AND r.competition_type='standard' AND cat.code IN('elite','world','continental','national')
    AND e.status<>'cancelled' AND reg.status IN('accepted','pending')
    AND EXISTS(SELECT 1 FROM public.stages st JOIN public.season_days sd ON sd.id=st.season_day_id WHERE st.race_edition_id=e.id AND sd.day_number>=6)
    ORDER BY reg.race_edition_id,rr.rider_id LIMIT 16000`,
  equipment:`WITH ${owned} SELECT o.rider_id,jsonb_agg(CASE WHEN cat.acquisition_channel='equipment_partner' THEN coalesce(eff.effect_payload,cat.effect_payload) ELSE cat.effect_payload END) AS effects
    FROM owned o JOIN public.rider_equipment_assignments a ON a.rider_id=o.rider_id
    JOIN public.equipment_catalog_items cat ON cat.id=a.equipment_item_id AND cat.status='active'
    LEFT JOIN public.equipment_partner_contracts ep ON ep.team_id=o.team_id AND ep.status='active'
    LEFT JOIN public.equipment_partner_item_effects eff ON eff.contract_id=ep.id AND eff.equipment_item_id=a.equipment_item_id
    GROUP BY o.rider_id LIMIT 800`,
  special_calendar:`SELECT to_jsonb(e) AS edition,to_jsonb(r) AS race,to_jsonb(cat) AS category,c.iso_alpha2 AS country_code,c.continent_code,
    (SELECT jsonb_agg(to_jsonb(st)||jsonb_build_object('day',sd.day_number) ORDER BY st.stage_number) FROM public.stages st JOIN public.season_days sd ON sd.id=st.season_day_id WHERE st.race_edition_id=e.id) AS stages,0 AS entries
    FROM public.race_editions e JOIN public.races r ON r.id=e.race_id JOIN public.race_categories cat ON cat.id=e.race_category_id LEFT JOIN public.countries c ON c.id=coalesce(e.host_country_id,r.country_id)
    WHERE e.season_id=${uuid(season)} AND r.competition_type<>'standard' AND e.status<>'cancelled'
    AND EXISTS(SELECT 1 FROM public.race_registrations reg WHERE reg.race_edition_id=e.id AND reg.team_season_id IN(${teamSeasonIds}) AND reg.status IN('accepted','pending'))
    AND EXISTS(SELECT 1 FROM public.stages st JOIN public.season_days sd ON sd.id=st.season_day_id WHERE st.race_edition_id=e.id AND sd.day_number>=6)
    ORDER BY e.id LIMIT 400`,
};
mkdirSync(folder,{recursive:true});
if(existsSync(path.join(folder,'opposition.json'))){
  const rows=JSON.parse(readFileSync(path.join(folder,'opposition.json'),'utf8')).rows;
  const pairs=[...new Map(rows.map(row=>[row.rider_id,row])).values()];
  assert.ok(pairs.length<1600);
  const opponentOwned=`owned AS MATERIALIZED(SELECT * FROM(VALUES ${pairs.map(row=>`(${uuid(row.rider_id)},${uuid(row.team_id)})`).join(',')}) o(rider_id,team_id))`;
  queries.opposition_equipment=queries.equipment.replace(owned,opponentOwned).replace('LIMIT 800','LIMIT 1600');
}
for(const [name,query] of Object.entries(queries))writeFileSync(path.join(folder,`${name}.sql`),`BEGIN READ ONLY; SET LOCAL statement_timeout='5s';SET LOCAL lock_timeout='250ms';\n${query};\nCOMMIT;\n`);
console.log(JSON.stringify({queries:Object.keys(queries),teams:identities.length,season}));
