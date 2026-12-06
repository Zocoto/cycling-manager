// Isolated PostgreSQL/WASM only. No Supabase credentials or live connections.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

if (!process.argv[2]?.replaceAll("\\", "/").endsWith("/pglite/dist/index.js")) {
  throw new Error("Pass the path to an installed local PGlite module.");
}
const { PGlite } = await import(pathToFileURL(process.argv[2]).href);
const db = new PGlite();
const id = (number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const rows = async (sql, args = []) => (await db.query(sql, args)).rows;
const scalar = async (sql, args = []) => (await rows(sql, args))[0]?.value;
const readMigration = async (name) => readFile(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8");

async function loadFunction(migration, name) {
  const sql = await readMigration(migration);
  const start = sql.indexOf(`create or replace function public.${name}(`);
  assert.notEqual(start, -1, `Missing ${name}`);
  return sql.slice(start, sql.indexOf("$$;", start) + 3);
}

const item = { frame: id(90), otherFrame: id(91), partnerFrame: id(92) };
const race = {
  first: { id: id(10), stage: id(11), rider: id(101) },
  overlap: { id: id(20), stage: id(21), rider: id(102) },
  late: { id: id(30), stage: id(31), rider: id(103) },
  tour: { id: id(40), stage: id(41), rider: id(104) },
  foreign: { id: id(50), stage: id(51), rider: id(105) },
};
const tourSecondStage = id(42);
const slots = ["helmet", "gloves", "bib_shorts", "glasses", "shoes", "front_wheel", "rear_wheel", "frame"];

async function save(entry, choice, appliesToTour = false, stageId = entry.stage) {
  const loadout = slots.map((slot) => ({
    riderId: entry.rider,
    slot,
    mode: slot !== "frame" || choice === undefined ? "inherit" : choice === null ? "empty" : "item",
    equipmentItemId: slot === "frame" ? choice ?? null : null,
  }));
  return scalar("select public.save_current_team_race_equipment_plan($1,$2,$3,$4) value", [
    entry.id, stageId, JSON.stringify(loadout), appliesToTour,
  ]);
}

async function reservations(...stageIds) {
  const result = await scalar("select public.get_current_team_race_equipment_reservations($1::uuid[]) value", [stageIds]);
  return result.sort((left, right) => left.stage_id.localeCompare(right.stage_id)
    || left.equipment_item_id.localeCompare(right.equipment_item_id));
}

function stagePlan(stageId) {
  return rows("select equipment_item_id from public.race_stage_equipment_assignments where stage_id=$1", [stageId]);
}

function savePermanent(riderId, equipmentItemId) {
  return scalar("select public.save_current_team_equipment_assignments($1) value", [
    JSON.stringify([{ riderId, slot: "frame", equipmentItemId }]),
  ]);
}

const auth = (userId) => db.query("select set_config('test.auth_uid',$1,false)", [userId]);
const existingPlanMigration = "20260809101000_plan_race_stage_equipment";

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create schema private;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('test.auth_uid', true), '')::uuid
    $$;

    create table public.sporting_directors(id uuid primary key,auth_user_id uuid,status text);
    create table public.team_manager_assignments(sporting_director_id uuid,team_id uuid,role text,status text);
    create table public.seasons(id uuid primary key,status text,game_year int);
    create table public.season_days(id uuid primary key,season_id uuid,day_number int,calendar_date date);
    create table public.team_seasons(id uuid primary key,team_id uuid,season_id uuid,status text default 'active');
    create table public.race_categories(id uuid primary key,code text);
    create table public.races(id uuid primary key,name text,competition_type text);
    create table public.race_editions(id uuid primary key,season_id uuid,status text,race_category_id uuid,race_id uuid);
    create table public.stages(id uuid primary key,race_edition_id uuid,status text,departure_at timestamptz,stage_number int,season_day_id uuid,day_slot text,name text,distance_km numeric default 120);
    create table public.race_registrations(id uuid primary key,race_edition_id uuid,team_season_id uuid,status text,entry_method text default 'direct');
    create table public.race_rosters(id uuid primary key,race_registration_id uuid,rider_id uuid,status text);
    create table public.stage_rider_unavailabilities(stage_id uuid,race_edition_id uuid,rider_id uuid,reason text,result_status text,injury_id uuid,created_at timestamptz default now());
    create table public.riders(id uuid primary key);
    create table public.rider_contracts(rider_id uuid,team_id uuid,status text);
    create table public.equipment_catalog_items(id uuid primary key,name text,status text,slot_type text,acquisition_channel text,supplier_key text);
    create table public.team_equipment_inventory(team_season_id uuid,equipment_item_id uuid,quantity int);
    create table public.rider_equipment_assignments(rider_id uuid,slot_type text,equipment_item_id uuid,equipped_at timestamptz default now(),unique(rider_id,slot_type));
    create table public.rider_equipment_pending_assignments(team_season_id uuid,rider_id uuid,slot_type text,equipment_item_id uuid);
    create table public.equipment_partner_contracts(id uuid,team_id uuid,supplier_key text,status text,start_season_id uuid,end_season_id uuid,reputation_extra_item_id uuid);
    create table public.equipment_partner_products(supplier_key text,equipment_item_id uuid,offer_type text);
    create table public.equipment_partner_offers(contract_id uuid,equipment_item_id uuid,status text);
    create function public.equipment_slots_are_compatible(uuid,text,text) returns boolean language sql immutable as $$ select $2=$3 $$;
    create function public.settle_due_equipment_assignments(uuid) returns void language sql as $$ select $$;

    insert into public.sporting_directors values ('${id(1)}','${id(1)}','active'),('${id(2)}','${id(2)}','active');
    insert into public.team_manager_assignments values ('${id(1)}','${id(3)}','general_manager','active'),('${id(2)}','${id(4)}','general_manager','active');
    insert into public.seasons values ('${id(5)}','active',6);
    insert into public.season_days values ('${id(6)}','${id(5)}',10,current_date+1),('${id(7)}','${id(5)}',11,current_date+2);
    insert into public.team_seasons(id,team_id,season_id) values ('${id(8)}','${id(3)}','${id(5)}'),('${id(9)}','${id(4)}','${id(5)}');
    insert into public.race_categories values ('${id(60)}','elite');
    insert into public.equipment_catalog_items(id,name,status,slot_type,acquisition_channel) values
      ('${item.frame}','Cadre du Gala','active','frame','event_reward'),
      ('${item.otherFrame}','Cadre commercial','active','frame','commercial'),
      ('${item.partnerFrame}','Cadre partenaire','active','frame','equipment_partner');
    insert into public.team_equipment_inventory values
      ('${id(8)}','${item.frame}',1),('${id(8)}','${item.otherFrame}',1),('${id(9)}','${item.frame}',1);
    insert into public.equipment_partner_contracts(id,team_id,supplier_key,status,start_season_id,end_season_id)
      values ('${id(93)}','${id(3)}','brand','active','${id(5)}','${id(5)}');
    insert into public.equipment_partner_products values ('brand','${item.partnerFrame}','core');
    insert into public.riders values ('${id(106)}');
    insert into public.rider_contracts values ('${id(106)}','${id(3)}','active');
  `);

  const existing = await readMigration(existingPlanMigration);
  await db.exec(existing.slice(existing.indexOf("create table public.race_stage_equipment_assignments"),
    existing.indexOf("create or replace function public.save_current_team_race_equipment_plan(")));
  await db.exec(await readMigration("20260816130000_enforce_race_equipment_available_stock"));
  await db.exec(await loadFunction("20260918160000_prepare_pending_elite_wildcards", "is_race_registration_preparable"));
  const saveDefinition = (await loadFunction(existingPlanMigration, "save_current_team_race_equipment_plan"))
    .replace("limit 1;", "limit 1 for update of team_season;")
    .replace("registration.status = 'accepted'", "public.is_race_registration_preparable(registration.id)")
    .replace("and item.slot_type = entry.slot", "and public.equipment_slots_are_compatible(v_context.team_id, entry.slot, item.slot_type)")
    .replaceAll("item.acquisition_channel = 'commercial'", "item.acquisition_channel in ('commercial', 'event_reward')");
  await db.exec(saveDefinition);
  await db.exec(await loadFunction("20260824143000_optimize_bulk_equipment_assignments", "save_current_team_equipment_assignments"));

  for (const [index, [name, entry]] of Object.entries(race).entries()) {
    const team = name === "foreign" ? 9 : 8;
    const contractTeam = name === "foreign" ? 4 : 3;
    const day = name === "tour" ? 6 : 7;
    const dateOffset = name === "tour" ? 1 : 2;
    const late = name === "late";
    await db.query("insert into public.races values ($1,$2,'standard')", [entry.id, name]);
    await db.query("insert into public.race_editions values ($1,$2,'planned',$3,$1)", [entry.id, id(5), id(60)]);
    await db.query(`insert into public.stages(id,race_edition_id,status,departure_at,stage_number,season_day_id,day_slot,name)
      values ($1,$2,'planned',
      (current_date+$3::int+make_time($4,0,0)) at time zone 'Europe/Paris',1,$5,$6,$7)`,
    [entry.stage, entry.id, dateOffset, late ? 18 : 14, id(day), late ? "late" : "early", name]);
    await db.query("insert into public.race_registrations(id,race_edition_id,team_season_id,status) values($1,$2,$3,'accepted')",
      [id(200 + index), entry.id, id(team)]);
    await db.query("insert into public.riders values ($1)", [entry.rider]);
    await db.query("insert into public.race_rosters values ($1,$2,$3,'confirmed')", [id(300 + index), id(200 + index), entry.rider]);
    await db.query("insert into public.rider_contracts values ($1,$2,'active')", [entry.rider, id(contractTeam)]);
  }
  await db.query(`insert into public.stages(id,race_edition_id,status,departure_at,stage_number,season_day_id,day_slot,name)
    values ($1,$2,'planned',
    (current_date+2+time '14:00') at time zone 'Europe/Paris',2,$3,'early','Tour – E2')`,
  [tourSecondStage, race.tour.id, id(7)]);

  await auth(id(1));
  assert.equal(await save(race.first, item.frame), 1);
  assert.equal(await save(race.overlap, item.frame), 1, "Reproduce the double reservation before the migration");
  await save(race.overlap, null);

  await db.exec(await readMigration("20261206143000_reserve_race_equipment_across_concurrent_stages"));
  await assert.rejects(save(race.overlap, item.frame), /stock insuffisant/i);
  assert.equal(await save(race.first, item.frame), 1, "Editing the same stage does not reserve a second copy");
  assert.deepEqual(await stagePlan(race.overlap.stage), [{ equipment_item_id: null }], "A failed save rolls back the replacement");
  assert.deepEqual(await reservations(race.overlap.stage, race.late.stage, race.tour.stage, tourSecondStage, race.foreign.stage), [
    { stage_id: race.overlap.stage, equipment_item_id: item.frame, reserved_quantity: 1 },
    { stage_id: tourSecondStage, equipment_item_id: item.frame, reserved_quantity: 1 },
  ]);

  assert.equal(await save(race.late, item.frame), 1, "A different slot on the same day reuses the copy");
  assert.equal(await save(race.tour, item.otherFrame), 1);
  await assert.rejects(save(race.tour, item.frame, true), /stock insuffisant/i, "Applying to the whole tour checks even E2");
  assert.deepEqual(await stagePlan(race.tour.stage), [{ equipment_item_id: item.otherFrame }], "E1 is unchanged after E2 rejects the batch");
  assert.deepEqual(await stagePlan(tourSecondStage), []);
  assert.equal(await save(race.tour, item.frame), 1, "A different day reuses the copy");

  await db.query("update public.race_registrations set status='withdrawn' where race_edition_id=$1", [race.first.id]);
  assert.deepEqual(await reservations(race.overlap.stage), [], "A withdrawn entry does not reserve gear");
  await db.query("update public.race_registrations set status='accepted' where race_edition_id=$1", [race.first.id]);
  await db.query("update public.stages set status='cancelled' where id=$1", [race.first.stage]);
  assert.deepEqual(await reservations(race.overlap.stage), [], "A cancelled stage does not reserve gear");
  await db.query("update public.stages set status='planned' where id=$1", [race.first.stage]);
  await db.query(`insert into public.stage_rider_unavailabilities(stage_id,race_edition_id,rider_id,reason,result_status)
    values($1,$2,$3,'did_not_finish','did_not_finish')`, [race.first.stage, race.first.id, race.first.rider]);
  assert.deepEqual(await reservations(race.overlap.stage), [], "A withdrawn rider does not retain a temporary copy");
  await db.query("delete from public.stage_rider_unavailabilities where stage_id=$1", [race.first.stage]);

  await auth(id(2));
  assert.deepEqual(await reservations(race.foreign.stage, race.first.stage), [], "Another team cannot see the first team's stock");
  assert.equal(await save(race.foreign, item.frame), 1, "A different team's physical stock is independent");
  await auth(id(1));
  assert.equal(await save(race.first, null), 1, "An explicit empty choice releases the previous reservation");
  assert.equal(await save(race.overlap, item.frame), 1);
  assert.equal(await save(race.tour, item.otherFrame, true), 2, "A complete tour can reserve the same copy on distinct days");
  assert.deepEqual(await stagePlan(tourSecondStage), [{ equipment_item_id: item.otherFrame }]);
  assert.equal(await save(race.tour, null, true), 2, "Clearing the tour frees the copy on both dates");
  assert.equal(await save(race.first, item.partnerFrame), 1);
  assert.equal(await save(race.overlap, item.partnerFrame), 1, "Unlimited partner items do not contend");

  await db.query("update public.team_equipment_inventory set quantity=2 where team_season_id=$1 and equipment_item_id=$2", [id(8), item.frame]);
  assert.equal(await save(race.first, item.frame), 1);
  assert.equal(await save(race.overlap, item.frame), 1, "Two registered copies can be reserved by two simultaneous stages");
  await assert.rejects(db.query("update public.team_equipment_inventory set quantity=1 where team_season_id=$1 and equipment_item_id=$2",
    [id(8), item.frame]), /stock insuffisant/i, "Reducing owned stock checks simultaneous commitments together");
  assert.equal(await scalar("select quantity value from public.team_equipment_inventory where team_season_id=$1 and equipment_item_id=$2", [id(8), item.frame]), 2);

  assert.equal(await save(race.first, undefined), 1);
  assert.equal(await savePermanent(race.first.rider, item.frame), 1);
  assert.equal(await save(race.first, undefined), 1, "Inherit permanent equipment at the first event");
  assert.equal(await save(race.overlap, item.frame), 1, "A permanently assigned copy and one extra use exactly two units");
  assert.deepEqual(await reservations(race.overlap.stage), [
    { stage_id: race.overlap.stage, equipment_item_id: item.frame, reserved_quantity: 1 },
  ], "The other race's inherited copy is counted once as permanent stock");
  await assert.rejects(savePermanent(id(106), item.frame), /stock insuffisant/i, "A permanent assignment cannot take a reserved copy");
  assert.deepEqual(await rows("select equipment_item_id from public.rider_equipment_assignments where rider_id=$1", [id(106)]), []);
  await db.query(`insert into public.rider_equipment_pending_assignments(team_season_id,rider_id,slot_type,equipment_item_id)
    values($1,$2,'frame',$3)`, [id(8), id(106), item.otherFrame]);
  assert.ok((await reservations(race.overlap.stage)).some((reservation) =>
    reservation.equipment_item_id === item.otherFrame && reservation.reserved_quantity === 1),
  "A scheduled permanent assignment reserves its copy");
  await assert.rejects(save(race.overlap, item.otherFrame), /stock insuffisant|copies disponibles/i,
    "A stage cannot borrow the copy reserved for a scheduled permanent assignment");

  await db.query("update public.stages set departure_at=now()+interval '4 minutes' where id=$1", [race.overlap.stage]);
  await assert.rejects(save(race.overlap, null), /déjà figé/i);
  assert.deepEqual(await stagePlan(race.overlap.stage), [{ equipment_item_id: item.frame }], "The H−5 plan is unchanged");
  assert.equal(await scalar("select has_function_privilege('anon','public.get_current_team_race_equipment_reservations(uuid[])','execute') value"), false);

  const currentSaveDefinition = await scalar("select pg_get_functiondef('public.save_current_team_race_equipment_plan(uuid,uuid,jsonb,boolean)'::regprocedure) value");
  assert.match(currentSaveDefinition, /for update of team_season[\s\S]*delete from public\.race_stage_equipment_assignments/i,
    "Saving a plan acquires the shared team stock lock before replacing its rows");
  console.log("PASS: isolated SQL validates concurrent stage stock, atomic tour saves, non-overlapping reuse, separate teams, temporary removal, unlimited and permanent equipment, H−5, and team locking.");
} catch (error) {
  console.error(error instanceof assert.AssertionError ? error.stack : error.message, error.where ?? "");
  process.exitCode = 1;
} finally {
  await db.close();
}
