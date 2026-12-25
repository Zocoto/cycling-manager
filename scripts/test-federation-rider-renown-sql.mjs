import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// In-memory fixtures only. No Supabase client, network, or external database.
const path = process.env.FEDERATION_WORKSHOP_PGLITE_MODULE;
const { PGlite } = await import(path ? pathToFileURL(path).href : "@electric-sql/pglite");
const db = new PGlite();
const report = readFileSync("supabase/diagnostics/federation-rider-renown.sql", "utf8");

try {
  await db.exec(`
    create table seasons(id int, game_year int, status text);
    create table race_editions(id int, race_id int, race_category_id int, season_id int, status text);
    create table races(id int, race_format text, competition_type text);
    create table race_categories(id int, code text);
    create table stages(id int, race_edition_id int, status text, stage_type text, profile_type text);
    create table stage_results(stage_id int, race_roster_id int, rank int, status text, created_at timestamptz);
    create table race_rosters(id int, rider_id int, race_registration_id int);
    create table race_registrations(id int, race_edition_id int, detection_team_number int);
    create table reward_events(rider_id int, country_id int, source_reference text, created_at timestamptz);
    create table countries(id int, iso_alpha2 text);
    create table national_federation_renown(country_id int, score int, source_through_game_year int,
      rider_legacy_points int, uci_history_points int, team_legacy_points int, hosting_legacy_points int);
    insert into seasons select n, n, case when n=6 then 'active' else 'completed' end from generate_series(1,6) t(n);
    insert into countries values(1,'MA'),(2,'BE'),(3,'FR'),(4,'ES');
    insert into national_federation_renown values
      (1,609,6,150,386,16,57),(2,810,6,150,450,110,100),(3,450,6,150,300,0,0),(4,450,6,150,300,0,0);
    insert into race_categories values(1,'world'),(2,'elite'),(3,'local'),(4,'national');
    insert into races values(1,'one_day','standard'),(2,'stage_race','standard'),(3,'one_day','national_road');
    insert into race_editions values
      (1,1,1,5,'completed'), (2,2,2,4,'completed'), (3,3,1,5,'completed'), (4,1,3,5,'completed'),
      (5,1,1,2,'completed'), (6,1,1,6,'completed'), (7,1,4,3,'completed'), (8,1,1,3,'completed');
    insert into stages values
      (1,1,'completed','road','flat'), (2,2,'completed','road','sprint'),
      (3,2,'completed','road','sprint'), (4,2,'completed','team_time_trial','time_trial'),
      (5,3,'completed','road','hilly'), (6,4,'completed','road','hilly'),
      (7,5,'completed','road','hilly'), (8,6,'completed','road','hilly'),
      (9,7,'completed','individual_time_trial','time_trial'), (10,8,'completed','road','mountain');
    insert into race_registrations select id,id,null from race_editions;
    insert into race_rosters select stage.id*10+n, case when n=1 and stage.id=3 then 5 else n end,
      stage.race_edition_id from stages stage cross join generate_series(1,4) t(n);
    insert into stage_results select id/10,id,id%10,'finished',now() from race_rosters;
    insert into reward_events
    select roster.rider_id, case when result.rank=1 or stage.id=10 then 1 else result.rank end,
      case when stage.race_edition_id=2
        then 'official-stage-sporting:2:stage:'||stage.id||':rider:'||roster.rider_id||':rank:'||result.rank||':v1'
        else 'official-race:'||stage.race_edition_id||':rider:'||roster.rider_id||':v1' end,
      case when stage.id=9 and result.rank=2 then now()+interval '3 days' else now() end
    from stage_results result
    join race_rosters roster on roster.id=result.race_roster_id
    join stages stage on stage.id=result.stage_id;
    begin read only;
  `);
  const { rows } = await db.query(report);
  const [morocco] = rows;
  assert.equal(morocco.iso_alpha2, "MA");
  assert.deepEqual(morocco.game_years, [3, 4, 5]);
  assert.equal(morocco.current_rider_score, 150);
  // Two distinct sprint winners. Repeated wins never inflate one rider's score.
  // National individual TT versus three verified nations earns 18 x .5 x .8.
  assert.deepEqual(morocco.trial_breakdown, { sprint: 30, itt: 7 });
  assert.equal(morocco.trial_renown, 496);
  assert.equal(morocco.discount_change_pct, -2);
  assert.deepEqual(morocco.eligible_by_profile, { sprint: 3, itt: 1 });
  assert.equal(morocco.unverified_podiums, 1);
  assert.equal(Number(morocco.profiles_with_two_premium_events), 1);
  const belgium = rows.find(row => row.iso_alpha2 === "BE");
  assert.equal(belgium.extra_slot_changes, true);
  assert.deepEqual(belgium.trial_breakdown, { sprint: 13 });
  assert.equal(rows[2].current_rank_among_snapshots, rows[3].current_rank_among_snapshots);
  console.log("Federation rider renown trial passed on read-only synthetic results.");
} finally {
  await db.close();
}
