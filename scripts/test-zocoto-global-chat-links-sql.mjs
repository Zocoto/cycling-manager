import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";

// Local, in-memory PostgreSQL only. No Supabase client, network or credentials.
const modulePath = process.argv[2] ?? "C:/Dev/tmp/rnd-postgres-validation/node_modules/@electric-sql/pglite/dist/index.js";
if (!isAbsolute(modulePath) || !modulePath.replaceAll("\\", "/").endsWith("/@electric-sql/pglite/dist/index.js")) {
  throw Error("An isolated local PGlite module is required.");
}
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const sql = name => readFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
function fragment(source, start, end = "$$;") {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `Missing SQL block ${start}`);
  return source.slice(from, to + end.length);
}

const zocoto = "3161715a-ad6a-4335-b820-45fc1969a849";
const fixture = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const player = fixture(1), staff = fixture(2);
const ownerUid = fixture(11), playerUid = fixture(12), staffUid = fixture(13);
const session = uid => db.query("select set_config('test.uid', $1, false)", [uid ?? ""]);
const post = (director, text, race = false) => db.query(`
  insert into public.global_chat_messages(sporting_director_id, message, source_stage_id, source_race_edition_id)
  values ($1,$2,$3,$4) returning id`, [director, text, race ? fixture(20) : null, race ? fixture(21) : null]);
const edit = (id, text) => db.query("update public.global_chat_messages set message = $2 where id = $1", [id, text]);
const dm = body => db.query("insert into public.direct_messages(body) values ($1)", [body]);
const denied = promise => assert.rejects(promise, /Seuls les liens Cyclo Stratège vers une fiche coureur, junior, équipe ou DS sont autorisés/);
const web = ["https://example.org/replay?v=2", "http://example.org", "www.example.org/video", "example.org/news"];
const internal = ["coureurs", "equipes", "centre-de-formation/development"].map(path => `https://cyclostratege.fr/jeu/${path}/${fixture(90)}`);
internal.push("/jeu/directeurs-sportifs/zocoto");

try {
  await db.exec(`
    create schema auth;
    create schema private;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('test.uid', true), '')::uuid
    $$;
    create table public.sporting_directors(id uuid primary key, auth_user_id uuid, status text, username text);
    create table private.user_game_roles(auth_user_id uuid primary key, role text, revoked_at timestamptz);
    create table public.global_chat_messages(id serial primary key, sporting_director_id uuid, message text,
      source_stage_id uuid, source_race_edition_id uuid);
    create table public.direct_messages(body text);
    insert into public.sporting_directors values
      ('${zocoto}', '${ownerUid}', 'active', 'Renamed founder'),
      ('${player}', '${playerUid}', 'active', 'Zocoto'),
      ('${staff}', '${staffUid}', 'active', 'Moderator');
    insert into private.user_game_roles(auth_user_id, role) values ('${ownerUid}', 'owner'), ('${staffUid}', 'game_staff');
  `);
  const roles = sql("20261022123001_community_staff_and_news");
  await db.exec(fragment(roles, "create function private.current_game_role()"));
  await db.exec(fragment(roles, "create function public.get_current_user_game_role()"));
  await db.exec(sql("20260930210000_allow_junior_profile_links_in_chat"));
  const triggers = sql("20260825121000_secure_chat_links_and_expose_avatars");
  await db.exec(fragment(triggers, "create trigger global_chat_messages_validate_links", ";"));
  await db.exec(fragment(triggers, "create trigger direct_messages_validate_links", ";"));

  await session(ownerUid);
  await denied(post(zocoto, web[0]));
  await db.exec(sql("20261221095000_zocoto_global_chat_links"));
  for (const url of web) {
    await post(zocoto, `Le replay ici : ${url}`);
    await denied(dm(url));
  }
  const racePost = await post(zocoto, web[0], true);
  await edit(racePost.rows[0].id, web[1]);
  await denied(post(player, web[0]));
  await dm(internal[0]);

  for (const [uid, director] of [[playerUid, player], [staffUid, staff]]) {
    await session(uid);
    for (const url of internal) await post(director, url);
    for (const url of web) await denied(post(director, url));
    await denied(post(director, `${internal[0]} ${web[0]}`, true));
    await denied(post(zocoto, web[0]));
    await denied(edit(racePost.rows[0].id, web[2]));
    const ownPost = await post(director, "Bravo !");
    await denied(edit(ownPost.rows[0].id, web[3]));
  }

  await session(null);
  await denied(post(zocoto, web[0]));
  await session(ownerUid);
  await db.query("update public.sporting_directors set status = 'inactive' where id = $1", [zocoto]);
  await denied(post(zocoto, web[0]));
  // Even a valid owner session on a different active director must not impersonate Zocoto.
  await db.query("insert into public.sporting_directors values ($1, $2, 'active', 'Other')", [fixture(3), ownerUid]);
  await denied(post(zocoto, web[0]));
  await db.query("update public.sporting_directors set status = 'active', auth_user_id = $1 where id = $2", [fixture(99), zocoto]);
  await denied(post(zocoto, web[0]));
  await session(fixture(99));
  await denied(post(zocoto, web[0]));
  console.log("OK — global chat link policy, race posts, edits, private messages, staff, inactive and forged identities.");
} finally {
  await db.close();
}
