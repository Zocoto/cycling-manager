begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

alter table public.youth_academy_riders
  add column skip_promotion_season_id uuid
    references public.seasons(id) on delete set null;

comment on column public.youth_academy_riders.skip_promotion_season_id is
  'Saison pour laquelle le DS a choisi de ne pas programmer la promotion du junior. Décision réversible, sans effet sur son statut, son entraînement ou sa sortie habituelle de l’école.';

create function public.set_youth_rider_promotion_decision(
  p_academy_rider_id uuid,
  p_skip_promotion boolean
)
returns void
language plpgsql
security definer
set search_path = ''
set lock_timeout = '1s'
set statement_timeout = '5s'
as $$
declare
  v_season_id uuid;
  v_game_year integer;
  v_academy public.youth_academy_riders%rowtype;
  v_decision_season_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception using errcode = '42501', message = 'Vous devez être connecté pour enregistrer cette décision.';
  end if;
  if p_academy_rider_id is null or p_skip_promotion is null then
    raise exception using errcode = '22004', message = 'Le junior et la décision sont obligatoires.';
  end if;

  select season.id, season.game_year
  into v_season_id, v_game_year
  from public.seasons as season
  where season.status = 'active'
  limit 1;

  if v_season_id is null then
    raise exception 'Aucune saison active ne permet d’enregistrer cette décision.';
  end if;

  select academy.*
  into v_academy
  from public.youth_academy_riders as academy
  where academy.id = p_academy_rider_id
    and public.current_user_manages_team(academy.team_id)
  for update;

  if v_academy.id is null or v_academy.status <> 'active' then
    raise exception 'Ce junior ne peut plus faire l’objet de cette décision.';
  end if;
  if v_game_year - v_academy.birth_game_year <> 18 then
    raise exception 'Cette décision est réservée aux juniors de 18 ans.';
  end if;

  v_decision_season_id := case when p_skip_promotion then v_season_id else null end;
  update public.youth_academy_riders
  set skip_promotion_season_id = v_decision_season_id,
    updated_at = now()
  where id = v_academy.id
    and skip_promotion_season_id is distinct from v_decision_season_id;
end;
$$;

revoke all on function public.set_youth_rider_promotion_decision(uuid, boolean)
  from public, anon;
grant execute on function public.set_youth_rider_promotion_decision(uuid, boolean)
  to authenticated;

comment on function public.set_youth_rider_promotion_decision(uuid, boolean) is
  'Mémorise ou annule, pour la saison active et un junior actif de 18 ans de son équipe, le choix de ne pas programmer une promotion. Ne signe ni ne libère le junior.';

-- Keep the existing single dashboard read and all its other alert rules.
do $promotion_decision_dashboard$
declare
  v_definition text;
  v_previous_cte constant text := $previous$
  youth_alerts as (
    select count(*)::integer as youth_alert_count
    from public.youth_academy_riders as academy
    join current_context as context
      on context.team_id = academy.team_id
    where academy.status = 'active'
      and context.game_year - academy.birth_game_year = 18
  ),
$previous$;
  v_replacement_cte constant text := $replacement$
  youth_alerts as (
    select count(*)::integer as youth_alert_count
    from public.youth_academy_riders as academy
    join current_context as context
      on context.team_id = academy.team_id
    where academy.status = 'active'
      and context.game_year - academy.birth_game_year = 18
      and academy.skip_promotion_season_id is distinct from context.season_id
  ),
$replacement$;
begin
  v_definition := replace(pg_catalog.pg_get_functiondef(
    'public.get_current_dashboard_assistant_summary()'::regprocedure
  ), chr(13), '');

  if (length(v_definition) - length(replace(v_definition, v_previous_cte, '')))
      / length(v_previous_cte) <> 1
    or position('season.id as season_id' in v_definition) = 0
  then
    raise exception 'Le bloc des alertes juniors du résumé du Bureau a changé.';
  end if;

  execute replace(v_definition, v_previous_cte, v_replacement_cte);
end;
$promotion_decision_dashboard$;

notify pgrst, 'reload schema';
commit;
