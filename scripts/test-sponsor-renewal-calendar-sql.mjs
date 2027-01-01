// Run against an isolated PGlite database only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const { PGlite } = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : "@electric-sql/pglite");
const db = new PGlite();
const sql = name => readFileSync(new URL("../supabase/migrations/" + name + ".sql", import.meta.url), "utf8");
const dayCount = sql("20261206120100_prepare_35_day_season_clock")
  .match(/create function private\.game_season_day_count\(p_game_year integer\)[\s\S]*?\$\$;/)[0];
const migration = sql("20270101125000_align_sponsor_renewal_calendar");
const days = async () => (await db.query(`
  select s.game_year, d.day_number
  from public.season_events e join public.season_days d on d.id=e.season_day_id
  join public.seasons s on s.id=d.season_id
  where e.event_type='sponsor_renewal' order by 1
`)).rows.map(r => [r.game_year,r.day_number]);
try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema private;
    ${dayCount}
    create table public.seasons (id uuid primary key default gen_random_uuid(),game_year integer,status text);
    create table public.season_days (id uuid primary key default gen_random_uuid(),season_id uuid, day_number smallint, unique(season_id,day_number));
    create table public.season_events (id uuid primary key default gen_random_uuid(),season_day_id uuid, event_type text,unique(season_day_id,event_type));
    insert into public.seasons(game_year,status) values (6,'completed'), (7,'active'), (8,'planned'), (9,'planned');
    insert into public.season_days(season_id,day_number)
    select s.id,d from public.seasons s cross join lateral generate_series(1,private.game_season_day_count(s.game_year)) d;
    insert into public.season_events(season_day_id,event_type)
    select d.id,'sponsor_renewal' from public.season_days d join public.seasons s on s.id=d.season_id where day_number=21 and game_year<=8;
  `);
  await db.exec(migration);
  assert.deepEqual(await days(),[[6,21],[7,28],[8,28]]);
  await db.exec(`
    insert into public.season_events(season_day_id,event_type)
    select d.id,kind from public.season_days d join public.seasons s on s.id=d.season_id
    cross join unnest(array['other','sponsor_renewal']) kind where day_number=21 and game_year=9;
    update public.season_events set season_day_id=(select d.id from public.season_days d
      join public.seasons s on s.id=d.season_id where day_number=21 and game_year=7)
    where event_type='sponsor_renewal' and season_day_id in
      (select d.id from public.season_days d join public.seasons s on s.id=d.season_id where game_year=7);
  `);
  await db.exec(migration);
  assert.deepEqual(await days(),[[6,21],[7,28],[8,28],[9,28]]);
  assert.equal((await db.query("select day_number from public.season_events e join public.season_days d on d.id=e.season_day_id where event_type='other'")).rows[0].day_number,21);
  console.log("Sponsor markers OK · S6–S9, backfill, insert, update, reapply, unrelated event");
} finally {
  await db.close();
}
