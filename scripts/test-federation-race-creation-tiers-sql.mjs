import assert from "node:assert/strict";

// Called from test-federation-race-creation-sql.mjs with its in-memory S6/S7
// calendar. Reopen the original proposal to test drafts predating tier limits.
export async function testCreationTiers({ db, sql, terms, save, vote, budget, one }) {
  await db.exec(`
    update national_federation_race_projects set status='rejected', resources_reserved=false;
    update national_federation_accounts set balance=5000000;
    update national_federation_infrastructures set level=1;
    update race_editions set status='cancelled' where display_name='Classic';
    insert into race_categories (id,code) values (gen_random_uuid(),'national'),
      (gen_random_uuid(),'continental'),(gen_random_uuid(),'world');
  `);
  await save(10, "continental");
  await db.exec(sql("20261225130000_federation_race_creation_tiers"));
  const office = level => db.exec("update national_federation_infrastructures set level=" + level);
  const renown = value => db.exec("update national_federation_renown set score=" + value);
  const balance = async () => (await one("select balance from national_federation_accounts")).balance;
  await assert.rejects(vote(), /Bureau/);
  await assert.rejects(save(10, "continental"), /Bureau/);
  for (const code of ["elite", "world", "local"]) {
    await assert.rejects(save(10, code), /création directe/);
  }

  await renown(0);
  await save(10, "regional");
  await renown(399);
  await assert.rejects(save(10, "national"), /renommée/);
  await renown(400);
  await save(10, "national");
  await renown(399);
  await assert.rejects(vote(), /renommée/);

  await office(2);
  await renown(549);
  await assert.rejects(save(10, "continental"), /renommée/);
  await renown(550);
  await assert.rejects(save(7, "continental"), /Une course du même pays/);
  await assert.rejects(save(8, "continental"), /protected/);
  await save(10, "continental");
  assert.equal((await budget()).creation_cost, "1140000");
  assert.equal((await one("select activation_game_year from national_federation_race_projects")).activation_game_year, 7);
  await renown(549);
  await assert.rejects(vote(), /renommée/);
  await renown(800);
  assert.deepEqual(await terms(), {
    existingRaceCount: 1, renown: 609, liveRenown: 800, denseCalendar: false, officeLevel: 2, capacity: 4,
  });
  await renown(799);
  assert.equal((await terms()).capacity, 3);

  // The host country added more races after the quote. Recheck at both writes.
  await db.exec(`
    update race_editions set status='active' where display_name='Classic';
    update races set competition_type='standard' where name='CN';
  `);
  await assert.rejects(save(10, "continental"), /capacité/);
  await assert.rejects(vote(), /capacité/);
  await db.exec(`
    update race_editions set status='cancelled' where display_name='Classic';
    update races set competition_type='national_road' where name='CN';
    update stages set season_day_id=(select id from season_days where day_number=10);
  `);
  await assert.rejects(vote(), /Une course du même pays/);
  await db.exec("update stages set season_day_id=(select id from season_days where day_number=7)");
  await db.exec("update seasons set status='closed' where game_year=7");
  await assert.rejects(save(10, "continental"), /saison suivante/);
  await assert.rejects(vote(), /saison cible/);
  assert.equal(await balance(), "5000000");
  await db.exec("update seasons set status='planned' where game_year=7");
  await save(10, "continental");
  await vote();
  assert.equal((await budget()).status, "voting");
  assert.equal(await balance(), "3860000");
  console.log("Direct creation tiers, pricing, quota and vote checks passed.");
}
