begin;
set local lock_timeout = '1s';
set local statement_timeout = '8s';
set local application_name = 's7-monuments-outside-grand-tours';

-- Use the same dates for template generation, the Elite stage trigger and
-- season preparation. Keep the existing rules for seasons before S7.
create or replace function private.long_season_elite_targets()
returns table(slug text, start_day integer) language sql immutable set search_path = '' as $$
  values ('corsa-delle-regioni',2), ('boucle-des-provinces',11), ('ruta-de-las-sierras',27),
    ('tour-des-volcans-du-pacifique',3), ('aurora-borealis-tour',9), ('tour-des-plaines',12),
    ('tour-des-hautes-vallees',21), ('cime-du-tyrol',2), ('couronne-des-ardennes',21),
    ('enfer-des-dunes',33), ('mur-de-catalogne',9), ('desert-to-sky-classic',10),
    ('classique-du-caucase',15), ('doyenne-des-collines',17), ('classique-des-hauts-cols',16),
    ('gp-de-la-pampa',17), ('paves-de-zelande',19), ('traversee-des-flandres',22),
    ('classique-des-lacs',23), ('chrono-des-fjords',25), ('patagonia-fin-del-mundo',26),
    ('classique-des-paves-de-bratislava',29), ('grand-prix-du-littoral',25);
$$;

do $move$
declare v_season_id uuid; v_moved integer;
begin
  select id into v_season_id from public.seasons where game_year = 7 and status = 'planned' for update;
  if not found or (select count(*) from public.season_days where season_id = v_season_id) <> 35 then
    raise exception 'Expected the planned 35-day Season 7 calendar.';
  end if;

  create temporary table s7_monument_stage_moves on commit drop as
  select race.slug, race.country_id, edition.id as edition_id, stage.id as stage_id,
    previous_day.id as previous_day_id, target_day.id as target_day_id,
    target_day.day_number as target_day_number, target_day.calendar_date as target_date,
    (stage.departure_at at time zone 'Europe/Paris')::time as departure_time
  from (values
    ('classique-des-hauts-cols', 17, 16, 'early', false),
    ('doyenne-des-collines', 16, 17, 'early', true),
    ('couronne-des-ardennes', 6, 21, 'late', true),
    ('enfer-des-dunes', 7, 33, 'late', true)
  ) as move(slug, previous_day, target_day, slot, monument)
  join public.races race on race.slug = move.slug and race.competition_type = 'standard'
    and race.race_format = 'one_day' and race.is_monument = move.monument and not race.is_grand_tour
  join public.race_editions edition on edition.race_id = race.id and edition.season_id = v_season_id
  join public.race_categories category on category.id = edition.race_category_id and category.code = 'elite'
  join public.stages stage on stage.race_edition_id = edition.id and stage.stage_number = 1
    and stage.day_slot::text = move.slot
  join public.season_days previous_day on previous_day.id = stage.season_day_id
    and previous_day.season_id = v_season_id and previous_day.day_number = move.previous_day
  join public.season_days target_day on target_day.season_id = v_season_id and target_day.day_number = move.target_day
    and target_day.day_number <> all(private.long_season_protected_days())
  where (stage.departure_at at time zone 'Europe/Paris')
    = previous_day.calendar_date + case move.slot when 'early' then time '14:00' else time '18:00' end;

  if (select count(*) from pg_temp.s7_monument_stage_moves) <> 4 then
    raise exception 'The source dates or start times for the four Season 7 races have changed.';
  end if;

  perform edition.id from public.race_editions edition
    join pg_temp.s7_monument_stage_moves move on move.edition_id = edition.id order by edition.id for update of edition;
  perform stage.id from public.stages stage
    join pg_temp.s7_monument_stage_moves move on move.stage_id = stage.id order by stage.id for update of stage;

  if exists (
    select 1 from pg_temp.s7_monument_stage_moves move
    join public.race_editions edition on edition.id = move.edition_id
    join public.stages stage on stage.id = move.stage_id
    where edition.status not in ('planned','registration_open') or stage.status <> 'planned'
      or exists (select 1 from public.stages other where other.race_edition_id = edition.id
        and other.id <> stage.id and other.status <> 'cancelled')
      or exists (select 1 from public.race_registrations registration where registration.race_edition_id = edition.id)
      or exists (select 1 from public.stage_results result where result.stage_id = stage.id)
      or exists (select 1 from public.official_stage_simulations simulation where simulation.stage_id = stage.id)
      or exists (
        select 1 from public.national_federation_race_projects project where project.activation_game_year = 7
          and project.status in ('voting','scheduled','active') and project.country_id = move.country_id
          and move.target_day_number between project.start_day_number and project.start_day_number
            + (case project.start_day_slot when 'late' then 1 else 0 end + jsonb_array_length(project.stage_blueprint) - 1) / 2
      )
  ) then raise exception 'A Season 7 race or destination is already committed.'; end if;

  -- The stage trigger updates the canonical registration, withdrawal and wildcard deadlines.
  update public.stages stage
  set season_day_id = move.target_day_id,
    departure_at = (move.target_date + move.departure_time) at time zone 'Europe/Paris'
  from pg_temp.s7_monument_stage_moves move
  where stage.id = move.stage_id and stage.season_day_id = move.previous_day_id;
  get diagnostics v_moved = row_count;
  if v_moved <> 4 then raise exception 'Expected exactly four Season 7 stage changes.'; end if;
end;
$move$;

set constraints all immediate;

do $verify$
begin
  if exists (
    select 1 from pg_temp.s7_monument_stage_moves move
    join public.stages stage on stage.id = move.stage_id
    join public.race_editions edition on edition.id = move.edition_id
    where stage.season_day_id <> move.target_day_id
      or stage.departure_at is distinct from ((move.target_date + move.departure_time) at time zone 'Europe/Paris')
      or edition.registration_closes_at is distinct from (
        (move.target_date + case stage.day_slot when 'early' then time '08:00' else time '12:00' end) at time zone 'Europe/Paris')
      or edition.withdrawal_closes_at is distinct from edition.registration_closes_at
      or edition.wildcard_closes_at is distinct from stage.departure_at - interval '24 hours'
  ) then raise exception 'A Season 7 race or registration deadline was not moved as expected.'; end if;

  if exists (
    select 1
    from public.seasons season
    join public.race_editions edition on edition.season_id = season.id and edition.status <> 'cancelled'
    join public.races race on race.id = edition.race_id
    join public.race_categories category on category.id = edition.race_category_id
    join public.stages stage on stage.race_edition_id = edition.id and stage.status <> 'cancelled'
    where season.game_year = 7
    group by stage.season_day_id
    having (bool_or(race.is_grand_tour) and bool_or(race.is_monument))
      or count(distinct edition.id) filter (where race.is_monument) > 1
      or count(distinct edition.id) filter (where category.code = 'elite') > 2
  ) then raise exception 'Season 7 still has a Monument overlap or an overloaded Elite day.'; end if;
end;
$verify$;

commit;
