begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- The score is shared by the workshop, draft and vote submission. Only its
-- calendar penalty changes. Local editions still occupy real calendar slots.
do $patch$
declare
  v_definition text;
  v_old_vote_message constant text := 'L’ouverture des votes est close depuis J27 à 12 h (heure de Paris).';
  v_new_vote_message constant text := 'La période d’ouverture des votes est terminée.';
  v_before constant text := $before$  select count(*)::integer into v_existing_races
  from public.races
  where country_id = p_country_id
    and competition_type = 'standard'
    and status = 'active';$before$;
  v_after constant text := $after$  select count(*)::integer into v_existing_races
  from public.races as race
  where race.country_id = p_country_id
    and race.competition_type = 'standard'
    and race.status = 'active'
    and (
      select category.code
      from public.race_editions as edition
      join public.race_categories as category on category.id = edition.race_category_id
      join public.seasons as season on season.id = edition.season_id
      where edition.race_id = race.id
      order by (season.game_year > v_season.game_year),
        abs(season.game_year - v_season.game_year)
      limit 1
    ) is distinct from 'local';$after$;
begin
  v_definition := replace(pg_get_functiondef(
    'public.get_national_federation_race_creation_score_base(uuid,uuid)'::regprocedure
  ), chr(13), '');
  if cardinality(string_to_array(v_definition, v_before)) <> 2 then
    raise exception 'Unexpected federation homologation race count definition.';
  end if;
  execute replace(v_definition, v_before, v_after);

  v_definition := pg_get_functiondef('public.submit_national_federation_race_vote(text,uuid)'::regprocedure);
  if cardinality(string_to_array(v_definition, v_old_vote_message)) <> 2 then
    raise exception 'Unexpected federation vote deadline message.';
  end if;
  execute replace(v_definition, v_old_vote_message, v_new_vote_message);
end;
$patch$;

commit;
