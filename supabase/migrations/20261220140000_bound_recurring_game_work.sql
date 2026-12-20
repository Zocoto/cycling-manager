begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Keep the grant lists, security settings and game rules of the installed
-- functions. Abort the transaction on any unexpected source layout.
do $patch$
declare
  body text;
  anchor text;
  moved text;
  factors text := '';
  pair record;
begin
  body := replace(pg_get_functiondef('public.claim_due_director_inactivity_warnings(integer)'::regprocedure), chr(13), '');
  anchor := 'on conflict (sporting_director_id) do update';
  if position('on conflict on constraint director_inactivity_lifecycle_pkey' in body) = 0 then
    if length(body)-length(replace(body,anchor,'')) <> length(anchor) then
      raise exception 'Unexpected inactivity conflict target';
    end if;
    execute replace(body,anchor,'on conflict on constraint director_inactivity_lifecycle_pkey do update');
  end if;

  -- The scheduled batch ensures the whole calendar before enumerating editions.
  -- List/member triggers only need the matching edition. If it is missing,
  -- keep the legacy repair and retry exactly once, including for manual changes.
  body := replace(pg_get_functiondef('public.sync_national_federation_junior_lineup(uuid)'::regprocedure), chr(13), '');
  anchor := '  perform public.ensure_federation_junior_championship_calendar(v_season.id);';
  if position('for calendar_attempt in 1..2 loop' in body) = 0 then
    if length(body)-length(replace(body,anchor,'')) <> length(anchor)
       or position('  select edition.id into v_edition_id' in body) = 0
       or position('  if v_edition_id is null then return 0; end if;' in body) = 0
       or position('  order by edition.start_day_number, edition.id' in body) = 0 then
      raise exception 'Unexpected junior calendar synchronization';
    end if;
    body := replace(body,anchor,'');
    body := replace(body,'  select edition.id into v_edition_id',
      $lookup$  for calendar_attempt in 1..2 loop
    if calendar_attempt = 2 then
      perform public.ensure_federation_junior_championship_calendar(v_season.id);
    end if;
    select edition.id into v_edition_id$lookup$);
    execute replace(body,'  if v_edition_id is null then return 0; end if;',
      $retry$    exit when v_edition_id is not null;
  end loop;
  if v_edition_id is null then return 0; end if;$retry$);
  end if;

  -- Thirteen attributes share these multipliers and the same decline. Keep
  -- numeric precision and multiplication order. Consume a daily boost only
  -- after a completed session has actually been inserted.
  body := replace(pg_get_functiondef('public.settle_due_training_sessions()'::regprocedure), chr(13), '');
  if position('v_session_reward_factor' in body) = 0 then
    anchor := '      for v_stat in';
    if length(body)-length(replace(body,anchor,'')) <> length(anchor)
       or position('  v_stat record;' in body) = 0
       or position('      if v_session_id is null then' in body) = 0
       or position('      if v_session_id is null then' in body) > position(anchor in body) then
      raise exception 'Unexpected training session layout';
    end if;
    for pair in select * from (values
      ('v_session_reward_factor','public.get_daily_reward_training_multiplier_for_session(v_rider.team_id, v_day.id)'),
      ('v_session_center_factor','public.get_team_training_center_progress_multiplier(v_rider.team_id)'),
      ('v_session_staff_factor','public.get_staff_contract_federal_institute_multiplier(v_plan.trainer_contract_id)'),
      ('v_session_rider_factor','public.get_rider_training_progress_multiplier(v_rider.id)')
    ) as f(var_name,expr) loop
      if length(body)-length(replace(body,pair.expr,'')) <> length(pair.expr)
         or position(pair.expr in body) < position(anchor in body) then
        raise exception 'Unexpected training multiplier %',pair.var_name;
      end if;
      body := replace(body, pair.expr, pair.var_name);
      body := replace(body, '  v_stat record;', '  v_stat record;'||chr(10)||'  '||pair.var_name||' numeric;');
      factors := factors||'        '||pair.var_name||' := '||pair.expr||';'||chr(10);
    end loop;
    moved := substring(body from '        v_decline_milli := round\([^;]+;[[:space:]]+if exists\(select 1 from public.halloween_rider_effects[^;]+;[[:space:]]+end if;');
    if moved is null or position('v_stat.' in moved)>0 or position('v_progress.' in moved)>0
       or position('immortality-pact' in moved)=0 or position(moved in body)<position(anchor in body) then
      raise exception 'Unexpected decline/protection expression';
    end if;
    body := replace(body,moved,'');
    execute replace(body,anchor,
      '      if v_status = ''completed'' then'||chr(10)||factors||'      end if;'||chr(10)||
      moved||chr(10)||anchor);
  end if;
end;
$patch$;

commit;
