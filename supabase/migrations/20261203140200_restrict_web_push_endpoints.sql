begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Keep the provider allowlist in sync with lib/security/web-push-endpoint.ts.
-- Validate the raw authority to exclude user info, alternate ports and escapes.
create function private.is_allowed_web_push_endpoint(p_endpoint text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  with endpoint as (
    select lower(substring(p_endpoint collate "C" from '^https://([A-Za-z0-9.-]+)/.+$')) as hostname
  )
  select coalesce(
    char_length(p_endpoint) <= 2048
    and p_endpoint collate "C" !~ '[^!-~]'
    and p_endpoint !~ '[#<>"]'
    and strpos(p_endpoint, chr(92)) = 0
    and char_length(hostname) <= 253
    and hostname collate "C" ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?([.][a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$'
    and (
      hostname in ('fcm.googleapis.com', 'push.services.mozilla.com', 'updates.push.services.mozilla.com')
      or hostname ~ '(^|[.])(push[.]apple[.]com|notify[.]windows[.]com|wns[.]windows[.]com)$'
    ), false
  )
  from endpoint
$$;

revoke all on function private.is_allowed_web_push_endpoint(text)
  from public, anon, authenticated;

create or replace function public.upsert_current_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth_user_id uuid := auth.uid();
  v_subscription_id uuid;
begin
  if v_auth_user_id is null then
    raise exception 'Authentification requise.';
  end if;

  if not private.is_allowed_web_push_endpoint(p_endpoint)
    or p_p256dh is null
    or char_length(p_p256dh) not between 20 and 512
    or p_auth is null
    or char_length(p_auth) not between 8 and 256
  then
    raise exception 'Abonnement push invalide.';
  end if;

  -- Serialize registrations for the account so concurrent requests cannot
  -- exceed the cap. A device that is already active may refresh its keys.
  perform pg_advisory_xact_lock(hashtextextended(v_auth_user_id::text, 70130420));
  if not exists (
    select 1 from public.push_subscriptions
    where endpoint = p_endpoint and auth_user_id = v_auth_user_id and is_active
  ) and (
    select count(*) from (
      select 1 from public.push_subscriptions
      where auth_user_id = v_auth_user_id and is_active
      limit 12
    ) as devices
  ) >= 12 then
    raise exception using
      errcode = 'PT429',
      message = 'Limite de 12 appareils actifs atteinte pour les notifications.';
  end if;

  insert into public.push_subscriptions (
    auth_user_id, endpoint, p256dh, auth_key, user_agent,
    is_active, failure_count, disabled_at, updated_at
  ) values (
    v_auth_user_id, p_endpoint, p_p256dh, p_auth,
    left(nullif(btrim(p_user_agent), ''), 500),
    true, 0, null, now()
  )
  on conflict (endpoint) do update set
    auth_user_id = excluded.auth_user_id,
    p256dh = excluded.p256dh,
    auth_key = excluded.auth_key,
    user_agent = excluded.user_agent,
    is_active = true,
    failure_count = 0,
    disabled_at = null,
    updated_at = now()
  returning id into v_subscription_id;

  return v_subscription_id;
end;
$$;

notify pgrst, 'reload schema';
commit;
