begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

alter table private.global_chat_quiz_settings
  add column extended_questions_enabled boolean not null default false;

alter table private.global_chat_quiz_rounds
  add column question_kind text not null default 'portrait',
  add column question_subject text,
  add column question_season integer,
  add column question_key text,
  alter column age drop not null,
  drop constraint global_chat_quiz_rounds_daily_slot_check,
  add constraint global_chat_quiz_rounds_daily_slot_check check (daily_slot between 1 and 4),
  add constraint global_chat_quiz_rounds_question_check check (
    (question_kind = 'portrait' and age is not null and question_subject is null
      and question_season is null and question_key is null)
    or (question_kind in ('race_winner', 'award_winner') and age is null
      and avatar_profile_key is null and avatar_seed is null and not portrait_ready
      and question_subject is not null and btrim(question_subject) <> ''
      and question_season is not null and question_season > 0 and question_key is not null)
  );

alter table public.global_chat_quiz_events
  add column question_kind text not null default 'portrait',
  add column question_subject text,
  add column question_season integer,
  alter column portrait_path drop not null,
  add constraint global_chat_quiz_events_question_check check (
    (question_kind = 'portrait' and portrait_path is not null and question_subject is null and question_season is null)
    or (question_kind in ('race_winner', 'award_winner') and portrait_path is null
      and question_subject is not null and btrim(question_subject) <> ''
      and question_season is not null and question_season > 0)
  );

create function private.draw_global_chat_quiz_fact(p_kind text, p_day date, p_game_year integer)
returns table (
  question_key text, question_subject text, question_season integer,
  rider_id uuid, answer_name text, answer_key text, reverse_answer_key text
)
language sql volatile
set search_path = ''
as $$
  with facts as materialized (
    select 'race:' || edition.id::text as question_key, btrim(edition.display_name) as question_subject,
      season.game_year::integer as question_season, rider.id as rider_id,
      btrim(rider.first_name) || ' ' || btrim(rider.last_name) as answer_name,
      private.global_chat_quiz_name_key(rider.last_name || ' ' || rider.first_name) as reverse_answer_key,
      case when race.is_grand_tour or race.is_monument then 0
        when category.code in ('elite', 'world') then 1 else 2 end as priority
    from public.seasons season
    join public.race_editions edition on edition.season_id = season.id and edition.status = 'completed'
    join public.races race on race.id = edition.race_id
    join public.race_categories category on category.id = edition.race_category_id
    join public.race_results result on result.race_edition_id = edition.id
      and result.final_rank = 1 and result.status = 'classified'
    join public.race_rosters roster on roster.id = result.race_roster_id
    join public.riders rider on rider.id = roster.rider_id
    where p_kind = 'race_winner' and season.game_year between greatest(1, p_game_year - 5) and p_game_year
      and season.status in ('active', 'completed')
      and not (race.race_format = 'one_day' and exists (
        select 1 from public.stages stage
        where stage.race_edition_id = edition.id and stage.stage_type = 'team_time_trial'
      ))

    union all

    select 'award:' || award.id::text, btrim(award.title), season.game_year::integer, rider.id,
      btrim(award.recipient_name),
      case when private.global_chat_quiz_name_key(award.recipient_name)
        = private.global_chat_quiz_name_key(rider.first_name || ' ' || rider.last_name)
        then private.global_chat_quiz_name_key(rider.last_name || ' ' || rider.first_name)
        else private.global_chat_quiz_name_key(rider.first_name || ' ' || rider.last_name) end,
      0
    from public.seasons season
    join public.season_awards award on award.season_id = season.id and award.recipient_type = 'rider'
    join public.riders rider on rider.id = award.rider_id
    where p_kind = 'award_winner'
      and season.game_year between greatest(1, p_game_year - 5) and p_game_year - 1
      and season.status = 'completed'
  ), unique_prompts as (
    select fact.*, count(*) over (partition by question_season,
      private.global_chat_quiz_name_key(question_subject)) as prompt_count
    from facts fact
    where fact.question_subject <> '' and fact.answer_name <> ''
  ), recent_questions as materialized (
    select round.rider_id, round.question_key, round.paris_day
    from private.global_chat_quiz_rounds round where round.paris_day between p_day - 14 and p_day
  )
  select fact.question_key, fact.question_subject, fact.question_season,
    fact.rider_id, fact.answer_name, private.global_chat_quiz_name_key(fact.answer_name), fact.reverse_answer_key
  from unique_prompts fact
  where fact.prompt_count = 1 and not exists (
    select 1 from recent_questions recent where recent.paris_day = p_day
      and (recent.rider_id = fact.rider_id or recent.question_key = fact.question_key)
  )
  order by exists (select 1 from recent_questions recent where recent.question_key = fact.question_key),
    exists (select 1 from recent_questions recent where recent.rider_id = fact.rider_id),
    fact.priority, random()
  limit 1;
$$;

revoke all on function private.draw_global_chat_quiz_fact(text,date,integer) from public, anon, authenticated, service_role;

create or replace function public.prepare_global_chat_quiz_round(p_day date default null)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_today date := (clock_timestamp() at time zone 'Europe/Paris')::date;
  v_day date := coalesce(p_day, v_today);
  v_now timestamptz;
  v_extended boolean;
  v_active_season uuid;
  v_game_year integer;
  v_collection uuid;
  v_round private.global_chat_quiz_rounds%rowtype;
  v_slots smallint[];
  v_starts timestamptz[];
  v_portrait_slots smallint[] := '{}';
  v_portrait_starts timestamptz[] := '{}';
  v_window record;
  v_fact record;
  v_kind text;
begin
  if v_day <> v_today then return null; end if;
  select extended_questions_enabled into v_extended
  from private.global_chat_quiz_settings where singleton and enabled;
  if not found then return null; end if;

  perform pg_advisory_xact_lock(hashtextextended('global-chat-quiz:' || v_day::text, 0));
  v_now := clock_timestamp();

  -- Keep the original three slot IDs stable for previously prepared rounds.
  select array_agg(bounds.slot order by draw.starts_at), array_agg(draw.starts_at order by draw.starts_at)
  into v_slots, v_starts
  from (values
    (4::smallint, time '10:00', time '12:00'),
    (1::smallint, time '12:00', time '15:00'),
    (2::smallint, time '15:00', time '18:00'),
    (3::smallint, time '18:00', time '22:00')
  ) as bounds(slot, opens_at, closes_at)
  cross join lateral (
    select quarter.local_start at time zone 'Europe/Paris' as starts_at
    from generate_series(v_day + bounds.opens_at, v_day + bounds.closes_at - interval '30 minutes',
      interval '15 minutes') as quarter(local_start)
    where quarter.local_start at time zone 'Europe/Paris' > v_now + interval '1 minute'
      and not exists (
        select 1 from private.global_chat_quiz_rounds round
        where round.paris_day = v_day
          and round.starts_at < (quarter.local_start at time zone 'Europe/Paris') + interval '30 minutes'
          and round.ends_at > quarter.local_start at time zone 'Europe/Paris'
      )
    order by random() limit 1
  ) as draw
  where (bounds.slot <> 4 or v_extended) and not exists (
    select 1 from private.global_chat_quiz_rounds round
    where round.paris_day = v_day
      and coalesce(round.daily_slot, case
        when (round.starts_at at time zone 'Europe/Paris')::time < time '12:00' then 4
        when (round.starts_at at time zone 'Europe/Paris')::time < time '15:00' then 1
        when (round.starts_at at time zone 'Europe/Paris')::time < time '18:00' then 2
        else 3
      end) = bounds.slot
  );

  if cardinality(v_slots) > 0 then
    select id, game_year into v_active_season, v_game_year
    from public.seasons where status = 'active' order by game_year desc limit 1;
    if not found then return null; end if;

    select collection.id into v_collection
    from public.seasons collection
    join public.cyclo_stickers_editions album on album.collection_season_id = collection.id
    join public.seasons source on source.id = album.source_season_id
    where collection.game_year <= v_game_year and source.status = 'completed'
      and source.game_year = collection.game_year - 1
      and album.configuration ->> 'enabled' = 'true'
      and album.configuration ->> 'publicApproved' = 'true'
    order by collection.game_year desc limit 1;
    if not found then return null; end if;

    -- Alternate the two text formats between the morning and afternoon.
    -- Reserve their answers first so the portrait draw can avoid the same riders.
    for v_window in select * from unnest(v_slots, v_starts) as planned(slot, starts_at) loop
      if v_extended and v_window.slot in (4, 2) then
        v_kind := case when mod(v_day - date '2000-01-01', 2) = case when v_window.slot = 4 then 0 else 1 end
          then 'race_winner' else 'award_winner' end;
        select * into v_fact from private.draw_global_chat_quiz_fact(v_kind, v_day, v_game_year);
        if not found then
          v_kind := case when v_kind = 'race_winner' then 'award_winner' else 'race_winner' end;
          select * into v_fact from private.draw_global_chat_quiz_fact(v_kind, v_day, v_game_year);
        end if;
        if found then
          insert into private.global_chat_quiz_rounds (
            paris_day, daily_slot, starts_at, ends_at, collection_season_id, rider_id,
            answer_name, answer_key, reverse_answer_key, question_kind, question_subject,
            question_season, question_key
          ) values (
            v_day, v_window.slot, v_window.starts_at, v_window.starts_at + interval '30 minutes',
            v_collection, v_fact.rider_id, v_fact.answer_name, v_fact.answer_key, v_fact.reverse_answer_key,
            v_kind, v_fact.question_subject, v_fact.question_season, v_fact.question_key
          );
          continue;
        end if;
      end if;
      v_portrait_slots := array_append(v_portrait_slots, v_window.slot);
      v_portrait_starts := array_append(v_portrait_starts, v_window.starts_at);
    end loop;

    if cardinality(v_portrait_slots) > 0 then
      with candidates as materialized (
        select rider.id, rider.avatar_profile_key, rider.avatar_seed, rating.age,
          btrim(rider.first_name) || ' ' || btrim(rider.last_name) as answer_name,
          private.global_chat_quiz_name_key(rider.first_name || ' ' || rider.last_name) as answer_key,
          private.global_chat_quiz_name_key(rider.last_name || ' ' || rider.first_name) as reverse_answer_key
        from public.rider_season_ratings rating
        join public.riders rider on rider.id = rating.rider_id and rider.status = 'active'
        join public.rider_contracts contract on contract.rider_id = rider.id and contract.status = 'active'
        join public.teams team on team.id = contract.team_id and team.status = 'active'
        where rating.season_id = v_active_season
      ), ambiguous_names as (
        select alias.name
        from candidates candidate
        cross join lateral (select candidate.answer_key as name union select candidate.reverse_answer_key) alias
        group by alias.name having count(*) > 1
      ), recent_riders as materialized (
        select rider_id, paris_day from private.global_chat_quiz_rounds where paris_day between v_day - 14 and v_day
      ), drawn_riders as (
        select candidate.* from candidates candidate
        where not exists (select 1 from ambiguous_names where name in (candidate.answer_key, candidate.reverse_answer_key))
          and not exists (
            select 1 from recent_riders recent where recent.rider_id = candidate.id and recent.paris_day = v_day
          )
        order by exists (select 1 from recent_riders where rider_id = candidate.id), random()
        limit cardinality(v_portrait_slots)
      ), numbered_riders as (
        select rider.*, row_number() over () as position from drawn_riders rider
      )
      insert into private.global_chat_quiz_rounds (
        paris_day, daily_slot, starts_at, ends_at, collection_season_id, rider_id,
        avatar_profile_key, avatar_seed, age, answer_name, answer_key, reverse_answer_key
      )
      select v_day, planned.slot, planned.starts_at, planned.starts_at + interval '30 minutes',
        v_collection, rider.id, rider.avatar_profile_key, rider.avatar_seed, rider.age,
        rider.answer_name, rider.answer_key, rider.reverse_answer_key
      from unnest(v_portrait_slots, v_portrait_starts) with ordinality as planned(slot, starts_at, position)
      join numbered_riders rider on rider.position = planned.position;
    end if;
  end if;

  select * into v_round from private.global_chat_quiz_rounds
  where paris_day = v_day and question_kind = 'portrait' and not portrait_ready and starts_at > clock_timestamp()
  order by starts_at limit 1;
  if not found then return null; end if;

  return jsonb_build_object(
    'id', v_round.id, 'startsAt', v_round.starts_at, 'endsAt', v_round.ends_at,
    'riderId', v_round.rider_id, 'avatarProfileKey', v_round.avatar_profile_key,
    'avatarSeed', v_round.avatar_seed::text, 'age', v_round.age, 'portraitReady', v_round.portrait_ready
  );
end;
$$;

create or replace function public.complete_global_chat_quiz_portrait(p_round_id uuid, p_portrait_path text)
returns boolean
language sql security definer
set search_path = ''
as $$
  with updated as (
    update private.global_chat_quiz_rounds
    set portrait_ready = true
    where id = p_round_id and p_portrait_path = id::text || '.webp'
      and question_kind = 'portrait'
      and ends_at > clock_timestamp()
      and not portrait_ready
      and exists (
        select 1 from storage.objects
        where bucket_id = 'global-chat-quiz-portraits' and name = p_portrait_path
      )
    returning id
  )
  select exists (select 1 from updated) or exists (
    select 1 from private.global_chat_quiz_rounds
    where id = p_round_id and p_portrait_path = id::text || '.webp'
      and question_kind = 'portrait'
      and ends_at > clock_timestamp() and portrait_ready
  );
$$;

create or replace function public.process_global_chat_quiz()
returns void
language plpgsql security definer
set search_path = ''
set lock_timeout = '500ms'
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_enabled boolean;
  v_extended boolean;
begin
  select enabled, extended_questions_enabled into v_enabled, v_extended
  from private.global_chat_quiz_settings where singleton for share;

  update public.global_chat_quiz_events event
  set status = 'expired', answer_name = round.answer_name, answer_rider_id = round.rider_id
  from private.global_chat_quiz_rounds round
  where event.status = 'open' and round.id = event.id
    and (event.ends_at <= v_now or not v_enabled);

  if not v_enabled then return; end if;

  insert into public.global_chat_quiz_events (
    id, starts_at, ends_at, portrait_path, question_kind, question_subject, question_season
  )
  select round.id, round.starts_at, round.ends_at,
    case when round.question_kind = 'portrait' then round.id::text || '.webp' end,
    round.question_kind, round.question_subject, round.question_season
  from private.global_chat_quiz_rounds round
  join public.seasons collection on collection.id = round.collection_season_id
  join public.cyclo_stickers_editions album on album.collection_season_id = collection.id
  where round.paris_day = (v_now at time zone 'Europe/Paris')::date
    and (round.daily_slot is distinct from 4 or v_extended)
    and case when round.question_kind = 'portrait' then round.portrait_ready else v_extended end
    and round.starts_at <= v_now and round.ends_at > v_now
    and exists (
      select 1 from public.seasons active where active.status = 'active' and active.game_year >= collection.game_year
    )
    and album.configuration ->> 'enabled' = 'true'
    and album.configuration ->> 'publicApproved' = 'true'
  on conflict do nothing;
end;
$$;

create or replace function public.get_global_chat_quiz()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', event.id,
    'startsAt', event.starts_at,
    'endsAt', event.ends_at,
    'portraitPath', event.portrait_path,
    'questionKind', event.question_kind,
    'questionSubject', event.question_subject,
    'questionSeason', event.question_season,
    'status', event.status,
    'answerName', event.answer_name,
    'answerRiderId', event.answer_rider_id,
    'winnerName', event.winner_name,
    'winnerUsername', event.winner_username,
    'winnerSportingDirectorId', event.winner_sporting_director_id,
    'winningMessageId', event.winning_message_id,
    'notificationAt', coalesce(event.notification_at, event.starts_at)
  )
  from public.global_chat_quiz_events event
  where event.starts_at <= now()
    and event.ends_at > now() - interval '15 minutes'
    and (select auth.uid()) is not null
    and (select enabled from private.global_chat_quiz_settings where singleton)
  order by event.ends_at desc limit 1;
$$;

create function public.get_global_chat_quiz_history_v2(p_from timestamptz default null, p_before timestamptz default null)
returns table (
  id uuid, starts_at timestamptz, ends_at timestamptz, portrait_path text, status text,
  answer_name text, answer_rider_id uuid, winner_username text, winner_sporting_director_id uuid,
  question_kind text, question_subject text, question_season integer
)
language sql stable security definer
set search_path = ''
as $$
  select history.*, event.question_kind, event.question_subject, event.question_season
  from public.get_global_chat_quiz_history(p_from, p_before) as history
  join public.global_chat_quiz_events event on event.id = history.id
  order by history.starts_at desc, history.id desc;
$$;

revoke all on function public.get_global_chat_quiz_history_v2(timestamptz,timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.get_global_chat_quiz_history_v2(timestamptz,timestamptz) to authenticated;

notify pgrst, 'reload schema';
commit;
