begin;
set local lock_timeout = '500ms';
set local statement_timeout = '8s';

-- Only the destination of a Continental promotion can be World. Neither World
-- nor Elite is a valid source. No changes to existing editions or ballots.
alter table public.national_federation_race_changes
  drop constraint national_federation_race_changes_target_category_check,
  add constraint national_federation_race_changes_target_category_check
  check (target_category in ('regional','national','continental')
    or (target_category = 'world' and action = 'promote' and source_category = 'continental'));

create unique index federation_one_pending_world_per_country
  on public.national_federation_race_changes(country_id,target_season_id)
  where target_category = 'world' and status in ('voting','approved');

-- Late races may finish after the deadline every year. Accept recent editions
-- of the same race at the same level, even following a cancelled season.
create function private.federation_race_qualifying_year(
  p_race_id uuid, p_source text, p_year integer
) returns integer language sql stable set search_path = '' as $$
  select max(s.game_year)::integer
  from public.race_editions e
  join public.race_categories cat on cat.id = e.race_category_id
  join public.seasons s on s.id = e.season_id
  where e.race_id = p_race_id and cat.code = p_source and e.status = 'completed'
    and s.status in ('completed','active') and s.game_year between p_year - 2 and p_year
$$;
revoke all on function private.federation_race_qualifying_year(uuid,text,integer)
  from public, anon, authenticated, service_role;

-- The target calendar is authoritative, regardless of the origin of its races.
-- Opening and settling both hold the same season-wide calendar lock.
create function private.federation_world_slot_taken(
  p_country_id uuid, p_target_season_id uuid, p_except_change uuid default null
) returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.races r
    join public.race_editions e on e.race_id = r.id
    join public.race_categories cat on cat.id = e.race_category_id
    where r.country_id = p_country_id and r.competition_type = 'standard'
      and e.season_id = p_target_season_id and e.status <> 'cancelled' and cat.code = 'world'
  ) or exists (
    select 1 from public.national_federation_race_changes c
    where c.country_id = p_country_id and c.target_season_id = p_target_season_id
      and c.target_category = 'world' and c.status in ('voting','approved')
      and c.id is distinct from p_except_change
  )
$$;
revoke all on function private.federation_world_slot_taken(uuid,uuid,uuid)
  from public, anon, authenticated, service_role;

create or replace function private.federation_race_promotion_cost(p_source text, p_stage_count integer)
returns integer language sql immutable set search_path = '' as $$
  select (case p_source when 'regional' then 20000 when 'national' then 40000
    when 'continental' then 80000 else 0 end) * p_stage_count
$$;

-- Reuse the existing single portfolio read, including the fixed electorate.
-- The extra slot check runs at most once per country, not once per race.
create function public.get_federation_race_promotion_options(
  p_country_id uuid, p_season_id uuid, p_team_id uuid
) returns table (
  race_id uuid, change_id uuid, action text, status text, source_category text,
  target_category text, stage_count integer, promotion_cost integer, vote_closes_at timestamptz,
  electorate_count integer, approve_votes integer, reject_votes integer,
  viewer_vote text, can_vote boolean, blocked_reason text,
  qualifying_season integer, world_taken boolean, last_start_at timestamptz
) language sql stable security definer set search_path = '' as $$
  with context as materialized (
    select s.game_year, private.federation_world_slot_taken(p_country_id,next.id) as world_taken
    from public.seasons s
    left join public.seasons next on next.game_year = s.game_year + 1 and next.status = 'planned'
    where s.id = p_season_id and s.status = 'active'
  )
  select d.*, private.federation_race_qualifying_year(d.race_id,d.source_category,c.game_year), c.world_taken,
    (select max(t.departure_at) from public.race_editions e join public.stages t on t.race_edition_id=e.id
      where e.race_id=d.race_id and e.season_id=p_season_id and t.status <> 'cancelled')
  from public.get_national_federation_race_changes(p_country_id,p_season_id,p_team_id) d cross join context c
$$;
revoke all on function public.get_federation_race_promotion_options(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.get_federation_race_promotion_options(uuid,uuid,uuid) to service_role;

-- Check the current sporting and office thresholds on the server when the
-- president opens the vote. Do not change the deal after members have voted.
create function private.check_federation_promotion(
  p_country_id uuid, p_season_id uuid, p_year integer, p_target uuid,
  p_race_id uuid, p_source text
) returns text language plpgsql set search_path = '' as $$
declare
  destination text := case p_source when 'regional' then 'national' when 'national' then 'continental'
    when 'continental' then 'world' end;
  required record;
  terms jsonb;
begin
  if destination is null then raise exception 'Changement de catégorie impossible.'; end if;
  if private.federation_race_qualifying_year(p_race_id,p_source,p_year) is null then
    raise exception 'Il faut une édition terminée dans la catégorie actuelle au cours des trois dernières saisons.';
  end if;
  if destination = 'world' and private.federation_world_slot_taken(p_country_id,p_target) then
    raise exception 'Une course mondiale est déjà programmée ou soumise au vote pour cette saison.';
  end if;
  select * into strict required from private.federation_race_tier_requirements(destination);
  terms := public.get_national_federation_race_creation_terms(p_country_id,p_season_id);
  if coalesce((terms->>'officeLevel')::integer,0) < required.min_office then
    raise exception 'Le niveau du Bureau d’organisation est insuffisant pour cette promotion.';
  end if;
  if coalesce((terms->>'liveRenown')::integer,0) < required.min_renown then
    raise exception 'La renommée du pays est insuffisante pour cette promotion.';
  end if;
  return destination;
end;
$$;
revoke all on function private.check_federation_promotion(uuid,uuid,integer,uuid,uuid,text)
  from public, anon, authenticated, service_role;

-- Retain all existing presidency, target season, sponsor, timing, budget,
-- ballot and refund checks. Abort migration if any expected anchor changed.
do $patch$
declare
  definition text;
  src text;
  pair text[];
begin
  definition := replace(pg_get_functiondef(
    'public.propose_national_federation_race_change(text,uuid,text)'::regprocedure
  ), chr(13), '');
  src := $old$    if not v_race.completed then raise exception 'Attendez la fin de l’édition actuelle avant de demander une promotion.'; end if;
    v_category := case v_race.source_category when 'regional' then 'national' when 'national' then 'continental' end;$old$;
  if cardinality(string_to_array(definition,src)) <> 2 then raise exception 'Unexpected promotion gate'; end if;
  execute replace(definition,src,$new$    v_category := private.check_federation_promotion(
      v_identity.country_id,v_season.id,v_season.game_year,v_target,p_race_id,v_race.source_category
    );$new$);

  definition := replace(pg_get_functiondef(
    'private.apply_federation_race_change(public.national_federation_race_changes)'::regprocedure
  ), chr(13), '');
  foreach pair slice 1 in array array[
    array[$old$or (c.action = 'promote' and not candidate.completed)$old$,
      $new$or (c.action = 'promote' and private.federation_race_qualifying_year(
        c.race_id,c.source_category,c.target_game_year - 1
      ) is null)
      or (c.target_category = 'world' and private.federation_world_slot_taken(
        c.country_id,c.target_season_id,c.id
      ))$new$],
    array[$old$case c.target_category when 'continental' then 100 else 0 end$old$,
      $new$case c.target_category when 'world' then 200 when 'continental' then 100 else 0 end$new$],
    array[$old$case c.target_category when 'regional' then 16 else 30 end$old$,
      $new$case c.target_category when 'world' then 24 when 'regional' then 16 else 30 end$new$]
  ] loop
    if cardinality(string_to_array(definition,pair[1])) <> 2 then raise exception 'Unexpected settlement rule'; end if;
    definition := replace(definition,pair[1],pair[2]);
  end loop;
  execute definition;

  definition := pg_get_functiondef('private.announce_federation_race_change(uuid,uuid)'::regprocedure);
  src := $old$when 'continental' then ' en Continentale'$old$;
  if cardinality(string_to_array(definition,src)) <> 2 then raise exception 'Unexpected announcement'; end if;
  execute replace(definition,src,src || $new$ when 'world' then ' en Mondiale'$new$);
end;
$patch$;

notify pgrst, 'reload schema';
commit;
