// Isolated compatibility harness: fixtures exist only in an in-memory PostgreSQL.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const {PGlite}=await import(pathToFileURL(process.argv[2]??'C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js').href);
const db=new PGlite();
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
let checks=0,request=10000;
const check=(actual,expected,label)=>{assert.deepEqual(actual,expected,label);checks++;};
const scalar=async(sql,params=[])=>Object.values((await db.query(sql,params)).rows[0])[0];
const number=async(sql,params=[])=>Number(await scalar(sql,params));
const stock=item=>number("select coalesce((inventory->>$1)::integer,0)from christmas_wallets where user_id=$2",[item,id(1)]);
const gift=(source,item,quantity=1)=>db.query('select private.christmas_gift($1,$2,$3,$4)',[id(1),source,item,quantity]);
async function action(kind,payload={}){return scalar('select christmas_action($1,$2,$3,$4::jsonb)',[id(1),id(request++),kind,JSON.stringify(payload)]);}
async function rejects(fn,pattern){await assert.rejects(fn,pattern);checks++;}
try{
await db.exec(`set timezone='UTC';create role anon;create role authenticated;create role service_role;
create schema auth;create schema private;create table auth.users(id uuid primary key);
create function auth.uid()returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table private.test_time(at timestamptz);insert into private.test_time values('2026-12-01 10:00Z');
create function private.test_now()returns timestamptz language sql stable as $$select at from private.test_time$$;
create table sporting_directors(id uuid primary key,auth_user_id uuid,status text,display_name text,username text,avatar_key text,country_id uuid,avatar_frame_key text,is_email_visible boolean default false,updated_at timestamptz default now());
create table teams(id uuid primary key,status text);create table team_manager_assignments(team_id uuid,sporting_director_id uuid,status text,role text);
create table seasons(id uuid primary key,game_year integer,status text,current_day_number integer);
create table team_seasons(id uuid primary key,team_id uuid,season_id uuid,status text default 'active',cash_balance numeric default 100000,currency text default 'EUR');
create table riders(id uuid primary key,first_name text,last_name text,status text);create table rider_contracts(team_id uuid,rider_id uuid,status text);
create table inventory_catalog_items(id uuid primary key default gen_random_uuid(),item_key text unique,name text,category text,rarity text,description text default '',effect_summary text default '',effect_payload jsonb default '{}',icon_key text,is_consumable boolean default true,status text default 'active',created_at timestamptz default now(),updated_at timestamptz default now());
create table team_item_inventory(id uuid primary key default gen_random_uuid(),team_season_id uuid,inventory_item_id uuid references inventory_catalog_items(id),quantity integer not null default 1 check(quantity>0),acquisition_source text,acquired_at timestamptz default now(),updated_at timestamptz default now(),unique(team_season_id,inventory_item_id));
create table daily_reward_catalog(reward_key text primary key,name text,description text,effect_summary text,importance smallint,effect_kind text,effect_payload jsonb default '{}',icon_key text,is_active boolean default true);
create table daily_reward_inventory(id uuid primary key default gen_random_uuid(),sporting_director_id uuid,team_season_id uuid,source_claim_id uuid,source_referral_reward_id uuid,source_auction_compensation_id uuid,source_longevity_trophy_reward_id uuid,source_international_selection_compensation_id uuid,source_race_incident_compensation_id uuid,source_season_gala_reward_id uuid,reward_key text references daily_reward_catalog(reward_key),status text default 'available',expires_after_game_year integer default 2147483647,acquired_at timestamptz default now(),used_at timestamptz,usage_payload jsonb default '{}',constraint daily_reward_inventory_exactly_one_source check(num_nonnulls(source_claim_id,source_referral_reward_id,source_auction_compensation_id,source_longevity_trophy_reward_id,source_international_selection_compensation_id,source_race_incident_compensation_id,source_season_gala_reward_id)=1));
create table equipment_catalog_items(id uuid primary key default gen_random_uuid(),catalog_key text unique,name text,slot_type text,status text default 'active',supplier_key text,supplier_name text,description text,price numeric default 0,rarity text,image_path text,effect_summary text,effect_payload jsonb default '{}',acquisition_channel text default 'commercial',created_at timestamptz default now(),updated_at timestamptz default now());
create table team_equipment_inventory(id uuid primary key default gen_random_uuid(),team_season_id uuid,equipment_item_id uuid references equipment_catalog_items(id),quantity integer default 1 check(quantity>0),last_purchase_price numeric default 0,acquired_at timestamptz default now(),updated_at timestamptz default now(),unique(team_season_id,equipment_item_id));
create table cyclo_stickers_editions(edition_id text primary key,source_season_id uuid,collection_season_id uuid,snapshot_sha256 text,snapshot jsonb,configuration jsonb,installed_at timestamptz default now());
create table cyclo_stickers_boosters(id uuid primary key default gen_random_uuid(),sporting_director_id uuid,collection_season_id uuid,acquisition_source text,source_reference text,awarded_on date,acquired_at timestamptz default now(),opened_at timestamptz,unique(sporting_director_id,acquisition_source,source_reference));
create table cyclo_stickers_cards(edition_id text,card_number smallint,card_id text,rarity text,profile_key text,kind text,primary key(edition_id,card_number));
create table cyclo_stickers_collections(edition_id text,sporting_director_id uuid,accepted_trade_count integer default 0,primary key(edition_id,sporting_director_id));
create table cyclo_stickers_card_inventory(edition_id text,sporting_director_id uuid,card_number smallint,quantity integer default 0,pasted boolean default false,reserved integer default 0,primary key(edition_id,sporting_director_id,card_number),foreign key(edition_id,card_number)references cyclo_stickers_cards,check(quantity>=0 and reserved>=0 and quantity>=reserved+pasted::integer));
create function private.lock_cyclo_stickers_collections(text,uuid[])returns void language plpgsql as $$begin return;end$$;
create table halloween_wallets(edition_id text,user_id uuid,inventory jsonb default '{}',cosmetics jsonb default '{}',primary key(edition_id,user_id));
create table halloween_catalog(id text primary key,kind text,effect jsonb default '{}');create table halloween_curses(edition_id text,user_id uuid,kind text,expires_at timestamptz);
create function public.save_sporting_director_avatar_cosmetics(p_user uuid,p_display_name text,p_country uuid,p_avatar text,p_frame text,p_email_visible boolean,p_items text[])returns void language plpgsql as $$begin
 update public.sporting_directors set display_name=p_display_name,country_id=p_country,avatar_key=split_part(p_avatar,'~halloween~',1),avatar_frame_key=p_frame,is_email_visible=p_email_visible where auth_user_id=p_user;
end$$;
create table stages(id uuid primary key,race_edition_id uuid,season_day_id uuid,status text,stage_number integer,name text);
create table race_editions(id uuid primary key,race_id uuid,season_id uuid,status text,category_id uuid,race_category_id uuid,display_name text);
create table season_days(id uuid primary key,season_id uuid,day_number integer,calendar_date date,status text);
create table races(id uuid primary key,name text,race_format text,category_id uuid);create table race_categories(id uuid primary key,code text);
create table race_registrations(id uuid primary key,race_edition_id uuid,team_season_id uuid,status text);create table race_rosters(id uuid primary key,race_registration_id uuid,rider_id uuid,status text);
create table staff_contracts(id uuid primary key,team_season_id uuid,team_id uuid,staff_member_id uuid,status text);create table staff_members(id uuid primary key,role text,level integer,first_name text,last_name text);
create table stage_reconnaissances(id uuid primary key default gen_random_uuid(),team_season_id uuid,season_id uuid,target_stage_id uuid,preparer_contract_id uuid,preparer_level smallint default 0,preparer_bonus_percentage numeric default 0,base_bonus_points numeric default 2,bonus_points numeric default 2,category_code text,race_format text,start_day_number smallint,end_day_number smallint,total_price numeric,status text default 'planned',created_at timestamptz default now(),completed_at timestamptz);
create table stage_reconnaissance_riders(id uuid primary key default gen_random_uuid(),reconnaissance_id uuid,rider_id uuid,form_camp_id uuid,created_at timestamptz default now(),unique(reconnaissance_id,rider_id));
create table private.recon_calls(id uuid primary key default gen_random_uuid(),stage_id uuid,riders uuid[],start_day integer,preparer uuid,actor uuid);
create function public.book_current_team_stage_reconnaissance(p_stage_id uuid,p_rider_ids uuid[],p_start_day_number integer,p_preparer_contract_id uuid default null)returns uuid language plpgsql as $$declare v_id uuid:=gen_random_uuid();v_team_season uuid;v_season uuid;v_rider uuid;begin
 if p_stage_id is null or cardinality(p_rider_ids)=0 then raise exception 'Reconnaissance native invalide.';end if;
 select ts.id,ts.season_id into strict v_team_season,v_season from public.team_seasons ts join public.team_manager_assignments a on a.team_id=ts.team_id join public.sporting_directors d on d.id=a.sporting_director_id join public.seasons s on s.id=ts.season_id and s.status='active'where d.auth_user_id=auth.uid();
 insert into private.recon_calls values(v_id,p_stage_id,p_rider_ids,p_start_day_number,p_preparer_contract_id,auth.uid());
 insert into public.stage_reconnaissances(id,team_season_id,season_id,target_stage_id,start_day_number,end_day_number,total_price,category_code,race_format)values(v_id,v_team_season,v_season,p_stage_id,p_start_day_number,p_start_day_number+1,10000,'elite','stage_race');
 foreach v_rider in array p_rider_ids loop insert into public.stage_reconnaissance_riders(reconnaissance_id,rider_id,form_camp_id)values(v_id,v_rider,gen_random_uuid());end loop;return v_id;
end$$;
create function public.get_race_preparer_rider_capacity(uuid)returns integer language sql as $$select 10$$;
create function public.calculate_stage_reconnaissance_cost(text,text)returns numeric language sql as $$select 10000::numeric$$;
create function public.is_race_registration_preparable(uuid)returns boolean language sql as $$select true$$;
`);
for(let n=1;n<=2;n++){
 await db.query('insert into auth.users values($1)',[id(n)]);
 await db.query("insert into sporting_directors(id,auth_user_id,status,display_name,username,avatar_key)values($1,$2,'active',$3,$3,'avatar:fixture')",[id(100+n),id(n),'DS'+n]);
 await db.query("insert into teams values($1,'active')",[id(200+n)]);
 await db.query("insert into team_manager_assignments values($1,$2,'active','general_manager')",[id(200+n),id(100+n)]);
}
await db.query("insert into seasons values($1,4,'completed',28),($2,5,'active',12)",[id(400),id(500)]);
await db.query('insert into team_seasons(id,team_id,season_id)values($1,$2,$3),($4,$5,$3)',[id(301),id(201),id(500),id(302),id(202)]);
await db.exec("insert into inventory_catalog_items(item_key,name)values('personality-reroll','Boussole de caractère'),('potential-notebook','Carnet de potentiel');insert into daily_reward_catalog(reward_key,name,effect_kind)values('scouting-week-20','Réseau prioritaire','scouting_boost'),('talent-revealed','Talent révélé','special_ability');");
await db.query("insert into cyclo_stickers_editions values('cyclo-stickers-s5-s4-final-v1',$1,$2,repeat('a',64),'{}','{\"enabled\":true,\"publicApproved\":true}',now())",[id(400),id(500)]);
await db.exec("insert into cyclo_stickers_cards(edition_id,card_number,card_id,rarity,profile_key)select 'cyclo-stickers-s5-s4-final-v1',n,'card-'||n,case when n<=2 then 'silver'when n=3 then 'gold'when n=4 then 'holographic'else 'bronze'end,'climber'from generate_series(1,5)n");
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(1)]);
// Exercise the real pre-existing avatar guards and save function with the new
// Christmas trigger, so preserving Halloween is not tested through a mock.
const halloweenAvatarSource=readFileSync(new URL('../supabase/migrations/20261008210400_halloween_avatars_and_longevity.sql',import.meta.url),'utf8');
await db.exec(halloweenAvatarSource.slice(halloweenAvatarSource.indexOf('create function public.apply_halloween_avatar()'),halloweenAvatarSource.indexOf('-- Patch the current training implementation')));
const halloweenSaveSource=readFileSync(new URL('../supabase/migrations/20261010180000_halloween_avatar_wardrobe.sql',import.meta.url),'utf8');
await db.exec(halloweenSaveSource.slice(halloweenSaveSource.indexOf('create function public.save_sporting_director_avatar_cosmetics('),halloweenSaveSource.indexOf("notify pgrst")).replace('create function public.save_','create or replace function public.save_'));
for(const migration of ['20261127190000_create_christmas_event.sql','20261127191000_connect_christmas_rewards_and_avatars.sql','20261202150000_buy_christmas_tree_lights.sql','20261205183000_show_delivered_christmas_consumables.sql'])await db.exec(readFileSync(new URL('../supabase/migrations/'+migration,import.meta.url),'utf8').replaceAll('clock_timestamp()','private.test_now()'));
await action('join');
check(await number('select count(*)from christmas_catalog'),34,'All pilot objects and contributor equipment seeded');
check(await number('select count(*)from christmas_advent'),24,'Advent catalogue seeded');
check(await number('select count(*)from christmas_milestones'),9,'Community tiers seeded');
await gift('fixture-personality','personality-reroll',2);await gift('fixture-personality','personality-reroll',2);await gift('fixture-potential','potential-notebook');
check(await number("select quantity from team_item_inventory i join inventory_catalog_items c on c.id=i.inventory_item_id where c.item_key='personality-reroll'"),2,'Ordinary items use real aggregated inventory and deliver once');
check(await number("select quantity from team_item_inventory i join inventory_catalog_items c on c.id=i.inventory_item_id where c.item_key='potential-notebook'"),1,'Potential notebook uses existing item');
check(await stock('personality-reroll'),0,'Native ordinary reward has no duplicate event stock');
await gift('fixture-talent','talent-revealed',3);await gift('fixture-scouting','boussole-polaire');
check(await number('select count(*)from daily_reward_inventory'),4,'Native daily reward inventory receives every quantity');
check(await number("select count(*)from daily_reward_inventory where expires_after_game_year=2147483647 and status='available' and source_christmas_grant_id is not null"),4,'Native consumables remain persistent with Christmas provenance');
await gift('fixture-packs','booster-noel',2);await gift('fixture-packs','booster-noel',2);
check(await number('select count(*)from cyclo_stickers_boosters'),2,'Real unopened packs are idempotent');
check(await scalar('select bool_and(collection_season_id=$1 and opened_at is null)from cyclo_stickers_boosters',[id(500)]),true,'Christmas packs target the S4 collection in S5');
const christmasState=()=>scalar('select public.get_current_christmas_state()');
check((await christmasState()).deliveredInventory,{'boussole-polaire':1,'talent-revealed':3,'booster-noel':2},'Existing grants appear in the village');
check((await christmasState()).purchasedLights,0,'Native stock preserves purchased lights');
await db.exec("update private.test_time set at='2026-12-05 10:00Z'");
await action('advent',{day:5});
check((await christmasState()).deliveredInventory['boussole-polaire'],2,'Opening J5 immediately exposes the native Compass');
check(await stock('boussole-polaire'),0,'J5 never creates a second consumable in the event wallet');
await db.exec("update daily_reward_inventory set status='used' where source_christmas_grant_id=(select id from christmas_grants where source='fixture-scouting'); update cyclo_stickers_boosters set opened_at=now() where source_reference='fixture-packs:1';");
check((await christmasState()).deliveredInventory,{'boussole-polaire':1,'talent-revealed':3,'booster-noel':1},'Consumed gifts no longer count as available');
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(2)]);
check((await christmasState()).deliveredInventory,{},'The read model only exposes stock of the authenticated player');
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(1)]);
await db.exec("update private.test_time set at='2026-12-01 10:00Z'");
for(const item of ['cuissard-quatre-saisons','cadre-traineau-renne','bonnet-course-noel','gants-dernier-relais'])await gift('fixture-'+item,item);
check(await number('select sum(quantity)from team_equipment_inventory'),4,'Four contributor prizes become real rider equipment');
check(await scalar("select effect_payload->>'ignoreWeatherPenalties'from equipment_catalog_items where catalog_key='christmas-2026-cuissard-quatre-saisons'"),'true','Four Seasons shorts wire the real weather flag');
check(await scalar("select effect_payload->'ratingBonuses'from equipment_catalog_items where catalog_key='christmas-2026-cadre-traineau-renne'"),{mountain:2,endurance:3,resistance:3,recovery:3},'Sleigh frame preserves validated bonuses');
await db.query("update team_manager_assignments set status='inactive'where sporting_director_id=$1",[id(101)]);
await rejects(()=>gift('fixture-missing-team','booster-noel'),/équipe active/);
check(await number("select count(*)from christmas_grants where source='fixture-missing-team'"),0,'Failed native delivery rolls back its receipt');
await db.query("update team_manager_assignments set status='active'where sporting_director_id=$1",[id(101)]);
await gift('fixture-missing-team','booster-noel');check(await number('select count(*)from cyclo_stickers_boosters'),3,'Failed delivery can retry after context is restored');
await gift('fixture-hat','bonnet-relais');await db.exec("insert into halloween_catalog values('pocket-bat','cosmetic','{\"slot\":\"accessory\"}')");
await db.query("insert into halloween_wallets values('halloween-2026',$1,'{\"pocket-bat\":1}','{\"accessory\":\"pocket-bat\"}')",[id(1)]);
await db.query("update sporting_directors set avatar_key='director_m_01'where auth_user_id=$1",[id(1)]);
await action('equip',{slot:'chapeau',item:'bonnet-relais'});
check(await scalar('select avatar_key from sporting_directors where auth_user_id=$1',[id(1)]),'director_m_01~halloween~bat,christmas:bonnet-relais','Equipping Christmas decorates sitewide avatar while preserving Halloween');
await db.query("update sporting_directors set avatar_key='director_m_02~halloween~pocket-bat,christmas:tenue-lutin'where auth_user_id=$1",[id(1)]);
check(await scalar('select avatar_key from sporting_directors where auth_user_id=$1',[id(1)]),'director_m_02~halloween~bat,christmas:bonnet-relais','Profile edits cannot inject unowned Christmas artwork');
await action('equip',{slot:'chapeau',item:'none'});check(await scalar('select avatar_key from sporting_directors where auth_user_id=$1',[id(1)]),'director_m_02~halloween~bat','Unequipping Christmas preserves historical accessories');
await rejects(()=>db.query('select save_sporting_director_seasonal_cosmetics($1,$2,null,$3,null,false,null,$4::text[])',[id(1),'DS1','director_m_02',['tenue-lutin']]),/possédez/);
await db.query('select save_sporting_director_seasonal_cosmetics($1,$2,null,$3,null,false,null,$4::text[])',[id(1),'DS1','director_m_03',['bonnet-relais']]);
check(await scalar('select avatar_key from sporting_directors where auth_user_id=$1',[id(1)]),'director_m_03~halloween~bat,christmas:bonnet-relais','Real avatar save preserves owned Halloween and Christmas selections');
await db.query('select save_sporting_director_seasonal_cosmetics($1,$2,null,$3,null,false,null,$4::text[])',[id(1),'DS1','director_m_03',[]]);
check(await scalar('select avatar_key from sporting_directors where auth_user_id=$1',[id(1)]),'director_m_03~halloween~bat','Saving an empty Christmas wardrobe preserves Halloween');
await gift('fixture-silver','hotte-doublons');await db.query("insert into cyclo_stickers_card_inventory values('cyclo-stickers-s5-s4-final-v1',$1,1,5,true,2)",[id(101)]);
const retirement=readFileSync(new URL('../supabase/migrations/20261202101000_retire_christmas_sticker_exchange_shop_item.sql',import.meta.url),'utf8');
const beforeRetirementBalance=await number('select coins from christmas_wallets where user_id=$1',[id(1)]);
const beforeRetirementCatalogue=await db.query("select id,price,source,effect from christmas_catalog where id<>'hotte-doublons' order by id");
await db.exec(retirement);
check(await scalar("select price is null and source='avent' and not effect?'price' and effect->>'source'='avent' from christmas_catalog where id='hotte-doublons'"),true,'Exchange gift is retired in both the SQL and JSON shop catalogues');
check(await stock('hotte-doublons'),1,'Retirement keeps already owned exchange gifts');
check(await scalar('select item_id from christmas_advent where day=17'),'hotte-doublons','The free day-17 Advent gift remains available');
await rejects(()=>action('buy',{item:'hotte-doublons',quantity:1}),/pas proposé/);
check(await number('select coins from christmas_wallets where user_id=$1',[id(1)]),beforeRetirementBalance,'An old shop client cannot spend Grelots on the retired item');
check((await db.query("select id,price,source,effect from christmas_catalog where id<>'hotte-doublons' order by id")).rows,beforeRetirementCatalogue.rows,'All other Christmas gifts and prices remain unchanged');
await db.exec(retirement);
check(await stock('hotte-doublons'),1,'Retirement is repeatable without consuming inventory');
await db.exec("insert into cyclo_stickers_cards(edition_id,card_number,card_id,rarity,profile_key)values('cyclo-stickers-s5-s4-final-v1',6,'card-6','silver','climber')");
await db.query("insert into cyclo_stickers_card_inventory values('cyclo-stickers-s5-s4-final-v1',$1,6,1,true,0)",[id(101)]);
await rejects(()=>db.exec('update cyclo_stickers_card_inventory set quantity=0 where card_number=6'),/check constraint/);
await rejects(()=>action('use',{item:'hotte-doublons'}),/Trois doublons/);check(await stock('hotte-doublons'),1,'Failed silver exchange conserves its item');
check(await number('select quantity from cyclo_stickers_card_inventory where card_number=1'),5,'Failed silver exchange conserves all copies');
await db.exec('update cyclo_stickers_card_inventory set quantity=6 where card_number=1');const silver=await action('use',{item:'hotte-doublons'});
check(silver.cardNumber,2,'Silver exchange chooses a genuinely missing silver card');check(silver.cardNumber===1||silver.cardNumber===6,false,'A pasted silver card is never selected as the missing target');check(await number('select quantity from cyclo_stickers_card_inventory where card_number=1'),3,'Silver exchange preserves pasted card and reserved copies');check(await stock('hotte-doublons'),0,'Successful silver exchange consumes one item');
await gift('fixture-silver-complete','hotte-doublons');await rejects(()=>action('use',{item:'hotte-doublons'}),/toutes les cartes Argent/);check(await stock('hotte-doublons'),1,'Full silver collection does not consume the item');
await gift('fixture-rare-card','vignette-renne');const beforeCards=await number('select sum(quantity)from cyclo_stickers_card_inventory');const rare=await action('use',{item:'vignette-renne'});
check(['silver','gold','holographic'].includes(rare.rarity),true,'Christmas surprise uses configured rare tiers');check(await number('select sum(quantity)from cyclo_stickers_card_inventory'),beforeCards+1,'Surprise card enters the actual collection');check(await stock('vignette-renne'),0,'Surprise card consumes exactly one item');
await db.query("insert into race_categories values($1,'elite')",[id(720)]);
await db.query("insert into races(id,name,race_format,category_id)values($1,'Tour fixture','stage_race',$2),($3,'Autre tour','stage_race',$2)",[id(700),id(720),id(701)]);
await db.query("insert into race_editions(id,race_id,season_id,status,race_category_id,display_name)values($1,$2,$3,'planned',$4,'Tour fixture'),($5,$6,$3,'planned',$4,'Autre tour')",[id(710),id(700),id(500),id(720),id(711),id(701)]);
for(let n=1;n<=3;n++){
 await db.query("insert into season_days values($1,$2,$3,'2026-12-10','planned')",[id(730+n),id(500),14+n*2]);
 await db.query("insert into stages values($1,$2,$3,'planned',$4,$5)",[id(740+n),id(710),id(730+n),n,'Étape '+n]);
}
await db.query("insert into stages values($1,$2,$3,'planned',1,'Étape étrangère')",[id(744),id(711),id(733)]);
await db.query("insert into riders values($1,'Rider','Fixture','active')",[id(801)]);await db.query("insert into rider_contracts values($1,$2,'active')",[id(201),id(801)]);
await db.query("insert into race_registrations values($1,$2,$3,'confirmed')",[id(760),id(710),id(301)]);await db.query("insert into race_rosters values($1,$2,$3,'confirmed')",[id(761),id(760),id(801)]);
await gift('fixture-recon','carnet-eclaireur');const reconContext=await scalar('select get_current_christmas_reconnaissance_context()');
check(reconContext.races.length,1,'Recon selector includes only own registered tour');check(reconContext.races[0].stages.length,3,'Recon selector shows future stages');check(reconContext.riders[0].id,id(801),'Recon selector includes registered rider');
await rejects(()=>action('use',{item:'carnet-eclaireur',stageIds:[id(741),id(744)],riderIds:[id(801)],startDayNumber:14}),/même tour/);check(await stock('carnet-eclaireur'),1,'Invalid pair conserves reconnaissance item');
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(2)]);
const recon=await action('use',{item:'carnet-eclaireur',stageIds:[id(741),id(742)],riderIds:[id(801)],startDayNumber:14});
check(await stock('carnet-eclaireur'),0,'A valid two-stage mission consumes one item');check(recon.price,10000,'Two-stage mission keeps the native mission price');
check(await number('select count(*)from private.recon_calls'),1,'Native reconnaissance is booked exactly once');check(await scalar('select actor from private.recon_calls'),id(1),'Native booking uses actor identity checked by API');
check(await scalar("select current_setting('request.jwt.claim.sub')"),id(2),'Delegated native booking restores previous auth context');
check(await number('select count(*)from stage_reconnaissance_targets where id=$1',[recon.reconnaissanceId]),2,'One native mission exposes both simulation targets');
check(await scalar('select bool_and(bonus_points=2 and status=$2)from stage_reconnaissance_targets where id=$1',[recon.reconnaissanceId,'planned']),true,'Both targets retain the same bonus and lifecycle');
await gift('fixture-recon-duplicate','carnet-eclaireur');await rejects(()=>action('use',{item:'carnet-eclaireur',stageIds:[id(742),id(743)],riderIds:[id(801)],startDayNumber:14}),/déjà cette étape/);
check(await stock('carnet-eclaireur'),1,'Duplicate reconnaissance preserves its item');check(await number('select count(*)from private.recon_calls'),1,'Rejected duplicate rolls back native mission and rider reservation');
await db.query("update stage_reconnaissances set status='cancelled'where id=$1",[recon.reconnaissanceId]);
check(await scalar('select bool_and(status=$2)from stage_reconnaissance_targets where id=$1',[recon.reconnaissanceId,'cancelled']),true,'Native cancellation propagates to both targets without extra writes');
await db.query('select christmas_action($1,$2,$3,$4::jsonb)',[id(2),id(request++),'join','{}']);
// Reproduce the 25 December upgrade with one already spent rare card and
// one unspent Advent card. The opening receipt and draw are the real ones.
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(1)]);
await db.exec("update private.test_time set at='2026-12-20 10:00Z'");
await action('advent',{day:9});
await action('advent',{day:20});
await gift('fixture-flying-aid','lunette-sniper-cadeaux',2);
await action('equip',{slot:'chapeau',item:'bonnet-relais'});
check(await stock('vignette-renne'),1,'Only the unused Advent card remains before conversion');
const albumSql=readFileSync(new URL('../supabase/migrations/20261105140000_prepare_persistent_cyclo_stickers.sql',import.meta.url),'utf8');
await db.exec(albumSql.slice(albumSql.indexOf('create table public.cyclo_stickers_openings ('),albumSql.indexOf('create index cyclo_stickers_openings_owner_idx')));
for(const name of ['private.require_cyclo_stickers_edition','private.current_cyclo_stickers_director','public.open_current_cyclo_stickers_booster']){
  const start=albumSql.indexOf('create function '+name+'(');
  assert.ok(start>=0,name);
  await db.exec(albumSql.slice(start,albumSql.indexOf('$$;',start)+3));
}
// The unrelated album dashboard is outside this inventory fixture.
await db.exec("create function private.cyclo_stickers_state(text,uuid) returns jsonb language sql as $$select '{}'::jsonb$$");
await db.exec(readFileSync(new URL('../supabase/migrations/20261225092500_christmas_inventory_and_rare_packs.sql',import.meta.url),'utf8').replaceAll('now()','private.test_now()'));
const dsStock=()=>scalar('select public.get_my_christmas_inventory()');
check(await stock('vignette-renne'),0,'Rare cards no longer have a second wallet stock');
check((await db.query("select source_reference from cyclo_stickers_boosters where acquisition_source='christmas-rare'")).rows,
  [{source_reference:'advent:20:item:1'}],'The old spent card is never minted again');
const beforeClose=await dsStock();
check(beforeClose,{gameOpen:true,packs:3,'bonnet-relais':1,'carnet-eclaireur':1,'hotte-doublons':1,'grelot-repechage':1,'lunette-sniper-cadeaux':2},
  'The DS sees the remaining stock and unopened packs before closing');
await db.exec("update private.test_time set at='2026-12-31 23:00:00Z'");
check(await dsStock(),{...beforeClose,gameOpen:false},'Midnight closes the game while keeping every wallet item and cosmetic');
await rejects(()=>action('start',{sniper:true}),/terminées/);
check((await dsStock())['lunette-sniper-cadeaux'],2,'A rejected late start never spends a flight item');
await db.exec("update christmas_wallets set personal_lights=10;update christmas_editions set total_lights=28000,participants=2;update private.test_time set at='2026-12-31 23:05:01Z'");
await db.query("update team_manager_assignments set status='inactive'where sporting_director_id=$1",[id(102)]);
check((await scalar('select settle_christmas_event()')).snapshotFrozen,true,'Final settlement freezes ranks before delivery');
const partial=await scalar('select settle_christmas_event()');check(partial.processed,1,'A departed manager does not block another participant');check(partial.failed,1,'Cron reports failed participant count');check(partial.finalSettled,false,'Failed participant stays pending');
check(await number('select coins from christmas_wallets where user_id=$1',[id(2)]),0,'Failed participant tree coins roll back together with native gifts');
check(await number('select count(*)from christmas_tree_claims where user_id=$1',[id(2)]),0,'Failed participant tree claims roll back together');
check(await scalar("select delivered_at is null and settlement_attempts=1 and last_error like '%équipe active%'and length(last_error)<=500 from christmas_final_ranks where user_id=$1",[id(2)]),true,'Pending delivery records a bounded diagnostic and retry count');
check((await scalar('select settle_christmas_event()')).processed,0,'Pending failure is not retried in a tight loop');
check(await number('select settlement_attempts from christmas_final_ranks where user_id=$1',[id(2)]),1,'Cooldown does not spend another delivery attempt');
await db.query("update team_manager_assignments set status='active'where sporting_director_id=$1",[id(102)]);
await db.exec("update private.test_time set at='2027-01-01 00:05:00Z'");check((await scalar('select settle_christmas_event()')).processed,0,'Retry cooldown lasts the full server-clock hour');
await db.exec("update private.test_time set at='2027-01-01 00:05:01Z'");const recovered=await scalar('select settle_christmas_event()');
check(recovered.processed,1,'Restored team can recover its pending gifts');check(recovered.finalSettled,true,'Recovery completes the event');
check(await scalar('select settlement_attempts=2 and delivered_at is not null and last_error is null from christmas_final_ranks where user_id=$1',[id(2)]),true,'Successful retry clears failure diagnostic');
check(await number('select count(*)from christmas_tree_claims where user_id=$1',[id(2)]),9,'Recovered participant receives every earned tree tier');
check(await number("select i.quantity from team_equipment_inventory i join equipment_catalog_items c on c.id=i.equipment_item_id where i.team_season_id=$1 and c.catalog_key='christmas-2026-cuissard-quatre-saisons'",[id(302)]),1,'Recovered tied first contributor receives persistent first prize once');
check(await dsStock(),{...beforeClose,gameOpen:false,packs:8,'carnet-eclaireur':2,'cadre-grand-sapin':1,'tenue-aurore':1},
  'Settlement adds only the earned items and preserves equipped and unused items');
check((await christmasState()).deliveredInventory,{'boussole-polaire':2,'talent-revealed':4,'booster-noel':5,'vignette-renne':3},
  'The village and native inventory agree without restoring an already used Compass or pack');
check((await db.query(`select c.item_key,i.quantity from team_item_inventory i join inventory_catalog_items c on c.id=i.inventory_item_id
  where i.team_season_id=$1 order by c.item_key`,[id(301)])).rows,
  [{item_key:'personality-reroll',quantity:3},{item_key:'potential-notebook',quantity:2}],
  'Tree consumables increment the ordinary team balance exactly once');
check(await scalar('select avatar_key from sporting_directors where auth_user_id=$1',[id(1)]),
  'director_m_03~halloween~bat,christmas:bonnet-relais','The displayed avatar survives settlement, including the duplicate hat reward');
await db.query('select save_sporting_director_seasonal_cosmetics($1,$2,null,$3,null,false,null,$4::text[])',
  [id(1),'DS1','director_m_03',['tenue-aurore']]);
check(await scalar('select avatar_key from sporting_directors where auth_user_id=$1',[id(1)]),
  'director_m_03~halloween~bat,christmas:tenue-aurore','A newly earned outfit can be worn after closing');

// Verify the retry recipient independently, including opening a new rare pack
// twice with the same receipt. An identical request must not draw twice.
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(2)]);
check((await dsStock()).packs,5,'A recovered contributor receives all five unopened packs');
check((await christmasState()).deliveredInventory,{'boussole-polaire':1,'talent-revealed':1,'booster-noel':3,'vignette-renne':2},
  'The 6,500 and 23,500 tiers include ordinary and rare packs from the correct sources');
const openRare=()=>scalar(`select open_current_cyclo_stickers_booster('cyclo-stickers-s5-s4-final-v1','login',id)
  from cyclo_stickers_boosters where sporting_director_id=$1 and acquisition_source='christmas-rare' and source_reference='tree:23500:item:3:1'`,[id(102)]);
const opened=await openRare();
check(opened.cards.length,1,'A new rare Christmas pack yields exactly one sticker after midnight');
check(await scalar("select rarity<>'bronze' from cyclo_stickers_cards where card_number=$1",[opened.cards[0]]),true,'The sticker is at least silver');
check(await openRare(),{...opened,alreadyOpened:true},'Opening the same rare pack returns the existing receipt');
check(await number('select sum(quantity) from cyclo_stickers_card_inventory where sporting_director_id=$1',[id(102)]),1,'The repeated opening does not add another card');
check((await dsStock()).packs,4,'The DS pack counter reflects the one opened pack');
const delivered=await number('select count(*)from christmas_grants where delivered_at is not null');check((await scalar('select settle_christmas_event()')).processed,0,'Recovered final settlement is idempotent');check(await number('select count(*)from christmas_grants where delivered_at is not null'),delivered,'Cron recovery does not duplicate grants');
check((await dsStock()).packs,4,'Another close cannot restore opened packs');
check(await number("select count(*) from christmas_grants where delivered_at is null"),0,'No undelivered grant remains');
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(1)]);
await action('use',{item:'carnet-eclaireur',stageIds:[id(742),id(743)],riderIds:[id(801)],startDayNumber:14});
check((await dsStock())['carnet-eclaireur'],1,'The DS can still spend a reconnaissance notebook after closing');
await db.exec("insert into cyclo_stickers_cards(edition_id,card_number,card_id,rarity,profile_key)values('cyclo-stickers-s5-s4-final-v1',7,'card-7','silver','climber')");
await db.query('update cyclo_stickers_card_inventory set quantity=6 where sporting_director_id=$1 and card_number=1',[id(101)]);
check((await action('use',{item:'hotte-doublons'})).cardNumber,7,'An existing silver exchange still works after closing');
check((await dsStock())['hotte-doublons'],0,'Only a successful exchange consumes the stored hotte');
console.log(`Christmas catalogue SQL checks passed (${checks} assertions).`);
}catch(error){console.error('Christmas catalogue SQL test failed:',error.message,error.where??'',error.detail??'');process.exitCode=1;}
finally{await db.close();}
