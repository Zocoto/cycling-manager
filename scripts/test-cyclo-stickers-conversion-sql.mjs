// Isolated PostgreSQL/WASM only. Reuse the reviewed cross-season trade suite so
// conversions are exercised against both generations of real reservation logic.
// No environment file, Supabase client, live credentials or network is loaded.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const crossUrl = new URL("./test-cross-season-cyclo-stickers-sql.mjs", import.meta.url);
const source = await readFile(crossUrl, "utf8");
const boundary = "  console.log(JSON.stringify({isolatedPostgresChecks:checks,crossSeasonIdentity:true";
assert.equal(source.split(boundary).length, 2, "The reviewed isolated cross-season fixture changed");
const exercise = String.raw`
  await admin();
  const beforeConversionMigration=await rows('select (select count(*) from cyclo_stickers_card_inventory)::int as stock_rows,(select coalesce(sum(quantity),0) from cyclo_stickers_card_inventory)::int as copies,(select count(*) from reward_events)::int as rewards,(select count(*) from cyclo_stickers_editions)::int as editions');
  await db.exec(await read('20261202100000_add_cyclo_stickers_card_conversion'));
  eq(await rows('select (select count(*) from cyclo_stickers_card_inventory)::int as stock_rows,(select coalesce(sum(quantity),0) from cyclo_stickers_card_inventory)::int as copies,(select count(*) from reward_events)::int as rewards,(select count(*) from cyclo_stickers_editions)::int as editions'),beforeConversionMigration,'conversion migration neither grants cards nor changes rewards or catalogues');
  eq(await scalar('select count(*)::int from cyclo_stickers_conversions'),0,'no fixture receipt is seeded by migration');
  eq(await scalar("select relrowsecurity from pg_class where oid='public.cyclo_stickers_conversions'::regclass"),true,'conversion receipts have RLS enabled');
  eq(await scalar("select has_table_privilege('authenticated','public.cyclo_stickers_conversions','INSERT')"),false,'players cannot invent conversion receipts');
  eq(await scalar("select has_table_privilege('authenticated','public.cyclo_stickers_conversions','SELECT')"),false,'players cannot bypass the authenticated state contract');
  eq(await scalar("select has_function_privilege('anon','public.convert_current_cyclo_stickers_cards(text,text,integer[],uuid,uuid)','EXECUTE')"),false,'anonymous conversion execution is denied');
  eq(await scalar("select has_function_privilege('authenticated','public.convert_current_cyclo_stickers_cards(text,text,integer[],uuid,uuid)','EXECUTE')"),true,'authenticated players may convert their own collection');

  const convert=(key,rarity,numbers,e=edition,expected='a')=>rpc('convert_current_cyclo_stickers_cards',[e,rarity,numbers,id('conversion-'+key),expected===null?null:id(expected)]);
  const rarityOf=(e,n)=>scalar('select rarity from cyclo_stickers_cards where edition_id=$1 and card_number=$2',[e,n]);
  const receipts=()=>scalar('select count(*)::int from cyclo_stickers_conversions');
  await db.exec('reset role;set role anon');
  await rejects(()=>convert('anon','bronze',Array(10).fill(21)),/permission denied/,'anonymous users cannot spend cards');
  await as('inactive');await rejects(()=>convert('inactive','bronze',Array(10).fill(21),edition,'inactive'),/directeur actif/,'inactive director cannot convert');

  await scenario('exact ratios, random target rarity and no automatic rewards',async()=>{
    for(const [rarity,n,count,target]of [['bronze',21,10,'silver'],['silver',6,5,'gold'],['gold',1,3,'holographic']]){
      await admin();await nextSeed('a',edition,n,count+1,true);await as('a');
      const result=await convert('ratio-'+rarity,rarity,Array(count).fill(n));
      eq(result.state.directorId,id('a'),'returned collection remains owned by actor');
      eq(result.state.edition.id,edition,'returned state is for selected album');
      eq(result.conversion.sourceRarity,rarity,'receipt freezes source rarity');
      eq(result.conversion.targetRarity,target,'receipt freezes the correct upgrade target');
      eq(result.conversion.spentCards,Array(count).fill(n),'receipt records each spent copy');
      eq(result.conversion.alreadyConverted,false,'first execution has a fresh receipt');
      await admin();
      eq(await rarityOf(edition,result.conversion.cardNumber),target,'received card always has promised rarity');
      eq(await stock(edition,'a',n),{quantity:1,reserved:0,pasted:true},'pasted source copy is preserved');
      const won=await stock(edition,'a',result.conversion.cardNumber);
      eq(won.quantity>=1,true,'one real loose copy is credited');
    }
    eq(await receipts(),3,'one receipt per successful conversion');
    eq(await scalar('select count(*)::int from reward_events'),0,'converting does not claim achievements or grant money');
    eq(await scalar('select coalesce(max(accepted_trade_count),0)::int from cyclo_stickers_collections'),0,'conversion is not counted as a player trade');
  });

  await scenario('last loose copies and mixed quantities are consumed only when selected',async()=>{
    for(let n=21;n<=30;n++)await nextSeed('a',edition,n,1,false);
    await as('a');const numbers=Array.from({length:10},(_,i)=>30-i);
    const result=await convert('last-loose','bronze',numbers);
    eq(result.conversion.spentCards,[...numbers].sort((a,b)=>a-b),'receipt canonicalizes order without discarding repeated copies');
    await admin();
    eq(await scalar('select sum(quantity)::int from cyclo_stickers_card_inventory where edition_id=$1 and sporting_director_id=$2 and card_number between 21 and 30',[edition,id('a')]),0,'explicitly selected unique loose cards can all be consumed');
    eq(await scalar('select count(*)::int from cyclo_stickers_card_inventory where edition_id=$1 and sporting_director_id=$2 and pasted',[edition,id('a')]),0,'receiving a card never auto-pastes it');
  });

  await scenario('an already-owned random reward remains a usable duplicate',async()=>{
    const targetNumbers=await rows("select card_number from cyclo_stickers_cards where edition_id=$1 and rarity='silver'",[edition]);
    for(const card of targetNumbers)await nextSeed('a',edition,card.card_number,1,true);
    await nextSeed('a',edition,21,11,true);await as('a');
    const result=await convert('owned-reward','bronze',Array(10).fill(21));
    await admin();
    eq(await stock(edition,'a',result.conversion.cardNumber),{quantity:2,reserved:0,pasted:true},'random selection can add a duplicate without changing the existing album sticker');
    eq((await stock(edition,'a',21)).quantity,1,'only the ten requested bronze copies were spent');
  });

  await scenario('idempotent receipts survive lost responses without reroll or double spending',async()=>{
    await nextSeed('a',edition,21,21,false);await as('a');
    const first=await convert('replay','bronze',Array(10).fill(21));
    const second=await convert('replay','bronze',Array(10).fill(21));
    eq(second.conversion.id,first.conversion.id,'same request returns original receipt ID');
    eq(second.conversion.cardNumber,first.conversion.cardNumber,'request retry never rerolls the card');
    eq(second.conversion.createdAt,first.conversion.createdAt,'receipt date is immutable');
    eq(second.conversion.alreadyConverted,true,'retry identifies the already performed operation');
    await rejects(()=>convert('replay','bronze',Array(10).fill(22)),/identifiant de conversion/,'same request cannot authorize another selection');
    await rejects(()=>convert('replay','silver',Array(5).fill(6)),/identifiant de conversion/,'same request cannot authorize another rarity');
    await admin();
    eq((await stock(edition,'a',21)).quantity,11,'replay spends source copies once');
    eq((await stock(edition,'a',first.conversion.cardNumber)).quantity,1,'replay grants exactly one destination copy');
    eq(await receipts(),1,'request uniqueness is enforced in storage');
    await as('b');await rejects(()=>convert('actor-switch','bronze',Array(10).fill(21)),/session a changé/,'server rejects changed authenticated actor before stock access');
    await as('a');await rejects(()=>convert('missing-actor','bronze',Array(10).fill(21),edition,null),/session a changé/,'expected actor is mandatory');
  });

  await scenario('strict shape, rarity and exact-quantity validation is atomic',async()=>{
    await nextSeed('a',edition,21,20,false);await nextSeed('a',edition,22,1,false);await nextSeed('a',edition,6,5,false);await as('a');
    for(const [rarity,numbers]of [[null,Array(10).fill(21)],['holographic',Array(3).fill(68)],['bronze',null],['bronze',[]],['bronze',Array(9).fill(21)],['bronze',Array(11).fill(21)],['bronze',[null,...Array(9).fill(21)]],['bronze',[0,...Array(9).fill(21)]],['bronze',[-1,...Array(9).fill(21)]],['bronze',[32768,...Array(9).fill(21)]]]){
      await rejects(()=>convert('shape',rarity,numbers),/invalide|nombre de cartes/,'malformed or unsupported selection is rejected');
    }
    await rejects(()=>convert('mixed','bronze',[6,...Array(9).fill(21)]),/même rareté/,'mixed-rarity selection is rejected');
    await rejects(()=>convert('absent','bronze',[999,...Array(9).fill(21)]),/même rareté/,'absent catalogue card is rejected');
    await rejects(()=>convert('insufficient','bronze',[21,...Array(9).fill(22)]),/plus disponibles/,'second insufficient stock rejects entire transaction');
    await rejects(()=>rpc('convert_current_cyclo_stickers_cards',[edition,'bronze',Array(10).fill(21),null,id('a')]),/invalide/,'missing idempotence identifier is rejected');
    await rejects(()=>rpc('convert_current_cyclo_stickers_cards',[edition,'bronze',[Array(5).fill(21),Array(5).fill(21)],id('two-dimensions'),id('a')]),/nombre de cartes/,'multi-dimensional arrays are rejected before normalisation');
    await rejects(()=>scalar("select public.convert_current_cyclo_stickers_cards($1,$2,'[0:9]={21,21,21,21,21,21,21,21,21,21}'::integer[],$3,$4)",[edition,'bronze',id('zero-based'),id('a')]),/nombre de cartes/,'noncanonical array bounds cannot bypass card count validation');
    await admin();eq((await stock(edition,'a',21)).quantity,20,'earlier valid source row was not partially spent');
    eq((await stock(edition,'a',22)).quantity,1,'insufficient row remains unchanged');eq(await receipts(),0,'failed conversion leaves no receipt');
  });

  await scenario('receipt identity and inventory remain scoped to the authenticated owner',async()=>{
    await nextSeed('a',edition,21,10,false);await nextSeed('b',edition,21,10,false);
    await as('a');const a=await convert('shared-request-value','bronze',Array(10).fill(21));
    await as('b');const b=await convert('shared-request-value','bronze',Array(10).fill(21),edition,'b');
    eq(b.state.directorId,id('b'),'second owner receives only their own state');
    eq(a.conversion.id===b.conversion.id,false,'same UUID is independent for separate owners');
    await admin();eq(await receipts(),2,'receipt uniqueness includes authenticated owner');
    await db.exec('grant select on cyclo_stickers_conversions to authenticated');
    await as('a');eq((await rows('select id from cyclo_stickers_conversions')).map(row=>row.id),[a.conversion.id],'RLS keeps another owner receipt private even after a hypothetical read grant');
    await as('b');eq((await rows('select id from cyclo_stickers_conversions')).map(row=>row.id),[b.conversion.id],'RLS switches receipt visibility with authenticated actor');
  });

  await scenario('pasted copies and pending legacy reservations cannot be spent',async()=>{
    await nextSeed('a',edition,21,10,true);await as('a');
    await rejects(()=>convert('pasted','bronze',Array(10).fill(21)),/plus disponibles/,'pasted copy is not loose inventory');
    await admin();await nextSeed('a',edition,21,12,false);await as('a');
    const offer=await propose('conversion-legacy',[21,21,21],9);
    await rejects(()=>convert('reserved','bronze',Array(10).fill(21)),/plus disponibles/,'legacy reserved copies cannot be converted');
    await admin();eq(await stock(edition,'a',21),{quantity:12,reserved:3,pasted:false},'pending legacy reservation is preserved exactly');
    await db.query("update cyclo_stickers_trade_offers set created_at=now()-interval '2 days',expires_at=now()-interval '1 minute' where id=$1",[offer.offerId]);
    await as('a');await convert('expired-legacy','bronze',Array(10).fill(21));await admin();
    eq(await stock(edition,'a',21),{quantity:2,reserved:0,pasted:false},'expired legacy copies are safely released before conversion');
    eq(await scalar('select status from cyclo_stickers_trade_offers where id=$1',[offer.offerId]),'expired','original expiry path remains responsible for reservation bookkeeping');
  });

  await scenario('cross-season reservations are protected and expired reservations are released',async()=>{
    await nextSeed('a',edition,21,12,false);await nextSeed('b',next,1,3,true);await as('a');
    const offer=await give('conversion-cross','b',[ref(edition,21),ref(edition,21),ref(edition,21)],[ref(next,1)]);
    await rejects(()=>convert('cross-reserved','bronze',Array(10).fill(21)),/plus disponibles/,'cross-season held copies are protected');
    await admin();eq(await stock(edition,'a',21),{quantity:12,reserved:3,pasted:false},'cross reservation is not erased by failed conversion');
    await db.query("update cyclo_stickers_cross_trade_offers set created_at=now()-interval '2 days',expires_at=now()-interval '1 minute' where id=$1",[offer.offerId]);
    await as('a');await convert('expired-cross','bronze',Array(10).fill(21));await admin();
    eq(await stock(edition,'a',21),{quantity:2,reserved:0,pasted:false},'expired cross-season reservation uses safe shared expiry helper');
  });

  await scenario('published album boundaries and reward pools fail closed',async()=>{
    await nextSeed('a',edition,21,10,false);await nextSeed('a',next,21,10,false);await as('a');
    await rejects(()=>convert('future','bronze',Array(10).fill(21),future),/pas encore disponible/,'future album cannot be converted');
    const result=await convert('next-album','bronze',Array(10).fill(21),next);
    eq(result.conversion.editionId,next,'chosen album identity remains in receipt');
    await admin();eq((await stock(edition,'a',21)).quantity,10,'converting another season never consumes source-album cards with same number');
    eq((await stock(next,'a',21)).quantity,0,'only selected album source stock is consumed');
    // Fault injection in the isolated synthetic database only: emulate a
    // broken target pool, then re-enable the immutable-catalogue guard.
    await db.exec('alter table cyclo_stickers_cards disable trigger preserve_cyclo_stickers_cards');
    await db.query("update cyclo_stickers_cards set rarity='gold' where edition_id=$1 and rarity='silver'",[edition]);
    await db.exec('alter table cyclo_stickers_cards enable trigger preserve_cyclo_stickers_cards');
    await as('a');await rejects(()=>convert('empty-target','bronze',Array(10).fill(21)),/Aucune carte/,'empty target rarity fails before consuming cards');
    await admin();eq((await stock(edition,'a',21)).quantity,10,'missing target pool causes no stock loss');
    await db.query("update cyclo_stickers_editions set configuration=jsonb_set(configuration,'{enabled}','false') where edition_id=$1",[next]);
    await as('a');await rejects(()=>convert('next-album','bronze',Array(10).fill(21),next),/pas encore disponible/,'replay cannot expose a withdrawn album');
  });

  await scenario('competing requests cannot spend more copies than owned',async()=>{
    await nextSeed('a',edition,21,10,false);await as('a');
    const result=await convert('competing-1','bronze',Array(10).fill(21));
    await rejects(()=>convert('competing-2','bronze',Array(10).fill(21)),/plus disponibles/,'a second request after the common collection lock cannot overspend');
    await admin();eq((await stock(edition,'a',21)).quantity,0,'stock never becomes negative');
    eq((await stock(edition,'a',result.conversion.cardNumber)).quantity,1,'one successful request grants one copy');
    eq(await receipts(),1,'only successful conversion is recorded');
  });

  await admin();
  const conversionDef=await scalar("select pg_get_functiondef('public.convert_current_cyclo_stickers_cards(text,text,integer[],uuid,uuid)'::regprocedure)");
  eq(conversionDef.indexOf('p_expected_director_id<>v_director')<conversionDef.indexOf('lock_cyclo_stickers_collections'),true,'actor consent is checked before any mutation or lock');
  eq(conversionDef.indexOf('lock_cyclo_stickers_collections')<conversionDef.indexOf('select * into v_receipt'),true,'idempotent receipt is checked while holding common owner lock');
  eq(conversionDef.indexOf('lock_cyclo_stickers_collections')<conversionDef.indexOf('quantity=quantity-v_copy.quantity'),true,'stock consumption is serialized with all album mutations');
  eq(conversionDef.includes('set lock_timeout')||conversionDef.includes("SET lock_timeout TO '500ms'"),true,'conversion lock wait is bounded');
  eq(conversionDef.includes('where edition_id=p_edition and sporting_director_id=v_director and request_id=p_request_id'),true,'receipt lookup uses its owner/edition/request unique index');
  eq(await scalar("select count(*)::int from pg_indexes where tablename='cyclo_stickers_conversions' and indexdef like '%(edition_id, sporting_director_id, request_id)%'"),1,'idempotence has an indexed unique key');
`;

const augmented = source
  .replace(boundary, exercise + boundary)
  .replace('new URL("./test-persistent-cyclo-stickers-sql.mjs", import.meta.url)',
    'new URL("./test-persistent-cyclo-stickers-sql.mjs", ' + JSON.stringify(crossUrl.href) + ')');
try {
  await import("data:text/javascript;base64," + Buffer.from(augmented).toString("base64"));
} catch (error) {
  console.error(JSON.stringify({ message: error.message, actual: error.actual, expected: error.expected }));
  process.exitCode = 1;
}
