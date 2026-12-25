// In-memory only. Pass a local @electric-sql/pglite module or use PGLITE_MODULE.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const modulePath = process.argv[2] ?? process.env.PGLITE_MODULE ?? "C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js";
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const q = n => `'${id(n)}'`;
const rows = async sql => (await db.query(sql)).rows;
const first = async sql => (await rows(sql))[0];
const due = async () => (await rows("select * from public.fan_club_teams_due() order by team_id")).map(r => r.team_id);
const facts = async team => (await first(`select public.get_fan_club_daily_facts(${q(team)}) as facts`)).facts;
const publish = async (team,{season=6,day=3,media=75,supporters=43210,fervor=68}={}) =>
  (await first(`select public.publish_fan_club_audience(${q(team)},${season},${day},${supporters},${fervor},
    '{"foundation": 250, "riders": 1000}'::jsonb,6,${media}) as applied`)).applied;
const fixture = `
  create role anon;
  create role authenticated;
  create role service_role;
  create schema private;
  create table teams(id uuid primary key,status text default 'active');
  create table countries(id uuid primary key, iso_alpha2 text);
  create table seasons(id uuid primary key, game_year integer,status text,current_day_number integer);
  create table season_days(id uuid primary key,season_id uuid,day_number integer);
  create table team_seasons(id uuid primary key,team_id uuid,season_id uuid,status text,registration_country_id uuid);
  create table team_infrastructures(team_id uuid,infrastructure_code text,level integer);
  create table team_infrastructure_specializations(team_id uuid,infrastructure_code text,active_specialization_code text);
  create table national_federation_infrastructures(country_id uuid,infrastructure_code text,level integer);
  create table national_federation_infrastructure_specializations(country_id uuid,infrastructure_code text,active_specialization_code text);
  create table sporting_directors(id uuid primary key,country_id uuid,status text,reputation_points numeric,peak_reputation_points numeric);
  create table team_manager_assignments(team_id uuid,sporting_director_id uuid,status text,role text);
  create table media_center_articles(team_id uuid,season_id uuid,supporters_awarded integer,status text);
  create table team_media_intervention_rewards(team_id uuid,season_id uuid,supporter_bonus integer,fervor_bonus numeric(5,2),
    source_type text default 'pre_race_press', source_id uuid default gen_random_uuid(),unique(source_type,source_id));
  create table riders(id uuid primary key,country_id uuid, status text default 'active');
  create table rider_contracts(rider_id uuid,team_id uuid,start_season_id uuid,end_season_id uuid,status text);
  create table rider_season_ratings(rider_id uuid,season_id uuid);
  create table rider_popularity_profiles(rider_id uuid primary key,popularity_points numeric);
  create table races(id uuid primary key,race_format text,country_id uuid);
  create table race_categories(id uuid primary key,prestige_rank integer);
  create table race_editions(id uuid primary key,season_id uuid,race_id uuid,race_category_id uuid,status text,host_country_id uuid,is_neutral_host boolean,display_name text);
  create table race_registrations(id uuid primary key,team_season_id uuid,race_edition_id uuid,status text);
  create table race_rosters(id uuid primary key,race_registration_id uuid,rider_id uuid);
  create table stages(id uuid primary key,race_edition_id uuid,season_day_id uuid,stage_number integer,status text default 'completed');
  create table race_results(id uuid primary key,race_roster_id uuid,race_edition_id uuid,final_rank integer);
  create table stage_results(id uuid primary key,race_roster_id uuid,stage_id uuid,rank integer);
  create table stage_attack_participants(stage_id uuid,race_roster_id uuid,participation_type text);
  create function public.get_active_team_staff_talent_strength(uuid,text,numeric)
    returns numeric language sql stable as $$ select case when $1=${q(1)} and $2='community_rider_popularity_and_fans' and $3=3 then 13.2 else 0 end $$;
  insert into teams(id) values (${q(1)}),(${q(2)}),(${q(3)}),(${q(4)});
  insert into countries values (${q(11)},'FR'),(${q(12)},'JP');
  insert into seasons values (${q(5)},5,'completed',28),(${q(6)},6,'active',3),(${q(7)},7,'planned',1);
  insert into season_days values (${q(10)},${q(5)},23),(${q(13)},${q(6)},1),(${q(14)},${q(6)},2),(${q(15)},${q(6)},3);
  insert into team_seasons values
    (${q(31)},${q(1)},${q(6)},'active',${q(11)}),(${q(32)},${q(2)},${q(6)},'active',${q(12)}),
    (${q(33)},${q(3)},${q(6)},'completed',${q(11)}),(${q(34)},${q(4)},${q(6)},'active',${q(12)}),
    (${q(35)},${q(2)},${q(5)},'completed',${q(12)}),(${q(36)},${q(1)},${q(7)},'planned',${q(11)});
  insert into team_infrastructures values
    (${q(1)},'fan_club_headquarters',3),(${q(1)},'club_shop',2),(${q(2)},'club_shop',1),
    (${q(3)},'fan_club_headquarters',2),(${q(4)},'fan_club_headquarters',1);
  insert into team_infrastructure_specializations values (${q(1)},'fan_club_headquarters','loyalty_program');
  insert into national_federation_infrastructures values (${q(11)},'home_advantage_program',3);
  insert into sporting_directors values (${q(16)},${q(11)},'active',1250,1250),(${q(17)},${q(12)},'active',100,125);
  insert into team_manager_assignments values (${q(1)},${q(16)},'active','general_manager'),(${q(4)},${q(17)},'active','general_manager');
  insert into team_media_intervention_rewards(team_id,season_id,supporter_bonus,fervor_bonus)
    values (${q(1)},${q(5)},25,1),(${q(1)},${q(6)},50,2.25);
  insert into media_center_articles values (${q(1)},${q(6)},0,'published'),(${q(2)},${q(6)},80,'published');
  insert into riders(id,country_id) values (${q(20)},${q(11)}),(${q(21)},${q(12)}),(${q(22)},${q(11)}),(${q(23)},${q(12)});
  insert into rider_contracts values
    (${q(20)},${q(1)},${q(5)},${q(6)},'active'),(${q(20)},${q(1)},${q(7)},${q(7)},'planned'),
    (${q(21)},${q(1)},${q(6)},${q(7)},'active'),(${q(21)},${q(2)},${q(5)},${q(5)},'completed'),
    (${q(22)},${q(1)},${q(6)},${q(6)},'terminated'),(${q(22)},${q(2)},${q(6)},${q(6)},'active'),
    (${q(23)},${q(2)},${q(5)},${q(6)},'active');
  insert into rider_season_ratings values
    (${q(20)},${q(5)}),(${q(20)},${q(6)}),(${q(21)},${q(5)}),(${q(21)},${q(6)}),(${q(22)},${q(6)});
  insert into rider_popularity_profiles values (${q(20)},8);
  insert into races values (${q(40)},'one_day',${q(11)}),(${q(41)},'stage_race',${q(11)}),(${q(42)},'one_day',${q(12)});
  insert into race_categories values (${q(43)},2),(${q(44)},4);
  insert into race_editions values
    (${q(50)},${q(6)},${q(40)},${q(43)},'completed',null,false,'Local classic'),
    (${q(51)},${q(6)},${q(41)},${q(44)},'completed',${q(11)},true,'Tour'),
    (${q(52)},${q(5)},${q(42)},${q(44)},'completed',${q(11)},false,'Previous classic');
  insert into stages(id,race_edition_id,season_day_id,stage_number) values
    (${q(60)},${q(50)},${q(13)},1),(${q(61)},${q(51)},${q(14)},1),
    (${q(62)},${q(51)},${q(15)},2),(${q(63)},${q(52)},${q(10)},1);
  insert into race_registrations values
    (${q(70)},${q(31)},${q(50)},'accepted'),(${q(71)},${q(31)},${q(51)},'accepted'),
    (${q(72)},${q(35)},${q(52)},'accepted');
  insert into race_rosters values
    (${q(80)},${q(70)},${q(20)}),(${q(81)},${q(70)},${q(22)}),(${q(82)},${q(71)},${q(21)}),
    (${q(83)},${q(71)},${q(20)}),(${q(84)},${q(72)},${q(21)}),(${q(85)},${q(72)},${q(23)});
  insert into race_results values
    (${q(90)},${q(80)},${q(50)},1),(${q(91)},${q(81)},${q(50)},2),
    (${q(92)},${q(82)},${q(51)},3),(${q(93)},${q(83)},${q(51)},21),
    (${q(94)},${q(84)},${q(52)},1),(${q(95)},${q(85)},${q(52)},2);
  insert into stage_results values
    (${q(100)},${q(80)},${q(60)},1),(${q(101)},${q(82)},${q(61)},1),(${q(102)},${q(83)},${q(62)},11);
  insert into stage_attack_participants values (${q(61)},${q(83)},'breakaway'),(${q(62)},${q(82)},'chase');
`;

try {
  await db.exec(fixture);
  const schema = readFileSync("supabase/migrations/20260811120000_create_fan_club_operations.sql","utf8");
  await db.exec(schema.slice(schema.indexOf("create table public.fan_club_profiles"),schema.indexOf("create table public.fan_club_fleet")));
  await db.exec(`insert into fan_club_profiles(team_id,supporter_count,fervor,last_settled_game_day)
    values (${q(1)},65200,84,169)`);
  await db.exec(readFileSync("supabase/migrations/20261225140000_fan_club_daily_audience.sql","utf8"));

  for (const role of ["anon","authenticated"]) {
    await db.exec("set role " + role);
    await assert.rejects(due(), /permission denied/);
    await assert.rejects(facts(1), /permission denied/);
    await assert.rejects(publish(1), /permission denied/);
    await db.exec("reset role");
  }
  await db.exec("set role service_role");
  assert.deepEqual(await due(), [id(1), id(4)]);
  assert.equal(await facts(2),null); // No HQ.
  assert.equal(await facts(3),null); // No active team season.
  const data = await facts(1);
  assert.deepEqual([data.season,data.day,data.headquarters,data.specialization,data.homeLevel,data.community],
    [6,3,3,"loyalty_program",3,13.2]);
  assert.deepEqual([data.legacy,data.mediaFans,data.mediaFervor],[42500,75,2.25]);
  const sortRows = values => values.map(v=>JSON.stringify(v)).sort();
  const normalized = data.riders.map(r=>[r.id,r.startYear,r.national,r.media,r.careerYears.sort()]);
  assert.deepEqual(sortRows(normalized),sortRows([
    [id(20),5,true,8,[5,6]],
    [id(21),6,false,0,[5,6]],
  ]));
  assert.deepEqual(sortRows(data.events),sortRows([
    [id(20),6,1,"race_result",1,2,true,true], // Home race won, not paid again as a stage.
    [id(22),6,1,"race_result",2,2,true,true], // Former rider still credited to his team at the race.
    [id(21),6,2,"stage_result",1,4,true,false], // Neutral venue excludes the home benefit.
    [id(20),6,2,"breakaway",null,4,true,false],
    [id(21),6,3,"race_result",3,4,true,false],
    [id(21),5,23,"race_result",1,4,false,false], // Incoming rider's history belongs to his former team.
  ]));
  const { facts: detailed } = await first(`select public.get_fan_club_daily_facts(${q(1)}, true) as facts`);
  assert.deepEqual(sortRows(detailed.events.map(e => e.slice(0,8))),sortRows(data.events));
  assert.deepEqual(sortRows(detailed.events.map(e => e.slice(8))),sortRows([
    ["Local classic",null,id(90)], ["Local classic",null,id(91)],
    ["Tour",1,id(101)], ["Tour",1,id(61)+":"+id(83)], ["Tour",null,id(92)],
    ["Previous classic",null,id(94)],
  ]));
  const empty = await facts(4);
  assert.equal(empty.legacy,4000); // Active HQ, page never opened before the migration.
  assert.deepEqual([empty.riders,empty.events,empty.mediaFans,empty.mediaFervor],[[],[],0,0]);
  assert.equal(await publish(4,{media:0,supporters:4250,fervor:100}),true);
  assert.equal(await publish(2,{media:0}),false);
  assert.equal(await publish(3,{media:0}),false);
  assert.equal(await publish(1,{day:2}),false);
  assert.equal(await publish(1,{season:7}),false);
  assert.deepEqual(await due(),[id(1)]);
  await db.exec(`reset role;
    update sporting_directors set reputation_points=1050 where id=${q(16)};
    insert into team_media_intervention_rewards(team_id,season_id,supporter_bonus,fervor_bonus)
      values (${q(1)},${q(6)},25,1);
    set role service_role`);
  assert.equal((await facts(1)).legacy,42500); // Spending no longer lowers the club's following.
  assert.equal(await publish(1),false); // A concurrent media reward invalidates the first snapshot.
  assert.deepEqual(await due(),[id(1)]);
  assert.equal(await publish(1,{media:100}),true);
  assert.equal(await publish(1,{media:100,supporters:10}),false); // Same-day retry cannot overwrite or credit twice.
  assert.deepEqual(await due(),[]);
  await db.exec("reset role");
  const snapshot = await first(`select supporter_count,fervor,legacy_supporters,audience_season,audience_day,
    audience_breakdown,car_capacity_bonus::integer,last_settled_game_day from fan_club_profiles where team_id=${q(1)}`);
  assert.deepEqual(snapshot,{
    supporter_count:43210,fervor:68,legacy_supporters:42500,audience_season:6,audience_day:3,
    audience_breakdown:{foundation:250,riders:1000},car_capacity_bonus:6,last_settled_game_day:169,
  });

  await db.exec(`
    insert into team_media_intervention_rewards values
      (${q(1)},${q(6)},5,0.50,'pre_race_press',${q(111)}),
      (${q(1)},${q(6)},5,0.50,'post_race_interview',${q(112)}),
      (${q(1)},${q(6)},5,0.50,'post_race_interview',${q(112)}),
      (${q(4)},${q(6)},5,1,'pre_race_press',${q(113)})
    on conflict(source_type,source_id) do nothing;
  `);
  assert.deepEqual(await first(`select supporter_count,fervor from fan_club_profiles where team_id=${q(1)}`),
    {supporter_count:43220,fervor:69});
  assert.deepEqual(await first(`select supporter_count,fervor from fan_club_profiles where team_id=${q(4)}`),
    {supporter_count:4255,fervor:100});
  assert.equal(await publish(1,{media:110}),false);
  await db.exec("update seasons set current_day_number=4 where status='active'");
  assert.deepEqual(await due(),[id(1),id(4)]);
  const before = await facts(1);
  assert.deepEqual([before.mediaFans,before.mediaFervor],[110,4.25]);
  // The article writer credits the profile immediately when the article is queued.
  await db.exec(`update fan_club_profiles set supporter_count=supporter_count+75,fervor=fervor+1 where team_id=${q(1)};
    insert into media_center_articles values (${q(1)},${q(6)},75,'queued');`);
  assert.equal(await publish(1,{day:4,media:110}),false);
  assert.equal((await facts(1)).mediaFans,185);
  await db.exec("update media_center_articles set status='published' where status='queued'");
  const after = await facts(1);
  assert.deepEqual([after.mediaFans,after.mediaFervor],[185,5.25]);
  assert.equal(await publish(1,{day:4,media:185,supporters:45678}),true);
  assert.equal(await publish(1,{day:3,media:185}),false);
  await db.exec(`update seasons set status='completed' where game_year=6;
    update seasons set status='active',current_day_number=1 where game_year=7;
    update team_seasons set status='active' where season_id=${q(7)}`);
  assert.deepEqual(await due(),[id(1)]);
  assert.equal(await publish(1,{day:4,media:185}),false);
  const next = await facts(1);
  assert.deepEqual([next.season,next.day,next.legacy,next.mediaFans,next.mediaFervor],[7,1,42500,185,0]);
  assert.equal(await publish(1,{season:7,day:1,media:185}),true);
  assert.deepEqual(await due(),[]);
  console.log("OK — eligible clubs, transfers, no duplicate events, home races, media concurrency, day and season changes, permissions.");
} catch(error) {
  console.error(error.message, error.where ?? "", error.detail ?? "", error.position ?? "");
  process.exitCode = 1;
} finally {
  await db.close();
}
