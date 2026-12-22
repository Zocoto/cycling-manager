begin;
set local application_name = 's6-calendar-year-install';
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Keep the existing race window, permissions and filters. Include the season
-- number in the same response, independently of the date and display name.
do $patch$
declare
  definition text := replace(pg_get_functiondef(
    'public.get_current_dashboard_race_calendar_window(uuid,integer,integer,integer)'::regprocedure
  ), chr(13), '');
  marker constant text := $old$select jsonb_build_object(
    'editions',$old$;
  replacement constant text := $new$select jsonb_build_object(
    'gameYear', (select season.game_year from public.seasons as season where season.id = p_season_id),
    'editions',$new$;
begin
  if strpos(definition, replacement) > 0 then return; end if;
  if cardinality(string_to_array(definition, marker)) <> 2
    or strpos(definition, '''gameYear''') > 0 then
    raise exception 'Unexpected dashboard calendar definition';
  end if;
  execute replace(definition, marker, replacement);
end;
$patch$;

commit;
