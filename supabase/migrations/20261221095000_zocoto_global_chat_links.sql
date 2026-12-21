begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Keep the existing trigger, its privileges and the separate private-message policy.
do $guard$
begin
  if (select md5(replace(p.prosrc, chr(13), ''))
      from pg_catalog.pg_proc as p
      where p.oid = 'public.validate_global_chat_message_links()'::regprocedure)
      is distinct from 'f471fe7623de10fe12b378b01f30b861' then
    raise exception 'Unexpected global chat link policy. Review before replacing it.';
  end if;
end;
$guard$;

create or replace function public.validate_global_chat_message_links()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_without_allowed_links text;
begin
  v_without_allowed_links := regexp_replace(
    new.message,
    '((https://(www\.)?|www\.)?cyclostratege\.fr)?/jeu/((equipes|coureurs)/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|directeurs-sportifs/[^[:space:]<]+|centre-de-formation/development/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})([^[:space:]<]*)?',
    ' ',
    'gi'
  );

  if v_without_allowed_links ~* '(https?://|www\.)'
    or v_without_allowed_links ~* '(^|[[:space:]<(])([[:alnum:]-]+\.)+[[:alpha:]]{2,}(/[^[:space:]<]*)?'
  then
    -- General and race-linked posts share this feed. Check the actual session
    -- and author only for external links, never trusting the displayed name.
    if tg_table_schema = 'public' and tg_table_name = 'global_chat_messages'
       and new.sporting_director_id = '3161715a-ad6a-4335-b820-45fc1969a849'::uuid
       and public.get_current_user_game_role() = 'owner'
       and exists (
         select 1
         from public.sporting_directors as director
         where director.id = new.sporting_director_id
           and director.auth_user_id = auth.uid()
           and director.status = 'active'
       )
    then
      return new;
    end if;

    raise exception
      'Seuls les liens Cyclo Stratège vers une fiche coureur, junior, équipe ou DS sont autorisés.';
  end if;

  return new;
end;
$$;

commit;
