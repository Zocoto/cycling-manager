import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const modulePath = process.env.FEDERATION_WORKSHOP_PGLITE_MODULE ??
  "C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js";
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const sql = (name) => readFileSync(`supabase/migrations/${name}.sql`, "utf8").replace(/\r\n/g, "\n");
const definition = (migration, name) => {
  const script = sql(migration);
  const start = script.indexOf(`create or replace function private.${name}(`);
  assert.ok(start >= 0, name);
  return script.slice(start, script.indexOf("\n$$;", start) + 4);
};
const calendar = "20261206121000_schedule_long_season_races";
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const run = async () => (await db.query("select private.reflow_long_season_standard_editions($1) as count", [id(8)])).rows[0].count;
const timing = async (n) => (await db.query(`
  select d.day_number,s.day_slot,s.departure_at,e.registration_closes_at,e.withdrawal_closes_at
  from public.stages s join public.race_editions e on e.id=s.race_edition_id
  join public.season_days d on d.id=s.season_day_id where e.race_id=$1 order by s.stage_number`, [id(n)])).rows;

try {
  await db.exec(`
    create schema private;
    create table seasons(id uuid primary key, game_year int, status text);
    create table season_days(id uuid primary key default gen_random_uuid(),season_id uuid,day_number int,calendar_date date);
    create table race_categories(id uuid primary key default gen_random_uuid(),code text);
    create table races(id uuid primary key, country_id uuid, slug text, competition_type text default 'standard',
      status text default 'active',is_grand_tour bool default false,race_format text default 'one_day');
    create table race_editions(id uuid primary key default gen_random_uuid(),race_id uuid,season_id uuid,
      race_category_id uuid,status text default 'registration_open',registration_closes_at timestamptz,
      withdrawal_closes_at timestamptz,wildcard_closes_at timestamptz,unique(race_id,season_id));
    create table national_federation_race_projects(id uuid primary key default gen_random_uuid(),race_id uuid,
      country_id uuid,activation_game_year int,status text,race_format text,start_day_number int,start_day_slot text,
      stage_blueprint jsonb);
    create table stages(id uuid primary key default gen_random_uuid(),race_edition_id uuid,stage_number int,
      season_day_id uuid,day_slot text,name text,stage_type text,profile_type text,distance_km numeric,
      departure_at timestamptz,status text default 'planned',
      constraint stages_day_slot_unique unique (race_edition_id,season_day_id,day_slot) deferrable);
    create table stage_results(stage_id uuid);
    create table official_stage_simulations(stage_id uuid);
    create function private.game_season_day_count(int) returns int language sql as $$select 35$$;
    ${definition("20260925153000_space_same_country_standard_races", "standard_race_country_overlap_allowed")}
    ${definition("20260914100000_rebuild_federation_race_workflow", "preserve_federation_race_stage_schedule")}
    create trigger preserve_federation_race_stage_schedule before insert or update on stages
      for each row execute function private.preserve_federation_race_stage_schedule();
    ${definition(calendar, "long_season_protected_days")}
    ${definition("20261210130000_schedule_monuments_outside_grand_tours", "long_season_elite_targets")}
    ${definition(calendar, "reflow_long_season_standard_editions")}
    insert into seasons values ('${id(8)}',8,'planned');
    insert into season_days(season_id,day_number,calendar_date)
      select '${id(8)}',i,date '2027-02-01'+i-1 from generate_series(1,35) i;
    insert into race_categories(code) values ('elite'),('national'),('regional');
    insert into races(id,country_id,slug,is_grand_tour,race_format) values
      ('${id(11)}','${id(1)}','corsa-delle-regioni',true,'stage_race'),
      ('${id(12)}','${id(1)}','federation-cobbles',false,'one_day'),
      ('${id(21)}','${id(2)}','federation-tour',false,'stage_race'),
      ('${id(22)}','${id(2)}','federation-retired',false,'stage_race'),
      ('${id(23)}','${id(2)}','misplaced',false,'one_day');
    insert into races(id,country_id,slug)
      select gen_random_uuid(),'${id(1)}','classic-'||i from generate_series(1,6) i;
    insert into race_editions(race_id,season_id,race_category_id,status)
      select r.id,'${id(8)}',cat.id,case when r.id='${id(22)}' then 'cancelled' else 'registration_open' end
      from races r join race_categories cat on cat.code=case when r.is_grand_tour then 'elite'
        when r.id='${id(12)}' then 'regional' else 'national' end;
    insert into national_federation_race_projects(race_id,country_id,activation_game_year,status,
        race_format,start_day_number,start_day_slot,stage_blueprint)
      select id,country_id,7,'active',race_format,case when id='${id(12)}' then 2 else 27 end,'late',
        case when id='${id(12)}' then '[{"name":"Pavés","profileType":"cobbles"}]'::jsonb
          else '[{"name":"A","profileType":"flat"},{"name":"B","profileType":"hills"}]'::jsonb end
      from races where slug like 'federation-%';
    insert into stages(race_edition_id,stage_number,season_day_id,day_slot,departure_at)
      select e.id,i,d.id,case when i=2 then 'late' else 'early' end,d.calendar_date+time '14:00'
      from race_editions e join races r on r.id=e.race_id
      cross join lateral generate_series(1,case when r.race_format='stage_race' then 2 else 1 end) i
      join season_days d on d.day_number=case when r.is_grand_tour then 2
        when r.id='${id(23)}' then 8 when r.slug like 'classic-%' then 10+right(r.slug,1)::integer else 27 end
      where e.status<>'cancelled';
    update race_editions e set registration_closes_at=s.departure_at-interval '8 hours',
      withdrawal_closes_at=s.departure_at-interval '8 hours' from stages s
      where e.id=s.race_edition_id and s.stage_number=1;
  `);
  const tour = await timing(21);
  const classic = await timing(12);
  assert.deepEqual(tour.map((s) => [s.day_number,s.day_slot]), [[27, "late"],[28, "early"]]);
  assert.equal(classic[0].day_number, 2);
  await db.exec(sql("20261225122500_keep_federation_race_dates_on_renewal"));
  assert.equal((await timing(23))[0].day_number, 8, "migration itself does not move races");
  assert.ok(await run() > 0, "protected day forces rescheduling");
  assert.notEqual((await timing(23))[0].day_number, 8);
  assert.deepEqual(await timing(21), tour, "renewal preserves stages and both entry deadlines");
  assert.deepEqual(await timing(12), classic, "permitted Grand Tour overlap is retained");
  assert.equal(await run(), 0, "no reflow on an already valid schedule");

  // A voting project has no race id, but its proposal already passed the
  // same-country exception. It must not move or block an anchored Grand Tour.
  await db.exec(`
    update national_federation_race_projects set race_id=null,status='voting',activation_game_year=8
      where race_id='${id(12)}';
    update race_editions set status='cancelled' where race_id='${id(12)}';
    insert into races(id,country_id,slug) values ('${id(24)}','${id(1)}','extra');
    insert into race_editions(race_id,season_id,race_category_id)
      select '${id(24)}','${id(8)}',id from race_categories where code='national';
    insert into stages(race_edition_id,stage_number,season_day_id,day_slot,departure_at)
      select e.id,1,d.id,'early',d.calendar_date+time '14:00'
      from race_editions e join season_days d on d.day_number=26 where e.race_id='${id(24)}';
  `);
  await run();
  assert.equal((await timing(11))[0].day_number, 2);
  assert.deepEqual(await timing(21), tour);
  await db.exec("update national_federation_race_projects set stage_blueprint='[{\"profileType\":\"flat\"}]' where status='voting'");
  await assert.rejects(run, /Aucun créneau/);
  console.log("OK — renewal, retirement, fixed stages, deadlines and Grand Tour exception");
} finally {
  await db.close();
}
