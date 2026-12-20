begin;
set local application_name = 'cyclostratege-gala-s6-launch-20261220';
set local lock_timeout = '1s';
set local statement_timeout = '10s';

-- Separate S6 registrations and functions. Do not edit any archived edition,
-- create a future season, award prizes or change sporting/financial records.
do $launch$
declare
  v_source uuid;
  v_new boolean;
  v_match_count int;
  v_edition public.season_gala_editions%rowtype;
  v_opens constant timestamptz := timestamptz '2026-12-20 00:00 Europe/Paris';
  v_closes constant timestamptz := timestamptz '2026-12-31 18:00 Europe/Paris';
begin
  select id into strict v_source from public.seasons where game_year=6;
  insert into public.season_gala_editions
    (source_season_id,target_game_year,status,visibility,registration_opens_at,registration_closes_at)
  values(v_source,7,'open','public',v_opens,v_closes)
  on conflict (source_season_id) do nothing;
  v_new := found;
  select * into strict v_edition from public.season_gala_editions where source_season_id=v_source for update;

  -- Replays never reopen a closed edition or replace an existing programme.
  if v_edition.target_game_year<>7 or v_edition.visibility<>'public'
     or v_edition.registration_opens_at<>v_opens or v_edition.registration_closes_at<>v_closes then
    raise exception 'Le calendrier du gala S6 a changé. Vérifiez cette édition.';
  end if;
  -- The dedicated PCM export must harmonize the six races to 7–8 riders.
  -- Where no native rule is defined, retain the stock peloton team count.
  -- One place is reserved for the simulation. The DS cap is 22 per programme.
  with manifest(event_key,program,position,pcm_race_id,pcm_stage_id,stage_file,startlist_filename,native_capacity) as (
    values
      ('pt-strade','pro-tour',1,43,1043,'topclas_stradebian_2022.cds','topclas_stradebian.xml',25),
      ('pt-sanremo','pro-tour',2,77,1077,'topclas_sanremo_2024.cds','topclas_sanremo.xml',25),
      ('pt-angliru','pro-tour',3,18,17018,'top_vuelta_17_2023.cds','top_vuelta.xml',23),
      ('ct-e3','continental',1,39,1039,'topclas_harelbeke_2024.cds','topclas_harelbeke.xml',23),
      ('ct-sestriere','continental',2,135,20135,'top_giro_20_2025.cds','top_giro.xml',23),
      ('ct-champs','continental',3,25,21025,'top_tdf_21_2022.cds','top_tdf.xml',23)
  ), seeded as (
    insert into public.season_gala_events
        (edition_id,event_key,program,position,pcm_race_id,pcm_stage_id,stage_file,startlist_filename,
         native_capacity,native_min_riders,native_max_riders)
    select v_edition.id,m.*,7,8 from manifest m where v_new
    returning event_key
  )
  select (select count(*) from seeded)+count(*) into v_match_count
  from public.season_gala_events e
  join manifest using (event_key,program,position,pcm_race_id,pcm_stage_id,stage_file,startlist_filename,native_capacity)
  where e.edition_id=v_edition.id and e.native_min_riders=7 and e.native_max_riders=8;
  if v_match_count<>6 then
    raise exception 'Les six épreuves du gala S6 ne correspondent pas au programme attendu.';
  end if;
end;
$launch$;

create or replace function private.current_season_six_gala_team()
returns uuid language plpgsql stable set search_path = '' as $$
declare v_team uuid; v_count integer;
begin
  if auth.uid() is null then raise exception using errcode='42501',message='Authentification requise.'; end if;
  select min(a.team_id::text)::uuid,count(distinct a.team_id) into v_team,v_count
  from public.sporting_directors d
  join public.team_manager_assignments a on a.sporting_director_id=d.id and a.role='general_manager' and a.status='active'
  join public.teams t on t.id=a.team_id and t.status='active'
  join public.team_seasons ts on ts.team_id=t.id
  join public.seasons s on s.id=ts.season_id and s.game_year=6
  join public.seasons first_season on first_season.id=a.start_season_id
  left join public.seasons last_season on last_season.id=a.end_season_id
  where d.auth_user_id=auth.uid() and d.status='active' and first_season.game_year<=6
    and (last_season.id is null or last_season.game_year>=6);
  if v_count>1 then raise exception 'Plusieurs équipes actives : contactez l’organisation.'; end if;
  return v_team;
end;$$;

create or replace function private.season_six_gala_can_access(p_edition uuid)
returns boolean language sql stable set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.season_gala_editions where id=p_edition and visibility='public' and target_game_year=7
  );
$$;

create or replace function private.season_six_gala_team_identity(p_team uuid)
returns jsonb language sql stable set search_path = '' as $$
  with source as (
    select ts.team_id,ts.display_name from public.team_seasons ts
    join public.seasons s on s.id=ts.season_id and s.game_year=6 where ts.team_id=p_team
  ), target as (select id from public.seasons where game_year=7), principal as (
    select sponsor.name,sponsor.catalog_key,
      case when c.pending_jersey_season_id=target.id then coalesce(c.pending_jersey_id,c.selected_jersey_id) else c.selected_jersey_id end jersey_id,
      case when c.pending_jersey_season_id=target.id then coalesce(c.pending_jersey_style,c.selected_jersey_style) else c.selected_jersey_style end jersey_style
    from target join public.team_sponsor_contracts c on c.team_id=p_team and c.role='principal' and c.status in ('planned','active')
    join public.seasons starts on starts.id=c.start_season_id and starts.game_year<=7 and starts.game_year+c.contract_duration_seasons-1>=7
    join public.sponsors sponsor on sponsor.id=c.sponsor_id
    order by (c.status='planned') desc,starts.game_year desc,c.created_at desc,c.id limit 1
  ), secondary as (
    select sponsor.name from target
    join public.secondary_sponsor_contracts c on c.team_id=p_team and c.season_id=target.id and c.status in ('planned','active')
    join public.secondary_sponsor_catalog sponsor on sponsor.id=c.secondary_sponsor_id limit 1
  ), resolved as (
    select source.*,principal.name primary_name,principal.catalog_key,principal.jersey_id,principal.jersey_style,secondary.name secondary_name,
      target.id is not null and (principal.name is not null or not exists (
        select 1 from public.team_sponsor_contracts c join public.seasons starts on starts.id=c.start_season_id
        where c.team_id=p_team and c.role='principal' and c.status in ('active','completed')
          and starts.game_year<=6 and starts.game_year+c.contract_duration_seasons-1>=6
      )) ready
    from source left join target on true left join principal on true left join secondary on true
  )
  select jsonb_build_object('id',team_id,'name',display_name,'futureName',
    case when ready then coalesce(primary_name,display_name)||coalesce(' - '||secondary_name,'')
      else display_name||' · identité S7 à confirmer' end,
    'identityReady',ready,'jerseyId',jersey_id,'jerseyStyle',jersey_style,'sponsorCatalogKey',catalog_key)
  from resolved;
$$;

create or replace function private.season_six_gala_roster(p_team uuid,p_entry uuid)
returns table(rider_id uuid,first_name text,last_name text,age smallint,
  mountain numeric,hills numeric,flat numeric,time_trial numeric,cobbles numeric,sprint numeric,
  acceleration numeric,downhill numeric,endurance numeric,resistance numeric,recovery numeric,breakaway numeric,prologue numeric,
  continental_eligible boolean,frozen_admission boolean)
language sql stable set search_path = '' as $$
  select r.id,r.first_name,r.last_name,n.age,
    n.mountain::numeric,n.hills::numeric,n.flat::numeric,n.time_trial::numeric,n.cobbles::numeric,n.sprint::numeric,
    n.acceleration::numeric,n.downhill::numeric,n.endurance::numeric,n.resistance::numeric,n.recovery::numeric,n.breakaway::numeric,n.prologue::numeric,
    (n.mountain between 1 and 75 and n.hills between 1 and 75 and n.flat between 1 and 75
      and n.time_trial between 1 and 75 and n.cobbles between 1 and 75 and n.sprint between 1 and 75) or admitted.valid,
    admitted.valid
  from (select distinct c.rider_id from public.rider_contracts c where c.team_id=p_team and c.status in ('active','completed')) candidate
  join public.riders r on r.id=candidate.rider_id
  join public.rider_season_ratings n on n.rider_id=r.id
  join public.seasons s on s.id=n.season_id and s.game_year=6
    and (r.status='active' or (s.status='completed' and r.status in ('free_agent','retired')))
  join lateral (
    select c.team_id from public.rider_contracts c
    join public.seasons starts on starts.id=c.start_season_id and starts.game_year<=6
    join public.seasons ends on ends.id=c.end_season_id and ends.game_year>=6
    left join public.seasons departed on departed.id=c.left_season_id
    where c.rider_id=r.id and c.status in ('active','completed') and (c.left_season_id is null or departed.game_year>6)
    order by starts.game_year desc,coalesce(c.joined_day_number,1) desc,c.signed_at desc nulls last,c.id limit 1
  ) owner on owner.team_id=p_team
  cross join lateral (
    select exists(select 1 from public.season_gala_entry_admissions a
      join public.season_gala_entries e on e.id=a.entry_id and e.program='continental' and e.team_id=p_team
      where a.entry_id=p_entry and a.rider_id=r.id
        and (a.primary_snapshot->>'mountain')::numeric between 1 and 75
        and (a.primary_snapshot->>'hills')::numeric between 1 and 75
        and (a.primary_snapshot->>'flat')::numeric between 1 and 75
        and (a.primary_snapshot->>'time_trial')::numeric between 1 and 75
        and (a.primary_snapshot->>'cobbles')::numeric between 1 and 75
        and (a.primary_snapshot->>'sprint')::numeric between 1 and 75) valid
  ) admitted;
$$;

create or replace function public.get_current_season_six_gala_context()
returns jsonb language plpgsql stable security definer set search_path = '' set statement_timeout = '5s' as $$
declare v_team uuid; v_edition public.season_gala_editions%rowtype; v_entry public.season_gala_entries%rowtype; v_status text;
begin
  v_team:=private.current_season_six_gala_team();
  select e.* into v_edition from public.season_gala_editions e
    join public.seasons s on s.id=e.source_season_id and s.game_year=6;
  select status into v_status from public.seasons where id=v_edition.source_season_id;
  if not private.season_six_gala_can_access(v_edition.id) then
    raise exception using errcode='42501',message='Le gala n’est pas encore ouvert.';
  end if;
  select * into v_entry from public.season_gala_entries where edition_id=v_edition.id and auth_user_id=auth.uid() and team_id=v_team;
  return jsonb_build_object(
    'isOpen',coalesce(v_edition.status='open' and v_status in ('active','completed')
      and now()>=v_edition.registration_opens_at and now()<v_edition.registration_closes_at,false),
    'closesAt',v_edition.registration_closes_at,
    'sourceSeasonId',v_edition.source_season_id,'targetGameYear',v_edition.target_game_year,
    'team',private.season_six_gala_team_identity(v_team),'program',v_entry.program,
    'selections',coalesce((select jsonb_object_agg(event.event_key,coalesce(selection.ids,'[]'::jsonb))
      from public.season_gala_events event
      left join lateral (select jsonb_agg(rider_id order by position) ids from public.season_gala_entry_riders
        where entry_id=v_entry.id and event_key=event.event_key) selection on true
      where event.edition_id=v_edition.id and event.program=v_entry.program),'{}'::jsonb),
    'riders',coalesce((select jsonb_agg(to_jsonb(r) order by last_name,first_name,rider_id)
      from private.season_six_gala_roster(v_team,case when v_entry.team_id=v_team then v_entry.id end) r),'[]'::jsonb),
    'programCapacity',(select jsonb_build_object('limit',22,'counts',jsonb_build_object(
      'pro-tour',count(*) filter (where entry.program='pro-tour'),
      'continental',count(*) filter (where entry.program='continental')))
      from public.season_gala_entries entry where entry.edition_id=v_edition.id),
    'courseCounts',coalesce((select jsonb_object_agg(event.event_key,coalesce(counts.total,0))
      from public.season_gala_events event left join lateral (
        select count(*) total from (select entry_id from public.season_gala_entry_riders
          where edition_id=v_edition.id and event_key=event.event_key group by entry_id having count(*) between 7 and 8) complete
      ) counts on true where event.edition_id=v_edition.id),'{}'::jsonb));
end;$$;

create or replace function public.save_current_season_six_gala_registration(
  p_program text,p_selections jsonb,p_previous_program text default null
)
returns uuid language plpgsql security definer set search_path = '' set lock_timeout = '1s' set statement_timeout = '5s' as $$
declare
  v_team uuid; v_edition public.season_gala_editions%rowtype; v_status text;
  v_entry public.season_gala_entries%rowtype; v_course text; v_courses text[]; v_ids uuid[]; v_all uuid[] := '{}';
  v_valid integer; v_nonempty integer := 0; v_now timestamptz;
begin
  v_team:=private.current_season_six_gala_team();
  if v_team is null then raise exception 'Aucune équipe de saison 6 à inscrire.'; end if;
  if p_program is null or p_program not in ('pro-tour','continental')
    or (p_previous_program is not null and p_previous_program not in ('pro-tour','continental')) then
    raise exception 'Programme du gala invalide.';
  end if;
  if not pg_try_advisory_xact_lock(hashtextextended('season-gala-s6:'||auth.uid()::text,0)) then
    raise exception using errcode='40001',message='Une inscription est déjà en cours. Réessayez.';
  end if;
  select e.* into v_edition from public.season_gala_editions e
    join public.seasons s on s.id=e.source_season_id and s.game_year=6 for share of e;
  select status into v_status from public.seasons where id=v_edition.source_season_id;
  if not private.season_six_gala_can_access(v_edition.id) then
    raise exception using errcode='42501',message='Le gala n’est pas encore ouvert.';
  end if;
  v_now:=clock_timestamp();
  if v_edition.id is null or v_edition.status<>'open' or v_status not in ('active','completed')
    or v_now<v_edition.registration_opens_at or v_now>=v_edition.registration_closes_at then
    raise exception 'Les inscriptions du gala sont closes.';
  end if;
  perform 1 from public.teams where id=v_team for update;
  select * into v_entry from public.season_gala_entries where edition_id=v_edition.id and auth_user_id=auth.uid() for update;
  if v_entry.id is not null and v_entry.team_id<>v_team then raise exception 'Vous disposez déjà d’une inscription pour une autre équipe.'; end if;
  if exists(select 1 from public.season_gala_entries where edition_id=v_edition.id and team_id=v_team and auth_user_id<>auth.uid()) then
    raise exception 'Cette équipe est déjà inscrite par un autre DS.';
  end if;
  if v_entry.id is not null and v_entry.program<>p_program then
    raise exception 'Retirez d’abord votre inscription actuelle pour changer de programme.';
  end if;
  if v_entry.program is distinct from p_previous_program then raise exception 'Votre catégorie a changé. Rechargez la page avant de continuer.'; end if;
  select array_agg(event_key order by position) into v_courses from public.season_gala_events where edition_id=v_edition.id and program=p_program;
  if cardinality(v_courses) is distinct from 3 or p_selections is null or jsonb_typeof(p_selections)<>'object' or pg_column_size(p_selections)>16384 then
    raise exception 'Compositions du gala invalides.';
  end if;
  if (select count(*) from jsonb_object_keys(p_selections))<>3
    or exists(select 1 from jsonb_object_keys(p_selections) key where not key=any(v_courses)) then
    raise exception 'Trois compositions du même programme sont requises.';
  end if;
  foreach v_course in array v_courses loop
    if jsonb_typeof(p_selections->v_course) is distinct from 'array' then raise exception 'Chaque course exige 7 à 8 coureurs distincts.'; end if;
    if jsonb_array_length(p_selections->v_course) not in (0,7,8)
      or exists(select 1 from jsonb_array_elements(p_selections->v_course) value where jsonb_typeof(value)<>'string')
      or exists(select 1 from jsonb_array_elements_text(p_selections->v_course) value where value !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
      raise exception 'Chaque course exige 7 à 8 coureurs distincts.';
    end if;
    select coalesce(array_agg(value::uuid),'{}'::uuid[]) into v_ids from jsonb_array_elements_text(p_selections->v_course) value;
    if (select count(distinct rider) from unnest(v_ids) rider)<>cardinality(v_ids) then raise exception 'Chaque course exige 7 à 8 coureurs distincts.'; end if;
    if cardinality(v_ids)>0 then v_nonempty:=v_nonempty+1; end if;
    v_all:=v_all||v_ids;
  end loop;
  if v_nonempty=0 then raise exception 'Sélectionnez au moins une course du gala.'; end if;
  -- At most 24 selected riders. Stable lock ordering also protects the
  -- admission snapshot from simultaneous training or contract changes. The
  -- parent lock blocks a new contract FK while existing contracts are shared.
  perform 1 from public.riders where id=any(v_all) order by id for update;
  perform 1 from public.rider_contracts where rider_id=any(v_all) and status in ('active','completed') order by id for share;
  perform 1 from public.rider_season_ratings where rider_id=any(v_all) and season_id=v_edition.source_season_id order by rider_id for share;
  select count(*) into v_valid from private.season_six_gala_roster(v_team,
    case when v_entry.program=p_program then v_entry.id end) r
    where r.rider_id=any(v_all) and (p_program='pro-tour' or r.continental_eligible);
  if v_valid<>(select count(distinct rider) from unnest(v_all) rider) then
    raise exception 'Coureur hors effectif de saison 6 ou inéligible : en Continental, chaque note primaire native doit être de 75 maximum, sans équipement.';
  end if;
  if exists (select 1 from public.season_gala_entry_riders selected
    where selected.edition_id=v_edition.id and selected.rider_id=any(v_all)
      and (v_entry.id is null or selected.entry_id<>v_entry.id)) then
    raise exception 'Un coureur est déjà inscrit par une autre équipe pour ce gala. Contactez l’organisation.';
  end if;
  -- Waiting on team, contract or rating locks cannot extend the window.
  v_now:=clock_timestamp();
  if v_now>=v_edition.registration_closes_at then
    raise exception 'Les inscriptions du gala sont closes.';
  end if;
  if v_entry.id is null then
    insert into public.season_gala_entries(edition_id,auth_user_id,team_id,program)
      values(v_edition.id,auth.uid(),v_team,p_program) returning * into v_entry;
  else
    delete from public.season_gala_entry_riders where entry_id=v_entry.id;
    update public.season_gala_entries set updated_at=v_now where id=v_entry.id;
  end if;
  insert into public.season_gala_entry_admissions(entry_id,rider_id,primary_snapshot)
  select v_entry.id,r.rider_id,jsonb_build_object('mountain',r.mountain,'hills',r.hills,'flat',r.flat,
    'time_trial',r.time_trial,'cobbles',r.cobbles,'sprint',r.sprint)
  from private.season_six_gala_roster(v_team,null) r where r.rider_id=any(v_all)
  on conflict (entry_id,rider_id) do nothing;
  foreach v_course in array v_courses loop
    insert into public.season_gala_entry_riders(entry_id,edition_id,event_key,program,rider_id,position)
      select v_entry.id,v_edition.id,v_course,p_program,value::uuid,position::smallint
      from jsonb_array_elements_text(p_selections->v_course) with ordinality selected(value,position);
  end loop;
  return v_entry.id;
end;$$;

create or replace function public.withdraw_current_season_six_gala_registration()
returns void language plpgsql security definer set search_path = '' set lock_timeout = '1s' set statement_timeout = '5s' as $$
declare v_team uuid; v_edition public.season_gala_editions%rowtype; v_status text; v_entry uuid; v_now timestamptz;
begin
  v_team:=private.current_season_six_gala_team();
  if v_team is null then raise exception 'Aucune équipe de saison 6 à inscrire.'; end if;
  if not pg_try_advisory_xact_lock(hashtextextended('season-gala-s6:'||auth.uid()::text,0)) then
    raise exception using errcode='40001',message='Une inscription est déjà en cours. Réessayez.';
  end if;
  select e.* into v_edition from public.season_gala_editions e
    join public.seasons s on s.id=e.source_season_id and s.game_year=6 for share of e;
  select status into v_status from public.seasons where id=v_edition.source_season_id;
  if not private.season_six_gala_can_access(v_edition.id) then
    raise exception using errcode='42501',message='Le gala n’est pas encore ouvert.';
  end if;
  v_now:=clock_timestamp();
  if v_edition.id is null or v_edition.status<>'open' or v_status not in ('active','completed')
    or v_now<v_edition.registration_opens_at or v_now>=v_edition.registration_closes_at then
    raise exception 'Les inscriptions du gala sont closes.';
  end if;
  select id into v_entry from public.season_gala_entries where edition_id=v_edition.id and auth_user_id=auth.uid() and team_id=v_team for update;
  if clock_timestamp()>=v_edition.registration_closes_at then
    raise exception 'Les inscriptions du gala sont closes.';
  end if;
  delete from public.season_gala_entry_riders where entry_id=v_entry;
  delete from public.season_gala_entries where id=v_entry;
end;$$;

revoke all on function private.current_season_six_gala_team(),private.season_six_gala_team_identity(uuid),
  private.season_six_gala_roster(uuid,uuid),private.season_six_gala_can_access(uuid) from public,anon,authenticated;
revoke all on function public.get_current_season_six_gala_context(),
  public.save_current_season_six_gala_registration(text,jsonb,text),
  public.withdraw_current_season_six_gala_registration() from public,anon;
grant execute on function public.get_current_season_six_gala_context(),
  public.save_current_season_six_gala_registration(text,jsonb,text),
  public.withdraw_current_season_six_gala_registration() to authenticated;

-- Read-only identity projection for the later S6 CDB/startlist package. Scope
-- every request to registered S6 teams and retain that source after rollover.
create or replace function public.get_season_six_gala_export_identities(p_team_ids uuid[])
returns table (
  team_id uuid,identity_season integer,team_name text,team_short_name text,
  team_country_code text,registration_country_id uuid,sponsor_catalog_key text,
  jersey_id text,jersey_style text,identity_ready boolean
)
language plpgsql stable security definer set search_path = '' set statement_timeout = '5s' as $$
begin
  if p_team_ids is null or cardinality(p_team_ids)>100
    or coalesce(array_ndims(p_team_ids),1)<>1 or array_position(p_team_ids,null) is not null then
    raise exception 'L’export des identités du gala exige au maximum 100 équipes valides.';
  end if;
  return query
  select registered.team_id,7,identity.value->>'futureName',
    left(coalesce(nullif(target_team.short_name,''),identity.value->>'futureName'),30),
    coalesce(country.iso_alpha2,'')::text,
    coalesce(target_team.registration_country_id,sponsor.country_id,source_team.registration_country_id),
    identity.value->>'sponsorCatalogKey',identity.value->>'jerseyId',identity.value->>'jerseyStyle',
    coalesce((identity.value->>'identityReady')::boolean,false)
  from public.season_gala_entries registered
  join public.season_gala_editions edition on edition.id=registered.edition_id and edition.target_game_year=7
  join public.seasons source_season on source_season.id=edition.source_season_id and source_season.game_year=6
  join public.team_seasons source_team on source_team.team_id=registered.team_id and source_team.season_id=source_season.id
  left join public.seasons target_season on target_season.game_year=7
  left join public.team_seasons target_team on target_team.team_id=registered.team_id and target_team.season_id=target_season.id
  cross join lateral (select private.season_six_gala_team_identity(registered.team_id) as value) identity
  left join public.sponsors sponsor on sponsor.catalog_key=identity.value->>'sponsorCatalogKey'
  left join public.countries country on country.id=coalesce(target_team.registration_country_id,sponsor.country_id,source_team.registration_country_id)
  where registered.team_id=any(p_team_ids)
  order by registered.team_id;
end;
$$;

revoke all on function public.get_season_six_gala_export_identities(uuid[]) from public,anon,authenticated;
grant execute on function public.get_season_six_gala_export_identities(uuid[]) to service_role;
comment on function public.get_season_six_gala_export_identities(uuid[]) is
  'Service-only bounded S7 identity projection for registered S6 gala teams; no mutation or active-season dependency.';

-- Authenticated, read-only public programme. No authentication identifiers,
-- financial data, admission snapshots or unselected riders are published.
create or replace function public.get_season_six_gala_startlists()
returns jsonb
language plpgsql stable security definer set search_path='' set statement_timeout='5s'
as $$
declare
  v_edition public.season_gala_editions%rowtype;
  v_service boolean := coalesce(auth.role(),'')='service_role';
  v_courses jsonb;
begin
  if auth.uid() is null and not v_service then
    raise exception using errcode='42501',message='Authentification requise.';
  end if;
  select edition.* into v_edition from public.season_gala_editions edition
  join public.seasons season on season.id=edition.source_season_id and season.game_year=6;
  if v_edition.id is null then raise exception 'Le programme du gala est indisponible.'; end if;
  if not v_service and not private.season_six_gala_can_access(v_edition.id) then
    raise exception using errcode='42501',message='Le programme du gala n’est pas encore publié.';
  end if;

  with complete_lineups as materialized (
    select selected.entry_id,selected.event_key
    from public.season_gala_entry_riders selected
    join public.riders rider on rider.id=selected.rider_id
    where selected.edition_id=v_edition.id
    group by selected.entry_id,selected.event_key
    having count(*) between 7 and 8
      and min(selected.position)=1 and max(selected.position)=count(*)
  ), entry_identities as materialized (
    -- Project the S7 kit/name once per entry, even if it enters all three races.
    select entry.id,entry.team_id,entry.program,
      jsonb_build_object('pattern',team.amateur_jersey_pattern,
        'primaryColor',team.amateur_jersey_primary_color,
        'secondaryColor',team.amateur_jersey_secondary_color,
        'accentColor',team.amateur_jersey_accent_color) as amateur_jersey,
      private.season_six_gala_team_identity(entry.team_id) as identity
    from public.season_gala_entries entry
    join public.teams team on team.id=entry.team_id
    where entry.edition_id=v_edition.id
      and exists(select 1 from complete_lineups lineup where lineup.entry_id=entry.id)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'eventKey',event.event_key,'program',event.program,
    'teams',coalesce((select jsonb_agg(jsonb_build_object(
      'teamId',entry.team_id,'name',entry.identity->>'name',
      'futureName',entry.identity->>'futureName',
      'identityReady',coalesce((entry.identity->>'identityReady')::boolean,false),
      'sponsorCatalogKey',entry.identity->>'sponsorCatalogKey',
      'jerseyId',entry.identity->>'jerseyId','jerseyStyle',entry.identity->>'jerseyStyle',
      'amateurJersey',entry.amateur_jersey,
      'riders',(select jsonb_agg(jsonb_build_object(
        'riderId',selected.rider_id,'firstName',rider.first_name,'lastName',rider.last_name,'position',selected.position
      ) order by selected.position)
        from public.season_gala_entry_riders selected
        join public.riders rider on rider.id=selected.rider_id
        where selected.entry_id=entry.id and selected.event_key=event.event_key)
    ) order by coalesce(entry.identity->>'futureName',entry.identity->>'name'),entry.team_id)
      from entry_identities entry
      join complete_lineups lineup on lineup.entry_id=entry.id and lineup.event_key=event.event_key
      where entry.program=event.program),'[]'::jsonb)
  ) order by case event.program when 'pro-tour' then 0 else 1 end,event.position),'[]'::jsonb)
  into v_courses
  from public.season_gala_events event where event.edition_id=v_edition.id;

  return jsonb_build_object('editionId',v_edition.id,'sourceSeason',6,
    'targetGameYear',v_edition.target_game_year,'closesAt',v_edition.registration_closes_at,'courses',v_courses);
end;
$$;

revoke all on function public.get_season_six_gala_startlists() from public,anon;
grant execute on function public.get_season_six_gala_startlists() to authenticated,service_role;
comment on function public.get_season_six_gala_startlists() is
  'Read-only authenticated S6 gala startlists with projected S7 kits and selected rider names; includes all six courses without exposing private registration data.';

create or replace function private.guard_season_six_gala_program_capacity()
returns trigger
language plpgsql volatile security definer set search_path=''
set lock_timeout='1s' set statement_timeout='5s'
as $$
declare
  v_edition public.season_gala_editions%rowtype;
  v_status text;
  v_now timestamptz;
  v_count bigint;
begin
  -- Updating a registered team's composition must remain possible at capacity.
  if tg_op='UPDATE' and new.edition_id=old.edition_id and new.program=old.program then
    return new;
  end if;
  if not exists (
    select 1 from public.season_gala_editions edition
    join public.seasons season on season.id=edition.source_season_id
    where edition.id=new.edition_id and season.game_year=6 and edition.target_game_year=7
  ) then
    return new;
  end if;

  -- Under READ COMMITTED each VOLATILE function query obtains a fresh snapshot.
  -- A fixed transaction snapshot could miss the preceding admission's commit.
  if current_setting('transaction_isolation') not in ('read committed','read uncommitted') then
    raise exception using errcode='40001',
      message='Réessayez cette inscription dans une nouvelle transaction READ COMMITTED.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(
    'season-gala-s6-capacity:'||new.edition_id::text||':'||new.program,0));

  -- This query and the count intentionally follow the lock in separate SQL
  -- statements. Waiting cannot extend the registration window or hide a commit.
  select edition.* into v_edition
  from public.season_gala_editions edition
  join public.seasons season on season.id=edition.source_season_id
  where edition.id=new.edition_id and season.game_year=6 and edition.target_game_year=7;
  select status into v_status from public.seasons where id=v_edition.source_season_id;
  v_now:=clock_timestamp();
  if v_edition.id is null or v_edition.status<>'open' or v_status not in ('active','completed')
    or v_now<v_edition.registration_opens_at or v_now>=v_edition.registration_closes_at then
    raise exception 'Les inscriptions du gala sont closes.';
  end if;
  select count(*) into v_count from public.season_gala_entries entry
  where entry.edition_id=new.edition_id and entry.program=new.program;
  if v_count>=22 then
    raise exception 'Cette catégorie du gala est complète (22 équipes maximum).';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_season_six_gala_program_capacity()
  from public,anon,authenticated,service_role;
comment on function private.guard_season_six_gala_program_capacity() is
  'S6 to S7 gala only: serialize new admissions per edition and category, cap at 22 teams, recheck deadline after waiting, preserve existing entries and same-category edits.';

create or replace trigger season_six_gala_program_capacity
before insert or update of edition_id,program on public.season_gala_entries
for each row execute function private.guard_season_six_gala_program_capacity();

notify pgrst,'reload schema';
commit;
