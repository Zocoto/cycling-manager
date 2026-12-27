import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// In-memory only. FEDERATION_CALLUP_SQL_TEST_MODULE can point to an external
// PGlite dist/index.js, as in test-federation-callup-eligibility-sql.mjs.
const modulePath = process.env.FEDERATION_CALLUP_SQL_TEST_MODULE;
const { PGlite } = await import(modulePath ? pathToFileURL(modulePath).href : '@electric-sql/pglite');

function readFunction(file, name) {
  const sql = readFileSync(new URL(`../supabase/migrations/${file}.sql`, import.meta.url), 'utf8');
  const start = sql.indexOf(`create or replace function ${name}(`);
  const end = sql.indexOf('\n$$;', start);
  assert.ok(start >= 0 && end > start, `Missing ${name} in ${file}`);
  return sql.slice(start, end + 4);
}

const deadline = readFunction(
  '20261004083000_split_federation_selection_and_callup_deadlines',
  'public.get_national_federation_callup_response_closes_at',
);
const confirm = readFunction(
  '20261227193000_confirm_unanswered_federation_callups',
  'private.confirm_unanswered_federation_callups',
);
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const list = id(1), edition = id(2), country = id(3), season = id(4), registration = id(5);
const db = new PGlite();

// The two synchronization paths deliberately allow omissions. A successful
// RPC or a confirmed member does not guarantee a place on the start list.
const schema = `
  create schema private;
  create table seasons(id uuid primary key, status text, game_year int, current_day_number int);
  create table national_federation_selection_slots(
    slot_key text primary key, rider_category text, competition_code text, label text,
    test_limit integer default 8, test_editable boolean default true
  );
  create table national_federation_selection_lists(
    id uuid primary key, country_id uuid, season_id uuid, slot_key text,
    status text, published_at timestamptz, updated_at timestamptz
  );
  create table national_federation_selection_members(
    id uuid primary key, selection_list_id uuid, owner_team_id uuid, owner_director_id uuid,
    professional_rider_id uuid, junior_rider_id uuid, response_status text,
    responded_at timestamptz, created_at timestamptz default now(),
    test_reason text, test_conflict boolean default false, test_tour boolean default false,
    test_omit boolean default false
  );
  create table national_federation_journal_entries(
    country_id uuid, season_id uuid, day_number int, category text, title text,
    detail text, source_reference text unique
  );
  create table national_federation_selection_race_links(
    selection_list_id uuid primary key, race_edition_id uuid, race_registration_id uuid
  );
  create table race_registrations(id uuid primary key, race_edition_id uuid, status text);
  create table race_rosters(
    race_registration_id uuid, rider_id uuid, status text, primary key(race_registration_id,rider_id)
  );
  create table stages(race_edition_id uuid, season_day_id uuid, day_slot text, status text);
  create table development_race_editions(
    id uuid primary key, season_id uuid, start_day_number int, end_day_number int,
    status text, selection_maximum int
  );
  create table development_race_registrations(id uuid primary key, race_edition_id uuid, status text);
  create table development_race_registration_riders(registration_id uuid, academy_rider_id uuid);
  create table national_federation_junior_race_registrations(
    id uuid primary key, selection_list_id uuid, race_edition_id uuid, status text
  );
  create table national_federation_junior_race_registration_riders(
    registration_id uuid, academy_rider_id uuid, primary key(registration_id,academy_rider_id)
  );

  create function private.federation_callup_race_is_editable(uuid,text)
    returns boolean language sql stable as $$
    select $1 = '${edition}' and $2 = rider_category and test_editable
    from public.national_federation_selection_slots
  $$;
  create function get_federation_selection_rider_limit(uuid,uuid,text)
    returns integer language sql stable as $$
    select test_limit from public.national_federation_selection_slots where slot_key = $3
  $$;
  create function get_federation_callup_ineligibility_reason(uuid,timestamptz)
    returns text language sql stable as $$
    select test_reason from public.national_federation_selection_members where id = $1
  $$;
  create function has_rider_calendar_conflict_for_international_selection(uuid,uuid)
    returns boolean language sql stable as $$
    select test_conflict from public.national_federation_selection_members
    where professional_rider_id = $1 and $2 = '${edition}'
  $$;
  create function is_rider_protected_by_stage_race_for_international_selection(uuid,uuid,timestamptz default now())
    returns boolean language sql stable as $$
    select test_tour from public.national_federation_selection_members
    where professional_rider_id = $1 and $2 = '${edition}'
  $$;
  create function sync_national_federation_championship_lineup(uuid)
    returns integer language plpgsql as $$
  begin
    insert into public.race_rosters
    select '${registration}', professional_rider_id, 'confirmed'
    from public.national_federation_selection_members
    where selection_list_id = $1 and response_status = 'confirmed' and not test_omit
    on conflict do nothing;
    return (select count(*) from public.race_rosters);
  end $$;
  create function test_junior_sync() returns trigger language plpgsql as $$
  begin
    if new.junior_rider_id is not null then
      delete from public.national_federation_junior_race_registration_riders
      where registration_id = '${registration}';
      insert into public.national_federation_junior_race_registration_riders
      select '${registration}', junior_rider_id
      from public.national_federation_selection_members
      where selection_list_id = new.selection_list_id and response_status = 'confirmed' and not test_omit;
    end if;
    return new;
  end $$;
  create trigger junior_sync after update of response_status on national_federation_selection_members
  for each row execute function test_junior_sync();
  ${deadline}
  ${confirm}
`;

const member = n => id(100 + n);
const rider = n => id(200 + n);
const rows = async sql => (await db.query(sql)).rows;
const run = async (delta, target = `'${edition}'`) => {
  const departure = delta === null ? 'null' : `now() + interval '${delta}'`;
  const [result] = await rows(`
    select private.confirm_unanswered_federation_callups('${list}', ${target}, ${departure}) as n
  `);
  return result.n;
};

let passed = 0;
async function scenario(name, { junior = false, size = 1, setup = '' }, check) {
  // now() stays fixed through the test, including the exact deadline.
  await db.exec('begin');
  try {
    const slot = junior ? 'cc-junior-road' : 'cc-pro-road';
    const category = junior ? 'junior' : 'professional';
    const code = junior ? 'continental_championship_junior' : 'continental_championship';
    await db.exec(`
      insert into seasons values ('${season}', 'active', 7, 12);
      insert into national_federation_selection_slots(slot_key,rider_category,competition_code,label)
        values ('${slot}', '${category}', '${code}', 'CC');
      insert into national_federation_selection_lists values
        ('${list}', '${country}', '${season}', '${slot}', 'pending_confirmation', now()-interval '1 day', now());
      insert into national_federation_selection_members(
        id,selection_list_id,owner_team_id,owner_director_id,
        ${junior ? 'junior' : 'professional'}_rider_id,response_status
      ) values ${Array.from({ length: size }, (_, i) =>
        `('${member(i)}','${list}','${id(6)}','${id(7)}','${rider(i)}','pending')`).join(',')};
      ${junior ? `
        insert into development_race_editions values ('${edition}','${season}',12,12,'planned',8);
        insert into national_federation_junior_race_registrations values
          ('${registration}','${list}','${edition}','registered');
      ` : `
        insert into stages values ('${edition}','${id(8)}','afternoon','planned');
        insert into race_registrations values ('${registration}','${edition}','accepted');
        insert into national_federation_selection_race_links values ('${list}','${edition}','${registration}');
      `}
      ${setup}
    `);
    await check();
    passed++;
  } catch (error) {
    error.message = `${name}: ${error.message}`;
    throw error;
  } finally {
    await db.exec('rollback');
  }
}

async function expectState(statuses, registered, count, listStatus = 'finalized') {
  const members = await rows('select response_status from national_federation_selection_members order by id');
  assert.deepEqual(members.map(m => m.response_status), statuses);
  const [selection] = await rows('select status from national_federation_selection_lists');
  assert.equal(selection.status, listStatus);
  const lineup = await rows(`
    select rider_id from race_rosters where race_registration_id = '${registration}'
    union all
    select academy_rider_id from national_federation_junior_race_registration_riders
    order by 1
  `);
  assert.deepEqual(lineup.map(m => m.rider_id), registered.map(rider));
  const journal = await rows('select country_id, season_id, day_number, detail from national_federation_journal_entries');
  assert.deepEqual(journal, count > 0
    ? [{ country_id: country, season_id: season, day_number: 12, detail: `CC · ${count}` }]
    : []);
}

try {
  await db.exec(schema);
  for (const [name, setup, delta] of [
    ['S6', 'update seasons set game_year=6', '1 hour'],
    ['inactive season', "update seasons set status='completed'", '1 hour'],
    ['unpublished', 'update national_federation_selection_lists set published_at=null', '1 hour'],
    ['locked edition', 'update national_federation_selection_slots set test_editable=false', '1 hour'],
    ['CC still open', '', '1 hour 1 second'],
    ['pro start reached', '', '0 seconds'],
    ['missing departure', '', null],
  ]) {
    await scenario(name, { setup }, async () => {
      assert.equal(await run(delta), 0);
      await expectState(['pending'], [], 0, 'pending_confirmation');
    });
  }
  await scenario('draft list', { setup: "update national_federation_selection_lists set status='draft'" }, async () => {
    assert.equal(await run('1 hour'), 0);
    await expectState(['pending'], [], 0, 'draft');
  });
  await scenario('world championship deadline', {
    setup: "update national_federation_selection_slots set competition_code='world_championship'",
  }, async () => {
    assert.equal(await run('24 hours 1 second'), 0);
    assert.equal(await run('24 hours'), 1);
    await expectState(['confirmed'], [0], 1);
  });
  await scenario('finalized Nations Cup list with a pending invitation', {
    setup: `
      update national_federation_selection_lists set status='finalized';
      update national_federation_selection_slots set competition_code='nations_cup';
    `,
  }, async () => {
    assert.equal(await run('1 hour 1 second'), 0);
    assert.equal(await run('1 hour'), 1);
    await expectState(['confirmed'], [0], 1);
  });

  for (const junior of [false, true]) {
    const label = junior ? 'junior' : 'pro';
    const due = junior ? '0 seconds' : '1 hour';
    await scenario(`${label}: preserve explicit decisions and retry safely`, {
      junior, size: 6, setup: `
        update national_federation_selection_members set response_status=case id
          when '${member(1)}' then 'declined' when '${member(2)}' then 'withdrawn'
          when '${member(3)}' then 'draft' else 'ineligible' end
        where id between '${member(1)}' and '${member(4)}';
      `,
    }, async () => {
      assert.equal(await run(junior ? '1 second' : '1 hour 1 second'), 0);
      assert.equal(await run(due, 'null'), 0);
      assert.equal(await run(due), 2);
      assert.equal(await run(due), 0);
      await expectState(['confirmed','declined','withdrawn','draft','ineligible','confirmed'], [0,5], 2);
      const changed = await rows('select id from national_federation_selection_members where responded_at=now() order by id');
      assert.deepEqual(changed.map(m => m.id), [member(0), member(5)]);
    });
    await scenario(`${label}: partial start list`, {
      junior, size: 2, setup: `update national_federation_selection_members set test_omit=true where id='${member(0)}'`,
    }, async () => {
      assert.equal(await run(due), 1);
      await expectState(['ineligible','confirmed'], [1], 1);
    });
    await scenario(`${label}: empty start list must not be announced`, {
      junior, setup: 'update national_federation_selection_members set test_omit=true',
    }, async () => {
      assert.equal(await run(due), 0);
      await expectState(['ineligible'], [], 0);
    });
    await scenario(`${label}: zero quota`, {
      junior, setup: 'update national_federation_selection_slots set test_limit=0',
    }, async () => {
      assert.equal(await run(due), 0);
      await expectState(['ineligible'], [], 0);
    });
  }

  await scenario('quota includes earlier confirmations, oldest eligible pending wins', {
    size: 4, setup: `
      update national_federation_selection_slots set test_limit=2;
      update national_federation_selection_members set response_status='confirmed' where id='${member(0)}';
      update national_federation_selection_members set test_reason='injury' where id='${member(1)}';
      update national_federation_selection_members set created_at=now()-interval '1 minute' where id='${member(3)}';
    `,
  }, async () => {
    assert.equal(await run('15 minutes'), 1);
    await expectState(['confirmed','ineligible','ineligible','confirmed'], [0,3], 1);
  });

  await scenario('camp, pending club race and ineligible riders leave room for available pros', {
    size: 5, setup: `
      update national_federation_selection_slots set test_limit=1;
      update national_federation_selection_members set test_conflict=true where id='${member(0)}';
      update national_federation_selection_members set test_reason='ownership_changed' where id='${member(1)}';
      update national_federation_selection_members set test_reason='nationality_changed' where id='${member(2)}';
      insert into race_registrations values ('${id(9)}','${id(10)}','pending');
      insert into stages values ('${id(10)}','${id(8)}','afternoon','planned');
      insert into race_rosters values ('${id(9)}','${rider(3)}','selected');
    `,
  }, async () => {
    assert.equal(await run('10 minutes'), 1);
    await expectState(['ineligible','ineligible','ineligible','ineligible','confirmed'], [4], 1);
    assert.deepEqual(await rows(`select status from race_rosters where rider_id='${rider(3)}'`), [{ status: 'selected' }]);
  });

  await scenario('a protected tour in another time slot must not consume the last place', {
    size: 2, setup: `
      update national_federation_selection_slots set test_limit=1;
      update national_federation_selection_members set test_tour=true where id='${member(0)}';
      insert into race_registrations values ('${id(9)}','${id(10)}','accepted');
      insert into stages values ('${id(10)}','${id(8)}','morning','planned');
      insert into race_rosters values ('${id(9)}','${rider(0)}','confirmed');
    `,
  }, async () => {
    assert.equal(await run('30 minutes'), 1);
    await expectState(['ineligible','confirmed'], [1], 1);
    assert.deepEqual(await rows(`select status from race_rosters where rider_id='${rider(0)}'`), [{ status: 'confirmed' }]);
  });

  await scenario('junior race overlaps, age and edition limit', {
    junior: true, size: 4, setup: `
      update development_race_editions set selection_maximum=1;
      insert into development_race_editions values ('${id(10)}','${season}',10,12,'planned',8);
      insert into development_race_registrations values ('${id(9)}','${id(10)}','registered');
      insert into development_race_registration_riders values ('${id(9)}','${rider(0)}');
      update national_federation_selection_members set test_reason='junior_age' where id='${member(1)}';
    `,
  }, async () => {
    assert.equal(await run('-1 minute'), 1);
    await expectState(['ineligible','ineligible','confirmed','ineligible'], [2], 1);
  });
  console.log(`Federation silent call-ups: ${passed} SQL scenarios passed.`);
} finally {
  await db.close();
}
