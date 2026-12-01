begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Protect new identities and actual name changes without blocking unrelated
-- updates to a legacy identity which the separately reviewed repair will fix.
create function private.is_invalid_generated_person_name(p_value text)
returns boolean language sql immutable parallel safe set search_path = '' as $$
  with normalized as (
    select pg_catalog.lower(pg_catalog.btrim(pg_catalog.regexp_replace(
      normalize(p_value, NFKC),
      U&'[\0009-\000D\0020\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]+',
      ' ', 'g'
    ))) as value
  )
  select value is null or value = '' or value = any(array[
    'unknown', 'undefined', 'null', 'n/a', 'n.a.', 'n.a', 'n-a', 'n_a',
    'inconnu', 'inconnue', 'sans nom', 'no name', 'noname',
    'not available', 'not provided', 'not set', 'anonymous', 'anonyme', 'placeholder'
  ]) from normalized;
$$;

create function private.guard_generated_person_name()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE'
    and new.first_name is not distinct from old.first_name
    and new.last_name is not distinct from old.last_name then
    return new;
  end if;
  if private.is_invalid_generated_person_name(new.first_name)
    or private.is_invalid_generated_person_name(new.last_name) then
    raise exception using errcode = '23514',
      message = 'Le prénom et le nom doivent être renseignés et ne peuvent pas être des valeurs techniques.';
  end if;
  return new;
end;
$$;

create trigger riders_guard_generated_person_name
before insert or update of first_name, last_name on public.riders
for each row execute function private.guard_generated_person_name();

create trigger staff_members_guard_generated_person_name
before insert or update of first_name, last_name on public.staff_members
for each row execute function private.guard_generated_person_name();

create trigger youth_scouting_candidates_guard_generated_person_name
before insert or update of first_name, last_name on public.youth_scouting_candidates
for each row execute function private.guard_generated_person_name();

create trigger youth_academy_riders_guard_generated_person_name
before insert or update of first_name, last_name on public.youth_academy_riders
for each row execute function private.guard_generated_person_name();

revoke all on function private.is_invalid_generated_person_name(text),
  private.guard_generated_person_name() from public, anon, authenticated, service_role;

comment on function private.guard_generated_person_name() is
  'Rejects empty names and exact technical placeholders on insertion or actual name changes; leaves legacy non-name updates unchanged.';

commit;
