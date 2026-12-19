import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

assert.ok(process.env.PGLITE_MODULE, "Set PGLITE_MODULE to an installed PGlite module");
const { PGlite } = await import(pathToFileURL(resolve(process.env.PGLITE_MODULE)).href);
const db = new PGlite();
const migration = await readFile(new URL(
  "../supabase/migrations/20261219100100_repair_upcoming_stage_primes.sql", import.meta.url,
), "utf8");

try {
  await db.exec(`
    create schema private;
    create role anon;
    create role authenticated;
    create table seasons(id uuid primary key default gen_random_uuid(), status text);
    create table races(id uuid primary key default gen_random_uuid(), competition_type text, race_format text);
    create table race_editions(id uuid primary key default gen_random_uuid(), race_id uuid, season_id uuid, status text);
    create table stages(id uuid primary key default gen_random_uuid(), race_edition_id uuid, stage_type text, status text, departure_at timestamptz);
    create table official_stage_simulations(stage_id uuid primary key);
    create table official_stage_simulation_claims(stage_id uuid primary key);
    create table stage_results(stage_id uuid);
    create table stage_segments(id uuid primary key default gen_random_uuid(), stage_id uuid, segment_number smallint,
      distance_km numeric, terrain_type text, average_gradient_pct numeric, unique(stage_id,segment_number));
    create table stage_segment_primes(id uuid primary key default gen_random_uuid(), stage_segment_id uuid, prime_type text,
      mountain_category text, points_scale smallint[], unique(stage_segment_id,prime_type));
    create function private.refresh_cobbles_hills_profile_labels(uuid) returns void language sql as $$ select $$;
    create function public.provision_season_race_calendar(p_source_season_id uuid,p_target_season_id uuid)
    returns void language plpgsql as $$
begin
  perform private.refresh_cobbles_hills_profile_labels(p_target_season_id);
end;
$$;
  `);
  const [{ id: seasonId }] = (await db.query("insert into seasons (status) values ('active') returning id")).rows;
  const [{ id: raceId }] = (await db.query("insert into races (competition_type, race_format) values ('standard','stage_race') returning id")).rows;
  const [{ id: editionId }] = (await db.query("insert into race_editions(race_id,season_id,status) values($1,$2,'in_progress') returning id", [raceId, seasonId])).rows;

  async function createRoute({ past = false, summit = true, flatSprint = true } = {}) {
    const [{ id: stageId }] = (await db.query(`
      insert into stages(race_edition_id,stage_type,status,departure_at)
      values ($1,'road','planned',now() + $2::interval) returning id
    `, [editionId, past ? "-1 day" : "1 day"])).rows;
    await db.query(`
      insert into stage_segments(stage_id,segment_number,distance_km,terrain_type,average_gradient_pct)
      values($1,1,7,'flat',0),($1,2,2,'climb',5),($1,3,4,'climb',7),($1,4,3,'descent',-7),
            ($1,5,8,'flat',0),($1,6,9,'flat',0)
    `, [stageId]);
    await db.query(`
      insert into stage_segment_primes(stage_segment_id,prime_type,mountain_category,points_scale)
      select id, 'mountain', case when segment_number=3 then '1' else '3' end,
             case when segment_number=3 then array[10,8,6]::smallint[] else array[2,1]::smallint[] end
      from stage_segments where stage_id=$1 and (segment_number in (2,4,5) or ($2 and segment_number=3))
    `, [stageId, summit]);
    await db.query(`
      insert into stage_segment_primes(stage_segment_id,prime_type,points_scale)
      select id,'intermediate_sprint',array[20,17]::smallint[] from stage_segments
      where stage_id=$1 and (segment_number=2 or ($2 and segment_number=5))
    `, [stageId, flatSprint]);
    return stageId;
  }

  const crowded = await createRoute();
  const misplaced = await createRoute({ summit: false, flatSprint: false });
  const past = await createRoute({ past: true });
  const locked = await createRoute();
  const claimed = await createRoute();
  const settled = await createRoute();
  await db.query("insert into official_stage_simulations values ($1)", [locked]);
  await db.query("insert into official_stage_simulation_claims values ($1)", [claimed]);
  await db.query("insert into stage_results values ($1)", [settled]);

  async function primes(id) {
    return (await db.query(`
      select segment_number as slot, prime_type as type, mountain_category as grade, points_scale as points
      from stage_segment_primes join stage_segments on stage_segments.id=stage_segment_primes.stage_segment_id
      where stage_id=$1 order by segment_number, prime_type
    `, [id])).rows;
  }

  const untouched = await Promise.all([past, locked, claimed, settled].map(primes));
  await db.exec(migration);
  assert.deepEqual(await primes(crowded), [
    { slot: 3, type: "mountain", grade: "1", points: [10, 8, 6] },
    { slot: 5, type: "intermediate_sprint", grade: null, points: [20, 17] },
  ]);
  assert.deepEqual(await primes(misplaced), [
    { slot: 1, type: "intermediate_sprint", grade: null, points: [20, 17] },
    { slot: 3, type: "mountain", grade: "3", points: [2, 1] },
  ]);
  assert.deepEqual(await Promise.all([past, locked, claimed, settled].map(primes)), untouched);

  const futureCopy = await createRoute();
  await db.query("select public.provision_season_race_calendar(null,$1)", [seasonId]);
  assert.deepEqual(await primes(futureCopy), await primes(crowded));
  assert.deepEqual(await Promise.all([past, locked, claimed, settled].map(primes)), untouched);
  console.log("Stage primes: stale marks removed, existing points preserved, protected stages untouched, provisioning is idempotent.");
} finally {
  await db.close();
}
