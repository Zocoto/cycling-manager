begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- A result is still available in the chat history. Only an unanswered round
-- can alert a director, and its badge expires at the close of the question.
create or replace function public.get_current_game_header_indicators_v6()
returns table (
  current_sporting_director_id uuid,
  mailbox_unread_count integer,
  direct_message_unread_count integer,
  has_unread_global_chat boolean,
  has_unread_cyclogazette boolean,
  game_role text,
  collector_album_available boolean,
  collector_album_has_unopened_boosters boolean,
  has_unread_global_chat_quiz boolean,
  global_chat_quiz_unread_until timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  select indicators.current_sporting_director_id,
    indicators.mailbox_unread_count,
    indicators.direct_message_unread_count,
    indicators.has_unread_global_chat,
    indicators.has_unread_cyclogazette,
    indicators.game_role,
    indicators.collector_album_available,
    indicators.collector_album_has_unopened_boosters,
    quiz.unread_until is not null,
    quiz.unread_until
  from public.get_current_game_header_indicators_v5() as indicators
  left join private.global_chat_quiz_read_receipts as receipt
    on receipt.sporting_director_id = indicators.current_sporting_director_id
  left join lateral (
    select event.ends_at as unread_until
    from public.global_chat_quiz_events as event
    where indicators.current_sporting_director_id is not null
      and (select enabled from private.global_chat_quiz_settings where singleton)
      and event.status = 'open'
      and event.starts_at <= now()
      and event.ends_at > now()
      and coalesce(event.notification_at, event.starts_at) > coalesce(receipt.last_read_at, '-infinity'::timestamptz)
  ) as quiz on true;
$$;

commit;
