import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const modulePath = process.argv[2];
assert(modulePath?.replaceAll("\\", "/").endsWith("/pglite/dist/index.js"), "Pass the local PGlite module.");
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const director = "00000000-0000-4000-8000-000000000001";
const basic = "director_custom_v1:golden.oval.side.espresso.soft.almond.brown.straight.smile.round.soft.none.none.forest.mint";
const microphone = basic.replace(".forest.", ".gala-micro-mc.");
const frame = `${basic}.gala-lights`;
const setPortrait = key => db.query("update public.sporting_directors set avatar_key=$1 where id=$2", [key, director]);
const award = key => db.query("insert into public.sporting_director_trophies values($1,$2,now())", [director, key]);

try {
  await db.exec(String.raw`
    create role anon; create role authenticated;
    create schema private;
    create table public.sporting_directors(id uuid primary key, avatar_key text);
    alter table public.sporting_directors add constraint sporting_directors_avatar_key_check check(
      avatar_key is null or split_part(avatar_key, '~halloween~', 1) = 'director_m_01' or
      (char_length(split_part(avatar_key, '~halloween~', 1)) <= 512 and
        split_part(avatar_key, '~halloween~', 1) ~ '^director_custom_v1:[a-z0-9-]+(\.[a-z0-9-]+){14}$')
    );
    create table public.sporting_director_trophies(sporting_director_id uuid, trophy_key text, claimed_at timestamptz, primary key(sporting_director_id,trophy_key));
    create table public.test_trophy_mail(trophy_key text);
    create function private.notify_sporting_director_trophy() returns trigger language plpgsql as $$
    begin
      if new.claimed_at is null then
        return new;
      end if;
      insert into public.test_trophy_mail values(new.trophy_key);
      return new;
    end;$$;
    create trigger test_trophy_mail after insert on public.sporting_director_trophies
    for each row execute function private.notify_sporting_director_trophy();
  `);
  await db.query("insert into public.sporting_directors values($1,$2)", [director, basic]);
  await db.exec(await readFile("supabase/migrations/20261205100000_prepare_gala_six_avatar_and_medals.sql", "utf8"));
  await setPortrait("director_m_01");
  await setPortrait(basic);
  await assert.rejects(() => setPortrait(microphone), /Micro du MC/);
  await assert.rejects(() => setPortrait(frame), /Maître des Lumières/);
  await award("gala_s6_pt_liege_silver");
  await assert.rejects(() => setPortrait(frame), /Maître des Lumières/);
  await award("gala_s6_pt_liege_gold");
  await setPortrait(`${frame}~halloween~moon`);
  await assert.rejects(() => setPortrait(`${frame}.extra`), /sporting_directors_avatar_key_check/);
  await award("gala_s6_micro_mc");
  await setPortrait(`${microphone}.gala-lights`);
  await award("gala_s6_ct_fleche_bronze");
  await award("el_presidente");
  assert.deepEqual((await db.query("select trophy_key from public.test_trophy_mail")).rows, [{ trophy_key: "el_presidente" }]);
  console.log("Gala avatar and medal ownership, saved portraits and consolidated mail checks passed.");
} finally {
  await db.close();
}
