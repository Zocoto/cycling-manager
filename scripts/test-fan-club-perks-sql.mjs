// In-memory only. Run from the repository root, optionally passing a PGlite module path.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const modulePath = process.argv[2] ?? process.env.PGLITE_MODULE ?? "C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js";
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const sql = name => readFileSync(`supabase/migrations/${name}.sql`, "utf8").replaceAll("\r","");
function section(file, start, end) {
  const source = sql(file);
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, file);
  return source.slice(a,b);
}
const id = n => `'00000000-0000-4000-8000-${String(n).padStart(12, "0")}'`;
const row = async query => (await db.query(query)).rows[0];
const number = async query => Number(Object.values(await row(query))[0]);
const cash = () => number("select cash_balance from team_seasons");
const bookings = "fan_club_international_trip_allocations";
const charter = n => number(`select charter_current_team_fan_club_cars(${id(7)},'regional',${n})`);
const international = (n, junior) => row(`select charter_current_team_international_fan_club_cars(${id(junior ? 9 : 8)},${junior},'regional',${n}) as trip`);
const count = n => db.exec(`update fan_club_profiles set supporter_count=${n}`);
const basic = "20260811120000_create_fan_club_operations";
const abroad = "20261116132000_allow_international_fan_club_charters";
try {
  // Real tables, booking, sales and end-of-season functions. No auth, business
  // data or live pricing attached. Other bonuses are fixed for exact assertions.
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema private;
    create schema auth;
    create function auth.uid() returns uuid language sql as $$ select ${id(1)}::uuid $$;
    create table teams(id uuid primary key);
    create table sporting_directors(id uuid primary key, auth_user_id uuid, status text);
    create table team_manager_assignments(team_id uuid,sporting_director_id uuid,status text,role text);
    create table seasons(id uuid primary key, status text, game_year integer, current_day_number integer);
    create table season_days(id uuid primary key, season_id uuid, day_number integer);
    create table team_seasons(id uuid primary key, team_id uuid, season_id uuid, status text, cash_balance numeric);
    create table team_infrastructures(team_id uuid, infrastructure_code text, level integer);
    create table team_infrastructure_specializations(team_id uuid, infrastructure_code text,active_specialization_code text);
    create table team_finance_transactions(team_season_id uuid, season_day_id uuid,day_number integer,
      amount numeric,category text,status text,description text,source_reference text,posted_at timestamptz,
      unique(team_season_id,source_reference));
    create table race_editions(id uuid primary key, season_id uuid, status text);
    create table race_registrations(team_season_id uuid, race_edition_id uuid, status text);
    create table stages(race_edition_id uuid, season_day_id uuid, distance_km numeric);
    create table development_race_editions(id uuid primary key);
    create table national_federation_hosting_awards(id uuid primary key);
    create function public.settle_current_team_finances() returns void language plpgsql as $$ begin end; $$;
    create function public.sync_active_season_day() returns void language plpgsql as $$ begin end; $$;
    create function public.expire_fan_club_collector_stock(uuid,uuid) returns void language plpgsql as $$ begin end; $$;
    create function public.get_fan_club_shop_product_config(text) returns table(base_rate numeric)
      language sql as $$ select 0.001::numeric $$;
    create function public.calculate_fan_club_price_factor(text,numeric,numeric,numeric)
      returns numeric language sql as $$ select 1 $$;
    create function public.get_team_club_shop_effective_demand_price(uuid,numeric)
      returns numeric language sql as $$ select $2 $$;
    create function public.get_team_club_shop_daily_demand_factor(uuid,uuid,integer)
      returns numeric language sql as $$ select 1 $$;
    create function public.get_team_club_shop_volume_multiplier(uuid)
      returns numeric language sql as $$ select 1.10 $$;
    create function private.get_team_fan_club_finance_sales_bonus(uuid,integer,integer)
      returns numeric language sql as $$ select 15 $$;
    create function private.get_international_fan_club_departures(uuid,uuid,integer,timestamptz)
      returns table(edition_id uuid,is_junior boolean,award_id uuid,distance_km numeric,rider_ids uuid[])
      language sql as $$ values (${id(8)}::uuid,false,${id(10)}::uuid,100,array[${id(11)}::uuid]),
        (${id(9)}::uuid,true,${id(10)}::uuid,70,array[${id(12)}::uuid]) $$;
  `);
  await db.exec(section(basic,"create table public.fan_club_profiles", "alter table public.fan_club_profiles"));
  await db.exec("alter table fan_club_shop_inventory add collector_season_id uuid");
  await db.exec(section(basic,"create or replace function public.charter_current_team_fan_club_cars", "create or replace function public.purchase_current_team_fan_club_stock"));
  await db.exec(section(abroad,"create table public.fan_club_international_trip_allocations","create function private.get_international_fan_club_departures"));
  await db.exec(section(abroad,"create function public.charter_current_team_international_fan_club_cars","create function private.get_federation_hosting_charter_totals"));
  await db.exec(section("20260824123000_add_gt_collector_jerseys","create or replace function public.settle_current_team_fan_club_sales", "revoke all on function public.get_fan_club_shop_product_config"));
  await db.exec(section("20260811132000_settle_fan_club_at_season_end","create or replace function public.settle_fan_club_when_team_season_completes","revoke all on function public.settle_team_fan_club_sales_for_day"));
  await db.exec(section("20260905101500_schedule_daily_fan_club_shop_sales","create or replace function public.settle_due_fan_club_shop_sales", "create or replace function public.get_current_fan_club_assistant_summary"));
  await db.exec(section("20260907143000_simplify_fan_club_markers","do $$","comment on column"));
  await db.exec(section("20260908143000_activate_club_shop_specializations","-- Les deux voies de vente","revoke all on function public.get_team_club_shop_specialization_power"));
  await db.exec(section("20261124221000_add_financial_director_shop_sales_affix","do $migration$","notify pgrst"));
  await db.exec(sql("20261225141000_fan_club_perks"));

  await db.exec(`
    insert into teams values (${id(2)});
    insert into sporting_directors values (${id(1)},${id(1)},'active');
    insert into team_manager_assignments values (${id(2)},${id(1)},'active','general_manager');
    insert into seasons values (${id(3)},'active',6,1);
    insert into season_days select gen_random_uuid(),${id(3)},n from generate_series(1,28) n;
    insert into team_seasons values (${id(4)},${id(2)},${id(3)},'active',10000);
    insert into team_infrastructures values (${id(2)},'club_shop',2),(${id(2)},'fan_club_headquarters',1);
    insert into race_editions values (${id(7)},${id(3)},'registration_open'),(${id(8)},${id(3)},'registration_open');
    insert into race_registrations values (${id(4)},${id(7)},'accepted');
    insert into development_race_editions values (${id(9)});
    insert into national_federation_hosting_awards values (${id(10)});
    insert into stages select ${id(7)},id,123.45 from season_days where day_number=2;
    insert into fan_club_fleet(team_id,model_code,quantity) values (${id(2)},'regional',4);
  `);
  const thresholds = [10000,25000,45000,70000,100000,150000,225000];
  for (const [level, threshold] of thresholds.entries()) {
    assert.equal(await number(`select private.fan_club_level(${threshold - 1})`),level);
    assert.equal(await number(`select private.fan_club_level(${threshold})`),level + 1);
  }
  assert.equal(await number("select private.fan_club_level(null)"),0);
  assert.equal(await number("select private.fan_club_level(1000000)"),7);
  assert.equal((await row("select has_function_privilege('authenticated','private.fan_club_level(integer)','execute') as allowed")).allowed,false);

  // No profile means no discount on the ordinary route. International trips
  // still need actual supporters and cannot consume funds if nobody travels.
  assert.equal(await charter(1),1);
  assert.equal(await cash(),9416.68);
  await assert.rejects(international(1,false),/Aucun supporter/);
  await db.exec(`insert into fan_club_profiles(team_id,supporter_count,fervor,last_settled_game_day)
    values (${id(2)},225000,70,167)`);
  assert.equal(await charter(2),3);
  assert.equal(await number("select trip_cost from fan_club_trip_allocations"),1504.96);
  assert.equal(await cash(),8495.04);
  await assert.rejects(charter(2),/une fois/);
  await count(10000);
  const firstTrip = await international(3,false);
  assert.equal(await number(`select trip_cost from ${bookings}`),1513.20);
  await count(250000);
  assert.deepEqual(await international(3,false),firstTrip);
  await international(2,true);
  assert.equal(await number(`select trip_cost from ${bookings} where development_race_edition_id is not null`),693.62);
  assert.equal(await cash(),6288.22);
  assert.equal(await number("select sum(amount) from team_finance_transactions"),-3711.78);
  await db.exec("update team_seasons set cash_balance=1");
  await assert.rejects(charter(1),/Trésorerie/);
  assert.equal(await number("select count(*) from team_finance_transactions"),4);

  // Exact demand from the two fixed staff and shop multipliers plus one tier
  // multiplier, then inventory cap. Replaying a day never re-credits the team.
  await db.exec(`update team_seasons set cash_balance=0;
    insert into fan_club_shop_inventory(team_id,product_code,quantity,sale_price)
    values (${id(2)},'bottle',5000,10),(${id(2)},'cap',3,5)`);
  const demand = Math.floor(250 * 1.10 * 1.15 * 1.14);
  assert.deepEqual(await row("select * from settle_due_fan_club_shop_sales()"),
    {processed_teams:1,processed_days:1,units_sold:demand+3,failed_teams:0});
  assert.equal(await cash(),demand*10+15);
  assert.equal(await number("select units_sold from settle_due_fan_club_shop_sales()"),0);
  assert.equal(await number("select settle_current_team_fan_club_sales()"),0);
  await db.exec("update seasons set current_day_number=2");
  await count(70000);
  const second = Math.floor(70 * 1.10 * 1.15 * 1.08);
  assert.equal(await number("select settle_current_team_fan_club_sales()"),second);
  await db.exec("update fan_club_profiles set last_settled_game_day=194; update team_seasons set status='completed'");
  assert.equal(await number("select units_sold from fan_club_shop_sales where day_number=28"),second);
  assert.equal(await number(`select settle_team_fan_club_sales_for_day(${id(4)},28)`),0);
  assert.equal(await cash(),(demand+2*second)*10+15);
  assert.equal(await number("select count(*) from team_finance_transactions where amount>0"),3);
  console.log("OK — seven thresholds, multi-car and international trips, precise debits, daily, interactive and season-end sales, stock, retries.");
} catch (error) {
  console.error(error.message, error.where ?? "", error.detail ?? "");
  process.exitCode = 1;
} finally {
  await db.close();
}
