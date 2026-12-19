begin;
set local lock_timeout = '1s';
set local statement_timeout = '5s';

-- Keep the existing security, scheduling and timeout settings of each RPC.
-- Only change its domain allowlist or its manual game mapping.
do $migration$
declare
  target regprocedure;
  definition text;
  previous text;
  replacement text;
begin
  foreach target in array array[
    'public.save_current_youth_training_settings(uuid,text,text)'::regprocedure,
    'public.save_current_youth_training_settings_bulk(jsonb)'::regprocedure,
    'public.start_current_youth_training_attempt_immediate(uuid)'::regprocedure
  ] loop
    definition := pg_get_functiondef(target);
    if target = 'public.start_current_youth_training_attempt_immediate(uuid)'::regprocedure then
      previous := $src$when 'rouleur' then 'time_trial'$src$;
      replacement := $src$when 'stage_racer' then 'time_trial'
    when 'rouleur' then 'time_trial'$src$;
    else
      previous := $src$'northern_classics'$src$;
      replacement := $src$'stage_racer', 'northern_classics'$src$;
    end if;
    if strpos(definition, replacement) > 0 then
      continue;
    end if;
    if cardinality(string_to_array(definition, previous)) <> 2
       or strpos(definition, $src$'stage_racer'$src$) > 0 then
      raise exception 'Unexpected training definition for %', target;
    end if;
    execute replace(definition, previous, replacement);
  end loop;
end;
$migration$;

-- Use the same priority, secondary and maintenance weights as senior training.
-- Junior sessions store the rating key in camelCase (timeTrial).
create or replace function public.get_youth_training_domain_weight(
  p_domain text,
  p_rating_key text
)
returns numeric
language sql
immutable
set search_path = public
as $$
  select case
    when (p_domain = 'climber' and p_rating_key in ('mountain', 'endurance'))
      or (p_domain = 'puncheur' and p_rating_key in ('hills', 'acceleration'))
      or (p_domain = 'stage_racer' and p_rating_key in ('recovery', 'endurance', 'timeTrial'))
      or (p_domain = 'northern_classics' and p_rating_key in ('cobbles', 'resistance', 'flat'))
      or (p_domain = 'rouleur' and p_rating_key in ('timeTrial', 'flat', 'prologue'))
      or (p_domain = 'breakaway' and p_rating_key in ('breakaway', 'endurance', 'resistance'))
      or (p_domain = 'sprinter' and p_rating_key in ('sprint', 'acceleration', 'flat'))
      then 1
    when (p_domain = 'climber' and p_rating_key in ('hills', 'recovery', 'downhill', 'acceleration'))
      or (p_domain = 'puncheur' and p_rating_key in ('mountain', 'sprint', 'resistance', 'breakaway'))
      or (p_domain = 'stage_racer' and p_rating_key in ('mountain', 'hills', 'resistance', 'prologue'))
      or (p_domain = 'northern_classics' and p_rating_key in ('endurance', 'acceleration', 'sprint', 'breakaway'))
      or (p_domain = 'rouleur' and p_rating_key in ('endurance', 'resistance', 'recovery'))
      or (p_domain = 'breakaway' and p_rating_key in ('hills', 'flat', 'recovery', 'downhill'))
      or (p_domain = 'sprinter' and p_rating_key in ('resistance', 'prologue', 'cobbles'))
      then 0.55
    else 0.1
  end;
$$;

-- An explicitly chosen stage racer must not be reclassified at write time.
-- Preserve the automatic mode start date and the manual mode reset.
create or replace function public.normalize_youth_training_priority()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.training_mode = 'manual' then
    new.automatic_since_season_id := null;
    new.automatic_since_day_number := null;
  elsif new.automatic_since_season_id is null or new.automatic_since_day_number is null then
    new.automatic_since_season_id := new.joined_season_id;
    new.automatic_since_day_number := new.joined_day_number;
  end if;
  return new;
end;
$$;

-- Extend the two existing constraints without rewriting any rider or session.
alter table public.youth_academy_riders
  drop constraint youth_academy_riders_training_allowed,
  add constraint youth_academy_riders_training_allowed check (
    training_priority in ('climber', 'puncheur', 'stage_racer', 'northern_classics', 'rouleur', 'breakaway', 'sprinter')
  );

alter table public.youth_academy_training_attempts
  drop constraint youth_academy_training_attempts_priority_allowed,
  add constraint youth_academy_training_attempts_priority_allowed check (
    training_priority in ('climber', 'puncheur', 'stage_racer', 'northern_classics', 'rouleur', 'breakaway', 'sprinter')
  );

commit;
