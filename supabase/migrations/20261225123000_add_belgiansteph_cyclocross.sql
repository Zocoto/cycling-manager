begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Append to both arrays so all existing pilots keep their assigned colour.
-- The registration cap already follows cardinality(v_accounts).
do $patch$
declare
  body text := replace(pg_get_functiondef('public.cx_pilot_session(uuid,jsonb)'::regprocedure), chr(13), '');
  last_member constant text := $tail$    'f0a586d0-17fc-41e1-8c4c-47726861a05f'
  ]::uuid[]$tail$;
  palette constant text := $palette$array['#a63827','#1c59af','#7a40aa','#9c6000','#08745a','#b02a78','#087b85']$palette$;
begin
  if length(body) - length(replace(body, last_member, '')) <> length(last_member)
     or length(body) - length(replace(body, palette, '')) <> length(palette)
     or position('>= cardinality(v_accounts)' in body) = 0
     or position('0dab75cb-b42a-4a9c-a222-3b79b3585cf6' in body) > 0 then
    raise exception 'Unexpected cyclocross pilot configuration';
  end if;

  body := replace(body, last_member, $tail$    'f0a586d0-17fc-41e1-8c4c-47726861a05f',
    '0dab75cb-b42a-4a9c-a222-3b79b3585cf6'
  ]::uuid[]$tail$);
  execute replace(body, palette, $palette$array['#a63827','#1c59af','#7a40aa','#9c6000','#08745a','#b02a78','#087b85','#c75710']$palette$);
end
$patch$;

commit;
