// Isolated PostgreSQL only. No credentials, URL or production connection.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';

const modulePath = process.argv[2] ?? 'C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js';
if (!isAbsolute(modulePath) || !modulePath.replaceAll('\\', '/').endsWith('/@electric-sql/pglite/dist/index.js')) {
  throw new Error('Pass the absolute path to a local PGlite module.');
}
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const readMigration = name => readFileSync(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8');
const migration = readMigration('20261204170000_schedule_rider_favorite_races_refresh.sql');
const id = value => `00000000-0000-4000-8000-${String(value).padStart(12, '0')}`;
const seasons = { previous: id(1), current: id(2), future: id(3) };
const country = id(4);
const stats = ['mountain', 'hills', 'flat', 'time_trial', 'cobbles', 'sprint', 'acceleration', 'endurance', 'resistance', 'prologue'];
const rows = async (sql, args = []) => (await db.query(sql, args)).rows;
const scalar = async (sql, args = []) => Object.values((await rows(sql, args))[0])[0];
const snapshot = () => rows('select * from public.rider_favorite_races order by season_id, rider_id, preference_rank');
const refresh = size => size === undefined
  ? scalar('select public.refresh_pending_rider_favorite_races()')
  : scalar('select public.refresh_pending_rider_favorite_races($1)', [size]);
let checks = 0;
const check = (actual, expected, label) => { assert.deepEqual(actual, expected, label); checks++; };

try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema cron;
    create table cron.job(jobid bigint generated always as identity primary key, jobname text unique, schedule text, command text);
    create function cron.schedule(text,text,text) returns bigint language plpgsql as $$
      declare v_id bigint;
      begin
        insert into cron.job(jobname,schedule,command) values($1,$2,$3)
        on conflict(jobname) do update set schedule=excluded.schedule,command=excluded.command
        returning jobid into v_id;
        return v_id;
      end;
    $$;
    create table public.seasons(id uuid primary key, game_year integer not null, status text not null);
    create table public.countries(id uuid primary key,name text,iso_alpha2 text,continent_code text);
    create table public.riders(id uuid primary key,country_id uuid,status text);
    create table public.rider_season_ratings(rider_id uuid,season_id uuid,${stats.map(key => `${key} integer`).join(',')},primary key(season_id,rider_id));
    create table public.races(id uuid primary key,slug text,country_id uuid,status text,competition_type text);
    create table public.race_categories(id uuid primary key,code text);
    create table public.race_editions(id uuid primary key,race_id uuid,season_id uuid,race_category_id uuid,host_country_id uuid,display_name text,status text);
    create table public.stages(id uuid primary key,race_edition_id uuid,profile_type text);
    create table public.race_rosters(id uuid primary key,rider_id uuid);
    create table public.race_results(id uuid primary key,race_roster_id uuid,race_edition_id uuid,final_rank integer,status text);
    create table public.country_adjacencies(country_id uuid,adjacent_country_id uuid);
  `);
  // Install the real scoring function and schema before fixtures exist, so the
  // historical migration's initial backfill is a no-op in this isolated DB.
  await db.exec(readMigration('20260919040000_add_rider_favorite_races.sql'));
  const algorithmBefore = await scalar("select pg_get_functiondef('public.refresh_due_rider_favorite_races(integer)'::regprocedure)");
  await db.exec(`
    insert into public.seasons values ('${seasons.previous}',5,'completed'),('${seasons.current}',6,'active'),('${seasons.future}',7,'planned');
    insert into public.countries values('${country}','France','FR','Europe');
    insert into public.race_categories values('${id(10)}','world');
    insert into public.races(id,slug,country_id,status,competition_type)
      select ('00000000-0000-4000-8000-' || lpad((100+n)::text,12,'0'))::uuid,'race-'||n,'${country}','active','standard'
      from generate_series(1,3) n;
    insert into public.race_editions(id,race_id,season_id,race_category_id,host_country_id,display_name,status)
      select ('00000000-0000-4000-8000-' || lpad((200+n)::text,12,'0'))::uuid,
        ('00000000-0000-4000-8000-' || lpad((100+n)::text,12,'0'))::uuid,
        '${seasons.current}','${id(10)}','${country}','Race '||n,'scheduled'
      from generate_series(1,3) n;
    insert into public.stages
      select ('00000000-0000-4000-8000-' || lpad((300+n)::text,12,'0'))::uuid,
        ('00000000-0000-4000-8000-' || lpad((200+n)::text,12,'0'))::uuid,
        case n when 1 then 'mountain' when 2 then 'hilly' else 'flat' end
      from generate_series(1,3) n;
    insert into public.riders
      select ('00000000-0000-4000-8000-' || lpad((1000+n)::text,12,'0'))::uuid,
        '${country}',case when n=601 then 'retired' when n%2=0 then 'free_agent' else 'active' end
      from generate_series(1,601) n;
    insert into public.rider_season_ratings
      select id,'${seasons.current}',${stats.map(() => '70').join(',')} from public.riders;
    -- One previous-season snapshot and an already chosen current-season row
    -- must survive every worker call byte-for-byte, even if a snapshot is partial.
    insert into public.rider_favorite_races (
      season_id,rider_id,race_id,preference_rank,race_name,race_slug,country_name,country_code,
      category_code,dominant_profile,geography_code,history_seasons,history_podiums,history_victories,calculated_at
    ) values
      ('${seasons.previous}','${id(1001)}','${id(101)}',1,'S5 unchanged','race-1','France','FR','world','mountain','home',3,2,1,'2001-01-01Z'),
      ('${seasons.current}','${id(1001)}','${id(102)}',1,'S6 unchanged','race-2','France','FR','world','hilly','home',4,3,2,'2002-01-01Z');
    select cron.schedule('rider-favorite-races-refresh','old schedule','old command');
    select cron.schedule('unrelated-job','0 0 * * *','select 42');
  `);

  const beforeMigration = await snapshot();
  await db.exec(migration);
  check(await snapshot(), beforeMigration, 'Installing the scheduler does not execute a backfill or change any preference');
  check(await scalar("select pg_get_functiondef('public.refresh_due_rider_favorite_races(integer)'::regprocedure)"), algorithmBefore,
    'The existing scoring algorithm is unchanged');
  const job = (await rows("select * from cron.job where jobname='rider-favorite-races-refresh'"))[0];
  check(job.schedule, '1-59/2 * * * *', 'The retry runs every two minutes outside the regular rollover minute');
  check(job.command, "set statement_timeout = '8s'; set lock_timeout = '500ms'; select public.refresh_pending_rider_favorite_races(500);",
    'The scheduled command sets real session timeouts before the small batch');
  await db.exec(migration);
  check(await scalar("select count(*)::integer from cron.job where jobname='rider-favorite-races-refresh'"), 1,
    'Reinstalling updates the named job instead of duplicating it');
  check((await rows("select schedule,command from cron.job where jobname='unrelated-job'"))[0],
    { schedule: '0 0 * * *', command: 'select 42' }, 'Other background jobs are untouched');

  check(await refresh(5000), 1500, 'An oversized request processes at most 500 riders, three preferences each');
  check(await scalar(`select count(distinct rider_id)::integer from public.rider_favorite_races where season_id='${seasons.current}'`), 501,
    'Only the batch plus the previously initialised rider is visible');
  check(await refresh(), 297, 'The next default-sized batch finishes the remaining 99 riders');
  check(await scalar(`select count(distinct rider_id)::integer from public.rider_favorite_races where season_id='${seasons.current}'`), 600,
    'All active and free-agent riders are initialised');
  check(await scalar(`select count(*)::integer from public.rider_favorite_races where rider_id='${id(1601)}'`), 0,
    'Retired riders are ignored');
  check(await rows(`select * from public.rider_favorite_races where rider_id='${id(1001)}' order by season_id,preference_rank`),
    beforeMigration, 'Both historical and existing current-season preferences remain identical');
  const afterCatchup = await snapshot();
  check(await refresh(), 0, 'A completed refresh becomes a no-op');
  check(await snapshot(), afterCatchup, 'Retries preserve every stored preference and timestamp');

  for (const [size, label] of [[0, 'zero'], [-10, 'negative']]) {
    await db.exec(`delete from public.rider_favorite_races where season_id='${seasons.current}' and rider_id in ('${id(1599)}','${id(1600)}');`);
    check(await refresh(size), 3, `${label} batch size is clamped to one rider`);
    check(await refresh(null), 3, 'A null batch size uses the bounded default to finish the other rider');
  }

  check(await scalar("select has_function_privilege('service_role','public.refresh_pending_rider_favorite_races(integer)','execute')"), true,
    'The service role can initialise missing preferences');
  for (const role of ['anon', 'authenticated']) {
    check(await scalar(`select has_function_privilege('${role}','public.refresh_pending_rider_favorite_races(integer)','execute')`), false,
      `${role} cannot run the background refresh`);
  }

  // Replace only the isolated test implementation after the real-algorithm
  // checks: a call now proves whether the lightweight guard delegates work.
  await db.exec(`create or replace function public.refresh_due_rider_favorite_races(p_batch_size integer default 5000)
    returns integer language plpgsql as $$begin raise exception 'test: underlying refresh invoked'; end;$$;`);
  check(await refresh(), 0, 'With no pending rider, the heavy underlying function is not called');
  await db.exec(`update public.seasons set status='completed' where id='${seasons.current}';`);
  check(await refresh(), 0, 'With no active season, the worker returns immediately');
  await db.exec(`update public.seasons set status='active' where id='${seasons.current}';
    delete from public.rider_favorite_races where season_id='${seasons.current}' and rider_id='${id(1600)}';`);
  await assert.rejects(() => refresh(), /test: underlying refresh invoked/);
  checks++;

  console.log(`Rider favourite race refresh: ${checks} isolated PostgreSQL checks passed.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await db.close();
}
