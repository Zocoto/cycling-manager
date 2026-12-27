begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- One professional per regular Nations Cup heat. Compare all remaining
-- rider/heat pairs even when some call-up windows have not opened yet.
-- Return only the requested pick: the callers still enforce the window,
-- ownership, consent, eligibility and publication for that particular list.
create or replace function private.nations_cup_auto_pick(
  p_country_id uuid, p_season_id uuid, p_slot_key text, p_now timestamptz
) returns uuid
language plpgsql stable security invoker
set search_path = ''
as $function$
declare
  choice record;
  used_riders uuid[] := '{}';
  filled_heats text[] := '{}';
begin
  for choice in
    with
    -- Limit both history and departures to this country's season and pool.
    calls as materialized (
      select l.slot_key, m.professional_rider_id as rider_id,
        m.response_status in ('pending', 'confirmed') as reserved
      from public.national_federation_selection_lists l
      join public.national_federation_selection_slots s on s.slot_key = l.slot_key
      join public.national_federation_selection_members m on m.selection_list_id = l.id
      where l.country_id = p_country_id and l.season_id = p_season_id
        and s.competition_code = 'nations_cup' and s.rider_category = 'professional'
    ),
    heats as materialized (
      select s.slot_key, s.profile_label, min(st.departure_at) as departure_at
      from public.national_federation_nations_cup_assignments a
      join public.seasons season on season.id = a.season_id
      join public.national_federation_nations_cup_heats h
        on h.season_id = a.season_id and h.division = a.division
        and h.group_code is not distinct from a.group_code
      join public.national_federation_selection_slots s on s.slot_key = h.slot_key
      join public.race_editions e on e.id = h.race_edition_id and e.season_id = a.season_id
      join public.races r on r.id = e.race_id and r.competition_type = 'nations_cup'
      join public.stages st on st.race_edition_id = e.id
      where a.country_id = p_country_id and a.season_id = p_season_id
        and season.status = 'active' and season.game_year % 4 <> 0
        and s.competition_code = 'nations_cup' and s.rider_category = 'professional'
        and s.active_from_game_year <= season.game_year and e.status <> 'cancelled'
        and public.federation_selection_slot_is_available(s.slot_key, season.game_year)
        and not exists (select 1 from calls c where c.slot_key = s.slot_key and c.reserved)
      group by s.slot_key, s.profile_label
      having public.get_national_federation_callup_response_closes_at(
        'nations_cup', 'professional', min(st.departure_at)
      ) > p_now
    ),
    candidates as materialized (
      select rt.rider_id, rt.mountain, rt.hills, rt.sprint, rt.cobbles, rt.time_trial,
        rt.flat, rt.acceleration, rt.endurance, rt.resistance, rt.recovery, rt.prologue
      from public.riders rider
      join public.rider_season_ratings rt on rt.rider_id = rider.id and rt.season_id = p_season_id
      where rider.country_id = p_country_id and rider.status in ('active', 'free_agent')
        and not exists (select 1 from calls c where c.rider_id = rider.id and c.reserved)
    )
    select h.slot_key, t.rider_id
    from heats h
    cross join lateral (
      select rt.rider_id,
        case h.profile_label
          when 'Montagne' then rt.mountain
          when 'Vallons' then rt.hills
          when 'Sprint' then rt.sprint
          when 'Pavés' then rt.cobbles
          when 'Chrono' then rt.time_trial
        end as specialty,
        -- Use the existing weighted profile to break ties on the main stat.
        case h.profile_label
          when 'Montagne' then rt.mountain * 42 + rt.endurance * 18 + rt.recovery * 15 + rt.hills * 15 + rt.resistance * 10
          when 'Vallons' then rt.hills * 42 + rt.acceleration * 18 + rt.endurance * 15 + rt.mountain * 15 + rt.resistance * 10
          when 'Sprint' then rt.sprint * 40 + rt.acceleration * 25 + rt.flat * 15 + rt.endurance * 10 + rt.resistance * 10
          when 'Pavés' then rt.cobbles * 40 + rt.flat * 18 + rt.resistance * 17 + rt.endurance * 15 + rt.acceleration * 10
          when 'Chrono' then rt.time_trial * 55 + rt.prologue * 15 + rt.flat * 12 + rt.endurance * 10 + rt.resistance * 8
        end as profile_score
      from candidates rt
      where not exists (
        select 1 from calls c where c.slot_key = h.slot_key and c.rider_id = rt.rider_id
      ) and not exists (
        select 1 from public.rider_injuries i
        where i.rider_id = rt.rider_id and i.status = 'active'
          and i.started_at < h.departure_at and i.expected_recovery_at > h.departure_at
      )
      order by specialty desc nulls last, profile_score desc nulls last, rt.rider_id
      -- With N vacancies, at most N-1 stronger riders can be taken elsewhere.
      limit (select count(*) from heats)
    ) t
    order by t.specialty desc nulls last, t.profile_score desc nulls last, t.rider_id, h.slot_key
  loop
    continue when choice.rider_id = any(used_riders) or choice.slot_key = any(filled_heats);
    if choice.slot_key = p_slot_key then return choice.rider_id; end if;
    used_riders := array_append(used_riders, choice.rider_id);
    filled_heats := array_append(filled_heats, choice.slot_key);
  end loop;
  return null;
end;
$function$;

revoke all on function private.nations_cup_auto_pick(uuid,uuid,text,timestamptz) from public, anon, authenticated;

-- The two entry points have different list lifecycle and notification rules.
-- Restrict their existing candidate query only for the regular Nations Cup.
do $patch$
declare
  entrypoint regprocedure;
  body text;
  anchor text;
  indent text;
  owner text;
  season_ref text;
  replacement text;
begin
  for entrypoint, owner, season_ref, indent in
    values
      ('public.prepare_due_automatic_federation_professional_lineups(timestamptz)'::regprocedure,
       'v_country.id', 'v_season.id', '      '),
      ('public.refill_national_federation_professional_selection(uuid,timestamptz)'::regprocedure,
       'v_list.country_id', 'v_list.season_id', '  ')
  loop
    body := replace(pg_get_functiondef(entrypoint), chr(13), '');
    if strpos(body, 'private.nations_cup_auto_pick(') > 0 then continue; end if;
    if strpos(body, 'public.federation_selection_automatic_callup_is_due(') = 0
      or strpos(body, 'if not v_automatic then') = 0 then
      raise exception 'Unexpected automatic call-up guards in %', entrypoint;
    end if;

    anchor := 'v_candidate record;';
    if cardinality(string_to_array(body, anchor)) <> 2 then raise exception 'Unexpected candidate declaration in %', entrypoint; end if;
    body := replace(body, anchor, anchor || E'\n  v_nc_pick uuid;');

    anchor := 'while v_selected < public.get_federation_selection_rider_limit('
      || owner || ',' || season_ref || ',v_slot.slot_key) loop';
    if cardinality(string_to_array(body, anchor)) <> 2 then raise exception 'Unexpected candidate loop in %', entrypoint; end if;
    replacement := $pick$
  v_nc_pick := null;
  if v_slot.competition_code = 'nations_cup' and v_season.game_year % 4 <> 0 then
    -- Simultaneous refusals lock distinct lists. Never send the same reserve
    -- twice: let the next automatic pass retry a busy country's vacancy.
    exit when not pg_try_advisory_xact_lock(hashtextextended(
      'nc-auto:' || v_season.id::text || ':' || v_country.id::text, 0
    ));
    v_nc_pick := private.nations_cup_auto_pick(v_country.id, v_season.id, v_slot.slot_key, p_now);
    exit when v_nc_pick is null;
  end if;$pick$;
    body := replace(body, anchor, anchor || replace(replacement, E'\n', E'\n' || indent));

    anchor := ') as ownership on true' || E'\n' || indent || '  where rider.country_id = ' || owner;
    if cardinality(string_to_array(body, anchor)) <> 2 then raise exception 'Unexpected candidate filter in %', entrypoint; end if;
    body := replace(body, anchor, anchor || E'\n' || indent || '    and (v_nc_pick is null or rider.id = v_nc_pick)');
    execute body;
  end loop;
end;
$patch$;

commit;
