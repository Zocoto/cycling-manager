begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Serialize with submissions and the jury so an S8 application cannot miss the new quote.
select pg_advisory_xact_lock(hashtextextended('federation-hosting-attribution', 0));

-- Keep the cost, prestige, targets and draw probabilities. Only JQ hosting receipts change.
create or replace function public.get_federation_hosting_economics_catalog(p_continent_code text)
returns table (event_type text, economics_manifest jsonb)
language sql stable security definer set search_path = '' as $$
  with eligible as (
    select count(*)::integer as country_count
    from public.countries as country
    where country.is_active and country.continent_code = p_continent_code
  )
  select catalog.event_type, jsonb_build_object(
    'catalogCost', catalog.catalog_cost, 'prestigeGain', catalog.prestige_gain,
    'countryTarget', case when catalog.is_continental
      then greatest(1, least(catalog.country_target, eligible.country_count)) else catalog.country_target end,
    'readerTarget', catalog.reader_target, 'seatTarget', catalog.seat_target,
    'drawEligibleCountryRate', 0.60, 'drawSmallProbability', 0.30, 'drawLargeProbability', 0.10
  ) || case when catalog.event_type = 'quadrennial_games_pro' then jsonb_build_object(
    'baseRate', 1.30, 'countryCapRate', 0.80, 'readerCapRate', 0.20, 'seatCapRate', 0.10,
    'drawSmallRate', 0.25, 'drawLargeRate', 0.55
  ) else jsonb_build_object(
    'baseRate', 0.85, 'countryCapRate', 0.50, 'readerCapRate', 0.10, 'seatCapRate', 0.05,
    'drawSmallRate', 0.15, 'drawLargeRate', 0.35
  ) end
  from (values
    ('world_championship_pro',        false, 2800000, 45, 100, 400, 60),
    ('continental_championship_pro',  true, 1440000, 25,  70, 320, 35),
    ('nations_cup_pro',                false, 1920000, 40,  80, 320, 45),
    ('quadrennial_games_pro',          false, 1920000, 48, 120, 400, 45),
    ('world_championship_junior',     false,  960000, 35,  60, 240, 25),
    ('continental_championship_junior', true,  560000, 15,  40, 160, 15)
  ) as catalog(event_type, is_continental, catalog_cost, country_target, reader_target, seat_target, prestige_gain)
  cross join eligible;
$$;

-- The award inherits the filed manifest. Apply the uplift to open S8 bids only,
-- without reopening them or repricing any reservation (including discounted bids).
-- The JQ targets are global, independent of the continent.
update public.national_federation_hosting_candidacies as bid
set economics_manifest = catalog.economics_manifest
from public.get_federation_hosting_economics_catalog(null) as catalog
where catalog.event_type = 'quadrennial_games_pro'
  and bid.event_type = catalog.event_type
  and bid.target_game_year = 8 and bid.status = 'pending' and bid.economics_version = 2
  and bid.economics_manifest is distinct from catalog.economics_manifest;

commit;
