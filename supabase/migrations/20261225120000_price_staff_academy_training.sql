begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';
set local application_name = 'academy-pricing-install';

-- The educator's perks affect time, capacity and talent choice only.
create function private.staff_academy_training_cost(p_previous_level integer)
returns integer language sql immutable strict set search_path = ''
as $$
  select (array[10000, 20000, 40000, 75000, 100000])[p_previous_level]
$$;
revoke all on function private.staff_academy_training_cost(integer) from public, anon, authenticated, service_role;

-- Preserve the existing roster, chosen educator, talent, capacity, federation
-- and season clock rules. The previous launcher locks the team season and the
-- member before the new checks. Fail closed if its definition has changed.
do $migration$
declare
  source text := replace(pg_get_functiondef(
    'public.start_current_team_staff_academy_training(uuid,text,uuid)'::regprocedure
  ), chr(13), '');
  pair text[];
begin
  if position('where id = v_context.team_season_id for update' in source) = 0
     or position('for update of member' in source) = 0 then
    raise exception 'Missing staff or team lock in the academy launcher.';
  end if;
  foreach pair slice 1 in array array[
    array['p_educator_contract_id uuid)', 'p_educator_contract_id uuid, p_expected_cost integer)'],
    array['  v_training_id uuid;', $new$  v_training_id uuid;
  v_cost integer;
  v_season_day_id uuid;$new$],
    array[$old$  -- Le trigger fédéral existant applique toujours sa réduction supplémentaire
  -- et recalcule la date de fin. Aucun mouvement financier n'est créé.$old$,
      $new$  v_cost := private.staff_academy_training_cost(v_member.level);
  if v_cost is null or p_expected_cost is distinct from v_cost then
    raise exception 'Le tarif du stage a changé. Actualisez la page avant de confirmer.';
  end if;

  select d.id into strict v_season_day_id
  from public.season_days d
  where d.season_id = v_context.season_id and d.day_number = v_context.current_day_number;

  update public.team_seasons
  set cash_balance = cash_balance - v_cost
  where id = v_context.team_season_id and cash_balance >= v_cost;
  if not found then
    raise exception 'Trésorerie insuffisante pour financer cette formation.';
  end if;
$new$],
    array['    0, v_duration, v_context.current_day_number,',
          '    v_cost, v_duration, v_context.current_day_number,'],
    array['  return v_training_id;', $new$  insert into public.team_finance_transactions (
    team_season_id, season_day_id, day_number, amount, category, status,
    description, source_reference, posted_at
  ) values (
    v_context.team_season_id, v_season_day_id, v_context.current_day_number, -v_cost, 'training', 'posted',
    concat('Académie des métiers · ', (select concat_ws(' ', m.first_name, m.last_name)
      from public.staff_members m where m.id = v_member.id),
      case when p_improvement_type = 'level' then ' · passage au niveau ' || (v_member.level + 1)
        else ' · nouveau talent' end),
    'staff-academy-training:' || v_training_id::text, now()
  );
  return v_training_id;$new$]
  ] loop
    if length(source) - length(replace(source, pair[1], '')) <> length(pair[1]) then
      raise exception 'Unexpected academy launcher definition at %', left(pair[1], 70);
    end if;
    source := replace(source, pair[1], pair[2]);
  end loop;
  execute source;
end;
$migration$;

alter function public.start_current_team_staff_academy_training(uuid,text,uuid,integer) set search_path = '';
revoke all on function public.start_current_team_staff_academy_training(uuid,text,uuid,integer) from public, anon;
grant execute on function public.start_current_team_staff_academy_training(uuid,text,uuid,integer) to authenticated, service_role;

-- Keep the physical free slot count. The DS alert also requires a member
-- the team can afford to train now, at that member's own starting level.
do $migration$
declare
  source text := replace(pg_get_functiondef(
    'private.get_staff_academy_training_opportunity(uuid)'::regprocedure
  ), chr(13), '');
  anchor constant text := '      where capacity.free_slots > 0';
begin
  if length(source) - length(replace(source, anchor, '')) <> length(anchor) then
    raise exception 'Unexpected academy opportunity definition.';
  end if;
  execute replace(source, anchor, anchor || $new$
        and private.staff_academy_training_cost(member.level) <= (
          select ts.cash_balance from public.team_seasons ts
          join public.seasons s on s.id = ts.season_id and s.status = 'active'
          where ts.team_id = p_team_id
        )$new$);
end;
$migration$;

notify pgrst, 'reload schema';
commit;
