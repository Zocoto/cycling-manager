begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Match the first specialty in getRiderSportingProfile for future professional
-- ratings and youth promotions. Keep the existing signature and trigger order.
-- No stored physique, weight programme, or race snapshot is rewritten.
create or replace function public.infer_rider_physiology_profile(
  p_mountain numeric, p_hills numeric, p_flat numeric, p_time_trial numeric,
  p_cobbles numeric, p_sprint numeric, p_acceleration numeric,
  p_endurance numeric, p_resistance numeric, p_recovery numeric, p_breakaway numeric
)
returns text language sql immutable set search_path = '' as $$
  -- Use the same floating-point arithmetic as the JS profile for fractional
  -- ratings at the four-point boundary. Tied scores retain declaration order.
  with ratings as (
    select coalesce(p_mountain, 0)::double precision as mountain,
           coalesce(p_time_trial, 0)::double precision as time_trial
  ), tour as (
    select mountain, time_trial,
           mountain >= 62 and time_trial >= 62 as qualifies,
           (mountain + time_trial) / 2 as score
    from ratings
  )
  select coalesce((
    select candidate.profile
    from tour t
    cross join lateral (values
      ('stage_racer',       t.qualifies, t.score, 1),
      ('climber',           t.mountain >= 62 and (not t.qualifies or t.mountain - t.score > 4), t.mountain, 2),
      ('rouleur',           t.time_trial >= 62 and (not t.qualifies or t.time_trial - t.score > 4), t.time_trial, 3),
      ('puncheur',          p_hills::double precision >= 62, p_hills::double precision, 4),
      ('sprinter',          p_sprint::double precision >= 62, p_sprint::double precision, 5),
      ('northern_classics', p_cobbles::double precision >= 62, p_cobbles::double precision, 6),
      ('breakaway',         p_breakaway::double precision >= 62, p_breakaway::double precision, 7)
    ) as candidate(profile, qualifies, score, priority)
    where candidate.qualifies
    order by candidate.score desc, candidate.priority
    limit 1
  ), 'all_rounder');
$$;

commit;
