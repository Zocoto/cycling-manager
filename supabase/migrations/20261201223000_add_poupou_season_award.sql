begin;
set local lock_timeout = '1s';
set local statement_timeout = '10s';

do $guard$
begin
  if (select md5(replace(pg_get_functiondef(oid), E'\r\n', E'\n')) from pg_proc
      where oid = 'private.create_season_awards_for_season(uuid)'::regprocedure)
      <> 'fccd530947943862957fb925195047e6'
    or (select md5(replace(pg_get_functiondef(oid), E'\r\n', E'\n')) from pg_proc
      where oid = 'public.prepare_cyclogazette_season_gala(uuid)'::regprocedure)
      <> 'f6ec2b866d5e2a9b08bc8686d846f620' then
    raise exception 'Unexpected season-award builder definition; review required.';
  end if;
end;
$guard$;

alter table public.season_awards
  drop constraint season_awards_key_allowed,
  add constraint season_awards_key_allowed check (award_key in (
    'rider_of_year','team_of_year','serial_winner','young_rider','director_of_year',
    'injury_rider','injury_director','red_lantern_rider','red_lantern_director',
    'negotiator','sudoku_master','crossword_master','builder','mixed_zone',
    'chatterbox','youth_developer','junior_rider_of_year','junior_director_of_year',
    'paddock_favorite','homegrown_squad','national_identity','international_squad',
    'article_reactions','primary_rating_progression','team_race_days',
    'rider_race_days','record_transfer','poupou'
  ));

-- The new distinction must be calculated before the existing finalization
-- receipt. Cancelled editions are terminal, including their abandoned stages.
-- Keep the existing readiness helper and pre-S5 ceremonies unchanged.
create function private.poupou_sources_terminal(p_season_id uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.seasons where id = p_season_id)
    and not exists (
      select 1 from public.race_editions edition
      where edition.season_id = p_season_id
        and edition.status not in ('completed', 'cancelled')
    )
    and not exists (
      select 1 from public.race_editions edition
      join public.stages stage on stage.race_edition_id = edition.id
      where edition.season_id = p_season_id and edition.status <> 'cancelled'
        and stage.status not in ('completed', 'cancelled')
    );
$$;

create function private.create_season_poupou_award(p_season_id uuid)
returns integer language plpgsql set search_path = '' as $$
declare v_created integer;
begin
  if not private.season_awards_ready(p_season_id)
    or not private.poupou_sources_terminal(p_season_id)
    or not exists (select 1 from public.seasons where id = p_season_id and game_year >= 5)
    or exists (select 1 from public.season_award_finalizations where season_id = p_season_id)
  then return 0; end if;

  with edition_shapes as materialized (
    select edition.id, count(stage.id) as stage_count
    from public.race_editions edition
    join public.stages stage on stage.race_edition_id = edition.id
    where edition.season_id = p_season_id and edition.status = 'completed'
    group by edition.id
  ), second_places as materialized (
    -- One-day races are represented by their single official stage result.
    -- Their identical race_results entry is deliberately not counted again.
    select distinct roster.rider_id, registration.team_season_id,
      stage.id as result_id,
      case when shape.stage_count > 1 then 'stage' else 'one_day' end as result_type
    from edition_shapes shape
    join public.stages stage on stage.race_edition_id = shape.id
    join public.stage_results result on result.stage_id = stage.id
    join public.race_rosters roster on roster.id = result.race_roster_id
    join public.race_registrations registration on registration.id = roster.race_registration_id
    where stage.status = 'completed' and stage.stage_type <> 'team_time_trial'
      and result.status = 'finished' and result.rank = 2
    union all
    -- A tour's final general classification is an additional individual result.
    select distinct roster.rider_id, registration.team_season_id,
      shape.id, 'general'
    from edition_shapes shape
    join public.race_results result on result.race_edition_id = shape.id
    join public.race_rosters roster on roster.id = result.race_roster_id
    join public.race_registrations registration on registration.id = roster.race_registration_id
    where shape.stage_count > 1 and result.status = 'classified' and result.final_rank = 2
  ), rider_totals as (
    select rider_id, count(*)::integer as second_places,
      count(*) filter (where result_type = 'one_day')::integer as one_day_seconds,
      count(*) filter (where result_type = 'stage')::integer as stage_seconds,
      count(*) filter (where result_type = 'general')::integer as general_seconds
    from second_places group by rider_id
  ), final_contracts as materialized (
    -- Same season-end contract rule as the existing roster distinctions.
    select distinct on (contract.rider_id) contract.rider_id, contract.team_id
    from public.rider_contracts contract
    join public.seasons award_season on award_season.id = p_season_id
    join public.seasons first_season on first_season.id = contract.start_season_id
    join public.seasons last_season on last_season.id = contract.end_season_id
    left join public.seasons left_season on left_season.id = contract.left_season_id
    where first_season.game_year <= award_season.game_year
      and last_season.game_year >= award_season.game_year
      and contract.status in ('active', 'completed', 'terminated')
      and (contract.status <> 'terminated' or left_season.game_year > award_season.game_year)
      and (first_season.game_year < award_season.game_year or coalesce(contract.joined_day_number, 1) <= 28)
      and (contract.left_season_id is null or left_season.game_year > award_season.game_year)
    order by contract.rider_id, first_season.game_year desc,
      contract.joined_day_number desc nulls last, contract.signed_at desc, contract.id
  ), club_sources as materialized (
    select rider_id, team_season_id, 1 as priority, count(*) as contribution,
      count(*)::integer as team_second_places, 'second_places'::text as attribution
    from second_places where team_season_id is not null
    group by rider_id, team_season_id
    union all
    -- CM/CC results may use national selections with no club registration.
    -- In that case prefer the human club with the most official season starts.
    select roster.rider_id, registration.team_season_id, 2,
      count(distinct stage.id), 0, 'starts'
    from public.race_editions edition
    join public.stages stage on stage.race_edition_id = edition.id
    join public.stage_results result on result.stage_id = stage.id
    join public.race_rosters roster on roster.id = result.race_roster_id
    join public.race_registrations registration on registration.id = roster.race_registration_id
    join rider_totals total on total.rider_id = roster.rider_id
    where edition.season_id = p_season_id and edition.status = 'completed'
      and stage.status = 'completed' and result.status <> 'did_not_start'
      and registration.team_season_id is not null
    group by roster.rider_id, registration.team_season_id
    union all
    select contract.rider_id, team.id, 3, 0, 0, 'season_end_contract'
    from final_contracts contract
    join public.team_seasons team on team.team_id = contract.team_id and team.season_id = p_season_id
  ), candidates as (
    select rider.id as rider_id, btrim(rider.first_name || ' ' || rider.last_name) as rider_name,
      rider.first_name, rider.last_name, total.second_places,
      total.one_day_seconds, total.stage_seconds, total.general_seconds,
      club.team_id, club.team_name, club.sporting_director_id, club.director_name,
      club.team_second_places,
      club.attribution,
      coalesce(summary.points, 0) as uci_points, summary.uci_rank
    from rider_totals total
    join public.riders rider on rider.id = total.rider_id
    -- Attribute a transferred rider to the human club contributing most of his
    -- second places, using the existing season-bounded manager lookup. Never
    -- infer ownership from today's contracts or add several riders together.
    join lateral (
      select team.team_id, team.display_name as team_name,
        manager.sporting_director_id, manager.director_name,
        source.team_second_places, source.attribution
      from club_sources source
      join public.team_seasons team on team.id = source.team_season_id
        and team.season_id = p_season_id and team.status <> 'withdrawn'
      join lateral private.season_award_team_director(team.team_id, p_season_id) manager on true
      where source.rider_id = total.rider_id
      order by source.priority, source.contribution desc, team.team_id
      limit 1
    ) club on true
    left join public.rider_season_summaries summary
      on summary.rider_id = total.rider_id and summary.season_id = p_season_id
  ), ranked as (
    select candidate.*,
      row_number() over (order by second_places desc, uci_points desc,
        uci_rank nulls last, last_name, first_name, rider_id) as rank
    from candidates candidate
  )
  insert into public.season_awards (
    season_id, award_key, title, description, recipient_type,
    rider_id, team_id, sporting_director_id, recipient_name, team_name,
    stat_value, stat_label, metadata
  )
  select p_season_id, 'poupou', 'Trophée Poupou',
    'Le DS du coureur qui a collectionné le plus de deuxièmes places cette saison.',
    'director', rider_id, team_id, sporting_director_id, director_name, team_name,
    second_places, 'deuxièmes places',
    jsonb_build_object(
      'detail', rider_name || ' · ' || second_places || ' deuxièmes places',
      'rider', jsonb_build_object('id', rider_id, 'name', rider_name),
      'secondPlaces', jsonb_build_object(
        'oneDay', one_day_seconds, 'stages', stage_seconds, 'general', general_seconds),
      'teamSecondPlaces', team_second_places,
      'clubAttribution', attribution,
      'tieBreak', 'second_places_desc,uci_points_desc,uci_rank_asc,last_name,first_name,rider_id'
    )
  from ranked where rank = 1
  on conflict (season_id, award_key) do nothing;
  get diagnostics v_created = row_count;
  return v_created;
end;
$$;

revoke all on function private.poupou_sources_terminal(uuid),
  private.create_season_poupou_award(uuid) from public, anon, authenticated, service_role;

create or replace function private.create_season_awards_for_season(p_season_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_created integer;
  v_new_awards integer := 0;
  v_game_year integer;
begin
  if not private.season_awards_ready(p_season_id) then return 0; end if;
  perform pg_advisory_xact_lock(hashtextextended('season-awards:' || p_season_id::text, 0));
  if exists (select 1 from public.season_award_finalizations where season_id = p_season_id) then
    return 0;
  end if;

  select game_year into strict v_game_year from public.seasons where id = p_season_id;
  if v_game_year < 5 then
    return private.create_season_awards_before_season_five_distinctions(p_season_id);
  end if;
  if not private.poupou_sources_terminal(p_season_id) then return 0; end if;

  v_new_awards := private.create_season_poupou_award(p_season_id);
  v_new_awards := v_new_awards + private.create_season_five_distinctions(p_season_id);
  v_created := private.create_season_awards_before_season_five_distinctions(p_season_id);
  perform private.snapshot_existing_season_award_podiums(p_season_id);
  return v_created + v_new_awards;
end;
$$;

-- The existing RPC handles legacy seasons as before. If the S5+ source guard
-- deferred the builder, do not announce a ready ceremony without its receipt.
do $patch$
declare
  v_definition text := replace(pg_get_functiondef('public.prepare_cyclogazette_season_gala(uuid)'::regprocedure), E'\r\n', E'\n');
  v_anchor constant text := '  perform private.create_season_awards_for_season(p_season_id);';
begin
  if position(v_anchor in v_definition) = 0
    or position('season_award_finalizations' in v_definition) = 0 then
    raise exception 'Unexpected season-gala builder; review required.';
  end if;
  execute replace(v_definition, v_anchor, v_anchor || E'\n'
    || '  if not exists (select 1 from public.season_award_finalizations where season_id = p_season_id) then' || E'\n'
    || '    return jsonb_build_object(''ready'',false,''reason'',''races-still-pending'',' || E'\n'
    || '      ''pendingStages'',v_pending_stages,''pendingEditions'',v_pending_editions,''awardCount'',0);' || E'\n'
    || '  end if;');
end;
$patch$;

comment on function private.create_season_poupou_award(uuid) is
  'Annual S5+ director distinction, one rider at a time; official individual stage seconds and tour general seconds, no team time trials or duplicate one-day overall results. No historical backfill.';

notify pgrst, 'reload schema';
commit;
