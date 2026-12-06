// Isolated PostgreSQL only. Supply the reviewed local catalog capture, not a connection.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";

const [, , modulePath, catalogPath] = process.argv;
assert(path.isAbsolute(modulePath) && modulePath.replaceAll("\\", "/").endsWith("/@electric-sql/pglite/dist/index.js"));
assert(path.isAbsolute(catalogPath));
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const source = (file) => readFileSync(new URL(`../supabase/migrations/${file}.sql`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const migration = source("20261206122000_align_long_season_business_windows");
const definitions = new Map(readdirSync(catalogPath).filter((file) => /^defs-.*\.json$/u.test(file))
  .flatMap((file) => JSON.parse(readFileSync(path.join(catalogPath, file), "utf8")))
  .map((row) => [row.signature.includes(".") ? row.signature : `public.${row.signature}`, row.definition]));
const signatures = [...new Set([...migration.matchAll(/\(\$s7\$(.*?\(.*?\))\$s7\$, \$s7\$/gu)].map((match) => match[1]))];
assert(signatures.length >= 25);
const query = async (sql, args) => (await db.query(sql, args)).rows;
const id = (number) => `d0700000-0000-4000-8000-${String(number).padStart(12, "0")}`;

try {
  await db.exec(`
    create schema private;
    create role anon;
    create role authenticated;
    create role service_role;
    create table public.seasons (id uuid primary key, game_year integer, status text, current_day_number integer, starts_on date, ends_on date);
    create table public.season_days (id uuid primary key default gen_random_uuid(), season_id uuid, day_number integer, calendar_date date);
    create table public.team_seasons (id uuid primary key, team_id uuid, season_id uuid, status text, opening_cash_balance numeric, cash_balance numeric,
      finance_start_day_number integer, next_sponsor_budget_bonus_percent numeric default 0);
    create table public.team_finance_transactions (id uuid primary key default gen_random_uuid(), team_season_id uuid, season_day_id uuid, day_number integer,
      amount numeric(14,2), category text, status text, description text, source_reference text, posted_at timestamptz, unique (team_season_id, source_reference));
    create table public.team_finance_alerts (team_season_id uuid, checkpoint_day_number integer, resolved_checkpoint_day_number integer,
      severity text, message text, balance numeric, resolved_at timestamptz, reputation_penalty integer,
      constraint team_finance_alerts_checkpoint_allowed check (checkpoint_day_number in (7,14,21,28)),
      constraint team_finance_alerts_resolved_checkpoint_allowed check (resolved_checkpoint_day_number in (7,14,21,28)));
    create table public.national_federation_hosting_decisions (jury_day_number smallint check (jury_day_number = 21));
    create table public.sporting_directors (id uuid, reputation_points numeric);
    create table public.team_manager_assignments (team_id uuid, sporting_director_id uuid, role text, status text);
    create table public.riders (id uuid, first_name text, last_name text);
    create table public.rider_contracts (id uuid, team_id uuid, rider_id uuid, start_season_id uuid, end_season_id uuid,
      status text, salary_per_season numeric, signed_at timestamptz, created_at timestamptz, salary_billing_from_game_day_index integer);
    create table public.staff_members (id uuid, first_name text, last_name text);
    create table public.staff_contracts (id uuid, team_id uuid, staff_member_id uuid, start_season_id uuid, end_season_id uuid,
      salary_waived_season_id uuid, status text, salary_per_season numeric, signed_at timestamptz);
    create table public.sponsors (id uuid, name text);
    create table public.team_sponsor_contracts (id uuid, team_id uuid, sponsor_id uuid, start_season_id uuid,
      end_season_id uuid, contract_duration_seasons integer, status text, budget_per_season numeric);
    create table public.sponsor_annual_objective_history (team_sponsor_contract_id uuid, season_id uuid, budget_per_season numeric);
    create function public.initialize_professional_team_finances(uuid) returns void language plpgsql as $$begin end$$;
    create function private.game_season_day_count(integer) returns integer language sql immutable as $$select case when $1 < 7 then 28 else 35 end$$;
    create function private.game_season_day_base(integer) returns integer language sql immutable as $$select $1*28 + greatest($1-7,0)*7$$;
    set check_function_bodies = off;
  `);
  for (const signature of signatures) {
    assert(definitions.has(signature), `Missing reviewed SQL definition: ${signature}`);
    await db.exec(definitions.get(signature));
  }
  await db.exec(migration);
  await db.exec(`
    set check_function_bodies = on;
    create trigger prevent_old_installments before insert on public.team_finance_transactions
      for each row execute function private.guard_retroactive_salary_installment();
    insert into seasons values
      ('${id(6)}',6,'completed',28,'2026-12-04','2026-12-31'),
      ('${id(7)}',7,'active',28,'2027-01-01','2027-02-04');
    insert into season_days (season_id, day_number, calendar_date)
      select s.id,d,s.starts_on+d-1 from seasons s cross join lateral generate_series(1, private.game_season_day_count(s.game_year)) d;
    insert into team_seasons (id,team_id,season_id,status,opening_cash_balance,cash_balance,finance_start_day_number) values
      ('${id(60)}','${id(1)}','${id(6)}','planned',10000,10000,1),
      ('${id(70)}','${id(1)}','${id(7)}','active',10000,10000,1);
    insert into riders values ('${id(2)}','Jeanne','Vélo');
    insert into rider_contracts values ('${id(3)}','${id(1)}','${id(2)}','${id(6)}','${id(7)}','active',12345.67,'2026-12-04',now(),null);
    insert into staff_members values ('${id(8)}','Pierre','Sprint');
    insert into staff_contracts values ('${id(9)}','${id(1)}','${id(8)}','${id(6)}',null,null,'active',23456.78,'2026-12-04');
    insert into sponsors values ('${id(4)}','Atelier Vélo');
    insert into team_sponsor_contracts values ('${id(5)}','${id(1)}','${id(4)}','${id(6)}','${id(7)}',2,'active',55444.11);
    select public.sync_rider_salary_installments('${id(3)}');
    select public.sync_staff_salary_installments('${id(9)}');
    select public.sync_sponsor_installments('${id(5)}');
  `);
  assert.deepEqual(await query(`select ts.season_id as season,category,array_agg(day_number order by day_number) days, sum(amount) total
    from team_finance_transactions f join team_seasons ts on ts.id=f.team_season_id where f.status='pending'
    group by ts.season_id,category order by ts.season_id,category`), [
    { season: id(6), category: "rider_salary", days: [7,14,21,28], total: "-12345.67" },
    { season: id(6), category: "sponsor", days: [7,14,21,28], total: "55444.11" },
    { season: id(6), category: "staff_salary", days: [7,14,21,28], total: "-23456.78" },
    { season: id(7), category: "rider_salary", days: [7,14,21,28,35], total: "-12345.67" },
    { season: id(7), category: "sponsor", days: [7,14,21,28,35], total: "55444.11" },
    { season: id(7), category: "staff_salary", days: [7,14,21,28,35], total: "-23456.78" },
  ]);
  await db.exec(`select public.settle_team_season_finances('${id(70)}',34);`);
  assert.deepEqual(await query(`select count(*)::int as pending from team_finance_transactions where team_season_id='${id(70)}' and status='pending'`), [{pending:3}]);
  await db.exec(`select public.settle_team_season_finances('${id(70)}',35);`);
  assert.deepEqual(await query(`select cash_balance::text from team_seasons where id='${id(70)}'`), [{cash_balance:"29641.66"}]);

  await db.exec(`update seasons set current_day_number=35 where id='${id(7)}';
    insert into rider_contracts values ('${id(30)}','${id(1)}','${id(2)}','${id(7)}','${id(7)}','active',10000.02,'2027-02-03',now(),230);
    select public.sync_rider_salary_installments('${id(30)}');`);
  assert.deepEqual(await query(`select day_number,amount,status from team_finance_transactions where source_reference like 'rider-salary:${id(30)}:%'`),
    [{day_number:35,amount:"-2000.02",status:"pending"}]);

  console.log(JSON.stringify({ patchedFunctions: signatures.length, exactTotals: true, s6Weeks: 4, s7Weeks: 5, finalSettlement: true, lateJoin: true, productionAccess: false }));
} finally {
  await db.close();
}
