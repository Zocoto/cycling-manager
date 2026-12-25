begin;
set local lock_timeout = '500ms';
set local statement_timeout = '8s';

-- Keep the historic score RPC intact. Budgeting still uses its completed objectives.
create or replace function public.get_national_federation_race_creation_terms(
  p_country_id uuid, p_season_id uuid
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_existing integer;
  v_level integer;
  v_dense boolean;
  v_renown integer;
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

  -- Lock the renown at the first saved draft for this country and season. Editing a
  -- draft or reopening a rejected proposal does not fluctuate with daily results.
  select (project.score_snapshot ->> 'renown')::integer into v_renown
  from public.national_federation_race_projects project
  where project.country_id = p_country_id and project.submitted_season_id = p_season_id;
  if v_renown is null then
    v_renown := coalesce((public.get_national_federation_course_renown(p_country_id)).score, 0);
  end if;
  return jsonb_build_object(
    'existingRaceCount', v_existing, 'officeLevel', v_level,
    'renown', v_renown, 'denseCalendar', v_dense,
    'capacity', case when v_level = 0 then 0
      else 1 + v_level + (v_renown >= 800)::integer + v_dense::integer end
  );
end;
$$;
revoke all on function public.get_national_federation_race_creation_terms(uuid,uuid) from public, anon, authenticated;
grant execute on function public.get_national_federation_race_creation_terms(uuid,uuid) to service_role;

-- The existing slot calculation knows the season length, protected days and global
-- reservations. Mirror enforce_federation_race_project_country_spacing as well:
-- locals do occupy a date, even though they never consume a creation place.
create or replace function public.get_national_federation_race_country_slots(
  p_target_season_id uuid, p_country_id uuid
) returns table(day_number integer, calendar_date date, protected_label text, day_slot text,
    existing_race_count integer, labels text[], unavailable boolean,
    country_conflict text, permits_cobbled_classic boolean)
language sql stable security definer set search_path = '' as $$
  with editions as materialized (
    select edition.id, race.name, race.is_grand_tour
    from public.race_editions edition
    join public.races race on race.id = edition.race_id
    where edition.season_id = p_target_season_id and edition.status <> 'cancelled'
      and race.country_id = p_country_id and race.status = 'active'
      and race.competition_type = 'standard'
  ), conflicts as (
    select day.day_number, min(editions.name) as label,
      (select count(*) from editions) >= 8 and bool_and(editions.is_grand_tour is true) as cobbles
    from editions
    join public.stages stage on stage.race_edition_id = editions.id
    join public.season_days day on day.id = stage.season_day_id
    group by day.day_number
  ), reserved as (
    select distinct floor(((project.start_day_number - 1) * 2
      + case project.start_day_slot when 'late' then 1 else 0 end + i) / 2.0)::integer + 1 as day_number
    from public.national_federation_race_projects project
    join public.seasons season on season.game_year = project.activation_game_year
    cross join lateral generate_series(0, jsonb_array_length(project.stage_blueprint) - 1) stages(i)
    where season.id = p_target_season_id and project.country_id = p_country_id
      and project.status in ('voting','scheduled','active')
  )
  select slot.day_number, slot.calendar_date, slot.protected_label, slot.day_slot,
    slot.existing_race_count, slot.labels, slot.unavailable or reserved.day_number is not null,
    conflicts.label, coalesce(conflicts.cobbles, false)
  from public.get_national_federation_race_workshop_slots(p_target_season_id) slot
  left join conflicts on conflicts.day_number = slot.day_number
  left join reserved on reserved.day_number = slot.day_number
  order by slot.day_number, slot.day_slot;
$$;
revoke all on function public.get_national_federation_race_country_slots(uuid,uuid) from public, anon, authenticated;
grant execute on function public.get_national_federation_race_country_slots(uuid,uuid) to service_role;

create or replace function private.federation_race_quote(
  p_category text, p_stages integer, p_terms jsonb
) returns table(creation_cost numeric, reputation_cost numeric, annual_maintenance_cost numeric)
language sql immutable set search_path = '' as $$
  with terms as (
    select coalesce((p_terms ->> 'officeLevel')::integer, 0) as level,
      coalesce((p_terms ->> 'renown')::integer, 0) as renown,
      coalesce((p_terms ->> 'existingRaceCount')::integer, 0) as existing,
      coalesce((p_terms ->> 'denseCalendar')::boolean, false) as dense
  )
  select round((base + extra * (p_stages - 1)) * (
      100 - least(10, renown / 100) - least(10, 2 * level)
      + least(25, existing * case when dense and level >= 3 then 7 - level else 5 end)
    ) / 100000.0) * 1000, 0::numeric, (maintenance * p_stages)::numeric
  from terms cross join (values
    ('regional', 150000, 50000, 20000),
    ('national', 450000, 150000, 40000),
    ('continental', 1200000, 400000, 80000)
  ) tariff(category, base, extra, maintenance)
  where category = p_category and p_stages between 1 and 8;
$$;
revoke all on function private.federation_race_quote(text,integer,jsonb) from public, anon, authenticated;

-- Preserve existing auth, season, presidency, locking, calendar, budget, 24-hour
-- vote and settlement semantics. Replace only the gates and quote at both writes.
do $patch$
declare
  v_definition text;
  v_target regprocedure;
  v_start integer;
  v_stop integer;
  v_gate constant text := $gate$  v_score := public.get_national_federation_race_creation_terms(v_identity.country_id, v_season.id);
  if (v_score ->> 'existingRaceCount')::integer >= (v_score ->> 'capacity')::integer then
    raise exception 'Le pays a atteint sa capacité de courses hors locales. Les épreuves existantes sont conservées.';
  end if;$gate$;
begin
  foreach v_target in array array[
    'public.save_national_federation_race_draft(text,text,text,text,text,integer,text,jsonb)'::regprocedure,
    'public.submit_national_federation_race_vote(text,uuid)'::regprocedure
  ] loop
    v_definition := replace(pg_get_functiondef(v_target), chr(13), '');
    v_start := strpos(v_definition, '  v_score := public.get_national_federation_race_creation_score(');
    v_stop := strpos(substr(v_definition, v_start), E'\n\n');
    if v_start = 0 or v_stop < 2 or strpos(substr(v_definition, v_start, v_stop), 'v_threshold') = 0 then
      raise exception 'Unexpected federation creation eligibility in %', v_target;
    end if;
    v_definition := overlay(v_definition placing v_gate from v_start for v_stop - 1);
    v_definition := replace(v_definition, E'  v_threshold integer;\n', '');
    if strpos(v_definition, 'public.save_national_federation_race_draft(') > 0 then
      v_definition := replace(v_definition,
        $before$private.get_national_federation_race_costs(
    p_category_code, jsonb_array_length(p_stage_blueprint)
  )$before$,
        $after$private.federation_race_quote(
    p_category_code, jsonb_array_length(p_stage_blueprint), v_score
  )$after$);
    else
      v_definition := replace(v_definition, E'  v_reputation numeric;\n', '');
      v_start := strpos(v_definition, '  select reputation_points into v_reputation');
      v_stop := strpos(v_definition, '  delete from public.national_federation_race_votes');
      if v_start = 0 or v_stop <= v_start then
        raise exception 'Unexpected federation vote budget check';
      end if;
      v_definition := overlay(v_definition placing $quote$  if not exists (
    select 1 from private.federation_race_quote(
      v_project.category_code, jsonb_array_length(v_project.stage_blueprint), v_score
    ) q where q.creation_cost = v_project.creation_cost and q.reputation_cost = v_project.reputation_cost
      and q.annual_maintenance_cost = v_project.annual_maintenance_cost
  ) then raise exception 'Le tarif a changé. Enregistrez le brouillon avant de le soumettre au vote.'; end if;

$quote$ from v_start for v_stop - v_start);
      v_definition := replace(v_definition, '''?onglet=races''', '''?onglet=races#creation-course''');
    end if;
    if strpos(v_definition, 'private.federation_race_quote(') = 0
      or strpos(v_definition, 'v_reputation') > 0 or strpos(v_definition, 'v_threshold') > 0 then
      raise exception 'Unexpected federation pricing in %', v_target;
    end if;
    execute v_definition;
  end loop;
end;
$patch$;

notify pgrst, 'reload schema';
commit;
