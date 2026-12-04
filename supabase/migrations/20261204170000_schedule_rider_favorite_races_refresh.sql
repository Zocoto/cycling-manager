begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Favourite races are snapshots of the active season. The rollover may finish
-- after Vercel's daily maintenance, so initialise missing snapshots separately.
-- Keep the existing scoring algorithm and never replace a stored preference.
create or replace function public.refresh_pending_rider_favorite_races(
  p_batch_size integer default 500
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_season_id uuid;
begin
  select season.id into v_season_id
  from public.seasons as season
  where season.status = 'active'
  limit 1;

  -- The indexed existence check avoids rebuilding race options and history
  -- when every eligible rider already has a current-season snapshot.
  if v_season_id is null or not exists (
    select 1
    from public.rider_season_ratings as rating
    join public.riders as rider on rider.id = rating.rider_id
    join public.countries as country on country.id = rider.country_id
    where rating.season_id = v_season_id
      and rider.status <> 'retired'
      and not exists (
        select 1
        from public.rider_favorite_races as favorite
        where favorite.season_id = v_season_id
          and favorite.rider_id = rating.rider_id
      )
  ) then
    return 0;
  end if;

  -- The existing refresh owns its non-blocking advisory lock and only inserts
  -- missing riders. Bound this background worker independently of its callers.
  return public.refresh_due_rider_favorite_races(
    least(greatest(coalesce(p_batch_size, 500), 1), 500)
  );
end;
$$;

revoke all on function public.refresh_pending_rider_favorite_races(integer)
  from public, anon, authenticated;
grant execute on function public.refresh_pending_rider_favorite_races(integer)
  to service_role;

-- Named scheduling updates the existing job on replay. Odd minutes avoid the
-- regular rollover attempts; unfinished batches are retried two minutes later.
-- Set timeouts before SELECT, so pg_cron's statement timer is actually bounded.
select cron.schedule(
  'rider-favorite-races-refresh',
  '1-59/2 * * * *',
  $job$set statement_timeout = '8s'; set lock_timeout = '500ms'; select public.refresh_pending_rider_favorite_races(500);$job$
);

comment on function public.refresh_pending_rider_favorite_races(integer) is
  'Initialise missing active-season race preferences in batches of at most 500, preserving existing snapshots.';

notify pgrst, 'reload schema';
commit;
