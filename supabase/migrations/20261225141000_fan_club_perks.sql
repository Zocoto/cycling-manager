begin;
set local lock_timeout = '500ms';
set local statement_timeout = '8s';

-- Inclusive thresholds shared with lib/game/fan-club-levels.ts.
create function private.fan_club_level(p_supporter_count integer)
returns integer language sql immutable parallel safe set search_path = '' as $$
  select width_bucket(coalesce(p_supporter_count, 0), array[10000,25000,45000,70000,100000,150000,225000]);
$$;

-- Charter only. Apply once to the whole booking and round only the final amount.
create function private.fan_club_trip_cost(
  p_car_count integer, p_distance_km numeric, p_cost_per_km numeric, p_supporter_count integer
) returns numeric language sql immutable parallel safe set search_path = '' as $$
  select round(p_car_count * (p_distance_km * 2 * p_cost_per_km + 250)
    * (1 - 0.03 * private.fan_club_level(p_supporter_count)), 2);
$$;

revoke all on function private.fan_club_level(integer) from public, anon, authenticated, service_role;
revoke all on function private.fan_club_trip_cost(integer,numeric,numeric,integer)
  from public, anon, authenticated, service_role;

-- Both shop paths (including the season-end trigger) already lock the profile,
-- advance the same day cursor and cap units at available stock. Keep these
-- semantics, all specializations, and the financial director's separate bonus.
do $patch$
declare
  target regprocedure;
  body text;
  pair text[];
begin
  foreach target in array array[
    'public.settle_current_team_fan_club_sales()'::regprocedure,
    'public.settle_team_fan_club_sales_for_day(uuid,integer)'::regprocedure
  ] loop
    body := replace(pg_get_functiondef(target),chr(13),'');
    foreach pair slice 1 in array array[
      array['  v_finance_sales_factor numeric;', $new$  v_finance_sales_factor numeric;
  v_fan_demand_factor numeric;$new$],
      array['  for v_inventory in', $new$  v_fan_demand_factor := 1 + 0.02 * private.fan_club_level(v_profile.supporter_count);
  for v_inventory in$new$],
      array['      * v_finance_sales_factor', '      * v_finance_sales_factor * v_fan_demand_factor']
    ] loop
      if cardinality(string_to_array(body,pair[1])) <> 2 then
        raise exception 'Unexpected shop calculation in %',target;
      end if;
      body := replace(body,pair[1],pair[2]);
    end loop;
    execute body;
  end loop;
end;
$patch$;

-- Threshold is evaluated at booking. Existing allocations and transactions
-- keep their historic prices, even when adding cars to the same race.
do $patch$
declare
  body text;
  pair text[];
begin
  body := replace(pg_get_functiondef(
    'public.charter_current_team_fan_club_cars(uuid,text,integer)'::regprocedure
  ),chr(13),'');
  foreach pair slice 1 in array array[
    array['v_cost := round(p_car_count * (v_distance * 2 * v_operating_cost + 250), 2);',
      $new$v_cost := private.fan_club_trip_cost(p_car_count, v_distance, v_operating_cost,
    (select supporter_count from public.fan_club_profiles where team_id = v_context.team_id));$new$],
    -- Check again on the current balance, including concurrent reservations.
    array[$old$  update public.team_seasons set cash_balance = cash_balance - v_cost
  where id = v_context.team_season_id;$old$,
      $new$  update public.team_seasons set cash_balance = cash_balance - v_cost
  where id = v_context.team_season_id and cash_balance >= v_cost;
  if not found then raise exception 'Trésorerie insuffisante pour ce déplacement.'; end if;$new$]
  ] loop
    if cardinality(string_to_array(body,pair[1])) <> 2 then raise exception 'Unexpected charter price or debit'; end if;
    body := replace(body,pair[1],pair[2]);
  end loop;
  execute body;

  body := pg_get_functiondef(
    'public.charter_current_team_international_fan_club_cars(uuid,boolean,text,integer)'::regprocedure
  );
  pair := array['v_cost := round(p_car_count * (v_departure.distance_km * 2 * v_operating_cost + 250), 2);',
    'v_cost := private.fan_club_trip_cost(p_car_count, v_departure.distance_km, v_operating_cost, v_supporters);'];
  if cardinality(string_to_array(body,pair[1])) <> 2 then raise exception 'Unexpected international charter price'; end if;
  execute replace(body,pair[1],pair[2]);
end;
$patch$;

commit;
