begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Raise the standard completion reward for future editions and the existing
-- editions using that standard. Settled rewards stay in the original ledger.
do $migration$
declare
  default_definition text := replace(pg_get_functiondef(
    'private.cyclo_stickers_default_configuration()'::regprocedure
  ), E'\r\n', E'\n');
  default_anchor text := '"cash":250000,"xp":1000,"reputation":100,"trophy":true';
  list_definition text := replace(pg_get_functiondef(
    'public.get_current_cyclo_stickers_reward_objectives()'::regprocedure
  ), E'\r\n', E'\n');
  list_anchor text := '(objective.achievement->>''cash'')::numeric, (objective.achievement->>''xp'')::integer,';
  claim_definition text := replace(pg_get_functiondef(
    'public.claim_current_cyclo_stickers_achievement(text,text)'::regprocedure
  ), E'\r\n', E'\n');
  claim_anchor text := $original$  if exists(select 1 from public.cyclo_stickers_achievement_claims where edition_id=p_edition and sporting_director_id=v_director and achievement_id=p_achievement_id)
    then return jsonb_build_object('alreadyClaimed',true,'reward',v_reward,'state',private.cyclo_stickers_state(p_edition,v_director)); end if;$original$;
begin
  if length(default_definition) - length(replace(default_definition, default_anchor, '')) <> length(default_anchor)
    or length(list_definition) - length(replace(list_definition, list_anchor, '')) <> length(list_anchor)
    or length(claim_definition) - length(replace(claim_definition, claim_anchor, '')) <> length(claim_anchor) then
    raise exception 'Unexpected Cyclo-Stickers reward definitions.';
  end if;

  execute replace(default_definition, default_anchor,
    '"cash":500000,"xp":1000,"reputation":100,"trophy":true');

  execute replace(list_definition, list_anchor, $updated$coalesce(
      case when claim.achievement_id = 'count-50' then (
        select reward.cash_prize from public.reward_events as reward where reward.id = claim.reward_event_id
      ) end,
      (objective.achievement->>'cash')::numeric
    ), (objective.achievement->>'xp')::integer,$updated$);

  execute replace(claim_definition, claim_anchor, $updated$  select claim.reward_event_id into v_reward_id
    from public.cyclo_stickers_achievement_claims as claim
    where claim.edition_id = p_edition and claim.sporting_director_id = v_director and claim.achievement_id = p_achievement_id;
  if found then
    if p_achievement_id = 'count-50' then
      v_reward := jsonb_set(v_reward, '{cash}', (
        select to_jsonb(reward.cash_prize) from public.reward_events as reward where reward.id = v_reward_id
      ));
    end if;
    return jsonb_build_object('alreadyClaimed', true, 'reward', v_reward, 'state', private.cyclo_stickers_state(p_edition, v_director));
  end if;$updated$);
end;
$migration$;

with standard_completion as (
  select edition.edition_id, array['achievements', (entry.position - 1)::text, 'cash'] as path
  from public.cyclo_stickers_editions as edition
  cross join lateral jsonb_array_elements(edition.configuration->'achievements')
    with ordinality as entry(achievement, position)
  where entry.achievement->>'id' = 'count-50' and entry.achievement->>'cash' = '250000'
)
update public.cyclo_stickers_editions as edition
set configuration = jsonb_set(edition.configuration, standard_completion.path, '500000'::jsonb, false)
from standard_completion
where edition.edition_id = standard_completion.edition_id;

commit;
