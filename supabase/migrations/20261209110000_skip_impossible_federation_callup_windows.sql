begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Each resolved departure is a stage departure. Skip the entire country loop
-- when even this broader set cannot pass the current timing rules. Qualification,
-- per-country resolution, expiration and reconciliation still run as before.
do $migration$
declare
  v_definition text;
  v_anchor constant text := 'and (stage.departure_at > p_now or stage.departure_at is null)';
  v_replacement constant text := $window$and (
          stage.departure_at is null
          or (
            stage.departure_at > p_now
            and public.get_national_federation_callup_response_closes_at(
              v_slot.competition_code, v_slot.rider_category, stage.departure_at
            ) > p_now
            and (
              v_slot.competition_code <> 'nations_cup'
              or public.federation_selection_automatic_callup_is_due(
                v_season.id, v_slot.slot_key, v_slot.competition_code, stage.departure_at, p_now
              ) is true
            )
          )
        )$window$;
begin
  select replace(pg_get_functiondef('public.prepare_due_automatic_federation_professional_lineups(timestamptz)'::regprocedure), chr(13), '')
    into v_definition;
  if position('performance_closed_callup_slots_v1' in v_definition) = 0
    or position('public.get_national_federation_callup_response_closes_at(' in v_definition) = 0
    or position('public.federation_selection_automatic_callup_is_due(' in v_definition) = 0
    or length(v_definition) - length(replace(v_definition, v_anchor, '')) <> length(v_anchor) then
    raise exception 'Unexpected professional call-up window source; check the current scheduling rules';
  end if;
  execute replace(v_definition, v_anchor, v_replacement);
end;
$migration$;

commit;
