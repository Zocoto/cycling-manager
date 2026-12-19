begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

do $extend_catalog$
declare
  v_constraint text;
begin
  select pg_get_expr(conbin, conrelid) into v_constraint
  from pg_constraint
  where conrelid = 'public.special_ability_catalog'::regclass
    and conname = 'special_ability_catalog_code_allowed' and contype = 'c';

  if v_constraint is null or strpos(v_constraint, '''tour_resilience''') = 0 then
    raise exception 'Unexpected special ability catalogue constraint.';
  end if;

  alter table public.special_ability_catalog drop constraint special_ability_catalog_code_allowed;
  execute format(
    'alter table public.special_ability_catalog add constraint special_ability_catalog_code_allowed check ((%s) or code in (''force_du_gabarit'', ''plume_du_peloton''))',
    v_constraint
  );
end;
$extend_catalog$;

insert into public.special_ability_catalog (code, name, effect_description, icon_key, medallion_tone)
values
  ('force_du_gabarit', 'Force du gabarit',
    'Un léger surpoids améliore la performance des sprinteurs, rouleurs et pavémen sur le plat, au sprint, sur les pavés et les chemins, ainsi qu’en contre-la-montre.',
    'iron_weight', 'steel_blue'),
  ('plume_du_peloton', 'Plume du peloton',
    'Neutralise, chez les grimpeurs et les puncheurs, la perte de puissance liée aux 2 premiers points d’IMC sous leur seuil de sous-poids, sur le plat, au sprint, sur les pavés et les chemins, ainsi qu’en contre-la-montre.',
    'feather', 'aqua');

insert into public.inventory_catalog_items (
  item_key, name, category, rarity, description, effect_summary, effect_payload, icon_key, is_consumable
)
select medal.item_key, 'Médaillon ' || ability.name, 'special_ability', 'epic',
  medal.description, ability.effect_description, jsonb_build_object('abilityCode', ability.code), 'medallion', true
from (values
  ('force_du_gabarit', 'medallion-force-du-gabarit', 'Un médaillon bleu acier gravé d’un poids en fonte.'),
  ('plume_du_peloton', 'medallion-plume-du-peloton', 'Un médaillon turquoise gravé d’une plume.')
) as medal(code, item_key, description)
join public.special_ability_catalog as ability on ability.code = medal.code;

notify pgrst, 'reload schema';
commit;
