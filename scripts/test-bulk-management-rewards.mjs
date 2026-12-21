// In-memory PostgreSQL only. No Supabase connection or environment credentials.
// node scripts/test-bulk-management-rewards.mjs <absolute path to @electric-sql/pglite/dist/index.js>
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";

const modulePath = process.argv[2] ?? "";
if (!isAbsolute(modulePath) || !modulePath.replaceAll("\\", "/").endsWith("/@electric-sql/pglite/dist/index.js")) {
  throw new Error("Provide an absolute path to the local PGlite module.");
}
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const read = file => readFileSync(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8").replaceAll("\r", "");
function extract(sql, start, end) {
  const from = sql.indexOf(start);
  const to = sql.indexOf(end, from);
  assert(from >= 0 && to > from, `Missing SQL fragment: ${start}`);
  return sql.slice(from, to + end.length);
}
const table = (sql, name) => extract(sql, `create table public.${name} (`, "\n);");
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const scalar = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
const login = uid => db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid ?? ""]);
let checks = 0;
function check(value, expected, message) {
  assert.deepEqual(value, expected, message);
  checks++;
}

async function setup() {
  const inventory = read("20260721200000_create_team_item_inventory.sql");
  const daily = read("20260801110000_create_daily_rewards.sql");
  const staff = read("20260721160000_create_staff_management.sql");
  const projects = read("20260723153000_create_infrastructure_gameplay.sql");
  const rewards = read("20260823113000_add_construction_and_staff_boost_rewards.sql");
  const clock = read("20261206120100_prepare_35_day_season_clock.sql");
  const equivalences = read("20261105103000_normalize_ordinary_consumable_duplicates.sql");

  // Only dependencies unrelated to redemption (auth, contracts' parents, teams and seasons) are stubs.
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema private;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create table teams(id uuid primary key);
    create table countries(id uuid primary key, name text);
    create table seasons(id uuid primary key, game_year integer, current_day_number integer, status text);
    create table sporting_directors(id uuid primary key, auth_user_id uuid, status text);
    create table team_manager_assignments(id uuid primary key, sporting_director_id uuid, team_id uuid, role text, status text);
    create table team_seasons(id uuid primary key, team_id uuid, season_id uuid, status text);
    create table daily_reward_claims(id uuid primary key);
    ${table(staff, "staff_members")}
    ${table(staff, "staff_contracts")}
    ${table(projects, "infrastructure_projects")}
    ${table(inventory, "inventory_catalog_items")}
    ${table(inventory, "team_item_inventory")}
    ${table(daily, "daily_reward_catalog")}
    ${table(daily, "daily_reward_inventory")}
    alter table daily_reward_inventory alter column source_claim_id drop not null;
    ${extract(clock, "create function private.game_season_day_base(", "\n$$;")}
    ${extract(equivalences, "create or replace function private.inventory_consumable_equivalence(", "$equivalence$;")}
  `);
  // The actual management catalogue, lookup and old overloads, with the S7 clock patch.
  const baseline = rewards.slice(0, rewards.indexOf("-- Récompenses thématiques"))
    + rewards.slice(rewards.indexOf("revoke all on function public.get_current_management_reward_targets()"));
  await db.exec(baseline.replaceAll("v_context.game_year * 28", "private.game_season_day_base(v_context.game_year)"));

  await db.exec(`
    insert into countries values ('${id(1)}','Belgique');
    insert into teams values ('${id(10)}'), ('${id(11)}');
    insert into sporting_directors values ('${id(20)}','${id(30)}','active'), ('${id(21)}','${id(31)}','active');
    insert into team_manager_assignments values
      ('${id(40)}','${id(20)}','${id(10)}','general_manager','active'),
      ('${id(41)}','${id(21)}','${id(11)}','general_manager','active');
    insert into seasons values ('${id(6)}',6,21,'active'), ('${id(7)}',7,35,'planned'), ('${id(8)}',8,1,'planned');
    insert into team_seasons values
      ('${id(50)}','${id(10)}','${id(6)}','active'), ('${id(51)}','${id(11)}','${id(6)}','active');
    insert into staff_members(id,country_id,first_name,last_name,role,level) values
      ('${id(60)}','${id(1)}','Jean','Martin','doctor',1), ('${id(61)}','${id(1)}','Maria','Costa','doctor',1);
    insert into staff_contracts(id,staff_member_id,team_id,start_season_id,salary_per_season,signing_fee) values
      ('${id(70)}','${id(60)}','${id(10)}','${id(6)}',15000,1000), ('${id(71)}','${id(61)}','${id(11)}','${id(6)}',15000,1000);
    insert into infrastructure_projects(id,team_id,infrastructure_code,target_level,base_cost,final_cost,
        base_duration_days,final_duration_days,started_season_id,started_day_number,starts_game_day_index,completes_game_day_index)
    select id,team,'recruitment_data_room',2,80000,80000,16,16,'${id(6)}',18,185,201
    from (values ('${id(80)}'::uuid,'${id(10)}'::uuid), ('${id(81)}','${id(11)}')) as projects(id,team);
    insert into team_item_inventory(team_season_id,inventory_item_id,quantity)
    select team.id,item.id,3 from team_seasons team cross join inventory_catalog_items item;
    insert into daily_reward_inventory(id,sporting_director_id,team_season_id,reward_key,expires_after_game_year,acquired_at)
    select gift_id::uuid,director::uuid,season::uuid,key,2147483647,date '2026-12-01'+day_offset from (values
      ('${id(90)}','${id(20)}','${id(50)}','construction-square',1),
      ('${id(91)}','${id(20)}','${id(50)}','construction-square',2),
      ('${id(92)}','${id(20)}','${id(50)}','precision-architect-tee',3),
      ('${id(93)}','${id(20)}','${id(50)}','staff-expertise-badge',4),
      ('${id(94)}','${id(21)}','${id(51)}','construction-square',0),
      ('${id(95)}','${id(21)}','${id(51)}','staff-expertise-badge',0)
    ) as gifts(gift_id,director,season,key,day_offset);
  `);
  await login(id(30));
}

// Autocommit leaves failed calls fully rolled back before the next snapshot.
// Use an unprivileged caller for RPCs and the fixture owner for assertions.
async function redeem(name, args) {
  await db.exec("set role authenticated");
  try {
    return await scalar(`select public.${name}($1::uuid,$2::uuid,$3::integer,$4::integer)`, args);
  } finally {
    await db.exec("reset role");
  }
}
const accelerate = (source, quantity, days, project = id(80)) =>
  redeem("redeem_construction_time_reward", [source, project, quantity, days]);
const promote = (source, quantity, level, contract = id(70)) =>
  redeem("redeem_staff_level_boost_reward", [source, contract, quantity, level]);
const snapshot = () => scalar(`select jsonb_build_array(
  (select jsonb_agg(x order by id) from team_item_inventory x),
  (select jsonb_agg(x order by id) from daily_reward_inventory x),
  (select jsonb_agg(x order by id) from infrastructure_projects x),
  (select jsonb_agg(x order by id) from staff_contracts x),
  (select jsonb_agg(x order by id) from staff_members x))`);
async function refused(label, action, errorCheck = error => ["P0001","22023","42501"].includes(error.code)) {
  const before = await snapshot();
  await assert.rejects(action, errorCheck, label);
  check(await snapshot(), before, label + " must not change any target or stock");
}
const keyId = key => scalar("select id from inventory_catalog_items where item_key=$1", [key]);
const ordinary = item => scalar(`select coalesce(sum(quantity),0)::int from team_item_inventory
  where inventory_item_id=$1 and team_season_id='${id(50)}'`, [item]);
const remaining = () => scalar("select (get_current_management_reward_targets()#>>'{constructionProjects,0,remainingDays}')::int");
const level = () => scalar(`select level from staff_members where id='${id(60)}'`);
const used = () => scalar("select coalesce(jsonb_agg(id order by id),'[]') from daily_reward_inventory where status='used' and used_at is not null");
const usage = gift => scalar("select usage_payload from daily_reward_inventory where id=$1", [gift]);
const projectClock = () => scalar(`select jsonb_build_array(starts_game_day_index,completes_game_day_index,
  final_duration_days,base_duration_days,final_cost,status) from infrastructure_projects where id='${id(80)}'`);

try {
  await setup();
  const before = await snapshot();
  await db.exec(read("20261221054000_bulk_management_rewards.sql"));
  check(await snapshot(), before, "Migration preserves all stock and existing targets");
  const square = await keyId("construction-square");
  const tee = await keyId("precision-architect-tee");
  const badge = await keyId("staff-expertise-badge");
  for (const name of ["redeem_construction_time_reward", "redeem_staff_level_boost_reward"]) {
    const signature = `public.${name}(uuid,uuid,integer,integer)`;
    check(await scalar("select has_function_privilege('anon',$1,'execute')", [signature]), false);
    check(await scalar("select has_function_privilege('service_role',$1,'execute')", [signature]), false);
    check(await scalar("select has_function_privilege('authenticated',$1,'execute')", [signature]), true);
    check(await scalar("select has_function_privilege('authenticated',$1,'execute')", [`public.${name}(uuid,uuid)`]), true);
    check(await scalar("select pronargdefaults from pg_proc where oid=$1::regprocedure", [signature]), 0);
    check(await scalar("select proargnames from pg_proc where oid=$1::regprocedure", [signature]),
      ["p_inventory_id", name.includes("construction") ? "p_project_id" : "p_staff_contract_id", "p_quantity", "p_expected_remaining"]);
  }
  check(await scalar("select has_function_privilege('authenticated', 'private.apply_management_reward_batch(uuid,uuid,integer,integer,boolean)', 'execute')"), false);
  check(await remaining(), 13);
  check(await level(), 1);
  await login(null);
  await refused("No session", () => accelerate(square, 2, 13));
  await login(id(31));
  await refused("Other director", () => promote(id(93), 2, 1));
  await login(id(30));
  await refused("Another team's project", () => accelerate(square, 2, 13, id(81)));
  await refused("Another team's staff", () => promote(badge, 2, 1, id(71)));
  await refused("Another director's tool", () => accelerate(id(94), 2, 13));
  await refused("Another director's badge", () => promote(id(95), 2, 1));
  await refused("Wrong tool", () => accelerate(badge, 2, 13));
  await refused("Wrong badge", () => promote(id(90), 2, 1));
  await refused("No project", () => accelerate(square, 2, 13, null));
  await refused("No contract", () => promote(badge, 2, 1, null));
  await refused("Unknown source", () => accelerate(id(123), 2, 13));
  for (const invalid of [null, 0, -1, 2147483647]) {
    await refused(`Invalid tool count ${invalid}`, () => accelerate(square, invalid, 13));
    await refused(`Invalid badge count ${invalid}`, () => promote(badge, invalid, 1));
  }
  for (const stale of [null, 2]) {
    await refused("Stale duration", () => accelerate(square, 2, stale));
    await refused("Stale staff level", () => promote(badge, 2, stale));
  }
  await refused("Cannot finish a project today", () => accelerate(tee, 3, 13));
  await refused("Cannot exceed five stars", () => promote(badge, 5, 1));
  // A sixth square is useful but would require stealing a gift, using the other
  // tool, or debiting someone else's team. Even the two gifts must remain intact.
  await refused("Insufficient mixed stock", () => accelerate(id(90), 6, 13));
  // A matching key alone cannot authorize an unknown variant of the same item.
  await db.exec(`update daily_reward_catalog set effect_payload='{"days":7}' where reward_key='construction-square'`);
  await refused("Unexpected gift strength", () => accelerate(id(90), 2, 13));
  await refused("Do not pool different strengths", () => accelerate(square, 4, 13));
  await db.exec(`update daily_reward_catalog set effect_payload='{"days":2}' where reward_key='construction-square';
    update inventory_catalog_items set status='maintenance' where id='${badge}'`);
  await refused("Insufficient available badges", () => promote(id(93), 2, 1));
  await db.exec(`update inventory_catalog_items set status='active' where id='${badge}'`);
  await db.exec(`update staff_contracts set status='cancelled' where id='${id(70)}';
    update infrastructure_projects set status='cancelled' where id='${id(80)}'`);
  await refused("Cancelled project", () => accelerate(square, 2, 13));
  await refused("Cancelled contract", () => promote(badge, 2, 1));
  await db.exec(`update staff_contracts set status='active' where id='${id(70)}';
    update infrastructure_projects set status='active' where id='${id(80)}'`);

  // Even a late failure after consumption must roll back both sources.
  await db.exec(`create function fail_update() returns trigger language plpgsql as $$
    begin raise exception 'Fixture failure after debit'; end; $$;
    create trigger fail_gift_update after update on daily_reward_inventory
    for each row execute function fail_update();`);
  await refused("Failure updating gift after project", () => accelerate(id(90), 3, 13), /Fixture failure after debit/);
  await refused("Failure updating gift after staff", () => promote(id(93), 2, 1), /Fixture failure after debit/);
  await db.exec("drop trigger fail_gift_update on daily_reward_inventory");

  const first = await accelerate(id(90), 3, 13);
  check([first.quantityApplied, first.daysRemoved, first.remainingDays], [3, 6, 7]);
  check(await projectClock(), [185, 195, 10, 16, 80000, "active"]);
  check(await remaining(), 7);
  check(await used(), [id(90), id(91)]);
  check(await usage(id(90)), { projectId: id(80), daysRemoved: 2 });
  check(await usage(id(91)), { projectId: id(80), daysRemoved: 2 });
  check(await ordinary(square), 2);
  check(await ordinary(tee), 3);
  // Enough stock for another pair, but the original expected day count is stale.
  await refused("Repeated project submission", () => accelerate(square, 2, 13));
  await refused("Already spent anchor", () => accelerate(id(90), 2, 7));
  const second = await accelerate(square, 2, 7);
  check([second.quantityApplied, second.daysRemoved, second.remainingDays], [2, 4, 3]);
  check(await ordinary(square), 0);
  check(await remaining(), 3);
  const clipped = await accelerate(tee, 1, 3);
  check([clipped.quantityApplied, clipped.daysRemoved, clipped.remainingDays], [1, 2, 1]);
  check(await used(), [id(90), id(91), id(92)]);
  check(await usage(id(92)), { projectId: id(80), daysRemoved: 2 });
  check(await ordinary(tee), 3);
  await refused("One day remaining", () => accelerate(tee, 1, 1));

  const twoLevels = await promote(badge, 2, 1);
  check([twoLevels.quantityApplied, twoLevels.previousLevel, twoLevels.newLevel], [2, 1, 3]);
  check(await used(), [id(90), id(91), id(92), id(93)]);
  check(await usage(id(93)), { staffContractId: id(70), staffMemberId: id(60), previousLevel: 1, newLevel: 2 });
  check(await ordinary(badge), 2);
  check(await level(), 3);
  await refused("Repeated staff submission", () => promote(badge, 2, 1));
  const maxLevel = await promote(badge, 2, 3);
  check([maxLevel.quantityApplied, maxLevel.previousLevel, maxLevel.newLevel], [2, 3, 5]);
  check(await level(), 5);
  check(await ordinary(badge), 0);
  await db.query("insert into team_item_inventory(team_season_id,inventory_item_id,quantity) values ($1,$2,1)", [id(50), badge]);
  await refused("Staff already at five stars", () => promote(badge, 1, 5));

  // A strictly daily batch on a different team. Its history must reflect the
  // partial final tool and each actual level rather than the whole batch.
  await login(id(31));
  await db.exec(`insert into daily_reward_inventory(id,sporting_director_id,team_season_id,reward_key,expires_after_game_year)
    values ('${id(96)}','${id(21)}','${id(51)}','precision-architect-tee',2147483647),
           ('${id(97)}','${id(21)}','${id(51)}','precision-architect-tee',2147483647),
           ('${id(98)}','${id(21)}','${id(51)}','staff-expertise-badge',2147483647);`);
  const dailyTools = await accelerate(id(96), 2, 13, id(81));
  check([dailyTools.quantityApplied, dailyTools.daysRemoved, dailyTools.remainingDays], [2, 12, 1]);
  check(await usage(id(96)), { projectId: id(81), daysRemoved: 7 });
  check(await usage(id(97)), { projectId: id(81), daysRemoved: 5 });
  const dailyBadges = await promote(id(95), 2, 1, id(71));
  check([dailyBadges.quantityApplied, dailyBadges.previousLevel, dailyBadges.newLevel], [2, 1, 3]);
  check(await usage(id(95)), { staffContractId: id(71), staffMemberId: id(61), previousLevel: 1, newLevel: 2 });
  check(await usage(id(98)), { staffContractId: id(71), staffMemberId: id(61), previousLevel: 2, newLevel: 3 });
  check(await scalar("select count(*)::int from team_item_inventory where team_season_id=$1 and quantity=3", [id(51)]), 3);
  await login(id(30));

  // Keep the project across the S7 J35 -> S8 J1 boundary. A fixed 28-day
  // multiplier would get the second date wrong by seven days.
  await db.exec(`update seasons set status='completed' where game_year=6;
    update seasons set status='active' where game_year=7;
    update team_seasons set season_id='${id(7)}';
    update infrastructure_projects set started_season_id='${id(7)}',started_day_number=28,
      starts_game_day_index=223,completes_game_day_index=243,base_duration_days=20,final_duration_days=20
      where id='${id(80)}';`);
  check(await remaining(), 13);
  await db.exec(`update seasons set status='completed' where game_year=7;
    update seasons set status='active' where game_year=8;
    update team_seasons set season_id='${id(8)}'`);
  check(await remaining(), 12);
  await refused("Previous season's count", () => accelerate(tee, 2, 13));
  const acrossSeasons = await accelerate(tee, 2, 12);
  check([acrossSeasons.quantityApplied, acrossSeasons.daysRemoved, acrossSeasons.remainingDays], [2, 11, 1]);
  check(await projectClock(), [223, 232, 9, 20, 80000, "active"]);
  check(await remaining(), 1);
  check(await ordinary(tee), 1);
  console.log(`Bulk management rewards: ${checks} checks passed in isolated PostgreSQL.`);
} finally {
  await db.close();
}
