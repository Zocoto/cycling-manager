import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { CyclogazetteArchiveNavigation } from "@/components/game/cyclogazette-archive-navigation";
import { CyclogazetteAwards } from "@/components/game/cyclogazette-awards";
import { CyclogazetteGamesSidebar } from "@/components/game/cyclogazette-games-sidebar";
import { CyclogazetteGalaReplays } from "@/components/game/cyclogazette-gala-replays";
import { CyclogazetteNewspaper } from "@/components/game/cyclogazette-newspaper";
import { CyclogazetteReadMarker } from "@/components/game/cyclogazette-read-marker";
import { CyclogazetteRivalries } from "@/components/game/cyclogazette-rivalries";
import { CyclogazetteSeasonQuiz } from "@/components/game/cyclogazette-season-quiz";
import { CyclogazetteSectionNavigation } from "@/components/game/cyclogazette-section-navigation";
import { CyclogazetteHiddenStickerGift, CyclogazetteStickerGift } from "@/components/game/cyclogazette-sticker-gift";
import { GameHeader } from "@/components/game/game-header";
import { MediaCenterComposer } from "@/components/game/media-center-composer";
import { CYCLO_STICKERS_RELEASE } from "@/lib/game/cyclo-stickers-release";
import {
  getCyclogazetteOpeningSourceGameYear,
  selectCyclogazetteGalaAwards,
  selectCyclogazetteOpeningAwards,
} from "@/lib/game/cyclogazette-awards";
import { getCyclogazetteIssueGameYear, isItalianGrandTourGazetteDay } from "@/lib/game/cyclogazette";
import { gameSeasonDayCount } from "@/lib/game/season-clock";
import {
  readGalaYoutubeVideoId,
} from "@/lib/game/season-finale-gala";
import {
  SEASON_FINALE_GALA_RESULTS,
  SEASON_FINALE_GALA_RESULTS_VIDEO_IDS,
} from "@/lib/game/season-finale-gala-results-data";
import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  getCyclogazetteArchive,
  getCyclogazetteCommunity,
  getCyclogazetteEditionById,
  getLatestCyclogazetteEdition,
} from "@/services/cyclogazette";
import { getCyclogazetteArticleReactions } from "@/services/cyclogazette-article-reactions";
import { getCyclogazetteGamesOverview } from "@/services/cyclogazette-games";
import { getCyclogazetteSeasonQuizOverview } from "@/services/cyclogazette-season-quiz";
import { getGameHeaderData } from "@/services/game-header-data";
import { getSeasonAwards } from "@/services/season-awards";
import { getCurrentTeamMediaCenterOverview } from "@/services/team-media-center";
import { getCurrentTeamRivalries } from "@/services/team-rivalries";
import { getGazetteCommentLanguageHints } from "@/services/gazette-comment-languages";
import { isChatTranslationConfigured } from "@/services/chat-translation-provider";

export const metadata: Metadata = {
  title: "La Cyclogazette",
  description:
    "Le journal quotidien des courses, du mercato et des directeurs sportifs de Cyclo Stratège.",
};

export default async function CyclogazettePage({
  searchParams,
}: {
  searchParams: Promise<{
    edition?: string | string[];
    article?: string | string[];
    revision?: string | string[];
    erreur?: string | string[];
    onglet?: string | string[];
  }>;
}) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await getAuthenticatedUser(supabase);
  if (error || !user) redirect("/connexion");

  const params = await searchParams;
  const requestedSection = readQuery(params.onglet);
  const activeSection = requestedSection === "awards"
    ? "awards"
    : requestedSection === "rivalites"
      ? "rivalries"
      : "journal";
  const requestedEditionId = Array.isArray(params.edition)
    ? params.edition[0]
    : params.edition;
  const [headerData, latestEdition, mediaCenterOverview, awards, rivalries] =
    await Promise.all([
      getGameHeaderData(supabase, user.id),
      activeSection === "journal"
        ? getLatestCyclogazetteEdition()
        : Promise.resolve(null),
      activeSection === "journal"
        ? getCurrentTeamMediaCenterOverview(user.id)
        : Promise.resolve(null),
      activeSection === "rivalries"
        ? Promise.resolve([])
        : getSeasonAwards(supabase),
      activeSection === "rivalries"
        ? getCurrentTeamRivalries(supabase)
        : Promise.resolve([]),
    ]);
  const [archive, requestedEdition] = await Promise.all([
    activeSection === "journal"
      ? getCyclogazetteArchive()
      : Promise.resolve([]),
    activeSection === "journal" &&
    requestedEditionId && requestedEditionId !== latestEdition?.id
      ? getCyclogazetteEditionById(requestedEditionId)
      : Promise.resolve(null),
  ]);
  const edition = requestedEdition ?? latestEdition;
  const isStickerGiftEdition = edition?.issueDate === "2026-11-07" && edition.issueNumber === 114;
  const isStickerHuntEdition = edition?.issueDate === "2026-11-14" && edition.issueNumber === 121 && edition.dayNumber === 9;
  const editionGameYear = edition ? getCyclogazetteIssueGameYear(edition.issueNumber) : null;
  const isSeasonFinaleEdition = editionGameYear !== null && edition?.dayNumber === gameSeasonDayCount(editionGameYear);
  const finaleGameYear = isSeasonFinaleEdition ? editionGameYear : null;
  // A late first reader may have triggered publication while the parallel
  // awards read was still empty. Re-read only that missing final-season set.
  const resolvedAwards = finaleGameYear && !awards.some((award) => award.gameYear === finaleGameYear)
    ? await getSeasonAwards(supabase)
    : awards;
  const previousEdition = edition
    ? archive
        .flatMap((season) => season.editions)
        .filter((entry) => entry.issueNumber < edition.issueNumber)
        .sort((left, right) => right.issueNumber - left.issueNumber)[0]
        ?? null
    : null;
  const [community, gamesOverview, seasonQuizOverview, stickerGift, articleReactions] =
    edition && latestEdition
      ? await Promise.all([
          getCyclogazetteCommunity(
            edition.id,
            user.id,
            edition.content.reactions,
          ),
          getCyclogazetteGamesOverview({
            supabase,
            edition,
            latestEditionId: latestEdition.id,
            previousIssueNumber: previousEdition?.issueNumber ?? null,
            previousEditionId: previousEdition?.id ?? null,
          }),
          getCyclogazetteSeasonQuizOverview({
            supabase,
            edition,
            latestEditionId: latestEdition.id,
          }),
          CYCLO_STICKERS_RELEASE.publicReady && (isStickerGiftEdition || isStickerHuntEdition)
            ? supabase.rpc("get_current_cyclogazette_booster_gift", { p_edition_id: edition.id })
            : null,
          getCyclogazetteArticleReactions(supabase, edition),
        ])
      : [null, null, null, null, undefined];
  const stickerGiftState = stickerGift?.error ? null : stickerGift?.data;
  const isItalianGrandTourEdition = isItalianGrandTourGazetteDay(
    edition?.dayNumber ?? 0,
  );
  const isNationsCupSpecialEdition = Boolean(
    edition?.content.nationsCupSpecial,
  );
  const openingAwards = selectCyclogazetteOpeningAwards(
    edition,
    archive,
    resolvedAwards,
  );
  const galaAwards = selectCyclogazetteGalaAwards(
    edition,
    archive,
    resolvedAwards,
  );
  const openingSourceGameYear = getCyclogazetteOpeningSourceGameYear(
    edition,
    archive,
  );
  const galaVideoIds = {
    1: readGalaYoutubeVideoId(process.env.PCM_GALA_REPLAY_YOUTUBE_URL)
      ?? SEASON_FINALE_GALA_RESULTS_VIDEO_IDS[1],
    2: readGalaYoutubeVideoId(process.env.PCM_GALA_REPLAY_YOUTUBE_URL_GROUP_2)
      ?? SEASON_FINALE_GALA_RESULTS_VIDEO_IDS[2],
  } as const;
  const galaReplays = openingSourceGameYear === 3
    ? SEASON_FINALE_GALA_RESULTS.map((group) => ({
        id: `gala-s3-group-${group.groupNumber}`,
        groupNumber: group.groupNumber,
        youtubeVideoId: galaVideoIds[group.groupNumber],
        winnerRiderId: group.rows[0].riderId,
        winnerTeamId: group.rows[0].teamId,
        winnerRiderName: group.rows[0].riderName,
        winnerTeamName: group.rows[0].teamName,
      }))
    : [];

  return (
    <main
      className={`min-h-screen text-[#082A2A] ${activeSection === "journal" && isSeasonFinaleEdition ? "bg-[#050812]" : activeSection === "journal" && isNationsCupSpecialEdition ? "bg-[#123B32]" : activeSection === "journal" && isItalianGrandTourEdition ? "bg-[#DDA6B3]" : "bg-[#D9D4C8]"}`}
    >
      <GameHeader
        simulatorEmail={user.email}
        displayName={headerData.displayName}
        sponsor={headerData.teamSponsorVisual}
        maxWidth="wide"
        gazetteIsOpen
      />
      <div className="px-2 py-5 sm:px-5 sm:py-9 lg:px-8">
        <CyclogazetteSectionNavigation activeSection={activeSection} />
        {activeSection === "awards" ? (
          <CyclogazetteAwards awards={awards} />
        ) : activeSection === "rivalries" ? (
          <CyclogazetteRivalries rivalries={rivalries} />
        ) : (
          <>
            {mediaCenterOverview ? (
              <MediaCenterComposer
                key={JSON.stringify([readQuery(params.article), readQuery(params.revision), mediaCenterOverview.recentArticles[0]])}
                overview={mediaCenterOverview}
                updated={readQuery(params.article) === "modifie"}
                success={["propose", "modifie"].includes(readQuery(params.article) ?? "")}
                errorMessage={readQuery(params.erreur)}
              />
            ) : null}
            {edition && latestEdition ? (
              <>
                <CyclogazetteReadMarker editionId={edition.id} />
                <CyclogazetteArchiveNavigation
                  seasons={archive}
                  currentEditionId={edition.id}
                  latestEditionId={latestEdition.id}
                />
                <CyclogazetteNewspaper
                  edition={edition}
                  commentTranslationEnabled={isChatTranslationConfigured()}
                  commentLanguages={getGazetteCommentLanguageHints(edition.content)}
                  community={community ?? undefined}
                  interviewReactions={community?.interviewReactions}
                  articleReactions={articleReactions}
                  stickerGift={
                    isStickerGiftEdition && (stickerGiftState === "available" || stickerGiftState === "claimed") ? (
                      <CyclogazetteStickerGift
                        key={edition.id}
                        editionId={edition.id}
                        sourceSeason={CYCLO_STICKERS_RELEASE.sourceSeason}
                        initiallyClaimed={stickerGiftState === "claimed"}
                      />
                    ) : null
                  }
                  stickerHunt={
                    isStickerHuntEdition && (stickerGiftState === "available" || stickerGiftState === "claimed") ? (
                      <CyclogazetteHiddenStickerGift
                        key={edition.id}
                        editionId={edition.id}
                        initiallyClaimed={stickerGiftState === "claimed"}
                      />
                    ) : null
                  }
                  seasonOpeningAwards={
                    galaAwards.length > 0 ? (
                      <CyclogazetteAwards awards={galaAwards} mode="gala" />
                    ) : openingAwards.length > 0 || galaReplays.length > 0 ? (
                      <>
                        {openingAwards.length > 0 ? (
                          <CyclogazetteAwards
                            awards={openingAwards}
                            mode="day-one"
                          />
                        ) : null}
                        {galaReplays.length > 0 && openingSourceGameYear ? (
                          <CyclogazetteGalaReplays
                            replays={galaReplays}
                            sourceGameYear={openingSourceGameYear}
                          />
                        ) : null}
                      </>
                    ) : null
                  }
                  seasonQuizSection={
                    seasonQuizOverview ? (
                      <CyclogazetteSeasonQuiz overview={seasonQuizOverview} />
                    ) : null
                  }
                  gamesSection={
                    gamesOverview ? (
                      <CyclogazetteGamesSidebar
                        key={edition.id}
                        overview={gamesOverview}
                      />
                    ) : null
                  }
                />
              </>
            ) : (
              <EmptyGazette />
            )}
          </>
        )}
      </div>
    </main>
  );
}

function readQuery(value: string | string[] | undefined) {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

function EmptyGazette() {
  return (
    <section className="mx-auto max-w-[1100px] border border-[#9A8A65]/40 bg-[#F4EBD2] px-6 py-20 text-center shadow-[0_35px_100px_rgba(45,34,20,0.2)] sm:px-12">
      <p className="text-[10px] font-black uppercase tracking-[0.22em] text-[#A12742]">
        La rédaction prépare sa une
      </p>
      <h1 className="mt-4 font-serif text-5xl font-black tracking-[-0.05em] sm:text-7xl">
        La Cyclogazette
      </h1>
      <p className="mx-auto mt-5 max-w-xl font-serif text-lg italic leading-7 text-[#695D43]">
        La première édition sera mise sous presse ce soir à 20 h. Revenez
        découvrir les résultats, les mouvements du mercato et les réactions des
        Directeurs Sportifs.
      </p>
    </section>
  );
}
