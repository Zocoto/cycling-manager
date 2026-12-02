begin;
set local lock_timeout = '500ms';
set local statement_timeout = '8s';

-- Receipts are scoped to one owner and sealed album. Replaying a request never
-- draws another card or spends the same copies twice.
create table public.cyclo_stickers_conversions (
  id uuid primary key default gen_random_uuid(),
  edition_id text not null references public.cyclo_stickers_editions on delete restrict,
  sporting_director_id uuid not null references public.sporting_directors(id) on delete cascade,
  request_id uuid not null,
  source_rarity text not null check (source_rarity in ('bronze','silver','gold')),
  target_rarity text not null check (target_rarity in ('silver','gold','holographic')),
  spent_cards integer[] not null,
  received_card_number smallint not null,
  created_at timestamptz not null default now(),
  unique (edition_id,sporting_director_id,request_id),
  foreign key (edition_id,received_card_number)
    references public.cyclo_stickers_cards(edition_id,card_number) on delete restrict,
  check (array_ndims(spent_cards)=1 and array_lower(spent_cards,1)=1
    and array_position(spent_cards,null) is null),
  check ((source_rarity='bronze' and target_rarity='silver' and cardinality(spent_cards)=10)
    or (source_rarity='silver' and target_rarity='gold' and cardinality(spent_cards)=5)
    or (source_rarity='gold' and target_rarity='holographic' and cardinality(spent_cards)=3))
);

alter table public.cyclo_stickers_conversions enable row level security;
create policy cyclo_stickers_conversions_own on public.cyclo_stickers_conversions
  for select to authenticated using (
    sporting_director_id in (
      select id from public.sporting_directors where auth_user_id=(select auth.uid())
    )
  );
revoke all on public.cyclo_stickers_conversions from public,anon,authenticated;
grant all on public.cyclo_stickers_conversions to service_role;

create function public.convert_current_cyclo_stickers_cards(
  p_edition text,
  p_source_rarity text,
  p_card_numbers integer[],
  p_request_id uuid,
  p_expected_director_id uuid
)
returns jsonb language plpgsql security definer
set search_path = ''
set lock_timeout = '500ms'
set statement_timeout = '8s'
as $$
declare
  v_director uuid := private.current_cyclo_stickers_director();
  v_cost integer;
  v_target text;
  v_cards integer[];
  v_receipt public.cyclo_stickers_conversions%rowtype;
  v_inventory public.cyclo_stickers_card_inventory%rowtype;
  v_copy record;
  v_card smallint;
  v_replay boolean := false;
begin
  if p_expected_director_id is null or p_expected_director_id<>v_director then
    raise exception using errcode='42501',message='Votre session a changé. Rechargez la page avant de continuer.';
  end if;
  if p_request_id is null or p_source_rarity is null
    or p_source_rarity not in ('bronze','silver','gold') then
    raise exception using errcode='22023',message='Conversion de cartes invalide.';
  end if;
  v_cost := case p_source_rarity when 'bronze' then 10 when 'silver' then 5 else 3 end;
  v_target := case p_source_rarity when 'bronze' then 'silver' when 'silver' then 'gold' else 'holographic' end;
  if p_card_numbers is null or array_ndims(p_card_numbers) is distinct from 1
    or array_lower(p_card_numbers,1) is distinct from 1
    or cardinality(p_card_numbers)<>v_cost
    or array_position(p_card_numbers,null) is not null
    or exists(select 1 from unnest(p_card_numbers) n where n<1 or n>32767) then
    raise exception using errcode='22023',message='Le nombre de cartes sélectionnées ne correspond pas à cette conversion.';
  end if;
  select array_agg(n order by n) into v_cards from unnest(p_card_numbers) n;

  perform private.require_cyclo_stickers_edition(p_edition);
  -- The same per-edition/per-owner lock is used by existing paste, booster,
  -- legacy and cross-season trade mutations. Never lock the catalogue stock.
  perform private.lock_cyclo_stickers_collections(p_edition,array[v_director]);
  perform private.require_cyclo_stickers_edition(p_edition);

  select * into v_receipt from public.cyclo_stickers_conversions
    where edition_id=p_edition and sporting_director_id=v_director and request_id=p_request_id;
  if found then
    if v_receipt.source_rarity<>p_source_rarity or v_receipt.spent_cards<>v_cards then
      raise exception using errcode='22023',message='Cet identifiant de conversion correspond à une autre sélection.';
    end if;
    v_replay := true;
  else
    -- Expired reservations are released through the existing common helpers.
    -- Their cross-season NOWAIT branch skips a busy foreign album safely.
    perform private.expire_cyclo_stickers_offers(p_edition,v_director);
    if exists (
      select 1 from unnest(v_cards) n
      left join public.cyclo_stickers_cards c on c.edition_id=p_edition and c.card_number=n
      where c.rarity is distinct from p_source_rarity
    ) then
      raise exception using errcode='22023',message='Sélectionnez uniquement des cartes de la même rareté et de cet album.';
    end if;

    -- Validate every requested quantity before spending a single copy. A pasted
    -- card and copies reserved by either generation of exchanges stay intact.
    for v_copy in select n as card_number,count(*)::integer as quantity
      from unnest(v_cards) n group by n order by n loop
      select * into v_inventory from public.cyclo_stickers_card_inventory
        where edition_id=p_edition and sporting_director_id=v_director
          and card_number=v_copy.card_number for update;
      if not found or v_inventory.quantity-v_inventory.reserved-v_inventory.pasted::integer<v_copy.quantity then
        raise exception using errcode='22023',message='Certaines cartes ne sont plus disponibles. Actualisez votre collection avant de réessayer.';
      end if;
    end loop;

    select card_number into v_card from public.cyclo_stickers_cards
      where edition_id=p_edition and rarity=v_target order by random() limit 1;
    if not found then
      raise exception using errcode='22023',message='Aucune carte de la rareté obtenue n’est disponible dans cet album.';
    end if;
    for v_copy in select n as card_number,count(*)::integer as quantity
      from unnest(v_cards) n group by n order by n loop
      update public.cyclo_stickers_card_inventory set quantity=quantity-v_copy.quantity
        where edition_id=p_edition and sporting_director_id=v_director
          and card_number=v_copy.card_number;
    end loop;
    insert into public.cyclo_stickers_card_inventory(edition_id,sporting_director_id,card_number,quantity)
      values(p_edition,v_director,v_card,1)
      on conflict(edition_id,sporting_director_id,card_number)
      do update set quantity=public.cyclo_stickers_card_inventory.quantity+1;
    insert into public.cyclo_stickers_conversions(
      edition_id,sporting_director_id,request_id,source_rarity,target_rarity,spent_cards,received_card_number
    ) values(p_edition,v_director,p_request_id,p_source_rarity,v_target,v_cards,v_card)
      returning * into v_receipt;
  end if;

  return jsonb_build_object('state',private.cyclo_stickers_state(p_edition,v_director),
    'conversion',jsonb_build_object('id',v_receipt.id,'editionId',v_receipt.edition_id,
      'requestId',v_receipt.request_id,'sourceRarity',v_receipt.source_rarity,
      'targetRarity',v_receipt.target_rarity,'spentCards',v_receipt.spent_cards,
      'cardNumber',v_receipt.received_card_number,'createdAt',v_receipt.created_at,
      'alreadyConverted',v_replay));
end;
$$;

revoke all on function public.convert_current_cyclo_stickers_cards(text,text,integer[],uuid,uuid)
  from public,anon,authenticated;
grant execute on function public.convert_current_cyclo_stickers_cards(text,text,integer[],uuid,uuid)
  to authenticated,service_role;
comment on table public.cyclo_stickers_conversions is
  'Immutable idempotent receipts for paid-in-cards-only upgrades within one published Cyclo-Stickers album.';
notify pgrst,'reload schema';
commit;
