begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

create table private.public_activity_budgets (
  purpose text not null check (purpose in ('presence', 'web-vitals')),
  client_hash text not null check (client_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  used integer not null check (used between 1 and 320),
  primary key (purpose, client_hash)
);

create index public_activity_budgets_window_idx
  on private.public_activity_budgets(window_started_at);
alter table private.public_activity_budgets enable row level security;
revoke all on private.public_activity_budgets from public, anon, authenticated, service_role;

create function private.consume_public_activity_budget(
  p_purpose text,
  p_client_hash text,
  p_window_started_at timestamptz,
  p_units integer,
  p_limit integer
) returns boolean
language plpgsql
set search_path = ''
as $$
begin
  insert into private.public_activity_budgets as budget (
    purpose, client_hash, window_started_at, used
  ) values (p_purpose, p_client_hash, p_window_started_at, p_units)
  on conflict (purpose, client_hash) do update
  set window_started_at = excluded.window_started_at,
      used = case
        when budget.window_started_at < excluded.window_started_at then excluded.used
        else budget.used + excluded.used
      end
  where budget.window_started_at < excluded.window_started_at
     or (budget.window_started_at = excluded.window_started_at
         and budget.used + excluded.used <= p_limit);

  return found;
end;
$$;

revoke all on function private.consume_public_activity_budget(text,text,timestamptz,integer,integer)
  from public, anon, authenticated, service_role;

create function public.record_protected_site_browser_presence(
  p_browser_id uuid, p_auth_user_id uuid, p_client_hash text
) returns jsonb
language plpgsql
security definer
set search_path = ''
set lock_timeout = '500ms'
set statement_timeout = '3s'
as $$
declare
  v_now timestamptz := statement_timestamp();
  v_players jsonb;
  v_visitors integer;
begin
  if p_browser_id is null or p_client_hash is null or p_client_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid presence input';
  end if;
  if not private.consume_public_activity_budget(
    'presence', p_client_hash, date_trunc('minute', v_now), 1, 60
  ) then
    return null;
  end if;

  insert into public.site_browser_presence as presence (browser_id, auth_user_id, last_seen_at)
  values (p_browser_id, p_auth_user_id, v_now)
  on conflict (browser_id) do update
  set auth_user_id = excluded.auth_user_id, last_seen_at = excluded.last_seen_at
  where presence.last_seen_at < v_now - interval '2 minutes'
     or presence.auth_user_id is distinct from excluded.auth_user_id;

  select count(*) into v_visitors
  from public.site_browser_presence
  where auth_user_id is null and last_seen_at >= v_now - interval '15 minutes';

  with recent_users as (
    select auth_user_id from public.player_daily_activity
    where last_seen_at >= v_now - interval '15 minutes'
    union
    select auth_user_id from public.site_browser_presence
    where auth_user_id is not null and last_seen_at >= v_now - interval '15 minutes'
  ), players as (
    select director.id, director.display_name, director.username
    from recent_users
    join public.sporting_directors director on director.auth_user_id = recent_users.auth_user_id
    where director.status = 'active'
      and not exists (
        select 1 from public.alpha_bot_managers bot where bot.sporting_director_id = director.id
      )
  )
  select coalesce(jsonb_agg(
    jsonb_build_object('id', id, 'name', coalesce(nullif(btrim(display_name), ''), username))
    order by display_name, id
  ), '[]'::jsonb) into v_players from players;

  return jsonb_build_object(
    'players', v_players, 'visitors', v_visitors, 'total', jsonb_array_length(v_players) + v_visitors
  );
end;
$$;

create function public.record_protected_web_performance_samples(
  p_samples jsonb, p_deployment text, p_client_hash text
) returns integer
language plpgsql
security definer
set search_path = ''
set lock_timeout = '500ms'
set statement_timeout = '3s'
as $$
declare
  v_count integer;
begin
  if p_client_hash is null or p_client_hash !~ '^[0-9a-f]{64}$'
     or jsonb_typeof(p_samples) is distinct from 'array' then
    raise exception 'Invalid web performance input';
  end if;
  v_count := jsonb_array_length(p_samples);
  if v_count < 1 or v_count > 10 or exists (
    select 1 from jsonb_array_elements(p_samples) as sample
    where sample->>'source' is distinct from 'web'
  ) then
    raise exception 'Invalid web performance batch';
  end if;
  if not private.consume_public_activity_budget(
    'web-vitals', p_client_hash,
    date_trunc('day', statement_timestamp() at time zone 'UTC') at time zone 'UTC',
    v_count, 320
  ) then
    return 0;
  end if;

  return public.record_performance_samples(p_samples, p_deployment);
end;
$$;

revoke all on function
  public.record_protected_site_browser_presence(uuid,uuid,text),
  public.record_protected_web_performance_samples(jsonb,text,text)
from public, anon, authenticated;
grant execute on function
  public.record_protected_site_browser_presence(uuid,uuid,text),
  public.record_protected_web_performance_samples(jsonb,text,text)
to service_role;

-- This cron already runs daily. Keep cleanup off every public presence request.
create or replace function public.prune_performance_samples()
returns integer
language plpgsql
security definer
set search_path = ''
set lock_timeout = '1s'
set statement_timeout = '10s'
as $$
declare
  v_count integer;
begin
  delete from public.performance_samples where recorded_at < now() - interval '14 days';
  get diagnostics v_count = row_count;
  delete from public.performance_sample_budgets where day < current_date - 14;

  delete from public.site_browser_presence as presence
  where presence.browser_id in (
    select expired.browser_id
    from public.site_browser_presence as expired
    where expired.last_seen_at < now() - interval '1 day'
    order by expired.last_seen_at
    limit 5000
    for update skip locked
  );
  delete from private.public_activity_budgets as budget
  where (budget.purpose, budget.client_hash) in (
    select expired.purpose, expired.client_hash
    from private.public_activity_budgets as expired
    where expired.window_started_at < now() - interval '2 days'
    order by expired.window_started_at
    limit 5000
    for update skip locked
  );

  return v_count;
end;
$$;

notify pgrst, 'reload schema';
commit;
