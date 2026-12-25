begin;
set local lock_timeout = '500ms';
set local statement_timeout = '8s';

-- Take the former reputation contribution once at transition. It belongs to
-- the club thereafter, including if its director changes or spends points.
alter table public.fan_club_profiles
  add column legacy_supporters integer not null default 0,
  add column audience_season integer,
  add column audience_day integer,
  add column audience_breakdown jsonb,
  add column car_capacity_bonus numeric not null default 0;

-- Include existing offices whose director has never opened the page.
insert into public.fan_club_profiles(team_id)
select distinct ts.team_id from public.team_seasons ts
join public.seasons s on s.id=ts.season_id and s.status='active'
join public.team_infrastructures h on h.team_id=ts.team_id
  and h.infrastructure_code='fan_club_headquarters' and h.level>0
where ts.status='active' on conflict(team_id) do nothing;

update public.fan_club_profiles p
set legacy_supporters = round(least(1000, d.rep) * 40 + greatest(d.rep - 1000, 0) * 10)
from (
  select a.team_id, greatest(max(sd.reputation_points), 0) as rep
  from public.team_manager_assignments a
  join public.sporting_directors sd on sd.id = a.sporting_director_id and sd.status = 'active'
  where a.status = 'active' and a.role = 'general_manager'
  group by a.team_id
) d where d.team_id = p.team_id;

create function public.fan_club_teams_due()
returns table(team_id uuid)
language sql stable security definer set search_path = '' as $$
  select ts.team_id
  from public.seasons s
  join public.team_seasons ts on ts.season_id = s.id and ts.status = 'active'
  join public.team_infrastructures h on h.team_id = ts.team_id
    and h.infrastructure_code = 'fan_club_headquarters' and h.level > 0
  left join public.fan_club_profiles p on p.team_id = ts.team_id
  where s.status = 'active' and (p.audience_season is distinct from s.game_year
    or p.audience_day is distinct from s.current_day_number)
  order by ts.team_id
$$;

-- Authored articles and press/interview rewards are distinct sources. The
-- article RPC credits fans immediately, including while queued. Edits and
-- publication do not earn another award. Only fervor resets at season change.
create index media_center_articles_fan_club_idx on public.media_center_articles(team_id,season_id)
  where supporters_awarded > 0;

create function private.fan_club_media_totals(p_team_id uuid,p_season_id uuid)
returns table(fans bigint,fervor numeric)
language sql stable set search_path = '' as $$
  select interventions.fans + articles.fans, interventions.fervor + articles.fervor
  from (
    select coalesce(sum(supporter_bonus),0) as fans,
      coalesce(sum(fervor_bonus) filter(where season_id=p_season_id),0) as fervor
    from public.team_media_intervention_rewards where team_id=p_team_id
  ) interventions cross join (
    select coalesce(sum(supporters_awarded),0) as fans,
      count(*) filter(where season_id=p_season_id) as fervor
    from public.media_center_articles where team_id=p_team_id and supporters_awarded>0
  ) articles
$$;
revoke all on function private.fan_club_media_totals(uuid,uuid) from public,anon,authenticated,service_role;

-- Each conference/interview has one unique reward row. If today's snapshot
-- already exists, credit the new award immediately. Otherwise the upcoming
-- calculation will read it. Both writers take the same profile lock before
-- re-reading media totals so neither can overwrite the other's work.
create function private.credit_fan_club_intervention()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  award record;
  total numeric;
begin
  for award in
    select a.team_id, a.season_id, sum(a.supporter_bonus) as fans, sum(a.fervor_bonus) as fervor
    from fan_club_awards a
    where exists (
      select from public.team_infrastructures h where h.team_id=a.team_id
        and h.infrastructure_code='fan_club_headquarters' and h.level>0
    )
    group by a.team_id,a.season_id order by a.team_id
  loop
    insert into public.fan_club_profiles(team_id) values(award.team_id) on conflict(team_id) do nothing;
    perform 1 from public.fan_club_profiles where team_id=award.team_id for update;
    -- Carry fractions across interviews rather than rounding each separately.
    select sum(fervor_bonus) into total from public.team_media_intervention_rewards
      where team_id=award.team_id and season_id=award.season_id;
    update public.fan_club_profiles p
    set supporter_count=p.supporter_count+award.fans,
        fervor=least(100,p.fervor+round(total)-round(total-award.fervor)),updated_at=now()
    from public.seasons s
    where s.id=award.season_id and s.status='active' and p.team_id=award.team_id
      and p.audience_season=s.game_year and p.audience_day=s.current_day_number;
  end loop;
  return null;
end;
$$;
revoke all on function private.credit_fan_club_intervention() from public,anon,authenticated,service_role;
create trigger credit_fan_club_intervention after insert on public.team_media_intervention_rewards
  referencing new table as fan_club_awards
  for each statement execute function private.credit_fan_club_intervention();

-- A single club per call. Indexed paths from roster and team registration
-- avoid fetching the peloton's historical startlists or issuing a call per rider.
create function public.get_fan_club_daily_facts(p_team_id uuid, p_detail boolean default false)
returns jsonb language sql stable security definer set search_path = '' as $$
  with ctx as materialized (
    select s.id, s.game_year, s.current_day_number, ts.registration_country_id, h.level
    from public.seasons s
    join public.team_seasons ts on ts.season_id = s.id and ts.status = 'active'
    join public.team_infrastructures h on h.team_id = ts.team_id
      and h.infrastructure_code = 'fan_club_headquarters' and h.level > 0
    where ts.team_id = p_team_id and s.status = 'active'
  ), squad as materialized (
    select rc.rider_id, starts.game_year as start_year,
      coalesce(r.country_id = c.registration_country_id, false) as national
    from ctx c
    join public.rider_contracts rc on rc.team_id = p_team_id and rc.status = 'active'
    join public.riders r on r.id = rc.rider_id and r.status = 'active'
    join public.seasons starts on starts.id = rc.start_season_id and starts.game_year <= c.game_year
    join public.seasons ends on ends.id = rc.end_season_id and ends.game_year >= c.game_year
  ), entries as materialized (
    select rr.id, rr.rider_id, rr.race_registration_id
    from squad v join public.race_rosters rr on rr.rider_id = v.rider_id
    union
    select rr.id, rr.rider_id, rr.race_registration_id
    from public.team_seasons ts
    join public.race_registrations reg on reg.team_season_id = ts.id
    join public.race_rosters rr on rr.race_registration_id = reg.id
    where ts.team_id = p_team_id
  ), performances as (
    select x.rider_id,x.race_registration_id,rr.race_edition_id,
      (select max(sd.day_number) from public.stages st join public.season_days sd on sd.id = st.season_day_id
       where st.race_edition_id = rr.race_edition_id) as day,
      'race_result'::text as kind,rr.final_rank as rank, null::integer as stage_number, rr.id::text as result_id
    from entries x join public.race_results rr on rr.race_roster_id=x.id and rr.final_rank between 1 and 20
    union all
    select x.rider_id,x.race_registration_id,st.race_edition_id,sd.day_number, 'stage_result',sr.rank,st.stage_number,sr.id::text
    from entries x join public.stage_results sr on sr.race_roster_id=x.id and sr.rank between 1 and 10
    join public.stages st on st.id=sr.stage_id join public.season_days sd on sd.id=st.season_day_id
    union all
    select x.rider_id,x.race_registration_id,st.race_edition_id,sd.day_number, 'breakaway',null,st.stage_number,st.id::text || ':' || x.id::text
    from entries x join public.stage_attack_participants a on a.race_roster_id=x.id and a.participation_type='breakaway'
    join public.stages st on st.id=a.stage_id join public.season_days sd on sd.id=st.season_day_id
  ), events as (
    select jsonb_build_array(f.rider_id, s.game_year, coalesce(f.day,1), f.kind, f.rank,
      coalesce(cat.prestige_rank,4), coalesce(ts.team_id=p_team_id,false),
      coalesce(not e.is_neutral_host and coalesce(e.host_country_id,r.country_id)=ts.registration_country_id,false))
      || case when p_detail then jsonb_build_array(e.display_name, f.stage_number, f.result_id) else '[]'::jsonb end as event
    from performances f
    join public.race_registrations reg on reg.id=f.race_registration_id
    left join public.team_seasons ts on ts.id=reg.team_season_id
    join public.race_editions e on e.id=f.race_edition_id
    join public.seasons s on s.id=e.season_id
    join public.races r on r.id=e.race_id
    join public.race_categories cat on cat.id=e.race_category_id
    where (f.kind <> 'stage_result' or r.race_format='stage_race') and s.status in ('active','completed')
  )
  select jsonb_build_object(
    'season', c.game_year, 'day', c.current_day_number, 'legacy',coalesce(p.legacy_supporters,0),
    'headquarters',c.level,'specialization',spec.active_specialization_code,
    'homeLevel',coalesce(h.level,0),'homeSpecialization', hs.active_specialization_code,
    'community',coalesce(public.get_active_team_staff_talent_strength(p_team_id,'community_rider_popularity_and_fans',3),0),
    'mediaFans',coalesce(m.fans,0),'mediaFervor',coalesce(m.fervor,0),
    'events',coalesce((select jsonb_agg(event) from events),'[]'::jsonb),
    'riders',coalesce((select jsonb_agg(jsonb_build_object(
      'id', v.rider_id, 'startYear',v.start_year,'national',v.national,'media',coalesce(rp.popularity_points,0),
      'careerYears',coalesce((select jsonb_agg(s.game_year)
        from public.rider_season_ratings rt join public.seasons s on s.id=rt.season_id
        where rt.rider_id=v.rider_id and s.game_year<=c.game_year),jsonb_build_array(c.game_year))))
      from squad v left join public.rider_popularity_profiles rp on rp.rider_id=v.rider_id),'[]'::jsonb)
  )
  from ctx c
  left join public.fan_club_profiles p on p.team_id=p_team_id
  left join public.team_infrastructure_specializations spec on spec.team_id=p_team_id
    and spec.infrastructure_code='fan_club_headquarters'
  left join public.national_federation_infrastructures h on h.country_id=c.registration_country_id
    and h.infrastructure_code='home_advantage_program'
  left join public.national_federation_infrastructure_specializations hs on hs.country_id=c.registration_country_id
    and hs.infrastructure_code='home_advantage_program'
  cross join lateral private.fan_club_media_totals(p_team_id,c.id) m
$$;

-- No balance, sale or reservation is touched here. Repeated runs, competing
-- workers and results arriving after rollover cannot replace today's snapshot.
create function public.publish_fan_club_audience(
  p_team_id uuid, p_season integer, p_day integer, p_supporters integer,
  p_fervor integer, p_breakdown jsonb, p_capacity_bonus numeric, p_media_total integer
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  current_season uuid;
begin
  select s.id into current_season from public.seasons s join public.team_seasons ts on ts.season_id = s.id
    join public.team_infrastructures h on h.team_id=ts.team_id
      and h.infrastructure_code='fan_club_headquarters' and h.level>0
    where s.status='active' and s.game_year=p_season and s.current_day_number=p_day
      and ts.team_id=p_team_id and ts.status='active' for share of s;
  if not found then return false; end if;
  insert into public.fan_club_profiles(team_id) values(p_team_id) on conflict(team_id) do nothing;
  perform 1 from public.fan_club_profiles where team_id=p_team_id for update;
  if (select fans from private.fan_club_media_totals(p_team_id,current_season))
      is distinct from p_media_total then return false; end if;
  update public.fan_club_profiles
  set supporter_count=p_supporters, fervor=p_fervor, audience_breakdown=p_breakdown,
    audience_season=p_season, audience_day=p_day, car_capacity_bonus=p_capacity_bonus, updated_at=now()
  where team_id=p_team_id and (audience_season is distinct from p_season or audience_day is distinct from p_day);
  return found;
end;
$$;

revoke all on function public.fan_club_teams_due(), public.get_fan_club_daily_facts(uuid,boolean),
  public.publish_fan_club_audience(uuid,integer,integer,integer,integer,jsonb,numeric,integer) from public, anon, authenticated;
grant execute on function public.fan_club_teams_due(), public.get_fan_club_daily_facts(uuid,boolean),
  public.publish_fan_club_audience(uuid,integer,integer,integer,integer,jsonb,numeric,integer) to service_role;
notify pgrst, 'reload schema';
commit;
