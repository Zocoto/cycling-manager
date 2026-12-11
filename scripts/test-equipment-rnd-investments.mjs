// Invoked only by the isolated PostgreSQL R&D harness.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

export async function verifyRndInvestments(db, { uuid, scalar, check }) {
  const rows = async (sql, args = []) => (await db.query(sql, args)).rows;
  const teamSeasonId = uuid(40);
  const engineerId = uuid(70);
  const seasonDayId = uuid(500);
  const balance = () => scalar("select cash_balance::integer as value from team_seasons where id=$1", [teamSeasonId]);
  const setBalance = (amount) => db.query("update team_seasons set cash_balance=$1 where id=$2", [amount, teamSeasonId]);
  const ledger = () => rows("select * from team_finance_transactions order by source_reference");
  const settlement = () => scalar("select pg_get_functiondef('public.settle_due_equipment_rnd_projects()'::regprocedure) as value");

  await db.exec(`
    alter table team_seasons add column cash_balance numeric(14,2) not null default 0;
    create table season_days(id uuid primary key, season_id uuid not null, day_number smallint not null, unique(season_id, day_number));
    create table team_finance_transactions(
      team_season_id uuid not null references team_seasons(id),
      season_day_id uuid references season_days(id), day_number smallint not null,
      amount numeric(14,2) not null check (amount<>0), category text not null,
      status text not null, description text not null, source_reference text not null,
      posted_at timestamptz, unique (team_season_id, source_reference)
    );
    insert into season_days values('${seasonDayId}','${uuid(30)}',1);
    update seasons set current_day_number=1;
    update equipment_rnd_projects set status='cancelled' where status='active';
    delete from staff_member_talents;
    set test.rnd.nat='1';
    set test.rnd.federal='1';
    set request.jwt.claim.sub='${uuid(1)}';
  `);
  const priorProjects = await rows("select * from equipment_rnd_projects order by id");
  const priorSettlement = await settlement();
  const migration = new URL("../supabase/migrations/20261211151000_add_equipment_rnd_investments.sql", import.meta.url);
  await db.exec(readFileSync(migration, "utf8"));
  check(await rows("select * from equipment_rnd_projects order by id"), priorProjects);
  check(await settlement(), priorSettlement);

  let nextItemNumber = 510;
  async function newItem() {
    const item = uuid(nextItemNumber++);
    await db.query(`insert into equipment_catalog_items(id,name,slot_type,status,effect_payload,acquisition_channel)
      values($1,'Banc d’essai','frame','active','{"ratingBonuses":{"mountain":2}}','commercial')`, [item]);
    await db.query("insert into team_equipment_inventory values($1,$2,1,0)", [teamSeasonId, item]);
    return item;
  }
  const launch = (item, amount, engineer = engineerId) => scalar(
    "select start_current_team_equipment_rnd_with_investment($1,$2,$3,$4,$5) as value",
    [item, engineer, "Prototype financé", "mountain", amount],
  );
  const project = async (id) => (await rows(`select success_rate, research_cost::integer, research_focus,
    completes_game_day_index-starts_game_day_index as duration, engineer_snapshot
    from equipment_rnd_projects where id=$1`, [id]))[0];
  const quantity = (item) => scalar("select coalesce(sum(quantity),0)::integer as value from team_equipment_inventory where team_season_id=$1 and equipment_item_id=$2", [teamSeasonId, item]);
  const projectCount = () => scalar("select count(*)::integer as value from equipment_rnd_projects");
  const cancel = (id) => db.query("update equipment_rnd_projects set status='cancelled' where id=$1", [id]);

  await setBalance(250000);
  let expectedBalance = 250000;
  let freeProject;
  for (const [amount, bonus] of [[0, 0], [25000, 6], [50000, 10], [75000, 13], [100000, 15]]) {
    const item = await newItem();
    await db.exec("set role authenticated");
    const id = await launch(item, amount);
    await db.exec("reset role");
    const currentProject = await project(id);
    freeProject ??= currentProject;
    check(currentProject, { ...freeProject, success_rate: 50 + bonus, research_cost: amount, research_focus: "mountain" });
    check(await quantity(item), 0);
    expectedBalance -= amount;
    check(await balance(), expectedBalance);
    const linesForProject = (await ledger()).filter(row => row.source_reference === `equipment-rnd:${id}`);
    check(linesForProject.length, amount === 0 ? 0 : 1);
    if (amount > 0) {
      const { team_season_id, season_day_id, day_number, amount: postedAmount, category, status, posted_at } = linesForProject[0];
      check({ team_season_id, season_day_id, day_number, postedAmount: Number(postedAmount), category, status }, {
        team_season_id: teamSeasonId, season_day_id: seasonDayId, day_number: 1,
        postedAmount: -amount, category: "equipment", status: "posted",
      });
      check(Boolean(posted_at), true);
    }
    await cancel(id);
  }
  check(await scalar("select sum(amount)::integer as value from team_finance_transactions"), -250000);

  async function rejectsWithoutChanges(item, attempt, error) {
    const before = { cash: await balance(), stock: await quantity(item), projects: await projectCount(), ledger: await ledger() };
    await assert.rejects(attempt, error);
    check({ cash: await balance(), stock: await quantity(item), projects: await projectCount(), ledger: await ledger() }, before);
  }

  const rejectedItem = await newItem();
  for (const amount of [-25000, 10001, 125000, null]) {
    await rejectsWithoutChanges(rejectedItem, () => launch(rejectedItem, amount), /investissement R&D invalide/);
  }
  await setBalance(24999);
  await rejectsWithoutChanges(rejectedItem, () => launch(rejectedItem, 25000), /Trésorerie insuffisante/);
  await setBalance(25000);
  const exact = await launch(rejectedItem, 25000);
  check(await balance(), 0);
  const retryItem = await newItem();
  await setBalance(100000);
  await rejectsWithoutChanges(retryItem, () => launch(retryItem, 25000), /pilote déjà une recherche/);
  await cancel(exact);

  // A late ledger failure must reverse the launch and the already-debited balance.
  await db.exec("alter table team_finance_transactions add constraint rnd_test_reject_debit check(amount<>-75000) not valid");
  await rejectsWithoutChanges(retryItem, () => launch(retryItem, 75000), /rnd_test_reject_debit/);
  await db.exec("alter table team_finance_transactions drop constraint rnd_test_reject_debit");

  await db.exec(`update team_infrastructures set level=7 where team_id='${uuid(10)}';
    update staff_members set level=4 where id='${uuid(60)}';
    insert into staff_member_talents values('${uuid(60)}','research_success');`);
  await rejectsWithoutChanges(retryItem, () => launch(retryItem, 50000), /dépasse le financement utile/);
  const capped = await launch(retryItem, 25000);
  check((await project(capped)).success_rate, 95); // 92 + 6, capped at 95 by the cheapest tier.
  check((await project(capped)).research_cost, 25000);
  await cancel(capped);

  await db.exec(`update staff_members set level=5 where id='${uuid(60)}'`);
  const legacyItem = await newItem();
  await rejectsWithoutChanges(legacyItem, () => launch(legacyItem, 25000), /dépasse le financement utile/);
  const beforeLegacy = { cash: await balance(), ledger: await ledger() };
  const legacy = await scalar("select start_current_team_equipment_rnd($1,$2,$3,$4) as value", [legacyItem, engineerId, "Ancien appel", null]);
  check((await project(legacy)).success_rate, 95);
  check((await project(legacy)).research_cost, 0);
  check({ cash: await balance(), ledger: await ledger() }, beforeLegacy);
  await cancel(legacy);

  await db.exec(`update team_infrastructures set level=1 where team_id='${uuid(10)}'`);
  const unauthorizedItem = await newItem();
  await db.exec("set role anon");
  await assert.rejects(() => launch(unauthorizedItem, 25000), /permission denied/);
  await db.exec("reset role");
  await rejectsWithoutChanges(unauthorizedItem, () => launch(unauthorizedItem, 25000, uuid(71)), /n’appartient pas/);
}
