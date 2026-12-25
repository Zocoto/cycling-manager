begin;
set local lock_timeout = '500ms';
set local statement_timeout = '8s';

-- Shared with promotions. World is only reachable by promotion. Elite stays fixed.
create or replace function private.federation_race_tier_requirements(p_category text)
returns table(min_office integer, min_renown integer)
language sql immutable set search_path = '' as $$
  select office, renown
  from (values
    ('regional', 1, 0),
    ('national', 1, 400),
    ('continental', 2, 550),
    ('world', 3, 700)
  ) as thresholds(code, office, renown)
  where code = p_category;
$$;
revoke all on function private.federation_race_tier_requirements(text) from public, anon, authenticated, service_role;

create or replace function private.assert_federation_race_creation_tier(p_category text, p_terms jsonb)
returns void language plpgsql immutable set search_path = '' as $$
declare
  v_min_office integer;
  v_min_renown integer;
begin
  if p_category is null or p_category not in ('regional', 'national', 'continental') then
    raise exception 'La création directe est réservée aux courses régionales, nationales et continentales.';
  end if;
  select min_office, min_renown into strict v_min_office, v_min_renown
  from private.federation_race_tier_requirements(p_category);
  if coalesce((p_terms ->> 'officeLevel')::integer, -1) < v_min_office then
    raise exception 'Le niveau du Bureau d’organisation est insuffisant pour cette catégorie.';
  end if;
  if coalesce((p_terms ->> 'liveRenown')::integer, -1) < v_min_renown then
    raise exception 'La renommée actuelle du pays est insuffisante pour cette catégorie.';
  end if;
end;
$$;
revoke all on function private.assert_federation_race_creation_tier(text,jsonb) from public, anon, authenticated, service_role;

create or replace function public.get_national_federation_race_creation_terms(
  p_country_id uuid, p_season_id uuid
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_existing integer;
  v_level integer;
  v_dense boolean;
  v_renown integer;
  v_live_renown integer;
begin
  select count(distinct race.id)::integer into v_existing
  from public.races race
  join public.race_editions edition on edition.race_id = race.id
    and edition.season_id = p_season_id and edition.status <> 'cancelled'
  join public.race_categories category on category.id = edition.race_category_id
  where race.country_id = p_country_id and race.status = 'active'
    and race.competition_type = 'standard' and category.code <> 'local';

  select coalesce(max(least(5, greatest(0, office.level))), 0),
    coalesce(bool_or(office.level >= 3 and specialization.active_specialization_code = 'dense_calendar'), false)
  into v_level, v_dense
  from public.national_federation_infrastructures office
  left join public.national_federation_infrastructure_specializations specialization
    on specialization.country_id = office.country_id
    and specialization.infrastructure_code = office.infrastructure_code
  where office.country_id = p_country_id and office.infrastructure_code = 'race_organization_office';

  -- The discount stays fixed from the first draft. Eligibility and capacity
  -- always use the latest national renown from the existing cache.
  select (project.score_snapshot ->> 'renown')::integer into v_renown
  from public.national_federation_race_projects project
  where project.country_id = p_country_id and project.submitted_season_id = p_season_id;
  v_live_renown := coalesce((public.get_national_federation_course_renown(p_country_id)).score, 0);
  v_renown := coalesce(v_renown, v_live_renown);
  return jsonb_build_object(
    'existingRaceCount', v_existing, 'officeLevel', v_level,
    'renown', v_renown, 'liveRenown', v_live_renown, 'denseCalendar', v_dense,
    'capacity', case when v_level = 0 then 0
      else 1 + v_level + (v_live_renown >= 800)::integer + v_dense::integer end
  );
end;
$$;
revoke all on function public.get_national_federation_race_creation_terms(uuid,uuid) from public, anon, authenticated;
grant execute on function public.get_national_federation_race_creation_terms(uuid,uuid) to service_role;

-- Recheck at both writes, including for drafts saved before this migration.
-- Retain existing authorization, quota, calendar validation, locking and costs.
do $patch$
declare
  v_target regprocedure;
  v_definition text;
  v_category text;
  v_anchor constant text := '  v_score := public.get_national_federation_race_creation_terms(v_identity.country_id, v_season.id);';
begin
  foreach v_target in array array[
    'public.save_national_federation_race_draft(text,text,text,text,text,integer,text,jsonb)'::regprocedure,
    'public.submit_national_federation_race_vote(text,uuid)'::regprocedure
  ] loop
    v_definition := replace(pg_get_functiondef(v_target), chr(13), '');
    if cardinality(string_to_array(v_definition, v_anchor)) <> 2
      or strpos(v_definition, 'private.validate_national_federation_race_blueprint(') = 0
      or strpos(v_definition, 'existingRaceCount') = 0
      or strpos(v_definition, 'private.assert_federation_race_creation_tier(') > 0 then
      raise exception 'Unexpected federation creation eligibility in %', v_target;
    end if;
    v_category := case when strpos(v_definition, 'public.save_national_federation_race_draft(') > 0
      then 'p_category_code' else 'v_project.category_code' end;
    execute replace(v_definition, v_anchor, v_anchor || chr(10)
      || '  perform private.assert_federation_race_creation_tier(' || v_category || ', v_score);');
  end loop;
end;
$patch$;

notify pgrst, 'reload schema';
commit;
