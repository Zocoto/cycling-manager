// Isolated PostgreSQL/WASM only. No credentials, HTTP, .env, or live connections.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';

const modulePath = process.argv[2] ?? 'C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js';
if (!isAbsolute(modulePath) || !modulePath.replaceAll('\\', '/').endsWith('/@electric-sql/pglite/dist/index.js')) {
  throw Error('An absolute local PGlite module is required; production database connections are unsupported.');
}
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const read = path => readFileSync(path, 'utf8').replace(/^\ufeff/, '').replaceAll('\r', '');
const rows = async (sql, args = []) => (await db.query(sql, args)).rows;
const scalar = async (sql, args = []) => Object.values((await rows(sql, args))[0])[0];
let checks = 0;
const check = (actual, expected, why) => { assert.deepEqual(actual, expected, why); checks++; };
// Every dependency below is copied from its actual migration, never a permissive
// stand-in for the dismiss, compensation, salary, race, or departure code.
function definition(path, name) {
  const source = read(`supabase/migrations/${path}`);
  const start = source.search(new RegExp(`create(?: or replace)? function ${name.replaceAll('.', '\\.')}\\s*\\(`, 'i'));
  assert.ok(start >= 0, `Real function ${name} is present in ${path}`);
  const tail = source.slice(start);
  const delimiter = tail.match(/\bas (\$[a-z_0-9]*\$)/i)?.[1];
  assert.ok(delimiter, `Dollar-quoted function ${name}`);
  const end = tail.indexOf(delimiter, tail.indexOf(delimiter) + delimiter.length);
  return tail.slice(0, end + delimiter.length) + ';';
}
const staffSource = '20260920133000_waive_welcome_scout_first_season_salary.sql';
const riderSource = '20260827080000_allow_free_mutual_dismissals_in_debt.sql';
const transferSource = '20261022190000_add_direct_transfer_trade_offers.sql';
const careerSource = '20260809120000_secure_rider_career_transitions.sql';
const migrationPath = 'supabase/migrations/20261212163041_add_free_contract_release_consumable.sql';
const capturePath = process.argv[3] ?? 'C:/Dev/artifacts/free-contract-release-item-20261212/before.json';
const captured = existsSync(capturePath) ? JSON.parse(read(capturePath)).rows : [];
const realFunctions = [
  [staffSource, 'public.dismiss_current_team_staff', 'dismiss_current_team_staff(uuid)'],
  [riderSource, 'public.dismiss_current_team_rider', 'dismiss_current_team_rider(uuid)'],
  ['20260809140000_add_direct_transfer_offers_and_rider_dismissals.sql', 'public.calculate_rider_dismissal_compensation', 'calculate_rider_dismissal_compensation(uuid,uuid,uuid)'],
];
const loadedDefinitions = [];
const body = value => {
  const delimiter = value.match(/\bas (\$[a-z_0-9]*\$)/i)[1];
  return value.split(delimiter)[1].replaceAll('\r', '').trim();
};
async function admin(sql, args = []) {
  await db.exec('reset role');
  const result = await rows(sql, args);
  await db.exec('set role authenticated');
  return result;
}
const value = async (sql, args = []) => Object.values((await admin(sql, args))[0])[0];
const auth = async user => { await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? '']); };
const redeem = (type = 'rider', target = id(100), request = id(900)) => scalar('select public.redeem_current_contract_release($1,$2,$3)', [type, target, request]);
const targets = () => scalar('select public.get_current_contract_release_targets()');
const stock = () => value(`select (select count(*) from daily_reward_inventory where reward_key='free-contract-release' and status='available' and team_season_id='${id(5)}')::int + coalesce((select sum(quantity)::int from team_item_inventory where team_season_id='${id(5)}' and inventory_item_id=(select id from inventory_catalog_items where item_key='free-contract-release')),0)`);
// Failed statements use savepoints because assertions run in an outer fixture
// transaction. PostgreSQL must roll back its complete statement before inspect.
async function rejects(action, pattern = /./) {
  await db.exec('savepoint expected_failure');
  try { await assert.rejects(action, pattern); checks++; }
  finally { await db.exec('rollback to savepoint expected_failure; release savepoint expected_failure'); }
}
async function scenario(name, run) {
  await db.exec('begin');
  try {
    await auth(id(1));
    await db.exec('set role authenticated');
    await run();
    console.log(`PASS ${name}`);
  } finally { await db.exec('rollback; reset role'); }
}

try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema private;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated;
    create table sporting_directors(id uuid primary key,auth_user_id uuid,status text);
    create table teams(id uuid primary key);
    create table team_manager_assignments(sporting_director_id uuid,team_id uuid,role text,status text);
    create table seasons(id uuid primary key,game_year int,status text,current_day_number int);
    create table season_days(id uuid primary key,season_id uuid,day_number int);
    create table team_seasons(id uuid primary key,team_id uuid,season_id uuid,status text,currency text default 'EUR',cash_balance numeric default 20000,registration_country_id uuid);
    create table riders(id uuid primary key,first_name text,last_name text,status text,country_id uuid);
    create table rider_contracts(id uuid primary key,rider_id uuid,team_id uuid,status text,start_season_id uuid,end_season_id uuid,salary_per_season numeric,currency_code text default 'EUR',acquisition_type text default 'free_agent',transfer_locked_season_id uuid,left_season_id uuid,left_day_number int);
    create table youth_academy_riders(id uuid primary key,team_id uuid,first_name text,last_name text,status text,promoted_rider_id uuid);
    create table staff_members(id uuid primary key,first_name text,last_name text,role text,level int,status text default 'active');
    create table staff_contracts(id uuid primary key,staff_member_id uuid,team_id uuid,status text,start_season_id uuid,end_season_id uuid,salary_per_season numeric,currency_code text default 'EUR',salary_waived_season_id uuid,terminated_at timestamptz,termination_compensation numeric,termination_season_id uuid,termination_day_number int);
    create table staff_rider_assignments(id uuid primary key,staff_contract_id uuid,rider_id uuid,status text,ended_at timestamptz);
    create table youth_scouting_missions(id uuid primary key,scout_contract_id uuid,status text,updated_at timestamptz);
    create table staff_academy_trainings(id uuid primary key,staff_contract_id uuid,status text,updated_at timestamptz);
    create table team_finance_transactions(id uuid primary key default gen_random_uuid(),team_season_id uuid,season_day_id uuid,day_number int,amount numeric,category text,status text,description text,source_reference text,posted_at timestamptz,unique(team_season_id,source_reference));
    create table inventory_catalog_items(id uuid primary key default gen_random_uuid(),item_key text unique,name text,description text,effect_summary text,category text,rarity text,effect_payload jsonb,icon_key text,is_consumable bool,status text,created_at timestamptz default now(),updated_at timestamptz default now());
    create table team_item_inventory(id uuid primary key default gen_random_uuid(),team_season_id uuid,inventory_item_id uuid,quantity int check(quantity>=0),acquisition_source text,acquired_at timestamptz default now(),updated_at timestamptz default now(),unique(team_season_id,inventory_item_id));
    create table daily_reward_catalog(reward_key text primary key,name text,description text,effect_summary text,importance int,effect_kind text,effect_payload jsonb,icon_key text,is_active bool,created_at timestamptz default now(),updated_at timestamptz default now(),constraint daily_reward_catalog_effect_allowed check(effect_kind in('form_boost','rider_experience','rating_boost','training_multiplier','scouting_boost','equipment','special_ability','naturalization','wildcard','instant_youth_promotion','custom_staff_recruitment','construction_time_reduction','staff_level_boost','injury_care','scouting_visibility','morale_boost')));
    create table daily_reward_inventory(id uuid primary key,sporting_director_id uuid,team_season_id uuid,reward_key text,status text,expires_after_game_year int,acquired_at timestamptz default now(),used_at timestamptz,usage_payload jsonb default '{}');
    create table direct_transfer_offers(id uuid primary key,rider_id uuid,offered_rider_id uuid,seller_team_id uuid,buyer_team_id uuid,season_id uuid,status text,submitted_by_director_id uuid,responded_at timestamptz,response_note text,effective_contract_id uuid,offered_effective_contract_id uuid,effective_season_id uuid);
    create table transfer_market_listings(id uuid primary key,rider_id uuid,seller_team_id uuid,status text,settled_at timestamptz,has_received_bid bool default false);
    create table transfer_market_bids(id uuid primary key,listing_id uuid,team_id uuid,amount numeric);
    create table sporting_director_messages(sporting_director_id uuid,season_id uuid,team_season_id uuid,message_type text,sender_name text,subject text,preview text,body text,action_href text,action_label text,source_reference text,is_important bool,unique(sporting_director_id,source_reference));
    create table race_editions(id uuid primary key,season_id uuid,status text);
    create table race_registrations(id uuid primary key,race_edition_id uuid,team_season_id uuid,status text);
    create table race_rosters(id uuid primary key,race_registration_id uuid,rider_id uuid,status text);
    create table stages(id uuid primary key,race_edition_id uuid,departure_at timestamptz,status text,distance_km numeric);
    create table official_stage_simulations(stage_id uuid,race_edition_id uuid);
    create table official_stage_simulation_claims(stage_id uuid references stages(id),race_edition_id uuid references race_editions(id));
    create table rider_equipment_assignments(rider_id uuid,equipment_item_id uuid);
    create table rider_equipment_pending_assignments(id uuid primary key,rider_id uuid,team_season_id uuid,equipment_item_id uuid);
    create table rider_form_camps(id uuid primary key,rider_id uuid,team_season_id uuid,status text,completed_at timestamptz);
    create table stage_reconnaissances(id uuid primary key,team_season_id uuid,status text,completed_at timestamptz);
    create table stage_reconnaissance_riders(reconnaissance_id uuid,form_camp_id uuid);
    create table fixture_naturalization_pauses(rider_id uuid,season_id uuid,day_number int);
    create table fixture_contract_transitions(ordinal bigint generated always as identity,contract_id uuid,status text);
    create function public.fixture_track_contract_transition() returns trigger language plpgsql as $$begin insert into public.fixture_contract_transitions(contract_id,status) values(new.id,new.status);return new;end;$$;
    create function public.pause_rider_naturalization_progress(uuid,uuid,int) returns void language sql as $$insert into public.fixture_naturalization_pauses values($1,$2,$3)$$;
    create function public.resume_rider_naturalization_progress(uuid,uuid,uuid) returns void language sql as $$select$$;
    -- Only the unrelated global market worker is stubbed. Real offer
    -- cancellation, ownership, contract, salary and race bodies run below.
    create function public.settle_transfer_market() returns void language sql as $$select$$;
    create function public.settle_current_team_finances() returns void language plpgsql security definer set search_path='' as $$
    begin
      with due as (
        update public.team_finance_transactions tx set status='posted',posted_at=now()
        from public.team_seasons ts,public.seasons s,public.team_manager_assignments a,public.sporting_directors d
        where tx.team_season_id=ts.id and ts.season_id=s.id and s.status='active'
          and tx.status='pending' and tx.day_number<=s.current_day_number
          and a.team_id=ts.team_id and a.sporting_director_id=d.id and a.role='general_manager' and a.status='active'
          and d.auth_user_id=auth.uid() and d.status='active'
        returning tx.team_season_id,tx.amount
      ), totals as (select team_season_id,sum(amount) amount from due group by team_season_id)
      update public.team_seasons ts set cash_balance=ts.cash_balance+totals.amount from totals where ts.id=totals.team_season_id;
    end;$$;
  `);
  for (const [source, name, signature] of realFunctions) {
    const repo = definition(source, name);
    const capture = captured.find(row => row.kind === 'function' && row.data.signature === signature)?.data;
    if (capture) check(body(capture.definition), body(repo), `${name}: production capture matches the repository source body`);
    loadedDefinitions.push(capture?.definition ?? repo);
    await db.exec(loadedDefinitions.at(-1));
  }
  for (const [source, name] of [
    ['20261105103000_normalize_ordinary_consumable_duplicates.sql', 'private.inventory_consumable_equivalence'],
    [transferSource, 'private.lock_direct_transfer_scope'],
    [transferSource, 'public.cancel_pending_direct_transfer_offers'],
    [transferSource, 'public.cancel_direct_offers_on_rider_departure'],
    ['20261023160000_allow_future_races_in_rider_trades.sql', 'private.assert_trade_races_not_started'],
    ['20260720203000_create_rewards_finances_and_rankings.sql', 'public.sync_rider_salary_installments'],
    ['20260720203000_create_rewards_finances_and_rankings.sql', 'public.handle_finance_contract_change'],
    [staffSource, 'public.sync_staff_salary_installments'],
    ['20260721160000_create_staff_management.sql', 'public.handle_staff_contract_finance_change'],
    [careerSource, 'public.detach_departing_rider'],
    [careerSource, 'public.stamp_rider_contract_departure'],
    [careerSource, 'public.handle_rider_contract_transition'],
  ]) await db.exec(definition(source, name));
  await db.exec(`
    revoke all on function public.dismiss_current_team_staff(uuid), public.dismiss_current_team_rider(uuid) from public;
    grant execute on function public.dismiss_current_team_staff(uuid), public.dismiss_current_team_rider(uuid) to authenticated;
    create trigger rider_finance_sync after insert or update of status,salary_per_season on rider_contracts for each row execute function public.handle_finance_contract_change();
    create trigger staff_finance_sync after insert or update of status,salary_per_season,salary_waived_season_id on staff_contracts for each row execute function public.handle_staff_contract_finance_change();
    create trigger rider_departure_stamp before update of status on rider_contracts for each row execute function public.stamp_rider_contract_departure();
    create trigger rider_departure_cleanup after update of status on rider_contracts for each row execute function public.handle_rider_contract_transition();
    create trigger rider_offer_cleanup after update of status,team_id on rider_contracts for each row execute function public.cancel_direct_offers_on_rider_departure();
    create trigger fixture_track_contract_transition after update of status on rider_contracts for each row execute function public.fixture_track_contract_transition();
    insert into teams values('${id(3)}'),('${id(13)}');
    insert into sporting_directors values('${id(2)}','${id(1)}','active'),('${id(12)}','${id(11)}','active'),('${id(22)}','${id(21)}','inactive');
    insert into team_manager_assignments values('${id(2)}','${id(3)}','general_manager','active'),('${id(12)}','${id(13)}','general_manager','active');
    insert into seasons values('${id(4)}',5,'active',7),('${id(6)}',6,'planned',1);
    insert into team_seasons(id,team_id,season_id,status) values('${id(5)}','${id(3)}','${id(4)}','active'),('${id(7)}','${id(3)}','${id(6)}','planned'),('${id(15)}','${id(13)}','${id(4)}','active');
    insert into season_days select gen_random_uuid(),season.id,day from seasons season cross join (values(7),(14),(21),(28)) days(day);
    insert into riders values('${id(100)}','Own','Rider','active',null),('${id(101)}','Foreign','Rider','active',null),('${id(102)}','Future','Rider','active',null),('${id(103)}','Retired','Rider','retired',null),('${id(104)}','Other','Rider','active',null);
    insert into youth_academy_riders values('${id(105)}','${id(3)}','Junior','Rider','active',null);
    insert into rider_contracts(id,rider_id,team_id,status,start_season_id,end_season_id,salary_per_season) values
      ('${id(200)}','${id(100)}','${id(3)}','active','${id(4)}','${id(4)}',4000),
      ('${id(201)}','${id(100)}','${id(3)}','planned','${id(6)}','${id(6)}',5000),
      ('${id(202)}','${id(101)}','${id(13)}','active','${id(4)}','${id(4)}',4000),
      ('${id(203)}','${id(102)}','${id(3)}','planned','${id(6)}','${id(6)}',4000),
      ('${id(204)}','${id(103)}','${id(3)}','active','${id(4)}','${id(4)}',4000),
      ('${id(205)}','${id(104)}','${id(3)}','active','${id(4)}','${id(4)}',4000);
    insert into staff_members values('${id(300)}','Own','Coach','trainer',5,'active'),('${id(301)}','Foreign','Coach','trainer',5,'active'),('${id(302)}','Own','Scout','scout',1,'active');
    insert into staff_contracts(id,staff_member_id,team_id,status,start_season_id,end_season_id,salary_per_season) values
      ('${id(400)}','${id(300)}','${id(3)}','active','${id(4)}','${id(6)}',4000),
      ('${id(401)}','${id(301)}','${id(13)}','active','${id(4)}','${id(4)}',4000),
      ('${id(402)}','${id(302)}','${id(3)}','active','${id(4)}','${id(4)}',4000);
    insert into staff_rider_assignments values('${id(410)}','${id(400)}','${id(100)}','active',null);
    insert into youth_scouting_missions values('${id(411)}','${id(400)}','active',null);
    insert into staff_academy_trainings values('${id(412)}','${id(400)}','active',null);
    insert into race_editions values('${id(500)}','${id(4)}','planned');
    insert into race_registrations values('${id(501)}','${id(500)}','${id(5)}','accepted');
    insert into race_rosters values('${id(502)}','${id(501)}','${id(100)}','confirmed');
    insert into stages values('${id(503)}','${id(500)}',now()+interval '2 days','planned',120);
    insert into rider_equipment_assignments values('${id(100)}','${id(590)}');
    insert into rider_equipment_pending_assignments values('${id(591)}','${id(100)}','${id(5)}','${id(590)}');
    insert into rider_form_camps values('${id(592)}','${id(100)}','${id(5)}','planned',null);
    insert into stage_reconnaissances values('${id(593)}','${id(5)}','planned',null);
    insert into stage_reconnaissance_riders values('${id(593)}','${id(592)}');
    insert into direct_transfer_offers(id,rider_id,seller_team_id,buyer_team_id,season_id,status,submitted_by_director_id) values('${id(600)}','${id(100)}','${id(3)}','${id(13)}','${id(4)}','pending','${id(12)}');
    insert into transfer_market_listings(id,rider_id,seller_team_id,status) values('${id(601)}','${id(100)}','${id(3)}','open');
    insert into team_finance_transactions(team_season_id,day_number,amount,category,status,source_reference,posted_at) values
      ('${id(5)}',1,-70,'other','posted','historical-debt',now()-interval '1 day'),
      ('${id(5)}',7,-250,'other','pending','due-debt',null),
      ('${id(7)}',7,-1250,'rider_salary','pending','rider-salary:${id(201)}:${id(6)}:1',null);
  `);
  const migration = read(migrationPath);
  // Exercise the migration's source and exact-anchor guards against genuinely
  // reachable definitions, before applying it to the successful fixture.
  for (const original of loadedDefinitions) {
    await db.exec('begin');
    try {
      const delimiter = original.match(/\bas (\$[a-z_0-9]*\$)/i)[1];
      await db.exec(original.replace(delimiter, () => `${delimiter}\n-- fixture source drift\n`));
      await assert.rejects(db.exec(migration), /Contract-release dismissal source drift/); checks++;
    } finally { await db.exec('rollback'); }
  }
  for (const [changed, pattern] of [
    ["alter table daily_reward_catalog drop constraint daily_reward_catalog_effect_allowed; alter table daily_reward_catalog add constraint daily_reward_catalog_effect_allowed check(effect_kind='unknown')", /Unexpected daily reward effect constraint/],
    ["create or replace function private.inventory_consumable_equivalence(p_source text,p_key text,p_kind text,p_payload jsonb) returns text language sql immutable as $$select p_key$$", /Unexpected inventory equivalence definition/],
  ]) {
    await db.exec('begin');
    try { await db.exec(changed); await assert.rejects(db.exec(migration), pattern); checks++; }
    finally { await db.exec('rollback'); }
    check(await scalar("select count(*)::int from inventory_catalog_items where item_key='free-contract-release'"), 0, 'Rejected migrations leave no partial catalog item');
    check(await scalar("select to_regclass('private.contract_release_receipts')::text"), null);
  }
  const aclBefore = await scalar("select proacl::text from pg_proc where oid='public.dismiss_current_team_staff(uuid)'::regprocedure");
  const riderAclBefore = await scalar("select proacl::text from pg_proc where oid='public.dismiss_current_team_rider(uuid)'::regprocedure");
  await db.exec(migration);
  check(await scalar("select proacl::text from pg_proc where oid='public.dismiss_current_team_staff(uuid)'::regprocedure"), aclBefore, 'Existing dismiss ACL is preserved');
  check(await scalar("select proacl::text from pg_proc where oid='public.dismiss_current_team_rider(uuid)'::regprocedure"), riderAclBefore);
  check(await scalar("select name from inventory_catalog_items where item_key='free-contract-release'"), 'Bon de sortie');
  check(await scalar("select rarity from inventory_catalog_items where item_key='free-contract-release'"), 'uncommon');
  check(await scalar("select effect_payload->>'effectKind' from inventory_catalog_items where item_key='free-contract-release'"), 'contract_release');
  check(await scalar("select (effect_payload->>'level')::int from inventory_catalog_items where item_key='free-contract-release'"), 5);
  check(await scalar("select importance from daily_reward_catalog where reward_key='free-contract-release'"), 5);
  check(await scalar("select effect_kind from daily_reward_catalog where reward_key='free-contract-release'"), 'contract_release');
  check(await scalar("select private.inventory_consumable_equivalence('daily_reward','free-contract-release','contract_release','{\"level\":5}')"), 'free-contract-release');
  check(await scalar("select private.inventory_consumable_equivalence('item','free-contract-release','other','{\"effectKind\":\"contract_release\",\"level\":5}')"), 'free-contract-release');
  check(await scalar("select private.inventory_consumable_equivalence('item','free-contract-release','other','{\"effectKind\":\"contract_release\",\"level\":4}')"), 'item:free-contract-release');
  check(await scalar("select private.inventory_consumable_equivalence('item','potential-notebook','potential_boost','{\"potentialBonus\":1}')"), 'potential-notebook');
  for (const fn of ['public.get_current_contract_release_targets()', 'public.redeem_current_contract_release(text,uuid,uuid)']) {
    check(await scalar('select has_function_privilege($1,$2,$3)', ['authenticated',fn,'execute']), true);
    check(await scalar('select has_function_privilege($1,$2,$3)', ['anon',fn,'execute']), false);
    check(await scalar('select has_function_privilege($1,$2,$3)', ['service_role',fn,'execute']), false);
  }
  for (const fn of ['private.contract_release_compensation(uuid,uuid,text,uuid)', 'private.contract_release_block_reason(uuid,uuid,text,uuid)']) {
    check(await scalar('select has_function_privilege($1,$2,$3)', ['authenticated',fn,'execute']), false);
  }
  await db.exec(`
    insert into team_item_inventory(team_season_id,inventory_item_id,quantity) select '${id(5)}',id,3 from inventory_catalog_items where item_key='free-contract-release';
    insert into team_item_inventory(team_season_id,inventory_item_id,quantity) select '${id(15)}',id,7 from inventory_catalog_items where item_key='free-contract-release';
    insert into daily_reward_inventory(id,sporting_director_id,team_season_id,reward_key,status,expires_after_game_year,acquired_at) values
      ('${id(700)}','${id(2)}','${id(5)}','free-contract-release','available',2147483647,now()-interval '2 days'),
      ('${id(701)}','${id(2)}','${id(5)}','free-contract-release','available',2147483647,now()-interval '1 day'),
      ('${id(702)}','${id(12)}','${id(15)}','free-contract-release','available',2147483647,now()-interval '3 days');
  `);

  await scenario('authentication, ownership, juniors, future contracts, and private access', async () => {
    await auth(null); await rejects(() => targets()); await rejects(() => redeem());
    await auth(id(21)); check(await targets(), {riders:[],staffMembers:[]}); await rejects(() => redeem());
    await auth(id(1));
    for (const target of [101,102,103,105,999]) await rejects(() => redeem('rider', id(target)));
    await rejects(() => redeem('staff', id(401)));
    await rejects(() => redeem('junior', id(105)));
    await rejects(() => redeem('rider', null));
    await rejects(() => redeem('rider', id(100), null));
    await rejects(() => db.query('select * from private.contract_release_waivers'), /permission denied/);
    await rejects(() => db.query('select * from private.contract_release_receipts'), /permission denied/);
    await rejects(() => db.query(`insert into private.contract_release_waivers values(txid_current(),'${id(3)}','rider','${id(100)}')`), /permission denied/);
    await rejects(() => db.query(`select private.contract_release_compensation('${id(3)}','${id(4)}','rider','${id(100)}')`), /permission denied/);
    check(await stock(), 5);
    check(await value('select count(*)::int from private.contract_release_receipts'), 0);
  });
  await scenario('lazy target metadata includes eligible level 5 staff without finance mutation', async () => {
    const before = await value("select md5(string_agg(row_to_json(tx)::text,',' order by id)) from team_finance_transactions tx");
    const result = await targets();
    check(result.riders.find(rider => rider.id === id(100))?.eligible, true);
    check(result.staffMembers.find(member => member.id === id(400))?.level, 5);
    check(result.staffMembers.find(member => member.id === id(400))?.eligible, true);
    check(result.riders.some(rider => rider.id === id(101) || rider.id === id(105)), false);
    check(await value("select md5(string_agg(row_to_json(tx)::text,',' order by id)) from team_finance_transactions tx"), before);
    check(await value(`select cash_balance::int from team_seasons where id='${id(5)}'`), 20000);
  });
  await scenario('rider redemption consumes one daily unit, clears commitments and cancels future salaries', async () => {
    await admin(`update team_item_inventory set quantity=0 where team_season_id='${id(5)}'`);
    const historical = await value("select row_to_json(tx)::text from team_finance_transactions tx where source_reference='historical-debt'");
    const result = await redeem();
    check(result.targetType, 'rider'); check(result.targetId, id(100)); check(result.alreadyApplied, false);
    check(await stock(), 1);
    check(await value(`select status from daily_reward_inventory where id='${id(700)}'`), 'used');
    check(await value(`select quantity from team_item_inventory where team_season_id='${id(5)}'`), 0);
    check(await value(`select status from rider_contracts where id='${id(200)}'`), 'terminated');
    check(await value(`select status from rider_contracts where id='${id(201)}'`), 'cancelled');
    check(await value(`select jsonb_agg(jsonb_build_object('id',contract_id,'status',status) order by ordinal) from fixture_contract_transitions where contract_id in ('${id(200)}','${id(201)}')`), [{id:id(201),status:'cancelled'},{id:id(200),status:'terminated'}], 'Cancel our planned contract before ending the active contract');
    check(await value(`select status from riders where id='${id(100)}'`), 'free_agent');
    check(await value(`select count(*)::int from rider_equipment_assignments where rider_id='${id(100)}'`), 0);
    check(await value(`select count(*)::int from rider_equipment_pending_assignments where rider_id='${id(100)}'`), 0);
    check(await value(`select status from race_rosters where id='${id(502)}'`), 'withdrawn');
    check(await value(`select status from rider_form_camps where id='${id(592)}'`), 'cancelled');
    check(await value(`select status from stage_reconnaissances where id='${id(593)}'`), 'cancelled');
    check(await value(`select status from direct_transfer_offers where id='${id(600)}'`), 'cancelled');
    check(await value(`select status from transfer_market_listings where id='${id(601)}'`), 'cancelled');
    check(await value(`select count(*)::int from team_finance_transactions where status='pending' and (source_reference like 'rider-salary:${id(200)}:%' or source_reference like 'rider-salary:${id(201)}:%')`), 0);
    check(await value("select status from team_finance_transactions where source_reference='due-debt'"), 'posted');
    check(await value(`select cash_balance::int from team_seasons where id='${id(5)}'`), 14750, 'Only the five normally due salaries and the previous debt are deducted');
    check(await value("select row_to_json(tx)::text from team_finance_transactions tx where source_reference='historical-debt'"), historical);
    check(await value("select count(*)::int from team_finance_transactions where source_reference like '%dismissal:%' or amount>0"), 0, 'No synthetic refund or dismissal fee');
    check(await value('select count(*)::int from private.contract_release_waivers'), 0, 'Waiver cannot leak to a later call in the same transaction');
    const receipt = (await admin('select * from private.contract_release_receipts'))[0];
    check(Number(receipt.compensation_waived), 8000, 'Includes the current remaining 3000 plus future contract 5000');
    const repeat = await redeem();
    check(repeat.alreadyApplied, true); check(await stock(), 1);
    await rejects(() => redeem('rider', id(104), id(900)));
    await auth(id(11)); await rejects(() => redeem()); await auth(id(1));
    check(await value('select count(*)::int from private.contract_release_receipts'), 1);
    check(await value(`select count(*)::int from fixture_naturalization_pauses where rider_id='${id(100)}' and season_id='${id(4)}' and day_number=7`), 1, 'Real departure cleanup runs once after the final commitment ends');
  });
  await scenario('level 5 staff uses generic stock and preserves due debt and historical salary', async () => {
    await admin("delete from daily_reward_inventory where team_season_id=$1", [id(5)]);
    const before = await value("select sum(amount)::int from team_finance_transactions where status='posted'");
    await redeem('staff', id(400));
    check(await stock(), 2);
    check(await value(`select status from staff_contracts where id='${id(400)}'`), 'terminated');
    check(await value(`select termination_compensation::int from staff_contracts where id='${id(400)}'`), 0);
    check(await value(`select status from staff_rider_assignments where id='${id(410)}'`), 'ended');
    check(await value(`select status from youth_scouting_missions where id='${id(411)}'`), 'cancelled');
    check(await value(`select status from staff_academy_trainings where id='${id(412)}'`), 'cancelled');
    check(await value(`select count(*)::int from team_finance_transactions where source_reference like 'staff-contract:${id(400)}:%' and status='pending'`), 0);
    check(await value(`select count(*)::int from team_finance_transactions where source_reference like 'staff-contract:${id(400)}:%' and status='posted'`), 1);
    check(await value("select count(*)::int from team_finance_transactions where amount>0 or source_reference like '%dismissal:%'"), 0);
    assert.ok((await value("select sum(amount)::int from team_finance_transactions where status='posted'")) < before); checks++;
    check(await value('select compensation_waived::int from private.contract_release_receipts'), 3000);
    check((await redeem('staff', id(400))).alreadyApplied, true); check(await stock(), 2);
  });
  await scenario('no stock, foreign stock, expired/used daily units and canonical payload validation', async () => {
    await admin(`delete from team_item_inventory where team_season_id='${id(5)}'`);
    await admin(`update daily_reward_inventory set status='used' where id='${id(700)}'`);
    await admin(`update daily_reward_inventory set status='expired' where id='${id(701)}'`);
    await rejects(() => redeem());
    check(await value(`select status from rider_contracts where id='${id(200)}'`), 'active');
    check(await value(`select quantity from team_item_inventory where team_season_id='${id(15)}'`), 7);
    await admin("update daily_reward_inventory set status='available',sporting_director_id=$1 where id=$2", [id(12),id(701)]);
    await rejects(() => redeem());
    await admin("update inventory_catalog_items set effect_payload=effect_payload||'{\"effectKind\":\"forged\"}'::jsonb where item_key='free-contract-release'");
    await admin("insert into team_item_inventory(team_season_id,inventory_item_id,quantity) select $1,id,1 from inventory_catalog_items where item_key='free-contract-release'", [id(5)]);
    await rejects(() => redeem());
    check(await value('select count(*)::int from private.contract_release_receipts'), 0);
  });
  for (const [name, sql] of [
    ['in-progress race', `update race_editions set status='in_progress' where id='${id(500)}'`],
    ['departure frozen in five minutes', `update stages set departure_at=now()+interval '4 minutes' where id='${id(503)}'`],
    ['official simulation already frozen', `insert into official_stage_simulations values('${id(503)}','${id(500)}')`],
    ['worker simulation claim already frozen', `insert into official_stage_simulation_claims values('${id(503)}','${id(500)}')`],
    ['worker precomputation six minutes before departure', `update stages set departure_at=now()+interval '6 minutes' where id='${id(503)}'`],
    ['completed stage inside unfinished tour', `update stages set status='completed' where id='${id(503)}'`],
    ['auction with an existing bid', `update transfer_market_listings set has_received_bid=true where id='${id(601)}'`],
    ['auction bid row even with stale listing flag', `insert into transfer_market_bids values('${id(602)}','${id(601)}','${id(13)}',500)`],
    ['accepted future sale', `update direct_transfer_offers set status='accepted',effective_season_id='${id(6)}',effective_contract_id='${id(201)}' where id='${id(600)}'`],
    ['accepted future trade consideration', `update direct_transfer_offers set status='accepted',effective_season_id='${id(6)}',rider_id='${id(104)}',offered_rider_id='${id(100)}',buyer_team_id='${id(3)}',seller_team_id='${id(13)}' where id='${id(600)}'`],
    ['planned contract at another club', `insert into rider_contracts(id,rider_id,team_id,status,start_season_id,end_season_id,salary_per_season) values('${id(206)}','${id(100)}','${id(13)}','planned','${id(6)}','${id(6)}',6000)`],
  ]) await scenario(`${name} blocks redemption with stock intact`, async () => {
    await admin(sql);
    check((await targets()).riders.find(rider => rider.id === id(100))?.eligible, false);
    await rejects(() => redeem()); check(await stock(), 5);
    check(await value(`select status from rider_contracts where id='${id(200)}'`), 'active');
  });
  for (const [name, sql, type, target] of [
    ['negative cash', `update team_seasons set cash_balance=-1 where id='${id(5)}'`, 'rider',100],
    ['ordinary due debts make dismissal free', `update team_seasons set cash_balance=500 where id='${id(5)}'`, 'rider',100],
    ['zero remaining rider salary', `update rider_contracts set salary_per_season=0 where rider_id='${id(100)}'`, 'rider',100],
    ['welcome staff waived salary', `update staff_contracts set salary_waived_season_id='${id(4)}' where id='${id(400)}'`, 'staff',400],
    ['all staff installments due', `update seasons set current_day_number=28 where id='${id(4)}'`, 'staff',400],
  ]) await scenario(`${name} does not spend a useless item`, async () => {
    await admin(sql); await rejects(() => redeem(type,id(target))); check(await stock(), 5);
  });
  await scenario('a low positive balance permits a real waiver without synthetic cash', async () => {
    await admin(`update team_seasons set cash_balance=6000 where id='${id(5)}'`);
    await redeem();
    check(await value(`select cash_balance::int from team_seasons where id='${id(5)}'`), 750);
    check(await stock(), 4);
    check(await value("select count(*)::int from team_finance_transactions where amount>0 or source_reference like '%dismissal:%'"), 0);
  });
  await scenario('the final generic unit is removed and a replay still succeeds with zero stock', async () => {
    await admin(`delete from daily_reward_inventory where team_season_id='${id(5)}'`);
    await admin(`update team_item_inventory set quantity=1 where team_season_id='${id(5)}'`);
    await redeem('staff', id(400));
    check(await stock(), 0);
    check(await value(`select count(*)::int from team_item_inventory where team_season_id='${id(5)}'`), 0);
    check((await redeem('staff', id(400))).alreadyApplied, true);
    await rejects(() => redeem('staff', id(402), id(901)));
    check(await value(`select status from staff_contracts where id='${id(402)}'`), 'active');
  });
  for (const [name, trigger] of [
    ['stock write fails after the normal dismissal', "create trigger fixture_fail_after_release before update of quantity on team_item_inventory for each row execute function public.fixture_fail_after_release()"],
    ['receipt write fails after stock consumption', "create trigger fixture_fail_after_release before insert on private.contract_release_receipts for each row execute function public.fixture_fail_after_release()"],
  ]) await scenario(`${name} rolls the entire operation back`, async () => {
    await admin("create function public.fixture_fail_after_release() returns trigger language plpgsql as $$begin raise exception 'fixture failure after dismissal';end;$$");
    await admin(trigger);
    await rejects(() => redeem(), /fixture failure after dismissal/);
    check(await stock(), 5);
    check(await value(`select status from rider_contracts where id='${id(200)}'`), 'active');
    check(await value(`select status from rider_contracts where id='${id(201)}'`), 'planned');
    check(await value(`select status from direct_transfer_offers where id='${id(600)}'`), 'pending');
    check(await value(`select count(*)::int from rider_equipment_assignments where rider_id='${id(100)}'`), 1);
    check(await value('select count(*)::int from private.contract_release_receipts'), 0);
    check(await value('select count(*)::int from private.contract_release_waivers'), 0);
    check(await value(`select cash_balance::int from team_seasons where id='${id(5)}'`), 20000);
  });
  await scenario('a failed normal dismissal rolls back finance, stock, receipt and waiver', async () => {
    await admin(`create function public.fixture_fail_release() returns trigger language plpgsql as $$begin if new.status='terminated' then raise exception 'fixture forced dismissal failure';end if; return new;end;$$`);
    await admin('create trigger fixture_fail_release before update of status on rider_contracts for each row execute function public.fixture_fail_release()');
    const before = await value("select md5(string_agg(row_to_json(tx)::text,',' order by id)) from team_finance_transactions tx");
    await rejects(() => redeem(), /fixture forced dismissal failure/);
    check(await stock(), 5);
    check(await value('select count(*)::int from private.contract_release_receipts'), 0);
    check(await value('select count(*)::int from private.contract_release_waivers'), 0);
    check(await value(`select status from rider_contracts where id='${id(201)}'`), 'planned');
    check(await value(`select status from direct_transfer_offers where id='${id(600)}'`), 'pending');
    check(await value("select md5(string_agg(row_to_json(tx)::text,',' order by id)) from team_finance_transactions tx"), before);
    check(await value(`select cash_balance::int from team_seasons where id='${id(5)}'`), 20000);
  });
  await scenario('client settings cannot waive the ordinary paid dismissal', async () => {
    await db.query("select set_config('contract_release.waive_compensation','true',true),set_config('app.contract_release','true',true),set_config('app.free_contract_release','true',true)");
    const result = await scalar('select public.dismiss_current_team_rider($1)', [id(100)]);
    check(Number(result.compensation), 8000);
    check(await stock(), 5);
    check(await value('select count(*)::int from private.contract_release_receipts'), 0);
    check(await value("select amount::int from team_finance_transactions where source_reference like 'rider-dismissal:%'"), -8000);
  });
  await scenario('the ordinary mutual dismissal and welcome staff waiver keep their free behavior', async () => {
    await admin(`update team_seasons set cash_balance=-1 where id='${id(5)}'`);
    const result = await scalar('select public.dismiss_current_team_rider($1)', [id(100)]);
    check(Number(result.compensation), 0); check(result.mutualAgreement, true);
    await admin(`update staff_contracts set salary_waived_season_id='${id(4)}' where id='${id(400)}'`);
    check(Number(await scalar('select public.dismiss_current_team_staff($1)', [id(400)])), 0);
    check(await stock(), 5);
    check(await value('select count(*)::int from private.contract_release_receipts'), 0);
    check(await value("select count(*)::int from team_finance_transactions where source_reference like '%dismissal:%' or amount>0"), 0);
  });
  await scenario('successful release does not waive a second ordinary dismissal in the same transaction', async () => {
    await redeem('staff', id(400));
    check(Number(await scalar('select public.dismiss_current_team_staff($1)', [id(402)])), 3000);
    check(await stock(), 4);
    check(await value("select count(*)::int from team_finance_transactions where source_reference like 'staff-dismissal:%'"), 1);
  });
  console.log(JSON.stringify({ checks, isolated: true, productionBodiesChecked: captured.filter(row => row.kind === 'function').length, sourceDriftGuards: true, realDismissBodies: true, realSalaryAndDepartureTriggers: true, realRaceBlockers: true, financeSettlement: 'isolated due-debt fixture', rollbackAndReplay: true }));
} catch (error) {
  console.error(error.stack ?? error.message, error.where ?? ''); process.exitCode = 1;
} finally { await db.close(); }
