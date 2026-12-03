begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Apply after the deployed API route uses record_protected_site_browser_presence.
revoke execute on function public.record_site_browser_presence(uuid)
  from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
