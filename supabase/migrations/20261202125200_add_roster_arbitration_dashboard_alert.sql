begin;
set local lock_timeout = '1s';
set local statement_timeout = '8s';

-- Reuse the initial assistant request and its authenticated team context.
do $patch$
declare
  v_definition text := pg_get_functiondef('public.get_current_dashboard_assistant_summary()'::regprocedure);
  v_anchor constant text := $anchor$'emptyRosterRecoveryAvailable', coalesce(($anchor$;
begin
  if position('currentRosterOverflowCount' in v_definition) > 0
    or (length(v_definition) - length(replace(v_definition, v_anchor, ''))) / length(v_anchor) <> 1
  then
    raise exception 'Unexpected dashboard summary; roster arbitration alert update cancelled.';
  end if;

  execute replace(v_definition, v_anchor, $replacement$'currentRosterOverflowCount', coalesce((
        select private.get_team_actual_roster_overflow(context.team_id, context.season_id)
        from current_context context
        join public.seasons as arbitration_season
          on arbitration_season.id = context.season_id and arbitration_season.game_year >= 6
      ), 0),
      'emptyRosterRecoveryAvailable', coalesce(($replacement$);
end;
$patch$;

notify pgrst, 'reload schema';
commit;
