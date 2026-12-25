// Isolated PostgreSQL/WASM only, with synthetic identities.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const modulePath = process.argv[2] ?? "C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js";
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const migration = await readFile(new URL("../supabase/migrations/20261225100000_read_recent_generated_names.sql", import.meta.url), "utf8");
try {
  await db.exec("create role anon; create role authenticated; create role service_role;");
  for (const table of ["riders", "staff_members", "youth_scouting_candidates"]) {
    await db.exec(`
      create table public.${table}(id int primary key, country_id uuid, first_name text, last_name text, created_at timestamptz);
      insert into public.${table}
      select c*100 + n, md5(c::text)::uuid, '${table}-'||n, 'Surname-'||n, now() + n*interval '1 minute'
      from generate_series(1,30) c, generate_series(1,50) n;
      grant select on public.${table} to service_role;
    `);
  }
  await db.exec(migration);
  const recent = "select * from public.get_recent_generated_names(array[md5('1')::uuid, md5('1')::uuid, null])";
  for (const role of ["anon", "authenticated"]) {
    await db.exec("set role " + role);
    await assert.rejects(db.query(recent), /permission denied/);
    await db.exec("reset role");
  }
  await db.exec("set role service_role");
  const { rows } = await db.query(recent);
  assert.equal(rows.length, 36);
  assert.equal(new Set(rows.map(row => row.country_id)).size, 1);
  assert.equal(new Set(rows.map(row => row.first_name)).size, 36);
  assert.ok(rows.every(row => Number(row.last_name.split("-")[1]) >= 39));
  assert.equal((await db.query("select * from public.get_recent_generated_names(array[]::uuid[])")).rows.length, 0);
  const many = await db.query("select * from public.get_recent_generated_names(array(select md5(n::text)::uuid from generate_series(1,30) n))");
  assert.equal(many.rows.length, 24 * 36);
  console.log("PASS recent identities by country, recency, balanced sources, bounded input and service-only permissions");
} finally {
  await db.close();
}
