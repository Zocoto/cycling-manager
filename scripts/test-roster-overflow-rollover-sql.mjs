// Disposable PostgreSQL/WASM integration. No production connection.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

if (!process.argv[2]) throw Error("Pass the installed PGlite module path.");
const { PGlite } = await import(pathToFileURL(process.argv[2]).href);
const db = new PGlite();
const id = (number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const source = (name) =>
  readFileSync(new URL(`../supabase/migrations/${name}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");

function extract(text, opening, closing) {
  const start = text.indexOf(opening);
  const end = text.indexOf(closing, start);
  assert.ok(start >= 0 && end > start, `Missing SQL section: ${opening}`);
  return text.slice(start, end + closing.length);
}

const historicalFunction = (migration, name) =>
  extract(source(migration), `create or replace function public.${name}(`, "\n$$;");

const rejectsCapacity = (promise) => assert.rejects(promise, (error) =>
  error.code === "23514" && error.message.includes("La capacité de l’effectif professionnel est atteinte"));

// Model the real rollover's set_config and the same season status activation.
const activateSeason = (season, marker = season, dayNumber = 1) => db.transaction(async (tx) => {
  await tx.query("select set_config('cycling_manager.rollover_target_season',$1,true)",
    [marker === null ? "" : id(marker)]);
  await tx.query("update public.seasons set status='active',current_day_number=$2 where id=$1",
    [id(season), dayNumber]);
});

const scalar = async (sql, params = []) => Object.values((await db.query(sql, params)).rows[0])[0];
const statuses = (season) => scalar(
  "select array_agg(status order by id) from public.rider_contracts where start_season_id=$1", [id(season)],
);
const seasonStatus = (season) => scalar("select status from public.seasons where id=$1", [id(season)]);
const commitmentCount = (team, year) => scalar("select public.get_team_roster_commitment_count($1,$2)", [id(team), year]);

try {
  await db.exec(`
    create table public.seasons (id uuid primary key, game_year integer not null,
      status text not null, current_day_number integer not null);
    create table public.riders (id uuid primary key, status text not null);
    create table public.rider_contracts (id uuid primary key, team_id uuid not null,
      rider_id uuid not null references riders, start_season_id uuid not null references seasons,
      end_season_id uuid not null references seasons, acquisition_type text not null, status text not null);
    create table public.transfer_market_listings(id uuid primary key, season_id uuid, rider_id uuid, status text);
    create table public.transfer_market_bids(id uuid primary key, listing_id uuid, team_id uuid, amount numeric, created_at timestamptz);
    create table public.youth_academy_riders (team_id uuid, promoted_rider_id uuid);
    create table public.fixture_roster_limits (team_id uuid primary key, capacity integer not null);

    -- Test data controls capacity, letting us simulate shrinkage after signing.
    create function public.get_team_roster_limit(uuid) returns integer language sql stable as $$
      select capacity from public.fixture_roster_limits where team_id=$1;
    $$;
    create function public.get_team_roster_base_limit(uuid) returns integer language sql stable as $$
      select public.get_team_roster_limit($1);
    $$;
    create function public.sync_active_professional_naturalization_progress(uuid,uuid) returns integer
      language sql as $$select 0$$;
    insert into seasons values ('${id(5)}',5,'planned',1),('${id(6)}',6,'planned',1),('${id(7)}',7,'planned',1);
    insert into fixture_roster_limits values ('${id(15)}',4),('${id(16)}',4);
    insert into riders values ('${id(21)}','active'),('${id(22)}','active'),('${id(23)}','active'),
      ('${id(31)}','active'),('${id(32)}','active'),('${id(33)}','free_agent'),('${id(34)}','free_agent');
  `);

  const management = "20260921130000_create_team_roster_management_center.sql";
  await db.exec(historicalFunction("20260903130000_arbitrate_youth_promotions_at_roster_limit.sql",
    "get_team_roster_commitment_count"));
  await db.exec(source("20261016172000_scope_roster_auction_leader_ranking.sql"));
  for (const name of ["is_team_homegrown_rider", "get_team_non_homegrown_roster_commitment_count",
    "enforce_team_roster_capacity"]) {
    await db.exec(historicalFunction(management, name));
  }
  await db.exec(extract(source("20261102090000_add_deferred_direct_transfers.sql"), "do $capacity$", "$capacity$;"));
  await db.exec(historicalFunction("20260827062000_sync_professional_naturalization_on_rollover.sql",
    "settle_expiring_rider_contracts"));
  await db.exec(`
    ${extract(source("20260727070000_limit_team_rosters_to_35.sql"), "create trigger enforce_team_roster_capacity_after_write",
      "execute function public.enforce_team_roster_capacity();")}
    create trigger contract_lifecycle_on_season_status after update of status on public.seasons
      for each row execute function public.settle_expiring_rider_contracts();
    insert into rider_contracts values
      ('${id(41)}','${id(15)}','${id(21)}','${id(5)}','${id(5)}','renewal','planned'),
      ('${id(42)}','${id(15)}','${id(22)}','${id(5)}','${id(5)}','renewal','planned'),
      ('${id(43)}','${id(15)}','${id(23)}','${id(5)}','${id(5)}','renewal','planned'),
      ('${id(51)}','${id(16)}','${id(31)}','${id(6)}','${id(6)}','renewal','planned'),
      ('${id(52)}','${id(16)}','${id(32)}','${id(6)}','${id(7)}','renewal','planned'),
      ('${id(53)}','${id(16)}','${id(33)}','${id(6)}','${id(6)}','direct_offer','planned');
    update fixture_roster_limits set capacity=2;
  `);

  assert.equal(await commitmentCount(16, 6), 3);
  await rejectsCapacity(activateSeason(6));
  assert.equal(await seasonStatus(6), "planned", "unpatched guard rolled back the season");
  assert.deepEqual(await statuses(6), ["planned", "planned", "planned"]);

  const migration = source("20261202125300_allow_overflow_commitment_activation_at_rollover.sql");
  await db.exec(migration);
  await db.exec(migration);
  await rejectsCapacity(activateSeason(5));
  await rejectsCapacity(activateSeason(6, null));
  await rejectsCapacity(activateSeason(6, 7));
  await rejectsCapacity(activateSeason(6, 6, 2));
  assert.equal(await seasonStatus(6), "planned");

  await activateSeason(6);
  assert.equal(await seasonStatus(6), "active");
  assert.deepEqual(await statuses(6), ["active", "active", "active"]);
  assert.equal(await scalar("select status from public.riders where id=$1", [id(33)]), "active");
  assert.equal(await commitmentCount(16, 6), 3, "all promoted commitments were already counted");

  await db.query("update public.rider_contracts set end_season_id=$1 where id=$2", [id(6), id(52)]);
  assert.equal(await scalar("select end_season_id from public.rider_contracts where id=$1", [id(52)]), id(6));
  await db.exec(`
    update fixture_roster_limits set capacity=4 where team_id='${id(16)}';
    update rider_contracts set status='planned' where id='${id(53)}';
    update fixture_roster_limits set capacity=2 where team_id='${id(16)}';
  `);
  const inMarkedContext = (sql, values) => db.transaction(async (tx) => {
    await tx.query("select set_config('cycling_manager.rollover_target_season',$1,true)", [id(6)]);
    await tx.query(sql, values);
  });
  await rejectsCapacity(inMarkedContext("update public.rider_contracts set status='active' where id=$1", [id(53)]));
  await rejectsCapacity(inMarkedContext("insert into public.rider_contracts values($1,$2,$3,$4,$4,'free_agent','active')",
    [id(54), id(16), id(34), id(6)]));

  // Even a nested activation in J1 cannot sneak an extension or another
  // acquisition type through the exemption.
  await db.exec(`
    create table public.fixture_activation_change (contract_id uuid, end_season_id uuid, acquisition_type text);
    create function public.fixture_apply_activation_change() returns trigger language plpgsql as $$
    begin
      update public.rider_contracts set status='active', end_season_id=new.end_season_id,
        acquisition_type=new.acquisition_type where id=new.contract_id;
      return new;
    end;
    $$;
    create trigger fixture_nested_activation after insert on public.fixture_activation_change
      for each row execute function public.fixture_apply_activation_change();
  `);
  const nested = "insert into public.fixture_activation_change values($1,$2,$3)";
  await rejectsCapacity(inMarkedContext(nested, [id(53), id(7), "direct_offer"]));
  await rejectsCapacity(inMarkedContext(nested, [id(53), id(6), "renewal"]));
  assert.deepEqual(await statuses(6), ["active", "active", "planned"]);
  console.log("Overflow contract activation at rollover passed in isolated PostgreSQL.");
} finally {
  await db.close();
}
