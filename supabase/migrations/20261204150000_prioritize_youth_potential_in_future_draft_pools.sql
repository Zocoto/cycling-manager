begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';
set local application_name = 'cyclostratege-draft-youth-potential';

do $draft_score_baseline$
begin
  if md5(replace(pg_get_functiondef('public.calculate_season_draft_score_for_edition(jsonb,integer,integer,integer)'::regprocedure), chr(13), ''))
    is distinct from '485eb10f0e5e396019bbe66993b5dca5' then
    raise exception 'Draft score source changed. Review before applying the S7 scoring rule.';
  end if;
end;
$draft_score_baseline$;

-- Preserve the published S5 and S6 rules, including a possible append to their pools.
create or replace function public.calculate_season_draft_score_for_edition(
  p_rating jsonb, p_potential integer, p_age integer, p_game_year integer
) returns numeric language sql immutable set search_path = '' as $$
  select case when p_game_year >= 6 then (
    with r as (
      select coalesce((p_rating->>'mountain')::numeric, 0) mo,
        coalesce((p_rating->>'hills')::numeric, 0) val,
        coalesce((p_rating->>'time_trial')::numeric, 0) clm,
        coalesce((p_rating->>'cobbles')::numeric, 0) pav,
        coalesce((p_rating->>'sprint')::numeric, 0) spr,
        coalesce((p_rating->>'acceleration')::numeric, 0) acc,
        coalesce((p_rating->>'downhill')::numeric, 0) des,
        coalesce((p_rating->>'endurance')::numeric, 0) endurance,
        coalesce((p_rating->>'resistance')::numeric, 0) res,
        coalesce((p_rating->>'recovery')::numeric, 0) rec,
        coalesce((p_rating->>'breakaway')::numeric, 0) bar,
        coalesce((p_rating->>'prologue')::numeric, 0) pro
    )
    select round(
      0.90 * greatest(mo, val, clm, pav, spr)
      + 0.10 * ((mo + val + clm + pav + spr + acc + des + endurance + res + rec + bar + pro) / 12)
      + case when p_game_year >= 7 then
        ((32 - least(32, greatest(20, coalesce(p_age, 32))))::numeric / 12)
        * (2.5 + 6.0 * (least(8, greatest(1, coalesce(p_potential, 1))) - 1) / 7)
        else 0 end,
      3
    )
    from r
  ) else public.calculate_season_draft_score(p_rating, p_potential, p_age) end;
$$;

comment on function public.calculate_season_draft_score_for_edition(jsonb,integer,integer,integer) is
  'S7+ adds a development bonus of up to 8.5 points to the S6 performance score. The bonus depends on potential and tapers from age 20 to zero at 32. Previous scoring rules are preserved.';

commit;
