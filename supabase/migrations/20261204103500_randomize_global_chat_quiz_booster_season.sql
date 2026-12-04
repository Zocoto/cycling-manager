begin;
set local lock_timeout = '500ms';
set local statement_timeout = '8s';

create or replace function private.score_global_chat_quiz_message()
returns trigger
language plpgsql security definer
set search_path = ''
set lock_timeout = '250ms'
as $$
declare
  v_round private.global_chat_quiz_rounds%rowtype;
  v_answer text;
  v_director record;
  v_reward_collection_id uuid;
begin
  -- The common path is one lookup on the singleton partial open index.
  select round.* into v_round
  from public.global_chat_quiz_events event
  join private.global_chat_quiz_rounds round on round.id = event.id
  where event.status = 'open'
    and event.starts_at <= new.created_at
    and event.ends_at > clock_timestamp();
  if not found or char_length(new.message) > 160 then
    return null;
  end if;

  v_answer := private.global_chat_quiz_name_key(new.message);
  if v_answer not in (v_round.answer_key, v_round.reverse_answer_key) then
    return null;
  end if;

  -- The enclosing chat RPC adds these fields after inserting the base row.
  -- A deferred trigger sees that final row without changing chat writes.
  if not exists (
    select 1 from public.global_chat_messages message
    where message.id = new.id and message.message = new.message
      and message.source_race_edition_id is null and message.source_stage_id is null
      and message.image_path is null and message.gif_attachment is null
  ) then
    return null;
  end if;

  select director.id, director.username, director.display_name into v_director
  from public.sporting_directors director
  where director.id = new.sporting_director_id and director.auth_user_id = (select auth.uid())
    and director.status = 'active'
    and not exists (
      select 1 from public.alpha_bot_managers bot where bot.sporting_director_id = director.id
    );
  if not found then
    return null;
  end if;

  -- Only correct eligible answers take locks. The exception block rolls
  -- back the quiz work if the reward fails, while preserving the chat post.
  perform 1 from private.global_chat_quiz_settings where singleton and enabled for share nowait;
  if not found then
    return null;
  end if;

  -- A round's prepared collection is only its publication prerequisite.
  -- Draw the prize from the S4/S5 albums that players can open at settlement.
  select collection.id into v_reward_collection_id
  from public.cyclo_stickers_editions album
  join public.seasons source on source.id = album.source_season_id
  join public.seasons collection on collection.id = album.collection_season_id
    and collection.game_year = source.game_year + 1
  where source.game_year in (4, 5)
    and source.status = 'completed'
    and album.configuration ->> 'enabled' = 'true'
    and album.configuration ->> 'publicApproved' = 'true'
    and exists (
      select 1 from public.seasons active
      where active.status = 'active' and active.game_year >= collection.game_year
    )
  order by random()
  limit 1
  for share of album, collection nowait;
  if not found then
    return null;
  end if;

  update public.global_chat_quiz_events
  set status = 'won', answer_name = v_round.answer_name, answer_rider_id = v_round.rider_id,
    winner_name = v_director.display_name, winner_username = v_director.username,
    winner_sporting_director_id = v_director.id, winning_message_id = new.id
  where id = v_round.id and status = 'open' and ends_at > clock_timestamp();
  if not found then
    return null;
  end if;

  insert into public.cyclo_stickers_boosters (
    sporting_director_id, collection_season_id, acquisition_source, source_reference, awarded_on
  )
  values (v_director.id, v_reward_collection_id, 'global_chat_quiz', v_round.id::text, v_round.paris_day);
  return null;
exception when others then
  raise warning 'Global chat quiz settlement failed for round % (SQLSTATE %)', v_round.id, sqlstate;
  return null;
end;
$$;

commit;
