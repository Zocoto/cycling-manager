begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';
set local application_name = 'recent-names-install';

-- One bounded read per generation, not one round trip per identity. Balance
-- the three sources so a burst of scouting reports cannot mask the staff.
create or replace function public.get_recent_generated_names(p_country_ids uuid[])
returns table (country_id uuid, first_name text, last_name text)
language sql stable security invoker
set search_path = ''
set statement_timeout = '1200ms'
as $$
  with requested as materialized (
    select distinct id from unnest(p_country_ids[1:24]) ids(id)
    where id is not null
  ), recent as (
    select r.country_id, r.first_name, r.last_name,
      row_number() over (partition by r.country_id order by r.created_at desc, r.id desc) as position
    from public.riders r join requested q on q.id = r.country_id
    union all
    select s.country_id, s.first_name, s.last_name,
      row_number() over (partition by s.country_id order by s.created_at desc, s.id desc)
    from public.staff_members s join requested q on q.id = s.country_id
    union all
    select y.country_id, y.first_name, y.last_name,
      row_number() over (partition by y.country_id order by y.created_at desc, y.id desc)
    from public.youth_scouting_candidates y join requested q on q.id = y.country_id
  )
  select r.country_id, r.first_name, r.last_name from recent r where r.position <= 12;
$$;

revoke all on function public.get_recent_generated_names(uuid[]) from public, anon, authenticated;
grant execute on function public.get_recent_generated_names(uuid[]) to service_role;
notify pgrst, 'reload schema';
commit;
