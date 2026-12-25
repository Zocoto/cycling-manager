-- Exploratory report for a database copy only. Read-only, no refresh functions.
-- Compare saved S6+ renown with international performances over the last three
-- completed seasons. A flat stage represents sprint, a prologue represents ITT.
-- A one-day race is counted as a single stage, never again through overall GC.
-- Unknown nationalities are excluded, not reconstructed from today's rider.
-- The reward ledger captures a rider's country at payment. Exclude late backfills.
-- Country coverage is measured in the top ten, not inferred for the full field.
with seasons as (
  select id, game_year from public.seasons where status = 'completed'
  order by game_year desc limit 3
), stages as (
  select stage.id, edition.id as edition_id, race.race_format,
    case when stage.stage_type in ('individual_time_trial','prologue') then 'itt'
      when stage.profile_type in ('flat','sprint') then 'sprint'
      when stage.profile_type in ('hilly','mountain','cobbles') then stage.profile_type end as profile,
    case when race.competition_type in ('world_championship','world_road','world_time_trial') then 100
      when category.code in ('elite','world') then 100
      when category.code = 'continental' then 75
      when category.code = 'national' then 50
      else 25 end as category_weight
  from seasons
  join public.race_editions edition on edition.season_id = seasons.id and edition.status = 'completed'
  join public.races race on race.id = edition.race_id
  join public.race_categories category on category.id = edition.race_category_id
  join public.stages stage on stage.race_edition_id = edition.id and stage.status = 'completed'
  where race.competition_type not in ('national_road','national_time_trial')
    and category.code <> 'local' and stage.stage_type <> 'team_time_trial'
), top_ten as materialized (
  select stage.id as stage_id, stage.profile, stage.category_weight,
    roster.rider_id, result.rank, reward.country_id
  from stages stage
  join public.stage_results result on result.stage_id = stage.id
    and result.status = 'finished' and result.rank between 1 and 10
  join public.race_rosters roster on roster.id = result.race_roster_id
  join public.race_registrations registration on registration.id = roster.race_registration_id
    and registration.race_edition_id = stage.edition_id and registration.detection_team_number is null
  left join public.reward_events reward on reward.rider_id = roster.rider_id
    and reward.created_at between result.created_at - interval '1 day' and result.created_at + interval '1 day'
    and reward.source_reference = case when stage.race_format = 'one_day'
      then 'official-race:' || stage.edition_id || ':rider:' || roster.rider_id || ':v1'
      else 'official-stage-sporting:' || stage.edition_id || ':stage:' || stage.id
        || ':rider:' || roster.rider_id || ':rank:' || result.rank || ':v1' end
  where stage.profile is not null
), fields as (
  select stage_id, count(distinct country_id) as countries
  from top_ten group by stage_id
), performances as (
  -- A win in an elite/world field with four known countries earns full credit.
  -- Smaller international fields earn 80%. Place factors are 100, 70 and 50%.
  select result.country_id, result.profile, result.rider_id,
    max(result.category_weight * (case result.rank when 1 then 100 when 2 then 70 else 50 end)
      * (case when fields.countries >= 4 then 100 else 80 end)) as quality
  from top_ten result join fields using (stage_id)
  where result.rank <= 3 and result.country_id is not null and fields.countries >= 2
  group by result.country_id, result.profile, result.rider_id
), best as (
  select *, row_number() over (partition by country_id, profile order by quality desc, rider_id) as position
  from performances
), points as (
  select country_id, profile,
    round(sum(quality * (case position when 1 then 18 else 12 end)) / 1000000.0)::integer as score
  from best where position <= 2 group by country_id, profile
), totals as (
  select country_id, sum(score)::integer as points, jsonb_object_agg(profile, score) as by_profile
  from points group by country_id
), schedule as (
  -- Report unavailable profiles explicitly. Never silently extrapolate 150 points.
  select profile, count(distinct stage_id) as eligible_stages,
    count(distinct stage_id) filter (where category_weight = 100 and countries >= 4) as premium
  from top_ten join fields using (stage_id) where countries >= 2 group by profile
), coverage as (
  select (select array_agg(game_year order by game_year) from seasons) as game_years,
    (select jsonb_object_agg(profile, eligible_stages) from schedule) as eligible_by_profile,
    (select count(*) from schedule where premium >= 2) as profiles_with_two_premium_events,
    count(*) filter (where rank <= 3 and country_id is null) as unverified_podiums,
    count(*) filter (where rank <= 3) as observed_podiums
  from top_ten
), comparison as (
  select country.iso_alpha2, snapshot.source_through_game_year as snapshot_year,
    snapshot.rider_legacy_points as current_rider_score,
    coalesce(totals.points, 0) as trial_rider_score,
    coalesce(totals.by_profile, '{}'::jsonb) as trial_breakdown,
    snapshot.score as current_renown,
    least(1000, snapshot.uci_history_points + snapshot.team_legacy_points
      + snapshot.hosting_legacy_points + coalesce(totals.points, 0)) as trial_renown
  from public.national_federation_renown snapshot
  join public.countries country on country.id = snapshot.country_id
  left join totals on totals.country_id = snapshot.country_id
  where snapshot.source_through_game_year >= 6
)
select comparison.*,
  rank() over (order by current_renown desc) as current_rank_among_snapshots,
  rank() over (order by trial_renown desc) as trial_rank_among_snapshots,
  (trial_renown >= 800) is distinct from (current_renown >= 800) as extra_slot_changes,
  trial_renown / 100 - current_renown / 100 as discount_change_pct,
  coverage.*
from comparison cross join coverage
order by (upper(iso_alpha2) = 'MA') desc, trial_renown desc, iso_alpha2;
