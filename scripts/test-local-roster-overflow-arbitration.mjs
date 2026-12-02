import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

if (!process.argv[2]) throw new Error("Pass the installed PGlite module path.");
const { PGlite } = await import(pathToFileURL(process.argv[2]).href);
const db = new PGlite();
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const team = id(1), otherTeam = id(2), manager = id(3), user = id(4);
const rider = (n) => id(100 + n);
const read = async (name) => (await readFile(new URL("../supabase/migrations/" + name, import.meta.url), "utf8")).replaceAll("\r\n", "\n");

async function installFunction(migration, functionName) {
  const source = await read(migration);
  const exactName = functionName.replace(".", "\\.");
  const match = source.match(new RegExp("create (?:or replace )?function " + exactName + "\\([\\s\\S]*?\\$\\$;"));
  if (!match) throw new Error("Missing source function " + functionName);
  await db.exec(match[0]);
}

const queryValue = async (sql, params = []) => Object.values((await db.query(sql, params)).rows[0])[0];
const arbitration = () => queryValue("select public.get_current_team_roster_arbitration()");
const release = (ids) => queryValue("select public.release_current_team_roster_overflow($1::uuid[])", [ids]);
const authenticate = (userId) => db.query("select set_config('app.user_id',$1,false)", [userId]);
const register = () => db.query("insert into public.race_registrations values ($1,$2,$3,'accepted')", [id(615), id(16), id(604)]);
const enter = () => db.query("insert into public.race_rosters values ($1,$2,'selected')", [rider(5), id(613)]);
const blockedEntry = (promise) => assert.rejects(promise, (error) => error.code === "CR001");

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create schema private;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('app.user_id', true), '')::uuid
    $$;
    create function auth.role() returns text language sql stable as $$
      select current_setting('role')
    $$;
    create table seasons (id uuid primary key, game_year integer, status text, current_day_number integer);
    create table sporting_directors (id uuid primary key, auth_user_id uuid, status text);
    create table team_manager_assignments (sporting_director_id uuid, team_id uuid, role text, status text);
    create table team_seasons (
      id uuid primary key, team_id uuid, season_id uuid, status text, registration_country_id uuid, cash_balance numeric
    );
    create table roster_limits (team_id uuid primary key, capacity integer);
    create function public.get_team_roster_limit(p_team_id uuid) returns integer language sql stable as $$
      select coalesce((select capacity from public.roster_limits where team_id = p_team_id),35)
    $$;
    create table riders (id uuid primary key, first_name text, last_name text, status text);
    create table rider_contracts (
      id uuid primary key, rider_id uuid, team_id uuid, status text, start_season_id uuid, end_season_id uuid,
      left_season_id uuid, left_day_number integer
    );
    create unique index one_active_contract_per_rider on rider_contracts(rider_id) where status='active';
    create table direct_transfer_offers (
      id uuid primary key, rider_id uuid, offered_rider_id uuid, seller_team_id uuid, buyer_team_id uuid,
      status text, season_id uuid, effective_season_id uuid, effective_contract_id uuid, escrowed_at timestamptz,
      submitted_by_director_id uuid, responded_at timestamptz, response_note text
    );
    create table sporting_director_messages (
      sporting_director_id uuid, season_id uuid, team_season_id uuid, message_type text, sender_name text,
      subject text, preview text, body text, action_href text, action_label text, source_reference text,
      is_important boolean, unique (sporting_director_id, source_reference)
    );
    create table transfer_market_listings (
      id uuid primary key, rider_id uuid, seller_team_id uuid, status text, has_received_bid boolean default false,
      settled_at timestamptz
    );
    create table transfer_market_bids (listing_id uuid);
    create table races (id uuid primary key, competition_type text);
    create table race_editions (id uuid primary key, status text, season_id uuid, race_id uuid);
    create table race_registrations (id uuid primary key, team_season_id uuid, race_edition_id uuid, status text);
    create table race_rosters (rider_id uuid, race_registration_id uuid, status text);
    grant insert on race_registrations, race_rosters to authenticated;
    create table rider_equipment_pending_assignments (rider_id uuid, team_season_id uuid);
    create table rider_equipment_assignments (rider_id uuid);
    create table rider_form_camps (id uuid, rider_id uuid, team_season_id uuid, status text, completed_at timestamptz);
    create table stage_reconnaissances (id uuid, team_season_id uuid, status text, completed_at timestamptz);
    create table stage_reconnaissance_riders (reconnaissance_id uuid, form_camp_id uuid);
    create table naturalization_pauses (rider_id uuid, season_id uuid, day_number integer);
    create function public.pause_rider_naturalization_progress(uuid,uuid,integer) returns void language sql as $$
      insert into public.naturalization_pauses values ($1,$2,$3)
    $$;
    create function public.resume_rider_naturalization_progress(uuid,uuid,uuid) returns void language sql as $$ select $$;

    insert into seasons values ('${id(5)}',5,'active',28),('${id(6)}',6,'planned',1),('${id(7)}',7,'planned',1);
    insert into sporting_directors values ('${manager}','${user}','active');
    insert into team_manager_assignments values ('${manager}','${team}','general_manager','active');
    insert into team_seasons values
      ('${id(15)}','${team}','${id(5)}','active',null,10000),
      ('${id(16)}','${team}','${id(6)}','active',null,10000),
      ('${id(26)}','${otherTeam}','${id(6)}','active',null,20000);
    insert into riders
    select ('00000000-0000-4000-8000-' || lpad((100+n)::text,12,'0'))::uuid, 'Luc', n::text, 'active'
    from generate_series(1,40) as n;
    insert into riders values ('${rider(41)}','Luc','Retraité','retired');
    insert into rider_contracts
      (id,rider_id,team_id,status,start_season_id,end_season_id)
    select ('00000000-0000-4000-8000-' || lpad((200+n)::text,12,'0'))::uuid,
      ('00000000-0000-4000-8000-' || lpad((100+n)::text,12,'0'))::uuid,
      '${team}', 'active', '${id(5)}', '${id(6)}'
    from generate_series(1,37) as n;
    insert into rider_contracts
      (id,rider_id,team_id,status,start_season_id,end_season_id)
    values
      ('${id(301)}','${rider(1)}','${team}','planned','${id(7)}','${id(7)}'),
      ('${id(303)}','${rider(3)}','${otherTeam}','planned','${id(7)}','${id(7)}'),
      ('${id(338)}','${rider(38)}','${otherTeam}','active','${id(6)}','${id(6)}'),
      ('${id(339)}','${rider(39)}','${team}','active','${id(5)}','${id(5)}'),
      ('${id(340)}','${rider(40)}','${team}','planned','${id(7)}','${id(7)}'),
      ('${id(341)}','${rider(41)}','${team}','active','${id(5)}','${id(6)}');

    insert into direct_transfer_offers
      (id,rider_id,offered_rider_id,seller_team_id,buyer_team_id,status,season_id,effective_season_id,effective_contract_id,escrowed_at,submitted_by_director_id)
    values
      ('${id(403)}','${rider(3)}',null,'${team}','${otherTeam}','accepted','${id(6)}','${id(7)}','${id(303)}',now(),'${manager}'),
      ('${id(401)}','${rider(1)}',null,'${team}','${otherTeam}','pending','${id(6)}',null,null,null,'${manager}'),
      ('${id(402)}','${rider(38)}','${rider(2)}','${otherTeam}','${team}','pending','${id(6)}',null,null,null,'${manager}');
    insert into transfer_market_listings(id,rider_id,seller_team_id,status)
    values ('${id(501)}','${rider(1)}','${team}','open'),('${id(504)}','${rider(4)}','${team}','open');
    insert into transfer_market_bids values ('${id(504)}');

    insert into races values ('${id(600)}','standard');
    insert into race_editions values
      ('${id(601)}','completed','${id(6)}','${id(600)}'),
      ('${id(602)}','in_progress','${id(6)}','${id(600)}'),
      ('${id(603)}','planned','${id(6)}','${id(600)}'),
      ('${id(604)}','registration_open','${id(6)}','${id(600)}');
    insert into race_registrations values
      ('${id(611)}','${id(16)}','${id(601)}','accepted'),('${id(612)}','${id(16)}','${id(602)}','accepted'),
      ('${id(613)}','${id(16)}','${id(603)}','accepted'),('${id(614)}','${id(26)}','${id(603)}','accepted');
    insert into race_rosters values
      ('${rider(1)}','${id(611)}','selected'),('${rider(1)}','${id(612)}','selected'),
      ('${rider(1)}','${id(613)}','confirmed'),('${rider(1)}','${id(614)}','selected');
    insert into rider_equipment_assignments values ('${rider(1)}');
    insert into rider_equipment_pending_assignments values ('${rider(1)}','${id(16)}'),('${rider(1)}','${id(26)}');
  `);

  await installFunction("20261022190000_add_direct_transfer_trade_offers.sql", "private.lock_direct_transfer_scope");
  await installFunction("20261022190000_add_direct_transfer_trade_offers.sql", "public.cancel_pending_direct_transfer_offers");
  for (const name of ["detach_departing_rider", "stamp_rider_contract_departure", "handle_rider_contract_transition"]) {
    await installFunction("20260809120000_secure_rider_career_transitions.sql", "public." + name);
  }
  await db.exec(`
    create trigger stamp_departure before update of status on rider_contracts
    for each row execute function public.stamp_rider_contract_departure();
    create trigger handle_departure after update on rider_contracts
    for each row execute function public.handle_rider_contract_transition();
  `);
  await db.exec(await read("20261202125000_release_team_roster_overflow.sql"));
  await db.exec(await read("20261202125100_block_race_entry_for_overflow_roster.sql"));

  await authenticate(user);
  await db.exec("set role authenticated");
  assert.deepEqual(await arbitration(), { overflowCount: 0, eligibleRiderIds: [] });
  await assert.rejects(release([rider(1)]), /Aucune équipe active/);
  await db.exec("reset role");
  await db.query("update seasons set status = case when id=$1 then 'active' else 'completed' end where id in ($1,$2)", [id(6),id(5)]);
  await db.query("insert into roster_limits values ($1,40)", [team]);
  await db.exec("set role authenticated");
  assert.deepEqual(await arbitration(), { overflowCount: 0, eligibleRiderIds: [] });
  await db.exec("reset role");
  await db.query("delete from roster_limits where team_id=$1", [team]);

  await db.exec("set role authenticated");
  const snapshot = await arbitration();
  assert.equal(snapshot.overflowCount, 2);
  assert.equal(snapshot.eligibleRiderIds.length, 35);
  assert(snapshot.eligibleRiderIds.includes(rider(1)));
  assert(!snapshot.eligibleRiderIds.includes(rider(3)));
  assert(!snapshot.eligibleRiderIds.includes(rider(4)));
  assert(!snapshot.eligibleRiderIds.includes(rider(39)));
  assert(!snapshot.eligibleRiderIds.includes(rider(40)));
  assert(!snapshot.eligibleRiderIds.includes(rider(41)));
  await assert.rejects(release([rider(1),rider(1)]), /invalide/);
  await assert.rejects(release([rider(1),null]), /invalide/);
  await assert.rejects(release([rider(1)]), /exactement/);
  await assert.rejects(release([rider(1),rider(3)]), /ne peut plus/);
  await assert.rejects(release([rider(1),rider(4)]), /ne peut plus/);
  await assert.rejects(release([rider(1),rider(38)]), /ne peut plus/);
  assert.equal((await arbitration()).overflowCount, 2);
  await blockedEntry(register());
  await blockedEntry(enter());
  assert.equal(await release([rider(1),rider(2)]), 2);
  assert.deepEqual(await arbitration(), { overflowCount: 0, eligibleRiderIds: [] });
  await register();
  await enter();
  await assert.rejects(release([rider(5)]), /exactement/);
  await db.exec("reset role");

  const contracts = (await db.query("select id,status,left_season_id,left_day_number from rider_contracts where id in ($1,$2,$3,$4) order by id", [id(201),id(202),id(301),id(303)])).rows;
  assert.deepEqual(contracts.map(({ status }) => status), ["terminated","terminated","cancelled","planned"]);
  assert(contracts.slice(0,2).every((contract) => contract.left_season_id === id(6) && contract.left_day_number === 1));
  assert.equal(await queryValue("select count(*)::integer from riders where status='free_agent'"), 2);
  assert.deepEqual((await db.query("select status from race_rosters where rider_id=$1 order by race_registration_id", [rider(1)])).rows.map(({ status }) => status),
    ["selected","selected","withdrawn","selected"]);
  assert.equal(await queryValue("select status from race_registrations where id=$1", [id(615)]), "accepted");
  assert.equal(await queryValue("select status from race_rosters where rider_id=$1", [rider(5)]), "selected");
  assert.equal(await queryValue("select count(*)::integer from rider_equipment_assignments"), 0);
  assert.equal(await queryValue("select team_season_id from rider_equipment_pending_assignments"), id(26));
  assert.equal(await queryValue("select count(*)::integer from naturalization_pauses"), 2);
  assert.equal(await queryValue("select status from transfer_market_listings where id=$1", [id(501)]), "cancelled");
  assert.equal(await queryValue("select status from transfer_market_listings where id=$1", [id(504)]), "open");
  assert.equal(await queryValue("select count(*)::integer from direct_transfer_offers where status='cancelled'"), 2);
  assert.equal(await queryValue("select effective_contract_id from direct_transfer_offers where status='accepted' and escrowed_at is not null"), id(303));
  assert.equal(Number(await queryValue("select cash_balance from team_seasons where id=$1", [id(16)])), 10000);

  await authenticate(id(99));
  await db.exec("set role authenticated");
  assert.deepEqual(await arbitration(), { overflowCount: 0, eligibleRiderIds: [] });
  await assert.rejects(release([rider(5)]), /Aucune équipe active/);
  await db.exec("reset role; set role anon");
  await assert.rejects(arbitration(), /permission denied/);
  await assert.rejects(release([rider(5)]), /permission denied/);
  console.log("Arbitrage d’effectif, intégrité des transferts et réouverture des inscriptions validés sur PostgreSQL isolé.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await db.close();
}
