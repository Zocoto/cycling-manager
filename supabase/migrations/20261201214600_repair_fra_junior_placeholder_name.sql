begin;
set local lock_timeout = '500ms';
set local statement_timeout = '4s';

-- Identity correction only. Keep the candidate/academy IDs, nationality,
-- contract, attributes, morale and all sporting history unchanged.
do $repair_name$
declare
  v_candidate public.youth_scouting_candidates%rowtype;
  v_academy public.youth_academy_riders%rowtype;
  v_candidate_before jsonb;
  v_academy_before jsonb;
begin
  select * into v_candidate from public.youth_scouting_candidates
    where id='4b26bbf9-a9dc-4ee9-b353-92a2c6ea67b9'::uuid for update;
  select * into v_academy from public.youth_academy_riders
    where id='29a395a4-e321-428b-952d-91cc760af3ac'::uuid for update;
  -- A fresh installation does not contain this historical player record.
  if v_candidate.id is null and v_academy.id is null then return; end if;
  if v_candidate.id is null or v_academy.id is null
    or v_academy.candidate_id is distinct from v_candidate.id
    or v_academy.team_id is distinct from '35061203-aa19-4986-83e1-b227cea4ecb5'::uuid
    or v_candidate.country_id is distinct from '0844f684-e83e-48c5-8b6b-8792c0b446ce'::uuid
    or v_academy.country_id is distinct from v_candidate.country_id
    or v_candidate.last_name is distinct from 'Benmoussa'
    or v_academy.last_name is distinct from 'Benmoussa'
    or v_candidate.first_name not in('Unknown','Fakhreddine')
    or v_academy.first_name not in('Unknown','Fakhreddine')
    or not exists(select 1 from public.youth_scouting_missions mission
      where mission.id=v_candidate.mission_id and mission.team_id=v_academy.team_id) then
    raise exception 'Unexpected junior identity; no name was changed.';
  end if;
  v_candidate_before := to_jsonb(v_candidate)-'first_name'-'updated_at';
  v_academy_before := to_jsonb(v_academy)-'first_name'-'updated_at';
  if v_candidate.first_name='Unknown' then
    update public.youth_scouting_candidates set first_name='Fakhreddine'
      where id=v_candidate.id returning * into v_candidate;
  end if;
  if v_academy.first_name='Unknown' then
    update public.youth_academy_riders set first_name='Fakhreddine'
      where id=v_academy.id returning * into v_academy;
  end if;
  if v_candidate_before is distinct from to_jsonb(v_candidate)-'first_name'-'updated_at'
    or v_academy_before is distinct from to_jsonb(v_academy)-'first_name'-'updated_at' then
    raise exception 'The name repair changed unrelated junior data.';
  end if;
end;
$repair_name$;

commit;
