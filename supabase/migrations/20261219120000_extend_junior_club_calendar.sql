begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- A club calendar is normally created by the season planner. Never move a
-- published edition (including its registration deadline) during deployment.
do $guard$
begin
  if exists (
    select 1
    from public.seasons season
    join public.development_race_editions edition on edition.season_id = season.id
    where season.game_year >= 7 and season.status in ('planned', 'active')
      and edition.competition_type = 'open'
  ) then
    raise exception 'Le calendrier des clubs juniors S7 ou ultérieur a déjà été généré.';
  end if;
end;
$guard$;

-- The existing S7 trigger places editions before insertion. Each stage is
-- then dated relative to its edition, including the last week of the season.
create or replace function private.long_season_junior_open_start(p_slug text, p_template_day integer)
returns integer language sql immutable strict set search_path = '' as $$
  select case p_slug
    when 'classique-des-lacs-juniors' then 9
    when 'prix-de-la-releve' then 10
    when 'fleche-des-jeunes' then 12
    when 'tulpen-jeugdronde' then 13
    when 'paves-du-nord-juniors' then 14
    when 'nordlys-junior-classic' then 15
    when 'sakura-rising-race' then 16
    when 'chrono-europeen-u19' then 17
    when 'col-des-espoirs' then 19
    when 'tour-de-la-releve' then 21
    when 'piccolo-giro-juniores' then 25
    when 'vuelta-de-la-cantera' then 30
    when 'atlas-des-jeunes' then 31
    when 'coupe-des-sprinteurs' then 32
    else p_template_day end;
$$;

create or replace function public.ensure_development_race_calendar(p_season_id uuid)
returns integer
language plpgsql volatile security definer
set search_path = ''
set statement_timeout = '15s'
as $$
declare
  v_inserted integer;
  v_added integer;
begin
  v_inserted := public.ensure_development_race_calendar_pre_federation_juniors(p_season_id);

  if exists (select 1 from public.seasons where id = p_season_id and game_year >= 7) then
    -- Restore the S1/S2 routes. The original template dates below are mapped
    -- to the active schedule by align_long_season_open_junior_edition.
    insert into public.development_race_editions (
      season_id, slug, name, short_name, location_name, country_code,
      start_day_number, end_day_number, profile_type, race_format,
      is_world_championship, selection_minimum, selection_maximum,
      competition_type, selection_mode, points_scale, reward_pool
    ) values
      (p_season_id, 'classique-des-lacs-juniors', 'Classique des Lacs Juniors', 'Classique des Lacs',
        'Annecy', 'FR', 23, 23, 'hilly', 'one_day', false, 3, 6, 'open', 'manual', 'standard', 32000),
      (p_season_id, 'tour-de-la-releve', 'Tour de la Relève', 'Tour de la Relève',
        'Alpes', 'FR', 17, 19, 'mixed', 'stage_race', false, 4, 6, 'open', 'manual', 'standard', 72000)
    on conflict (season_id, slug) do nothing;
    get diagnostics v_added = row_count;
    v_inserted := v_inserted + v_added;

    insert into public.development_race_stages (
      race_edition_id, stage_number, day_number, name, stage_type, profile_type, distance_km
    )
    select edition.id, stage.number, edition.start_day_number + stage.number - 1,
      stage.name, stage.kind, stage.profile, stage.km
    from public.development_race_editions edition
    join (values
      ('classique-des-lacs-juniors', 1, 'Classique des Lacs Juniors', 'road', 'hilly', 129.0),
      ('tour-de-la-releve', 1, 'Étape 1 — Plaine des espoirs', 'road', 'sprint', 112.0),
      ('tour-de-la-releve', 2, 'Étape 2 — Chrono du lac', 'individual_time_trial', 'time_trial', 18.0),
      ('tour-de-la-releve', 3, 'Étape 3 — Sommet de la relève', 'road', 'mountain', 96.0)
    ) stage(slug, number, name, kind, profile, km) on stage.slug = edition.slug
    where edition.season_id = p_season_id
    on conflict (race_edition_id, stage_number) do nothing;
  end if;

  return v_inserted + public.ensure_federation_junior_championship_calendar(p_season_id);
end;
$$;

commit;
