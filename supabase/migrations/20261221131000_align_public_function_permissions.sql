begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';
set local search_path = pg_catalog;

-- The default EXECUTE grant was corrected for new routines in 20261203140000.
-- For legacy routines, keep the application roles' existing rights explicit.
-- Leave the deliberate public grants (news, release, referral, opt-out) alone.
grant execute on function public.get_team_welcome_center_level(uuid)
  to authenticated, service_role;
revoke execute on function public.get_team_welcome_center_level(uuid)
  from public, anon;

-- Restrict this catch-up to non-extension, privileged trigger functions that
-- still inherit EXECUTE from PUBLIC. No trigger is dropped or disabled.
do $permissions$
declare
  fn record;
begin
  for fn in
    select p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and p.prosecdef
      and p.prorettype = 'trigger'::regtype
      and not exists (
        select 1 from pg_depend d
        where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e'
      )
      and exists (
        select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) e
        where e.grantee = 0 and e.privilege_type = 'EXECUTE'
      )
  loop
    execute format('grant execute on function %s to authenticated, service_role', fn.signature);
    execute format('revoke execute on function %s from public, anon', fn.signature);
  end loop;
end
$permissions$;

notify pgrst, 'reload schema';
commit;
