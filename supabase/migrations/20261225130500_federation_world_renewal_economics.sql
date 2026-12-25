begin;
set local lock_timeout = '500ms';
set local statement_timeout = '8s';

-- Only World editions produced by an approved federation promotion switch
-- ledgers. Rebuilding an edition changes its id, so use the race and season.
create function private.federation_edition_economics_applies(
  p_race_id uuid, p_season_id uuid, p_competition_type text,
  p_grand_tour boolean, p_monument boolean, p_category_id uuid
) returns boolean language sql stable set search_path = '' as $$
  select case
    when private.federation_race_economics_applies(
      p_competition_type, p_grand_tour, p_monument, p_category_id
    ) then true
    when p_competition_type = 'standard' and not p_grand_tour and not p_monument
      and exists (select from public.race_categories where id = p_category_id and code = 'world')
    then coalesce((
      select c.action = 'promote' and c.source_category = 'continental' and c.target_category = 'world'
      from public.national_federation_race_changes c
      join public.seasons s on s.id = p_season_id and c.target_game_year <= s.game_year
      where c.race_id = p_race_id and c.status = 'approved'
      order by c.target_game_year desc limit 1
    ), false)
    else false
  end;
$$;
revoke all on function private.federation_edition_economics_applies(uuid,uuid,text,boolean,boolean,uuid)
  from public, anon, authenticated, service_role;

-- Apply exactly the same predicate to the country report and the two
-- historical aggregates in each opening grant and Office bonus calculation.
-- The World upkeep tariff does not create a new direct creation quote.
do $patch$
declare
  target regprocedure;
  body text;
  report constant regprocedure := 'public.get_federation_race_economics(uuid,uuid)'::regprocedure;
  anchor constant text := 'private.federation_race_economics_applies(';
  pair text[];
begin
  foreach target in array array[
    report, 'public.initialize_due_national_federation_accounts()'::regprocedure,
    'public.credit_federation_office_race_revenue_bonus()'::regprocedure
  ] loop
    body := replace(pg_get_functiondef(target),chr(13),'');
    if cardinality(string_to_array(body,anchor)) <> (case when target = report then 2 else 3 end) then
      raise exception 'Unexpected edition filters in %',target;
    end if;
    body := replace(body,anchor,'private.federation_edition_economics_applies(edition.race_id, edition.season_id,');
    if target = report then
      foreach pair slice 1 in array array[
        array[$old$('continental', 120, 16)$old$,$new$('continental', 120, 16), ('world', 160, 20)$new$],
        array[$old$cross join lateral private.federation_race_quote(eligible.category_code, 1, '{}'::jsonb) as price$old$,
          $new$cross join lateral (
      select case when eligible.category_code = 'world' then 160000::numeric
        else (select quote.annual_maintenance_cost from private.federation_race_quote(
          eligible.category_code, 1, '{}'::jsonb
        ) quote) end as annual_maintenance_cost
    ) as price$new$]
      ] loop
        if cardinality(string_to_array(body,pair[1])) <> 2 then
          raise exception 'Unexpected federation rates near %',left(pair[1],50);
        end if;
        body := replace(body,pair[1],pair[2]);
      end loop;
    end if;
    execute body;
  end loop;
end;
$patch$;

-- Calendar regeneration may start from a season before the promotion. The
-- edition carries World status. The original creation keeps its own category
-- and stage blueprint, which is still used to reserve the dates on renewal.
do $patch$
declare
  body text := replace(pg_get_functiondef(
    'public.provision_season_race_calendar(uuid,uuid)'::regprocedure
  ),chr(13),'');
  pair text[];
  anchor constant text := 'and c.action <> ''retire''';
begin
  if strpos(body,'case when decision.category_id is not null then ''open''') = 0 then
    raise exception 'Unexpected federation registration policy.';
  end if;
  foreach pair slice 1 in array array[
    array['case decision.code when ''continental'' then 100',
          'case decision.code when ''world'' then 200 when ''continental'' then 100'],
    array['case decision.code when ''regional'' then 16',
          'case decision.code when ''world'' then 24 when ''regional'' then 16']
  ] loop
    if cardinality(string_to_array(body,pair[1])) <> 2 then
      raise exception 'Unexpected federation calendar near %',pair[1];
    end if;
    body := replace(body,pair[1],pair[2]);
  end loop;
  execute body;

  body := pg_get_functiondef('private.activate_federation_race_changes()'::regprocedure);
  if cardinality(string_to_array(body,anchor)) <> 2 then
    raise exception 'Unexpected project activation.';
  end if;
  execute replace(body,anchor,anchor || ' and c.target_category <> ''world''');
end;
$patch$;

commit;
