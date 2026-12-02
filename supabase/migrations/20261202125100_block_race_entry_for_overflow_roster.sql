begin;
set local lock_timeout = '1s';
set local statement_timeout = '5s';

create function private.assert_team_race_entry_roster_capacity(
  p_team_season_id uuid, p_race_edition_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_team_id uuid;
  v_active_season_id uuid;
begin
  if p_team_season_id is null or auth.uid() is null or auth.role() = 'service_role' then
    return;
  end if;

  select context.team_id, context.season_id
  into v_team_id, v_active_season_id
  from private.get_current_team_roster_arbitration_context() as context
  join public.team_seasons as team_season
    on team_season.id = p_team_season_id and team_season.team_id = context.team_id
  join public.race_editions as edition
    on edition.id = p_race_edition_id and edition.season_id = team_season.season_id
  join public.races as race on race.id = edition.race_id and race.competition_type = 'standard'
  join public.seasons as edition_season on edition_season.id = edition.season_id
  join public.seasons as active_season on active_season.id = context.season_id
  where edition_season.status in ('active', 'planned')
    and edition_season.game_year >= active_season.game_year
    and edition.status in ('planned', 'registration_open', 'registration_closed');

  if v_team_id is null then
    return;
  end if;

  -- Contract mutations take this lock first. Race registration may already
  -- hold edition and rider locks, so fail fast instead of waiting in a cycle.
  if not pg_catalog.pg_try_advisory_xact_lock(
    pg_catalog.hashtextextended('team-roster:' || v_team_id::text, 0)
  ) then
    raise exception using
      errcode = '55P03',
      message = 'Un mouvement d’effectif est déjà en cours. Réessayez dans quelques secondes.';
  end if;

  if private.get_team_actual_roster_overflow(v_team_id, v_active_season_id) > 0 then
    raise exception using
      errcode = 'CR001',
      message = 'Votre effectif professionnel dépasse sa capacité. Libérez des places avant d’inscrire des coureurs à une course.';
  end if;
end;
$function$;

create function private.guard_team_race_registration_overflow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.status not in ('pending', 'accepted') then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if old.status in ('pending', 'accepted')
      and (old.team_season_id, old.race_edition_id)
        is not distinct from (new.team_season_id, new.race_edition_id) then
      return new;
    end if;
  end if;
  perform private.assert_team_race_entry_roster_capacity(new.team_season_id, new.race_edition_id);
  return new;
end;
$function$;

create function private.guard_team_race_roster_overflow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_registration record;
begin
  if new.status not in ('selected', 'confirmed') then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if old.status in ('selected', 'confirmed')
      and (old.race_registration_id, old.rider_id)
        is not distinct from (new.race_registration_id, new.rider_id) then
      return new;
    end if;
  end if;
  select registration.team_season_id, registration.race_edition_id
  into v_registration
  from public.race_registrations as registration
  where registration.id = new.race_registration_id
    and registration.status in ('pending', 'accepted');
  if found then
    perform private.assert_team_race_entry_roster_capacity(
      v_registration.team_season_id, v_registration.race_edition_id
    );
  end if;
  return new;
end;
$function$;

revoke all on function private.assert_team_race_entry_roster_capacity(uuid, uuid),
  private.guard_team_race_registration_overflow(), private.guard_team_race_roster_overflow()
  from public, anon, authenticated, service_role;

-- Protect the write paths shared by regular entries, wildcard requests and
-- changes to startlists. Existing registrations and withdrawals stay valid.
create trigger guard_team_race_registration_overflow
before insert or update of status, team_season_id, race_edition_id
on public.race_registrations
for each row execute function private.guard_team_race_registration_overflow();

create trigger guard_team_race_roster_overflow
before insert or update of status, race_registration_id, rider_id
on public.race_rosters
for each row execute function private.guard_team_race_roster_overflow();

commit;
