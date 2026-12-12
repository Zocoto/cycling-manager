import assert from 'node:assert/strict';

export async function verifyGlobalChatQuizVariety({
  db, rows, scalar, equal, withRole, post, publicState, roundPacks, runFixture, setScheduleTime,
  account, seasonId,
}) {
  const raceWinner = account(4, 4);
  const awardWinner = account(4, 7);
  const raceName = 'Boucle des Vallées';
  const awardTitle = 'Coureur de l’année';
  const privateRows = () => rows('select * from private.global_chat_quiz_rounds order by starts_at');
  const prepare = () => withRole('service_role', null, () => scalar('select public.prepare_global_chat_quiz_round()'));
  const complete = (id, path) => withRole('service_role', null, () => scalar(
    'select public.complete_global_chat_quiz_portrait($1, $2)', [id, path],
  ));
  const history = () => withRole('authenticated', 1, () => rows('select * from public.get_global_chat_quiz_history_v2()'));
  const clearRounds = () => db.exec('delete from public.global_chat_quiz_events; delete from private.global_chat_quiz_rounds;');

  await db.exec(`
    create table public.race_categories (id uuid primary key, code text not null);
    create table public.races (
      id uuid primary key, slug text not null, name text not null, race_format text not null,
      is_grand_tour boolean not null, is_monument boolean not null, competition_type text not null
    );
    create table public.race_editions (
      id uuid primary key, race_id uuid not null, season_id uuid not null, race_category_id uuid not null,
      display_name text not null, status text not null
    );
    create table public.stages (id uuid primary key, race_edition_id uuid not null, stage_type text not null);
    create table public.race_rosters (id uuid primary key, rider_id uuid not null);
    create table public.race_results (
      id uuid primary key, race_edition_id uuid not null, race_roster_id uuid not null,
      status text not null, final_rank smallint, created_at timestamptz not null default now()
    );
    create table public.season_awards (
      id uuid primary key, season_id uuid not null, title text not null, recipient_type text not null,
      rider_id uuid, recipient_name text not null
    );
  `);
  await db.query(`insert into public.riders values ($1, 'Lucie', 'D’Or', 'retired', null, null)`, [awardWinner]);
  await db.query(`
    insert into public.rider_season_ratings
    select rider_id, $1, age + 1 from public.rider_season_ratings where season_id = $2
  `, [seasonId(7), seasonId(6)]);
  await db.query('insert into public.race_categories values ($1, $2)', [account(7, 1), 'elite']);
  await db.query("insert into public.races values ($1, 'boucle-vallees', $2, 'stage_race', true, false, 'standard')", [account(7, 2), raceName]);
  await db.query("insert into public.race_editions values ($1, $2, $3, $4, $5, 'completed')", [account(7, 3), account(7, 2), seasonId(4), account(7, 1), raceName]);
  await db.query("insert into public.stages values ($1, $2, 'road')", [account(7, 4), account(7, 3)]);
  await db.query('insert into public.race_rosters values ($1, $2), ($3, $4)', [account(7, 5), raceWinner, account(7, 6), awardWinner]);
  await db.query("insert into public.race_results (id, race_edition_id, race_roster_id, status, final_rank) values ($1, $2, $3, 'classified', 1), ($4, $2, $5, 'classified', 2)", [account(7, 7), account(7, 3), account(7, 5), account(7, 8), account(7, 6)]);
  await db.query("insert into public.season_awards values ($1, $2, $3, 'rider', $4, 'Lucie D’Or')", [account(7, 9), seasonId(5), awardTitle, awardWinner]);

  const publishedBefore = await rows('select to_jsonb(event) as event from public.global_chat_quiz_events event');
  const preparedBefore = await rows('select to_jsonb(round) as round from private.global_chat_quiz_rounds round');
  const clockBefore = await scalar("select pg_get_functiondef('public.prepare_global_chat_quiz_round(date)'::regprocedure)");
  await db.exec(clockBefore.replaceAll('private.quiz_fixture_scheduling_clock()', 'clock_timestamp()'));
  await runFixture('../supabase/migrations/20261212103000_expand_global_chat_quiz_questions.sql');
  equal(await rows("select to_jsonb(event) - array['question_kind','question_subject','question_season'] as event from public.global_chat_quiz_events event"),
    publishedBefore, 'the additive migration preserves existing published portrait rows');
  equal(await rows("select to_jsonb(round) - array['question_kind','question_subject','question_season','question_key'] as round from private.global_chat_quiz_rounds round"),
    preparedBefore, 'the additive migration preserves every existing prepared round field');
  const [legacy] = await history();
  equal([legacy.question_kind, legacy.question_subject, legacy.question_season], ['portrait', null, null], 'v2 history recognizes an existing portrait');
  equal(legacy.portrait_path, `${legacy.id}.webp`, 'v2 history preserves the legacy portrait link');
  equal((await publicState()).id, legacy.id, 'the legacy get-current RPC still resolves the published round');
  equal(await scalar('select extended_questions_enabled from private.global_chat_quiz_settings'), false, 'new kinds stay off until the web client is deployed');

  // Only the isolated scheduling RPC uses the fixture clock; scoring and
  // publication still exercise their real clocks and original state machines.
  await setScheduleTime('04:00');
  const newDefinition = await scalar("select pg_get_functiondef('public.prepare_global_chat_quiz_round(date)'::regprocedure)");
  await db.exec(newDefinition.replaceAll('clock_timestamp()', 'private.quiz_fixture_scheduling_clock()'));
  await clearRounds();
  await prepare();
  const legacySchedule = await privateRows();
  equal(legacySchedule.map(round => [round.daily_slot, round.question_kind]),
    [[1, 'portrait'], [2, 'portrait'], [3, 'portrait']], 'disabled extended settings preserve the three familiar windows');

  await runFixture('../supabase/migrations/20261212103100_enable_extended_global_chat_quiz.sql');
  equal(await scalar('select extended_questions_enabled from private.global_chat_quiz_settings'), true, 'activation enables extended questions');
  equal(await rows("select schedule from cron.fixture_jobs where name = 'global-chat-quiz-tick'"),
    [{ schedule: '0,15,30,45 8-21 * * *' }], 'the quarter-hour tick covers the new morning window in summer and winter');
  await prepare();
  equal((await privateRows()).filter(round => round.daily_slot !== 4), legacySchedule,
    'activating the morning slot keeps already scheduled portraits unchanged');
  await clearRounds();
  await setScheduleTime('11:31');
  await prepare();
  equal((await privateRows()).map(round => round.daily_slot), [1, 2, 3], 'a late catch-up cannot backfill the morning round into a later window');

  await clearRounds();
  await setScheduleTime('04:00');
  const firstPreparation = await prepare();
  const scheduled = await rows(`
    select *, extract(epoch from ends_at - starts_at)::integer as duration,
      extract(minute from starts_at at time zone 'Europe/Paris')::integer as minute,
      (starts_at at time zone 'Europe/Paris')::time::text as local_start,
      (ends_at at time zone 'Europe/Paris')::time::text as local_end,
      coalesce(lag(ends_at) over (order by starts_at) <= starts_at, true) as separated
    from private.global_chat_quiz_rounds order by starts_at
  `);
  equal(scheduled.map(round => round.daily_slot), [4, 1, 2, 3], 'the morning round is slot four, preserving existing slot numbering');
  const windows = [['10:00:00', '12:00:00'], ['12:00:00', '15:00:00'], ['15:00:00', '18:00:00'], ['18:00:00', '22:00:00']];
  equal(scheduled.every((round, index) => round.separated && round.duration === 1800 && round.minute % 15 === 0 &&
    round.local_start >= windows[index][0] && round.local_end <= windows[index][1]), true, 'all four quarter-hour-aligned rounds fit their Paris windows without overlap');
  equal(scheduled.map(round => round.question_kind).sort(), ['award_winner', 'portrait', 'portrait', 'race_winner'], 'a full day includes the three question kinds');
  equal(new Set(scheduled.map(round => round.rider_id)).size, 4, 'a rider is never asked about twice on the same day when enough content exists');
  equal(await scalar('select count(*)::integer from public.global_chat_quiz_events'), 0, 'preparation exposes no future question');

  const [race] = scheduled.filter(round => round.question_kind === 'race_winner');
  const [award] = scheduled.filter(round => round.question_kind === 'award_winner');
  equal([race.question_subject, race.question_season, race.rider_id], [raceName, 4, raceWinner], 'race question uses the real classified race winner');
  equal([award.question_subject, award.question_season, award.rider_id], [awardTitle, 5, awardWinner], 'award question uses the real recorded recipient');

  const portraits = scheduled.filter(round => round.question_kind === 'portrait');
  equal(firstPreparation.id, portraits[0].id, 'text rounds are skipped by the portrait preparation RPC');
  for (const textRound of [race, award]) {
    const path = `${textRound.id}.webp`;
    await db.query("insert into storage.objects values ('global-chat-quiz-portraits', $1)", [path]);
    equal(await complete(textRound.id, path), false, 'a text round cannot finalize any uploaded portrait, even if its key exists');
  }
  for (const portrait of portraits) {
    const path = `${portrait.id}.webp`;
    equal((await prepare()).id, portrait.id, 'preparation retries advance only through portraits');
    await db.query("insert into storage.objects values ('global-chat-quiz-portraits', $1)", [path]);
    equal(await complete(portrait.id, path), true, 'existing portrait upload completion still works');
  }
  equal(await prepare(), null, 'ready portrait jobs and text rounds create no more upload work');
  equal((await privateRows()).map(round => round.id), scheduled.map(round => round.id), 'the four daily rows are stable across retries');

  async function publish(id) {
    await db.query(`update private.global_chat_quiz_rounds
      set starts_at = now() - interval '1 minute', ends_at = now() + interval '29 minutes' where id = $1`, [id]);
    await db.exec('select public.process_global_chat_quiz()');
    return publicState();
  }
  async function approveOnly(collectionYear) {
    await db.query(`update public.cyclo_stickers_editions set configuration = jsonb_build_object(
      'enabled', true, 'publicApproved', collection_season_id = $1)`, [seasonId(collectionYear)]);
  }
  for (const [index, round] of [race, award].entries()) {
    await approveOnly(7);
    const open = await publish(round.id);
    equal([open.id, open.status, open.questionKind, open.questionSubject, open.questionSeason, open.portraitPath],
      [round.id, 'open', round.question_kind, round.question_subject, round.question_season, null], 'text question publishes without waiting for a portrait');
    equal([open.answerName, open.answerRiderId, open.winningMessageId], [null, null, null], 'current RPC does not reveal the answer early');
    const [historyRound] = await history();
    equal([historyRound.question_kind, historyRound.answer_name, historyRound.answer_rider_id],
      [round.question_kind, null, null], 'v2 history keeps open text answers private');
    const realtime = await withRole('authenticated', 1, () => rows(
      'select answer_name, answer_rider_id, portrait_path from public.global_chat_quiz_events where id = $1', [round.id],
    ));
    equal(realtime, [{ answer_name: null, answer_rider_id: null, portrait_path: null }], 'the Realtime table leaks no open answer');
    await approveOnly(5 + index);
    await post(45 + index * 3, round.question_subject);
    await db.query(`update public.global_chat_messages
      set created_at = now() - interval '1 minute' where sporting_director_id = $1`, [account(1, 60)]);
    await post(60, round.answer_name);
    equal(await roundPacks(round.id), [], 'wrong answers and bot answers do not pay');
    const winningMessage = await post(46 + index * 3, round.answer_name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toUpperCase());
    await post(47 + index * 3, round.answer_name);
    const won = await publicState();
    equal([won.status, won.answerName, won.answerRiderId, won.winningMessageId],
      ['won', round.answer_name, round.rider_id, winningMessage], 'first correct case/accent-insensitive guess wins and reveals the name');
    equal((await roundPacks(round.id)).map(pack => [pack.sporting_director_id, pack.collection_season_id, pack.opened_at]),
      [[account(1, 46 + index * 3), seasonId(5 + index), null]], 'new formats pay one eligible S4/S5 booster, never the second guess');
  }

  await approveOnly(7);
  const openPortrait = await publish(portraits[0].id);
  equal([openPortrait.status, openPortrait.questionKind, openPortrait.portraitPath, openPortrait.answerName, openPortrait.answerRiderId],
    ['open', 'portrait', `${portraits[0].id}.webp`, null, null], 'old portrait rounds still publish and withhold the answer');
  await assert.rejects(() => withRole('anon', null, () => rows('select * from public.get_global_chat_quiz_history_v2()')), /permission denied/);
}
