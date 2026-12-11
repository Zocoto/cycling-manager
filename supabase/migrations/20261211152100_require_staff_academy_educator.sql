begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Apply after the application uses the explicit three-argument launcher.
revoke execute on function public.start_current_team_staff_academy_training(uuid, text) from authenticated;

do $migration$
begin
  if has_function_privilege('authenticated', 'public.start_current_team_staff_academy_training(uuid,text)', 'execute')
    or not has_function_privilege('service_role', 'public.start_current_team_staff_academy_training(uuid,text)', 'execute')
    or not has_function_privilege('authenticated', 'public.start_current_team_staff_academy_training(uuid,text,uuid)', 'execute') then
    raise exception 'Unexpected staff academy enrollment privileges.';
  end if;
end;
$migration$;

notify pgrst, 'reload schema';
commit;
