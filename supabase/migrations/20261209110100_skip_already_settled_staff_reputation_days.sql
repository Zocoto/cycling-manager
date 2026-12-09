begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Requests for the same team/day are frequent. Use the existing receipt to
-- skip computing bonuses again. Keep the conflict guard for concurrent calls,
-- and leave days with no eligible staff unclaimed for later catch-up.
do $migration$
declare
  v_definition text;
  v_loop constant text := E'  for v_day in\n    select day.day_number, day.calendar_date';
  v_day_range constant text := 'and day.day_number <= v_context.day_number';
begin
  select replace(pg_get_functiondef('public.settle_current_team_staff_daily_reputation()'::regprocedure), chr(13), '')
    into v_definition;
  if length(v_definition) - length(replace(v_definition, v_loop, '')) <> length(v_loop)
    or length(v_definition) - length(replace(v_definition, v_day_range, '')) <> length(v_day_range)
    or position('on conflict (source_reference) do nothing' in v_definition) = 0
    or position('''staff-daily:'' || v_context.team_season_id::text || '':'' || v_day.day_number::text' in v_definition) = 0 then
    raise exception 'Unexpected staff reputation ledger definition; check the current receipt key';
  end if;

  v_definition := replace(v_definition, v_loop, $guard$  if not exists (
    select 1
    from public.staff_contracts as contract
    join public.staff_members as member
      on member.id = contract.staff_member_id and member.role = 'community_manager'
    join public.staff_member_talents as talent
      on talent.staff_member_id = member.id and talent.talent_code = 'community_daily_reputation'
    where contract.team_id = v_context.team_id and contract.status = 'active'
  ) then
    return 0;
  end if;

$guard$ || v_loop);

  execute replace(v_definition, v_day_range, v_day_range || $guard$
      and not exists (
        select 1 from public.reward_events as reward
        where reward.source_reference =
          'staff-daily:' || v_context.team_season_id::text || ':' || day.day_number::text
      )$guard$);
end;
$migration$;

commit;
