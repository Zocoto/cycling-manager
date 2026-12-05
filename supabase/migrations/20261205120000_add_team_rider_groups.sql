begin;
set local lock_timeout = '1s';
set local statement_timeout = '5s';
set local application_name = 'team-rider-groups-20261205';

create table private.team_rider_groups (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  rider_ids uuid[] not null default array[]::uuid[] check (cardinality(rider_ids) <= 200)
);

create unique index team_rider_groups_name_idx
  on private.team_rider_groups (team_id, lower(name));

alter table private.team_rider_groups enable row level security;
revoke all on private.team_rider_groups from public, anon, authenticated, service_role;

create function private.current_rider_group_context()
returns table (team_id uuid, season_id uuid)
language sql stable
set search_path = ''
as $$
  select team.id, season.id
  from public.sporting_directors as director
  join public.team_manager_assignments as assignment
    on assignment.sporting_director_id = director.id
   and assignment.role = 'general_manager' and assignment.status = 'active'
  join public.teams as team on team.id = assignment.team_id and team.status = 'active'
  join public.seasons as season on season.status = 'active'
  where director.auth_user_id = auth.uid() and director.status = 'active'
  limit 1
$$;

revoke all on function private.current_rider_group_context() from public, anon, authenticated, service_role;

create function public.get_current_team_rider_groups()
returns table (id uuid, name text, rider_ids uuid[])
language sql stable security definer
set search_path = ''
set statement_timeout = '3s'
as $$
  with context as materialized (
    select * from private.current_rider_group_context()
  ), groups as materialized (
    select g.id, g.name, g.rider_ids
    from context c join private.team_rider_groups g on g.team_id = c.team_id
    order by lower(g.name), g.id
    limit 20
  ), roster as materialized (
    select r.rider_id from context c
    cross join lateral private.get_team_active_roster_rider_ids(c.team_id, c.season_id) r
    where exists (select 1 from groups g where cardinality(g.rider_ids) > 0)
  )
  select g.id, g.name, array(
    select r.rider_id from roster r where r.rider_id = any(g.rider_ids) order by r.rider_id
  )
  from groups g order by lower(g.name), g.id
$$;

create function public.save_current_team_rider_group(p_group_id uuid, p_name text, p_rider_ids uuid[])
returns jsonb
language plpgsql security definer
set search_path = ''
set lock_timeout = '1s'
set statement_timeout = '4s'
as $$
declare
  v_context record;
  v_name text;
  v_group private.team_rider_groups%rowtype;
begin
  select * into v_context from private.current_rider_group_context();
  if not found then raise exception 'rider_group_no_team'; end if;

  if p_name is null or char_length(p_name) > 200 or p_rider_ids is null
    or cardinality(p_rider_ids) > 200 or coalesce(array_ndims(p_rider_ids), 1) <> 1 then
    raise exception 'rider_group_invalid';
  end if;
  v_name := btrim(regexp_replace(p_name, '[[:space:]]+', ' ', 'g'));
  if char_length(v_name) not between 1 and 40 or v_name ~ '[[:cntrl:]]'
    or cardinality(p_rider_ids) <> (select count(distinct r.id) from unnest(p_rider_ids) r(id)) then
    raise exception 'rider_group_invalid';
  end if;

  if cardinality(p_rider_ids) > 0 and exists (
    select r.id from unnest(p_rider_ids) r(id)
    except
    select roster.rider_id from private.get_team_active_roster_rider_ids(v_context.team_id, v_context.season_id) roster
  ) then raise exception 'rider_group_invalid_roster'; end if;

  if p_group_id is null then
    -- Serialize concurrent creations only for this team's groups.
    perform pg_advisory_xact_lock(hashtextextended('team-rider-groups:' || v_context.team_id::text, 0));
    if (select count(*) from private.team_rider_groups g where g.team_id = v_context.team_id) >= 20 then
      raise exception 'rider_group_limit';
    end if;
    insert into private.team_rider_groups (team_id, name, rider_ids)
    values (v_context.team_id, v_name, p_rider_ids) returning * into v_group;
  else
    update private.team_rider_groups g set name = v_name, rider_ids = p_rider_ids
    where g.id = p_group_id and g.team_id = v_context.team_id returning * into v_group;
    if not found then raise exception 'rider_group_not_found'; end if;
  end if;

  return jsonb_build_object('id', v_group.id, 'name', v_group.name, 'riderIds', v_group.rider_ids);
exception
  when unique_violation then raise exception 'rider_group_duplicate';
end;
$$;

create function public.delete_current_team_rider_group(p_group_id uuid)
returns boolean
language plpgsql security definer
set search_path = ''
set lock_timeout = '1s'
set statement_timeout = '4s'
as $$
declare
  v_context record;
begin
  select * into v_context from private.current_rider_group_context();
  if not found then raise exception 'rider_group_no_team'; end if;
  delete from private.team_rider_groups g where g.id = p_group_id and g.team_id = v_context.team_id;
  return found;
end;
$$;

revoke all on function public.get_current_team_rider_groups(),
  public.save_current_team_rider_group(uuid, text, uuid[]), public.delete_current_team_rider_group(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.get_current_team_rider_groups(),
  public.save_current_team_rider_group(uuid, text, uuid[]), public.delete_current_team_rider_group(uuid)
  to authenticated;

notify pgrst, 'reload schema';
commit;
