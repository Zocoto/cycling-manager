begin;
set local lock_timeout = '500ms';
set local statement_timeout = '8s';

-- preserve_federation_race_stage_schedule keeps the voted dates for every
-- edition. Reserve those dates in the long calendar planner too, otherwise it
-- can move the deadlines in S+2 while the trigger keeps the original stages.
-- Do not run the planner or change an existing calendar in this migration.
do $patch$
declare
  definition text := replace(pg_get_functiondef(
    'private.reflow_long_season_standard_editions(uuid)'::regprocedure
  ), chr(13), '');
  pair text[];
begin
  foreach pair slice 1 in array array[
    -- A valid, already scheduled cobbled classic alongside a Grand Tour is
    -- not a reason to replan every other race in the country.
    array[
      $old$select 1 from club group by country_id,day_number having count(distinct id)>1$old$,
      $new$select 1 from club group by country_id,day_number having count(distinct id)>1
      and (count(distinct id)>2 or not private.standard_race_country_overlap_allowed(
        p_season_id,country_id,(array_agg(distinct id))[1],(array_agg(distinct id))[2]
      ))$new$
    ],
    -- Reserve a pending proposal only for its intended year. After approval
    -- follow actual editions, so a retired race does not block a replacement.
    array[
      $old$where project.activation_game_year=v_season.game_year and project.status in ('voting','scheduled','active')$old$,
      $new$where (project.activation_game_year=v_season.game_year and project.status='voting')
       or (project.activation_game_year<=v_season.game_year and project.status in ('scheduled','active')
         and exists (
           select 1 from public.race_editions edition
           where edition.race_id=project.race_id and edition.season_id=p_season_id
             and edition.status<>'cancelled'
         ))$new$
    ],
    array[
      $old$and project.activation_game_year=v_season.game_year and project.status in ('scheduled','active')$old$,
      $new$and project.activation_game_year<=v_season.game_year and project.status in ('scheduled','active')$new$
    ],
    -- If another conflict forces a reflow, only fixed events may retain the
    -- existing Grand Tour exception. A vote has no edition yet, and remains
    -- subject to the full spacing check on materialization.
    array[
      $old$and v_busy->>(v_race.country_id::text||':'||occupied.day_number::text) <> v_race.race_id::text)$old$,
      $new$and v_busy->>(v_race.country_id::text||':'||occupied.day_number::text) <> v_race.race_id::text
            and (v_race.fixed_day is null or not exists (
              select 1 from public.race_editions other
              where other.season_id=p_season_id
                and other.race_id=(v_busy->>(v_race.country_id::text||':'||occupied.day_number::text))::uuid
                and private.standard_race_country_overlap_allowed(p_season_id,v_race.country_id,v_race.id,other.id)
              union all
              select 1 from public.national_federation_race_projects pending
              join public.races gt on gt.id=v_race.race_id and gt.is_grand_tour
              where pending.id=(v_busy->>(v_race.country_id::text||':'||occupied.day_number::text))::uuid
                and pending.status='voting' and pending.activation_game_year=v_season.game_year
                and pending.country_id=v_race.country_id and pending.race_format='one_day'
                and pending.stage_blueprint #>> '{0,profileType}'='cobbles'
            )))$new$
    ]
  ] loop
    if cardinality(string_to_array(definition,pair[1])) <> 2 then
      raise exception 'Unexpected long calendar planner near %', left(pair[1],60);
    end if;
    definition := replace(definition,pair[1],pair[2]);
  end loop;
  execute definition;
end;
$patch$;
commit;
