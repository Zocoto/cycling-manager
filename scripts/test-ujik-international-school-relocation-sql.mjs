// Isolated PostgreSQL fixtures only. This script never connects to Supabase.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const {PGlite} = await import(pathToFileURL(
  process.argv[2] ?? 'C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js',
).href);
const db = new PGlite();
const migration = readFileSync(new URL(
  '../supabase/migrations/20261204120000_relocate_ujik_international_school_to_france.sql',
  import.meta.url,
), 'utf8');
const ids = {
  project: '7d669a0a-b177-4ef2-a37d-8240c6a18ac9',
  team: '803e9755-570b-48ba-9b2d-6bbf5d8312d4',
  director: 'd7ec0ccf-bcb4-4802-8a14-b458eccf41d7',
  belgium: '3d9a3931-e292-477e-bf82-d862e1174c4e',
  france: '6406f1d3-8e75-4364-b4b3-2a442f2b8ead',
  architect: 'c1895ebf-19cd-4a81-8f2e-16c4883325e3',
  season: '7ea43c15-30fd-4878-b18f-ab2a43ad3be8',
};
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const tables = [
  'countries', 'sporting_directors', 'teams', 'team_manager_assignments',
  'staff_contracts', 'seasons', 'infrastructure_projects', 'international_youth_centers',
  'team_seasons', 'team_finance_transactions', 'riders',
];
let checks = 0;
const check = (actual, expected, label) => {
  assert.deepEqual(actual, expected, label);
  checks++;
};
const project = async () => (await db.query(
  'select to_jsonb(project) as data from public.infrastructure_projects as project where id = $1',
  [ids.project],
)).rows[0]?.data;
const snapshot = async () => {
  const result = {};
  for (const table of tables) {
    result[table] = (await db.query(
      `select to_jsonb(row) as data from public.${table} as row order by id`,
    )).rows.map(row => row.data);
  }
  return result;
};
const constructionParameters = row => {
  const parameters = {...row};
  delete parameters.country_id;
  delete parameters.updated_at;
  return parameters;
};

async function fixture() {
  await db.exec(`
    truncate ${tables.map(table => `public.${table}`).join(', ')};
    insert into public.countries values
      ('${ids.belgium}', 'BE', true), ('${ids.france}', 'FR', true), ('${id(1)}', 'CH', true);
    insert into public.sporting_directors values
      ('${ids.director}', 'Ujik', 'active'), ('${id(2)}', 'Another manager', 'active');
    insert into public.teams values ('${ids.team}', 'active'), ('${id(3)}', 'active');
    insert into public.team_manager_assignments values
      ('${id(4)}', '${ids.director}', '${ids.team}', 'general_manager', 'active'),
      ('${id(5)}', '${id(2)}', '${id(3)}', 'general_manager', 'active');
    insert into public.staff_contracts values ('${ids.architect}', 'active');
    insert into public.seasons values ('${ids.season}', 'active');
    insert into public.infrastructure_projects (
      id, team_id, infrastructure_code, country_id, target_level,
      architect_contract_id, architect_specialty, architect_level,
      base_cost, final_cost, base_duration_days, final_duration_days,
      cost_reduction_percentage, duration_reduction_percentage,
      maintenance_reduction_percentage, efficiency_bonus_percentage,
      started_season_id, started_day_number, starts_game_day_index,
      completes_game_day_index, status, completed_at, created_at, updated_at, future_metadata
    ) values (
      '${ids.project}', '${ids.team}', 'international_youth_center', '${ids.belgium}', 1,
      '${ids.architect}', 'economist', 4, 500000, 380000, 10, 10, 24, 8, 0, 8,
      '${ids.season}', 27, 166, 176, 'active', null,
      '2001-01-01T10:00:00Z', '2001-01-01T10:00:00Z', '{"sentinel":"preserve new columns"}'
    );
    insert into public.infrastructure_projects
      select '${id(6)}', '${id(3)}', infrastructure_code, '${ids.france}', target_level,
        architect_contract_id, architect_specialty, architect_level,
        base_cost, final_cost, base_duration_days, final_duration_days,
        cost_reduction_percentage, duration_reduction_percentage,
        maintenance_reduction_percentage, efficiency_bonus_percentage,
        started_season_id, started_day_number, starts_game_day_index,
        completes_game_day_index, status, completed_at, created_at, updated_at, future_metadata
      from public.infrastructure_projects where id = '${ids.project}';
    insert into public.international_youth_centers values
      ('${id(7)}', '${id(3)}', '${ids.france}', 2, null,
        '2000-01-01T00:00:00Z', '2000-01-01T00:00:00Z'),
      ('${id(8)}', '${ids.team}', '${id(1)}', 1, null,
        '2000-01-01T00:00:00Z', '2000-01-01T00:00:00Z');
    insert into public.team_seasons values
      ('${id(9)}', '${ids.team}', 742123.45), ('${id(10)}', '${id(3)}', 1234567.89);
    insert into public.team_finance_transactions values
      ('${id(11)}', '${id(9)}', 'posted', -380000,
        'infrastructure-project:${ids.project}', 'Centre international — niveau 1'),
      ('${id(12)}', '${id(9)}', 'pending', 1000, 'unrelated-income', 'Income sentinel'),
      ('${id(13)}', '${id(10)}', 'posted', -700, 'unrelated-cost', 'Cost sentinel');
    insert into public.riders values
      ('${id(14)}', '${ids.team}', '${ids.belgium}', '{"training":73,"progress":0.71}'),
      ('${id(15)}', '${id(3)}', '${ids.france}', '{"training":62,"progress":0.42}');
  `);
}

async function rejectsWithoutChanges(label, setup, pattern) {
  await fixture();
  await db.exec(setup);
  const before = await snapshot();
  try {
    await assert.rejects(() => db.exec(migration), pattern, label);
    checks++;
  } finally {
    await db.exec('rollback');
  }
  check(await snapshot(), before, `${label}: failed repair left every row untouched`);
}

try {
  await db.exec(`
    create table public.countries (id uuid primary key, iso_alpha2 text not null, is_active boolean not null);
    create table public.sporting_directors (id uuid primary key, username text not null, status text not null);
    create table public.teams (id uuid primary key, status text not null);
    create table public.team_manager_assignments (
      id uuid primary key,
      sporting_director_id uuid references public.sporting_directors,
      team_id uuid references public.teams,
      role text not null, status text not null
    );
    create table public.staff_contracts (id uuid primary key, status text not null);
    create table public.seasons (id uuid primary key, status text not null);
    create table public.infrastructure_projects (
      id uuid primary key,
      team_id uuid not null references public.teams,
      infrastructure_code text not null,
      country_id uuid references public.countries,
      target_level smallint not null,
      architect_contract_id uuid references public.staff_contracts,
      architect_specialty text, architect_level smallint,
      base_cost numeric(14,2) not null, final_cost numeric(14,2) not null,
      base_duration_days smallint not null, final_duration_days smallint not null,
      cost_reduction_percentage smallint not null, duration_reduction_percentage smallint not null,
      maintenance_reduction_percentage smallint not null, efficiency_bonus_percentage smallint not null,
      started_season_id uuid references public.seasons,
      started_day_number smallint not null,
      starts_game_day_index integer not null, completes_game_day_index integer not null,
      status text not null, completed_at timestamptz, created_at timestamptz not null,
      updated_at timestamptz not null, future_metadata jsonb not null,
      check (status in ('active', 'completed', 'cancelled')),
      check (completes_game_day_index = starts_game_day_index + final_duration_days)
    );
    create index on public.infrastructure_projects (team_id, country_id);
    create table public.international_youth_centers (
      id uuid primary key,
      team_id uuid not null references public.teams,
      country_id uuid not null references public.countries,
      quality_level smallint not null,
      completed_project_id uuid references public.infrastructure_projects,
      completed_at timestamptz not null, updated_at timestamptz not null,
      unique (team_id, country_id)
    );
    create table public.team_seasons (
      id uuid primary key, team_id uuid references public.teams, cash_balance numeric(14,2) not null
    );
    create table public.team_finance_transactions (
      id uuid primary key, team_season_id uuid references public.team_seasons,
      status text not null, amount numeric(14,2) not null,
      source_reference text not null, description text not null
    );
    create table public.riders (
      id uuid primary key, team_id uuid references public.teams,
      country_id uuid references public.countries, sentinel jsonb not null
    );
  `);

  await fixture();
  const before = await snapshot();
  const originalProject = await project();
  await db.exec(migration);
  const relocatedProject = await project();
  check(relocatedProject.country_id, ids.france, 'The intended school moves to France');
  check(constructionParameters(relocatedProject), constructionParameters(originalProject),
    'Price, architect, bonuses, maintenance, progress, duration and all other metadata are preserved');
  assert.notEqual(relocatedProject.updated_at, originalProject.updated_at);
  checks++;
  const after = await snapshot();
  const expected = structuredClone(before);
  expected.infrastructure_projects = expected.infrastructure_projects.map(row => (
    row.id === ids.project ? relocatedProject : row
  ));
  check(after, expected, 'Only the requested project changes; finances, completed schools and riders are untouched');
  await db.exec(migration);
  check(await snapshot(), after, 'Reapplying the correction is a strict no-op');

  await db.exec(`update public.infrastructure_projects set status = 'completed', completed_at = now()
    where id = '${ids.project}';`);
  const completed = await snapshot();
  await db.exec(migration);
  check(await snapshot(), completed, 'Replay after normal France completion is also a no-op');

  const rejectedCases = [
    ['missing project', `delete from public.infrastructure_projects where id = '${ids.project}'`, /target project is missing/],
    ['wrong team', `update public.infrastructure_projects set team_id = '${id(3)}' where id = '${ids.project}'`, /identity changed/],
    ['wrong infrastructure', `update public.infrastructure_projects set infrastructure_code = 'recruitment_data_room' where id = '${ids.project}'`, /identity changed/],
    ['wrong target level', `update public.infrastructure_projects set target_level = 2 where id = '${ids.project}'`, /identity changed/],
    ['wrong username', `update public.sporting_directors set username = 'Someone else' where id = '${ids.director}'`, /ownership changed/],
    ['inactive director', `update public.sporting_directors set status = 'suspended' where id = '${ids.director}'`, /ownership changed/],
    ['wrong owner', `update public.team_manager_assignments set sporting_director_id = '${id(2)}' where id = '${id(4)}'`, /ownership changed/],
    ['wrong assigned team', `update public.team_manager_assignments set team_id = '${id(3)}' where id = '${id(4)}'`, /ownership changed/],
    ['inactive assignment', `update public.team_manager_assignments set status = 'terminated' where id = '${id(4)}'`, /ownership changed/],
    ['assistant manager', `update public.team_manager_assignments set role = 'assistant_manager' where id = '${id(4)}'`, /ownership changed/],
    ['wrong country', `update public.infrastructure_projects set country_id = '${id(1)}' where id = '${ids.project}'`, /source country changed/],
    ['completed project', `update public.infrastructure_projects set status = 'completed', completed_at = now() where id = '${ids.project}'`, /no longer under construction/],
    ['cancelled project', `update public.infrastructure_projects set status = 'cancelled' where id = '${ids.project}'`, /no longer under construction/],
    ['inconsistent completion', `update public.infrastructure_projects set completed_at = now() where id = '${ids.project}'`, /no longer under construction/],
    ['inactive France', `update public.countries set is_active = false where id = '${ids.france}'`, /France reference changed/],
    ['incorrect France reference', `update public.countries set iso_alpha2 = 'XX' where id = '${ids.france}'`, /France reference changed/],
    ['inactive Belgium', `update public.countries set is_active = false where id = '${ids.belgium}'`, /Belgium reference changed/],
    ['incorrect Belgium reference', `update public.countries set iso_alpha2 = 'XX' where id = '${ids.belgium}'`, /Belgium reference changed/],
    ['existing France school', `update public.international_youth_centers set country_id = '${ids.france}' where id = '${id(8)}'`, /completed school conflicts/],
    ['already-created school', `update public.international_youth_centers set completed_project_id = '${ids.project}' where id = '${id(8)}'`, /completed school conflicts/],
    ['another active France project', `update public.infrastructure_projects set team_id = '${ids.team}' where id = '${id(6)}'`, /another France project/],
    ['another completed France project', `update public.infrastructure_projects set team_id = '${ids.team}', status = 'completed', completed_at = now() where id = '${id(6)}'`, /another France project/],
  ];
  for (const args of rejectedCases) await rejectsWithoutChanges(...args);

  await fixture();
  await db.exec(`update public.infrastructure_projects set team_id = '${ids.team}', status = 'cancelled'
    where id = '${id(6)}';`);
  const withCancelledProject = await snapshot();
  await db.exec(migration);
  check((await project()).country_id, ids.france, 'A cancelled historical France project does not block the correction');
  check((await snapshot()).infrastructure_projects.find(row => row.id === id(6)),
    withCancelledProject.infrastructure_projects.find(row => row.id === id(6)),
    'The cancelled historical project is untouched');

  await db.exec(`
    create function public.test_relocation_metadata_trigger() returns trigger language plpgsql as $$
    begin
      new.final_cost := new.final_cost + 1;
      return new;
    end;
    $$;
    create trigger test_relocation_metadata_trigger before update of country_id
      on public.infrastructure_projects for each row
      execute function public.test_relocation_metadata_trigger();
  `);
  await rejectsWithoutChanges('unexpected trigger side effect', 'select 1', /unrelated project data changed/);
  await db.exec('drop trigger test_relocation_metadata_trigger on public.infrastructure_projects');

  check(/set local lock_timeout = '500ms'/.test(migration), true, 'Lock waits are bounded');
  check(/set local statement_timeout = '8s'/.test(migration), true, 'Execution time is bounded');
  console.log(`Ujik international school relocation: ${checks} isolated PostgreSQL checks passed.`);
} finally {
  await db.close();
}
