// Isolated PostgreSQL/WASM only. Pass the absolute path to the local PGlite module.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";

const modulePath = process.argv[2];
if (!isAbsolute(modulePath ?? "") || !modulePath.replaceAll("\\", "/").endsWith("/@electric-sql/pglite/dist/index.js")) {
  throw new Error("Pass the absolute path to an installed local PGlite module.");
}
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const load = (name) => readFile(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [be, fr, season] = [1, 2, 3].map(id);
const [alice, bob, outsider] = [10, 20, 30].map(n => ({
  user: id(n), director: id(n + 1), team: id(n + 2), teamSeason: id(n + 3),
}));

function section(source, from, until) {
  const start = source.indexOf(from);
  const end = source.indexOf(until, start);
  assert.ok(start >= 0 && end > start, from);
  return source.slice(start, end);
}
function fn(source, name) {
  return "create or replace " + section(source, `function ${name}(`, "$$;") + "$$;";
}
async function scalar(sql, params = []) {
  return Object.values((await db.query(sql, params)).rows[0])[0];
}
async function asRole(role, sql, params) {
  await db.exec(`set role ${role}`);
  try { return await scalar(sql, params); } finally { await db.exec("reset role"); }
}
async function rpc(player, sql, params) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [player?.user ?? ""]);
  return asRole("authenticated", sql, params);
}
const rejected = job => assert.rejects(job, { code: "P0001" });
const decline = (p, election) => rpc(p, "select public.decline_national_federation_candidacy($1)", [election]);
const cast = (p, election, candidate = null, blank = true) =>
  rpc(p, "select public.cast_national_federation_ballot($1,$2,$3)", [election, candidate, blank]);
const apply = p => rpc(p, "select public.submit_national_federation_candidacy('BE',repeat('x',50))", []);
const status = (p, election) => asRole("service_role",
  "select public.get_federation_candidacy_status($1,$2,$3)", [election, p.team, p.director]);
const reminder = p => rpc(p, "select journal_items -> 'federationVoteReminder' from public.get_current_dashboard_assistant_summary()", []);
async function checkReminder(player, phase, closeSql) {
  const alert = await reminder(player);
  const key = phase === "applications" ? "applicationsCloseAt" : "closesAt";
  assert.deepEqual(alert, { countryCode: "be", phase, [key]: alert?.[key] });
  assert.equal(Date.parse(alert[key]), new Date(await scalar(closeSql)).getTime());
}

async function setup() {
  const base = await load("20260903230000_create_federation_elections");
  const nationality = await load("20260906130000_enforce_federation_president_nationality");
  const identity = await load("20260903100000_add_federation_jerseys_and_lounge");
  const clock = await load("20261206120100_prepare_35_day_season_clock");
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema private; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    create table countries(id uuid primary key, iso_alpha2 text, is_active boolean);
    create table seasons(id uuid primary key, game_year int, status text, current_day_number smallint, ends_on date);
    create table teams(id uuid primary key, status text, amateur_name text, internal_name text);
    create table sporting_directors(id uuid primary key, auth_user_id uuid, status text, display_name text);
    create table team_manager_assignments(team_id uuid, sporting_director_id uuid, role text, status text);
    create table team_seasons(id uuid primary key, team_id uuid, season_id uuid,
      registration_country_id uuid, status text, display_name text, projected_country_id uuid);
    insert into countries values ('${be}','BE',true), ('${fr}','FR',true);
    insert into seasons values ('${season}',6,'active',1,current_date+27);
    ${section(base, "create table public.national_federation_elections", "create or replace function public.settle_due_federation_elections")
      .replace("day_number between 1 and 28", "day_number between 1 and 35")}
    ${section(nationality, "alter table public.national_federation_elections", "create or replace function public.get_projected_team_federation_country_id")}
    ${fn(clock, "private.game_season_day_count")}
    ${fn(identity, "public.get_current_federation_identity")}
    create function public.get_projected_team_federation_country_id(uuid,int) returns uuid language sql stable as $$
      select coalesce(projected_country_id,registration_country_id) from public.team_seasons where team_id=$1
    $$;
    ${section(nationality, "create or replace function public.is_national_federation_candidate_eligible", "create or replace function public.withdraw_ineligible_federation_candidates")}
    -- Windows and the electorate are set explicitly, leaving settlement jobs idle.
    create function public.settle_due_exceptional_federation_elections() returns jsonb language sql as $$select '{}'::jsonb$$;
    create function public.settle_due_federation_elections() returns jsonb language sql as $$select '{}'::jsonb$$;
    ${fn(nationality, "public.submit_national_federation_candidacy").replace("between 21 and 24",
      "between private.game_season_day_count(v_season.game_year)-7 and private.game_season_day_count(v_season.game_year)-4")}
    create function public.get_current_dashboard_assistant_summary() returns table(journal_items jsonb)
    language sql stable security definer set search_path = '' as $$
      with current_context as (
        select ts.id as team_season_id, d.id as sporting_director_id
        from public.sporting_directors d join public.team_manager_assignments m on m.sporting_director_id=d.id
        join public.team_seasons ts on ts.team_id=m.team_id where d.auth_user_id = auth.uid()
      )
      select jsonb_build_object('equipmentPartnerSignatureAvailable', (select false));
    $$;
  `);
  for (const p of [alice, bob, outsider]) {
    await db.exec(`
      insert into sporting_directors values ('${p.director}','${p.user}','active','DS');
      insert into teams values ('${p.team}','active',null,'Team');
      insert into team_manager_assignments values ('${p.team}','${p.director}','general_manager','active');
      insert into team_seasons values ('${p.teamSeason}','${p.team}','${season}','${be}','active','Team',null);
    `);
  }
  await db.exec(await load("20261109170000_add_federation_vote_dashboard_reminder"));
  await db.exec(await load("20261225102500_federation_election_reminders"));
}

async function permissions() {
  for (const role of ["anon", "authenticated", "service_role"]) {
    for (const [name, allowed] of [
      ["private.get_dashboard_federation_vote_reminder(uuid,uuid)", false],
      ["private.federation_ballot_window(uuid,uuid)", false],
      ["private.require_federation_elector(uuid,text)", false],
      ["public.get_federation_candidacy_status(uuid,uuid,uuid)", role === "service_role"],
      ["public.decline_national_federation_candidacy(uuid)", role === "authenticated"],
      ["public.cast_national_federation_ballot(uuid,uuid,boolean)", role === "authenticated"],
    ]) {
      assert.equal(await scalar("select has_function_privilege($1,$2,'execute')", [role,name]), allowed, `${role} ${name}`);
    }
    assert.equal(await scalar("select has_table_privilege($1,'private.federation_candidacy_declines','select,insert,update,delete')", [role]), false);
    if (role !== "service_role") {
      assert.equal(await scalar("select has_table_privilege($1,'public.national_federation_votes','select,insert,update,delete')", [role]), false);
    }
  }
}

async function enroll(election) {
  await db.query(`insert into national_federation_electorate(election_id,team_season_id,team_id,sporting_director_id)
    select $1,ts.id,ts.team_id,m.sporting_director_id from team_seasons ts
    join team_manager_assignments m using(team_id) where ts.team_id <> $2`, [election, outsider.team]);
}
const day = remaining => db.query(`update seasons set current_day_number=private.game_season_day_count(game_year)-$1::int,
  ends_on=(now() at time zone 'Europe/Paris')::date + $1::int`, [remaining]);
const applicationsClose = "select (ends_on-3)::timestamp at time zone 'Europe/Paris' from seasons";
const votingClose = "select (ends_on+1)::timestamp at time zone 'Europe/Paris' from seasons";

async function regular(year) {
  const election = id(year + 100);
  await db.query("update seasons set game_year=$1", [year]);
  await db.query(`insert into national_federation_elections(id,country_id,election_season_id,term_start_game_year,term_end_game_year)
    select $1,$2,id,game_year+1,game_year+2 from seasons`, [election, be]);
  await enroll(election);
  await day(8);
  assert.equal(await reminder(alice), null);
  await rejected(decline(alice, election));
  await day(7);
  assert.equal(await scalar("select current_day_number from seasons"), year === 6 ? 21 : 28);
  await checkReminder(alice, "applications", applicationsClose);
  assert.equal(await reminder(outsider), null);
  await rejected(decline(outsider, election));
  await rejected(decline(null, election));
  await rejected(cast(alice, election));
  await db.query("update team_seasons set projected_country_id=$1 where id=$2", [fr,alice.teamSeason]);
  assert.equal(await reminder(alice), null);
  await rejected(decline(alice, election));
  await db.exec("update team_seasons set projected_country_id=null");
  await day(4);
  await checkReminder(alice, "applications", applicationsClose);
  assert.deepEqual(await status(alice, election), { eligible: true, declined: false });
  await decline(alice, election);
  await decline(alice, election);
  assert.equal(await reminder(alice), null);
  assert.deepEqual(await status(alice, election), { eligible: true, declined: true });
  assert.equal(await status({ ...alice, director: bob.director }, election), null);
  await checkReminder(bob, "applications", applicationsClose);
  assert.equal(await scalar("select count(*)::int from national_federation_journal_entries where source_reference like $1", [`%${election}%`]), 0);
  const candidate = await apply(bob);
  assert.equal(await reminder(bob), null);
  await rejected(decline(bob, election));

  // Simulate a delayed cron. Neither display nor voting should require settling every election.
  await day(3);
  assert.equal(await scalar("select current_day_number from seasons"), year === 6 ? 25 : 32);
  await checkReminder(alice, "voting", votingClose);
  await checkReminder(bob, "voting", votingClose);
  await rejected(decline(alice, election));
  await rejected(cast(outsider, election));
  await rejected(cast(null, election));
  await rejected(cast(alice, election, null, false));
  await rejected(cast(alice, election, candidate, true));
  await rejected(cast(alice, election, null, null));
  await rejected(cast(alice, election, id(99), false));
  await db.query("update national_federation_candidates set withdrawn_at=now() where id=$1", [candidate]);
  assert.equal(await reminder(alice), null);
  await rejected(cast(alice, election));
  await db.query("update national_federation_candidates set withdrawn_at=null where id=$1", [candidate]);
  const vote = await cast(alice, election);
  const choice = () => scalar("select candidate_id from national_federation_votes where id=$1", [vote]);
  assert.equal(await choice(), null);
  assert.equal(await reminder(alice), null);
  await checkReminder(bob, "voting", votingClose);
  await day(0);
  assert.equal(await cast(alice, election, candidate, false), vote);
  assert.equal(await choice(), candidate);
  assert.equal(await reminder(alice), null);
  assert.equal(await cast(alice, election), vote);
  assert.equal(await choice(), null);
  assert.notEqual(await cast(bob, election, candidate, false), vote);
  assert.equal(await reminder(bob), null);
  const journal = await rpc(alice, `select jsonb_agg(jsonb_build_array(title,detail,metadata)) from national_federation_journal_entries
    where source_reference like $1`, [`%${election}:vote:%`]);
  assert.equal(journal.length, 2);
  assert.deepEqual(journal[0], journal[1]);
  assert.doesNotMatch(JSON.stringify(journal), /blanc|candidat|[a-f0-9]{8}-/i);
  await db.exec("update seasons set ends_on=(now() at time zone 'Europe/Paris')::date - 1");
  await rejected(cast(alice, election, candidate, false));
  assert.equal(await choice(), null);
  console.log(`S${year} regular election passed`);
}

async function exceptional() {
  const election = id(200);
  const closesAt = "select voting_close_at from national_federation_elections where election_type='exceptional'";
  await day(3);
  await db.query(`insert into national_federation_elections(id,country_id,election_season_id,term_start_game_year,term_end_game_year,
    election_type,applications_open_at,applications_close_at,voting_close_at)
    values ($1,$2,$3,7,8,'exceptional',now()+interval '1 hour',now()+interval '2 hours',now()+interval '2 days')`, [election,be,season]);
  await enroll(election);
  assert.equal(await reminder(alice), null);
  await rejected(decline(alice, election));
  await db.query("update national_federation_elections set applications_open_at=now()-interval '1 hour' where id=$1", [election]);
  await checkReminder(alice, "applications", "select applications_close_at from national_federation_elections where election_type='exceptional'");
  await rejected(cast(alice, id(108)));
  await decline(alice, election);
  assert.equal(await reminder(alice), null);
  const candidate = await apply(alice);
  await apply(bob);
  assert.deepEqual(await status(alice, election), { eligible: true, declined: false });
  await db.query("update national_federation_elections set applications_close_at=now() where id=$1", [election]);
  await checkReminder(alice, "voting", closesAt);
  await rejected(decline(bob, election));
  await rejected(cast(alice, election, await scalar("select id from national_federation_candidates where election_id=$1", [id(108)]), false));
  await cast(alice, election);
  assert.equal(await reminder(alice), null);
  await cast(bob, election, candidate, false);
  assert.equal(await reminder(bob), null);
  // Only a vote for the withdrawn candidate should need replacing. Blank remains valid.
  await db.query("update national_federation_candidates set withdrawn_at=now() where id=$1", [candidate]);
  assert.equal(await reminder(alice), null);
  await checkReminder(bob, "voting", closesAt);
  await rejected(cast(bob, election, candidate, false));
  await db.query(`update national_federation_elections set applications_close_at=now()-interval '1 minute',voting_close_at=now() where id=$1`, [election]);
  await rejected(cast(bob, election));
  assert.equal(await reminder(bob), null);
  console.log("Exceptional election passed");
}

try {
  await setup();
  await permissions();
  assert.equal(await reminder(alice), null);
  await regular(6);
  await regular(8);
  await exceptional();
} finally {
  await db.close();
}
