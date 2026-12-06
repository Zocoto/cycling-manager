begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- The school is settled by this legacy function. The welcome center has
-- its own notification in the outer infrastructure settlement function.
do $school_notice$
declare
  definition text := pg_get_functiondef('public.settle_due_infrastructure_projects_legacy_20260811()'::regprocedure);
  old_title constant text := '''Centre international terminé''';
  old_body constant text := $copy$'Le centre de ' || coalesce(v_country_name, 'formation')$copy$;
begin
  if length(definition) - length(replace(definition, old_title, '')) <> length(old_title)
    or length(definition) - length(replace(definition, old_body, '')) <> length(old_body) then
    raise exception 'Unexpected international school notification.';
  end if;

  definition := replace(definition, old_title, $copy$case when v_project.target_level = 1
          then 'École internationale construite' else 'École internationale améliorée' end$copy$);
  definition := replace(definition, old_body, $copy$'L’école internationale' || coalesce(' (' || v_country_name || ')', '')$copy$);
  execute definition;
end;
$school_notice$;

commit;
