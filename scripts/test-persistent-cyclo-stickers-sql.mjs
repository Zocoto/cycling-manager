// Isolated PostgreSQL/WASM validation. No network, credentials, live accounts,
// Supabase URL, integration transaction or production connection is supported.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';

const modulePath=process.argv[2]??'C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js';
if(!isAbsolute(modulePath)||!modulePath.replaceAll('\\','/').endsWith('/@electric-sql/pglite/dist/index.js')) throw Error('An absolute local PGlite module is required.');
const {PGlite}=await import(pathToFileURL(modulePath).href);
const db=new PGlite();
const id=key=>{const h=createHash('md5').update(String(key)).digest('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;};
const read=async name=>(await readFile(new URL(`../supabase/migrations/${name}.sql`,import.meta.url),'utf8')).replaceAll('\r\n','\n');
const table=(sql,name)=>{const match=sql.match(new RegExp(`create table (?:if not exists )?public\\.${name} \\([\\s\\S]*?\\n\\);`));assert.ok(match,`real table ${name}`);return match[0];};
const fn=(sql,name)=>{const start=sql.indexOf(`create or replace function ${name}(`);assert.ok(start>=0,`real function ${name}`);return sql.slice(start,sql.indexOf('$$;',start)+3);};
const rows=async(sql,args=[])=>(await db.query(sql,args)).rows;
const scalar=async(sql,args=[])=>Object.values((await rows(sql,args))[0])[0];
let checks=0;
const eq=(actual,expected,label)=>{assert.deepEqual(actual,expected,label);checks++;};
const rejects=async(task,pattern,label)=>{await assert.rejects(task,pattern,label);checks++;};
const edition='cyclo-stickers-s4-final-v1';
const as=async key=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(`account-${key}`)]);await db.exec('set role authenticated');};
const service=async()=>db.exec('reset role;set role service_role');
const admin=async()=>db.exec('reset role');
const rpc=async(name,args=[])=>scalar(`select public.${name}(${args.map((_,i)=>`$${i+1}`).join(',')})`,args);
const state=()=>rpc('get_current_cyclo_stickers_state',[edition]);
const leaderboard=()=>rpc('get_current_cyclo_stickers_leaderboard',[edition]);
const open=(source,key)=>rpc('open_current_cyclo_stickers_booster',[edition,source,id(key)]);
const paste=n=>rpc('paste_current_cyclo_stickers_card',[edition,n]);
const propose=(key,give,receive,to='b')=>scalar(
  'select public.propose_current_cyclo_stickers_trade($1,$2,$3,$4,$5::integer)',
  [edition,id(`request-${key}`),id(to),give,receive],
);
const respond=(offer,response)=>rpc('respond_current_cyclo_stickers_trade',[edition,offer,response]);
const matches=(give,wanted=[],query='',limit=20)=>rpc('search_current_cyclo_stickers_trade_matches',[edition,give,wanted,query,limit]);
const claim=key=>rpc('claim_current_cyclo_stickers_achievement',[edition,key]);
const profiles=['tours','mountain','hills','sprint','cobbles','timeTrial','breakaway'];
const cards=Array.from({length:50},(_,i)=>({id:`rider:${id(`rider-${i}`)}`,number:i+1,rank:i+1,name:`Synthetic rider ${i+1}`,profileKey:profiles[i%7],jersey:{status:'team'}}));
const extra=(kind,key,rarity,jersey={status:'team'})=>cards.push({id:key,number:cards.length+1,rank:0,name:`Synthetic ${kind} ${key}`,kind,rarityOverride:rarity,profileKey:'tours',jersey});
for(let i=0;i<5;i++)extra('team',`intro:team:${i}`,'silver');
for(const continentCode of ['africa','america','asia','europe','oceania'])for(const championshipType of ['road','time_trial'])extra('continental',`intro:continental:${continentCode}:${championshipType}`,'silver',{status:'continental-champion',continentCode,championshipType});
for(const championshipType of ['road','time_trial'])extra('world',`intro:world:${championshipType}`,'gold',{status:'world-champion',championshipType});
extra('games','intro:quadrennial_road','holographic',{status:'quadrennial-champion',championshipType:'road'});
extra('legend','intro:legend:headless-s4','holographic');
const snapshot={edition,collectionSeason:5,sourceSeason:4,ratingsFrozenFromSeason:4,presentationSeason:4,launchSeason:5,sourceSeasonId:id('s4'),capturedAt:'2026-11-05T12:00:00Z',cards};
const hash=createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
const install=(config={},catalogue=snapshot)=>rpc('install_cyclo_stickers_edition',[edition,catalogue,hash,config]);
const seedCard=async(owner,card,quantity,pasted=false)=>db.query(`insert into cyclo_stickers_card_inventory(edition_id,sporting_director_id,card_number,quantity,pasted) values($1,$2,$3,$4,$5)
  on conflict(edition_id,sporting_director_id,card_number) do update set quantity=excluded.quantity,pasted=excluded.pasted`,[edition,id(owner),card,quantity,pasted]);
try{
  await db.exec(`create schema private;create schema auth;create role anon;create role authenticated;create role service_role bypassrls;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated,anon;
    create table sporting_directors(id uuid primary key,auth_user_id uuid,status text,display_name text,experience_points integer not null default 0,reputation_points numeric not null default 0,peak_reputation_points numeric not null default 0);
    create table alpha_bot_managers(sporting_director_id uuid primary key references sporting_directors);
    create table seasons(id uuid primary key,game_year integer unique,status text,current_day_number integer);
    create table sporting_director_referrals(id uuid primary key);
    create table team_manager_assignments(id uuid primary key default gen_random_uuid(),sporting_director_id uuid,team_id uuid,role text,status text,created_at timestamptz default now());
    create table team_seasons(id uuid primary key,team_id uuid,season_id uuid references seasons,cash_balance numeric not null default 0);
    create table season_days(id uuid primary key,season_id uuid references seasons,day_number integer,calendar_date date);
    create table riders(id uuid primary key);create table countries(id uuid primary key);
    grant select on sporting_directors,seasons to authenticated;
  `);
  const economy=await read('20260720203000_create_rewards_finances_and_rankings');
  await db.exec(table(economy,'reward_events'));
  await db.exec('alter table reward_events alter column reputation_points type numeric(12,2);');
  const staffSql=await read('20260727160000_create_unique_staff_talents');
  // The actual reward trigger is executed; only the unrelated staff lookup
  // dependencies are isolated, with an explicit test-only percentage setting.
  await db.exec(`create function public.get_active_team_staff_base_strength(uuid,text,integer) returns numeric language sql as $$select coalesce(nullif(current_setting('test.cm_strength',true),''),'0')::numeric$$;
    create function public.get_active_team_staff_talent_strength(uuid,text,integer) returns numeric language sql as $$select 0::numeric$$;`);
  await db.exec(fn(staffSql,'public.apply_community_manager_reputation_bonus'));
  await db.exec('create trigger reward_event_community_manager_bonus after insert on reward_events for each row execute function public.apply_community_manager_reputation_bonus();');
  await db.exec(fn(await read('20261019110000_uncap_sporting_director_experience'),'public.enforce_sporting_director_progression_caps'));
  await db.exec(fn(await read('20260927200000_create_s4_reputation_system'),'private.track_sporting_director_peak_reputation'));
  await db.exec(`create trigger enforce_sporting_director_progression_caps before insert or update of reputation_points,experience_points on sporting_directors for each row execute function public.enforce_sporting_director_progression_caps();
    create trigger track_sporting_director_peak_reputation before update of reputation_points,peak_reputation_points on sporting_directors for each row execute function private.track_sporting_director_peak_reputation();`);
  await db.exec(table(economy,'team_finance_transactions'));
  await db.exec(table(await read('20260730160000_create_alpha_tester_trophy'),'sporting_director_trophies'));
  await db.exec(table(await read('20260808165000_create_sporting_director_mailbox'),'sporting_director_messages'));
  const trophySql=await read('20260827100000_notify_new_trophies');
  await db.exec(table(trophySql,'sporting_director_trophy_notifications'));
  await db.exec("alter table sporting_director_messages drop constraint sporting_director_messages_type_allowed;alter table sporting_director_messages add constraint sporting_director_messages_type_allowed check(message_type in ('system','trophy'));");
  await db.exec(fn(await read('20260828100000_age_rider_avatars_and_reward_longevity'),'private.create_trophy_notification'));
  await db.exec(fn(await read('20260912143000_award_el_presidente_avatar_skin'),'private.notify_sporting_director_trophy'));
  await db.exec('create trigger notify_sporting_director_trophy_after_award after insert or update of claimed_at on sporting_director_trophies for each row execute function private.notify_sporting_director_trophy();');
  await db.exec(table(await read('20261027170000_weekly_login_cyclo_stickers_boosters'),'cyclo_stickers_boosters'));
  await db.exec(table(await read('20261027180000_add_s5_referral_sticker_boosters'),'cyclo_sticker_boosters'));
  await db.exec(`alter table cyclo_stickers_boosters enable row level security;alter table cyclo_sticker_boosters enable row level security;
    create policy login_own on cyclo_stickers_boosters for select to authenticated using(sporting_director_id in(select id from sporting_directors where auth_user_id=auth.uid()));
    create policy referral_own on cyclo_sticker_boosters for select to authenticated using(sporting_director_id in(select id from sporting_directors where auth_user_id=auth.uid()));
    grant select on cyclo_stickers_boosters,cyclo_sticker_boosters to authenticated;grant all on cyclo_stickers_boosters,cyclo_sticker_boosters to service_role;
  `);
  await db.exec(await read('20261027181000_expose_unified_cyclo_sticker_booster_inventory'));
  await db.exec(await read('20261105140000_prepare_persistent_cyclo_stickers'));
  await db.exec(await read('20261107100000_add_cyclo_stickers_leaderboard'));
  await db.exec(table(await read('20260801093000_create_cyclogazette_and_post_race_interviews'),'cyclogazette_editions'));
  await db.exec(await read('20261107152000_add_cyclogazette_booster_gift'));
  await db.exec(await read('20261114193000_allow_multi_sided_cyclo_stickers_trades'));
  await db.exec(await read('20261114203000_match_cyclo_stickers_trades'));
  eq(await scalar('select count(*)::int from cyclo_stickers_editions'),0,'migration seeds no editions');
  eq(await scalar('select count(*)::int from cyclo_stickers_card_inventory'),0,'migration grants no demonstration cards');
  eq(await scalar('select count(*)::int from reward_events'),0,'migration pays no rewards');
  for(const [year,status]of [[4,'completed'],[5,'active'],[6,'planned']])await db.query('insert into seasons values($1,$2,$3,1)',[id(`s${year}`),year,status]);
  for(const key of ['a','b','c','inactive']){
    await db.query('insert into sporting_directors(id,auth_user_id,status,display_name) values($1,$2,$3,$4)',[id(key),id(`account-${key}`),key==='inactive'?'inactive':'active',`Synthetic ${key}`]);
    await db.query("insert into team_manager_assignments(sporting_director_id,team_id,role,status) values($1,$2,'general_manager','active')",[id(key),id(`team-${key}`)]);
    await db.query('insert into team_seasons(id,team_id,season_id) values($1,$2,$3)',[id(`ts-${key}`),id(`team-${key}`),id('s5')]);
  }
  await db.query('insert into season_days values($1,$2,1)',[id('day-s5'),id('s5')]);
  await as('a');
  await rejects(()=>install(),/permission denied/,'authenticated players cannot install catalogue');
  await rejects(()=>rpc('grant_cyclo_stickers_gala_boosters',[edition,[id('a')],'gala-s4']),/permission denied/,'players cannot assert gala attendance');
  await service();await install();
  for(const mutate of [s=>{delete s.ratingsFrozenFromSeason;},s=>{s.cards[0].rank=null;},s=>{s.cards[0].profileKey=null;},s=>{s.cards[55].jersey.continentCode=null;},s=>{s.cards[65].jersey.championshipType=null;},s=>{s.cards[0].rarityOverride='bronze';},s=>{s.cards[68].kind=null;},s=>{s.cards[51].name=null;}]){
    const malformed=structuredClone(snapshot);mutate(malformed);await rejects(()=>install({},malformed),/Catalogue final|emplacements|Titres/,'malformed JSON and NULL slots are rejected before sealed replay');
  }
  await rejects(()=>install({tradeExpiryHours:null}),/Configuration/,'null policy configuration fails closed');
  await as('a');
  eq(await rpc('get_current_cyclo_stickers_catalogue',[]),null,'disabled final catalogue stays inaccessible');
  await rejects(()=>state(),/pas encore disponible/,'final snapshot alone does not launch');
  await rejects(()=>leaderboard(),/pas encore disponible/,'disabled edition has no leaderboard');
  await rejects(()=>matches([1]),/pas encore disponible/,'disabled edition exposes no trading matches');
  await service();await install({enabled:true});
  await as('a');await rejects(()=>state(),/pas encore disponible/,'public approval is independent of enabled flag');
  await service();await install({enabled:true,publicApproved:true});
  await as('a');
  const blank=await state();eq(blank.owned,[],'real collection starts empty');eq(blank.boosterCount,0,'no invented starter packs');eq(blank.edition.achievements.length,19,'all 19 approved rewards present');
  eq(blank.owner.displayName,'Synthetic a','owner display name comes from authenticated director');
  eq(await leaderboard(),{entries:[],viewer:null},'a published but empty collection has no ranked collectors');
  await db.exec('reset role;set role anon');
  await rejects(()=>leaderboard(),/permission denied/,'anonymous readers cannot access the leaderboard');
  await as('inactive');
  await rejects(()=>leaderboard(),/directeur actif/,'inactive directors cannot access the leaderboard');
  await admin();
  await db.exec('begin');
  await seedCard('a',1,7,true);
  await seedCard('a',2,3);
  await seedCard('b',1,1,true);
  await seedCard('c',1,1,true);
  await seedCard('inactive',1,9,true);
  await db.query('insert into alpha_bot_managers values($1)',[id('c')]);
  await as('a');
  const first={rank:1,displayName:'Synthetic a',pastedCount:1,isViewer:true};
  const tied={rank:1,displayName:'Synthetic b',pastedCount:1,isViewer:false};
  eq(await leaderboard(),{entries:[first,tied],viewer:first},'unique pasted stickers, stable tied order, no inactive or bot collectors');
  await paste(2);
  const firstAfterPaste={...first,pastedCount:2};
  eq(await leaderboard(),{entries:[firstAfterPaste,{...tied,rank:2}],viewer:firstAfterPaste},'a pasted sticker immediately changes the ranking');
  await admin();
  for(let index=0;index<20;index++){
    const key=`leaderboard-${index}`;
    await db.query('insert into sporting_directors(id,auth_user_id,status,display_name) values($1,$2,$3,$4)',[id(key),id(`account-${key}`),'active',`Collector ${index}`]);
    await seedCard(key,1,1,true);
    await seedCard(key,2,1,true);
  }
  await as('b');
  const crowded=await leaderboard();
  eq(crowded.entries.length,20,'leaderboard payload is capped at 20 entries');
  eq(crowded.viewer,{...tied,rank:22,isViewer:true},'own rank is returned outside the bounded list');
  await admin();
  await db.exec('rollback');

  // Matching reads the same real inventory and live reservations as the
  // existing proposal flow. Use separate synthetic stocks for this projection.
  await db.exec('begin');
  await seedCard('a',1,3,true);
  await seedCard('a',3,2);
  await seedCard('a',4,1,true);
  await seedCard('a',12,1);
  await seedCard('b',1,1);
  await seedCard('b',9,3,true);
  await seedCard('b',10,1);
  await seedCard('b',12,2);
  await seedCard('c',3,1);
  await seedCard('c',9,2);
  await seedCard('c',13,3,true);
  await seedCard('inactive',9,4);
  await db.query("insert into sporting_directors(id,status,display_name) values($1,'active','No account')",[id('no-account')]);
  await seedCard('no-account',9,4);

  await as('a');
  const reciprocal = await matches([1,3], [9]);
  eq(reciprocal.map(row=>row.directorId).sort(),[id('b'),id('c')].sort(),'only active, authenticated, reciprocal collectors match');
  const matchB=reciprocal.find(row=>row.directorId===id('b'));
  const matchC=reciprocal.find(row=>row.directorId===id('c'));
  eq(matchB.wantedOfferCards,[3],'an unpasted owned card is not missing from the other collection');
  eq(matchC.wantedOfferCards,[1],'different recipients need different offered cards');
  eq(matchB.availableCards,[{cardNumber:9,quantity:2}],'explicit card filter is respected and a pasted copy is retained');
  eq(matchC.availableCards,[{cardNumber:9,quantity:1}],'the first unpasted copy is retained');
  eq((await matches([3],[],'Synthetic b'))[0].availableCards,[{cardNumber:9,quantity:2}],'automatic search omits owned cards and single copies');
  eq((await matches([1,3],[12],'Synthetic b')).length,1,'explicit search may request an already owned card');
  eq(await matches([1],[9],'Synthetic b'),[],'target must be missing an offered sticker');
  eq(await matches([3],[13],'Synthetic b'),[],'target must have an available requested sticker');
  eq((await matches([1,3],[9],'',1)).length,1,'limit bounds candidate results');

  await as('b');
  const reservedMatchStock=await propose('match-live-reservation',[9,9],3,'a');
  await as('a');
  eq(await matches([3],[9],'Synthetic b'),[],'live reservations prevent suggestions with no available surplus');
  await admin();
  await db.query("update cyclo_stickers_trade_offers set created_at=now()-interval '3 days',expires_at=now()-interval '1 day' where id=$1",[reservedMatchStock.offerId]);
  await as('a');
  const restoredMatch=(await matches([3],[9],'Synthetic b'))[0];
  eq(restoredMatch.availableCards,[{cardNumber:9,quantity:2}],'expired reservation no longer hides valid duplicates');
  await admin();
  eq(await scalar('select status from cyclo_stickers_trade_offers where id=$1',[reservedMatchStock.offerId]),'pending','read-only matches do not settle expired offers');
  eq(await scalar('select reserved from cyclo_stickers_card_inventory where edition_id=$1 and sporting_director_id=$2 and card_number=9',[edition,id('b')]),2,'read-only matches do not write reservations');
  for(let index=0;index<21;index++){
    const key=`match-limit-${index}`;
    await db.query("insert into sporting_directors(id,auth_user_id,status,display_name) values($1,$2,'active',$3)",[id(key),id(`account-${key}`),`Cap ${String(index).padStart(2,'0')}`]);
    await seedCard(key,9,2);
  }
  await as('a');
  const cappedMatches=await matches([3],[9],'cap',500);
  eq(cappedMatches.map(row=>row.displayName),Array.from({length:20},(_,i)=>`Cap ${String(i).padStart(2,'0')}`),'ranking is stable and matches never return over twenty collectors');

  const partnerCard=restoredMatch.availableCards[0];
  const giveCopies=restoredMatch.wantedOfferCards;
  const receiveCopies=Array(partnerCard.quantity).fill(partnerCard.cardNumber);
  const matchedOffer=await scalar(`select public.propose_current_cyclo_stickers_trade(
    p_edition=>$1, p_request_id=>$2, p_recipient_id=>$3, p_give=>$4, p_receive_cards=>$5)`,
    [edition,id('request-matched-offer'),restoredMatch.directorId,giveCopies,receiveCopies]);
  eq(matchedOffer.state.outgoingOffers[0].receiveCards,[9,9],'an actual match composes a multiple-copy request');
  eq(matchedOffer.state.owned.find(card=>card.cardNumber===3).reserved,1,'matched proposal reserves the offered copy');
  await as('b');
  const acceptedMatch=await rpc('respond_current_cyclo_stickers_trade',[edition,matchedOffer.offerId,'accept',receiveCopies]);
  eq(acceptedMatch.status,'accepted','partner can accept the exchange suggested by matching');
  eq(acceptedMatch.state.owned.find(card=>card.cardNumber===9).quantity,1,'matched exchange retains the partner’s pasted copy');
  await as('a');
  eq((await state()).owned.find(card=>card.cardNumber===9).quantity,2,'matched exchange receives both requested copies');

  await admin();
  await db.exec('rollback');

  await as('a');
  await rejects(()=>matches([1],[9]),/indisponibles|collés/,'unavailable offered stock cannot reveal matching information');
  await rejects(()=>matches([1,2,3,4],[9]),/Recherche invalide/,'match offers accept at most three copies');
  await rejects(()=>matches([[1,3]],[9]),/Recherche invalide/,'match offer must be a one-dimensional list');
  await rejects(()=>matches([1],[[9,12]]),/Recherche invalide/,'wanted cards must be a one-dimensional list');
  await admin();
  await db.exec('set role anon');
  await rejects(()=>matches([3],[9]),/permission denied/,'matching is unavailable to anonymous users');
  await as('inactive');
  await rejects(()=>matches([3],[9]),/directeur actif/,'matching is unavailable to inactive users');

  await as('a');
  eq((await rpc('get_current_cyclo_stickers_catalogue',[])).snapshot,snapshot,'route reads the frozen snapshot');
  await rejects(()=>db.exec("update cyclo_stickers_editions set configuration='{}'"),/permission denied/,'no client configuration writes');
  await rejects(()=>db.exec('select * from cyclo_stickers_card_inventory'),/permission denied/,'raw inventory is not a shared player directory');
  await rejects(()=>paste(1),/Aucune copie/,'cannot paste an unowned card');
  await rejects(()=>claim('count-1'),/pas encore terminé/,'browser progress cannot claim money');
  await as('inactive');await rejects(()=>state(),/directeur actif/,'inactive director denied');
  await admin();
  await db.query("insert into cyclo_stickers_boosters(id,sporting_director_id,collection_season_id,acquisition_source,source_reference,awarded_on) values($1,$2,$3,'weekly_login','synthetic:3',current_date),($4,$5,$3,'weekly_login','synthetic:3',current_date),($6,$2,$7,'weekly_login','synthetic:6',current_date)",[id('pack-login'),id('a'),id('s5'),id('other-pack'),id('b'),id('wrong-edition-pack'),id('s6')]);
  await db.query('insert into sporting_director_referrals values($1)',[id('referral')]);
  await db.query('insert into cyclo_sticker_boosters(id,sporting_director_id,source_referral_id,copy_number,collection_season_id,source_season_id) values($1,$2,$3,1,$4,$5)',[id('pack-referral'),id('a'),id('referral'),id('s5'),id('s4')]);
  await service();
  eq(await rpc('grant_cyclo_stickers_gala_boosters',[edition,[id('a'),id('a'),id('b')],'gala-s4-verified']),4,'exactly two gala packs per distinct verified viewer');
  eq(await rpc('grant_cyclo_stickers_gala_boosters',[edition,[id('a'),id('b')],'gala-s4-verified']),0,'gala producer replay grants nothing');
  eq(await rpc('grant_cyclo_stickers_gala_boosters',[edition,[id('a')],'different-event-reference']),0,'gala source spelling cannot create extra rewards');
  await admin();
  eq(await rows('select rarity,count(*)::int count from cyclo_stickers_cards group by rarity order by rarity'),[{rarity:'bronze',count:30},{rarity:'gold',count:7},{rarity:'holographic',count:2},{rarity:'silver',count:30}],'server rarity pools match all 69 cards');
  for(const rarity of ['bronze','silver','gold','holographic']){
    await db.exec('begin');
    const odds=Object.fromEntries(['bronze','silver','gold','holographic'].map(r=>[r,r===rarity?100:0]));
    await db.query("update cyclo_stickers_editions set configuration=jsonb_set(configuration,'{odds}',$1) where edition_id=$2",[odds,edition]);
    await as('a');const sample=await open('login','pack-login');await admin();
    eq(await scalar('select count(*)::int from cyclo_stickers_cards where edition_id=$1 and card_number=any($2) and rarity=$3',[edition,sample.cards,rarity]),new Set(sample.cards).size,`server draw membership: ${rarity}`);
    await db.exec('rollback');
  }
  await as('a');
  eq((await rows('select inventory_source from cyclo_stickers_booster_inventory order by inventory_source')).map(r=>r.inventory_source),['edition','edition','login','login','referral'],'unified view keeps owner RLS across all three sources');
  const availablePacks=await state();
  eq(availablePacks.boosterCount,4,'only correctly bound edition packs count');
  const packOrigins=album=>album.boosters.map(pack=>`${pack.inventorySource}:${pack.acquisitionSource}`).sort();
  eq(packOrigins(availablePacks),['edition:gala','edition:gala','login:weekly_login','referral:referral'],'album exposes acquisition and opening sources separately');
  await rejects(()=>open('login','other-pack'),/ne vous appartient pas/,'cannot consume another owner pack');
  await rejects(()=>open('login','wrong-edition-pack'),/correspond pas/,'cannot relabel another edition');
  const opened=await open('login','pack-login');
  eq(opened.cards.length,2,'real login pack contains exactly two independent draws');
  eq(packOrigins(opened.state),['edition:gala','edition:gala','referral:referral'],'opening a pack preserves the remaining origins in the mutation state');
  const repeat=await open('login','pack-login');eq(repeat.cards,opened.cards,'opening replay returns original receipt');eq(repeat.alreadyOpened,true,'opening replay is explicit');
  await open('referral','pack-referral');
  const galaPack=(await state()).boosters.find(p=>p.inventorySource==='edition');
  await rpc('open_current_cyclo_stickers_booster',[edition,'edition',galaPack.id]);
  eq((await state()).owned.reduce((s,c)=>s+c.quantity,0),6,'three original source rows mint exactly six cards');
  await admin();
  eq(await scalar('select count(*)::int from cyclo_stickers_openings'),3,'each source row has one immutable opening receipt');
  eq(await scalar('select count(*)::int from cyclo_stickers_boosters where id=$1 and opened_at is not null',[id('pack-login')]),1,'original login stock is consumed');
  eq(await scalar('select count(*)::int from cyclo_sticker_boosters where opened_at is not null'),1,'original referral stock is consumed');
  eq(await scalar('select count(*)::int from cyclo_stickers_edition_boosters where opened_at is not null'),1,'original gala stock is consumed');
  const closedGala=await scalar('select id from cyclo_stickers_edition_boosters where sporting_director_id=$1 and opened_at is null limit 1',[id('a')]);
  await db.exec("create function public.isolated_fail_stock() returns trigger language plpgsql as $$begin raise exception 'isolated stock write failure';end$$;create trigger isolated_fail_stock before update on cyclo_stickers_edition_boosters for each row execute function public.isolated_fail_stock();");
  await as('a');await rejects(()=>rpc('open_current_cyclo_stickers_booster',[edition,'edition',closedGala]),/isolated stock/,'stock update failure rolls back opening');
  eq((await state()).owned.reduce((s,c)=>s+c.quantity,0),6,'failed stock consumption mints no cards');
  await admin();eq(await scalar('select count(*)::int from cyclo_stickers_openings'),3,'failed consumption leaves no receipt');
  eq(await scalar('select opened_at from cyclo_stickers_edition_boosters where id=$1',[closedGala]),null,'failed consumption preserves original pack');
  await db.exec('drop trigger isolated_fail_stock on cyclo_stickers_edition_boosters;drop function public.isolated_fail_stock();');
  await service();await rejects(()=>install({enabled:true,publicApproved:true,odds:{bronze:100,silver:0,gold:0,holographic:0}}),/barème utilisé/,'used edition economics cannot be changed');
  const changed=structuredClone(snapshot);changed.cards[0].name='Changed after sealing';await rejects(()=>install({},changed),/scellé/,'sealed catalogue cannot be replaced');
  await as('b');await rejects(()=>open('login','pack-login'),/ne vous appartient pas/,'receipt replay remains owner-bound');
  await admin();
  // Synthetic isolated inventory lets tests examine exact reservations and
  // reward effects independently of random draws, without touching real stock.
  await db.exec('delete from cyclo_stickers_card_inventory');
  await seedCard('a',1,3,true);await seedCard('a',8,1);await seedCard('b',9,2,true);await seedCard('b',10,1);
  const conservation=await rows('select card_number,sum(quantity)::int quantity from cyclo_stickers_card_inventory group by card_number order by card_number');
  await as('a');
  await rejects(()=>propose('too-many',[1,1,1],9),/Exemplaires/,'pasted copy cannot be proposed');
  await rejects(()=>propose('self',[1],9,'a'),/invalide/,'self trading rejected');
  await rejects(()=>propose('four',[1,1,8,8],9),/invalide/,'at most three outgoing copies');
  const offer=await propose('real',[1,1,8],9);eq(offer.state.owned.find(c=>c.cardNumber===1).reserved,2,'duplicates reserve exact copy count');
  const noticeReference=`cyclo-stickers:trade:${offer.offerId}:proposed`;
  const readNotice=()=>rows('select id,sporting_director_id,sender_name,subject,action_href,sent_at,read_at,archived_at from sporting_director_messages where source_reference=$1',[noticeReference]);
  await admin();
  const [legacyNotice]=await readNotice();
  eq(legacyNotice.action_href,'/jeu/album?saison=4&onglet=echanges','existing proposal uses previous album link');
  await db.exec(await read('20261114213000_notify_cyclo_stickers_trade_recipients'));
  const [updatedNotice]=await readNotice();
  eq(updatedNotice,{...legacyNotice,sender_name:'Synthetic a',subject:'Proposition d’échange Cyclo-Stickers',action_href:'/jeu/album?onglet=echanges&vue=recues'},'the existing unread offer opens received trades and keeps the original notice identity and timestamp');
  await as('a');
  eq((await propose('real',[1,1,8],9)).offerId,offer.offerId,'proposal request replay does not duplicate');
  await rejects(()=>propose('real',[1],9),/déjà utilisé/,'request id cannot mutate an existing offer');
  await rejects(()=>propose('second',[1],10),/seule proposition/,'one active outgoing offer');
  await rejects(()=>paste(8),/Aucune copie/,'reserved copy cannot be pasted');
  await rejects(()=>respond(offer.offerId,'accept'),/pas autorisée/,'sender cannot accept own outgoing trade');
  const search=await rpc('search_current_cyclo_stickers_collectors',[edition,'Synthetic b',9,20]);eq(search.length,1,'search resolves actual collector by DS/card');eq(search[0].availableCards.find(c=>c.cardNumber===9).quantity,1,'search protects pasted copy');
  await as('c');await rejects(()=>respond(offer.offerId,'accept'),/pas autorisée/,'unrelated director cannot respond');
  await as('b');const accepted=await respond(offer.offerId,'accept');eq(accepted.status,'accepted','recipient atomically accepts');
  eq((await respond(offer.offerId,'accept')).state.acceptedTradeCount,1,'repeated acceptance does not count twice');
  await admin();
  eq(await rows('select card_number,sum(quantity)::int quantity from cyclo_stickers_card_inventory group by card_number order by card_number'),conservation,'trade preserves every card copy globally');
  eq(await rows('select quantity,pasted,reserved from cyclo_stickers_card_inventory where sporting_director_id=$1 and card_number=1',[id('a')]),[{quantity:1,pasted:true,reserved:0}],'proposer retains pasted copy');
  eq(await rows('select quantity,pasted from cyclo_stickers_card_inventory where sporting_director_id=$1 and card_number=9',[id('b')]),[{quantity:1,pasted:true}],'recipient retains pasted copy');
  eq(await scalar('select count(*)::int from sporting_director_messages'),1,'only committed proposal generated one internal mail');
  await seedCard('a',11,2);await seedCard('b',12,2);
  await as('a');const cancelled=await propose('cancel',[11],12);await respond(cancelled.offerId,'cancel');eq((await state()).owned.find(c=>c.cardNumber===11).reserved,0,'cancel releases exact reservation');
  const declined=await propose('decline',[11],12);await as('b');await respond(declined.offerId,'decline');await as('a');eq((await state()).owned.find(c=>c.cardNumber===11).reserved,0,'decline releases reservation');
  const expired=await propose('expire',[11],12);await admin();await db.query("update cyclo_stickers_trade_offers set created_at=now()-interval '3 days',expires_at=now()-interval '1 day' where id=$1",[expired.offerId]);
  await as('a');eq((await state()).owned.find(c=>c.cardNumber===11).reserved,0,'read-only state excludes expired reservations');
  const replacement=await propose('after-expire',[11],12);await respond(replacement.offerId,'cancel');
  await as('b');eq((await respond(expired.offerId,'accept')).status,'expired','expired proposal cannot be accepted');
  await admin();
  eq(await rows('select sporting_director_id,sender_name,subject,action_href,read_at from sporting_director_messages where source_reference=$1',[`cyclo-stickers:trade:${replacement.offerId}:proposed`]),[{sporting_director_id:id('b'),sender_name:'Synthetic a',subject:'Proposition d’échange Cyclo-Stickers',action_href:'/jeu/album?onglet=echanges&vue=recues',read_at:null}],'new proposals send a single unread notice to the recipient with the sender and direct link');
  await seedCard('a',13,1);await seedCard('b',14,1);
  await as('a');const stockRace=await propose('stock-race',[13],14);await as('b');await paste(14);
  await rejects(()=>respond(stockRace.offerId,'accept'),/plus disponible/,'accept rechecks live recipient stock');
  await as('a');eq((await state()).owned.find(c=>c.cardNumber===13).reserved,1,'failed acceptance keeps proposer reservation and all copies');await respond(stockRace.offerId,'cancel');
  await admin();await seedCard('c',15,1);await seedCard('b',16,1);
  await db.exec("create function public.isolated_fail_mail() returns trigger language plpgsql as $$begin raise exception 'isolated mail write failure';end$$;create trigger isolated_fail_mail before insert on sporting_director_messages for each row execute function public.isolated_fail_mail();");
  await as('c');await rejects(()=>propose('failed-mail',[15],16),/isolated mail/,'mail failure rolls back a proposal');
  eq((await state()).outgoingOffers.length,0,'failed mail creates no active offer');eq((await state()).owned.find(c=>c.cardNumber===15).reserved,0,'failed mail reserves no copies');
  await admin();await db.exec('drop trigger isolated_fail_mail on sporting_director_messages;drop function public.isolated_fail_mail();');
  await as('c');const atomicOffer=await propose('atomic-copy',[15],16);await admin();
  const beforeFailedAccept=await rows('select sporting_director_id,card_number,quantity,reserved from cyclo_stickers_card_inventory order by sporting_director_id,card_number');
  await db.exec(`create function public.isolated_fail_copy() returns trigger language plpgsql as $$begin if new.card_number=15 and new.sporting_director_id='${id('b')}'::uuid then raise exception 'isolated recipient credit failure';end if;return new;end$$;create trigger isolated_fail_copy before insert on cyclo_stickers_card_inventory for each row execute function public.isolated_fail_copy();`);
  await as('b');await rejects(()=>respond(atomicOffer.offerId,'accept'),/isolated recipient/,'failed second-side credit rolls back both sides');
  await admin();eq(await rows('select sporting_director_id,card_number,quantity,reserved from cyclo_stickers_card_inventory order by sporting_director_id,card_number'),beforeFailedAccept,'late acceptance failure preserves all copies and reservations');
  eq(await scalar('select status from cyclo_stickers_trade_offers where id=$1',[atomicOffer.offerId]),'pending','failed acceptance preserves offer');
  await db.exec('drop trigger isolated_fail_copy on cyclo_stickers_card_inventory;drop function public.isolated_fail_copy();');
  await as('c');await respond(atomicOffer.offerId,'cancel');await paste(15);
  await admin();
  await db.exec(await read('20261114220000_allow_concurrent_cyclo_stickers_offers'));
  await seedCard('a',17,3,true);await seedCard('a',18,1);await seedCard('b',19,1);await seedCard('c',20,1);await seedCard('b',21,1);
  const stockBeforeParallelOffers=await rows('select card_number,sum(quantity)::int quantity from cyclo_stickers_card_inventory group by card_number order by card_number');
  await as('a');
  const firstPending=await propose('pending-for-b',[17],19);
  const secondPending=await propose('pending-for-c',[17],20,'c');
  const thirdPending=await propose('another-pending-for-b',[18],21);
  eq(new Set((await state()).outgoingOffers.map(offer=>offer.id)),new Set([firstPending.offerId,secondPending.offerId,thirdPending.offerId]),'simultaneous offers are allowed to the same and different recipients');
  eq((await state()).owned.find(card=>card.cardNumber===17).reserved,2,'distinct offers reserve separate copies of the same card');
  await rejects(()=>propose('unavailable-fourth',[17],21),/Exemplaires/,'pending offers cannot reserve a third copy by counting a pasted card');
  eq((await propose('pending-for-b',[17],19)).offerId,firstPending.offerId,'request replay still resolves its original offer even with other pending offers');

  await as('b');
  eq(new Set((await state()).incomingOffers.map(offer=>offer.id)),new Set([firstPending.offerId,thirdPending.offerId]),'the recipient sees both offers addressed to them');
  eq((await respond(firstPending.offerId,'accept')).status,'accepted','the recipient accepts one offer while the others remain pending');
  await as('a');
  eq((await state()).owned.find(card=>card.cardNumber===17),{cardNumber:17,quantity:2,pasted:true,reserved:1},'accepting one offer only transfers its reserved copy');
  eq((await respond(secondPending.offerId,'cancel')).status,'cancelled','the sender can cancel another pending offer');
  eq((await state()).owned.find(card=>card.cardNumber===17).reserved,0,'cancellation releases only its reservation');
  eq((await state()).owned.find(card=>card.cardNumber===18).reserved,1,'the other offer remains reserved');

  await admin();
  await db.query("update cyclo_stickers_trade_offers set created_at=now()-interval '3 days',expires_at=now()-interval '1 day' where id=$1",[thirdPending.offerId]);
  await as('a');
  const nextAfterExpiry=await propose('reuse-expired-copy',[18],20,'c');
  eq(nextAfterExpiry.state.owned.find(card=>card.cardNumber===18).reserved,1,'expiry releases exactly the copy used by a new offer');
  await respond(nextAfterExpiry.offerId,'cancel');
  await admin();
  eq(await scalar('select status from cyclo_stickers_trade_offers where id=$1',[thirdPending.offerId]),'expired','the old outgoing offer is expired before reusing its stock');
  eq(await rows('select card_number,sum(quantity)::int quantity from cyclo_stickers_card_inventory group by card_number order by card_number'),stockBeforeParallelOffers,'accepting, cancelling and expiring concurrent offers conserves stock');
  eq(await scalar('select count(*)::int from sporting_director_messages where source_reference=any($1)',[[firstPending.offerId,secondPending.offerId,thirdPending.offerId,nextAfterExpiry.offerId].map(id=>`cyclo-stickers:trade:${id}:proposed`)]),4,'each successful offer produces exactly one notification');

  await db.exec("update cyclo_stickers_editions set configuration=jsonb_set(configuration,'{maxOffersPerDay}','1')");
  await as('a');await rejects(()=>propose('daily-limit-is-still-enforced',[17],21),/limite de propositions/,'the daily proposal cap remains enforced');
  await admin();
  await db.exec("update cyclo_stickers_editions set configuration=jsonb_set(jsonb_set(configuration,'{maxOffersPerDay}','50'),'{maxIncomingOffers}','1')");
  await as('a');const holdsInboxSlot=await propose('hold-single-inbox-slot',[17],21);
  await rejects(()=>propose('inbox-limit-is-still-enforced',[18],21),/limite de propositions/,'the recipient inbox cap remains enforced');
  await respond(holdsInboxSlot.offerId,'cancel');
  await admin();await db.exec("update cyclo_stickers_editions set configuration=jsonb_set(jsonb_set(configuration,'{maxOffersPerDay}','10'),'{maxIncomingOffers}','20')");
  await admin();await db.exec("create function public.isolated_fail_finance() returns trigger language plpgsql as $$begin raise exception 'isolated finance write failure';end$$;create trigger isolated_fail_finance before insert on team_finance_transactions for each row execute function public.isolated_fail_finance();");
  await as('c');await rejects(()=>claim('count-1'),/isolated finance/,'late finance failure rolls back reward');
  await admin();eq(await scalar('select experience_points from sporting_directors where id=$1',[id('c')]),0,'failed reward credits no XP');eq(await scalar('select cash_balance::int from team_seasons where id=$1',[id('ts-c')]),0,'failed reward credits no cash');
  eq(await scalar('select count(*)::int from cyclo_stickers_achievement_claims where sporting_director_id=$1',[id('c')]),0,'failed reward is claimable again');
  eq(await scalar('select count(*)::int from reward_events where sporting_director_id=$1',[id('c')]),0,'failed reward writes no ledger event');
  await db.exec('drop trigger isolated_fail_finance on team_finance_transactions;drop function public.isolated_fail_finance();');
  await as('a');
  const claimed=await claim('count-1');eq(claimed.alreadyClaimed,false,'eligible real reward is paid');eq((await claim('count-1')).alreadyClaimed,true,'reward replay is harmless');
  await claim('trade');
  await admin();
  eq(await scalar('select cash_balance::int from team_seasons where id=$1',[id('ts-a')]),7500,'cash credited exactly once for first paste and first trade');
  eq(await rows('select experience_points,reputation_points::int from sporting_directors where id=$1',[id('a')]),[{experience_points:150,reputation_points:0}],'XP is credited exactly once');
  eq(await scalar('select count(*)::int from reward_events'),2,'reward ledger has exactly two real claims');eq(await scalar('select count(*)::int from team_finance_transactions where status=\'posted\''),2,'cash has corresponding posted finance entries');
  // Fifty pasted riders alone must never unlock the 69-sticker trophy.
  for(let n=1;n<=50;n++)await seedCard('a',n,1,true);
  await as('a');await rejects(()=>claim('count-50'),/pas encore terminé/,'all fifty riders do not finish the edition');
  await admin();for(let n=51;n<=69;n++)await seedCard('a',n,1,true);
  await as('a');await claim('count-50');await claim('count-50');
  await admin();eq(await scalar('select count(*)::int from sporting_director_trophies where trophy_key=\'cyclo_stickers_s4\''),1,'final trophy granted once per edition');
  eq(await scalar('select count(*)::int from sporting_director_trophy_notifications where trophy_key=\'cyclo_stickers_s4\''),1,'existing trophy notification trigger accepts edition trophy once');
  eq(await scalar('select cash_balance::int from team_seasons where id=$1',[id('ts-a')]),257500,'final additive 250000 cash paid once');
  eq(await rows('select experience_points,reputation_points::int from sporting_directors where id=$1',[id('a')]),[{experience_points:1150,reputation_points:100}],'final approved XP/reputation paid exactly once');
  eq(await scalar('select peak_reputation_points::int from sporting_directors where id=$1',[id('a')]),100,'existing peak reputation trigger still tracks rewards');
  for(let n=1;n<=10;n++)await seedCard('b',n,1,true);
  await db.query('update sporting_directors set experience_points=64000 where id=$1',[id('b')]);
  await db.exec("select set_config('test.cm_strength','10',false)");await as('b');await claim('count-10');await claim('count-10');
  await admin();eq(await scalar('select reputation_points::float8 from sporting_directors where id=$1',[id('b')]),5.5,'existing community-manager trigger adds its normal reputation bonus once');
  eq(await scalar('select experience_points from sporting_directors where id=$1',[id('b')]),64200,'current uncapped XP progression is preserved');
  const giftIssue=id('gazette-114');
  const otherIssue=id('gazette-115');
  const getGift=(issue=giftIssue)=>rpc('get_current_cyclogazette_booster_gift',[issue]);
  const claimGift=(issue=giftIssue)=>rpc('claim_current_cyclogazette_booster_gift',[issue]);
  await db.query(`insert into season_days values
    ($1,$3,2,date '2026-11-07'),($2,$3,3,date '2026-11-08')`,[id('day-s5-2'),id('day-s5-3'),id('s5')]);
  await db.query(`insert into cyclogazette_editions
    (id,season_id,season_day_id,issue_number,subtitle,issue_date,content,published_at) values
    ($1,$3,$4,114,'Gift issue',date '2026-11-07','{}',now()+interval '1 hour'),
    ($2,$3,$5,115,'Next issue',date '2026-11-08','{}',now()-interval '1 minute')`,
    [giftIssue,otherIssue,id('s5'),id('day-s5-2'),id('day-s5-3')]);
  await as('a');
  eq(await getGift(),null,'the gift remains hidden until its exact issue is published');
  await rejects(()=>claimGift(),/ne propose pas/,'an unpublished issue cannot grant a pack');
  eq(await getGift(otherIssue),null,'another published issue has no gift');
  await rejects(()=>claimGift(otherIssue),/ne propose pas/,'another issue cannot grant a pack');
  await admin();
  await db.query("update cyclogazette_editions set published_at=now()-interval '1 hour' where id=$1",[giftIssue]);
  await db.exec('set role anon');
  await rejects(()=>getGift(),/permission denied/,'anonymous gift state is denied');
  await rejects(()=>claimGift(),/permission denied/,'anonymous gift claim is denied');
  await as('inactive');
  await rejects(()=>claimGift(),/directeur actif/,'inactive director cannot receive a gift');
  await as('a');
  const packsBeforeGift=(await state()).boosterCount;
  eq(await getGift(),'available','published gift remains available when a later issue is published');
  eq((await state()).boosterCount,packsBeforeGift,'viewing the gift grants nothing');
  eq(await claimGift(),'claimed','claiming the Gazette gift succeeds');
  eq(await claimGift(),'claimed','claim retry returns the same successful status');
  eq(await getGift(),'claimed','the gift state is saved for this account');
  eq((await state()).boosterCount,packsBeforeGift+1,'the gift adds exactly one openable pack to the album');
  const giftPack=await scalar("select id from cyclo_stickers_booster_inventory where acquisition_source='gazette'");
  const giftAlbum=await state();
  const giftStock=giftAlbum.boosters.find(pack=>pack.id===giftPack);
  eq(giftStock?.acquisitionSource,'gazette','the gifted pack is labeled with its Gazette acquisition');
  eq(giftStock?.inventorySource,'login','the gifted pack keeps its opening discriminator');
  const openedGift=await rpc('open_current_cyclo_stickers_booster',[edition,'login',giftPack]);
  eq(openedGift.cards.length,2,'the Gazette pack opens through the regular album workflow');
  eq(packOrigins(openedGift.state),packOrigins({boosters:giftAlbum.boosters.filter(pack=>pack.id!==giftPack)}),'opening a Gazette pack preserves the other pack origins');
  eq(await claimGift(),'claimed','opening a gifted pack does not permit another claim');
  eq((await state()).boosterCount,packsBeforeGift,'the consumed gift remains counted only once');
  await as('b');
  eq(await getGift(),'available','each account has its own gift');
  eq(await claimGift(),'claimed','a second account can claim independently');
  await admin();
  eq(await scalar("select count(*)::int from cyclo_stickers_boosters where acquisition_source='gazette' and source_reference=$1",[giftIssue]),2,'exactly one gift receipt exists per claimant');

  const eveningIssue=id('gazette-121');
  const neighbouringIssue=id('gazette-122');
  await db.query(`insert into season_days values
    ($1,$3,9,date '2026-11-14'),($2,$3,10,date '2026-11-15')`,[id('day-s5-9'),id('day-s5-10'),id('s5')]);
  await db.query(`insert into cyclogazette_editions
    (id,season_id,season_day_id,issue_number,subtitle,issue_date,content,published_at) values
    ($1,$3,$4,121,'Evening gift issue',date '2026-11-14','{}',now()+interval '1 hour'),
    ($2,$3,$5,122,'Neighbouring issue',date '2026-11-15','{}',now()-interval '1 minute')`,
    [eveningIssue,neighbouringIssue,id('s5'),id('day-s5-9'),id('day-s5-10')]);
  await db.exec(await read('20261114230000_add_evening_gazette_booster_gift'));
  eq(await scalar("select count(*)::int from cyclo_stickers_boosters where acquisition_source='gazette'"),2,'the evening gift migration grants no packs');
  await as('a');
  eq(await getGift(),'claimed','the earlier Gazette receipt remains valid');
  eq(await getGift(eveningIssue),null,'the new gift is hidden while its issue is unpublished');
  await rejects(()=>claimGift(eveningIssue),/ne propose pas/,'the new gift cannot be claimed before publication');
  eq(await getGift(neighbouringIssue),null,'the next issue is ineligible');
  await rejects(()=>claimGift(neighbouringIssue),/ne propose pas/,'the next issue cannot grant another gift');
  await admin();
  await db.query("update cyclogazette_editions set published_at=now()-interval '1 minute' where id=$1",[eveningIssue]);
  await as('a');
  const packsBeforeEveningGift=(await state()).boosterCount;
  eq(await getGift(eveningIssue),'available','delayed publication preserves the gift on the intended issue');
  eq((await state()).boosterCount,packsBeforeEveningGift,'displaying the evening gift grants no packs');
  eq(await claimGift(eveningIssue),'claimed','the reader can claim the evening gift independently of the earlier one');
  eq(await claimGift(eveningIssue),'claimed','the evening gift claim is idempotent');
  eq((await state()).boosterCount,packsBeforeEveningGift+1,'the claim adds exactly one regular pack');
  await as('b');
  eq(await getGift(eveningIssue),'available','a second reader has a separate claim');
  eq(await claimGift(eveningIssue),'claimed','the second reader receives their pack');
  await admin();
  eq(await scalar("select count(*)::int from cyclo_stickers_boosters where acquisition_source='gazette' and source_reference=$1",[eveningIssue]),2,'one durable receipt exists per reader for the exact evening issue');

  await db.exec("update seasons set status=case when game_year=4 then 'completed' when game_year=5 then 'completed' else 'active' end");
  await as('a');eq((await state()).edition.collectionSeason,5,'later seasons preserve the old edition and unopened packs');
  eq(await getGift(eveningIssue),'claimed','the archived evening issue preserves the claim');
  await admin();await db.exec("update cyclo_stickers_editions set configuration=jsonb_set(configuration,'{enabled}','false')");await as('a');await rejects(()=>open('login','pack-login'),/pas encore disponible/,'server kill switch also guards opening replays');
  eq(await getGift(),null,'disabling the album hides the gift');
  await rejects(()=>claimGift(),/ne propose pas/,'disabling the album blocks gift claims');
  await admin();await db.exec('set role anon');await rejects(()=>state(),/permission denied/,'anonymous API access denied');

  await admin();
  const loginSource=await read('20261027170000_weekly_login_cyclo_stickers_boosters');
  await db.exec(table(loginSource,'weekly_login_booster_states'));
  await db.exec(fn(loginSource,'private.record_weekly_login_booster_connection'));
  await db.exec(fn(loginSource,'private.get_weekly_login_booster_progress'));
  await db.exec(await read('20261105141000_three_day_login_sticker_boosters'));
  const loginProgressMigration=await read('20261108151000_move_login_booster_progress_to_cyclo_stickers');
  await db.exec(loginProgressMigration);
  await db.exec(loginProgressMigration);
  await as('a');
  await rejects(()=>state(),/pas encore disponible/,'the progress migration still gates disabled editions');
  await admin();
  eq(await scalar('select count(*)::int from weekly_login_booster_states'),0,'deployment and disabled edition visits do not record a connection');
  await db.exec("update cyclo_stickers_editions set configuration=jsonb_set(configuration,'{enabled}','true')");
  await db.exec("update seasons set status=case game_year when 4 then 'completed' when 5 then 'active' else 'planned' end");
  await db.query(`insert into weekly_login_booster_states(sporting_director_id,last_connection_on,streak_started_on,consecutive_days)
    values($1,(now() at time zone 'Europe/Paris')::date-1,(now() at time zone 'Europe/Paris')::date-2,2)`,[id('a')]);
  const beforeLogin=await scalar('select count(*)::int from cyclo_stickers_booster_inventory where sporting_director_id=$1 and collection_season_id=$2 and opened_at is null',[id('a'),id('s5')]);
  await as('a');
  const thirdDay=await state();
  eq(thirdDay.weeklyLogin,{consecutiveDays:3,totalBoostersAwarded:1,boosterAwardedToday:true},'opening the album first records the third consecutive day');
  eq(thirdDay.boosterCount,beforeLogin+1,'the milestone pack is openable on the same response');
  eq((await state()).boosterCount,thirdDay.boosterCount,'a reload does not grant another milestone pack');
  await as('b');
  eq((await state()).weeklyLogin,{consecutiveDays:1,totalBoostersAwarded:0,boosterAwardedToday:false},'the new progress remains scoped to the authenticated account');
  await as('inactive');
  await rejects(()=>state(),/directeur actif/,'the migration preserves the active director requirement');
  await admin();await db.exec('set role anon');
  await rejects(()=>state(),/permission denied/,'the migration preserves anonymous denial');
  await admin();
  await db.exec(`create function public.get_current_game_objective_summary_cached()
    returns table(total_count integer,ready_count integer) language sql as $$ values (200,2) $$;`);
  await db.exec(await read('20261116230000_list_cyclo_stickers_reward_objectives'));
  await db.exec(await read('20261116231000_award_cyclo_stickers_trophy_per_season'));
  // Install a synthetic approved S5 edition to exercise the shared claim path.
  const nextEdition = 'cyclo-stickers-s5-isolated';
  await db.exec("update seasons set status=case when game_year=6 then 'active' else 'completed' end");
  await db.exec("select set_config('test.cm_strength','0',false)");
  await db.query('insert into team_seasons(id,team_id,season_id) values($1,$2,$3)', [id('ts-a-s6'),id('team-a'),id('s6')]);
  await db.query('insert into season_days values($1,$2,1)', [id('day-s6'),id('s6')]);
  await db.query(`insert into cyclo_stickers_editions
    (edition_id,source_season_id,collection_season_id,snapshot_sha256,snapshot,configuration)
    select $1,$2,$3,snapshot_sha256,snapshot,configuration
    from cyclo_stickers_editions where edition_id=$4`, [nextEdition,id('s5'),id('s6'),edition]);
  await db.query(`insert into cyclo_stickers_cards
    select $1,card_number,card_id,rarity,profile_key,kind from cyclo_stickers_cards where edition_id=$2`, [nextEdition,edition]);
  await db.query('insert into cyclo_stickers_collections(edition_id,sporting_director_id) values($1,$2)', [nextEdition,id('a')]);
  await db.query(`insert into cyclo_stickers_card_inventory(edition_id,sporting_director_id,card_number,quantity,pasted)
    select edition_id,$2,card_number,1,true from cyclo_stickers_cards where edition_id=$1`, [nextEdition,id('a')]);
  const installedEditions = () => rows(`select edition_id,snapshot_sha256,configuration
    from cyclo_stickers_editions order by edition_id`);
  const expectedEditions = await installedEditions();
  for (const installed of expectedEditions) {
    installed.configuration.achievements.find(achievement => achievement.id === 'count-50').cash = 500000;
  }
  const ledgerCount = await scalar('select count(*)::int from reward_events');
  await db.exec(await read('20261211120000_raise_cyclo_stickers_album_completion_reward'));
  eq(await installedEditions(),expectedEditions,'migration updates only the final cash reward in both installed editions');
  eq(await scalar(`select (achievement->>'cash')::int
    from jsonb_array_elements(private.cyclo_stickers_default_configuration()->'achievements') as achievement
    where achievement->>'id'='count-50'`),500000,'future editions use the new reward');
  eq(await scalar('select count(*)::int from reward_events'),ledgerCount,'migration itself pays no one');
  await service();
  await install({enabled:true,publicApproved:true});
  await admin();
  const previousXp = await scalar('select experience_points from sporting_directors where id=$1', [id('a')]);
  const previousReputation = await scalar('select reputation_points::int from sporting_directors where id=$1', [id('a')]);
  await as('a');
  const list = () => rows('select * from public.get_current_cyclo_stickers_reward_objectives()');
  const summary = () => rows('select * from public.get_current_game_objective_summary_with_album()');
  const objectivesBefore = await list();
  eq(objectivesBefore.length,38,'objective catalogue includes 19 successes for each owned published edition');
  const nextCompletion = objectivesBefore.find(row => row.edition_id === nextEdition && row.achievement_id === 'count-50');
  eq([nextCompletion.source_season,nextCompletion.current_value,nextCompletion.target_value,nextCompletion.is_completed,nextCompletion.claimed_at,nextCompletion.trophy,Number(nextCompletion.reward_cash)],
    [5,69,69,true,null,true,500000],'new edition completion has its own ready objective at the real album size');
  const oldCompletion = objectivesBefore.find(row => row.edition_id === edition && row.achievement_id === 'count-50');
  eq(Number(oldCompletion.reward_cash),250000,'the already claimed objective shows the actual settlement');
  eq(objectivesBefore.some(row => row.edition_id === edition && row.achievement_id === 'count-5' && row.is_completed && !row.claimed_at),
    true,'unclaimed older edition objective remains visible');
  const [summaryBefore] = await summary();
  eq(summaryBefore.total_count,238,'desktop summary reuses the general count and includes both albums');
  const claimNext = () => rpc('claim_current_cyclo_stickers_achievement', [nextEdition,'count-50']);
  const previousClaim = await claim('count-50');
  eq([previousClaim.alreadyClaimed,previousClaim.reward.cash],[true,250000],'a previous claim keeps its actual settlement');
  const nextClaim = await claimNext();
  eq([nextClaim.alreadyClaimed,nextClaim.reward.cash],[false,500000],'the completed S5 album has its own reward');
  eq((await claimNext()).alreadyClaimed,true,'the S5 completion also pays only once');
  eq((await list()).some(row => row.edition_id === nextEdition && row.achievement_id === 'count-50' && row.claimed_at !== null),
    true,'a collection claim clears only its own pending objective');
  eq((await summary())[0].ready_count,summaryBefore.ready_count-1,'desktop badge drops by one after collection');
  await as('inactive');
  eq(await list(),[],'inactive DS gets no collection objectives');
  await admin();await db.exec('set role anon');
  await rejects(()=>list(),/permission denied/,'anonymous rewards catalogue access is denied');
  await admin();
  eq(await rows("select trophy_key from sporting_director_trophies where trophy_key like 'cyclo_stickers_s%' order by trophy_key"),
    [{trophy_key:'cyclo_stickers_s4'},{trophy_key:'cyclo_stickers_s5'}],'each album awards its own source-season trophy');
  eq(await scalar("select count(*)::int from sporting_director_trophy_notifications where trophy_key='cyclo_stickers_s5'"),1,'one notification is produced for the S5 trophy');
  eq(await scalar('select cash_balance::int from team_seasons where id=$1', [id('ts-a-s6')]),500000,'the completion pays the S5 edition cash in the current season');
  eq(await scalar('select experience_points from sporting_directors where id=$1', [id('a')]),previousXp+1000,'the S5 edition pays its own XP');
  eq(await scalar('select reputation_points::int from sporting_directors where id=$1', [id('a')]),previousReputation+100,'the S5 edition pays its own reputation');
  await db.query('insert into team_seasons(id,team_id,season_id) values($1,$2,$3)', [id('ts-c-s6'),id('team-c'),id('s6')]);
  for (let card = 1; card <= 68; card++) await seedCard('c',card,1,true);
  await as('c');
  await rejects(()=>claim('count-50'),/pas encore terminé/,'the higher reward still requires every card in the older album');
  await admin();
  await seedCard('c',69,1,true);
  await as('c');
  eq((await claim('count-50')).reward.cash,500000,'the new reward also applies to an older album without a previous claim');
  eq((await claim('count-50')).alreadyClaimed,true,'retrying the older album claim does not pay it twice');
  await admin();
  eq(await scalar('select cash_balance::int from team_seasons where id=$1', [id('ts-c-s6')]),500000,'the older album pays the current team once');
  await as('a');
  const s4Objectives = (await list()).filter(row => row.edition_id === edition);
  eq(s4Objectives.length,19,'all S4 successes are in the public catalogue');
  for (const objective of s4Objectives) {
    const key = objective.achievement_id;
    eq(objective.is_completed,true,`completed S4 fixture unlocks ${key}`);
    const receipt = await claim(key);
    eq(receipt.alreadyClaimed,objective.claimed_at !== null,`claim status matches the catalogue for ${key}`);
    eq(receipt.reward,{
      cash:Number(objective.reward_cash),
      xp:objective.reward_experience,
      reputation:objective.reward_reputation,
    },`claim pays the published reward for ${key}`);
    eq((await claim(key)).alreadyClaimed,true,`claim replay pays nothing for ${key}`);
  }
  eq((await list()).filter(row => row.edition_id === edition && row.claimed_at !== null).length,
    19,'each of the 19 S4 rewards is collected exactly once');
  console.log(JSON.stringify({isolatedPostgresChecks:checks,productionAccess:false,editionSeeds:0,realStockSources:3,atomicCopyConservation:true,rewardsPaidOnce:true}));
}finally{await db.close();}
