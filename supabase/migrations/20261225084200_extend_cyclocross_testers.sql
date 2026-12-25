begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Keep the existing race schedule, tactics and team colours intact.
do $patch$
declare
  body text := replace(pg_get_functiondef('public.cx_pilot_session(uuid,jsonb)'::regprocedure), chr(13), '');
  members constant text := $members$    '58140add-54c6-40af-9528-f823d0051d0f'
  ]::uuid[]$members$;
  palette constant text := $palette$array['#a63827','#1c59af','#7a40aa','#9c6000','#08745a']$palette$;
  capacity constant text := 'where e.race_id=v_race and e.team_id<>v_team) >= 5';
begin
  if length(body) - length(replace(body, members, '')) <> length(members)
     or length(body) - length(replace(body, palette, '')) <> length(palette)
     or length(body) - length(replace(body, capacity, '')) <> length(capacity)
     or position('43d1e4f5-531c-44fb-b253-062fe4deaf9e' in body) > 0
     or position('f0a586d0-17fc-41e1-8c4c-47726861a05f' in body) > 0 then
    raise exception 'Unexpected cyclocross pilot configuration';
  end if;

  body := replace(body, members, $members$    '58140add-54c6-40af-9528-f823d0051d0f',
    '43d1e4f5-531c-44fb-b253-062fe4deaf9e',
    'f0a586d0-17fc-41e1-8c4c-47726861a05f'
  ]::uuid[]$members$);
  body := replace(body, palette, $palette$array['#a63827','#1c59af','#7a40aa','#9c6000','#08745a','#b02a78','#087b85']$palette$);
  execute replace(body, capacity, 'where e.race_id=v_race and e.team_id<>v_team) >= cardinality(v_accounts)');
end
$patch$;

notify pgrst, 'reload schema';
commit;
