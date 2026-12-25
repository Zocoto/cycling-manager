begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- The electorate is readable by other members. Keep this private preference
-- separate and scoped to one director in one election, including re-runs.
create table private.federation_candidacy_declines (
  election_id uuid not null,
  sporting_director_id uuid not null,
  primary key (election_id, sporting_director_id),
  foreign key (election_id, sporting_director_id)
    references public.national_federation_electorate(election_id, sporting_director_id) on delete cascade
);
revoke all on private.federation_candidacy_declines from public, anon, authenticated, service_role;
alter table private.federation_candidacy_declines enable row level security;

-- A row is a ballot. A NULL candidate means an explicit blank. Both counts
-- of candidate votes already require a matching candidate and at least one vote.
alter table public.national_federation_votes alter column candidate_id drop not null;
comment on column public.national_federation_votes.candidate_id is
  'NULL pour un bulletin blanc. Sans bulletin, aucune ligne pour cet électeur.';

-- Share the effective phase between the dashboard and the write checks.
-- Do not run any settlement or fan out to all federations on a dashboard read.
create function private.federation_ballot_window(p_country_id uuid, p_season_id uuid)
returns table (election_id uuid, phase text, closes_at timestamptz)
language sql stable set search_path = '' as $$
  with current_ballot as (
    select e.id, e.status,
      case when e.election_type = 'exceptional' then now() < e.applications_close_at
        else s.current_day_number <= private.game_season_day_count(s.game_year) - 4 end as applying,
      case when e.election_type = 'exceptional' then e.applications_close_at
        else ((s.ends_on - 3)::timestamp at time zone 'Europe/Paris') end as apply_until,
      case when e.election_type = 'exceptional' then e.voting_close_at
        else ((s.ends_on + 1)::timestamp at time zone 'Europe/Paris') end as vote_until
    from public.seasons s
    join public.national_federation_elections e on e.country_id = p_country_id
      and e.status in ('applications','voting')
      and e.term_start_game_year between s.game_year - 1 and s.game_year + 1
    where s.id = p_season_id and s.status = 'active'
      and (
        (e.election_type = 'exceptional' and s.game_year between e.term_start_game_year and e.term_end_game_year
          and now() >= e.applications_open_at and now() < e.voting_close_at)
        or (e.election_type = 'regular' and e.election_season_id = s.id
          and e.term_start_game_year = s.game_year + 1 and mod(s.game_year,2) = 0
          and s.current_day_number between private.game_season_day_count(s.game_year) - 7
            and private.game_season_day_count(s.game_year))
      )
    order by (e.election_type = 'exceptional') desc, e.created_at desc
    limit 1
  )
  select id, case when applying then 'applications' else 'voting' end,
    case when applying then apply_until else vote_until end
  from current_ballot
  where case when applying then status = 'applications' and now() < apply_until
    else now() < vote_until end;
$$;
revoke all on function private.federation_ballot_window(uuid,uuid) from public, anon, authenticated, service_role;

create or replace function private.get_dashboard_federation_vote_reminder(
  p_team_season_id uuid, p_sporting_director_id uuid
) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('countryCode', lower(country.iso_alpha2), 'phase', ballot.phase,
    -- Older clients must not interpret an invitation to stand as an open vote.
    case when ballot.phase = 'applications' then 'applicationsCloseAt' else 'closesAt' end,
    ballot.closes_at)
  from public.team_seasons ts
  join public.countries country on country.id = ts.registration_country_id and country.is_active
  cross join lateral private.federation_ballot_window(country.id, ts.season_id) ballot
  join public.national_federation_electorate elector
    on elector.election_id = ballot.election_id and elector.team_id = ts.team_id
    and elector.sporting_director_id = p_sporting_director_id
  where ts.id = p_team_season_id
    and case when ballot.phase = 'applications' then
      not exists (
        select 1 from private.federation_candidacy_declines d
        where d.election_id = ballot.election_id and d.sporting_director_id = p_sporting_director_id
      )
      and not exists (
        select 1 from public.national_federation_candidates c
        where c.election_id = ballot.election_id and c.team_id = ts.team_id and c.withdrawn_at is null
      )
      and public.is_national_federation_candidate_eligible(ballot.election_id, ts.team_id)
    else
      not exists (
        select 1 from public.national_federation_votes v
        left join public.national_federation_candidates c on c.id = v.candidate_id and c.election_id = v.election_id
        where v.election_id = ballot.election_id and v.team_id = ts.team_id
          and (v.candidate_id is null or (c.id is not null and c.withdrawn_at is null
            and public.is_national_federation_candidate_eligible(ballot.election_id, c.team_id)))
      )
      and exists (
        select 1 from public.national_federation_candidates c
        where c.election_id = ballot.election_id and c.withdrawn_at is null
          and public.is_national_federation_candidate_eligible(ballot.election_id, c.team_id)
      )
    end;
$$;
revoke all on function private.get_dashboard_federation_vote_reminder(uuid,uuid) from public, anon, authenticated, service_role;

-- Replace the governance server's eligibility lookup with the same check plus
-- the viewer's own preference. The public electorate contains no new fields.
create function public.get_federation_candidacy_status(
  p_election_id uuid, p_team_id uuid, p_sporting_director_id uuid
) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'eligible', public.is_national_federation_candidate_eligible(e.election_id, e.team_id),
    'declined', d.election_id is not null and not exists (
      select 1 from public.national_federation_candidates c
      where c.election_id = e.election_id and c.team_id = e.team_id and c.withdrawn_at is null
    )
  )
  from public.national_federation_electorate e
  left join private.federation_candidacy_declines d using (election_id, sporting_director_id)
  where e.election_id = p_election_id and e.team_id = p_team_id
    and e.sporting_director_id = p_sporting_director_id;
$$;
revoke all on function public.get_federation_candidacy_status(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.get_federation_candidacy_status(uuid,uuid,uuid) to service_role;

-- Authorize against the actual signed-in manager, not identifiers supplied by
-- the form. Reject a stale tab if another election has taken precedence.
create function private.require_federation_elector(p_election_id uuid, p_phase text)
returns table (country_id uuid, team_id uuid, sporting_director_id uuid, team_name text,
  season_id uuid, day_number int)
language plpgsql set search_path = '' as $$
declare
  actor record;
begin
  if (select auth.uid()) is null then raise exception 'Votre session a expiré.'; end if;
  select member.country_id, member.team_id, member.sporting_director_id, member.team_name,
    s.id as season_id, s.current_day_number, ballot.closes_at
  into actor
  from public.national_federation_elections e
  join public.countries c on c.id = e.country_id and c.is_active
  join public.seasons s on s.status = 'active'
  cross join lateral private.federation_ballot_window(c.id,s.id) ballot
  cross join lateral public.get_current_federation_identity(c.iso_alpha2) member
  join public.national_federation_electorate elector
    on elector.election_id = e.id and elector.team_id = member.team_id
    and elector.sporting_director_id = member.sporting_director_id
  where e.id = p_election_id and e.id = ballot.election_id and ballot.phase = p_phase
    and e.status in ('applications','voting') and member.country_id = c.id
  for share of e;
  if not found then raise exception 'Ce scrutin ne vous est pas accessible ou cette phase est terminée.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_election_id::text || ':' || actor.team_id::text, 0)
  );
  if clock_timestamp() >= actor.closes_at then raise exception 'Cette phase du scrutin est terminée.'; end if;
  return query select actor.country_id, actor.team_id, actor.sporting_director_id,
    actor.team_name, actor.season_id, actor.current_day_number::int;
end;
$$;
revoke all on function private.require_federation_elector(uuid,text) from public, anon, authenticated, service_role;

create function public.decline_national_federation_candidacy(p_election_id uuid)
returns void language plpgsql security definer set search_path = '' set statement_timeout = '4s' as $$
declare
  actor record;
begin
  select * into strict actor from private.require_federation_elector(p_election_id, 'applications');
  if public.is_national_federation_candidate_eligible(p_election_id, actor.team_id) is not true then
    raise exception 'Vous ne pouvez pas vous présenter à cette élection.';
  end if;
  if exists (select 1 from public.national_federation_candidates c
      where c.election_id = p_election_id and c.team_id = actor.team_id and c.withdrawn_at is null) then
    raise exception 'Votre candidature est déjà déposée.';
  end if;
  insert into private.federation_candidacy_declines(election_id,sporting_director_id)
    values (p_election_id, actor.sporting_director_id) on conflict do nothing;
end;
$$;
revoke all on function public.decline_national_federation_candidacy(uuid) from public, anon, service_role;
grant execute on function public.decline_national_federation_candidacy(uuid) to authenticated;

create function public.cast_national_federation_ballot(
  p_election_id uuid, p_candidate_id uuid, p_blank boolean
) returns uuid language plpgsql security definer set search_path = '' set statement_timeout = '4s' as $$
declare
  actor record;
  vote_id uuid;
begin
  if p_blank is distinct from (p_candidate_id is null) then
    raise exception 'Choisissez un candidat ou le vote blanc.';
  end if;
  select * into strict actor from private.require_federation_elector(p_election_id, 'voting');
  if not exists (
    select 1 from public.national_federation_candidates c
    where c.election_id = p_election_id and c.withdrawn_at is null
      and (p_blank or c.id = p_candidate_id)
      and public.is_national_federation_candidate_eligible(p_election_id, c.team_id)
  ) then raise exception 'Cette candidature n’est pas valide pour ce scrutin.'; end if;

  insert into public.national_federation_votes as ballot (
    election_id, candidate_id, team_id, sporting_director_id, cast_at
  ) values (p_election_id, p_candidate_id, actor.team_id, actor.sporting_director_id, now())
  on conflict (election_id,team_id) do update
    set candidate_id = excluded.candidate_id, cast_at = excluded.cast_at
    where ballot.sporting_director_id = excluded.sporting_director_id
  returning id into strict vote_id;

  -- Same public participation record for either choice, even when changing it.
  insert into public.national_federation_journal_entries (
    country_id, season_id, day_number, category, title, detail, source_reference
  ) values (
    actor.country_id, actor.season_id, actor.day_number, 'governance', 'Participation au scrutin',
    actor.team_name || ' a enregistré sa voix. Le choix reste secret jusqu’à la clôture.',
    'federation-election:' || p_election_id::text || ':vote:' || actor.team_id::text
  ) on conflict (source_reference) do nothing;
  return vote_id;
end;
$$;
revoke all on function public.cast_national_federation_ballot(uuid,uuid,boolean) from public, anon, service_role;
grant execute on function public.cast_national_federation_ballot(uuid,uuid,boolean) to authenticated;

notify pgrst, 'reload schema';
commit;
