begin;
set local lock_timeout = '1s';
set local statement_timeout = '5s';

-- The opening stage was settled under the winner-only rule. Feed just its
-- missing podium places through the progression trigger, without rewriting
-- official results or running points, morale or other settlement triggers.
create temporary table piccolo_giro_podium on commit drop as
  select race_edition_id, stage_id, result_scope, academy_rider_id, rank
  from public.development_race_results
  with no data;

create trigger credit_opening_stage_podium
after insert on pg_temp.piccolo_giro_podium
for each row execute function public.award_development_podium_progression();

insert into pg_temp.piccolo_giro_podium (
  race_edition_id, stage_id, result_scope, academy_rider_id, rank
)
select result.race_edition_id, result.stage_id, result.result_scope,
  result.academy_rider_id, result.rank
from public.seasons as season
join public.development_race_editions as edition on edition.season_id = season.id
join public.development_race_stages as stage on stage.race_edition_id = edition.id
join public.development_race_results as result
  on result.race_edition_id = edition.id and result.stage_id = stage.id
where season.status = 'active' and season.game_year = 6
  and edition.slug = 'piccolo-giro-juniores'
  and edition.status = 'planned' and edition.race_format = 'stage_race'
  and stage.stage_number = 1
  and result.result_scope = 'stage' and result.rank in (2, 3)
  and result.academy_rider_id is not null
  and not exists (
    select 1
    from public.development_race_podium_progression as award
    where award.race_edition_id = edition.id
      and award.academy_rider_id = result.academy_rider_id
      and award.stage_number = stage.stage_number
  )
order by result.academy_rider_id;

commit;
