begin;
set local lock_timeout='500ms';
set local statement_timeout='5s';

-- Only the two trusted schedulers below resolve the race and the real departure.
-- A simulation may look six minutes ahead. Never use that clock for a DS decision.
create or replace function private.confirm_unanswered_federation_callups(
  p_list_id uuid, p_edition_id uuid, p_departure_at timestamptz
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_list record;
  v_free integer;
  v_ids uuid[];
  v_confirmed integer;
  v_rider uuid;
begin
  if p_departure_at is null or p_edition_id is null then return 0; end if;
  -- Same ordering as withdrawals. A concurrent DS decision must finish first.
  perform pg_advisory_xact_lock(hashtextextended('federation-junior-startlist:' || p_list_id::text,0));
  perform pg_advisory_xact_lock(hashtextextended('federation-startlist:' || p_list_id::text,0));
  select l.country_id,l.season_id,l.slot_key,s.current_day_number,slot.rider_category,slot.competition_code
    into v_list
  from public.national_federation_selection_lists l
  join public.seasons s on s.id=l.season_id and s.status='active' and s.game_year>=7
  join public.national_federation_selection_slots slot on slot.slot_key=l.slot_key
  where l.id=p_list_id and l.published_at is not null and l.status in ('pending_confirmation','finalized')
    and public.get_national_federation_callup_response_closes_at(
      slot.competition_code,slot.rider_category,p_departure_at)<=now()
    and (slot.rider_category='junior' or p_departure_at>now())
  for update of l;
  if not found or not private.federation_callup_race_is_editable(p_edition_id,v_list.rider_category)
    or not exists(select 1 from public.national_federation_selection_members
                  where selection_list_id=p_list_id and response_status='pending')
  then return 0; end if;

  -- Serialize with rider signings/registrations, in a consistent order.
  for v_rider in
    select professional_rider_id from public.national_federation_selection_members
    where selection_list_id=p_list_id and response_status='pending' and professional_rider_id is not null
    order by professional_rider_id
  loop
    perform pg_advisory_xact_lock(hashtextextended(v_rider::text,0));
  end loop;

  v_free := coalesce(public.get_federation_selection_rider_limit(
    v_list.country_id,v_list.season_id,v_list.slot_key),0);
  if v_list.rider_category='junior' then
    v_free := least(v_free,(select selection_maximum from public.development_race_editions where id=p_edition_id));
  end if;
  select greatest(0,v_free-count(*)::integer) into v_free
  from public.national_federation_selection_members
  where selection_list_id=p_list_id and response_status='confirmed';

  -- Never treat an explicit refusal as silence. An unavailable rider costs no
  -- morale and does not take a place from the next eligible pending call-up.
  with eligible as materialized (
    select m.id from public.national_federation_selection_members m
    where m.selection_list_id=p_list_id and m.response_status='pending'
      and public.get_federation_callup_ineligibility_reason(m.id,p_departure_at) is null
      and case when v_list.rider_category='professional' then
        not public.has_rider_calendar_conflict_for_international_selection(m.professional_rider_id,p_edition_id)
        and not public.is_rider_protected_by_stage_race_for_international_selection(m.professional_rider_id,p_edition_id,now())
        and not exists (
          select 1 from public.race_rosters rr
          join public.race_registrations reg on reg.id=rr.race_registration_id
          join public.stages other on other.race_edition_id=reg.race_edition_id
          join public.stages target on target.season_day_id=other.season_day_id and target.day_slot=other.day_slot
          where rr.rider_id=m.professional_rider_id and rr.status in ('selected','confirmed')
            and reg.status in ('pending','accepted') and reg.race_edition_id<>p_edition_id
            and target.race_edition_id=p_edition_id and other.status<>'cancelled'
        )
      else not exists (
        select 1 from public.development_race_registration_riders r
        join public.development_race_registrations reg on reg.id=r.registration_id
        join public.development_race_editions e on e.id=reg.race_edition_id
        join public.development_race_editions target on target.id=p_edition_id
        where r.academy_rider_id=m.junior_rider_id and reg.status='registered'
          and e.season_id=v_list.season_id and e.id<>p_edition_id and e.status<>'cancelled'
          and e.start_day_number<=target.end_day_number and e.end_day_number>=target.start_day_number
      ) end
    order by m.created_at,m.id limit v_free
  ), decided as (
    update public.national_federation_selection_members m
    set response_status=case when m.id in (select id from eligible) then 'confirmed' else 'ineligible' end,
        responded_at=now()
    where m.selection_list_id=p_list_id and m.response_status='pending'
    returning m.id,m.response_status
  )
  select array_agg(id) filter(where response_status='confirmed') into v_ids from decided;

  -- Junior startlists are synchronized by the member/list triggers.
  update public.national_federation_selection_lists
    set status='finalized',updated_at=now() where id=p_list_id;
  if v_ids is null then return 0; end if;
  if v_list.rider_category='professional' then
    perform public.sync_national_federation_championship_lineup(p_list_id);
  end if;

  -- A refused startlist insertion can return a warning. Never show a phantom
  -- confirmation. Check only the members resolved in this transaction.
  update public.national_federation_selection_members m
  set response_status='ineligible'
  where m.selection_list_id=p_list_id and m.id=any(v_ids) and m.response_status='confirmed'
    and not case when v_list.rider_category='professional' then exists (
      select 1 from public.national_federation_selection_race_links link
      join public.race_registrations reg on reg.id=link.race_registration_id
      join public.race_rosters rr on rr.race_registration_id=reg.id
      where link.selection_list_id=p_list_id and reg.race_edition_id=p_edition_id and reg.status='accepted'
        and rr.rider_id=m.professional_rider_id and rr.status in ('selected','confirmed')
    ) else exists (
      select 1 from public.national_federation_junior_race_registrations reg
      join public.national_federation_junior_race_registration_riders rr on rr.registration_id=reg.id
      where reg.selection_list_id=p_list_id and reg.race_edition_id=p_edition_id and reg.status='registered'
        and rr.academy_rider_id=m.junior_rider_id
    ) end;
  select count(*) into v_confirmed from public.national_federation_selection_members
  where selection_list_id=p_list_id and id=any(v_ids) and response_status='confirmed';
  if v_confirmed>0 then
    insert into public.national_federation_journal_entries (
      country_id,season_id,day_number,category,title,detail,source_reference
    ) select v_list.country_id,v_list.season_id,v_list.current_day_number,'selection',
      'Convocations acceptées automatiquement',slot.label || ' · ' || v_confirmed::text,
      'federation-auto-confirm:' || p_list_id::text
    from public.national_federation_selection_slots slot where slot.slot_key=v_list.slot_key
    on conflict (source_reference) do nothing;
  end if;
  return v_confirmed;
end;
$$;
revoke all on function private.confirm_unanswered_federation_callups(uuid,uuid,timestamptz)
  from public,anon,authenticated,service_role;

-- Scheduled passes drain small batches. The existing pre-race sync handles
-- any remaining list, including after a missed scheduler invocation.
create or replace function private.settle_due_pro_callups(p_limit integer)
returns integer language plpgsql security definer set search_path = '' set lock_timeout='500ms' as $$
declare
  v_season_id uuid;
  v_due record;
  v_total integer:=0;
begin
  select id into v_season_id from public.seasons where status='active' and game_year>=7 limit 1;
  if v_season_id is null or not exists (
    select 1 from public.stages st
    join public.race_editions e on e.id=st.race_edition_id
    join public.races r on r.id=e.race_id
    where e.season_id=v_season_id and r.competition_type in ('continental_championship','nations_cup','world_championship')
      and st.status='planned' and st.departure_at>now() and st.departure_at<=now()+interval '24 hours'
      and public.get_national_federation_callup_response_closes_at(r.competition_type,'professional',st.departure_at)<=now()
  ) then return 0; end if;
  for v_due in
    with pending as materialized (
      select l.id,l.country_id,l.slot_key,slot.competition_code
      from public.national_federation_selection_lists l
      join public.national_federation_selection_slots slot on slot.slot_key=l.slot_key
      where l.season_id=v_season_id and slot.rider_category='professional'
        and l.status in ('pending_confirmation','finalized') and l.published_at is not null
        and exists(select 1 from public.national_federation_selection_members m
                   where m.selection_list_id=l.id and m.response_status='pending')
    )
    select l.id,target.race_edition_id,target.departure_at from pending l
    cross join lateral public.get_national_federation_selection_target(l.country_id,v_season_id,l.slot_key) target
    where target.departure_at>now()
      and public.get_national_federation_callup_response_closes_at(l.competition_code,'professional',target.departure_at)<=now()
      and private.federation_callup_race_is_editable(target.race_edition_id,'professional')
    order by target.departure_at,l.id limit p_limit
  loop
    begin
      v_total:=v_total+private.confirm_unanswered_federation_callups(v_due.id,v_due.race_edition_id,v_due.departure_at);
    exception when lock_not_available or deadlock_detected then
      raise warning 'Busy federation call-up list %, retry next pass',v_due.id;
    end;
  end loop;
  return v_total;
end;
$$;
revoke all on function private.settle_due_pro_callups(integer) from public,anon,authenticated,service_role;

-- Extend the current implementations in place, keeping all quota, withdrawal,
-- qualification and automatic replacement policies. Fail on source drift.
do $patch$
declare
  p record;
  bodies jsonb := '{}'::jsonb;
  body text;
  previous text;
  replacement text;
  notice_s7 constant text := 'Sans réponse à la date limite, ton coureur participera si sa situation et son calendrier le permettent.';
begin
  for p in select * from (values
    ('public.prepare_due_automatic_federation_professional_lineups(timestamptz)',
     '  -- Expire unresolved calls before looking for replacements.',
     $pro$  if v_season.game_year>=7 then
    perform private.settle_due_pro_callups(null);
  else
  -- Expire unresolved calls before looking for replacements.$pro$),
    ('public.prepare_due_automatic_federation_professional_lineups(timestamptz)',
     E'    where id = v_expired.id;\n  end loop;',
     E'    where id = v_expired.id;\n  end loop;\n  end if;'),
    ('public.prepare_due_automatic_federation_professional_lineups(timestamptz)',
     $old$' nouvelle(s) convocation(s), sans validation implicite.'$old$,
     $new$case when v_season.game_year>=7 then ' convocation(s).' else ' nouvelle(s) convocation(s), sans validation implicite.' end$new$),
    ('public.ensure_automatic_federation_junior_lineups(uuid)',
     '  for v_country in',
     $junior$  -- Also reached directly by the junior simulator, before building results.
  -- Published manual invitations have the same deadline as automatic ones.
  if v_season.game_year>=7 and v_edition.status='planned' and v_edition.simulated_at is null then
    for v_country in
      select l.id,day.calendar_date::timestamp at time zone 'Europe/Paris' as departure_at
      from public.national_federation_selection_lists l
      join public.countries c on c.id=l.country_id
      join public.season_days day on day.season_id=l.season_id and day.day_number=v_edition.start_day_number
      where l.season_id=v_season.id and l.slot_key=v_slot_key and l.published_at is not null
        and l.status in ('pending_confirmation','finalized')
        and (v_edition.competition_type like 'world_%' or c.continent_code=v_edition.championship_continent_code)
        and day.calendar_date<=(now() at time zone 'Europe/Paris')::date
        and exists(select 1 from public.national_federation_selection_members m
                   where m.selection_list_id=l.id and m.response_status='pending')
      order by l.id
    loop
      v_total:=v_total+private.confirm_unanswered_federation_callups(
        v_country.id,v_edition.id,v_country.departure_at);
    end loop;
  end if;

  for v_country in$junior$),
    ('public.ensure_automatic_federation_junior_lineups(uuid)',
     '      and coalesce(preference.automatic_selection, true)',
     $keep$      and coalesce(preference.automatic_selection, true)
      and (v_season.game_year<7 or not exists (
        select 1 from public.national_federation_selection_lists l
        join public.national_federation_selection_members m on m.selection_list_id=l.id
        where l.country_id=country.id and l.season_id=v_season.id and l.slot_key=v_slot_key
          and m.response_status='pending' and l.published_at is not null
      ))$keep$),
    ('public.prepare_due_automatic_federation_professional_lineups(timestamptz)',
     $auto$'La fédération propose ce coureur. Confirmez ou refusez avant la date limite ; sans réponse, il ne sera pas mobilisé.'$auto$,null),
    ('public.refill_national_federation_professional_selection(uuid,timestamptz)',
     $auto$'La fédération propose ce coureur. Confirmez ou refusez avant la date limite ; sans réponse, il ne sera pas mobilisé.'$auto$,null),
    ('public.publish_national_federation_preselection(text,text)',
     $manual$'Merci de confirmer ou refuser sa disponibilité. Le président pourra revoir sa liste après un refus.'$manual$,null)
  ) as patches(signature,anchor,substitution) loop
    body:=coalesce(bodies->>p.signature,replace(pg_get_functiondef(p.signature::regprocedure),chr(13),''));
    previous:=p.anchor;
    replacement:=coalesce(p.substitution,'case when v_season.game_year>=7 then '||quote_literal(notice_s7)||' else '||previous||' end');
    if length(body)-length(replace(body,previous,''))<>length(previous) then
      raise exception 'Unexpected call-up routine %',p.signature;
    end if;
    bodies:=jsonb_set(bodies,array[p.signature],to_jsonb(replace(body,previous,replacement)));
  end loop;
  for body in select value from jsonb_each_text(bodies) loop
    execute body;
  end loop;
end;
$patch$;

-- Reuse the active season joined by the authenticated reader.
do $reader$
declare
  body text:=replace(pg_get_functiondef('public.get_current_director_federation_callups()'::regprocedure),chr(13),'');
  anchor text:=E'    else false end\n  from public.sporting_directors as director';
begin
  if position('can_withdraw boolean)' in body)=0 or position(anchor in body)=0 then
    raise exception 'Unexpected call-up reader';
  end if;
  body:=replace(body,'can_withdraw boolean)','can_withdraw boolean, auto_confirm_on_deadline boolean, conflicting_commitments text[])');
  body:=replace(body,anchor,$select$    else false end, season.game_year>=7,
    case when season.game_year>=7 and member.response_status='pending'
      and slot.rider_category='professional' and schedule.race_edition_id is not null
      and response_deadline.closes_at>now() then
        public.get_rider_international_selection_conflicting_camp_names(member.professional_rider_id,schedule.race_edition_id)
        || public.get_rider_selection_conflicting_wildcards(member.professional_rider_id,schedule.race_edition_id)
      else array[]::text[] end
  from public.sporting_directors as director$select$);
  drop function public.get_current_director_federation_callups();
  execute body;
end;
$reader$;
revoke all on function public.get_current_director_federation_callups() from public,anon,authenticated,service_role;
grant execute on function public.get_current_director_federation_callups() to authenticated,service_role;

-- Paris races at 14:00/18:00. Cover winter and summer, H-1 and H-24.
-- The precomputation path above remains authoritative if cron is unavailable.
do $job$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform cron.schedule('federation-callup-deadlines','0,10,20,30,40,50 11-13,15-17 * * *',
      'select private.settle_due_pro_callups(48);');
  end if;
end;
$job$;
notify pgrst, 'reload schema';
commit;
