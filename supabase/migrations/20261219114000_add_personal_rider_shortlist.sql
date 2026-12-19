begin;
set local lock_timeout = '1s';
set local statement_timeout = '5s';

-- Personal recruitment bookmarks survive season and team changes. Only rider
-- references are stored: every display keeps the current scouting rules.
create table public.rider_shortlist (
  sporting_director_id uuid not null
    references public.sporting_directors(id) on delete cascade,
  rider_id uuid not null references public.riders(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint rider_shortlist_pkey primary key (sporting_director_id, rider_id)
);

create index rider_shortlist_director_created_idx
  on public.rider_shortlist (sporting_director_id, created_at desc, rider_id desc);

create index rider_shortlist_rider_idx
  on public.rider_shortlist (rider_id);

alter table public.rider_shortlist enable row level security;

create policy rider_shortlist_select_own
on public.rider_shortlist
for select
to authenticated
using (
  exists (
    select 1
    from public.sporting_directors as director
    where director.id = rider_shortlist.sporting_director_id
      and director.auth_user_id = (select auth.uid())
  )
);

revoke all on table public.rider_shortlist from public, anon, authenticated;
grant select on table public.rider_shortlist to authenticated;
grant all privileges on table public.rider_shortlist to service_role;

create function public.set_rider_shortlist_entry(
  p_rider_id uuid,
  p_saved boolean
)
returns void
language plpgsql
security definer
set search_path = ''
set lock_timeout = '1s'
set statement_timeout = '4s'
as $$
declare
  v_director_id uuid;
begin
  select director.id
  into v_director_id
  from public.sporting_directors as director
  where director.auth_user_id = auth.uid()
    and director.status = 'active'
  limit 1;

  if v_director_id is null then
    raise exception 'Aucun directeur sportif actif n’est associé à ce compte.';
  end if;

  if p_rider_id is null or p_saved is null then
    raise exception 'La sélection transmise est invalide.';
  end if;

  if p_saved then
    if not exists (
      select 1 from public.riders
      where id = p_rider_id and status in ('active', 'free_agent')
    ) then
      raise exception 'Ce coureur est introuvable.';
    end if;

    insert into public.rider_shortlist (sporting_director_id, rider_id)
    values (v_director_id, p_rider_id)
    on conflict (sporting_director_id, rider_id) do nothing;
  else
    delete from public.rider_shortlist
    where sporting_director_id = v_director_id
      and rider_id = p_rider_id;
  end if;
end;
$$;

revoke all on function public.set_rider_shortlist_entry(uuid, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.set_rider_shortlist_entry(uuid, boolean)
  to authenticated, service_role;

-- Count, clamp and fetch the page in one SQL snapshot. The ordinary search
-- still uses its bounded RLS SELECT to mark only the visible rider IDs.
create function public.get_rider_shortlist_page(p_page integer)
returns table (page integer, total_count bigint, entries jsonb)
language plpgsql
stable
security definer
set search_path = ''
set statement_timeout = '4s'
as $$
declare
  v_director_id uuid;
begin
  select director.id
  into v_director_id
  from public.sporting_directors as director
  where director.auth_user_id = auth.uid()
    and director.status = 'active'
  limit 1;

  if v_director_id is null then
    raise exception 'Aucun directeur sportif actif n’est associé à ce compte.';
  end if;

  return query
  with totals as materialized (
    select count(*) as total_count
    from public.rider_shortlist as shortlist
    where shortlist.sporting_director_id = v_director_id
  ), bounds as (
    select
      least(
        greatest(coalesce(p_page, 1), 1)::bigint,
        greatest(1::bigint, (totals.total_count + 23) / 24)
      )::integer as page,
      totals.total_count
    from totals
  )
  select bounds.page, bounds.total_count, selected.entries
  from bounds
  cross join lateral (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'riderId', entry.rider_id,
          'firstName', entry.first_name,
          'lastName', entry.last_name
        )
        order by entry.created_at desc, entry.rider_id desc
      ),
      '[]'::jsonb
    ) as entries
    from (
      select shortlist.rider_id, shortlist.created_at,
        rider.first_name, rider.last_name
      from public.rider_shortlist as shortlist
      join public.riders as rider on rider.id = shortlist.rider_id
      where shortlist.sporting_director_id = v_director_id
      order by shortlist.created_at desc, shortlist.rider_id desc
      limit 24
      offset (bounds.page::bigint - 1) * 24
    ) as entry
  ) as selected;
end;
$$;

revoke all on function public.get_rider_shortlist_page(integer)
  from public, anon, authenticated, service_role;
grant execute on function public.get_rider_shortlist_page(integer)
  to authenticated;

comment on table public.rider_shortlist is
  'Shortlist privée du Directeur Sportif, conservée entre les saisons et les changements d’équipe.';
comment on function public.set_rider_shortlist_entry(uuid, boolean) is
  'Ajoute ou retire un coureur de la shortlist du DS connecté, sans doublon ni changement des droits de scouting.';
comment on function public.get_rider_shortlist_page(integer) is
  'Liste la shortlist du DS connecté par pages de 24, avec total et page ajustée dans le même instantané de lecture.';

notify pgrst, 'reload schema';
commit;
