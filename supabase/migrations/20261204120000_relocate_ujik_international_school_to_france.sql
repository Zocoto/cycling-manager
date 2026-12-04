-- Owner-authorized correction of Ujik's school while it is still under construction.
-- The project is the source used by settlement to create the completed school.
-- Keep the existing price, architect, bonuses and completion date unchanged.
begin;

set local lock_timeout = '500ms';
set local statement_timeout = '8s';

do $relocate_ujik_school$
declare
  v_project_id constant uuid := '7d669a0a-b177-4ef2-a37d-8240c6a18ac9';
  v_team_id constant uuid := '803e9755-570b-48ba-9b2d-6bbf5d8312d4';
  v_director_id constant uuid := 'd7ec0ccf-bcb4-4802-8a14-b458eccf41d7';
  v_belgium_id constant uuid := '3d9a3931-e292-477e-bf82-d862e1174c4e';
  v_france_id constant uuid := '6406f1d3-8e75-4364-b4b3-2a442f2b8ead';
  v_project public.infrastructure_projects%rowtype;
  v_before jsonb;
  v_after jsonb;
begin
  -- Match the construction RPC's team lock, so another project cannot be started
  -- for France between the conflict check and this correction.
  perform pg_advisory_xact_lock(hashtextextended(v_team_id::text, 0));

  select project.*
  into v_project
  from public.infrastructure_projects as project
  where project.id = v_project_id
  for update;

  if not found then
    raise exception 'Ujik school relocation: target project is missing.';
  end if;

  if v_project.team_id is distinct from v_team_id
    or v_project.infrastructure_code is distinct from 'international_youth_center'
    or v_project.target_level is distinct from 1 then
    raise exception 'Ujik school relocation: target project identity changed.';
  end if;

  perform 1
  from public.sporting_directors as director
  join public.team_manager_assignments as assignment
    on assignment.sporting_director_id = director.id
    and assignment.team_id = v_team_id
    and assignment.role = 'general_manager'
    and assignment.status = 'active'
  where director.id = v_director_id
    and director.username = 'Ujik'
    and director.status = 'active'
  for share of director, assignment;

  if not found then
    raise exception 'Ujik school relocation: active team ownership changed.';
  end if;

  perform 1
  from public.countries as country
  where country.id = v_belgium_id
    and country.iso_alpha2 = 'BE'
    and country.is_active
  for share;

  if not found then
    raise exception 'Ujik school relocation: Belgium reference changed.';
  end if;

  perform 1
  from public.countries as country
  where country.id = v_france_id
    and country.iso_alpha2 = 'FR'
    and country.is_active
  for share;

  if not found then
    raise exception 'Ujik school relocation: France reference changed.';
  end if;

  -- A replay must not reset updated_at, including after normal completion.
  if v_project.country_id = v_france_id then
    return;
  end if;

  if v_project.status is distinct from 'active'
    or v_project.completed_at is not null then
    raise exception 'Ujik school relocation: project is no longer under construction.';
  end if;

  if v_project.country_id is distinct from v_belgium_id then
    raise exception 'Ujik school relocation: source country changed.';
  end if;

  if exists (
    select 1
    from public.international_youth_centers as center
    where center.team_id = v_team_id
      and (
        center.country_id = v_france_id
        or center.completed_project_id = v_project_id
      )
  ) then
    raise exception 'Ujik school relocation: a completed school conflicts with the correction.';
  end if;

  if exists (
    select 1
    from public.infrastructure_projects as project
    where project.team_id = v_team_id
      and project.id <> v_project_id
      and project.infrastructure_code = 'international_youth_center'
      and project.country_id = v_france_id
      and project.status in ('active', 'completed')
  ) then
    raise exception 'Ujik school relocation: another France project already exists.';
  end if;

  v_before := to_jsonb(v_project);

  update public.infrastructure_projects as project
  set country_id = v_france_id,
      updated_at = now()
  where project.id = v_project_id
    and project.team_id = v_team_id
    and project.infrastructure_code = 'international_youth_center'
    and project.target_level = 1
    and project.status = 'active'
    and project.country_id = v_belgium_id
    and project.completed_at is null
  returning to_jsonb(project) into v_after;

  if not found then
    raise exception 'Ujik school relocation: target project changed before update.';
  end if;

  -- Future project columns are covered too: no construction or financial
  -- parameter may be changed by this repair, even indirectly through a trigger.
  if (v_before - array['country_id', 'updated_at']::text[])
    is distinct from (v_after - array['country_id', 'updated_at']::text[])
    or v_after ->> 'country_id' is distinct from v_france_id::text then
    raise exception 'Ujik school relocation: unrelated project data changed.';
  end if;
end;
$relocate_ujik_school$;

commit;
