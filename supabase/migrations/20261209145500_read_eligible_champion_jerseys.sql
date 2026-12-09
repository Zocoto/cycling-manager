begin;
set local lock_timeout = '500ms';
set local statement_timeout = '8s';

-- Authenticated users can already read championship title rows. Resolve
-- current eligibility here so the query needs no client access to riders.
create function public.get_active_rider_championship_jerseys(
  p_rider_ids uuid[],
  p_championship_types text[]
)
returns table (rider_id uuid, country_id uuid, championship_type text)
language sql
stable
security definer
set search_path = ''
as $$
  select title.rider_id, title.country_id, title.championship_type
  from public.rider_national_championship_titles as title
  join public.riders as rider on rider.id = title.rider_id
  left join public.countries as country on country.id = rider.country_id
  where cardinality(p_rider_ids) between 1 and 100
    and cardinality(p_championship_types) between 1 and 16
    and title.rider_id = any (p_rider_ids)
    and title.championship_type = any (p_championship_types)
    and title.relinquished_at is null
    and private.championship_jersey_is_eligible(
      title.championship_type, title.country_id, rider.country_id, country.continent_code
    )
  order by title.rider_id, title.championship_type, title.id;
$$;

revoke all on function public.get_active_rider_championship_jerseys(uuid[], text[])
from public, anon, authenticated;
grant execute on function public.get_active_rider_championship_jerseys(uuid[], text[])
to authenticated, service_role;

commit;
