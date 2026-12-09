begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Preserve the current Poupou/readiness/finalization path exactly. This new
-- calculation must run before the existing immutable finalization receipt.
do $guard$
begin
  if (select md5(replace(prosrc, E'\r\n', E'\n')) from pg_proc
      where oid = 'private.create_season_awards_for_season(uuid)'::regprocedure)
      is distinct from 'c55d68a76cb862f2bb113284ad7c91e4' then
    raise exception 'Unexpected season-award builder body; review required.';
  end if;
  if (select md5(replace(prosrc, E'\r\n', E'\n')) from pg_proc
      where oid = 'public.prepare_cyclogazette_season_gala(uuid)'::regprocedure)
      is distinct from '2c677bcd2e993312e64b345fce9f62d2' then
    raise exception 'Unexpected season-gala preparation body; review required.';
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
    'rider_race_days','record_transfer','poupou','sticker_collector'
  ));

create function private.create_season_sticker_collector_award(p_season_id uuid)
returns integer language plpgsql set search_path = '' as $$
declare
  v_edition record;
  v_created integer;
begin
  if not private.season_awards_ready(p_season_id)
    or not private.poupou_sources_terminal(p_season_id)
    or exists (select 1 from public.season_award_finalizations where season_id = p_season_id)
  then return 0; end if;

  -- The album collected during season N depicts season N-1. Never select the
  -- latest installed album globally or import the private browser preview.
  -- The collection-season unique key makes this at most one edition.
  select edition.edition_id, edition.source_season_id, source.game_year as source_season,
    award_season.game_year as collection_season, cards.total_cards
  into v_edition
  from public.seasons award_season
  join public.cyclo_stickers_editions edition on edition.collection_season_id = award_season.id
  join public.seasons source on source.id = edition.source_season_id
    and source.game_year = award_season.game_year - 1 and source.status = 'completed'
  cross join lateral (
    select count(*)::integer as total_cards
    from public.cyclo_stickers_cards card where card.edition_id = edition.edition_id
  ) cards
  where award_season.id = p_season_id and award_season.game_year >= 6
    and edition.configuration->>'enabled' = 'true'
    and edition.configuration->>'publicApproved' = 'true';

  if not found or v_edition.total_cards = 0 then return 0; end if;

  -- One primary-key row is one distinct sticker. Only pasted copies count;
  -- quantity and trade reservations cannot improve an album's completion.
  with scores as materialized (
    select director.id as sporting_director_id, director.display_name,
      count(*)::integer as pasted_count,
      count(*) filter (where card.rarity = 'bronze')::integer as bronze_count,
      count(*) filter (where card.rarity = 'silver')::integer as silver_count,
      count(*) filter (where card.rarity = 'gold')::integer as gold_count,
      count(*) filter (where card.rarity = 'holographic')::integer as holographic_count
    from public.cyclo_stickers_card_inventory inventory
    join public.cyclo_stickers_cards card
      on card.edition_id = inventory.edition_id and card.card_number = inventory.card_number
    join public.sporting_directors director on director.id = inventory.sporting_director_id
    where inventory.edition_id = v_edition.edition_id and inventory.pasted
      and director.status = 'active' and director.auth_user_id is not null
      and not exists (
        select 1 from public.alpha_bot_managers bot where bot.sporting_director_id = director.id
      )
    group by director.id, director.display_name
  ), ranked as (
    select score.*,
      row_number() over (order by pasted_count desc, holographic_count desc,
        gold_count desc, silver_count desc, display_name, sporting_director_id)::integer as rank
    from scores score
  ), candidates as materialized (
    select ranked.*, club.team_id, club.team_name,
      jsonb_build_object(
        'detail', format('Album S%s · %s/%s vignettes · %s %%', v_edition.source_season,
          pasted_count, v_edition.total_cards,
          replace(round(100.0 * pasted_count / v_edition.total_cards, 2)::text, '.', ',')),
        'album', jsonb_build_object(
          'editionId', v_edition.edition_id,
          'sourceSeasonId', v_edition.source_season_id,
          'sourceSeason', v_edition.source_season,
          'collectionSeasonId', p_season_id,
          'collectionSeason', v_edition.collection_season,
          'pastedCount', pasted_count,
          'totalCards', v_edition.total_cards,
          'completionPercent', round(100.0 * pasted_count / v_edition.total_cards, 2),
          'rarityCounts', jsonb_build_object('bronze', bronze_count, 'silver', silver_count,
            'gold', gold_count, 'holographic', holographic_count)
        )
      ) as metadata
    from ranked
    -- This personal distinction remains available to a human without a club.
    -- Attach at most one eligible club using the existing season-bounded DS
    -- lookup, rather than today's team or a withdrawn season entry.
    left join lateral (
      select team.team_id, team.display_name as team_name
      from public.team_seasons team
      join lateral private.season_award_team_director(team.team_id, p_season_id) manager on true
      where team.season_id = p_season_id and team.status <> 'withdrawn'
        and manager.sporting_director_id = ranked.sporting_director_id
      order by team.team_id
      limit 1
    ) club on true
    where ranked.rank <= 3
  ), podium as (
    select jsonb_agg(jsonb_build_object(
      'rank', rank, 'recipientName', display_name,
      'statValue', pasted_count, 'statLabel', 'vignettes collées'
    ) || metadata order by rank) as places
    from candidates where rank between 2 and 3
  )
  insert into public.season_awards (
    season_id, award_key, title, description, recipient_type,
    sporting_director_id, team_id, recipient_name, team_name,
    stat_value, stat_label, metadata
  )
  select p_season_id, 'sticker_collector', 'Le Collectionneur',
    'Le DS qui a le mieux complété l’album de Cyclo-Stickers consacré à la saison précédente.',
    'director', winner.sporting_director_id, winner.team_id, winner.display_name, winner.team_name,
    winner.pasted_count, 'vignettes collées',
    winner.metadata || jsonb_build_object(
      'tieBreak', 'pasted_count_desc,holographic_count_desc,gold_count_desc,silver_count_desc,director_display_name_asc,director_id_asc'
    ) || case when podium.places is not null then jsonb_build_object('podium', podium.places)
      else '{}'::jsonb end
  from candidates winner cross join podium
  where winner.rank = 1
  on conflict (season_id, award_key) do nothing;
  get diagnostics v_created = row_count;
  return v_created;
end;
$$;

revoke all on function private.create_season_sticker_collector_award(uuid)
  from public, anon, authenticated, service_role;

do $patch$
declare
  v_definition text := replace(pg_get_functiondef('private.create_season_awards_for_season(uuid)'::regprocedure), E'\r\n', E'\n');
  v_anchor constant text := '  v_created := private.create_season_awards_before_season_five_distinctions(p_season_id);';
begin
  if (length(v_definition) - length(replace(v_definition, v_anchor, ''))) / length(v_anchor) <> 1 then
    raise exception 'Unexpected season-award finalization anchor; review required.';
  end if;
  execute replace(v_definition, v_anchor,
    '  v_new_awards := v_new_awards + private.create_season_sticker_collector_award(p_season_id);'
      || E'\n' || v_anchor);
end;
$patch$;

-- The season-length guard reads game_year from this record. Capture that field
-- without changing the existing J28/J35 readiness, finalization or ACL rules.
do $gala_patch$
declare
  v_definition text := replace(pg_get_functiondef('public.prepare_cyclogazette_season_gala(uuid)'::regprocedure), E'\r\n', E'\n');
  v_anchor constant text := '  select status,current_day_number into v_season from public.seasons where id = p_season_id;';
begin
  if (length(v_definition) - length(replace(v_definition, v_anchor, ''))) / length(v_anchor) <> 1 then
    raise exception 'Unexpected season-gala season selection; review required.';
  end if;
  execute replace(v_definition, v_anchor,
    '  select game_year,status,current_day_number into v_season from public.seasons where id = p_season_id;');
end;
$gala_patch$;

comment on function private.create_season_sticker_collector_award(uuid) is
  'Annual S6+ human director distinction for pasted stickers in the public enabled album collected during the award season and depicting the previous completed season. One deterministic winner and immutable podium; no historical backfill.';

notify pgrst, 'reload schema';
commit;
