/** Prepare and assemble bounded offline S5 export files. No database connection. */
import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { buildCompletedCycloStickersFactsCtes, buildCompletedCycloStickersQueries, readCycloStickersFactsSql } from "./export-cyclo-stickers-s4";
import { createCycloStickersS5FinalSnapshot, jerseySchema, ratingsSchema, serializeCycloStickersSnapshot } from "../lib/game/cyclo-stickers-final-snapshot";

export function buildCycloStickersS5CompletedQueries() {
  const { completedSource, completedMembers } = buildCompletedCycloStickersFactsCtes(5);
  return {
    ...buildCompletedCycloStickersQueries(5),
    "10-grand-tours.sql": readCycloStickersFactsSql("grand-tour-winners", `with ${completedSource}
      select source.id as "sourceSeasonId", edition.id as "raceEditionId", edition.display_name as "raceName",
        rider.id as "riderId", concat_ws(' ',rider.first_name,rider.last_name) as "riderName",
        team.team_id as "teamId", team.display_name as "teamName"
      from source join public.race_editions edition on edition.season_id=source.id and edition.status='completed'
      join public.races race on race.id=edition.race_id and race.is_grand_tour and race.race_format='stage_race'
      join public.race_results result on result.race_edition_id=edition.id and result.status='classified' and result.final_rank=1
      join public.race_rosters roster on roster.id=result.race_roster_id
      join public.riders rider on rider.id=roster.rider_id
      join public.race_registrations registration on registration.id=roster.race_registration_id and registration.race_edition_id=edition.id
      join public.team_seasons team on team.id=registration.team_season_id and team.season_id=source.id
      order by edition.display_name,edition.id limit 4;`, 5),
    "11-avatars.sql": readCycloStickersFactsSql("rider-avatar-identities", `with ${completedMembers}
      select rider.id as "riderId", rider.avatar_profile_key as "avatarProfileKey", rider.avatar_seed::text as "avatarSeed"
      from members join public.riders rider on rider.id=members.rider_id order by rider.id limit 66;`, 5),
  };
}

const uuid = z.uuid();
const contextSchema = z.strictObject({
  sourceSeasonId: uuid, sourceSeason: z.literal(5), sourceSeasonStatus: z.literal("completed"),
  startsOn: z.iso.date(), endsOn: z.iso.date(), capturedAt: z.iso.datetime({ offset: true }),
});
const rankingMemberSchema = z.object({ riderId: uuid });
const contractSchema = z.strictObject({
  riderId: uuid, contractId: uuid, teamId: uuid, startGameYear: z.number().int().max(5), endGameYear: z.number().int().min(5),
  status: z.enum(["active", "completed", "terminated"]), leftGameYear: z.number().int().nullable(), leftDayNumber: z.number().int().nullable(),
});
const jerseyEvidenceSchema = z.strictObject({
  sourceSeasonId: uuid, teamId: uuid, jersey: jerseySchema,
  proof: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("stage-lock"), raceEditionId: uuid, stageId: uuid }),
    z.strictObject({ kind: z.literal("pre-rollover-contract"), contractId: uuid }),
    z.strictObject({ kind: z.literal("closed-season-contract"), contractId: uuid }),
    z.strictObject({ kind: z.literal("pre-rollover-amateur") }),
  ]),
  capturedAt: z.iso.datetime({ offset: true }),
});
const avatarSchema = z.object({ riderId: uuid, avatarProfileKey: z.string().nullable(), avatarSeed: z.string().nullable() });
const galaRowSchema = z.object({ record_type: z.string(), payload: z.record(z.string(), z.unknown()) });

function requireCondition(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error(`S5 export: ${message}`);
}

function digest(value: unknown) {
  return createHash("sha256").update(serializeCycloStickersSnapshot(value)).digest("hex");
}

function uniqueBy<T, K>(rows: readonly T[], key: (row: T) => K, label: string) {
  const map = new Map(rows.map(row => [key(row), row]));
  requireCondition(map.size === rows.length, `duplicate ${label}`);
  return map;
}

function elapsedParisDate(value: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
}

function parseNumeric(value: unknown) {
  requireCondition((typeof value === "number" || typeof value === "string") && String(value).trim() !== "" && Number.isFinite(Number(value)), "missing native rating");
  return Number(value);
}

const readOnlyFactsSchema = z.array(z.record(z.string(), z.unknown()));

/** Use the pre-rollover gala extraction for S5 identity only. Its S6 jerseys are never read. */
export function assembleCompletedCycloStickersS5Source(facts: Record<string, unknown>, galaInput: unknown, evidenceInput: unknown) {
  const context = z.array(contextSchema).length(1).parse(facts.context)[0];
  const { sourceSeasonId } = context;
  const galaRows = z.array(galaRowSchema).max(10_000).parse(galaInput);
  const gala = (type: string) => galaRows.filter(row => row.record_type === type).map(row => row.payload);
  const [capture] = z.array(z.object({
    sourceSeason: z.literal(5), identitySeason: z.literal(6), readOnly: z.literal(true), capturedAt: z.iso.datetime({ offset: true }),
  })).length(1).parse(gala("capture"));
  const [active] = z.array(z.object({ game_year: z.literal(5), current_day_number: z.literal(28), id: uuid, status: z.literal("active") })).length(1).parse(gala("activeSeason"));
  requireCondition(active.id === sourceSeasonId && elapsedParisDate(capture.capturedAt) === context.endsOn, "gala identity capture does not match S5 J28");
  const identities = uniqueBy(z.array(z.object({ id: uuid, first_name: z.string().min(1), last_name: z.string().min(1), country_id: uuid })).parse(gala("rider")), row => row.id, "frozen rider identity");
  const countries = uniqueBy(z.array(z.object({ id: uuid, name: z.string().min(1), iso_alpha2: z.string().regex(/^[A-Z]{2}$/) })).parse(gala("country")), row => row.id, "country");
  const seasonTeams = uniqueBy(z.array(z.object({ team_id: uuid, season_id: uuid, display_name: z.string().min(1) })).parse(gala("teamSeason")), row => row.team_id, "S5 club");
  requireCondition([...seasonTeams.values()].every(row => row.season_id === sourceSeasonId), "mixed gala identity seasons");

  const jerseyEvidence = z.array(jerseyEvidenceSchema).min(5).max(72).parse(evidenceInput);
  requireCondition(jerseyEvidence.every(row => row.sourceSeasonId === sourceSeasonId
    && ["sponsored", "amateur"].includes(row.jersey.status)
    && elapsedParisDate(row.capturedAt) >= context.startsOn
    && (row.proof.kind === "closed-season-contract" || elapsedParisDate(row.capturedAt) <= context.endsOn)), "unverified historical jersey season");
  const jerseys = uniqueBy(jerseyEvidence, row => row.teamId, "S5 team jersey");
  const avatars = uniqueBy(z.array(avatarSchema).min(53).max(65).parse(facts.avatars), row => row.riderId, "rider avatar");
  const ratings = uniqueBy(readOnlyFactsSchema.parse(facts.ratings), row => row.riderId, "native ratings");
  const contracts = z.array(contractSchema).max(1000).parse(facts.contracts);
  const honours = readOnlyFactsSchema.max(6000).parse(facts.honours);
  const naturalizations = z.array(z.object({ riderId: uuid, sourceSeasonId: uuid, changedAt: z.iso.datetime({ offset: true }), country: z.string(), countryCode: z.string() })).max(1000).parse(facts.naturalizations);
  requireCondition(naturalizations.every(row => row.sourceSeasonId === sourceSeasonId), "mixed nationality source seasons");

  const ranking = readOnlyFactsSchema.length(50).parse(facts.ranking);
  const bonusRanking = readOnlyFactsSchema.length(3).parse(facts.bonusRanking);
  const championships = readOnlyFactsSchema.length(12).parse(facts.championships);
  const grandTours = readOnlyFactsSchema.length(3).parse(facts.grandTours);
  const selectedIds = new Set(z.array(rankingMemberSchema).parse([...ranking, ...bonusRanking, ...championships]).map(row => row.riderId));
  requireCondition(ratings.size === selectedIds.size && avatars.size === selectedIds.size, "incomplete selected-rider facts");

  function getClub(teamId: string) {
    const team = seasonTeams.get(teamId);
    const evidence = jerseys.get(teamId);
    requireCondition(team && evidence, `missing proof of the S5 identity or jersey for club ${team?.display_name ?? teamId}`);
    return { clubName: team.display_name, jersey: evidence.jersey };
  }

  const riders = [...selectedIds].sort().map(riderId => {
    const identity = identities.get(riderId);
    const native = ratings.get(riderId);
    const avatar = avatars.get(riderId);
    requireCondition(identity && native && native.sourceSeasonId === sourceSeasonId && avatar, `missing or mixed S5 rider facts for ${riderId}`);
    const originalCountry = countries.get(identity.country_id);
    requireCondition(originalCountry, `missing frozen nationality for ${identity.first_name} ${identity.last_name}`);
    const lateChange = naturalizations.filter(row => row.riderId === riderId && Date.parse(row.changedAt) > Date.parse(capture.capturedAt))
      .sort((left, right) => Date.parse(left.changedAt) - Date.parse(right.changedAt)).at(-1);
    const riderHistory = contracts.filter(row => row.riderId === riderId);
    const covering = riderHistory.filter(row => (row.leftGameYear === null || row.leftGameYear > 5) && !(row.status === "terminated" && row.leftGameYear === null));
    const ending = covering.length ? covering : riderHistory.filter(row => row.status === "completed" && row.endGameYear === 5 && row.leftGameYear === 5 && row.leftDayNumber === 28);
    const clubs = new Set(ending.map(row => row.teamId));
    requireCondition(clubs.size === 1, `ambiguous or missing final S5 club for ${identity.first_name} ${identity.last_name}`);
    const teamId = [...clubs][0];
    const { clubName, jersey } = getClub(teamId);
    return {
      id: riderId, sourceSeasonId, ratingsSeasonId: sourceSeasonId, contractSeasonId: sourceSeasonId, jerseySeasonId: sourceSeasonId,
      name: `${identity.first_name} ${identity.last_name}`, country: lateChange?.country ?? originalCountry.name,
      countryCode: lateChange?.countryCode ?? originalCountry.iso_alpha2, age: native.age,
      avatarProfileKey: avatar.avatarProfileKey, avatarSeed: avatar.avatarSeed, teamId, teamName: clubName, jersey,
      ratings: Object.fromEntries(Object.keys(ratingsSchema.shape).map(key => [key, parseNumeric(native[key])])),
      honours: honours.filter(row => row.riderId === riderId).map(({ sourceSeasonId, raceEditionId, raceName, categoryCode, kind, count, rank }) => ({
        sourceSeasonId, raceEditionId, raceName, categoryCode, kind, count, ...(rank === null ? {} : { rank }),
      })),
    };
  });
  const teams = z.array(z.object({ teamId: uuid, name: z.string() }).passthrough()).length(5).parse(facts.teams).map(row => {
    const { clubName, jersey } = getClub(row.teamId);
    requireCondition(clubName === row.name, `official final team name does not match S5 identity evidence for ${row.name}`);
    return { ...row, jerseySeasonId: sourceSeasonId, jersey };
  });
  const evidenceTimes = [capture.capturedAt, ...jerseyEvidence.map(row => row.capturedAt)].map(Date.parse);
  return {
    schemaVersion: 1, capturedAt: new Date(Math.max(Date.parse(context.capturedAt), ...evidenceTimes)).toISOString(),
    season: { id: sourceSeasonId, gameYear: 5, status: "completed", startsOn: context.startsOn, endsOn: context.endsOn },
    ranking, bonusRanking, championships, grandTours, teams, riders,
    identityCapture: {
      kind: "s5-frozen-identity-evidence", sourceSeasonId,
      capturedAt: new Date(Math.min(...evidenceTimes)).toISOString(), capturedUntil: new Date(Math.max(...evidenceTimes)).toISOString(),
      sha256: digest({ capture, identities: [...identities.values()].filter(row => selectedIds.has(row.id)), jerseyEvidence }),
    },
  };
}

async function freezeJerseyAssets(evidence: unknown, repositoryRoot: string) {
  const rows = z.array(jerseyEvidenceSchema).max(72).parse(evidence);
  const publicRoot = resolve(repositoryRoot, "public");
  const targetDir = resolve(publicRoot, "images/collector-albums/s5");
  const frozen = new Map<string, string>();
  let totalBytes = 0;
  for (const { jersey } of rows) {
    const imagePath = jersey.imagePath;
    if (!imagePath) continue;
    const existing = frozen.get(imagePath);
    if (existing) { jersey.imagePath = existing; continue; }
    const sourcePath = resolve(publicRoot, imagePath.slice(1));
    requireCondition(sourcePath.startsWith(`${publicRoot}${sep}`), "unsafe historical jersey path");
    const info = await stat(sourcePath);
    totalBytes += info.size;
    requireCondition(info.isFile() && info.size <= 2_000_000 && totalBytes <= 64_000_000, "historical assets exceed the allowed capture size");
    const extension = extname(imagePath).toLowerCase();
    requireCondition([".webp", ".png", ".jpg", ".jpeg", ".svg"].includes(extension), "unsupported jersey file extension");
    const bytes = await readFile(sourcePath);
    const file = `${createHash("sha256").update(bytes).digest("hex")}${extension}`;
    await mkdir(targetDir, { recursive: true });
    const target = resolve(targetDir, file);
    try { await writeFile(target, bytes, { flag: "wx" }); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      requireCondition((await readFile(target)).equals(bytes), "historical asset hash collision");
    }
    jersey.imagePath = `/images/collector-albums/s5/${file}`;
    frozen.set(imagePath, jersey.imagePath);
  }
  return rows;
}

async function readJson(file: string, maximumBytes = 2_000_000): Promise<unknown> {
  requireCondition((await stat(file)).size <= maximumBytes, `export too large: ${file}`);
  return JSON.parse(await readFile(file, "utf8"));
}

function rowsFrom(value: unknown) {
  return Array.isArray(value) ? value : z.object({ rows: z.array(z.unknown()) }).parse(value).rows;
}

const factFiles = {
  context: "01-context", ranking: "02-ranking", teams: "03-teams", championships: "04-championships", ratings: "05-ratings",
  honours: "06-honours", contracts: "07-contracts", naturalizations: "08-naturalizations", bonusRanking: "09-bonus-ranking",
  grandTours: "10-grand-tours", avatars: "11-avatars",
};

async function main() {
  const [mode, input, ...args] = process.argv.slice(2);
  if (mode === "final-sql" && input && args.length === 0) {
    await mkdir(resolve(input));
    const queries = buildCycloStickersS5CompletedQueries();
    for (const [file, query] of Object.entries(queries)) await writeFile(resolve(input, file), query, { flag: "wx" });
    console.log(JSON.stringify({ sourceSeason: 5, queries: Object.keys(queries).length, readOnly: true, executed: false }));
    return;
  }
  if (mode === "completed" && input && args.length === 3) {
    const [galaPath, jerseyPath, output] = args;
    const facts: Record<string, unknown> = {};
    for (const [key, file] of Object.entries(factFiles)) facts[key] = rowsFrom(await readJson(resolve(input, `${file}.json`)));
    const gala = rowsFrom(await readJson(resolve(galaPath), 16_000_000));
    const jersey = rowsFrom(await readJson(resolve(jerseyPath)));
    // Validate all selected people, jerseys and sporting facts before copying assets.
    createCycloStickersS5FinalSnapshot(assembleCompletedCycloStickersS5Source(facts, gala, jersey));
    const frozen = await freezeJerseyAssets(jersey, resolve(process.cwd()));
    const snapshot = createCycloStickersS5FinalSnapshot(assembleCompletedCycloStickersS5Source(facts, gala, frozen));
    const sha256 = digest(snapshot);
    await writeFile(resolve(output), `${JSON.stringify({ schemaVersion: 1, sourceSeasonStatus: "completed", snapshot, sha256, sealedAt: new Date().toISOString() }, null, 2)}\n`, { flag: "wx" });
    console.log(JSON.stringify({ sourceSeason: 5, collectionSeason: 6, stickers: snapshot.cards.length, sha256, published: false }));
    return;
  }
  throw Error("Usage: tsx scripts/export-cyclo-stickers-s5.ts final-sql <new-directory> | completed <facts-directory> <gala-capture.json> <jerseys.json> <new-snapshot.json>");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error instanceof Error ? error.message : "S5 export failed"); process.exitCode = 1; });
}
