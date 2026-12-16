begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Release this activation after the application understands the new effect.
-- Existing daily offers, owned stocks and R&D projects are never rewritten.
do $activate$
declare v_count integer;
begin
  if (
    select count(*) from public.daily_reward_catalog
    where effect_kind='equipment_rnd_time_reduction' and (
      (reward_key='rnd-test-notebook' and importance=4 and effect_payload='{"days":2}'::jsonb)
      or (reward_key='rnd-innovation-protocol' and importance=7 and effect_payload='{"days":7}'::jsonb)
    )
  ) <> 2 then
    raise exception 'Unexpected R&D time consumable catalog; review required.';
  end if;
  update public.daily_reward_catalog set is_active=true
  where reward_key in ('rnd-test-notebook','rnd-innovation-protocol');
  get diagnostics v_count=row_count;
  if v_count<>2 then raise exception 'Both R&D time rewards must be activated together.'; end if;
end;
$activate$;
notify pgrst,'reload schema';
commit;
