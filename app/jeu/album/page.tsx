import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { GameHeader } from "@/components/game/game-header";
import { canAccessCollectorAlbum } from "@/lib/game/collector-album-access";
import type { CollectorAlbumSnapshot } from "@/lib/game/collector-album";
import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getGameHeaderData } from "@/services/game-header-data";
import { CYCLO_STICKERS_RELEASE } from "@/lib/game/cyclo-stickers-release";
import { getCycloStickersLeaderboard } from "@/lib/game/cyclo-stickers-leaderboard";
import { cycloStickersObjectivesHref, getCycloStickersActionCount, getCycloStickersWorkspaceTab } from "@/lib/game/cyclo-stickers-library";
import { CycloStickersLibrary } from "@/components/game/cyclo-stickers-library";
import { CycloStickersWorkspaceNavigation } from "@/components/game/cyclo-stickers-workspace-navigation";

export const metadata: Metadata = { title: "Album de Cyclo-Stickers", robots: {index: false, follow: false} };

type AlbumParams = { saison?: string; edition?: string; onglet?: string; vue?: string; carte?: string; offre?: string };

function parseCardParam(value: string | undefined) {
  return typeof value === "string" && /^[1-9]\d{0,6}$/.test(value) ? Number(value) : undefined;
}

export default async function CollectorAlbumPage({searchParams}: {searchParams?: Promise<AlbumParams>}) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await getAuthenticatedUser(supabase);
  if (error || !user) redirect("/connexion");
  const params = await searchParams;
  if (params?.saison !== undefined && (typeof params.saison !== "string" || !/^[1-9]\d{0,3}$/.test(params.saison) || Number(params.saison) < 3)) notFound();
  if (params?.edition !== undefined && (typeof params.edition !== "string" || !/^[a-z0-9][a-z0-9_-]{2,100}$/.test(params.edition))) notFound();
  const ownerPreview = canAccessCollectorAlbum(user.id);
  const legacyS3 = params?.saison === "3";
  if (legacyS3 && (!ownerPreview || params?.edition)) notFound();
  const tab = getCycloStickersWorkspaceTab(params);
  if (!legacyS3 && CYCLO_STICKERS_RELEASE.publicReady) {
    if (params?.onglet === "succes") redirect(cycloStickersObjectivesHref());
    const { getPublicCycloStickersAlbum, getCycloStickersLibrary, getCycloStickersPendingIncomingCount } = await import("@/services/cyclo-stickers-album");
    const [editions, pendingIncomingCount] = await Promise.all([
      getCycloStickersLibrary(supabase),
      getCycloStickersPendingIncomingCount(supabase),
    ]);
    if (tab === "library") {
      const header = await getGameHeaderData(supabase, user.id);
      return <main className="min-h-screen bg-[#e8efed] text-[#172d29]">
        <GameHeader simulatorEmail={user.email} displayName={header.displayName} sponsor={header.teamSponsorVisual} maxWidth="wide" floatingChatOnMobile={false} collectorAlbumAvailable={editions.length > 0 || ownerPreview} />
        <CycloStickersWorkspaceNavigation key="library" editions={editions} tab="library" pendingIncomingCount={pendingIncomingCount ?? 0} />
        <CycloStickersLibrary editions={editions} ownerPreview={ownerPreview} />
      </main>;
    }
    // S4/S5 were both historical aliases of the real S4 collection. Keep these
    // pinned when newer albums open; future numeric aliases use collection year.
    const legacyEdition = params?.saison ? editions.find(edition => Number(params.saison) <= 5
      ? edition.sourceSeason === 4 : edition.collectionSeason === Number(params.saison)) : undefined;
    if (params?.edition && params?.saison && (!legacyEdition || params.edition !== legacyEdition.editionId)) notFound();
    const editionWithAction = editions.find(edition => (getCycloStickersActionCount(edition, tab) ?? 0) > 0);
    const selectedEdition = params?.edition ?? legacyEdition?.editionId ?? editionWithAction?.editionId ?? editions[0]?.editionId;
    const album = (params?.saison && !legacyEdition) || !selectedEdition || !editions.some(edition => edition.editionId === selectedEdition) ? null
      : await getPublicCycloStickersAlbum(supabase, selectedEdition);
    if (album) {
      const requestedTradeView = params?.vue === "recues" ? "inbox" : params?.vue === "proposer" ? "compose" : undefined;
      const card = parseCardParam(params?.carte);
      const offer = parseCardParam(params?.offre);
      const otherBoosterCount = editions.reduce((sum, edition) => sum +
        (edition.editionId === album.snapshot.edition ? 0 : (edition.unopenedBoosterCount ?? 0)), 0);
      const [{ CycloStickersPersistentAlbum }, header, leaderboard] = await Promise.all([
        import("@/components/game/cyclo-stickers-persistent-album"),
        getGameHeaderData(supabase, user.id),
        tab === "leaderboard" ? getCycloStickersLeaderboard(supabase, album.snapshot.edition) : null,
      ]);
      const routeKey = `${album.snapshot.edition}:${tab}:${params?.vue ?? ""}:${card ?? ""}:${offer ?? ""}`;
      return <main className="min-h-screen bg-[#e8efed] text-[#172d29]">
        <GameHeader simulatorEmail={user.email} displayName={header.displayName} sponsor={header.teamSponsorVisual} maxWidth="wide" floatingChatOnMobile={false} collectorAlbumAvailable />
        <CycloStickersWorkspaceNavigation key={`nav:${routeKey}`} editions={editions} tab={tab}
          selectedEditionId={album.snapshot.edition} pendingIncomingCount={pendingIncomingCount ?? 0} />
        <CycloStickersPersistentAlbum
          key={routeKey}
          authUserId={user.id}
          snapshot={album.snapshot}
          initialState={album.state}
          initialLeaderboard={leaderboard}
          initialTab={tab}
          initialTradeView={tab === "trades" ? requestedTradeView : undefined}
          initialPendingIncomingCount={pendingIncomingCount ?? undefined}
          loginBoosterProgress={album.loginBoosterProgress}
          workspace={{
            otherBoosterCount,
            initialCard: tab === "album" ? card : undefined,
            initialTarget: tab === "trades" ? card : undefined,
            initialOffer: tab === "trades" ? offer : undefined,
          }}
        />
      </main>;
    }
    // A real offer or an explicit public-edition link must never enter local test trades.
    if (!ownerPreview || params?.edition || (params?.saison && params.saison !== "4") || params?.onglet === "echanges") notFound();
  }
  if (!ownerPreview || params?.edition || (params?.saison && !["3", "4"].includes(params.saison))) notFound();
  // The explicit S3 route is the only place that loads the old prototype.
  // The default owner preview contains genuine S4 rows in its own isolated edition.
  const [{ CollectorAlbum }, { default: snapshot }, header] = await Promise.all([
    import("@/components/game/collector-album"),
    legacyS3 ? import("@/data/collector-album-pilot.json") : import("@/data/collector-album-s4-preview.json"),
    getGameHeaderData(supabase, user.id),
  ]);
  const catalogue = snapshot as CollectorAlbumSnapshot;
  if (!legacyS3 && (catalogue.sourceSeason !== 4 || catalogue.ratingsFrozenFromSeason !== 4 || catalogue.cards.length !== 72)) notFound();
  const previewTab = params?.onglet === "succes" ? "achievements" : tab === "boosters" || tab === "trades" ? tab : "album";
  return <main className="min-h-screen bg-[#e8efed] text-[#172d29]">
    <GameHeader simulatorEmail={user.email} displayName={header.displayName} sponsor={header.teamSponsorVisual} maxWidth="wide" floatingChatOnMobile={false} collectorAlbumAvailable />
    <CollectorAlbum snapshot={catalogue} storageOwnerId={user.id} initialTab={previewTab} initialIntroduction={!legacyS3&&params?.onglet==="introduction"} />
  </main>;
}
