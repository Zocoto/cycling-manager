begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';
set local application_name = 'academy-pricing-cutover';

-- Apply after the application uses the quoted four-argument RPC. Older forms
-- never displayed a price, so they must refresh before starting a paid course.
do $migration$
begin
  if not has_function_privilege('authenticated',
    'public.start_current_team_staff_academy_training(uuid,text,uuid,integer)', 'execute') then
    raise exception 'Paid staff academy launcher unavailable.';
  end if;
end;
$migration$;

revoke all on function public.start_current_team_staff_academy_training(uuid,text)
  from public, anon, authenticated, service_role;

create or replace function public.start_current_team_staff_academy_training(
  p_staff_contract_id uuid, p_improvement_type text, p_educator_contract_id uuid
) returns uuid language plpgsql security invoker set search_path = '' as $$
begin
  raise exception 'Le tarif du stage a changé. Actualisez la page avant de confirmer.';
end;
$$;
revoke all on function public.start_current_team_staff_academy_training(uuid,text,uuid) from public, anon;
grant execute on function public.start_current_team_staff_academy_training(uuid,text,uuid) to authenticated, service_role;
comment on function public.start_current_team_staff_academy_training(uuid,text,uuid) is
  'Refuse les anciennes demandes sans prix pour éviter tout débit sans tarif affiché.';

notify pgrst, 'reload schema';
commit;
