-- Christmas 2026 close-out. Read-only aggregate checks, no player data returned.
-- Before 00:05 Paris the ranking remains provisional and the missing counts are expected.
begin read only;
set local statement_timeout = '4s';
set local lock_timeout = '400ms';

with edition as (
  select * from public.christmas_editions where id = 'christmas-2026'
), contributors as (
  select w.edition_id, w.user_id, w.personal_lights, rank() over (order by w.personal_lights desc) as place
  from public.christmas_wallets w join edition e on e.id = w.edition_id
  where w.personal_lights > 0
), prizes as (
  select c.*, p.item_id, i.id as equipment_id
  from contributors c
  join public.christmas_contributor_prizes p on c.place between p.rank_from and p.rank_to
  join public.christmas_catalog cat on cat.id = p.item_id
  left join public.equipment_catalog_items i on i.catalog_key = cat.effect #>> '{delivery,key}'
), goals as (
  select c.edition_id, c.user_id, m.goal, m.items
  from contributors c join edition e on e.id = c.edition_id
  join public.christmas_milestones m on m.goal <= e.total_lights
), expected as (
  select edition_id, user_id, 'final:rank:' || place as source, item_id from prizes
  union all
  select edition_id, user_id, 'tree:' || goal || ':item:' || n, item
  from goals cross join lateral jsonb_array_elements_text(items) with ordinality as gift(item,n)
)
select now() at time zone 'Europe/Paris' as paris_time, e.ends_at <= now() as closed,
  e.rank_frozen_at, e.final_settled_at, e.total_lights,
  (select coalesce(sum(personal_lights),0) from contributors) as participant_lights,
  (select count(*) from contributors) as contributors,
  (select count(*) from contributors c left join public.christmas_final_ranks r using (edition_id,user_id)
   where r.lights is distinct from c.personal_lights or r.rank is distinct from c.place) as rank_mismatches,
  (select count(*) from public.christmas_final_ranks r where r.edition_id=e.id and r.delivered_at is not null) as settled,
  (select count(*) from public.christmas_final_ranks r where r.edition_id=e.id and r.last_error is not null) as failed,
  (select count(*) from goals g left join public.christmas_tree_claims t using (edition_id,user_id,goal)
   where t.claimed_at is null) as unclaimed_tiers,
  (select count(*) from expected x left join public.christmas_grants g using (edition_id,user_id,source,item_id)
   where g.delivered_at is null or g.quantity <> 1) as missing_gift_receipts,
  (select count(*) from prizes) as expected_equipment,
  (select count(*) from prizes p where exists (
    select 1 from public.sporting_directors d
    join public.team_manager_assignments a on a.sporting_director_id=d.id and a.status='active' and a.role='general_manager'
    join public.team_seasons ts on ts.team_id=a.team_id
    join public.seasons s on s.id=ts.season_id and s.status='active'
    join public.team_equipment_inventory i on i.team_season_id=ts.id and i.equipment_item_id=p.equipment_id
    where d.status='active' and d.auth_user_id=p.user_id and i.quantity>0
  )) as in_equipment_stock,
  (select count(*) from public.christmas_grants g where g.edition_id=e.id and g.delivered_at is null) as pending_grants,
  (select count(*) from public.christmas_wallets w cross join lateral jsonb_each_text(w.inventory) b
   left join public.christmas_catalog cat on cat.id=b.key
   where w.edition_id=e.id and b.value::int>0 and
    (coalesce(cat.effect #>> '{delivery,kind}', '') <> 'cosmetic'
     and b.key not in ('carnet-eclaireur','hotte-doublons','grelot-repechage','lunette-sniper-cadeaux'))) as unmapped_stock
from edition e;

commit;
