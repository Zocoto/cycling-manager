begin;
set local application_name='cyclostratege-gala-s5-capacity-20261202';
set local lock_timeout='1s';
set local statement_timeout='10s';

-- Protect the table, including an older save RPC already executing when this
-- migration is installed. No existing entry, admission or lineup is rewritten.
create or replace function private.guard_season_five_gala_program_capacity()
returns trigger
language plpgsql volatile security definer set search_path=''
set lock_timeout='1s' set statement_timeout='5s'
as $$
declare
  v_edition public.season_gala_editions%rowtype;
  v_status text;
  v_now timestamptz;
  v_count bigint;
begin
  -- Updating a registered team's composition must remain possible at capacity.
  if tg_op='UPDATE' and new.edition_id=old.edition_id and new.program=old.program then
    return new;
  end if;
  if not exists (
    select 1 from public.season_gala_editions edition
    join public.seasons season on season.id=edition.source_season_id
    where edition.id=new.edition_id and season.game_year=5 and edition.target_game_year=6
  ) then
    return new;
  end if;

  -- Under READ COMMITTED each VOLATILE function query obtains a fresh snapshot.
  -- A fixed transaction snapshot could miss the preceding admission's commit.
  if current_setting('transaction_isolation') not in ('read committed','read uncommitted') then
    raise exception using errcode='40001',
      message='Réessayez cette inscription dans une nouvelle transaction READ COMMITTED.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(
    'season-gala-s5-capacity:'||new.edition_id::text||':'||new.program,0));

  -- This query and the count intentionally follow the lock in separate SQL
  -- statements. Waiting cannot extend the registration window or hide a commit.
  select edition.* into v_edition
  from public.season_gala_editions edition
  join public.seasons season on season.id=edition.source_season_id
  where edition.id=new.edition_id and season.game_year=5 and edition.target_game_year=6;
  select status into v_status from public.seasons where id=v_edition.source_season_id;
  v_now:=clock_timestamp();
  if v_edition.id is null or v_edition.status<>'open' or v_status not in ('active','completed')
    or v_now<v_edition.registration_opens_at or v_now>=v_edition.registration_closes_at then
    raise exception 'Les inscriptions du gala sont closes.';
  end if;
  select count(*) into v_count from public.season_gala_entries entry
  where entry.edition_id=new.edition_id and entry.program=new.program;
  if v_count>=22 then
    raise exception 'Cette catégorie du gala est complète (22 équipes maximum).';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_season_five_gala_program_capacity()
  from public,anon,authenticated,service_role;
comment on function private.guard_season_five_gala_program_capacity() is
  'S5 to S6 gala only: serialize new admissions per edition and category, cap at 22 teams, recheck deadline after waiting, preserve existing entries and same-category edits.';

drop trigger if exists season_five_gala_program_capacity on public.season_gala_entries;
create trigger season_five_gala_program_capacity
before insert or update of edition_id,program on public.season_gala_entries
for each row execute function private.guard_season_five_gala_program_capacity();

-- Extend the current context without replacing its ownership, source-S5 roster,
-- deadline, identity, selection or per-course count logic.
do $migration$
declare
  v_definition text;
  v_marker text := '    ''courseCounts'',coalesce(';
  v_replacement text;
  v_count integer;
begin
  select pg_get_functiondef('public.get_current_season_five_gala_context()'::regprocedure)
    into v_definition;
  if position('''programCapacity''' in v_definition)=0 then
    v_count:=(length(v_definition)-length(replace(v_definition,v_marker,'')))/length(v_marker);
    if v_count<>1 then raise exception 'Le contexte du gala S5 est inattendu : capacité non ajoutée.'; end if;
    v_replacement:=E'    ''programCapacity'',(select jsonb_build_object(''limit'',22,''counts'',jsonb_build_object(\n'
      ||E'      ''pro-tour'',count(*) filter (where entry.program=''pro-tour''),\n'
      ||E'      ''continental'',count(*) filter (where entry.program=''continental'')))\n'
      ||E'      from public.season_gala_entries entry where entry.edition_id=v_edition.id),\n'
      ||v_marker;
    execute replace(v_definition,v_marker,v_replacement);
  end if;
end;
$migration$;

notify pgrst,'reload schema';
commit;
