// Exercises the real upgrade from the free academy, in disposable local PostgreSQL only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";

const localModule = process.argv[2] ?? process.env.STAFF_ACADEMY_SQL_TEST_MODULE
  ?? "C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js";
assert.ok(isAbsolute(localModule) && localModule.replaceAll("\\", "/").endsWith("/@electric-sql/pglite/dist/index.js"),
  "Supply an absolute path to the isolated PGlite module.");
process.env.STAFF_ACADEMY_SQL_TEST_MODULE = localModule;

// Keep the existing harness and its checks intact. Its last step installs the
// educator-selection migrations, leaving both paid history and a free course in flight.
const fixture = readFileSync(new URL("./test-free-staff-academy-sql.mjs", import.meta.url), "utf8").replaceAll("\r\n", "\n");
const boundary = "  await verifyStaffAcademyEducatorSelection(db, id);";
assert.equal(fixture.split(boundary).length, 2, "Unexpected academy fixture boundary.");
const educatorFixture = new URL("./test-staff-academy-educator-selection.mjs", import.meta.url);
// Apply the real financial-director talent limit to the former two-argument
// launcher before the educator-selection migration copies it.
const finance = readFileSync(new URL("../supabase/migrations/20261016120000_add_financial_director.sql", import.meta.url), "utf8");
const capacityGuard = finance.match(/signature := 'public\.start_current_team_staff_academy_training\(uuid,text\)'[\s\S]+?execute patched;/)?.[0];
assert.ok(capacityGuard, "Missing financial director talent guard.");
const guardSql = `do $$ declare signature regprocedure; definition text; patched text; begin ${capacityGuard} end; $$;`;
const bootstrap = fixture.slice(0, fixture.indexOf(boundary))
  .replace('"./test-staff-academy-educator-selection.mjs"', JSON.stringify(educatorFixture.href))
  + "await db.exec(" + JSON.stringify(guardSql) + ");\n" + boundary
  + "\n} catch (error) { await db.close(); throw error; }\nexport { db, id };";
const { db, id } = await import("data:text/javascript;base64," + Buffer.from(bootstrap).toString("base64"));
const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
const value = async (sql, params) => Object.values((await rows(sql, params))[0])[0];
const cash = async () => Number(await value("select cash_balance from team_seasons"));
const ledger = () => rows("select * from team_finance_transactions order by source_reference");
const courses = () => rows("select * from staff_academy_trainings order by id");
const financialState = async () => [await cash(), await ledger()];
const training = async key => (await rows("select * from staff_academy_trainings where id=$1", [key]))[0];
const settle = () => value("select public.settle_due_staff_academy_trainings()");
const opportunity = () => value("select private.get_staff_academy_training_opportunity($1)", [id(2)]);
const setCash = balance => db.query("update team_seasons set cash_balance=$1", [balance]);
const setLevel = level => db.query("update staff_members set level=$1 where id=$2", [level, id(6)]);
async function asDirector(sql, params) {
  await db.exec("set role authenticated");
  try { return await value(sql, params); } finally { await db.exec("reset role"); }
}
const start = (kind, quote, educator = 14, trainee = 5) => asDirector(
  "select public.start_current_team_staff_academy_training($1,$2,$3,$4)",
  [id(trainee), kind, educator === null ? null : id(educator), quote],
);
async function rejected(action, reason) {
  const before = await financialState();
  const previous = await courses();
  await assert.rejects(action, reason);
  assert.deepEqual(await financialState(), before);
  assert.deepEqual(await courses(), previous);
}

try {
  await db.exec(`
    create table season_days (id uuid primary key, season_id uuid, day_number int);
    insert into season_days values ('${id(50)}','${id(3)}',4);
    alter table team_finance_transactions
      add column team_season_id uuid, add column season_day_id uuid references season_days(id),
      add column day_number int, add column category text, add column status text,
      add column source_reference text unique, add column posted_at timestamptz;
  `);
  const previousCourses = await courses();
  const previousBalance = await financialState();
  const old = previousCourses.find(row => row.status === "active");
  assert.ok(old && Number(old.cost) === 0);
  assert.ok(previousCourses.some(row => row.status === "completed" && Number(row.cost) > 0));
  const privilege = (role, args) => value("select has_function_privilege($1,$2,'execute')",
    [role, "public.start_current_team_staff_academy_training(" + args + ")"]);
  const migrate = async name => {
    const file = new URL("../supabase/migrations/" + name + ".sql", import.meta.url);
    await db.exec(readFileSync(file, "utf8").replaceAll("\r\n", "\n"));
    assert.deepEqual(await courses(), previousCourses);
    assert.deepEqual(await financialState(), previousBalance);
  };
  const oldLauncher = () => value("select pg_get_functiondef('public.start_current_team_staff_academy_training(uuid,text,uuid)'::regprocedure)");
  const oldDefinition = await oldLauncher();
  await migrate("20261225120000_price_staff_academy_training");
  assert.equal(await oldLauncher(), oldDefinition);
  assert.equal(await privilege("authenticated", "uuid,text,uuid"), true);
  assert.equal(await privilege("authenticated", "uuid,text,uuid,integer"), true);
  await migrate("20261225120100_require_staff_academy_price");

  // The pending course settles without a retroactive fee, even in debt.
  await db.exec("update seasons set current_day_number=29");
  assert.equal(await settle(), 1);
  assert.equal((await training(old.id)).status, "completed");
  assert.deepEqual(await financialState(), previousBalance);
  await db.exec(`
    update seasons set current_day_number=4;
    update staff_contracts set status='active' where id='${id(5)}';
    update staff_members set first_name='Ada',level=5 where id='${id(13)}';
  `);
  await setLevel(2);
  for (const role of ["authenticated", "service_role"]) {
    assert.equal(await privilege(role, "uuid,text"), false);
    assert.equal(await privilege(role, "uuid,text,uuid,integer"), true);
  }
  assert.equal(await privilege("anon", "uuid,text,uuid,integer"), false);
  await setCash(0);
  assert.equal((await opportunity()).eligibleMemberCount, 0);
  await setCash(19_999.99);
  assert.equal((await opportunity()).eligibleMemberCount, 0);
  await rejected(() => start("level", 20_000), /trésorerie insuffisante/i);
  await setCash(20_000);
  assert.equal((await opportunity()).eligibleMemberCount, 1);
  await setCash(100_000);
  await rejected(() => asDirector("select public.start_current_team_staff_academy_training($1,'level',$2)",
    [id(5), id(14)]), /tarif|actualis/i);
  for (const invalid of [null, 0, 10_000, 40_000]) {
    await rejected(() => start("level", invalid), /tarif|actualis/i);
  }
  for (const teacher of [null, 5, 22]) await rejected(() => start("level", 20_000, teacher), /formateur/i);
  await rejected(() => start("level", 20_000, 14, 22), /équipe active/i);
  await db.exec(`
    insert into staff_members(id,role,level) values('${id(31)}','financial_director',1);
    insert into staff_contracts values('${id(32)}','${id(31)}','${id(2)}','active');
    insert into staff_member_talents(staff_member_id,talent_code,slot_number)
      values('${id(31)}','finance_race_prizes',1);
    insert into staff_talent_catalog(code,role,is_active,minimum_level)
      values('finance_daily_income','financial_director',true,1);
  `);
  await rejected(() => start("talent", 10_000, 14, 32), /niveau du Directeur financier/i);

  // An accounting error must undo both the enrollment and any debit.
  await db.exec("alter table team_finance_transactions add constraint reject_posting check (amount <> -20000)");
  await rejected(() => start("level", 20_000), /reject_posting/i);
  await db.exec("alter table team_finance_transactions drop constraint reject_posting");

  // Test both types, including a five-star trainee still eligible for a talent.
  const prices = [10_000, 20_000, 40_000, 75_000, 100_000];
  for (const [index, price] of prices.entries()) {
    const level = index + 1;
    await setLevel(level);
    for (const kind of ["level", "talent"]) {
      await setCash(price);
      if (kind === "level" && level === 5) {
        await rejected(() => start(kind, price), /cinq étoiles/i);
        continue;
      }
      const educator = kind === "level" ? 18 : 14;
      const before = (await ledger()).length;
      const key = await start(kind, price, educator);
      const course = await training(key);
      assert.equal(course.previous_level, level);
      assert.equal(Number(course.cost), price);
      assert.equal(course.educator_contract_id, id(educator));
      assert.equal(course.educator_name, educator === 14 ? "Ada Test" : "Benoît Test");
      assert.equal(course.educator_talent_choice_count, kind === "talent" ? 3 : 1);
      assert.equal(Number(course.federal_duration_reduction_percentage), 25);
      assert.equal(await cash(), 0);
      assert.equal((await ledger()).length, before + 1);
      const [posting] = await rows("select * from team_finance_transactions where source_reference=$1",
        ["staff-academy-training:" + key]);
      assert.equal(posting.team_season_id, id(4));
      assert.equal(posting.season_day_id, id(50));
      assert.equal(posting.day_number, 4);
      assert.equal(Number(posting.amount), -price);
      assert.equal(posting.category, "training");
      assert.equal(posting.status, "posted");
      assert.ok(posting.posted_at && posting.description);
      // A repeated launch must fail even if another course would be affordable.
      await setCash(price);
      await rejected(() => start(kind, price, educator), /déjà une formation/i);
      if (kind === "level" && level === 4) {
        const charged = await financialState();
        await db.exec("update seasons set current_day_number=29");
        assert.equal(await settle(), 1);
        assert.equal(await settle(), 0);
        assert.equal((await training(key)).status, "completed");
        assert.equal(await value("select level from staff_members where id=$1", [id(6)]), 5);
        assert.deepEqual(await financialState(), charged);
        await db.exec("update seasons set current_day_number=4");
        await setLevel(level);
      } else if (level !== 5) {
        await db.query("update staff_academy_trainings set status='cancelled' where id=$1", [key]);
      }
    }
  }

  const beforeChoice = await financialState();
  await db.exec("update seasons set current_day_number=29");
  assert.equal(await settle(), 1);
  const pending = (await courses()).find(row => row.status === "active");
  assert.equal(pending.talent_choice_codes.length, 3);
  const choose = () => asDirector("select public.choose_current_team_staff_academy_talent($1,$2)",
    [pending.id, pending.talent_choice_codes[0]]);
  await choose();
  await choose();
  assert.equal((await training(pending.id)).status, "completed");
  assert.deepEqual(await financialState(), beforeChoice);
  console.log("PASS paid academy: 9 prices, educator choice, historical fees, stale quotes, cash, dashboard, atomic posting, single charge and settlement.");
} finally {
  await db.close();
}
