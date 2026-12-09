begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- A scalar probe preserves the exact EXISTS predicate and keeps the planner
-- from hashing historical physical effects for the whole database.
do $migration$
declare
  definition text := replace(pg_get_functiondef('public.get_due_national_championship_edition_ids(uuid,text,timestamptz)'::regprocedure), chr(13), '');
  anchor constant text := E'where e.status <> ''completed'' or exists (\n    select 1';
  suffix constant text := E'  )\n  order by e.id limit 250;';
begin
  if position('arrived as materialized' in definition) = 0
    or length(definition) - length(replace(definition, anchor, '')) <> length(anchor)
    or length(definition) - length(replace(definition, suffix, '')) <> length(suffix) then
    raise exception 'Unexpected due championship ledger lookup.';
  end if;
  definition := replace(definition, anchor, E'where e.status <> ''completed'' or coalesce((\n    select true');
  execute replace(definition, suffix, E'    limit 1\n  ), false)\n  order by e.id limit 250;');
end;
$migration$;

commit;
