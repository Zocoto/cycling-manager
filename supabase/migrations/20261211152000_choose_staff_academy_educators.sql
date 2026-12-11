begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

alter table public.staff_academy_trainings
  add column educator_contract_id uuid,
  add column educator_name text,
  add column educator_level smallint;

create function private.get_team_staff_academy_educators(p_team_id uuid)
returns table (
  contract_id uuid,
  member_id uuid,
  full_name text,
  level integer,
  duration_reduction_percentage numeric,
  mentorship_reduction_days integer,
  talent_choice_count integer,
  extra_capacity integer
)
language sql stable set search_path = ''
as $$
  select contract.id, member.id, concat_ws(' ', member.first_name, member.last_name), member.level::integer,
    case when talents.teaching_time then least(50::numeric, round(member.level * 3
      * public.get_staff_contract_nationality_multiplier(contract.id)
      * public.get_staff_contract_federal_institute_multiplier(contract.id), 1)) else 0 end,
    case when talents.mentorship then ceil(member.level / 2.0)::integer else 0 end,
    case when talents.talent_choice then case when member.level >= 4 then 3 else 2 end else 1 end,
    case when talents.parallel_training and member.level >= 3 and exists (
      select 1 from public.team_infrastructures as academy
      where academy.team_id = p_team_id and academy.infrastructure_code = 'staff_academy' and academy.level >= 2
    ) then 1 else 0 end
  from public.staff_contracts as contract
  join public.staff_members as member on member.id = contract.staff_member_id and member.role = 'educator'
  cross join lateral (
    select
      bool_or(talent.talent_code = 'educator_training_time') as teaching_time,
      bool_or(talent.talent_code = 'educator_training_effectiveness') as mentorship,
      bool_or(talent.talent_code = 'educator_training_cost') as talent_choice,
      bool_or(talent.talent_code = 'educator_parallel_training') as parallel_training
    from public.staff_member_talents as talent
    where talent.staff_member_id = member.id
  ) as talents
  where contract.team_id = p_team_id and contract.status = 'active';
$$;

revoke all on function private.get_team_staff_academy_educators(uuid) from public, anon, authenticated;

create function public.get_current_team_staff_academy_educators()
returns table (
  contract_id uuid,
  member_id uuid,
  full_name text,
  level integer,
  duration_reduction_percentage numeric,
  mentorship_reduction_days integer,
  talent_choice_count integer,
  extra_capacity integer
)
language sql stable security definer set search_path = ''
as $$
  select educator.*
  from public.sporting_directors as director
  join public.team_manager_assignments as assignment
    on assignment.sporting_director_id = director.id and assignment.role = 'general_manager' and assignment.status = 'active'
  cross join lateral private.get_team_staff_academy_educators(assignment.team_id) as educator
  where director.auth_user_id = auth.uid() and director.status = 'active'
  order by educator.full_name, educator.contract_id;
$$;

revoke all on function public.get_current_team_staff_academy_educators() from public, anon;
grant execute on function public.get_current_team_staff_academy_educators() to authenticated, service_role;

-- Reuse the current launcher with an explicit educator. Keep the two-argument
-- entry point available while older application requests are still in flight.
do $migration$
declare
  v_source text := replace(pg_get_functiondef(
    'public.start_current_team_staff_academy_training(uuid,text)'::regprocedure
  ), chr(13), '');
  v_pair text[];
begin
  foreach v_pair slice 1 in array array[
    array[
      'public.start_current_team_staff_academy_training(p_staff_contract_id uuid, p_improvement_type text)',
      'public.start_current_team_staff_academy_training(p_staff_contract_id uuid, p_improvement_type text, p_educator_contract_id uuid)'
    ],
    array[E'  v_member record;', E'  v_member record;\n  v_educator record;'],
    array[
      '  perform public.settle_due_infrastructure_projects();',
      $new$  if p_educator_contract_id is null then
    raise exception 'Choisissez un formateur pour ce stage.';
  end if;

  perform public.settle_due_infrastructure_projects();$new$
    ],
    array[
      $old$  v_educator_bonuses :=
    public.get_team_staff_academy_educator_bonuses(v_context.team_id);
  if coalesce((v_educator_bonuses ->> 'activeEducatorCount')::integer, 0) <= 0 then
    raise exception 'Recrutez un formateur actif pour lancer un stage.';
  end if;$old$,
      $new$  select selection.* into v_educator
  from (
    select educator.*, max(educator.extra_capacity) over () as team_extra_capacity
    from private.get_team_staff_academy_educators(v_context.team_id) as educator
  ) as selection
  where selection.contract_id = p_educator_contract_id;
  if not found then
    raise exception 'Ce formateur ne fait pas partie de votre équipe active.';
  end if;

  v_educator_bonuses := jsonb_build_object(
    'durationReductionPercentage', v_educator.duration_reduction_percentage,
    'mentorshipReductionDays', v_educator.mentorship_reduction_days,
    'talentChoiceCount', v_educator.talent_choice_count,
    'extraCapacity', v_educator.team_extra_capacity
  );$new$
    ],
    array[
      $old$  if v_member is null then
    raise exception 'Ce membre du staff ne fait pas partie de votre équipe active.';
  end if;$old$,
      $new$  if v_member is null then
    raise exception 'Ce membre du staff ne fait pas partie de votre équipe active.';
  end if;
  if v_member.id = v_educator.member_id then
    raise exception 'Un formateur ne peut pas se former lui-même.';
  end if;$new$
    ],
    array[
      E'    educator_mentorship_reduction_days, educator_talent_choice_count\n',
      E'    educator_mentorship_reduction_days, educator_talent_choice_count,\n    educator_contract_id, educator_name, educator_level\n'
    ],
    array[
      E'    0, v_duration_reduction, v_mentorship_days, v_choice_count\n',
      E'    0, v_duration_reduction, v_mentorship_days, v_choice_count,\n    v_educator.contract_id, v_educator.full_name, v_educator.level\n'
    ]
  ] loop
    if length(v_source) - length(replace(v_source, v_pair[1], '')) <> length(v_pair[1]) then
      raise exception 'Unexpected staff academy enrollment definition: %', left(v_pair[1], 100);
    end if;
    v_source := replace(v_source, v_pair[1], v_pair[2]);
  end loop;
  execute v_source;
end;
$migration$;

revoke all on function public.start_current_team_staff_academy_training(uuid, text, uuid) from public, anon;
grant execute on function public.start_current_team_staff_academy_training(uuid, text, uuid) to authenticated, service_role;

do $migration$
declare
  v_source text := replace(pg_get_functiondef(
    'private.get_staff_academy_training_opportunity(uuid)'::regprocedure
  ), chr(13), '');
  v_pair text[];
begin
  foreach v_pair slice 1 in array array[
    array[
      E'    ) as free_slots\n    from academy',
      E'    ) as free_slots, (academy.bonuses ->> ''activeEducatorCount'')::integer as active_educator_count\n    from academy'
    ],
    array[
      '      where capacity.free_slots > 0',
      E'      where capacity.free_slots > 0\n        and (member.role <> ''educator'' or capacity.active_educator_count > 1)'
    ]
  ] loop
    if length(v_source) - length(replace(v_source, v_pair[1], '')) <> length(v_pair[1]) then
      raise exception 'Unexpected staff academy opportunity definition: %', v_pair[1];
    end if;
    v_source := replace(v_source, v_pair[1], v_pair[2]);
  end loop;
  execute v_source;
end;
$migration$;

notify pgrst, 'reload schema';
commit;
