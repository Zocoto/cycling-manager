begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';
set local application_name = 'cyclostratege-gala-six-portrait-awards';

-- Preserve the existing portrait scheme and permit a single optional Gala frame.
do $portrait_format$
declare definition text; revised text;
begin
  select pg_get_constraintdef(oid) into strict definition
  from pg_constraint where conrelid = 'public.sporting_directors'::regclass
    and conname = 'sporting_directors_avatar_key_check';
  revised := replace(definition, '{14}$', '{14}(\.gala-lights)?$');
  if revised = definition then raise exception 'Unexpected avatar key format'; end if;
  alter table public.sporting_directors drop constraint sporting_directors_avatar_key_check;
  execute 'alter table public.sporting_directors add constraint sporting_directors_avatar_key_check ' || revised || ' not valid';
end;
$portrait_format$;

create function private.validate_gala_six_avatar_distinctions()
returns trigger language plpgsql security definer set search_path = '' as $$
declare portrait text := split_part(new.avatar_key, '~halloween~', 1);
begin
  if portrait not like 'director_custom_v1:%' then return new; end if;
  if split_part(portrait, '.', 14) = 'gala-micro-mc' and not exists (
    select 1 from public.sporting_director_trophies trophy
    where trophy.sporting_director_id = new.id and trophy.claimed_at is not null
      and trophy.trophy_key = 'gala_s6_micro_mc'
  ) then raise exception 'Le Micro du MC ne vous a pas été attribué.';
  end if;
  if split_part(portrait, '.', 16) = 'gala-lights' and not exists (
    select 1 from public.sporting_director_trophies trophy
    where trophy.sporting_director_id = new.id and trophy.claimed_at is not null
      and trophy.trophy_key in ('gala_s6_pt_zoncolan_gold','gala_s6_pt_liege_gold','gala_s6_pt_hamburg_gold',
        'gala_s6_ct_alpe_gold','gala_s6_ct_fleche_gold','gala_s6_ct_flanders_gold')
  ) then raise exception 'Le cadre Maître des Lumières ne vous a pas été attribué.';
  end if;
  return new;
end;
$$;
revoke all on function private.validate_gala_six_avatar_distinctions() from public, anon, authenticated;
create trigger validate_gala_six_avatar_distinctions before insert or update of avatar_key
on public.sporting_directors for each row execute function private.validate_gala_six_avatar_distinctions();

-- Gala awards are announced in the consolidated results message.
do $gala_mail$
declare
  definition text := pg_get_functiondef('private.notify_sporting_director_trophy()'::regprocedure);
  anchor constant text := '  if new.claimed_at is null then';
begin
  if length(definition) - length(replace(definition, anchor, '')) <> length(anchor) then
    raise exception 'Unexpected trophy notification definition';
  end if;
  execute replace(definition, anchor, $skip$  if new.trophy_key = 'gala_s6_micro_mc' or
    new.trophy_key ~ '^gala_s6_(pt_(zoncolan|liege|hamburg)|ct_(alpe|fleche|flanders))_(gold|silver|bronze)$' then
    return new;
  end if;

$skip$ || anchor);
end;
$gala_mail$;

commit;
