// Exercises the actual junior reward trigger in an isolated, in-memory database.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const modulePath = process.argv[2];
if (!modulePath) throw new Error('Pass the path to the installed PGlite module.');

const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const query = async (sql, params = []) => (await db.query(sql, params)).rows;
const migration = name => readFileSync(new URL('../supabase/migrations/' + name + '.sql', import.meta.url), 'utf8');
const originalResults = migration('20260812130000_create_development_team');
const originalProgression = migration('20260822100000_add_development_podium_progression');
const recalibration = migration('20260824130000_recalibrate_youth_progression');
const potentialCaps = migration('20261011133000_enforce_training_potential_stat_caps');
const stageReward = migration('20261124190000_reward_junior_stage_winners');
const topTenReward = migration('20261210120000_reward_junior_top_ten');
const stagePodiumReward = migration('20261220134000_reward_junior_stage_podium');
const openingStageCatchup = migration('20261220134100_credit_piccolo_giro_opening_stage_podium');
const firstSeason = '00000000-0000-4000-8000-000000000001';
const nextSeason = '00000000-0000-4000-8000-000000000002';
const statKeys = [
  'mountain', 'hills', 'flat', 'time_trial', 'cobbles', 'sprint', 'acceleration',
  'downhill', 'endurance', 'resistance', 'recovery', 'breakaway', 'prologue',
];

function table(source, name) {
  const match = source.match(new RegExp('create table public\\.' + name + ' \\([\\s\\S]*?\\r?\\n\\);'));
  assert.ok(match, 'Missing original table ' + name);
  return match[0];
}

function sqlFunction(source, name) {
  const match = source.match(
    new RegExp('create or replace function public\\.' + name + '\\([\\s\\S]*?\\r?\\n\\$\\$;'),
  );
  assert.ok(match, 'Missing original function ' + name);
  return match[0];
}

async function academyRider(potential = 8, baseRating = 2.5) {
  const [record] = await query(
    'insert into public.youth_academy_riders(potential_steps,' + statKeys.join(',') + ') '
      + 'values($1,' + statKeys.map(() => '$2').join(',') + ') returning id',
    [potential, baseRating],
  );
  return record.id;
}

async function edition(profile, format, season = firstSeason) {
  const [record] = await query(
    'insert into public.development_race_editions(profile_type,race_format,season_id) values($1,$2,$3) returning id',
    [profile, format, season],
  );
  return record.id;
}

async function stage(race, number, profile) {
  const [record] = await query(
    'insert into public.development_race_stages(race_edition_id,stage_number,day_number,name,stage_type,profile_type,distance_km) '
      + "values($1,$2,8,'Fixture stage',$3,$4,50) returning id",
    [race, number, profile === 'time_trial' ? 'individual_time_trial' : 'road', profile],
  );
  return record.id;
}

async function result(race, stageId, rank, rider) {
  const [record] = await query(
    'insert into public.development_race_results(race_edition_id,stage_id,result_scope,competitor_key,academy_rider_id,'
      + 'rider_name,team_name,country_code,rank,elapsed_time_seconds,gap_to_winner_seconds) '
      + "values($1,$2,$3,$4,$5,'Junior','Fixture','FR',$6,5000,0) returning id",
    [race, stageId, stageId === null ? 'general' : 'stage', rider ?? 'virtual:1', rider, rank],
  );
  return record.id;
}

async function ratings(rider) {
  return (await query(
    'select ' + statKeys.map(key => key + '::float8').join(',') + ' from public.youth_academy_riders where id=$1',
    [rider],
  ))[0];
}

const awards = rider => query(
  'select * from public.development_race_podium_progression where academy_rider_id=$1',
  [rider],
);

async function assertStagePodium(race, stageId, rider, stageNumber, profile, ratingKey, dbRatingKey, gain, rank = 1) {
  const before = await ratings(rider);
  const resultId = await result(race, stageId, rank, rider);
  const after = await ratings(rider);
  assert.deepEqual(
    after,
    { ...before, [dbRatingKey]: Math.round((before[dbRatingKey] + gain / 8) * 1000) / 1000 },
    'Stage progression changes only the primary rating for the stage profile',
  );

  const reward = (await awards(rider)).find(row => row.race_edition_id === race && row.stage_number === stageNumber);
  assert.ok(reward);
  assert.equal(reward.final_rank, rank);
  assert.equal(reward.profile_type, profile);
  assert.equal(reward.primary_rating_key, ratingKey);
  assert.deepEqual(reward.projected_rating_changes, { [ratingKey]: gain });
  assert.deepEqual(reward.ratings_before, { [ratingKey]: Math.round((34 + before[dbRatingKey] * 8) * 1000) / 1000 });
  assert.deepEqual(reward.ratings_after, { [ratingKey]: Math.round((34 + after[dbRatingKey] * 8) * 1000) / 1000 });

  return { after, resultId };
}

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema private;
    create table public.seasons (id uuid primary key, game_year integer not null, status text not null);
    insert into public.seasons (id, game_year, status) values
      ('${firstSeason}', 6, 'active'), ('${nextSeason}', 7, 'planned');
    create table public.youth_academy_riders (
      id uuid primary key default gen_random_uuid(), team_id uuid, potential_steps smallint not null,
      updated_at timestamptz not null default now(),
      ${statKeys.map(key => key + ' numeric(5,3) not null').join(', ')}
    );
    create table public.development_race_editions (
      id uuid primary key default gen_random_uuid(), profile_type text not null, race_format text not null,
      season_id uuid not null, status text not null default 'planned',
      slug text not null default ('fixture-' || gen_random_uuid()::text)
    );
    create table public.development_teams (id uuid primary key);
    create function public.current_user_manages_team(uuid) returns boolean language sql as 'select false';
  `);
  for (const name of ['development_race_stages', 'development_race_results']) {
    await db.exec(table(originalResults, name));
  }
  await db.exec(`
    create unique index development_race_results_competitor_unique_idx on public.development_race_results (
      race_edition_id, result_scope, coalesce(stage_id, '00000000-0000-0000-0000-000000000000'::uuid), competitor_key
    );
    create unique index development_race_results_rank_unique_idx on public.development_race_results (
      race_edition_id, result_scope, coalesce(stage_id, '00000000-0000-0000-0000-000000000000'::uuid), rank
    );
  `);
  await db.exec(originalProgression);
  for (const name of ['get_youth_rating_progress_factor', 'get_development_podium_rating_factor']) {
    await db.exec(sqlFunction(recalibration, name));
  }
  for (const name of ['get_rider_potential_stat_cap', 'get_youth_training_next_raw_rating']) {
    await db.exec(sqlFunction(potentialCaps, name));
  }

  const historicalRider = await academyRider();
  const historicalTour = await edition('mixed', 'stage_race');
  const historicalStage = await stage(historicalTour, 1, 'mountain');
  await result(historicalTour, historicalStage, 1, historicalRider);
  assert.deepEqual(await awards(historicalRider), [], 'The old rule did not award stage progression');
  await result(historicalTour, null, 1, historicalRider);
  const historicalAwards = await awards(historicalRider);
  const historicalRatings = await ratings(historicalRider);
  assert.equal(historicalAwards[0].projected_rating_changes.endurance, 1);
  assert.ok(historicalAwards[0].projected_rating_changes.mountain > 0);

  const originalClassic = await edition('cobbles', 'one_day');
  const originalClassicRider = await academyRider();
  await result(originalClassic, null, 1, originalClassicRider);
  const originalClassicAward = (await awards(originalClassicRider))[0];

  await db.exec(stageReward);
  assert.deepEqual(await awards(historicalRider), historicalAwards.map(row => ({ ...row, stage_number: null })));
  assert.deepEqual(await ratings(historicalRider), historicalRatings, 'No retroactive rating rewrite');

  const tour = await edition('mixed', 'stage_race');
  const mountain = await stage(tour, 1, 'mountain');
  const timeTrial = await stage(tour, 2, 'time_trial');
  const sprint = await stage(tour, 3, 'sprint');
  const winner = await academyRider();
  const second = await academyRider();
  const third = await academyRider();
  const initialSecond = await ratings(second);
  const initialThird = await ratings(third);
  const firstWin = await assertStagePodium(tour, mountain, winner, 1, 'mountain', 'mountain', 'mountain', 0.248);
  await result(tour, mountain, 2, second);
  await result(tour, mountain, 3, third);
  assert.deepEqual(await ratings(second), initialSecond);
  assert.deepEqual(await ratings(third), initialThird);
  assert.deepEqual(await awards(second), []);
  assert.deepEqual(await awards(third), []);

  await db.query('delete from public.development_race_results where id=$1', [firstWin.resultId]);
  await result(tour, mountain, 1, winner);
  assert.deepEqual(await ratings(winner), firstWin.after, 'A replayed result cannot pay its reward twice');
  assert.equal((await awards(winner)).length, 1);

  await assertStagePodium(tour, timeTrial, winner, 2, 'time_trial', 'timeTrial', 'time_trial', 0.248);
  await result(tour, sprint, 1, null);
  assert.equal((await query(
    'select count(*)::int as n from public.development_race_podium_progression where race_edition_id=$1 and stage_number=3',
    [tour],
  ))[0].n, 0, 'Virtual winners cannot receive a rating progression');
  await result(tour, null, 1, winner);
  await result(tour, null, 2, second);
  await result(tour, null, 3, third);
  const afterGeneral = await awards(winner);
  assert.deepEqual(afterGeneral.map(row => row.stage_number).sort(), [1, 2, null]);
  const general = afterGeneral.find(row => row.stage_number === null);
  assert.deepEqual(general.projected_rating_changes, historicalAwards[0].projected_rating_changes, 'The existing general podium still includes secondary stats');
  assert.equal((await awards(second))[0].projected_rating_changes.endurance, 0.6);
  assert.equal((await awards(third))[0].projected_rating_changes.endurance, 0.352);

  const classic = await edition('cobbles', 'one_day');
  const classicRider = await academyRider();
  await result(classic, await stage(classic, 1, 'cobbles'), 1, classicRider);
  assert.deepEqual(await awards(classicRider), [], 'A one-day stage row does not award a second bonus');
  const newClassicResult = await result(classic, null, 1, classicRider);
  const [newClassicAward] = await awards(classicRider);
  assert.equal(newClassicAward.stage_number, null);
  assert.deepEqual(newClassicAward.projected_rating_changes, originalClassicAward.projected_rating_changes);
  const classicRatings = await ratings(classicRider);
  await db.query('delete from public.development_race_results where id=$1', [newClassicResult]);
  await result(classic, null, 1, classicRider);
  assert.deepEqual(await ratings(classicRider), classicRatings, 'Final podium awards also remain idempotent');

  const malformed = await academyRider();
  const anotherTour = await edition('hilly', 'stage_race');
  await result(anotherTour, mountain, 1, malformed);
  assert.deepEqual(await awards(malformed), [], 'The referenced stage must belong to the same tour');

  const strongerRider = await academyRider(8, 4);
  const strongerStage = await stage(tour, 4, 'sprint');
  const [{ gain }] = await query(
    'select (round(0.25 * public.get_development_podium_rating_factor(66) / 8, 3) * 8)::float8 as gain',
  );
  assert.ok(gain > 0 && gain < 0.248);
  await assertStagePodium(tour, strongerStage, strongerRider, 4, 'sprint', 'sprint', 'sprint', gain);

  const nearCap = await academyRider(1, 4.49);
  const nearCapStage = await stage(tour, 5, 'hilly');
  await assertStagePodium(tour, nearCapStage, nearCap, 5, 'hilly', 'hills', 'hills', 0.08);
  assert.equal((await ratings(nearCap)).hills, 4.5, 'A 0.5-star rider caps at 70 projected');

  const aboveCap = await academyRider(1, 4.75);
  const aboveCapStage = await stage(tour, 6, 'cobbles');
  const aboveCapRatings = await ratings(aboveCap);
  await result(tour, aboveCapStage, 1, aboveCap);
  assert.deepEqual(await ratings(aboveCap), aboveCapRatings, 'A legacy rating above talent cap cannot grow or be reduced');
  assert.ok((await awards(aboveCap)).every(row => row.projected_rating_changes.cobbles === undefined));

  const historicalFourth = await academyRider();
  const historicalFourthEdition = await edition('mountain', 'one_day');
  const historicalFourthResult = await result(historicalFourthEdition, null, 4, historicalFourth);
  await query("update public.development_race_editions set status='completed' where id=$1", [historicalFourthEdition]);
  const historicalBeforeTopTen = await ratings(historicalFourth);
  await db.exec(topTenReward);
  assert.deepEqual(await awards(historicalFourth), [], 'No historical retroactive grants on migration');
  await query('delete from public.development_race_results where id=$1', [historicalFourthResult]);
  await result(historicalFourthEdition, null, 4, historicalFourth);
  assert.deepEqual(await ratings(historicalFourth), historicalBeforeTopTen, 'A replayed completed edition does not pay retroactively');

  const rankings = await edition('mountain', 'one_day');
  const tiers = [[4, 0.20], [5, 0.16], [6, 0.12], [7, 0.12], [8, 0.08], [9, 0.08], [10, 0.08]];
  for (const [rank, gain] of tiers) {
    const rider = await academyRider();
    const before = await ratings(rider);
    const resultId = await result(rankings, null, rank, rider);
    const [reward] = await awards(rider);
    const after = await ratings(rider);
    assert.deepEqual(reward.projected_rating_changes, { mountain: gain });
    assert.equal(reward.final_rank, rank);
    assert.deepEqual(after, { ...before, mountain: Math.round((before.mountain + gain / 8) * 1000) / 1000 });
    await query('delete from public.development_race_results where id=$1', [resultId]);
    await result(rankings, null, rank, rider);
    assert.deepEqual(await ratings(rider), after, 'Reinserting the same top-10 result cannot pay twice');
  }
  const outside = await academyRider();
  await result(rankings, null, 11, outside);
  await result(rankings, null, 1, null);
  assert.deepEqual(await awards(outside), []);
  const podiumRider = await academyRider();
  await result(rankings, null, 2, podiumRider);
  const [podiumReward] = await awards(podiumRider);
  assert.equal(podiumReward.projected_rating_changes.mountain, 0.6);
  assert.ok(podiumReward.projected_rating_changes.recovery > 0);

  const secondTour = await edition('mixed', 'stage_race');
  const secondTourStage = await stage(secondTour, 1, 'sprint');
  const stageFourth = await academyRider();
  await result(secondTour, secondTourStage, 4, stageFourth);
  assert.deepEqual(await awards(stageFourth), [], 'Stage places do not create another set of top-10 bonuses');
  const stageWinner = await academyRider();
  await assertStagePodium(secondTour, secondTourStage, stageWinner, 1, 'sprint', 'sprint', 'sprint', 0.248);
  await result(secondTour, null, 8, stageFourth);
  assert.deepEqual((await awards(stageFourth))[0].projected_rating_changes, { endurance: 0.08 });

  const seasonalRider = await academyRider();
  for (let index = 0; index < 12; index += 1) {
    const race = await edition(index % 2 ? 'mountain' : 'hilly', 'one_day');
    await result(race, null, 4, seasonalRider);
  }
  const seasonalGain = rows => rows.reduce((gain, row) => gain + (row.projected_rating_changes[row.primary_rating_key] ?? 0), 0);
  const beforeNextSeason = await awards(seasonalRider);
  assert.ok(Math.abs(seasonalGain(beforeNextSeason) - 1.496) < 1e-9, 'The same season shares one allowance across stats and cannot overshoot after rounding');
  await result(await edition('hilly', 'one_day', nextSeason), null, 4, seasonalRider);
  assert.ok(Math.abs(seasonalGain(await awards(seasonalRider)) - 1.696) < 1e-9, 'A new season starts a fresh allowance');
  await result(await edition('cobbles', 'one_day'), null, 1, seasonalRider);
  assert.ok((await awards(seasonalRider)).some(row => row.final_rank === 1 && row.projected_rating_changes.cobbles === 1), 'Existing podium rewards are independent of the additional allowance');

  const developing = await academyRider(1, 4.491);
  await result(await edition('hilly', 'one_day'), null, 4, developing);
  assert.equal((await ratings(developing)).hills, 4.5, 'Top-10 progression respects the potential cap');
  assert.equal((await awards(developing))[0].projected_rating_changes.hills, 0.072);
  const alreadyCapped = await academyRider(1, 4.75);
  await result(await edition('hilly', 'one_day'), null, 4, alreadyCapped);
  assert.equal((await ratings(alreadyCapped)).hills, 4.75, 'The new reward never reduces a legacy note above the potential cap');

  // Results already published by the old rule stay unchanged on deployment.
  const pastStageResults = [];
  for (const status of ['planned', 'completed', 'cancelled']) {
    const race = await edition('mixed', 'stage_race');
    const stageId = await stage(race, 1, 'mountain');
    for (const rank of [2, 3]) {
      const rider = await academyRider();
      const resultId = await result(race, stageId, rank, rider);
      pastStageResults.push({ race, stageId, rank, rider, resultId, status, before: await ratings(rider) });
    }
    await query('update public.development_race_editions set status=$1 where id=$2', [status, race]);
  }
  const openingRace = await edition('mixed', 'stage_race');
  await query("update public.development_race_editions set slug='piccolo-giro-juniores' where id=$1", [openingRace]);
  const openingStage = await stage(openingRace, 1, 'sprint');
  const openingPodium = [];
  for (const rank of [1, 2, 3]) {
    const rider = await academyRider();
    await result(openingRace, openingStage, rank, rider);
    openingPodium.push({ rank, rider, before: await ratings(rider), priorAwards: await awards(rider) });
  }
  const openingSourceResults = await query('select * from public.development_race_results where race_edition_id=$1 order by rank', [openingRace]);
  const nextOpeningRace = await edition('mixed', 'stage_race', nextSeason);
  await query("update public.development_race_editions set slug='piccolo-giro-juniores' where id=$1", [nextOpeningRace]);
  const nextOpeningRider = await academyRider();
  await result(nextOpeningRace, await stage(nextOpeningRace, 1, 'mountain'), 2, nextOpeningRider);

  await db.exec(stagePodiumReward);
  for (const entry of pastStageResults) {
    assert.deepEqual(await ratings(entry.rider), entry.before, 'Deploying the stage podium rule does not retroactively grant old stage places');
    assert.deepEqual(await awards(entry.rider), []);
  }
  for (const entry of openingPodium) {
    assert.deepEqual(await ratings(entry.rider), entry.before);
    assert.deepEqual(await awards(entry.rider), entry.priorAwards);
  }

  const newTour = await edition('mixed', 'stage_race');
  const newMountain = await stage(newTour, 1, 'mountain');
  const nominal = [[1, 0.248], [2, 0.152], [3, 0.088]];
  for (const [rank, gain] of nominal) {
    const rider = await academyRider();
    const awarded = await assertStagePodium(newTour, newMountain, rider, 1, 'mountain', 'mountain', 'mountain', gain, rank);
    await query('update public.development_race_results set rank=rank where id=$1', [awarded.resultId]);
    assert.deepEqual(await ratings(rider), awarded.after, 'An unchanged result update cannot duplicate stage progression');
    await query('delete from public.development_race_results where id=$1', [awarded.resultId]);
    await result(newTour, newMountain, rank, rider);
    assert.deepEqual(await ratings(rider), awarded.after, 'Reinserting each podium place cannot pay its stage reward twice');
    assert.equal((await awards(rider)).length, 1);
  }
  for (const rank of [4, 5, 6, 7, 8, 9, 10, 11]) {
    const rider = await academyRider();
    const before = await ratings(rider);
    await result(newTour, newMountain, rank, rider);
    assert.deepEqual(await ratings(rider), before, 'Stage ranks outside the podium never get a progression');
    assert.deepEqual(await awards(rider), []);
  }

  for (const [rank, profile, ratingKey, dbKey, gain] of [
    [2, 'time_trial', 'timeTrial', 'time_trial', 0.152],
    [3, 'cobbles', 'cobbles', 'cobbles', 0.088],
    [2, 'hilly', 'hills', 'hills', 0.152],
    [3, 'sprint', 'sprint', 'sprint', 0.088],
  ]) {
    const rider = await academyRider();
    const race = await edition('mixed', 'stage_race');
    await assertStagePodium(race, await stage(race, 1, profile), rider, 1, profile, ratingKey, dbKey, gain, rank);
  }
  for (const [rank, nominalGain] of [[2, 0.15], [3, 0.0875]]) {
    const rider = await academyRider(8, 4);
    const race = await edition('mixed', 'stage_race');
    const [{ gain }] = await query(
      'select ((public.get_youth_training_next_raw_rating(4::numeric, $1::numeric * public.get_development_podium_rating_factor(66), 8) - 4) * 8)::float8 as gain',
      [nominalGain],
    );
    assert.ok(gain > 0 && gain < nominalGain, 'High ratings reduce both new stage-place rewards');
    await assertStagePodium(race, await stage(race, 1, 'sprint'), rider, 1, 'sprint', 'sprint', 'sprint', gain, rank);

    const capped = await academyRider(1, 4.499);
    const capRace = await edition('mixed', 'stage_race');
    await assertStagePodium(capRace, await stage(capRace, 1, 'hilly'), capped, 1, 'hilly', 'hills', 'hills', 0.008, rank);
    assert.equal((await ratings(capped)).hills, 4.5, 'Each stage-place reward respects the talent cap');
    const legacy = await academyRider(1, 4.75);
    const legacyBefore = await ratings(legacy);
    const legacyRace = await edition('mixed', 'stage_race');
    await result(legacyRace, await stage(legacyRace, 1, 'cobbles'), rank, legacy);
    assert.deepEqual(await ratings(legacy), legacyBefore, 'A stage-place reward cannot reduce a legacy note above talent cap');
    assert.ok((await awards(legacy)).every(row => Object.keys(row.projected_rating_changes).length === 0));
  }

  const cumulativeRider = await academyRider();
  const cumulativeTour = await edition('mixed', 'stage_race');
  for (const [rank, gain] of nominal) {
    const profile = rank === 1 ? 'mountain' : rank === 2 ? 'time_trial' : 'sprint';
    const key = rank === 2 ? 'timeTrial' : profile;
    const dbKey = rank === 2 ? 'time_trial' : profile;
    await assertStagePodium(cumulativeTour, await stage(cumulativeTour, rank, profile), cumulativeRider, rank, profile, key, dbKey, gain, rank);
  }
  await result(cumulativeTour, null, 2, cumulativeRider);
  const cumulativeAwards = await awards(cumulativeRider);
  assert.equal(cumulativeAwards.length, 4, 'Three separate stage places and the final general reward each count once');
  assert.deepEqual(cumulativeAwards.map(row => row.stage_number).sort(), [1, 2, 3, null]);
  assert.equal(cumulativeAwards.find(row => row.stage_number === null).projected_rating_changes.endurance, 0.6);
  assert.ok(cumulativeAwards.find(row => row.stage_number === null).projected_rating_changes.hills > 0, 'The general podium still grants its secondary stats');

  for (const entry of pastStageResults.filter(row => row.status !== 'planned')) {
    await query('delete from public.development_race_results where id=$1', [entry.resultId]);
    await result(entry.race, entry.stageId, entry.rank, entry.rider);
    assert.deepEqual(await ratings(entry.rider), entry.before, 'Replaying a closed historical result cannot activate a new stage award');
    assert.deepEqual(await awards(entry.rider), []);
  }
  const podiumClassic = await edition('cobbles', 'one_day');
  const classicStage = await stage(podiumClassic, 1, 'cobbles');
  for (const [rank] of nominal) {
    const rider = await academyRider();
    const before = await ratings(rider);
    await result(podiumClassic, classicStage, rank, rider);
    assert.deepEqual(await ratings(rider), before);
    assert.deepEqual(await awards(rider), [], 'A one-day race never grants a stage podium bonus');
    await result(podiumClassic, null, rank, rider);
    assert.equal((await awards(rider)).length, 1, 'The ordinary one-day general podium remains rewarded');
  }
  for (const [rank] of nominal) {
    const virtualRace = await edition('mixed', 'stage_race');
    await result(virtualRace, await stage(virtualRace, 1, 'mountain'), rank, null);
    assert.equal((await query('select count(*)::integer as n from public.development_race_podium_progression where race_edition_id=$1', [virtualRace]))[0].n, 0);
  }
  const invalidStageRider = await academyRider();
  const invalidStageTour = await edition('mixed', 'stage_race');
  await result(invalidStageTour, newMountain, 2, invalidStageRider);
  assert.deepEqual(await awards(invalidStageRider), [], 'A new stage-place reward still validates stage ownership');

  // A separately reviewed, narrow catch-up credits only the active Piccolo
  // Giro opening podium. Replays never rewrite or reinsert sporting results.
  await db.exec(openingStageCatchup);
  for (const entry of openingPodium) {
    const changes = await awards(entry.rider);
    if (entry.rank === 1) {
      assert.deepEqual(await ratings(entry.rider), entry.before, 'Catch-up preserves an already paid opening-stage winner');
      assert.deepEqual(changes, entry.priorAwards);
    } else {
      const gain = entry.rank === 2 ? 0.152 : 0.088;
      assert.deepEqual(await ratings(entry.rider), { ...entry.before, sprint: Math.round((entry.before.sprint + gain / 8) * 1000) / 1000 });
      assert.equal(changes.length, 1);
      assert.equal(changes[0].stage_number, 1);
      assert.equal(changes[0].final_rank, entry.rank);
      assert.deepEqual(changes[0].projected_rating_changes, { sprint: gain });
    }
  }
  const paidOpening = await Promise.all(openingPodium.map(async entry => ({
    rider: entry.rider, ratings: await ratings(entry.rider), awards: await awards(entry.rider),
  })));
  await db.exec(openingStageCatchup);
  for (const entry of paidOpening) {
    assert.deepEqual(await ratings(entry.rider), entry.ratings, 'The opening-stage catch-up is idempotent');
    assert.deepEqual(await awards(entry.rider), entry.awards);
  }
  assert.deepEqual(await query('select * from public.development_race_results where race_edition_id=$1 order by rank', [openingRace]), openingSourceResults, 'Catch-up must preserve original result IDs and sporting data');
  for (const entry of pastStageResults) {
    assert.deepEqual(await ratings(entry.rider), entry.before, 'Narrow catch-up never rewards another historical tour');
    assert.deepEqual(await awards(entry.rider), []);
  }
  assert.deepEqual(await awards(nextOpeningRider), [], 'The next season Piccolo Giro is outside the catch-up');
  console.log('Junior final top-10, stage podium, potential caps, retry safety and targeted opening-stage catch-up passed in isolated PGlite.');
} catch (error) {
  console.error(error.message);
  if (error.where) console.error(error.where);
  process.exitCode = 1;
} finally {
  await db.close();
}
