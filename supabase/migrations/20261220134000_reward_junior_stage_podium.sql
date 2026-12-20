begin;
set local lock_timeout = '1s';
set local statement_timeout = '5s';

alter table public.development_race_podium_progression
  drop constraint development_podium_progression_stage_win,
  add constraint development_podium_progression_stage_podium
    check (stage_number is null or (stage_number > 0 and final_rank between 1 and 3));

-- Keep the existing settlement trigger, including its scope checks, unique
-- per-stage award, profile weights, potential cap and seasonal allowance.
do $patch$
declare
  definition text := replace(pg_get_functiondef(
    'public.award_development_podium_progression()'::regprocedure
  ), chr(13), '');
  old_stage_filter constant text := $before$new.result_scope = 'stage' and new.rank = 1$before$;
  old_format_check constant text := $before$if v_edition.race_format <> 'stage_race' then$before$;
  old_factor constant text := $before$    when v_stage_number is not null then 0.25
$before$;
  factor_end constant text := $before$    else 0
  end;

  if v_is_top_ten_extension then$before$;
begin
  if position(old_stage_filter in definition) = 0
     or position(old_format_check in definition) = 0
     or position(old_factor in definition) = 0
     or position(factor_end in definition) = 0 then
    raise exception 'Unexpected junior progression trigger definition';
  end if;

  definition := replace(definition, old_stage_filter,
    $after$new.result_scope = 'stage' and new.rank between 1 and 3$after$);
  definition := replace(definition, old_format_check,
    $after$if v_edition.race_format <> 'stage_race'
       or v_edition.status in ('completed', 'cancelled') then$after$);
  definition := replace(definition, old_factor, '');
  definition := replace(definition, factor_end,
    $after$    else 0
  end;

  -- Each stage podium earns one quarter of the corresponding final place,
  -- on the primary rating of this stage only.
  if v_stage_number is not null then
    v_place_factor := v_place_factor * 0.25;
  end if;

  if v_is_top_ten_extension then$after$);
  execute definition;
end;
$patch$;

comment on table public.development_race_podium_progression is
  'Journal des gains de progression du top 10 final et des podiums d’étape juniors.';
comment on column public.development_race_podium_progression.stage_number is
  'Null pour un classement final, numéro de l’étape pour un podium d’étape.';
comment on function public.award_development_podium_progression() is
  'Podium d’étape junior : un quart du barème de la même place au général sur la note principale de l’étape. Au classement final, les gains des places 4 à 10 sont limités à 1,50 point cumulé par junior et par saison.';

commit;
