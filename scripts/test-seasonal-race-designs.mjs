// Pass an absolute path to the standalone PGlite module. Optional --snapshot also checks the local S7 export.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";

const modulePath = process.argv[2];
if (!modulePath || !isAbsolute(modulePath) || !modulePath.replaceAll("\\", "/").endsWith("/@electric-sql/pglite/dist/index.js")) {
  throw new Error("An absolute isolated PGlite module is required.");
}
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const snapshot = process.argv.includes("--snapshot");
const read = path => readFileSync(new URL(path, import.meta.url), "utf8").replace(/^\uFEFF/, "").replaceAll("\r", "");
const sql = name => read(`../supabase/migrations/${name}.sql`);
const rows = async (q, args) => (await db.query(q, args)).rows;
const value = async (q, args) => Object.values((await rows(q, args))[0])[0];
const apply = (year, country) => country
  ? value(`select private.apply_seasonal_race_designs(
      (select id from seasons where game_year=$1), (select id from countries where iso_alpha2=$2))`, [year, country])
  : value("select private.apply_seasonal_race_designs((select id from seasons where game_year=$1))", [year]);

function table(migration, name) {
  const start = migration.indexOf(`create table public.${name} (`);
  const end = migration.indexOf("\n);", start);
  assert.ok(start !== -1 && end > start, `Missing table ${name}`);
  return migration.slice(start, end + 3);
}

const protections = {
  registration: ["race_registrations", "race_edition_id", "edition_id"],
  classified: ["race_results", "race_edition_id", "edition_id"],
  result: ["stage_results", "stage_id", "id"],
  simulated: ["official_stage_simulations", "stage_id", "id"],
  claimed: ["official_stage_simulation_claims", "stage_id", "id"],
  strategy: ["race_stage_strategies", "stage_id", "id"],
  chrono: ["race_time_trial_rider_plans", "stage_id", "id"],
  roles: ["race_roster_stage_roles", "stage_id", "id"],
  equipment: ["race_stage_equipment_assignments", "stage_id", "id"],
  recon: ["stage_reconnaissances", "target_stage_id", "id"],
};

async function schema() {
  const core = sql("20260714203129_create_race_core_tables");
  const roman = sql("20261001110000_romanize_game_names_and_french_sponsor_copy");
  await db.exec(`
    create schema private;
    create role anon; create role authenticated; create role service_role;
    ${roman.slice(roman.indexOf("create or replace function public.uses_roman_alphabet_name("),
      roman.indexOf("comment on function public.uses_roman_alphabet_name("))}
    create table seasons(id uuid primary key default gen_random_uuid(),game_year int unique,status text);
    create table season_days(id uuid primary key default gen_random_uuid(),season_id uuid references seasons,
      day_number int,calendar_date date,unique(season_id,day_number));
    create table countries(id uuid primary key default gen_random_uuid(),iso_alpha2 text unique);
    create table race_categories(id uuid primary key default gen_random_uuid(),code text unique);
    create table races(id uuid primary key default gen_random_uuid(),country_id uuid references countries,slug text unique,
      name text,short_name text,status text default 'active',competition_type text,race_format text,is_grand_tour boolean,is_monument boolean);
    create table race_editions(id uuid primary key default gen_random_uuid(),race_id uuid references races,
      season_id uuid references seasons,race_category_id uuid references race_categories,edition_number int,
      display_name text not null check(btrim(display_name)<>'' and uses_roman_alphabet_name(display_name)),
      status text,registration_closes_at timestamptz,withdrawal_closes_at timestamptz,
      unique(race_id,season_id));
    ${table(core, "stages")}
    alter table stages drop constraint stages_day_unique,
      add constraint stages_names_use_roman_alphabet check (uses_roman_alphabet_name(name)),
      add column departure_at timestamptz, add column day_slot text not null,
      add column profile_type text not null check(profile_type in ('flat','sprint','hilly','mountain','cobbles','time_trial','mixed')),
      add column profile_variant text check(profile_variant in ('sprint_cobbles','selective_cobbles','hilly_cobbles','flat_hilly')),
      add constraint stages_day_slot_unique unique(race_edition_id,season_day_id,day_slot) deferrable;
    ${table(core, "stage_segments")}
    ${table(sql("20260720120000_prepare_race_simulation_foundations"), "stage_segment_primes")}
    create table national_federation_race_projects(race_id uuid references races, status text, activation_game_year int);
    ${Object.values(protections).map(([relation, key, source]) =>
      `create table ${relation}(${key} uuid references ${source === "edition_id" ? "race_editions" : "stages"},status text default 'accepted');`
    ).join("\n")}
    insert into seasons(game_year,status) values (5,'completed'), (6,'planned'), (7,'planned'), (8,'planned');
    insert into season_days(season_id,day_number,calendar_date)
      select id,n,current_date+(game_year-5)*40+n from seasons
      cross join lateral generate_series(1,case when game_year<7 then 28 else 35 end) n;
    create view fixture_stages as
      select t.*,s.game_year,e.id edition_id,r.slug,r.is_grand_tour gt,r.race_format fmt,e.display_name,
             c.code cat,country.iso_alpha2 country
      from stages t join race_editions e on e.id=t.race_edition_id join races r on r.id=e.race_id
      join race_categories c on c.id=e.race_category_id join countries country on country.id=r.country_id
      join seasons s on s.id=e.season_id;
  `);
  await db.exec(sql("20260726073000_remove_one_day_race_mountain_primes"));
}

function fixtures() {
  const catalog = [], stages = [];
  function race(slug, profiles, attrs = {}) {
    catalog.push({ slug, canonical: slug, label: slug, country: "FR", cat: "world", gt: false, monument: false,
      fmt: profiles.length > 1 ? "stage_race" : "one_day", status: "registration_open", ...attrs });
    profiles.forEach((type, i) => {
      const kind = type === "cobbled_tt" ? "individual_time_trial" : type.endsWith("trial") || type === "prologue" ? type : "road";
      const profile = type === "cobbled_tt" ? "cobbles" : kind === "road" ? type : "time_trial";
      const km = kind === "road" ? 160 : kind === "prologue" ? 8 : 32;
      const points = profiles.length > 1 && kind === "road";
      const sprint = points ? ":intermediate_sprint" : "";
      const route = profile === "mountain" || profile === "hilly"
        ? `60:flat:asphalt:0${sprint},10:climb:asphalt:5,10:descent:asphalt:-5,60:flat:asphalt:0,20:climb:asphalt:6${points ? ":1" : ""}`
        : `${km / 2}:flat:asphalt:0${sprint},${km / 2}:flat:${profile === "cobbles" ? "cobbles" : "asphalt"}:0`;
      stages.push({ slug, day: 3 + Math.floor(i / 2), slot: i % 2 ? "late" : "early", n: i + 1,
        title: profiles.length > 1 ? `Étape ${i + 1}` : slug, profile, kind, km, route, status: "planned" });
    });
  }
  race("corsa-delle-regioni", Array(12).fill("flat"), { gt: true, cat: "elite" });
  race("test-federal", ["flat"], { federal: true });
  race("test-national", ["hilly"], { competition: "national_championship" });
  race("flat-tour", ["flat", "team_time_trial", "sprint"]);
  race("rolling-tour", ["hilly", "team_time_trial", "flat", "sprint"]);
  race("pave-tour", ["cobbled_tt", "cobbles", "hilly"]);
  race("other-tour", ["prologue", "flat", "hilly", "mountain", "sprint"]);
  race("test-classic", ["hilly"]);
  // Stale segment from an older, longer itinerary.
  stages.at(-1).route += ",15:flat:asphalt:0";
  for (const key of Object.keys(protections)) race("locked-" + key, ["hilly", "individual_time_trial"]);
  return { catalog, stages };
}

async function seed({ catalog, stages }, years) {
  await db.query(`create temp table entries as select * from jsonb_to_recordset($1::jsonb) as x(
    slug text,canonical text,label text,country text,cat text,gt boolean,monument boolean,fmt text,status text,competition text,federal boolean)`,
  [JSON.stringify(catalog)]);
  await db.query(`create temp table routes as select * from jsonb_to_recordset($1::jsonb) as x(
    slug text,day int,slot text,n smallint,title text,profile text,kind text,km numeric,route text,status text,variant text)`,
  [JSON.stringify(stages)]);
  await db.exec(`
    insert into countries(iso_alpha2) select distinct country from entries on conflict do nothing;
    insert into race_categories(code) select distinct cat from entries on conflict do nothing;
    insert into races(country_id,slug,name,short_name,competition_type,race_format,is_grand_tour,is_monument)
      select c.id,x.slug,x.canonical,x.label,coalesce(x.competition,'standard'),x.fmt,x.gt,x.monument
      from entries x join countries c on c.iso_alpha2=x.country;
    insert into national_federation_race_projects select r.id,'scheduled',7 from races r join entries using(slug) where federal;
    insert into race_editions(race_id,season_id,race_category_id,edition_number,display_name,status)
      select r.id,s.id,c.id,s.game_year,x.label,case when s.game_year=5 then 'completed' else x.status end
      from entries x join races r using(slug) join race_categories c on c.code=x.cat cross join seasons s
      where s.game_year in (${years.join(",")});
    insert into stages(race_edition_id,season_day_id,day_slot,stage_number,name,profile_type,profile_variant,stage_type,distance_km,status,departure_at)
      select e.id,d.id,x.slot,x.n,x.title,x.profile,x.variant,x.kind,x.km,case when e.status='completed' then 'completed' else x.status end,
        (d.calendar_date + case x.slot when 'early' then time '14:00' else time '18:00' end) at time zone 'Europe/Paris'
      from routes x join races r using(slug) join race_editions e on e.race_id=r.id
      join season_days d on d.season_id=e.season_id and d.day_number=x.day;
    with parts as (
      select t.id,nr,string_to_array(v,':') as piece
      from fixture_stages t join routes x on x.slug=t.slug and x.n=t.stage_number
      cross join lateral unnest(string_to_array(x.route,',')) with ordinality as seg(v,nr)
    ), segments as (
      insert into stage_segments(stage_id,segment_number,distance_km,terrain_type,surface_type,average_gradient_pct)
      select id,nr,piece[1]::numeric,piece[2],piece[3],piece[4]::numeric from parts
      returning id,stage_id,segment_number
    )
    insert into stage_segment_primes(stage_segment_id,prime_type,mountain_category,points_scale)
      select g.id,case when piece[5]='intermediate_sprint' then piece[5] else 'mountain' end,
        nullif(piece[5],'intermediate_sprint'), (case piece[5]
          when 'intermediate_sprint' then array[20,17,15,13,11,10,9,8,7,6,5,4,3,2,1]
          when 'HC' then array[20,15,12,10,8,6,4,2] when '1' then array[10,8,6,4,2,1]
          when '2' then array[5,3,2,1] when '3' then array[2,1] when '4' then array[1]
        end)::smallint[]
      from segments g join parts x on x.id=g.stage_id and x.nr=g.segment_number where piece[5] is not null;
    drop table entries, routes;
    analyze stages; analyze stage_segments;
  `);
}

// Include database IDs on retries. Fresh generation may allocate new segment and prime IDs.
const digest = (where, ids = true) => value(`
  select md5(jsonb_agg(jsonb_build_array(to_jsonb(t),
    to_jsonb(g) - array['created_at'${ids ? "" : ",'id'"}],
    to_jsonb(p) - array['created_at'${ids ? "" : ",'id','stage_segment_id'"}])
    order by t.id,g.segment_number,p.prime_type)::text)
  from fixture_stages t left join stage_segments g on g.stage_id=t.id
  left join stage_segment_primes p on p.stage_segment_id=g.id where ${where}`);
const schedule = () => rows(`select id,race_edition_id,stage_number,season_day_id,day_slot,departure_at,status
  from stages order by id`);
const families = year => rows(`select slug,array_agg(profile_type order by profile_type) as profiles
  from fixture_stages where game_year=$1 and not gt group by slug order by slug`, [year]);
const invalidTotals = year => rows(`
  select t.slug,t.stage_number,t.distance_km,sum(g.distance_km) as actual
  from fixture_stages t left join stage_segments g on g.stage_id=t.id
  where t.game_year=$1 and not t.gt group by t.slug,t.stage_number,t.distance_km
  having sum(g.distance_km) is distinct from t.distance_km or min(g.segment_number) <> 1
    or count(*) <> max(g.segment_number)`, [year]);
async function metrics(year) {
  const stages = await rows(`
    select t.slug,t.stage_number,t.profile_type,t.stage_type,t.distance_km::float as km,
      count(*) filter(where p.prime_type='intermediate_sprint')::int as si,
      count(*) filter(where p.prime_type='mountain')::int as gpm,
      md5(string_agg(g.terrain_type||g.surface_type||g.average_gradient_pct||':'||g.distance_km,
        ',' order by g.segment_number)) as route
    from fixture_stages t join stage_segments g on g.stage_id=t.id
    left join stage_segment_primes p on p.stage_segment_id=g.id
    where t.game_year=$1 and not t.gt
    group by t.slug,t.stage_number,t.profile_type,t.stage_type,t.distance_km
    order by t.slug,t.stage_number`, [year]);
  const km = stages.map(t => t.km);
  return {
    stages,
    totals: {
      stages: stages.length, routes: new Set(stages.map(t => t.route)).size, distances: new Set(km).size,
      minKm: Math.min(...km), maxKm: Math.max(...km),
      si: stages.reduce((n, t) => n + t.si, 0), gpm: stages.reduce((n, t) => n + t.gpm, 0),
      ttt: stages.filter(t => t.stage_type === "team_time_trial").length,
    },
  };
}

async function testNextSnapshot(before) {
  // Carry over the S7 stage headers, not the sectors. Annual generation must rely on the
  // original baseline for distances, profiles and prizes, even after an order change.
  const first = await metrics(7);
  await db.exec(`
    insert into race_editions(race_id,season_id,race_category_id,edition_number,display_name,status)
      select e.race_id,target.id,e.race_category_id,8,e.display_name,e.status from race_editions e
      join races r on r.id=e.race_id join seasons source on source.id=e.season_id
      cross join seasons target where source.game_year=7 and target.game_year=8 and not r.is_grand_tour;
    insert into stages(race_edition_id,season_day_id,day_slot,stage_number,name,profile_type,profile_variant,stage_type,distance_km,status,departure_at)
      select e.id,d.id,x.day_slot,x.stage_number,x.name,x.profile_type,x.profile_variant,x.stage_type,x.distance_km,x.status,
        x.departure_at+(d.calendar_date-prev.calendar_date)*interval '1 day'
      from fixture_stages x join season_days prev on prev.id=x.season_day_id
      join races r using(slug) join race_editions e on e.race_id=r.id join seasons s on s.id=e.season_id
      join season_days d on d.season_id=s.id and d.day_number=prev.day_number
      where x.game_year=7 and s.game_year=8;
  `);
  const ids = await schedule();
  assert.equal(await apply(8), 489);
  assert.deepEqual(await schedule(), ids);
  assert.deepEqual(await families(8), await families(7));
  await checkRoutes(8);
  const second = await metrics(8);
  console.table({ input: before.totals, S7: first.totals, S8: second.totals });
  assert.equal(second.stages.length, before.stages.length);
  assert.equal(first.totals.si, second.totals.si);
  assert.ok(first.totals.routes > before.totals.routes && second.totals.routes > before.totals.routes);
  const changed = key => first.stages.filter((t, i) => t[key] !== second.stages[i][key]).length;
  console.log("S7 to S8 changes", { routes: changed("route"), distances: changed("km"), profiles: changed("profile_type") });
  assert.equal(changed("route"), first.totals.stages);
  assert.ok(changed("km") > 0 && changed("profile_type") > 0);
  assert.equal(first.totals.ttt, 5);
  assert.equal(second.totals.ttt, 5);
  assert.equal(first.totals.si, 105);
  for (const year of [7, 8]) {
    const invalid = await rows(`
      select t.slug,t.stage_number from fixture_stages t join stage_segments g on g.stage_id=t.id
      where t.game_year=$1 and t.profile_variant='hilly_cobbles'
      group by t.slug,t.stage_number
      having sum(g.distance_km) filter(where surface_type='cobbles') * 3 >= sum(g.distance_km)`, [year]);
    assert.deepEqual(invalid, [], "Mixed courses cannot become pure cobbled courses");
  }
  assert.equal(await apply(8), 0);
}

async function checkRoutes(year) {
  assert.deepEqual(await invalidTotals(year), [], "Route lengths or segment numbering");
  const invalid = await rows(`
    with positions as (
      select t.slug,t.stage_number,t.stage_type,t.fmt,g.id,g.terrain_type,
        lead(g.terrain_type) over (partition by g.stage_id order by g.segment_number) as upcoming
      from fixture_stages t join stage_segments g on g.stage_id=t.id where t.game_year=$1 and not t.gt
    )
    select slug,stage_number,prime_type from positions x join stage_segment_primes p on p.stage_segment_id=x.id
    where fmt<>'stage_race' or stage_type<>'road'
      or (prime_type='mountain' and (terrain_type<>'climb' or upcoming='climb' or mountain_category is null))
      or (prime_type='intermediate_sprint' and (terrain_type<>'flat' or upcoming is null))`, [year]);
  assert.deepEqual(invalid, [], "GPM must finish a climb and SI must precede the finish on flat terrain");
  const primes = await rows(`select p.prime_type,count(*)::int as n from fixture_stages t
    join stage_segments g on g.stage_id=t.id join stage_segment_primes p on p.stage_segment_id=g.id
    where t.game_year=$1 and not t.gt group by p.prime_type order by p.prime_type`, [year]);
  assert.deepEqual(primes.map(x => x.prime_type), ["intermediate_sprint", "mountain"]);
  return primes;
}

async function testCalendar() {
  const data = snapshot ? { catalog: JSON.parse(read("../.tmp-cal7/catalog.json")), stages: JSON.parse(read("../.tmp-cal7/stages.json")) }
    : fixtures();
  if (snapshot) {
    assert.equal(data.catalog.length, 492);
    assert.equal(data.stages.length, 766);
    assert.ok(data.catalog.every(x => x.signups === 0), "Expected an export without existing signups");
  }
  await seed(data, snapshot ? [7] : [5, 6, 7, 8]);
  assert.equal(await value("select count(*)::int from fixture_stages where game_year=7"), data.stages.length);
  if (!snapshot) {
    for (const [key, [relation, field, source]] of Object.entries(protections)) {
      await db.query(`insert into ${relation}(${field}) select ${source} from fixture_stages
        where game_year>=7 and slug=$1 and stage_number=2`, ["locked-" + key]);
    }
  }
  const frozen = "t.game_year < 7 or t.gt or t.slug in ('test-federal','test-national') or t.slug like 'locked-%'";
  const unchanged = await digest(frozen);
  const initialSchedule = await schedule();
  const originalFamilies = await families(7);
  const invalidBefore = (await invalidTotals(7)).length;
  const input = snapshot ? await metrics(7) : null;
  assert.ok(invalidBefore > 0, "Test must exercise stale route data");
  if (!snapshot) {
    assert.equal(await apply(5), 0);
    assert.equal(await apply(6), 0);
  }
  await db.exec("begin; savepoint fresh");
  const changed = await apply(7);
  assert.ok(changed > 0, "S7 should generate routes");
  if (snapshot) {
    assert.equal(await value("select count(distinct display_name)::int from fixture_stages where game_year=7"),
      data.catalog.length, "Each edition should have a distinct race name");
    const renamed = await value(`select count(distinct t.slug)::int from fixture_stages t
      join races r on r.slug=t.slug where t.game_year=7 and t.display_name<>r.name`);
    assert.ok(renamed > 0, "Seasonal labels should be applied to the export");
  }
  assert.deepEqual(await families(7), originalFamilies, "Each edition retains its profile mix");
  const primes = await checkRoutes(7);
  const all = await digest("t.game_year=7");
  assert.equal(await apply(7), 0, "Second pass must not rewrite a published route");
  assert.equal(await digest("t.game_year=7"), all, "No ID or content changed on retry");
  if (!snapshot) {
    const repeatable = await digest("t.game_year=7", false);
    await db.exec("rollback to fresh");
    assert.equal(await apply(7), changed);
    assert.equal(await digest("t.game_year=7", false), repeatable, "Same input must produce the same route");
    assert.ok(await apply(8) > 0);
    assert.deepEqual(await families(8), originalFamilies);
    await checkRoutes(8);
    assert.ok(await value(`select exists(select from fixture_stages a join fixture_stages b using(slug,stage_number)
      where a.game_year=7 and b.game_year=8 and a.distance_km<>b.distance_km)`), "Distances should vary between S7 and S8");
  }
  const chrono = (slug, n) => value("select stage_type from fixture_stages where game_year=7 and slug=$1 and stage_number=$2", [slug, n]);
  assert.equal(await chrono(snapshot ? "deutschland-regional-tour" : "flat-tour", 2), "individual_time_trial");
  assert.equal(await chrono(snapshot ? "aurora-borealis-tour" : "rolling-tour", 2), "team_time_trial");
  assert.equal(await chrono(snapshot ? "vuelta-de-los-caminos-blancos" : "pave-tour", snapshot ? 3 : 1), "individual_time_trial");
  assert.deepEqual(await schedule(), initialSchedule, "Stage and edition IDs, dates, slots and statuses");
  assert.equal(await digest(frozen), unchanged, "GT, historical seasons, championships, federation courses and commitments");
  await db.exec("commit");
  console.log({ editions: data.catalog.length, stages: data.stages.length, changed, invalidBefore, invalidAfter: 0, primes });
  if (snapshot) await testNextSnapshot(input);
}

async function testActiveLocal() {
  await db.exec("update seasons set status='active' where game_year=7");
  const extra = {
    catalog: ["FR", "BE", "FR"].map((country, i) => ({ country, cat: i < 2 ? "local" : "regional", fmt: "one_day",
      gt: false, monument: false, canonical: country, label: country, status: "registration_open",
      slug: i < 2 ? `local-${country.toLowerCase()}-classic-1` : "extra-regional" })),
  };
  extra.stages = extra.catalog.map(({ slug }) => ({ slug, day: 14, slot: "early", n: 1, title: slug,
    profile: "sprint", kind: "road", km: 100, route: "50:flat:asphalt:0,50:flat:asphalt:0", status: "planned" }));
  await seed(extra, [7]);
  const before = await digest("t.slug<>'local-fr-classic-1'");
  assert.equal(await apply(7), 0, "No general rewrites during active season");
  assert.ok(await apply(7, "FR") > 0);
  assert.equal(await digest("t.slug<>'local-fr-classic-1'"), before, "Only requested country's new local course may change");
  assert.equal(await apply(7, "FR"), 0);
  await checkRoutes(7);
}

try {
  await schema();
  const source = sql("20261222103500_seasonal_race_designs");
  const boundary = source.indexOf("-- Install calendar hooks");
  assert.ok(boundary > 0, "Missing hook installation marker");
  await db.exec(source.slice(0, boundary) + "\ncommit;");
  await testCalendar();
  if (!snapshot) await testActiveLocal();
  console.log("OK — seasonal course designs in isolated PostgreSQL");
} finally {
  await db.close();
}
