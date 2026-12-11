// Invoked only by the disposable local PostgreSQL staff academy harness.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const readMigration = (path) => readFileSync(new URL(`../supabase/migrations/${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");

export async function verifyStaffAcademyEducatorSelection(db, id) {
  const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
  const value = async (sql, params = []) => Object.values((await rows(sql, params))[0])[0];
  const training = async (trainingId) => (await rows("select * from staff_academy_trainings where id=$1", [trainingId]))[0];
  const start = (trainee, type, educator) => value(
    "select public.start_current_team_staff_academy_training($1,$2,$3)",
    [id(trainee), type, educator === null ? null : id(educator)],
  );
  const legacyStart = (trainee, type) => value("select public.start_current_team_staff_academy_training($1,$2)", [id(trainee), type]);

  await db.exec(`
    alter table staff_members add primary key (id);
    alter table staff_contracts add primary key (id);
    update seasons set game_year=8,current_day_number=33;
    update team_infrastructures set level=2;
    update staff_contracts set status='active' where id in ('${id(14)}','${id(18)}');
    update staff_members set first_name='Ada',last_name='Test',level=5 where id='${id(13)}';
    update staff_members set first_name='Benoît',last_name='Test',level=3 where id='${id(17)}';
    update staff_members set level=3 where id='${id(6)}';
    insert into staff_members(id,first_name,last_name,role,level) values('${id(21)}','Léa','Extérieure','educator',4);
    insert into staff_contracts values('${id(22)}','${id(21)}','${id(98)}','active');
    delete from staff_member_talents where staff_member_id='${id(6)}' and slot_number>1;
    update test_bonuses set federal=25;
    create or replace function public.get_staff_contract_nationality_multiplier(uuid) returns numeric language sql as $$
      select case when $1='${id(14)}' then 1.1 else 1 end $$;
  `);

  // Replay only the current season-clock definitions relevant to the launcher and settlement.
  const clockSql = readMigration("20261206120100_prepare_35_day_season_clock.sql");
  const clockDefinition = clockSql.match(/create function private\.game_season_day_base\(p_game_year integer\)[\s\S]+?\$\$;/)?.[0];
  assert.ok(clockDefinition);
  await db.exec(clockDefinition);
  for (const [signature, anchor, current] of [
    ["public.start_current_team_staff_academy_training(uuid,text)", "v_context.game_year * 28", "private.game_season_day_base(v_context.game_year)"],
    ["public.settle_due_staff_academy_trainings()", "game_year * 28", "private.game_season_day_base(game_year)"],
  ]) {
    const definition = await value("select pg_get_functiondef($1::regprocedure)", [signature]);
    assert.ok(definition.includes(anchor));
    await db.exec(definition.replace(anchor, current));
  }

  const previousId = await legacyStart(5, "level");
  const before = await training(previousId);
  const alertDefinition = readMigration("20261111150000_add_staff_academy_dashboard_alert.sql")
    .match(/create function private\.get_staff_academy_training_opportunity\(p_team_id uuid\)[\s\S]+?\$\$;/)?.[0];
  assert.ok(alertDefinition);
  await db.exec(alertDefinition);
  await db.exec(readMigration("20261211152000_choose_staff_academy_educators.sql"));
  const { educator_contract_id, educator_name, educator_level, ...previous } = await training(previousId);
  assert.deepEqual(previous, before);
  assert.deepEqual([educator_contract_id, educator_name, educator_level], [null, null, null]);
  await db.query("update staff_academy_trainings set status='cancelled' where id=$1", [previousId]);

  await db.exec("set role authenticated");
  const educators = await rows("select * from public.get_current_team_staff_academy_educators() order by contract_id");
  assert.deepEqual(educators.map((row) => [row.contract_id, row.full_name, row.level,
    Number(row.duration_reduction_percentage), row.mentorship_reduction_days, row.talent_choice_count]), [
    [id(14), "Ada Test", 5, 16.5, 3, 3], [id(18), "Benoît Test", 3, 0, 0, 1],
  ]);
  for (const unavailable of [null, 7, 20, 22]) {
    await assert.rejects(() => start(5, "level", unavailable), /formateur/i);
  }
  await assert.rejects(() => start(14, "level", 14), /formateur|lui-même|son propre/i);
  const weakId = await start(5, "level", 18);
  await db.exec("reset role");
  const weak = await training(weakId);
  assert.equal(weak.duration_days, 9); // ceil(11 * .75), no pooled teaching talents.
  assert.equal(weak.educator_contract_id, id(18));
  assert.equal(weak.educator_name, "Benoît Test");
  assert.equal(weak.educator_level, 3);
  await db.query("update staff_academy_trainings set status='cancelled' where id=$1", [weakId]);

  for (const [educator, choices] of [[18, 1], [14, 3]]) {
    const talentId = await start(5, "talent", educator);
    const talent = await training(talentId);
    assert.equal(talent.educator_talent_choice_count, choices);
    assert.equal(talent.educator_mentorship_reduction_days, 0);
    assert.equal(Number(talent.cost), 0);
    await db.query("update staff_academy_trainings set status='cancelled' where id=$1", [talentId]);
  }

  const strongId = await start(5, "level", 14);
  const strong = await training(strongId);
  assert.equal(strong.starts_game_day_index, 263); // S8 J33 in the 35-day clock.
  assert.equal(strong.completes_game_day_index, 269);
  assert.equal(strong.duration_days, 6); // ceil((ceil(11 * .835) - 3) * .75).
  assert.equal(Number(strong.educator_duration_reduction_percentage), 16.5);
  assert.equal(strong.educator_mentorship_reduction_days, 3);
  assert.equal(Number(strong.federal_duration_reduction_percentage), 25);
  const parallelId = await start(7, "level", 14); // The academy owns capacity, not the individual educator.
  await assert.rejects(() => start(5, "level", 18), /déjà une formation/);
  await db.query("update staff_academy_trainings set status='cancelled' where id=$1", [parallelId]);

  await db.exec(`update staff_contracts set status='inactive' where id='${id(14)}';
    update staff_members set first_name='Nouveau',level=1 where id='${id(13)}';`);
  assert.deepEqual(await training(strongId), strong);
  await assert.rejects(() => start(7, "level", 14), /formateur/i);
  await db.exec("update seasons set game_year=9,current_day_number=4");
  assert.equal(await value("select public.settle_due_staff_academy_trainings()"), 1);
  const completed = await training(strongId);
  assert.equal(completed.status, "completed");
  assert.equal(completed.educator_name, "Ada Test");
  assert.equal(completed.educator_level, 5);
  assert.equal(await value(`select level from staff_members where id='${id(6)}'`), 4);

  await db.exec(`update staff_contracts set status='inactive' where team_id='${id(2)}' and id<>'${id(18)}'`);
  const opportunity = () => value("select private.get_staff_academy_training_opportunity($1)", [id(2)]);
  assert.deepEqual(await opportunity(), { freeSlotCount: 3, eligibleMemberCount: 0 });
  await db.exec(`update staff_contracts set status='active' where id='${id(14)}'`);
  assert.deepEqual(await opportunity(), { freeSlotCount: 3, eligibleMemberCount: 2 });

  assert.equal(await value("select has_function_privilege('anon','public.start_current_team_staff_academy_training(uuid,text,uuid)','execute')"), false);
  assert.equal(await value("select has_function_privilege('anon','public.get_current_team_staff_academy_educators()','execute')"), false);

  await db.exec(readMigration("20261211152100_require_staff_academy_educator.sql"));
  assert.equal(await value("select has_function_privilege('service_role','public.start_current_team_staff_academy_training(uuid,text)','execute')"), true);
  await db.exec("set role authenticated");
  await assert.rejects(() => value("select public.start_current_team_staff_academy_training($1,'level')", [id(18)]), /permission denied/);
  const explicitId = await start(18, "level", 14);
  await db.exec("reset role");
  assert.equal((await training(explicitId)).educator_contract_id, id(14));

  assert.equal(Number(await value("select cash_balance from team_seasons")), -402000);
  assert.equal(Number(await value("select count(*) from team_finance_transactions")), 1);
  console.log("PASS: required staff academy educator, individual bonuses, saved identity, parallel capacity, legacy courses and the 35-day clock.");
}
