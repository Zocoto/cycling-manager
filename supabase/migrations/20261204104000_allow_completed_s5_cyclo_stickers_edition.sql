-- Extend the existing service-only installer without publishing an album.
begin;
set local lock_timeout = '500ms';
set local statement_timeout = '8s';

do $extend_s5_catalogue$
declare
  v_definition text;
  v_old text;
  v_index integer;
  v_old_rules text[] := array[
    $old$  v_existing public.cyclo_stickers_editions%rowtype; v_config jsonb; v_card jsonb; v_count integer; v_weight numeric;$old$,
    $old$  if v_source.id is null or v_source.game_year<>4 or v_source.status<>'completed' or v_collection.id is null or v_collection.game_year<>5
    or v_collection.status='cancelled'
    or p_snapshot->>'sourceSeason' is distinct from '4' or p_snapshot->>'ratingsFrozenFromSeason' is distinct from '4'
    or p_snapshot->>'presentationSeason' is distinct from '4' or p_snapshot->>'launchSeason' is distinct from '5'
    or p_snapshot->>'edition' is distinct from p_edition or jsonb_typeof(p_snapshot->'cards')<>'array'
    or jsonb_array_length(p_snapshot->'cards')<>72 then raise exception 'Catalogue final S4 incomplet ou saison non terminée.'; end if;$old$,
    $old$      or (n=68 and card->>'kind' is distinct from 'games')
      or (n=69 and (card->>'kind' is distinct from 'legend' or card->>'id' is distinct from 'intro:legend:headless-s4')))$old$,
    $old$    then raise exception 'Répartition de finitions S4 invalide (33/30/7/2).'; end if;$old$
  ];
  v_new_rules text[] := array[
    $new$  v_existing public.cyclo_stickers_editions%rowtype; v_config jsonb; v_card jsonb; v_count integer; v_weight numeric;
  v_is_s5 boolean := coalesce(p_edition = 'cyclo-stickers-s6-s5-final-v1', false);
  v_source_year integer := case when v_is_s5 then 5 else 4 end;
  v_collection_year integer := v_source_year + 1;$new$,
    $new$  if v_source.id is null or v_source.game_year<>v_source_year or v_source.status<>'completed'
    or v_collection.id is null or v_collection.game_year<>v_collection_year or v_collection.status='cancelled'
    or p_snapshot->>'sourceSeason' is distinct from v_source_year::text
    or p_snapshot->>'ratingsFrozenFromSeason' is distinct from v_source_year::text
    or p_snapshot->>'presentationSeason' is distinct from v_source_year::text
    or p_snapshot->>'launchSeason' is distinct from v_collection_year::text
    or p_snapshot->>'edition' is distinct from p_edition or jsonb_typeof(p_snapshot->'cards')<>'array'
    or jsonb_array_length(p_snapshot->'cards')<>72
    then raise exception 'Catalogue final S% incomplet ou saison non terminée.', v_source_year; end if;
  if v_is_s5 and (
    p_snapshot->'gamesEdition' is distinct from 'false'::jsonb
    or p_snapshot->>'sourceSeasonStatus' is distinct from 'completed'
    or p_snapshot #>> '{provenance,source,season,id}' is distinct from v_source.id::text
    or p_snapshot #>> '{provenance,source,season,gameYear}' is distinct from v_source_year::text
    or p_snapshot #>> '{provenance,source,season,status}' is distinct from 'completed'
    or p_snapshot #>> '{provenance,source,identityCapture,kind}' is distinct from 's5-frozen-identity-evidence'
    or p_snapshot #>> '{provenance,source,identityCapture,sourceSeasonId}' is distinct from v_source.id::text
    or coalesce(p_snapshot #>> '{provenance,source,identityCapture,sha256}', '') !~ '^[a-f0-9]{64}$'
    or jsonb_typeof(p_snapshot #> '{provenance,source,championships}') is distinct from 'array'
    or jsonb_array_length(p_snapshot #> '{provenance,source,championships}') <> 12
    or (select count(distinct fact->>'type')
      from jsonb_array_elements(p_snapshot #> '{provenance,source,championships}') fact) <> 12
    or exists (
      select 1 from jsonb_array_elements(p_snapshot #> '{provenance,source,championships}') fact
      where fact->>'type' not in ('world_road','world_time_trial',
        'continental_africa_road','continental_africa_time_trial','continental_america_road','continental_america_time_trial',
        'continental_asia_road','continental_asia_time_trial','continental_europe_road','continental_europe_time_trial',
        'continental_oceania_road','continental_oceania_time_trial')
        or fact->>'sourceSeasonId' is distinct from v_source.id::text
        or fact->>'raceStatus' is distinct from 'completed' or fact->>'category' is distinct from 'pro'
    )
  ) then raise exception 'Les preuves de la collection S5 sont incomplètes ou incohérentes.'; end if;$new$,
    $new$      or (not v_is_s5 and n=68 and card->>'kind' is distinct from 'games')
      or (not v_is_s5 and n=69 and (card->>'kind' is distinct from 'legend' or card->>'id' is distinct from 'intro:legend:headless-s4'))
      or (v_is_s5 and n between 68 and 69 and (card->>'kind' is distinct from 'legend'
        or card->>'id' is distinct from case when n=68 then 'intro:legend:cyclo-quizz-s5' else 'intro:legend:cumbre-s5' end)))$new$,
    $new$    then raise exception 'Répartition de finitions S% invalide (33/30/7/2).', v_source_year; end if;$new$
  ];
begin
  select replace(pg_get_functiondef('public.install_cyclo_stickers_edition(text,jsonb,text,jsonb)'::regprocedure), E'\r\n', E'\n')
    into v_definition;
  for v_index in 1..cardinality(v_old_rules) loop
    v_old := v_old_rules[v_index];
    if (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old) <> 1 then
      raise exception 'Unexpected Cyclo-Stickers installer anchor %; inspect before S5 extension.', v_index;
    end if;
    v_definition := replace(v_definition, v_old, v_new_rules[v_index]);
  end loop;
  execute v_definition;
end;
$extend_s5_catalogue$;

commit;
