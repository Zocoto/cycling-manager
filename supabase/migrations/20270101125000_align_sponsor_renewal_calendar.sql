begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Season rollover copies events by day number. The opening is tied to the
-- length of the season in which the manager negotiates, not the next one.
create or replace function private.align_sponsor_renewal_calendar_day()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  target_day_id uuid;
begin
  select target_day.id into strict target_day_id
  from public.season_days source_day
  join public.seasons season on season.id = source_day.season_id
  join public.season_days target_day on target_day.season_id = source_day.season_id
    and target_day.day_number = private.game_season_day_count(season.game_year) - 7
  where source_day.id = new.season_day_id;
  new.season_day_id := target_day_id;
  return new;
end;
$$;
revoke all on function private.align_sponsor_renewal_calendar_day() from public, anon, authenticated;

create or replace trigger align_sponsor_renewal_calendar_day
  before insert or update of season_day_id, event_type on public.season_events
  for each row when (new.event_type = 'sponsor_renewal')
  execute function private.align_sponsor_renewal_calendar_day();

-- Only fix active and upcoming calendars. Preserve the existing event, URL
-- and all signed or negotiated agreements.
update public.season_events e
set season_day_id = target_day.id
from public.season_days source_day
join public.seasons season on season.id = source_day.season_id
join public.season_days target_day on target_day.season_id = source_day.season_id
  and target_day.day_number = private.game_season_day_count(season.game_year) - 7
where e.event_type = 'sponsor_renewal' and e.season_day_id = source_day.id
  and season.status in ('active', 'planned') and season.game_year >= 7
  and e.season_day_id <> target_day.id;
commit;
