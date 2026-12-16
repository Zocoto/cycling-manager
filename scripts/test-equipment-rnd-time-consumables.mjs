// Invoked exclusively by the isolated in-memory PostgreSQL R&D harness.
// No credentials, environment variables, network calls or live database fixtures.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

export async function verifyRndTimeConsumables(db, { uuid, scalar, check }) {
  const rows = async (sql, args = []) => (await db.query(sql, args)).rows;
  const read = name => readFileSync(new URL(`../supabase/migrations/${name}`, import.meta.url), "utf8").replaceAll("\r", "");
  const extract = (source, start, end) => {
    const from = source.indexOf(start);
    assert(from >= 0, `Missing fixture source: ${start}`);
    const to = source.indexOf(end, from);
    assert(to >= 0, `Missing fixture end: ${start}`);
    return source.slice(from, to + end.length);
  };
  const functionDef = signature => scalar("select pg_get_functiondef($1::regprocedure) as value", [signature]);
  const engineer = uuid(70), team = uuid(10), director = uuid(1);
  const notebook = "rnd-test-notebook", protocol = "rnd-innovation-protocol";
  let serial = 800;
  const nextId = () => uuid(serial++);
  let currentSeason = uuid(730), currentTeamSeason = uuid(740);

  // Use the real catalogue/stock DDL, rather than a permissive replacement.
  const inventory = read("20260721200000_create_team_item_inventory.sql");
  const daily = read("20260801110000_create_daily_rewards.sql");
  await db.exec(extract(inventory, "create table public.inventory_catalog_items (", "\n);"));
  await db.exec(extract(inventory, "create table public.team_item_inventory (", "\n);"));
  await db.exec(extract(daily, "create table public.daily_reward_catalog (", "\n);"));
  // source_claim_id became nullable for non-daily grants; it is irrelevant to use.
  await db.exec(`create table daily_reward_inventory(
    id uuid primary key default gen_random_uuid(),
    sporting_director_id uuid not null references sporting_directors(id),
    team_season_id uuid not null references team_seasons(id),
    reward_key text not null references daily_reward_catalog(reward_key),
    status text not null default 'available' check(status in ('available','used','expired')),
    expires_after_game_year integer not null,
    acquired_at timestamptz not null default now(), used_at timestamptz,
    usage_payload jsonb not null default '{}' check(jsonb_typeof(usage_payload)='object')
  );
  create table teams(id uuid primary key);
  insert into teams values('${team}'),('${uuid(20)}');
  alter table daily_reward_catalog drop constraint daily_reward_catalog_effect_allowed;
  alter table daily_reward_catalog add constraint daily_reward_catalog_effect_allowed
    check(effect_kind in ('form_boost','equipment','construction_time_reduction','contract_release'));
  insert into daily_reward_catalog(reward_key,name,description,effect_summary,importance,effect_kind,effect_payload)
    values('construction-square','Équerre de chantier','Existing description','Existing effect',4,'construction_time_reduction','{"days":2}');
  insert into inventory_catalog_items(item_key,name,category,rarity,effect_payload)
    values('construction-square','Équerre de chantier','other','uncommon','{"effectKind":"construction_time_reduction","days":2,"level":4}');
  insert into team_item_inventory(team_season_id,inventory_item_id,quantity)
    select '${uuid(40)}',id,3 from inventory_catalog_items where item_key='construction-square';
  insert into daily_reward_inventory(sporting_director_id,team_season_id,reward_key,expires_after_game_year)
    values('${director}','${uuid(40)}','construction-square',2147483647);`);
  const equivalence = read("20261105103000_normalize_ordinary_consumable_duplicates.sql");
  await db.exec(extract(equivalence, "create or replace function private.inventory_consumable_equivalence(", "$equivalence$;"));
  await db.exec("revoke all on function private.inventory_consumable_equivalence(text,text,text,jsonb) from public,anon,authenticated");

  // Install only the actual production clock helpers and the two R&D clock
  // replacements from the reviewed S7 migration. Unrelated season systems do
  // not belong to this isolated R&D fixture. Existing 2026 fixtures stay intact.
  const clock = read("20261206120100_prepare_35_day_season_clock.sql");
  for (const name of ["game_season_day_count(p_game_year integer)", "game_season_day_base(p_game_year integer)", "game_year_from_day_index(p_game_day_index integer)"]) {
    await db.exec(extract(clock, `create function private.${name}`, "\n$$;"));
  }
  for (const [signature, before, after] of [
    ["public.start_current_team_equipment_rnd(uuid,uuid)", "v_context.game_year * 28", "private.game_season_day_base(v_context.game_year)"],
    ["public.settle_due_equipment_rnd_projects()", "season.game_year * 28", "private.game_season_day_base(season.game_year)"],
  ]) {
    const definition = await functionDef(signature);
    check(definition.split(before).length - 1, 1);
    assert(clock.includes(`'${signature}', '${before}', '${after}', 1`));
    await db.exec(definition.replace(before, after));
  }
  // An optional reviewed, read-only capture exercises the exact installed
  // definitions as well. This argument is a JSON file, never a connection URL.
  if (process.argv[3]) {
    const snapshot = JSON.parse(readFileSync(process.argv[3], "utf8"));
    for (const row of snapshot.rows.filter(row => row.kind === "function")) {
      assert.equal(typeof row.data.definition, "string");
      await db.exec(row.data.definition);
    }
  }
  check(await rows("select private.game_season_day_base(n) base,private.game_season_day_count(n) days from generate_series(6,8) n"), [
    { base: 168, days: 28 }, { base: 196, days: 35 }, { base: 231, days: 35 },
  ]);
  const oldFunctions = ["public.start_current_team_equipment_rnd(uuid,uuid)", "public.start_current_team_equipment_rnd(uuid,uuid,text)", "public.start_current_team_equipment_rnd(uuid,uuid,text,text)", "public.start_current_team_equipment_rnd_with_investment(uuid,uuid,text,text,integer)", "public.settle_due_equipment_rnd_projects()"];
  const definitionsBefore = await Promise.all(oldFunctions.map(functionDef));
  const legacyState = async () => ({
    projects: await rows("select * from equipment_rnd_projects order by id"),
    equipment: await rows("select * from team_equipment_inventory order by team_season_id,equipment_item_id"),
    finance: await rows("select * from team_finance_transactions order by source_reference"),
    generic: await rows("select * from team_item_inventory order by id"),
    daily: await rows("select * from daily_reward_inventory order by id"),
    catalog: await rows("select * from daily_reward_catalog where reward_key='construction-square'"),
    items: await rows("select * from inventory_catalog_items where item_key='construction-square'"),
  });
  const beforeInstall = await legacyState();
  await db.exec(read("20261216163041_add_equipment_rnd_time_consumables.sql"));
  check(await legacyState(), beforeInstall);
  check(await Promise.all(oldFunctions.map(functionDef)), definitionsBefore);
  check(await scalar("select count(*)::integer as value from private.equipment_rnd_time_reward_receipts"), 0);
  check(await rows("select reward_key,name,importance,effect_kind,effect_payload,is_active from daily_reward_catalog where reward_key like 'rnd-%' order by importance"), [
    { reward_key: notebook, name: "Carnet d’essais", importance: 4, effect_kind: "equipment_rnd_time_reduction", effect_payload: { days: 2 }, is_active: false },
    { reward_key: protocol, name: "Protocole d’innovation", importance: 7, effect_kind: "equipment_rnd_time_reduction", effect_payload: { days: 7 }, is_active: false },
  ]);
  check(await rows("select item_key,category,rarity,effect_payload,is_consumable,status from inventory_catalog_items where item_key like 'rnd-%' order by item_key"), [
    { item_key: protocol, category: "other", rarity: "rare", effect_payload: { effectKind: "equipment_rnd_time_reduction", days: 7, level: 7 }, is_consumable: true, status: "active" },
    { item_key: notebook, category: "other", rarity: "uncommon", effect_payload: { effectKind: "equipment_rnd_time_reduction", days: 2, level: 4 }, is_consumable: true, status: "active" },
  ]);
  check(await scalar("select count(*)::integer as value from team_item_inventory stock join inventory_catalog_items item on item.id=stock.inventory_item_id where item.item_key like 'rnd-%'"), 0);
  check(await scalar("select count(*)::integer as value from daily_reward_inventory where reward_key like 'rnd-%'"), 0);
  await db.exec(read("20261216163042_enable_equipment_rnd_time_daily_rewards.sql"));
  check(await scalar("select count(*)::integer as value from daily_reward_catalog where reward_key like 'rnd-%' and is_active"), 2);
  check(await rows("select * from daily_reward_catalog where reward_key='construction-square'"), beforeInstall.catalog);
  const equivalent = (source, key, kind, payload) => scalar("select private.inventory_consumable_equivalence($1,$2,$3,$4) as value", [source, key, kind, payload]);
  for (const [key, days, level] of [[notebook, 2, 4], [protocol, 7, 7]]) {
    check(await equivalent("daily_reward", key, "equipment_rnd_time_reduction", { days }), key);
    check(await equivalent("item", key, "other", { effectKind: "equipment_rnd_time_reduction", days, level }), key);
    check(await equivalent("item", key, "other", { effectKind: "equipment_rnd_time_reduction", days: days === 2 ? 7 : 2, level }), `item:${key}`);
  }
  check(await equivalent("daily_reward", "construction-square", "construction_time_reduction", { days: 2 }), "construction-square");

  const project = async id => (await rows("select * from equipment_rnd_projects where id=$1", [id]))[0];
  const targets = () => scalar("select get_current_equipment_rnd_reward_targets() as value");
  const redeem = (key, id, quantity = 1, request = nextId()) => scalar("select redeem_equipment_rnd_time_reward($1,$2,$3,$4) as value", [key, id, quantity, request]);
  const state = async () => ({
    ...await legacyState(), receipts: await rows("select * from private.equipment_rnd_time_reward_receipts order by request_id"),
    seasons: await rows("select * from seasons order by id"),
    teams: await rows("select * from team_seasons order by id"),
    catalogue: await rows("select * from equipment_catalog_items order by id"),
  });
  const gameplayOutsideProjects = async () => ({
    seasons: await rows("select * from seasons order by id"),
    teams: await rows("select * from team_seasons order by id"),
    finances: await rows("select * from team_finance_transactions order by source_reference"),
    engineers: await rows("select * from staff_members order by id"),
    contracts: await rows("select * from staff_contracts order by id"),
    talents: await rows("select * from staff_member_talents order by staff_member_id,talent_code"),
    labs: await rows("select * from team_infrastructures order by team_id,infrastructure_code"),
    inputsAndPrototypes: await rows("select * from equipment_catalog_items order by id"),
    equipmentStock: await rows("select * from team_equipment_inventory order by team_season_id,equipment_item_id"),
  });
  async function rejectsWithoutChanges(attempt, pattern) {
    const before = await state();
    await assert.rejects(attempt, pattern);
    check(await state(), before);
  }
  const cancel = id => db.query("update equipment_rnd_projects set status='cancelled' where id=$1", [id]);
  async function activate(year, day) {
    currentSeason = uuid(700 + year * 10); currentTeamSeason = uuid(701 + year * 10);
    await db.exec("update seasons set status='completed'; update team_seasons set status='completed'");
    await db.query(`insert into seasons values($1,$2,$3,'active') on conflict(id) do update set status='active',current_day_number=excluded.current_day_number`, [currentSeason, year, day]);
    for (const [ts, owner] of [[currentTeamSeason, team], [uuid(702 + year * 10), uuid(20)]]) {
      await db.query(`insert into team_seasons(id,team_id,season_id,status,cash_balance) values($1,$2,$3,'active',1000000) on conflict(id) do update set status='active'`, [ts, owner, currentSeason]);
    }
    await db.query("insert into season_days values($1,$2,$3) on conflict(season_id,day_number) do nothing", [nextId(), currentSeason, day]);
  }
  async function setDay(day) {
    await db.query("update seasons set current_day_number=$2 where id=$1", [currentSeason, day]);
    await db.query("insert into season_days values($1,$2,$3) on conflict(season_id,day_number) do nothing", [nextId(), currentSeason, day]);
  }
  async function prepareInput(total = 9, owner = team) {
    const item = nextId();
    const ts = owner === team ? currentTeamSeason : uuid(702 + (await scalar("select game_year as value from seasons where id=$1", [currentSeason])) * 10);
    await db.query(`insert into equipment_catalog_items(id,name,slot_type,status,effect_payload,acquisition_channel,effect_summary)
      values($1,'R&D time fixture','frame','active',$2,'commercial','Frozen input')`, [item, { ratingBonuses: { mountain: total }, timeTrialRatingBonuses: { timeTrial: 0 }, specialAbilityMultipliers: { locomotive: 1.2 } }]);
    await db.query("insert into team_equipment_inventory values($1,$2,1,0)", [ts, item]);
    return item;
  }
  async function launch(total = 9, investment = 0, owner = team, contract = engineer) {
    const item = await prepareInput(total, owner);
    return scalar("select start_current_team_equipment_rnd_with_investment($1,$2,$3,$4,$5) as value", [item, contract, "Prototype accéléré", "mountain", investment]);
  }
  const addGeneric = (key, qty = 1, ts = currentTeamSeason) => db.query(`insert into team_item_inventory(team_season_id,inventory_item_id,quantity,acquisition_source)
    select $1,id,$3,'isolated-fixture' from inventory_catalog_items where item_key=$2
    on conflict(team_season_id,inventory_item_id) do update set quantity=team_item_inventory.quantity+excluded.quantity`, [ts, key, qty]);
  const addDaily = async (key, qty = 1, overrides = {}) => {
    const ids = [];
    for (let i = 0; i < qty; i++) {
      const id = nextId(); ids.push(id);
      await db.query(`insert into daily_reward_inventory(id,sporting_director_id,team_season_id,reward_key,expires_after_game_year,status)
        values($1,$2,$3,$4,$5,$6)`, [id, overrides.director ?? director, overrides.ts ?? currentTeamSeason, key, overrides.expiry ?? 2147483647, overrides.status ?? "available"]);
    }
    return ids;
  };
  const clearStock = () => db.exec("delete from team_item_inventory where inventory_item_id in (select id from inventory_catalog_items where item_key like 'rnd-%'); delete from daily_reward_inventory where reward_key like 'rnd-%'");
  const stockCount = key => scalar(`select (coalesce((select sum(stock.quantity) from team_item_inventory stock join inventory_catalog_items item on item.id=stock.inventory_item_id where stock.team_season_id=$1 and item.item_key=$2),0)
    +(select count(*) from daily_reward_inventory where team_season_id=$1 and sporting_director_id=$3 and reward_key=$2 and status='available' and expires_after_game_year=2147483647))::integer as value`, [currentTeamSeason, key, director]);

  await db.exec(`update equipment_rnd_projects set status='cancelled' where status='active';
    update staff_contracts set status='active'; update staff_members set level=2 where id='${uuid(60)}';
    update team_infrastructures set level=1 where team_id='${team}'; delete from staff_member_talents;
    set test.rnd.protection='no'; set test.rnd.nat='1'; set test.rnd.federal='1'; set test.rnd.forbid_new='no';
    set request.jwt.claim.sub='${director}';`);
  await activate(6, 25);
  const crossSix = await launch(4, 25000);
  check((await project(crossSix)).starts_game_day_index, 192);
  check((await project(crossSix)).completes_game_day_index, 200); // S7 J5.
  const originalSix = await project(crossSix);
  const financeBefore = await rows("select * from team_finance_transactions order by source_reference");
  const cashBefore = await rows("select id,cash_balance from team_seasons order by id");
  const gameplayBefore = await gameplayOutsideProjects();
  await addGeneric(notebook);
  const request = nextId();
  await db.exec("set role authenticated");
  const receipt = await redeem(notebook, crossSix, 1, request);
  await db.exec("reset role");
  check({ projectId: receipt.projectId, rewardKey: receipt.rewardKey, quantityApplied: receipt.quantityApplied, daysRemoved: receipt.daysRemoved, remainingDays: receipt.remainingDays, alreadyApplied: receipt.alreadyApplied }, {
    projectId: crossSix, rewardKey: notebook, quantityApplied: 1, daysRemoved: 2, remainingDays: 6, alreadyApplied: false,
  });
  check(await project(crossSix), { ...originalSix, completes_game_day_index: 198 });
  check(await rows("select * from team_finance_transactions order by source_reference"), financeBefore);
  check(await rows("select id,cash_balance from team_seasons order by id"), cashBefore);
  check(await gameplayOutsideProjects(), gameplayBefore);
  const afterFirst = await state();
  check(await redeem(notebook, crossSix, 1, request), { ...receipt, alreadyApplied: true });
  check(await state(), afterFirst);
  for (const [key, id, qty] of [[protocol, crossSix, 1], [notebook, uuid(999999), 1], [notebook, crossSix, 2]]) {
    await rejectsWithoutChanges(() => redeem(key, id, qty, request), /autre accélération/);
  }
  await db.exec(`set request.jwt.claim.sub='${uuid(2)}'`);
  await rejectsWithoutChanges(() => redeem(notebook, crossSix, 1, request), /autre accélération/);
  check((await targets()).projects, []);
  await db.exec(`set request.jwt.claim.sub='${director}'`);

  // Targets are a pure read even for already-due work; stock is irrelevant.
  const beforeTargets = await state();
  const target = (await targets()).projects.find(p => p.id === crossSix);
  check({ name: target.name, engineerName: target.engineerName, remainingDays: target.remainingDays, completesGameDayIndex: target.completesGameDayIndex }, {
    name: "Prototype accéléré", engineerName: "Ada Lab", remainingDays: 6, completesGameDayIndex: 198,
  });
  check(await state(), beforeTargets);
  for (const role of ["anon", "service_role"]) {
    await db.exec(`set role ${role}`);
    await assert.rejects(targets, /permission denied/); check(true, true);
    await assert.rejects(() => redeem(notebook, crossSix), /permission denied/); check(true, true);
    await db.exec("reset role");
  }
  await db.exec("set role authenticated");
  await assert.rejects(() => rows("select * from private.equipment_rnd_time_reward_receipts"), /permission denied/); check(true, true);
  await assert.rejects(() => rows("update equipment_rnd_projects set completes_game_day_index=0"), /permission denied/); check(true, true);
  await db.exec("reset role; set request.jwt.claim.sub=''");
  await rejectsWithoutChanges(targets, /connecté/);
  await rejectsWithoutChanges(() => redeem(notebook, crossSix), /connecté/);
  await db.exec(`set request.jwt.claim.sub='${director}'`);
  for (const [key, id, qty, req] of [[null, crossSix, 1, nextId()], ["construction-square", crossSix, 1, nextId()], [notebook, null, 1, nextId()], [notebook, crossSix, null, nextId()], [notebook, crossSix, 0, nextId()], [notebook, crossSix, -1, nextId()], [notebook, crossSix, 1001, nextId()], [notebook, crossSix, 1, null]]) {
    await rejectsWithoutChanges(() => redeem(key, id, qty, req), /valides/);
  }
  await db.exec(`set request.jwt.claim.sub='${uuid(2)}'`);
  const foreign = await launch(4, 0, uuid(20), uuid(71));
  await db.exec(`set request.jwt.claim.sub='${director}'`);
  await rejectsWithoutChanges(() => redeem(notebook, foreign), /plus active/);
  await cancel(foreign);
  // An unrelated active identity without a managed team cannot discover work.
  await db.exec(`set request.jwt.claim.sub='${uuid(999998)}'`);
  check(await targets(), { projects: [] });
  await rejectsWithoutChanges(() => redeem(notebook, crossSix), /Aucune équipe active/);
  await db.exec(`set request.jwt.claim.sub='${director}'`);

  // Cross S6/S7 using the production launcher, unchanged normal settlement,
  // and a later active team-season. Acceleration neither releases the engineer
  // nor creates a prototype; only a genuinely due normal settlement does so.
  await activate(7, 1);
  check((await targets()).projects.find(p => p.id === crossSix).remainingDays, 2);
  await addDaily(protocol);
  const oneDay = await redeem(protocol, crossSix);
  check(oneDay.daysRemoved, 1); check(oneDay.remainingDays, 1);
  await rejectsWithoutChanges(() => redeem(notebook, crossSix), /dans un jour/);
  check(await scalar("select settle_due_equipment_rnd_projects() as value"), 0);
  const busyInput = await prepareInput(2);
  await rejectsWithoutChanges(() => scalar("select start_current_team_equipment_rnd($1,$2,$3,$4) as value", [busyInput, engineer, "Busy engineer", "mountain"]), /déjà une recherche/);
  await setDay(2);
  check(await scalar("select settle_due_equipment_rnd_projects() as value"), 1);
  check(await scalar("select settle_due_equipment_rnd_projects() as value"), 0);
  const completedSix = await project(crossSix);
  check(completedSix.status, "completed");
  check(Boolean(completedSix.prototype_equipment_item_id), true);
  check(await scalar("select sum(quantity)::integer as value from team_equipment_inventory where equipment_item_id=$1", [completedSix.prototype_equipment_item_id]), 1);
  const afterComplete = await state();
  check(await redeem(notebook, crossSix, 1, request), { ...receipt, alreadyApplied: true });
  check(await state(), afterComplete);
  await rejectsWithoutChanges(() => redeem(protocol, crossSix), /plus active/);
  const freed = await launch(2); await cancel(freed);
  await rejectsWithoutChanges(() => redeem(notebook, freed), /plus active/);
  check((await functionDef("public.settle_due_equipment_rnd_projects()")).toLowerCase().includes("for update skip locked"), true);

  // 35-day clock: S7 J34 starts at 229; its unmodified 24-day project reaches
  // S8 J23. Mixed daily/generic sources remain separate for the 2/7-day keys.
  await setDay(34);
  for (const [key, days] of [[notebook, 2], [protocol, 7]]) {
    await clearStock();
    const id = await launch(9);
    const initial = await project(id);
    check(initial.starts_game_day_index, 229);
    check(initial.completes_game_day_index, 253);
    await addGeneric(key); await addDaily(key, 2);
    await addGeneric(key === notebook ? protocol : notebook, 5);
    const otherBefore = await stockCount(key === notebook ? protocol : notebook);
    const gameplay = await gameplayOutsideProjects();
    const result = await redeem(key, id, 3);
    check(result.quantityApplied, 3); check(result.daysRemoved, days * 3); check(result.remainingDays, 24 - days * 3);
    check(await stockCount(key), 0);
    check(await stockCount(key === notebook ? protocol : notebook), otherBefore);
    check(await scalar("select count(*)::integer as value from daily_reward_inventory where reward_key=$1 and status='used' and used_at is not null and usage_payload->>'projectId'=$2", [key, id]), 2);
    check(await project(id), { ...initial, completes_game_day_index: initial.completes_game_day_index - days * 3 });
    check(await gameplayOutsideProjects(), gameplay);
    await cancel(id);
  }
  for (const [key, total, useful, removed] of [[notebook, 2, 2, 3], [protocol, 4, 1, 7], [protocol, 5, 2, 9]]) {
    await clearStock(); const id = await launch(total); await addGeneric(key, 10);
    await rejectsWithoutChanges(() => redeem(key, id, useful + 1), /nombre d’objets utiles/);
    const result = await redeem(key, id, useful);
    check(result.quantityApplied, useful); check(result.daysRemoved, removed); check(result.remainingDays, 1);
    check(await stockCount(key), 10 - useful);
    await cancel(id);
  }

  // A stock shortage after consuming generic units must restore those units.
  await clearStock(); const short = await launch();
  await addGeneric(notebook); await addDaily(protocol, 3);
  await rejectsWithoutChanges(() => redeem(notebook, short, 2), /contingent disponible est insuffisant/);
  await cancel(short);
  // Reject daily gifts from another team/director, finite expiry, or used status.
  await clearStock(); const invalidStock = await launch();
  await addDaily(notebook, 1, { ts: uuid(40) });
  await addDaily(notebook, 1, { director: uuid(2) });
  await addDaily(notebook, 1, { expiry: 7 });
  await addDaily(notebook, 1, { expiry: 6 });
  await addDaily(notebook, 1, { status: "used" });
  await addGeneric(notebook, 2, uuid(40));
  await rejectsWithoutChanges(() => redeem(notebook, invalidStock), /contingent disponible est insuffisant/);
  await addGeneric(notebook);
  const itemPayload = await scalar("select effect_payload as value from inventory_catalog_items where item_key=$1", [notebook]);
  for (const change of ["status='retired'", "is_consumable=false", "effect_payload='{}'"]) {
    await db.exec(`update inventory_catalog_items set ${change} where item_key='${notebook}'`);
    await rejectsWithoutChanges(() => redeem(notebook, invalidStock), /contingent disponible est insuffisant/);
    await db.query("update inventory_catalog_items set status='active',is_consumable=true,effect_payload=$2 where item_key=$1", [notebook, itemPayload]);
  }
  await db.query("update daily_reward_catalog set is_active=false where reward_key=$1", [notebook]);
  await rejectsWithoutChanges(() => redeem(notebook, invalidStock), /plus disponible/);
  await db.query("update daily_reward_catalog set is_active=true,effect_payload='{}' where reward_key=$1", [notebook]);
  await rejectsWithoutChanges(() => redeem(notebook, invalidStock), /plus disponible/);
  await db.query("update daily_reward_catalog set effect_payload='{\"days\":2}' where reward_key=$1", [notebook]);
  await cancel(invalidStock);

  // Independent late failure points exercise PostgreSQL statement atomicity
  // across project update, generic/daily consumption and the durable receipt.
  await db.exec(`create function private.rnd_time_test_failure() returns trigger language plpgsql as $$
    begin
      if current_setting('test.rnd.time_failure',true)=tg_argv[0] then raise exception 'isolated R&D time failure: %',tg_argv[0]; end if;
      if tg_op='DELETE' then return old; end if; return new;
    end $$;
    create trigger rnd_time_project_failure before update on equipment_rnd_projects for each row execute function private.rnd_time_test_failure('project');
    create trigger rnd_time_generic_failure before update or delete on team_item_inventory for each row execute function private.rnd_time_test_failure('generic');
    create trigger rnd_time_daily_failure before update on daily_reward_inventory for each row execute function private.rnd_time_test_failure('daily');
    create trigger rnd_time_receipt_failure before insert on private.equipment_rnd_time_reward_receipts for each row execute function private.rnd_time_test_failure('receipt');`);
  for (const stage of ["generic", "daily", "project", "receipt"]) {
    await clearStock(); const id = await launch();
    await addGeneric(notebook); await addDaily(notebook);
    const req = nextId();
    await db.query("select set_config('test.rnd.time_failure',$1,false)", [stage]);
    await rejectsWithoutChanges(() => redeem(notebook, id, 2, req), new RegExp(`isolated R&D time failure: ${stage}`));
    await db.exec("set test.rnd.time_failure=''");
    const result = await redeem(notebook, id, 2, req);
    check(result.daysRemoved, 4); check(await stockCount(notebook), 0);
    await cancel(id);
  }
  await db.exec(`drop trigger rnd_time_project_failure on equipment_rnd_projects;
    drop trigger rnd_time_generic_failure on team_item_inventory;
    drop trigger rnd_time_daily_failure on daily_reward_inventory;
    drop trigger rnd_time_receipt_failure on private.equipment_rnd_time_reward_receipts;
    drop function private.rnd_time_test_failure()`);

  // S7 J35 -> S8 J1 is exactly one day, including settlement and staff release.
  await clearStock(); await setDay(35);
  const crossSeven = await launch(2);
  check((await project(crossSeven)).starts_game_day_index, 230);
  await addDaily(protocol);
  check((await redeem(protocol, crossSeven)).remainingDays, 1);
  check((await project(crossSeven)).completes_game_day_index, 231);
  check(await scalar("select settle_due_equipment_rnd_projects() as value"), 0);
  await activate(8, 1);
  const dueBeforeRead = await state();
  check((await targets()).projects.find(p => p.id === crossSeven).remainingDays, 0);
  check(await state(), dueBeforeRead);
  await rejectsWithoutChanges(() => redeem(protocol, crossSeven), /dans un jour/);
  check(await scalar("select settle_due_equipment_rnd_projects() as value"), 1);
  check(await scalar("select settle_due_equipment_rnd_projects() as value"), 0);
  const done = await project(crossSeven);
  check(done.status, "completed");
  check(await scalar("select sum(quantity)::integer as value from team_equipment_inventory where equipment_item_id=$1", [done.prototype_equipment_item_id]), 1);
  const reusable = await launch(2); await cancel(reusable);
  check(await Promise.all(oldFunctions.map(functionDef)), definitionsBefore);
}
