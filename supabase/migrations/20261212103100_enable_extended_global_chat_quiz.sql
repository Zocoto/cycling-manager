begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Apply once the chat can render the new text questions. Quarter-hour ticks
-- starting at 08:00 UTC cover 10:00 Paris in both summer and winter.
select cron.schedule(
  'global-chat-quiz-tick', '0,15,30,45 8-21 * * *',
  $job$select public.process_global_chat_quiz();$job$
);

update private.global_chat_quiz_settings set extended_questions_enabled = true where singleton;

commit;
