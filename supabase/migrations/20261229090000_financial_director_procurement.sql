begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

insert into public.staff_talent_catalog (code, role, display_name, minimum_level, is_active)
values ('finance_shop_procurement', 'financial_director', 'Achats stratégiques', 1, true);

-- One pricing rule for the team quote, manual purchases and automatic restocking.
-- Both existing purchase paths round the final unit cost once, before multiplying by quantity.
create function private.fan_club_purchase_terms(p_team_id uuid)
returns table (shop_multiplier numeric, discount_pct numeric, net_multiplier numeric)
language sql stable security definer set search_path = ''
as $$
  with terms as materialized (
    select 1 - 0.05 * public.get_team_club_shop_specialization_power(
      p_team_id, 'limited_editions'
    ) as shop_factor,
    coalesce((
      select 2 * least(5, greatest(1, member.level))
        * case when member.country_id = ts.registration_country_id then 1.10 else 1 end
      from public.staff_contracts contract
      join public.staff_members member on member.id = contract.staff_member_id
        and member.role = 'financial_director'
      join public.staff_member_talents talent on talent.staff_member_id = member.id
        and talent.talent_code = 'finance_shop_procurement'
      join public.team_seasons ts on ts.team_id = contract.team_id and ts.status = 'active'
      join public.seasons season on season.id = ts.season_id and season.status = 'active'
      where contract.team_id = p_team_id and contract.status = 'active'
        and contract.signed_at <= now() and talent.created_at <= now()
      order by contract.signed_at, contract.id
      limit 1
    ), 0) as director_pct
  )
  select shop_factor, director_pct, shop_factor * (1 - director_pct / 100) from terms
$$;
revoke all on function private.fan_club_purchase_terms(uuid) from public, anon, authenticated, service_role;

create or replace function public.get_team_club_shop_wholesale_cost_multiplier(p_team_id uuid)
returns numeric
language sql stable security definer set search_path = ''
as $$
  select net_multiplier from private.fan_club_purchase_terms(p_team_id)
$$;
revoke all on function public.get_team_club_shop_wholesale_cost_multiplier(uuid) from public, anon, authenticated;
grant execute on function public.get_team_club_shop_wholesale_cost_multiplier(uuid) to service_role;
comment on function public.get_team_club_shop_wholesale_cost_multiplier(uuid) is
  'Applique successivement les remises de Commerce opportuniste et des Achats stratégiques.';

-- The shared market stays private and the legacy history RPC still stops at today.
-- Nobody supplies a team, date or horizon. Only an eligible manager sees future quotes.
create function public.get_current_team_fan_club_wholesale_market()
returns table (
  product_code text,
  day_number smallint,
  unit_cost numeric,
  unit_cost_before_director numeric,
  director_discount_pct numeric,
  is_forecast boolean
)
language plpgsql security definer set search_path = ''
as $$
declare
  v_team_id uuid := public.current_fan_club_team_id();
  v_season_id uuid;
  v_today integer;
  v_first integer;
  v_last integer;
  v_terms record;
begin
  if v_team_id is null then return; end if;
  select s.id, s.current_day_number into v_season_id, v_today
    from public.seasons s where s.status = 'active'
    order by s.game_year desc limit 1;
  if v_season_id is null or v_today is null then
    raise exception 'Aucune saison active ne permet de charger le cours des matières premières.';
  end if;

  select * into strict v_terms from private.fan_club_purchase_terms(v_team_id);
  v_first := greatest(1, v_today - 6);
  v_last := case when v_terms.discount_pct > 0
    then least(v_today + 3, private.game_season_day_count(v_season_id))
    else v_today end;

  -- Five distinct commodity codes per day. Avoid taking the generator's global
  -- season lock on ordinary page views once this price window has been filled.
  if (select count(*) from public.fan_club_wholesale_prices p
      where p.season_id = v_season_id and p.day_number between v_first and v_last)
      < 5 * (v_last - v_first + 1) then
    perform public.ensure_fan_club_wholesale_prices(v_season_id, v_last);
  end if;

  return query
    select p.product_code, p.day_number,
      round(p.unit_cost * v_terms.net_multiplier, 2),
      round(p.unit_cost * v_terms.shop_multiplier, 2),
      v_terms.discount_pct, p.day_number > v_today
    from public.fan_club_wholesale_prices p
    where p.season_id = v_season_id and p.day_number between v_first and v_last
    order by p.product_code, p.day_number;
end;
$$;
revoke all on function public.get_current_team_fan_club_wholesale_market() from public, anon;
grant execute on function public.get_current_team_fan_club_wholesale_market() to authenticated;

notify pgrst, 'reload schema';
commit;
