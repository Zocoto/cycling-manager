// Local PostgreSQL/WASM fixture only. No Supabase client, environment or network.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";
import { isUsableGeneratedName } from "../lib/rider-names/name-quality.mjs";

const modulePath = process.argv[2] ?? "C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js";
assert.ok(isAbsolute(modulePath) && modulePath.replaceAll("\\", "/").endsWith("/@electric-sql/pglite/dist/index.js"));
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const sql = name => readFileSync(new URL("../supabase/migrations/" + name + ".sql", import.meta.url), "utf8").replaceAll("\r", "");
const legacy = sql("20260825140000_add_season_three_junior_competition");
const hash = sql("20260812130000_create_development_team");
function section(text, from, until) {
  const start = text.indexOf(from), end = text.indexOf(until, start + from.length);
  assert.ok(start >= 0 && end > start);
  return text.slice(start, end);
}
const rows = async (q, args) => (await db.query(q, args)).rows;
const scalar = async (q, args) => Object.values((await rows(q, args))[0])[0];
const fill = year => scalar("select public.ensure_development_virtual_pool(md5('season' || $1::text)::uuid)", [year]);
const roster = year => rows(`select pool_key, ordinal, rider_name, team_name, country_code
  from public.development_virtual_riders where season_id=md5('season' || $1::text)::uuid order by pool_key, ordinal`, [year]);
const norm = value => value.normalize("NFKD").toLowerCase().replace(/[\p{M}\s.'’-]/gu, "");
const locales = { FR: "france", BE: "belgium_national", IT: "italy", ES: "spain", NL: "netherlands",
  DK: "denmark", DE: "germany", PT: "portugal", KE: "kenya", ET: "ethiopia", ER: "eritrea",
  SO: "somalia", ZA: "south_africa", MG: "madagascar", XX: "missing-profile" };
try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema private;
    create table public.seasons (id uuid primary key, game_year integer);
    create table public.countries (id uuid primary key, iso_alpha2 text unique, name text);
    create table public.country_rider_generation_profiles (country_id uuid primary key, name_profile_code text);
    create table public.development_teams (id uuid primary key, season_id uuid);
    create table public.development_team_roster (development_team_id uuid, academy_rider_id uuid);
    create table public.youth_academy_riders (id uuid primary key, country_id uuid);
    insert into public.seasons select md5('season'||n)::uuid,n from generate_series(2,8) n;
    insert into public.development_teams select md5('team'||game_year)::uuid,id from public.seasons;
    insert into public.countries values (md5('ET')::uuid,'ET','Nation ET');
    insert into public.youth_academy_riders select id,id from public.countries;
    insert into public.development_team_roster select t.id,a.id from public.development_teams t cross join public.youth_academy_riders a;
  `);
  await db.exec(section(hash, "create or replace function public.development_hash_unit(", "create or replace function public.simulate_development_race("));
  await db.exec(section(legacy, "create table public.development_virtual_riders (", "create table public.development_ranking_entries ("));
  await db.exec(section(legacy, "create or replace function public.ensure_development_virtual_pool(", "create or replace function public.get_development_result_points("));
  assert.equal(await fill(6), 128);
  const old = await roster(6);
  assert.equal(await fill(7), 128);
  const oldS7 = await roster(7);
  await db.exec("delete from public.development_virtual_riders where season_id=md5('season7')::uuid");
  await db.exec(sql("20261225101000_localize_development_virtual_riders"));
  assert.deepEqual(await roster(6), old);
  assert.equal(await fill(6), 0);
  assert.equal(await fill(2), 0);
  for (const role of ["anon", "authenticated", "service_role"]) {
    assert.equal(await scalar("select has_table_privilege($1, 'private.development_virtual_name_samples', 'select')", [role]), false);
    assert.equal(await scalar("select has_function_privilege($1, 'public.ensure_development_virtual_pool(uuid)', 'execute')", [role]), role === "service_role");
  }
  const samples = new Map((await rows("select * from private.development_virtual_name_samples")).map(s => [s.sample_key, s]));
  for (const [key, s] of samples) {
    for (const names of [s.first_names, s.last_names]) {
      assert.ok(names.every(isUsableGeneratedName), key);
      assert.equal(new Set(names.map(norm)).size, names.length, key);
    }
    const first = s.first_names.map(norm);
    for (const [i, name] of s.last_names.entries()) {
      if (first.includes(norm(name))) assert.equal(first.indexOf(norm(name)), i, key);
    }
    if (key.startsWith("country:")) locales[key.slice(8)] = s.profile_code;
  }
  assert.equal(locales.BW, "southern_africa");
  assert.equal(locales.RW, "east_africa");
  for (const [code, profile] of Object.entries(locales)) {
    await db.query("insert into public.countries values (md5($1)::uuid,$1,'Nation '||$1) on conflict do nothing", [code]);
    await db.query("insert into public.country_rider_generation_profiles values(md5($1)::uuid, $2)", [code, profile]);
  }
  await db.exec(`
    insert into public.youth_academy_riders select id,id from public.countries on conflict do nothing;
    insert into public.development_team_roster select t.id,a.id from public.development_teams t cross join public.youth_academy_riders a;
    set role service_role;
  `);
  const poolCount = Object.keys(locales).length + 1;
  assert.equal(await fill(6), (poolCount - 2) * 64);
  assert.equal(await fill(7), poolCount * 64);
  assert.equal(await fill(8), poolCount * 64);
  const start = performance.now();
  assert.equal(await fill(7), 0);
  const repeatDuration = performance.now() - start;
  await db.exec("reset role");
  assert.deepEqual((await roster(6)).filter(r => ["national:ET", "open"].includes(r.pool_key)), old);
  const s7 = await roster(7);
  const s8 = await roster(8);
  const otherFields = list => list.filter(r => ["national:ET", "open"].includes(r.pool_key))
    .map(r => [r.pool_key, r.ordinal, r.country_code, r.team_name]);
  assert.deepEqual(otherFields(s7), otherFields(oldS7));

  const pools = new Map();
  for (const row of s7) {
    const pool = pools.get(row.pool_key) ?? [];
    pool.push(row);
    pools.set(row.pool_key, pool);
  }
  assert.equal(pools.size, poolCount);
  for (const [key, entries] of pools) {
    assert.equal(entries.length, 64, key);
    assert.equal(new Set(entries.map(r => r.rider_name)).size, 64, key);
    const first = new Set(), last = new Set();
    for (const { rider_name: name, country_code: iso } of entries) {
      const sample = samples.get("country:" + iso) ?? samples.get(locales[iso]) ?? samples.get("north_america");
      const given = sample.first_names.find(n => name.startsWith(n + " ") && sample.last_names.includes(name.slice(n.length + 1)));
      assert.ok(given, key + ": " + name);
      const family = name.slice(given.length + 1);
      assert.notEqual(norm(given), norm(family));
      first.add(norm(given));
      last.add(norm(family));
    }
    if (key !== "open") {
      assert.equal(first.size, 64, key);
      assert.equal(last.size, 64, key);
      const next = new Set(s8.filter(r => r.pool_key === key).map(r => r.rider_name));
      assert.ok(entries.every(r => !next.has(r.rider_name)), key);
    }
  }
  // Missing ordinals can be re-created deterministically without touching a legacy slot.
  await db.exec("delete from public.development_virtual_riders where season_id=md5('season7')::uuid and ordinal in (3,19)");
  assert.equal(await fill(7), poolCount * 2);
  assert.deepEqual(await roster(7), s7);
  // The name scheduled for the missing slot may already belong to a legacy rider.
  await db.exec("delete from public.development_virtual_riders where season_id=md5('season7')::uuid and pool_key='national:ET' and ordinal=2");
  const second = pools.get("national:ET")[1].rider_name;
  await db.query("update public.development_virtual_riders set rider_name=$1 where season_id=md5('season7')::uuid and pool_key='national:ET' and ordinal=3", [second]);
  assert.equal(await fill(7), 1);
  const repaired = (await roster(7)).filter(r => r.pool_key === "national:ET");
  assert.equal(repaired[2].rider_name, second);
  assert.equal(new Set(repaired.map(r => r.rider_name)).size, 64);
  console.log(`PASS ${samples.size} sample profiles, ${poolCount} pools, ${s7.length} riders/season; unchanged legacy slots, team/country draws, seasonal rotation, no duplicates, idempotent retry (${repeatDuration.toFixed(1)} ms on local PGlite).`);
} finally {
  await db.close();
}
