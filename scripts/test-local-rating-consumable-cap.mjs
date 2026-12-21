// Isolated PostgreSQL/WASM. Uses the real single and bulk redemption bodies.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const modulePath = process.argv[2] ?? "C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js";
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8").replaceAll("\r", "");
const id = (number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const active = id(1), planned = id(2), history = id(3);
const director = id(10), user = id(11), team = id(12), teamSeason = id(13), rider = id(30);
const normalizing = read("supabase/migrations/20261105103000_normalize_ordinary_consumable_duplicates.sql");
const migration90 = read("supabase/migrations/20261203123000_cap_permanent_rating_consumables_at_90.sql");
const migration80 = read("supabase/migrations/20261203132000_cap_two_point_rating_consumables_at_80.sql");
const baseline = JSON.parse(read("scripts/fixtures/ordinary-consumables-baseline.json"));
const capError = /Ce consommable ne peut pas porter une statistique native au-delà de 90/;
const twoPointError = /Un bonus de \+2 exige une statistique native de 78 ou moins et ne peut pas dépasser 80/;

function exactBlock(source, start, end) {
  const first = source.indexOf(start);
  const last = source.indexOf(end, first + start.length);
  assert(first >= 0 && last >= 0, `Missing source block ${start}`);
  return source.slice(first, last + end.length);
}

async function value(sql, params = []) {
  return Object.values((await db.query(sql, params)).rows[0])[0];
}

const setRatings = (key, ratings) => db.query(
  `update rider_season_ratings set ${key} = case season_id when $1 then $2::integer when $3 then $4::integer else $5::integer end`,
  [active, ratings[0], planned, ratings[1], ratings[2]],
);
const getRatings = async (key) => (await db.query(
  `select ${key} as note from rider_season_ratings order by season_id`,
)).rows.map(({ note }) => note);
const stock = async (key, quantity) => {
  const item = await value("select id from inventory_catalog_items where item_key=$1", [key]);
  await db.query(`insert into team_item_inventory(team_season_id,inventory_item_id,quantity) values($1,$2,$3)
    on conflict(team_season_id,inventory_item_id) do update set quantity=excluded.quantity`, [teamSeason, item, quantity]);
  return item;
};
const quantity = (item) => value("select coalesce(sum(quantity),0)::integer from team_item_inventory where inventory_item_id=$1", [item]);
const gift = async (number, rewardKey) => {
  const inventory = id(number);
  await db.query(`insert into daily_reward_inventory(id,sporting_director_id,team_season_id,reward_key,expires_after_game_year)
    values($1,$2,$3,$4,6)`, [inventory, director, teamSeason, rewardKey]);
  return inventory;
};
const status = (inventory) => value("select status from daily_reward_inventory where id=$1", [inventory]);
const journalCount = () => value("select count(*)::integer from rider_consumable_item_applications");
const applyItem = (item) => value("select public.use_current_team_inventory_item($1,$2)", [rider, item]);
const applyItems = (item, count) => value("select public.use_current_team_inventory_items($1,$2,$3)", [rider, item, count]);
const redeem = (inventory, key) => value("select public.redeem_current_daily_reward($1,$2,$3)", [inventory, rider, key]);
const redeemBulk = (inventory, count, key) => value("select public.redeem_current_daily_rewards($1,$2,$3,$4)", [inventory, count, rider, key]);

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create schema private;
    create function auth.uid() returns uuid language sql stable as $$
      select current_setting('request.jwt.claim.sub', true)::uuid
    $$;
    create function public.sync_active_season_day() returns void language plpgsql as $$ begin return; end $$;
    create table seasons(id uuid primary key,game_year int,status text,current_day_number int);
    create table season_days(id uuid primary key,season_id uuid,day_number int);
    create table sporting_directors(id uuid primary key,auth_user_id uuid,status text);
    create table team_manager_assignments(sporting_director_id uuid,team_id uuid,role text,status text);
    create table team_seasons(id uuid primary key,team_id uuid,season_id uuid,status text,registration_country_id uuid);
    create table riders(id uuid primary key,potential_steps int,status text,country_id uuid,career_race_days int default 0);
    create table rider_contracts(rider_id uuid,team_id uuid,status text,start_season_id uuid,end_season_id uuid);
    create table rider_season_ratings(rider_id uuid,season_id uuid,
      mountain int default 50,hills int default 50,flat int default 50,time_trial int default 50,cobbles int default 50,sprint int default 50,
      acceleration int default 50,downhill int default 50,endurance int default 50,resistance int default 50,recovery int default 50,
      breakaway int default 50,prologue int default 50,updated_at timestamptz default now(),primary key(rider_id,season_id));
    create table inventory_catalog_items(id uuid primary key default gen_random_uuid(),item_key text unique,name text,description text,effect_summary text,
      category text,effect_payload jsonb,status text default 'active',is_consumable bool default true);
    create table team_item_inventory(id uuid primary key default gen_random_uuid(),team_season_id uuid,inventory_item_id uuid,
      quantity int check(quantity>=0),acquired_at timestamptz default now(),updated_at timestamptz default now(),unique(team_season_id,inventory_item_id));
    create table rider_consumable_item_applications(id uuid primary key,rider_id uuid,inventory_item_id uuid,team_season_id uuid,
      category text,item_name text,effect_summary text,ability_code text,potential_bonus int,rating_key text,rating_bonus int);
    create table daily_reward_catalog(reward_key text primary key,name text,effect_kind text,effect_payload jsonb,is_active boolean);
    create table daily_reward_inventory(id uuid primary key,sporting_director_id uuid,team_season_id uuid,reward_key text,status text default 'available',
      expires_after_game_year int,acquired_at timestamptz default now(),used_at timestamptz,usage_payload jsonb,source_reference text);
    insert into seasons values ('${active}',6,'active',10),('${planned}',7,'planned',1),('${history}',5,'completed',28);
    insert into season_days values('${id(4)}','${active}',10);
    insert into sporting_directors values('${director}','${user}','active');
    insert into team_manager_assignments values('${director}','${team}','general_manager','active');
    insert into team_seasons values('${teamSeason}','${team}','${active}','active','${id(99)}');
    insert into riders values('${rider}',2,'active','${id(99)}',0);
    insert into rider_contracts values('${rider}','${team}','active','${active}','${planned}');
    insert into rider_season_ratings(rider_id,season_id) select '${rider}',id from seasons;
    select set_config('request.jwt.claim.sub','${user}',false);
  `);

  for (const row of baseline.catalog.filter((item) => item.effect_kind === "rating_boost")) {
    if (row.source === "daily_reward") {
      await db.query("insert into daily_reward_catalog values ($1,$2,$3,$4,true)", [row.key, row.name, row.effect_kind, row.effect_payload]);
    } else {
      await db.query(`insert into inventory_catalog_items(item_key,name,description,effect_summary,category,effect_payload) values($1,$2,$3,$4,$5,$6)`,
        [row.key, row.name, row.description, row.effect_summary, row.effect_kind, row.effect_payload]);
    }
  }
  await db.exec(`insert into daily_reward_catalog values
    ('experience','Expérience','rider_experience','{"amount":2}',true),
    ('test-two-point-gift','Module secondaire','rating_boost','{"amount":2,"statScope":"secondary"}',true)`);
  await db.exec(exactBlock(normalizing, "create or replace function private.inventory_consumable_equivalence(", "$equivalence$;"));
  if (process.argv[3]) {
    const definitions = JSON.parse(readFileSync(process.argv[3], "utf8").replace(/^\uFEFF/, ""));
    assert.equal(definitions.length, 5);
    for (const { definition } of definitions) await db.exec(definition);
  } else {
    for (const { definition } of baseline.functions) await db.exec(definition);
    await db.exec(exactBlock(normalizing, "CREATE OR REPLACE FUNCTION public.redeem_current_daily_rewards(", "$function$\n;"));
    await db.exec(exactBlock(normalizing, "create or replace function public.use_current_team_inventory_items(", "$bulk$;"));
    const morale = read("supabase/migrations/20261111191000_add_rider_morale_consumables.sql");
    await db.exec(exactBlock(morale, "do $redeem_effect$", "$redeem_effect$;"));
    await db.exec(exactBlock(morale, "do $stack_effect$", "$stack_effect$;"));
  }

  const definition = (signature) => value("select pg_get_functiondef($1::regprocedure)", [signature]);
  const untouched = ["public.redeem_current_daily_reward(uuid,uuid,text,text,uuid)",
    "public.redeem_current_daily_rewards(uuid,integer,uuid,text,text,uuid)", "public.use_current_team_inventory_items(uuid,uuid,integer)"];
  const definitions = () => Promise.all(untouched.map(definition));
  const unchanged = await definitions();
  const hasPriorInventoryCap = (await definition("public.use_current_team_inventory_item(uuid,uuid)")).includes("v_current_value >= 90 then");
  const hasPriorDailyCap = (await definition("public.redeem_current_daily_reward_without_high_performance_cap(uuid,uuid,text,text,uuid)"))
    .includes("v_rating_before >= 90 then");
  assert.equal(hasPriorInventoryCap, hasPriorDailyCap, "Expected a consistent snapshot of the two kernels");
  if (!hasPriorInventoryCap) await db.exec(migration90);

  const catalogEntry = () => value("select to_jsonb(item) from inventory_catalog_items as item where item_key='sprint-masterclass'");
  const originalItem = await catalogEntry();
  await db.exec(migration80);
  assert.deepEqual(await definitions(), unchanged);
  assert.deepEqual(await catalogEntry(), { ...originalItem, effect_summary: "+2 SPR au coureur sélectionné · maximum 80" });
  for (const role of ["anon", "authenticated"]) {
    assert.equal(await value("select has_function_privilege($1, 'private.assert_two_point_rating_consumable_fits(uuid,text)', 'execute')", [role]), false);
  }

  const directPrimary = await stock("mountain-focus", 2);
  await setRatings("mountain", [89, 92, 94]);
  assert.equal((await applyItem(directPrimary)).ratingBonus, 1);
  assert.deepEqual(await getRatings("mountain"), [90, 92, 94]);
  await assert.rejects(() => applyItem(directPrimary), capError);
  assert.equal(await quantity(directPrimary), 1);

  const directSecondary = await stock("acceleration-focus", 3);
  await setRatings("acceleration", [89, 89, 95]);
  const before = await journalCount();
  await assert.rejects(() => applyItems(directSecondary, 2), capError);
  assert.deepEqual(await getRatings("acceleration"), [89, 89, 95]);
  assert.equal(await quantity(directSecondary), 3);
  assert.equal(await journalCount(), before);
  assert.equal((await applyItems(directSecondary, 1)).quantityApplied, 1);
  assert.deepEqual(await getRatings("acceleration"), [90, 90, 95]);
  assert.equal(await quantity(directSecondary), 2);

  const sprint = await stock("sprint-masterclass", 4);
  const beforeSprint = await journalCount();
  for (const ratings of [[79, 78, 91], [80, 78, 91], [94, 78, 91], [78, 79, 91]]) {
    await setRatings("sprint", ratings);
    await assert.rejects(() => applyItem(sprint), twoPointError);
    assert.deepEqual(await getRatings("sprint"), ratings);
  }
  await setRatings("sprint", [77, 77, 91]);
  await assert.rejects(() => applyItems(sprint, 2), twoPointError);
  assert.deepEqual(await getRatings("sprint"), [77, 77, 91]);
  assert.equal(await quantity(sprint), 4);
  assert.equal(await journalCount(), beforeSprint);
  await setRatings("sprint", [78, 78, 91]);
  const full = await applyItem(sprint);
  assert.equal(full.ratingBonus, 2);
  assert.equal(await value("select rating_bonus from rider_consumable_item_applications where id=$1", [full.applicationId]), 2);
  assert.deepEqual(await getRatings("sprint"), [80, 80, 91]);
  await setRatings("sprint", [76, 76, 91]);
  assert.equal((await applyItems(sprint, 2)).quantityApplied, 2);
  assert.deepEqual(await getRatings("sprint"), [80, 80, 91]);
  assert.equal(await quantity(sprint), 1);

  const primary = await gift(101, "primary-breakthrough");
  await setRatings("flat", [95, 89, 91]);
  await assert.rejects(() => redeem(primary, "flat"), capError);
  assert.deepEqual(await getRatings("flat"), [95, 89, 91]);
  assert.equal(await status(primary), "available");
  await setRatings("flat", [89, 92, 91]);
  assert.match((await redeem(primary, "flat")).message, /\+1 en FLAT/);
  assert.deepEqual(await getRatings("flat"), [90, 92, 91]);
  assert.equal(await status(primary), "used");

  const secondary = await gift(102, "secondary-technique");
  const renamed = await gift(103, "secondary-specialization");
  await setRatings("endurance", [89, 89, 96]);
  await assert.rejects(() => redeemBulk(secondary, 2, "endurance"), capError);
  assert.deepEqual(await getRatings("endurance"), [89, 89, 96]);
  assert.deepEqual(await Promise.all([status(secondary), status(renamed)]), ["available", "available"]);
  assert.equal(await value("select count(*)::integer from daily_reward_inventory where id in($1,$2) and (used_at is not null or usage_payload is not null)", [secondary, renamed]), 0);
  await setRatings("endurance", [88, 89, 96]);
  assert.equal((await redeemBulk(secondary, 2, "endurance")).quantityApplied, 2);
  assert.deepEqual(await getRatings("endurance"), [90, 90, 96]);
  assert.deepEqual(await Promise.all([status(secondary), status(renamed)]), ["used", "used"]);

  const double = await gift(106, "test-two-point-gift");
  const otherDouble = await gift(107, "test-two-point-gift");
  await setRatings("resistance", [79, 78, 96]);
  await assert.rejects(() => redeem(double, "resistance"), twoPointError);
  assert.deepEqual(await getRatings("resistance"), [79, 78, 96]);
  await setRatings("resistance", [77, 77, 96]);
  await assert.rejects(() => redeemBulk(double, 2, "resistance"), twoPointError);
  assert.deepEqual(await getRatings("resistance"), [77, 77, 96]);
  assert.deepEqual(await Promise.all([status(double), status(otherDouble)]), ["available", "available"]);
  await setRatings("resistance", [78, 78, 96]);
  assert.match((await redeem(double, "resistance")).message, /\+2 en RESISTANCE/);
  assert.deepEqual(await getRatings("resistance"), [80, 80, 96]);
  assert.equal(await status(double), "used");

  const cell = await gift(104, "high-performance-cell");
  await setRatings("mountain", [78, 79, 94]);
  await assert.rejects(() => redeem(cell, "mountain"), /ne pas dépasser 80/);
  await assert.rejects(() => value("select public.redeem_current_daily_reward_without_high_performance_cap($1,$2,$3)",
    [cell, rider, "mountain"]), /ne pas dépasser 80/);
  assert.equal(await status(cell), "available");
  await setRatings("mountain", [78, 78, 94]);
  assert.match((await redeem(cell, "mountain")).message, /\+2 en MOUNTAIN/);
  assert.deepEqual(await getRatings("mountain"), [80, 80, 94]);

  const cells = [await gift(108, "high-performance-cell"), await gift(109, "high-performance-cell")];
  await setRatings("mountain", [76, 77, 94]);
  await assert.rejects(() => redeemBulk(cells[0], 2, "mountain"), /ne pas dépasser 80/);
  assert.deepEqual(await getRatings("mountain"), [76, 77, 94]);
  assert.deepEqual(await Promise.all(cells.map(status)), ["available", "available"]);
  await setRatings("mountain", [76, 76, 94]);
  assert.equal((await redeemBulk(cells[0], 2, "mountain")).quantityApplied, 2);
  assert.deepEqual(await getRatings("mountain"), [80, 80, 94]);
  assert.deepEqual(await Promise.all(cells.map(status)), ["used", "used"]);

  const experience = await gift(105, "experience");
  await redeem(experience, null);
  assert.equal(await value("select career_race_days from riders where id=$1", [rider]), 2);
  assert.equal(await status(experience), "used");
  console.log("Plafonds +1 à 90 et +2 à 80 validés sur PostgreSQL isolé, avec les lots atomiques.");
} catch (error) {
  console.error(error.message, error.where ?? "");
  process.exitCode = 1;
} finally {
  await db.close();
}
