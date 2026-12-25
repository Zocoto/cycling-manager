"use client";

import Image from "next/image";
import styles from "./cyclogazette-newspaper.module.css";
import Link from "@/components/ui/app-link";
import { createContext, useContext, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { toggleCyclogazetteArticleReactionAction } from "@/app/jeu/gazette/actions";
import { GazetteCommentText, GazetteCommentTranslations } from "@/components/game/gazette-comment-translations";
import { getGazetteCommentSources, gazetteAnswerCommentKey, gazetteClosingCommentKey, gazetteExcerptCommentKey, gazettePressCommentKey, type GazetteCommentLanguageHints } from "@/lib/game/gazette-comment-translation";

import { AmateurTeamJersey } from "@/components/game/amateur-team-jersey";
import { RaceStageProfile } from "@/components/game/race-stage-profile";
import { SecondarySponsorJerseyOverlay } from "@/components/game/secondary-sponsor-jersey-overlay";
import { RiderAvatar } from "@/components/game/rider-avatar";
import { CyclogazetteJerseyReveal } from "@/components/game/cyclogazette-jersey-reveal";
import { SportingDirectorAvatar } from "@/components/game/sporting-director-avatar";
import { CyclogazetteCommunityPanel } from "@/components/game/cyclogazette-community";
import { CyclogazetteFinish } from "./cyclogazette-finish";
import { getMediaCenterArticlePlainText } from "@/lib/game/media-center-article";
import { MediaCenterArticleContent } from "@/components/game/media-center-article-content";
import { getGrandTourBriefs, type GrandTourBrief } from "@/lib/game/cyclogazette-briefs";
import {
  isFrenchGrandTourGazetteDay,
  isItalianGrandTourGazetteDay,
  isSpanishGrandTourGazetteDay,
} from "@/lib/game/cyclogazette";
import { isCyclogazetteSeasonTwoGalaEdition } from "@/lib/game/cyclogazette-season-quiz";
import { getCyclogazetteIssueGameYear } from "@/lib/game/cyclogazette";
import type {
  CyclogazetteCommunity,
  CyclogazetteEdition,
  CyclogazetteFeatureStory,
  CyclogazetteMediaArticle,
  CyclogazetteNationsCupMovement,
  CyclogazetteNationsCupSpecial,
  CyclogazettePreRacePressConference,
  CyclogazetteReaction,
  CyclogazetteTourSummary,
} from "@/lib/game/cyclogazette";
import {
  PRE_RACE_AMBITION_DETAILS,
  PRE_RACE_INTENT_LABELS,
} from "@/lib/game/pre-race-press";
import {
  applyCyclogazetteInterviewReactionState,
  CYCLOGAZETTE_INTERVIEW_REACTION_DEFINITIONS,
  type CyclogazetteAnswerReactionSummary,
  type CyclogazetteInterviewReactionEmoji,
  type CyclogazetteInterviewReactionState,
  type CyclogazetteInterviewReactionStates,
} from "@/lib/game/cyclogazette-interview-reactions";
import type {
  PublicGameNewsItem,
  PublicGameNewsTeamVisual,
} from "@/lib/game/public-game-news";
import {
  cyclogazetteArticleReactionKey,
  type CyclogazetteArticleReactionStates,
  type CyclogazetteArticleReactionTarget,
} from "@/lib/game/cyclogazette-article-reactions";
import { useLocale } from "@/components/i18n/locale-provider";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  localizeCyclogazetteText,
  localizePublicGameNewsItem,
} from "@/lib/i18n/cyclogazette-en";

type ItalianGazettaAdvertisement = {
  headline: string;
  copy: string;
};

type FrenchTourAdvertisement = {
  headline: string;
  copy: string;
};

type SpanishVueltaAdvertisement = {
  headline: string;
  copy: string;
};

type CyclogazetteTheme =
  | "classic"
  | "giro"
  | "tour"
  | "vuelta"
  | "gala"
  | "nations-cup";

export function CyclogazetteNewspaper({
  edition,
  community,
  interviewReactions,
  articleReactions,
  stickerGift,
  stickerHunt,
  seasonOpeningAwards,
  seasonQuizSection,
  gamesSection,
  commentLanguages,
  commentTranslationEnabled = false,
}: {
  edition: CyclogazetteEdition;
  community?: CyclogazetteCommunity;
  interviewReactions?: CyclogazetteInterviewReactionStates;
  articleReactions?: CyclogazetteArticleReactionStates;
  stickerGift?: ReactNode;
  stickerHunt?: ReactNode;
  seasonOpeningAwards?: ReactNode;
  seasonQuizSection?: ReactNode;
  gamesSection?: ReactNode;
  commentLanguages?: GazetteCommentLanguageHints;
  commentTranslationEnabled?: boolean;
}) {
  const { locale } = useLocale();
  const isEnglish = locale === "en";
  const commentSources = useMemo(() => getGazetteCommentSources(edition.content), [edition.content]);
  const {
    lead,
    raceStories,
    raceHighlights,
    mercatoStories,
    reactions,
    preRacePressConferences = [],
    tourSummaries = [],
    mediaArticles = [],
    featureStories = [],
    nationsCupSpecial,
  } = edition.content;
  const winnerStories = uniqueStories(
    [lead, ...raceStories].filter(
      (item): item is PublicGameNewsItem => item?.kind === "victory",
    ),
  );
  const frontPageLead = winnerStories[0] ?? lead;
  // Publication freezes the columns in submission order, including for archives.
  const [coverArticle, ...otherArticles] = mediaArticles;
  const excerpt = coverArticle ? columnExcerpt(coverArticle) : undefined;
  const illustratedColumn = !excerpt && coverArticle?.blocks?.some((block) => block.type === "image");
  const showLead = frontPageLead && !nationsCupSpecial &&
    (!coverArticle || (frontPageLead.kind === "victory" && !illustratedColumn));
  const additionalWinners = showLead ? winnerStories.slice(1) : winnerStories;
  const frontCount = nationsCupSpecial ? 0 : coverArticle && (showLead || illustratedColumn) ? 3 : 2;
  const featuredIds = new Set(winnerStories.map((item) => item.id));
  if (showLead) featuredIds.add(frontPageLead.id);
  // A transfer or a race report that previously led the issue moves to its desk.
  const fallback = coverArticle && lead && lead.kind !== "victory" ? lead : null;
  const roadStories = uniqueStories([
    ...(fallback?.kind === "race_recap" ? [fallback] : []),
    ...raceHighlights,
    ...raceStories,
  ]).filter((item) => !featuredIds.has(item.id));
  const transfers = uniqueStories([
    ...(fallback && fallback.kind !== "race_recap" ? [fallback] : []),
    ...mercatoStories,
  ]).filter((item) => !featuredIds.has(item.id));
  const roadTitle = isEnglish ? "Road warriors" : "Les forçats de la route";
  const marketTitle = isEnglish ? "Transfer notebook" : "Le carnet du mercato";
  const columns = [
    {
      desk: "road",
      title: roadTitle,
      eyebrow: roadTitle,
      heading: isEnglish ? "The riders who made the race" : "Ceux qui ont animé la course",
      more: isEnglish ? "More racing news" : "La suite des courses",
      stories: roadStories,
    },
    {
      desk: "market",
      title: marketTitle,
      eyebrow: isEnglish ? "News in brief" : "Télégrammes",
      heading: marketTitle,
      more: isEnglish ? "More transfers" : "La suite du mercato",
      stories: transfers,
    },
  ].filter(({ stories }) => stories.length > 0);
  const gameYear = getCyclogazetteIssueGameYear(edition.issueNumber);
  const isItalianGrandTourEdition = isItalianGrandTourGazetteDay(edition.dayNumber, gameYear);
  const isFrenchGrandTourEdition = isFrenchGrandTourGazetteDay(
    edition.dayNumber, gameYear,
  );
  const isSpanishGrandTourEdition = isSpanishGrandTourGazetteDay(
    edition.dayNumber, gameYear,
  );
  const isSeasonTwoGalaEdition = isCyclogazetteSeasonTwoGalaEdition({
    gameYear,
    dayNumber: edition.dayNumber,
  });
  const isNationsCupSpecialEdition = Boolean(nationsCupSpecial);
  const keepSpecialSubtitle = isNationsCupSpecialEdition || isSeasonTwoGalaEdition || Boolean(seasonQuizSection);
  const isSportsDailyEdition =
    isFrenchGrandTourEdition || isSpanishGrandTourEdition;
  const gazetteTheme: CyclogazetteTheme = isSeasonTwoGalaEdition
    ? "gala"
    : isNationsCupSpecialEdition
      ? "nations-cup"
    : isItalianGrandTourEdition
    ? "giro"
    : isFrenchGrandTourEdition
      ? "tour"
      : isSpanishGrandTourEdition
        ? "vuelta"
        : "classic";
  const newspaperName = isSeasonTwoGalaEdition
    ? isEnglish
      ? "The Cyclogazette Gala"
      : "La Cyclogazette Gala"
    : isNationsCupSpecialEdition
      ? isEnglish
        ? "The Cyclogazette Nations Cup"
        : "La Cyclogazette Nations Cup"
    : isItalianGrandTourEdition
    ? "Cyclo Gazetta"
    : isSpanishGrandTourEdition
      ? "CICLO MARCA"
      : isEnglish
        ? "The Cyclogazette"
        : "La Cyclogazette";
  const italianAdvertisement = getItalianGazettaAdvertisement(
    edition.issueNumber,
    isEnglish,
  );
  const frenchAdvertisement = getFrenchTourAdvertisement(
    edition.issueNumber,
    isEnglish,
  );
  const spanishAdvertisement = getSpanishVueltaAdvertisement(
    edition.issueNumber,
    isEnglish,
  );
  const newspaperStyle = getCyclogazetteThemeStyle(gazetteTheme);

  return (
    <ArticleReactionProvider key={edition.id} editionId={edition.id} initial={articleReactions}>
    <GazetteCommentTranslations editionId={edition.id} sources={commentSources} languages={commentLanguages ?? {}} enabled={commentTranslationEnabled}>
    <article
      aria-label={`${newspaperName} ${isEnglish ? "issue" : "numéro"} ${edition.issueNumber}`}
      data-gazette-theme={gazetteTheme}
      className="relative mx-auto max-w-[1380px] overflow-hidden border border-[var(--gazette-rule)]/40 bg-[var(--gazette-paper)] text-[var(--gazette-ink)] shadow-[0_35px_100px_rgba(20,20,20,0.25)]"
      style={newspaperStyle}
    >
      {isSeasonTwoGalaEdition ? (
        <div
          aria-hidden="true"
          data-gazette-gala-lights="true"
          className="h-2 bg-[linear-gradient(90deg,#5D4616,#F2D88D,#8C6922,#F2D88D,#5D4616)]"
        />
      ) : isNationsCupSpecialEdition ? (
        <div
          aria-hidden="true"
          data-gazette-nations-cup-ribbon="true"
          className="grid h-2 grid-cols-7"
        >
          <span className="bg-[#173F35]" />
          <span className="bg-[#D6B247]" />
          <span className="bg-[#A62F3B]" />
          <span className="bg-[#F4E7C5]" />
          <span className="bg-[#173F35]" />
          <span className="bg-[#D6B247]" />
          <span className="bg-[#A62F3B]" />
        </div>
      ) : isItalianGrandTourEdition ? (
        <div
          aria-hidden="true"
          data-gazetta-tricolore="true"
          className="grid h-2 grid-cols-3"
        >
          <span className="bg-[#009246]" />
          <span className="bg-[#F7F7F2]" />
          <span className="bg-[#CE2B37]" />
        </div>
      ) : isFrenchGrandTourEdition ? (
        <div
          aria-hidden="true"
          data-gazette-tricolore="france"
          className="grid h-2 grid-cols-3"
        >
          <span className="bg-[#163B73]" />
          <span className="bg-[#F7F7F4]" />
          <span className="bg-[#E30613]" />
        </div>
      ) : isSpanishGrandTourEdition ? (
        <div
          aria-hidden="true"
          data-gazette-tricolore="spain"
          className="grid h-2 grid-cols-[1fr_1.6fr_1fr]"
        >
          <span className="bg-[#AA151B]" />
          <span className="bg-[#F1BF00]" />
          <span className="bg-[#AA151B]" />
        </div>
      ) : null}
      <header className="border-b-4 border-double border-[var(--gazette-ink)] px-4 py-3 sm:px-6 sm:py-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-y border-[var(--gazette-ink)]/45 py-2 text-[9px] font-black uppercase tracking-[0.2em] sm:text-[10px]">
          <span>
            {isSeasonTwoGalaEdition
              ? isEnglish
                ? "Special edition · Gala night"
                : "Édition spéciale · Soirée de gala"
              : isNationsCupSpecialEdition
                ? isEnglish
                  ? "Special edition · Nations Cup final"
                  : "Édition spéciale · Finale de la Nations Cup"
              : isItalianGrandTourEdition
              ? "Edizione rosa · Il giornale del Giro"
              : isFrenchGrandTourEdition
                ? isEnglish
                  ? "Special edition · The Tour daily"
                  : "Édition spéciale · Le quotidien du Tour"
                : isSpanishGrandTourEdition
                  ? isEnglish
                    ? "Red edition · The Vuelta daily"
                    : "Edición roja · El diario de la Vuelta"
              : isEnglish
                ? "The peloton's daily newspaper"
                : "Le journal quotidien du peloton"}
          </span>
          <span>
            {isEnglish ? "Season" : "Saison"} {edition.seasonName} · {isEnglish ? "Day" : "Jour"} {edition.dayNumber}
          </span>
          <span>{formatIssueDate(edition.issueDate, locale)} · {isEnglish ? "8 pm edition" : "Édition de 20 h"}</span>
        </div>
        <div className={styles.masthead}>
          <p className="hidden text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--gazette-muted)] sm:block">
            {isSeasonTwoGalaEdition
              ? isEnglish
                ? "Awards · Season quiz · Final races"
                : "Trophées · Quiz de la saison · Dernières courses"
              : isNationsCupSpecialEdition
                ? isEnglish
                  ? "Champion · Promotions · Relegations"
                  : "Vainqueur · Montées · Descentes"
              : isFrenchGrandTourEdition
              ? isEnglish
                ? "The Tour · Exclusive · Live"
                : "Le Tour · Exclusif · Direct"
              : isSpanishGrandTourEdition
                ? isEnglish
                  ? "La Vuelta · Exclusive · Live"
                  : "La Vuelta · Exclusiva · En directo"
              : isEnglish
                ? "Racing · Transfers · Behind the scenes"
                : "Courses · Mercato · Coulisses"}
          </p>
          <h1
            data-gazette-masthead={
              isFrenchGrandTourEdition
                ? "tour"
                : isSpanishGrandTourEdition
                  ? "vuelta"
                  : undefined
            }
            className={`text-center font-black leading-none ${
              isSportsDailyEdition
                ? "-skew-x-3 text-3xl uppercase italic tracking-[-0.075em] text-[var(--gazette-accent)] sm:-skew-x-6 sm:text-7xl lg:text-8xl"
                : "font-serif text-5xl tracking-[-0.055em] sm:text-7xl lg:text-8xl"
            }`}
          >
            {isSeasonTwoGalaEdition
              ? newspaperName.toUpperCase()
              : isSportsDailyEdition
              ? newspaperName.toUpperCase()
              : newspaperName}
          </h1>
          <div className={stickerHunt ? "relative flex items-center justify-center gap-1 sm:justify-end" : "contents"}>
            <p className="text-center text-[10px] font-black uppercase tracking-[0.16em] text-[var(--gazette-accent)] sm:text-right">
              {isSeasonTwoGalaEdition
                ? `${isEnglish ? "Gala issue" : "Numéro de gala"} · N° ${edition.issueNumber}`
                : isNationsCupSpecialEdition
                  ? `${isEnglish ? "Nations Cup issue" : "Numéro Nations Cup"} · N° ${edition.issueNumber}`
                : isItalianGrandTourEdition
                ? `Edizione rosa · N° ${edition.issueNumber}`
                : isFrenchGrandTourEdition
                  ? `${isEnglish ? "Tour issue" : "Numéro du Tour"} · N° ${edition.issueNumber}`
                  : isSpanishGrandTourEdition
                    ? `${isEnglish ? "Red issue" : "Edición roja"} · N° ${edition.issueNumber}`
                : `N° ${edition.issueNumber}`}
            </p>
            {stickerHunt}
          </div>
        </div>
        {edition.subtitle.trim() && (keepSpecialSubtitle || (!coverArticle && edition.subtitle.trim() !== frontPageLead?.title.trim())) ? (
          <p className="border-t border-[var(--gazette-ink)]/40 pt-3 text-center font-serif text-lg font-black italic sm:text-2xl">
            {localizeCyclogazetteText(edition.subtitle, locale)}
          </p>
        ) : null}
      </header>

      {stickerGift}

      {isSportsDailyEdition ? (
        <div
          data-gazette-tour-rubriques={
            isSpanishGrandTourEdition ? "vuelta" : "true"
          }
          className="grid grid-cols-2 bg-[var(--gazette-accent)] text-center text-[9px] font-black uppercase tracking-[0.16em] text-white sm:grid-cols-4 sm:text-[10px]"
        >
          {(isSpanishGrandTourEdition
            ? isEnglish
              ? ["The stage", "Red jersey", "The favourites", "The paddock"]
              : ["La etapa", "Maillot rojo", "Los favoritos", "El paddock"]
            : isEnglish
              ? ["The stage", "Yellow jersey", "The French", "Behind the scenes"]
              : ["L’étape", "Maillot jaune", "Les Français", "Les coulisses"]
          ).map((rubrique) => (
            <span
              key={rubrique}
              className="border-r border-white/35 px-3 py-2 last:border-r-0"
            >
              {rubrique}
            </span>
          ))}
        </div>
      ) : null}

      {seasonOpeningAwards}

      {seasonQuizSection}

      <main className={styles.paper}>
        {nationsCupSpecial ? <NationsCupFrontPage special={nationsCupSpecial} /> : null}
        {!nationsCupSpecial || coverArticle ? (
          <section
            aria-label={isEnglish ? "Front page" : "La Une"}
            className={styles.front}
          >
            <div data-gazette-column="lead" className={styles.centre}>
              {coverArticle ? <MediaColumn article={coverArticle} cover excerpt={excerpt} /> : null}
              {showLead ? (
                <LeadStory item={frontPageLead} secondary={Boolean(coverArticle)} />
              ) : !coverArticle ? <QuietNewsroom /> : null}
            </div>
            {frontCount > 0 ? columns.map(({ desk, title, more, stories }) => (
              <section key={desk} data-gazette-column={desk} className={styles.rail}>
                <h2>{title}</h2>
                {stories.slice(0, frontCount).map((item) => (
                  <NewsBrief key={item.id} item={item} showRaceEvent={desk === "road"} />
                ))}
                {stories.length > frontCount ? (
                  <a href={`#gazette-${desk}`} className={styles.more}>
                    {more} <span aria-hidden="true">↓</span>
                  </a>
                ) : null}
              </section>
            )) : null}
          </section>
        ) : null}

        {otherArticles.length > 0 ? (
          <section className={styles.section}>
            <SectionTitle
              eyebrow={isEnglish ? "From the peloton" : "Les tribunes du peloton"}
              title={isEnglish ? "The teams have their say" : "La parole aux équipes"}
              sportsDaily={isSportsDailyEdition}
            />
            <div className={styles.letters}>
              {otherArticles.map((article) => <MediaColumn key={article.id} article={article} />)}
            </div>
          </section>
        ) : null}

        {additionalWinners.length > 0 ? (
          <section className={styles.section}>
            {nationsCupSpecial ? (
              <SectionTitle
                eyebrow={isEnglish ? "Five finals" : "Les cinq finales"}
                title={isEnglish ? "The riders who won their table" : "Les coureurs vainqueurs de leur table"}
              />
            ) : (
              <SectionTitle
                eyebrow={isEnglish ? "Results" : "Résultats"}
                title={isEnglish ? "Today's stage winners" : "Les vainqueurs des étapes"}
                sportsDaily={isSportsDailyEdition}
              />
            )}
            <div className={styles.results}>
              {additionalWinners.map((item, index) => (
                index === 0 && !showLead && !nationsCupSpecial
                  ? <LeadStory key={item.id} item={item} secondary />
                  : <WinnerCard key={item.id} item={item} />
              ))}
            </div>
          </section>
        ) : null}

        {tourSummaries.length > 0 ? (
          <section className="mt-8 border-t-4 border-double border-[var(--gazette-ink)] pt-5">
            <SectionTitle
              eyebrow={isEnglish ? "Today's jerseys" : "Les maillots du jour"}
              title={isEnglish ? "Stage-race round-up" : "Le point sur les tours"}
              sportsDaily={isSportsDailyEdition}
            />
            <div className={styles.tours}>
              {tourSummaries.map((tour) => (
                <TourClassificationCard
                  key={`${tour.raceName}:${tour.stageLabel}`}
                  tour={tour}
                />
              ))}
            </div>
          </section>
        ) : null}

        {nationsCupSpecial ? (
          <NationsCupMovementsArticle special={nationsCupSpecial} />
        ) : null}

        {columns.map(({ desk, eyebrow, heading, stories }) => stories.length > frontCount ? (
          <section key={desk} id={`gazette-${desk}`} className={styles.section}>
            <SectionTitle eyebrow={eyebrow} title={heading} sportsDaily={isSportsDailyEdition} />
            <div className={styles.briefs}>
              {stories.slice(frontCount).map((item) => (
                <NewsBrief key={item.id} item={item} showRaceEvent={desk === "road"} />
              ))}
            </div>
          </section>
        ) : null)}

        {preRacePressConferences.length > 0 ? (
          <section
            data-pre-race-press="true"
            className="mt-8 border-t-4 border-double border-[var(--gazette-ink)] pt-5"
          >
            <SectionTitle
              eyebrow={isEnglish ? "Before the start" : "Avant le départ"}
              title={
                isEnglish
                  ? "The SDs declare their intentions"
                  : "Les DS annoncent la couleur"
              }
              sportsDaily={isSportsDailyEdition}
            />
            <p className="mt-3 max-w-4xl font-serif text-sm italic leading-5 text-[var(--gazette-muted)]">
              {isEnglish
                ? "Ambitions, leaders and tactical promises: the statements made before today's races enter the public record."
                : "Ambitions, leaders et promesses tactiques : les déclarations faites avant les courses du jour entrent dans la chronique du peloton."}
            </p>
            <div className={styles.voices}>
              {preRacePressConferences.map((conference) => (
                <PreRacePressCard
                  key={conference.conferenceId}
                  conference={conference}
                />
              ))}
            </div>
          </section>
        ) : null}

        <section className="mt-8 border-t-4 border-double border-[var(--gazette-ink)] pt-5">
          <SectionTitle
            eyebrow={isEnglish ? "After the finish" : "Après l’arrivée"}
            title={isEnglish ? "The microphone goes to the SDs" : "Le micro aux DS"}
            sportsDaily={isSportsDailyEdition}
          />
          {reactions.length > 0 ? (
            <div className={styles.voices}>
              {reactions.map((reaction) => (
                <InterviewReactionCard
                  key={reaction.interviewId}
                  reaction={reaction}
                  interaction={
                    interviewReactions?.[reaction.interviewId] ??
                    community?.interviewReactions[reaction.interviewId]
                  }
                />
              ))}
            </div>
          ) : (
            <p className="mt-4 border-y border-[var(--gazette-rule)]/35 py-5 font-serif text-sm italic text-[var(--gazette-muted)]">
              {isEnglish
                ? "No statement reached the newsroom before the deadline."
                : "Aucune déclaration n’est parvenue à la rédaction avant le bouclage."}
            </p>
          )}
        </section>



        {featureStories.length > 0 ? (
          <EditorialFeatureSection
            stories={featureStories}
            sportsDaily={isSportsDailyEdition}
          />
        ) : null}

        {isItalianGrandTourEdition ? (
          <ItalianGazettaChronicle incidents={getGrandTourBriefs("italy", edition, isEnglish)} />
        ) : null}
        {isFrenchGrandTourEdition ? (
          <FrenchTourChronicle briefs={getGrandTourBriefs("france", edition, isEnglish)} />
        ) : null}
        {isSpanishGrandTourEdition ? (
          <SpanishVueltaChronicle briefs={getGrandTourBriefs("spain", edition, isEnglish)} />
        ) : null}
      </main>

      <aside className="mx-5 border-y-2 border-dashed border-[var(--gazette-rule)]/60 bg-[var(--gazette-aside)] px-5 py-4 text-center sm:mx-8">
        <p className="text-[8px] font-black uppercase tracking-[0.22em] text-[var(--gazette-muted)]">
          {isItalianGrandTourEdition
            ? "Pubblicità italiana"
            : isFrenchGrandTourEdition
              ? isEnglish
                ? "The Tour advertisement"
                : "La réclame du Tour"
              : isSpanishGrandTourEdition
                ? isEnglish
                  ? "The Vuelta advertisement"
                  : "Publicidad de la Vuelta"
            : isEnglish
              ? "Partner message"
              : "Annonce partenaire"}
        </p>
        <p className="mt-1 font-serif text-lg font-black">
          {isItalianGrandTourEdition
            ? italianAdvertisement.headline
            : isFrenchGrandTourEdition
              ? frenchAdvertisement.headline
              : isSpanishGrandTourEdition
                ? spanishAdvertisement.headline
            : mediaArticles.find((article) => article.sponsorName)?.sponsorName
              ? isEnglish
                ? `${mediaArticles.find((article) => article.sponsorName)?.sponsorName} supports ${mediaArticles.find((article) => article.sponsorName)?.teamName}'s project.`
                : `${mediaArticles.find((article) => article.sponsorName)?.sponsorName} soutient le projet de ${mediaArticles.find((article) => article.sponsorName)?.teamName}.`
              : edition.issueNumber % 2 === 0
                ? isEnglish
                  ? "Ride further: Altitude bottles stay cool all the way to the summit."
                  : "Roulez plus loin : les bidons Altitude gardent le frais jusqu’au sommet."
                : isEnglish
                  ? "Roue Libre Workshop · one free service with every new beginning."
                  : "Atelier Roue Libre · une révision offerte à chaque nouveau départ."}
        </p>
        {isItalianGrandTourEdition ||
        isFrenchGrandTourEdition ||
        isSpanishGrandTourEdition ? (
          <p className="mx-auto mt-1 max-w-3xl font-serif text-sm italic text-[var(--gazette-muted)]">
            {isItalianGrandTourEdition
              ? italianAdvertisement.copy
              : isFrenchGrandTourEdition
                ? frenchAdvertisement.copy
                : spanishAdvertisement.copy}
          </p>
        ) : null}
      </aside>
      {gamesSection ? (
        <section
          aria-label={isEnglish ? "Games and daily poll" : "Jeux et sondage du jour"}
          className="mx-5 mt-7 border-y-4 border-double border-[var(--gazette-ink)] sm:mx-8"
        >
          {gamesSection}
        </section>
      ) : null}
      {community ? (
        <CyclogazetteCommunityPanel
          editionId={edition.id}
          community={community}
        />
      ) : null}

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t-4 border-double border-[var(--gazette-ink)] px-5 py-3 text-[9px] font-bold uppercase tracking-[0.14em] text-[var(--gazette-muted)] sm:px-8">
        <span>
          {newspaperName} · {isEnglish ? "All the news from the world of Cyclo Stratège" : "Toute l’actualité du monde de Cyclo Stratège"}
        </span>
        <span>{isEnglish ? "Next edition tomorrow at 8 pm" : "Prochaine édition demain à 20 h"}</span>
      </footer>
    </article>
    </GazetteCommentTranslations>
    </ArticleReactionProvider>
  );
}

function NationsCupFrontPage({
  special,
}: {
  special: CyclogazetteNationsCupSpecial;
}) {
  const { locale } = useLocale();
  const isEnglish = locale === "en";
  const winnerCode = special.winner.countryCode.toLowerCase();

  return (
    <section data-gazette-nations-cup-frontpage="true">
      <SectionTitle
        eyebrow={isEnglish ? "Front page · Nations Cup" : "La Une · Nations Cup"}
        title={
          isEnglish
            ? "A nation at the top of the world"
            : "Une nation sur le toit de la Nations Cup"
        }
      />
      <Link
        href="/jeu/nations-cup"
        className="group relative mt-4 block min-h-[470px] overflow-hidden border-2 border-[var(--gazette-ink)] bg-[#0B2C25] text-white sm:min-h-[560px]"
      >
        <Image
          src={special.illustrationPath}
          alt={
            isEnglish
              ? "An international peloton racing beneath national flags"
              : "Un peloton international lancé sous les drapeaux nationaux"
          }
          fill
          priority
          sizes="(max-width: 768px) 100vw, 1280px"
          className="object-cover object-center transition duration-700 group-hover:scale-[1.015]"
        />
        <span
          aria-hidden="true"
          className="absolute inset-0 bg-[linear-gradient(180deg,rgba(5,22,18,.2)_0%,rgba(5,22,18,.12)_32%,rgba(5,22,18,.93)_100%)]"
        />
        <span
          aria-hidden="true"
          className="absolute inset-0 bg-[linear-gradient(90deg,rgba(4,20,17,.82)_0%,rgba(4,20,17,.18)_58%,rgba(4,20,17,.06)_100%)]"
        />

        <div className="absolute inset-x-0 bottom-0 p-3 sm:p-8 lg:p-10">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-4xl">
              <div className="flex flex-wrap items-center gap-3">
                <span className="rounded-full border border-white/35 bg-black/30 px-3 py-1 text-[9px] font-black uppercase tracking-[0.2em] text-[#F4D978] backdrop-blur-sm">
                  {isEnglish ? "Division 1 champion" : "Vainqueur de la Division 1"}
                </span>
                <span
                  role="img"
                  aria-label={`${isEnglish ? "Flag of" : "Drapeau"} ${special.winner.countryName}`}
                  className={`fi fi-${winnerCode} text-2xl shadow-[0_2px_8px_rgba(0,0,0,.4)]`}
                />
              </div>
              <h2 className="mt-3 max-w-4xl font-serif text-4xl font-black leading-[0.88] tracking-[-0.05em] text-white drop-shadow-[0_3px_8px_rgba(0,0,0,.6)] sm:text-6xl lg:text-7xl">
                {special.winner.countryName}
                <span className="mt-2 block text-[0.55em] leading-none text-[#F4D978]">
                  {isEnglish
                    ? "wins the Nations Cup"
                    : "remporte la Nations Cup"}
                </span>
              </h2>
            </div>

            <dl className="grid w-full grid-cols-3 sm:w-auto sm:min-w-[260px] divide-x divide-white/25 border border-white/25 bg-[#061D18]/80 text-center backdrop-blur-sm">
              <NationsCupHeroMetric
                label={isEnglish ? "Points" : "Points"}
                value={special.winner.points}
              />
              <NationsCupHeroMetric
                label={isEnglish ? "Wins" : "Victoires"}
                value={special.winner.wins}
              />
              <NationsCupHeroMetric
                label={isEnglish ? "Podiums" : "Podiums"}
                value={special.winner.podiums}
              />
            </dl>
          </div>
          <p className="mt-5 text-[10px] font-black uppercase tracking-[0.18em] text-[#F4E7C5]">
            {isEnglish
              ? "Full results and every division"
              : "Tous les résultats et toutes les divisions"} {" "}
            →
          </p>
        </div>
      </Link>
      <ArticleReactions id="feature:nations-cup-champion" />
    </section>
  );
}

function NationsCupHeroMetric({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <div className="px-1 py-3 sm:px-4">
      <dt className="text-[8px] font-black uppercase tracking-[0.16em] text-[#D7E7DF]">
        {label}
      </dt>
      <dd className="mt-1 font-serif text-2xl font-black text-white">{value}</dd>
    </div>
  );
}

function NationsCupMovementsArticle({
  special,
}: {
  special: CyclogazetteNationsCupSpecial;
}) {
  const { locale } = useLocale();
  const isEnglish = locale === "en";
  const headlinePromotions = selectHeadlineMovements(
    special.promotions,
    "promotion",
  );
  const headlineRelegations = selectHeadlineMovements(
    special.relegations,
    "relegation",
  );

  return (
    <section
      data-gazette-nations-cup-movements="true"
      className="mt-8 border-t-4 border-double border-[var(--gazette-ink)] pt-5"
    >
      <SectionTitle
        eyebrow={isEnglish ? "Next season" : "La saison prochaine"}
        title={
          isEnglish
            ? "The Nations Cup changes floors"
            : "La Nations Cup change d’étage"
        }
      />
      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(290px,.7fr)]">
        <article className="border-l-4 border-[var(--gazette-accent)] bg-[var(--gazette-card)] p-5 sm:p-6">
          <p className="font-serif text-base font-medium leading-7 text-[var(--gazette-body)]">
            {isEnglish
              ? `The final table confirms ${special.promotions.length} promotions and ${special.relegations.length} relegations. The Division 2 leaders earn their place among the elite, while the bottom four in Division 1 drop one tier.`
              : `Le classement final acte ${special.promotions.length} montées et ${special.relegations.length} descentes. Les têtes d’affiche de Division 2 gagnent leur place dans l’élite, tandis que les quatre derniers de Division 1 descendent d’un étage.`}
          </p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <MovementColumn
              label={isEnglish ? "Promoted" : "Ils montent"}
              movements={headlinePromotions}
              tone="promotion"
            />
            <MovementColumn
              label={isEnglish ? "Relegated" : "Ils descendent"}
              movements={headlineRelegations}
              tone="relegation"
            />
          </div>
          <p className="mt-5 border-t border-[var(--gazette-rule)]/35 pt-4 font-serif text-sm italic leading-6 text-[var(--gazette-muted)]">
            {isEnglish
              ? "Groups A, B and C will be reseeded in a balanced snake order once the new season opens."
              : "Les groupes A, B et C seront ensuite recomposés à l’ouverture de la nouvelle saison par un tirage en serpentin équilibré."}
          </p>
        </article>

        <aside className="border border-[var(--gazette-rule)]/45 bg-[var(--gazette-card-soft)] p-5">
          <p className="text-[9px] font-black uppercase tracking-[0.18em] text-[var(--gazette-accent)]">
            {isEnglish ? "Federal finances" : "Finances fédérales"}
          </p>
          <h3 className="mt-2 font-serif text-2xl font-black leading-none">
            {isEnglish
              ? "A division is also a grant"
              : "Une division, c’est aussi une dotation"}
          </h3>
          <div className="mt-4 grid grid-cols-2 gap-2">
            {[
              [1, "450 000 €"],
              [2, "300 000 €"],
              [3, "200 000 €"],
              [4, "120 000 €"],
            ].map(([division, amount]) => (
              <div
                key={division}
                className="border border-[var(--gazette-rule)]/35 bg-[var(--gazette-paper)] p-3"
              >
                <p className="text-[8px] font-black uppercase tracking-[0.14em] text-[var(--gazette-muted)]">
                  Division {division}
                </p>
                <p className="mt-1 font-serif text-lg font-black">{amount}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs font-semibold leading-5 text-[var(--gazette-body)]">
            {isEnglish
              ? "The new division is frozen at the rollover and feeds the opening budget calculation for the federation."
              : "La nouvelle division est figée au rollover et entre directement dans le calcul du budget d’ouverture de la fédération."}
          </p>
          <Link
            href="/jeu/nations-cup"
            className="mt-5 inline-flex min-h-10 items-center border border-[var(--gazette-accent)] px-4 py-2 text-[9px] font-black uppercase tracking-[0.16em] text-[var(--gazette-accent)] transition hover:bg-[var(--gazette-accent)] hover:text-white"
          >
            {isEnglish ? "Open every division" : "Ouvrir toutes les divisions"} →
          </Link>
        </aside>
      </div>
    </section>
  );
}

function MovementColumn({
  label,
  movements,
  tone,
}: {
  label: string;
  movements: readonly CyclogazetteNationsCupMovement[];
  tone: "promotion" | "relegation";
}) {
  return (
    <div>
      <p
        className={`text-[9px] font-black uppercase tracking-[0.18em] ${
          tone === "promotion" ? "text-[#176951]" : "text-[#A62F3B]"
        }`}
      >
        {label}
      </p>
      <ul className="mt-2 space-y-2">
        {movements.map((movement) => (
          <li
            key={`${tone}:${movement.countryCode}:${movement.currentDivision}`}
            className="flex items-center gap-3 border-b border-[var(--gazette-rule)]/25 pb-2 last:border-b-0"
          >
            <span
              role="img"
              aria-label={`Drapeau ${movement.countryName}`}
              className={`fi fi-${movement.countryCode.toLowerCase()} shrink-0 text-xl shadow-sm`}
            />
            <span className="min-w-0 flex-1 font-serif text-sm font-black">
              {movement.countryName}
            </span>
            <span className="shrink-0 text-[9px] font-black uppercase tracking-[0.1em] text-[var(--gazette-muted)]">
              D{movement.currentDivision} → D{movement.projectedDivision}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function selectHeadlineMovements(
  movements: readonly CyclogazetteNationsCupMovement[],
  tone: "promotion" | "relegation",
) {
  const eliteMovements = movements.filter((movement) =>
    tone === "promotion"
      ? movement.projectedDivision === 1
      : movement.currentDivision === 1,
  );
  return (eliteMovements.length > 0 ? eliteMovements : movements).slice(0, 6);
}

function EditorialFeatureSection({
  stories,
  sportsDaily,
}: {
  stories: readonly CyclogazetteFeatureStory[];
  sportsDaily: boolean;
}) {
  const { locale } = useLocale();
  const isEnglish = locale === "en";

  return (
    <section
      data-gazette-editorial-features="true"
      className="mt-8 border-t-4 border-double border-[var(--gazette-ink)] pt-5"
    >
      <SectionTitle
        eyebrow={isEnglish ? "Inside the peloton" : "Dans les coulisses"}
        title={
          isEnglish
            ? "The stories shaping tomorrow"
            : "Les histoires qui préparent demain"
        }
        sportsDaily={sportsDaily}
      />
      <p className="mt-3 max-w-4xl font-serif text-sm italic leading-5 text-[var(--gazette-muted)]">
        {isEnglish
          ? "Start lists, development teams, transfer whispers and recovery diaries: another way to read the life of the peloton."
          : "Start-lists, DevTeams, bruits de mercato et carnets de convalescence : une autre manière de raconter la vie du peloton."}
      </p>
      <div className={styles.features}>
        {stories.map((story, index) => {
          const isHalloweenTeaser = story.kind === "event_teaser";
          const body = isEnglish ? story.bodyEn : story.body;
          const article = (
            <article
              data-gazette-feature-kind={story.kind}
              data-gazette-halloween-teaser={
                isHalloweenTeaser ? "true" : undefined
              }
              className={isHalloweenTeaser
                ? "relative overflow-hidden border-l-4 border-[#E8751A] p-5 text-[#F7E8D2] shadow-[0_18px_42px_rgba(35,12,5,0.24)]"
                : styles.feature}
              style={
                isHalloweenTeaser
                  ? {
                      background:
                        "radial-gradient(circle at 84% 15%, rgba(232,117,26,0.24), transparent 24%), linear-gradient(135deg, #17100D 0%, #2A130D 52%, #080706 100%)",
                    }
                  : undefined
              }
            >
              {isHalloweenTeaser ? (
                <span aria-hidden="true" className="pointer-events-none absolute right-5 top-5 h-16 w-16 rounded-full bg-[#E8751A]/80 shadow-[0_0_32px_rgba(232,117,26,0.32)]">
                  <span className="absolute -right-1 -top-1 h-16 w-16 rounded-full bg-[#17100D]" />
                </span>
              ) : null}
              <div className={`relative z-10 ${story.jerseyReveal ? "xl:grid xl:grid-cols-[minmax(0,1fr)_11rem] xl:items-center xl:gap-5" : ""}`}>
                <div className="min-w-0">
                <p
                  className={`text-[9px] font-black uppercase tracking-[0.18em] ${
                    isHalloweenTeaser
                      ? "text-[#F29A3A]"
                      : "text-[var(--gazette-accent)]"
                  }`}
                >
                  {isEnglish ? story.kickerEn : story.kicker}
                </p>
                <h3
                  className={`${index === 0 || isHalloweenTeaser ? "text-3xl" : "text-2xl"} mt-2 font-serif font-black leading-none tracking-[-0.025em]`}
                >
                  {isEnglish ? story.titleEn : story.title}
                </h3>
                {body ? <p
                  className={`mt-3 font-serif text-base leading-6 ${
                    isHalloweenTeaser
                      ? "text-[#E4D0BA]"
                      : "text-[var(--gazette-body)]"
                  }`}
                >
                  {body}
                </p> : null}
                {story.hostingDecisions?.length ? (
                  <dl className="mt-3 divide-y divide-[var(--gazette-muted)]/20 text-sm">
                    {story.hostingDecisions.map((decision) => (
                      <div key={decision.eventKey} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
                        <dt>{isEnglish ? decision.eventNameEn : decision.eventName}</dt>
                        <dd className="flex items-center gap-2 font-bold">
                          {decision.countryCode ? <span aria-hidden="true" className={`fi fi-${decision.countryCode} shrink-0`} /> : null}
                          {isEnglish ? decision.hostNameEn : decision.hostName}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
                {isHalloweenTeaser ? (
                  <p className="mt-5 border-t border-[#E8751A]/35 pt-3 text-[9px] font-black uppercase tracking-[0.16em] text-[#F29A3A]">
                    {isEnglish
                      ? "Halloween file · The newsroom keeps the lights on"
                      : "Dossier Halloween · La rédaction garde les lumières allumées"}
                  </p>
                ) : story.href ? (
                  <p className="mt-4 text-[9px] font-black uppercase tracking-[0.14em] text-[var(--gazette-accent)]">
                    {isEnglish ? "Read the full story" : "Ouvrir le dossier"} →
                  </p>
                ) : null}
                </div>
                {story.jerseyReveal ? <CyclogazetteJerseyReveal reveal={story.jerseyReveal} isEnglish={isEnglish} /> : null}
              </div>
            </article>
          );

          return (
            <div key={story.id} className={isHalloweenTeaser || story.jerseyReveal || story.hostingDecisions?.length ? styles.spread : styles.story}>
              {story.href ? (
                <Link href={story.href} className="block min-w-0 no-underline">
                  {article}
                </Link>
              ) : article}
              <ArticleReactions id={`${story.jerseyReveal ? "jersey" : "feature"}:${story.id}`} />
            </div>
          );
        })}
      </div>
    </section>
  );
}

function ItalianGazettaChronicle({
  incidents,
}: {
  incidents: readonly GrandTourBrief[];
}) {
  const { locale } = useLocale();
  const isEnglish = locale === "en";
  return (
    <section
      data-gazetta-italian-chronicle="true"
      className="mt-8 border-t-4 border-double border-[var(--gazette-ink)] pt-5"
    >
      <SectionTitle
        eyebrow="Cronaca rosa"
        title={isEnglish ? "Transalpine news (almost verified)" : "Les faits divers transalpins (presque vérifiés)"}
      />
      <p className="mt-3 max-w-4xl font-serif text-sm italic leading-5 text-[var(--gazette-muted)]">
        {isEnglish
          ? "Our correspondent Mario Pressé swears it is all true. He also swears he did not borrow the broom wagon to deliver pizzas."
          : "Notre correspondant Mario Pressé jure que tout est vrai. Il jure aussi ne pas avoir emprunté la voiture-balai pour livrer des pizzas."}
      </p>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        {incidents.map((incident, index) => (
          <article
            key={incident.title}
            className="border border-[var(--gazette-rule)]/45 bg-[var(--gazette-card)] p-4"
          >
            <p className="text-[8px] font-black uppercase tracking-[0.18em] text-[var(--gazette-accent)]">
              Ultimissima · {isEnglish ? "Brief" : "Brève"} n° {index + 1}
            </p>
            <h3 data-i18n-skip className="mt-2 font-serif text-xl font-black leading-5">
              {incident.title}
            </h3>
            <p data-i18n-skip className="mt-3 font-serif text-sm leading-5 text-[var(--gazette-body)]">
              {incident.copy}
            </p>
            <ArticleReactions id={`joke:italy:${index}`} />
          </article>
        ))}
      </div>
    </section>
  );
}

function getItalianGazettaAdvertisement(
  issueNumber: number,
  isEnglish: boolean,
): ItalianGazettaAdvertisement {
  const rotation = Math.abs(Math.trunc(issueNumber)) % 3;
  if (rotation === 0) {
    return {
      headline: isEnglish ? "Pasta Passista · Penne that never crack on the final climb" : "Pasta Passista · Les penne qui ne craquent jamais dans le dernier col",
      copy: isEnglish ? "Cooking: 8 minutes. Attack: 7:59. Served al dente, just like the legs." : "Cuisson : 8 minutes. Attaque : 7 minutes 59. Servies al dente, comme les mollets.",
    };
  }
  if (rotation === 1) {
    return {
      headline: isEnglish ? "Tiramisù Domestique · Lifts you before the GC does" : "Tiramisù Domestique · Il vous remonte avant même le général",
      copy: isEnglish ? "Coffee, mascarpone and panache: tested by nine carers, confiscated by the tenth." : "Café, mascarpone et panache : testé par neuf soigneurs, confisqué par le dixième.",
    };
  }
  return {
    headline: isEnglish ? "Pizza a Ruota · The only four-cheese approved as a disc wheel" : "Pizza a Ruota · La seule quatre-fromages homologuée en roue pleine",
    copy: isEnglish ? "Delivered hot before the broom wagon. Extra basil, no UCI bonus seconds." : "Livrée chaude avant la voiture-balai. Supplément basilic, aucune bonification UCI.",
  };
}

function FrenchTourChronicle({
  briefs,
}: {
  briefs: readonly GrandTourBrief[];
}) {
  const { locale } = useLocale();
  const isEnglish = locale === "en";
  return (
    <section
      data-gazette-french-chronicle="true"
      className="mt-8 border-t-4 border-[var(--gazette-accent)] pt-5"
    >
      <SectionTitle
        eyebrow={isEnglish ? "Made in France" : "C’est la France"}
        title={
          isEnglish
            ? "The Tour as if you were there (almost)"
            : "Le Tour comme si vous y étiez (ou presque)"
        }
        sportsDaily
      />
      <p className="mt-3 max-w-4xl font-serif text-sm italic leading-5 text-[var(--gazette-muted)]">
        {isEnglish
          ? "Our special correspondent Jean-Paul Braquet checked every story over a coffee at the village bar. He even paid for the coffee."
          : "Notre envoyé spécial Jean-Paul Braquet a vérifié chaque information autour d’un café au bar du village. Il a même payé le café."}
      </p>
      <div className="mt-4 grid gap-3 md:grid-cols-12">
        {briefs.map((brief, index) => (
          <article
            key={brief.title}
            className={`border-t-4 bg-[var(--gazette-card)] p-4 ${
              index === 0
                ? "border-[var(--gazette-accent)] md:col-span-6"
                : "border-[var(--gazette-secondary)] md:col-span-3"
            }`}
          >
            <p className="text-[8px] font-black uppercase tracking-[0.18em] text-[var(--gazette-accent)]">
              {isEnglish ? "Tour confidential" : "Tour confidentiel"} · {isEnglish ? "Brief" : "Brève"} n° {index + 1}
            </p>
            <h3
              data-i18n-skip
              className={`${index === 0 ? "text-2xl" : "text-xl"} mt-2 font-serif font-black uppercase italic leading-none tracking-[-0.025em]`}
            >
              {brief.title}
            </h3>
            <p data-i18n-skip className="mt-3 font-serif text-sm leading-5 text-[var(--gazette-body)]">
              {brief.copy}
            </p>
            <ArticleReactions id={`joke:france:${index}`} />
          </article>
        ))}
      </div>
    </section>
  );
}

function getFrenchTourAdvertisement(
  issueNumber: number,
  isEnglish: boolean,
): FrenchTourAdvertisement {
  const rotation = Math.abs(Math.trunc(issueNumber)) % 3;
  if (rotation === 0) {
    return {
      headline: isEnglish
        ? "Baguette Braquet · The tradition that never cracks in the final climb"
        : "Baguette Braquet · La tradition qui ne craque jamais dans le dernier col",
      copy: isEnglish
        ? "Baked at dawn, attacked at kilometre zero. Free crust with every polka-dot jersey."
        : "Cuite à l’aube, attaquée au kilomètre zéro. Croûton offert avec chaque maillot à pois.",
    };
  }
  if (rotation === 1) {
    return {
      headline: isEnglish
        ? "Croissant de l’Échappée · Butter, panache and no headwind"
        : "Croissant de l’Échappée · Du beurre, du panache et jamais vent de face",
      copy: isEnglish
        ? "Approved by the café counter and the broom wagon. Crumbs are not included in the UCI weight limit."
        : "Homologué par le comptoir et la voiture-balai. Les miettes ne comptent pas dans la limite UCI.",
    };
  }
  return {
    headline: isEnglish
      ? "Chocolate Roll Neutral Service · Pain au chocolat or chocolatine, everyone gets fed"
      : "Dépannage Chocolaté · Pain au chocolat ou chocolatine, tout le monde est ravitaillé",
    copy: isEnglish
      ? "One name in the north, another in the south-west, the same sprint for the last one in the basket."
      : "Un nom au nord, un autre dans le Sud-Ouest, mais le même sprint pour le dernier de la panière.",
  };
}

function SpanishVueltaChronicle({
  briefs,
}: {
  briefs: readonly GrandTourBrief[];
}) {
  const { locale } = useLocale();
  const isEnglish = locale === "en";
  return (
    <section
      data-gazette-spanish-chronicle="true"
      className="mt-8 border-t-[6px] border-[var(--gazette-accent)] pt-4"
    >
      <SectionTitle
        eyebrow="La última hora"
        title={
          isEnglish
            ? "Three Iberian stories the broom wagon nearly missed"
            : "Trois nouvelles ibériques que la voiture-balai a failli rater"
        }
        sportsDaily
      />
      <p className="mt-3 max-w-4xl font-serif text-sm italic leading-5 text-[var(--gazette-muted)]">
        {isEnglish
          ? "Our correspondent Paco Piñón checked every detail between two tapas. The second plate remains our only anonymous source."
          : "Notre correspondant Paco Piñón a vérifié chaque détail entre deux tapas. La deuxième assiette reste notre seule source anonyme."}
      </p>
      <div className="mt-4 grid gap-3 md:grid-cols-3">
        {briefs.map((brief, index) => (
          <article
            key={brief.title}
            className="border-t-[6px] border-[var(--gazette-accent)] bg-[var(--gazette-card)] p-4"
          >
            <p className="text-[8px] font-black uppercase tracking-[0.18em] text-[var(--gazette-accent)]">
              Vuelta confidencial · {isEnglish ? "Brief" : "Brève"} n° {index + 1}
            </p>
            <h3 data-i18n-skip className="mt-2 font-serif text-2xl font-black uppercase italic leading-none tracking-[-0.035em]">
              {brief.title}
            </h3>
            <p data-i18n-skip className="mt-3 font-serif text-sm leading-5 text-[var(--gazette-body)]">
              {brief.copy}
            </p>
            <ArticleReactions id={`joke:spain:${index}`} />
          </article>
        ))}
      </div>
    </section>
  );
}

function getSpanishVueltaAdvertisement(
  issueNumber: number,
  isEnglish: boolean,
): SpanishVueltaAdvertisement {
  const rotation = Math.abs(Math.trunc(issueNumber)) % 3;
  if (rotation === 0) {
    return {
      headline: isEnglish
        ? "Paella Pelotón · The pan big enough for every breakaway"
        : "Paella Pelotón · La poêle assez grande pour toutes les échappées",
      copy: isEnglish
        ? "Rice, saffron and perfect timing: never stir once the attacks begin."
        : "Riz, safran et sens du timing : ne jamais remuer quand les attaques commencent.",
    };
  }
  if (rotation === 1) {
    return {
      headline: isEnglish
        ? "Tapas de Meta · Small plates, very big finishes"
        : "Tapas de Meta · Petites assiettes, très grandes arrivées",
      copy: isEnglish
        ? "One bite per kilometre and a croqueta bonus at the flamme rouge."
        : "Une bouchée par kilomètre et une bonification croqueta sous la flamme rouge.",
    };
  }
  return {
    headline: isEnglish
      ? "Chorizo Rojo · The unofficial fuel of the red jersey"
      : "Chorizo Rojo · Le carburant non officiel du maillot rouge",
    copy: isEnglish
      ? "Spicy on the climb, sliced thin in the crosswinds and always ahead at the aperitif."
      : "Piquant dans les cols, tranché fin dans les bordures et toujours en avance à l’apéritif.",
  };
}

function getCyclogazetteThemeStyle(theme: CyclogazetteTheme) {
  const editorialFont = "var(--font-geist-" + "s" + "ans)";
  const newspaperFont = "Georgia,'Times New Roman',serif";

  if (theme === "nations-cup") {
    return {
      "--gazette-paper": "#F2E9D1",
      "--gazette-feature": "rgba(220, 231, 220, 0.72)",
      "--gazette-card": "rgba(226, 228, 204, 0.82)",
      "--gazette-card-soft": "rgba(234, 235, 217, 0.78)",
      "--gazette-aside": "rgba(23, 63, 53, 0.1)",
      "--gazette-details": "rgba(225, 230, 211, 0.9)",
      "--gazette-input": "#F8F2DF",
      "--gazette-ink": "#102D27",
      "--gazette-body": "#314A43",
      "--gazette-muted": "#60736A",
      "--gazette-rule": "#536D61",
      "--gazette-accent": "#A62F3B",
      "--gazette-secondary": "#176951",
      "--font-serif": newspaperFont,
      backgroundImage:
        "radial-gradient(circle at 12% 4%,rgba(255,255,255,.72),transparent 25%),linear-gradient(90deg,rgba(23,105,81,.035),transparent 34%,transparent 68%,rgba(166,47,59,.028)),repeating-linear-gradient(0deg,rgba(16,45,39,.022) 0,rgba(16,45,39,.022) 1px,transparent 1px,transparent 4px)",
    } as CSSProperties;
  }

  if (theme === "gala") {
    return {
      "--gazette-paper": "#080C16",
      "--gazette-feature": "rgba(17, 24, 39, 0.94)",
      "--gazette-card": "rgba(16, 23, 38, 0.94)",
      "--gazette-card-soft": "rgba(20, 28, 46, 0.9)",
      "--gazette-aside": "rgba(214, 180, 90, 0.09)",
      "--gazette-details": "rgba(14, 21, 35, 0.97)",
      "--gazette-input": "#111827",
      "--gazette-ink": "#F8F2DF",
      "--gazette-body": "#DDD6C6",
      "--gazette-muted": "#AEB4C2",
      "--gazette-rule": "#D6B45A",
      "--gazette-accent": "#E8CB78",
      "--gazette-secondary": "#7086B5",
      "--font-serif": newspaperFont,
      backgroundImage:
        "radial-gradient(circle at 50% -8%,rgba(230,196,104,.18),transparent 25%),radial-gradient(circle at 8% 20%,rgba(84,102,153,.12),transparent 28%),radial-gradient(circle at 92% 20%,rgba(84,102,153,.12),transparent 28%),repeating-linear-gradient(120deg,transparent 0,transparent 46px,rgba(214,180,90,.02) 47px,transparent 48px)",
    } as CSSProperties;
  }

  if (theme === "vuelta") {
    return {
      "--gazette-paper": "#F5F3EE",
      "--gazette-feature": "rgba(255, 255, 255, 0.94)",
      "--gazette-card": "rgba(244, 239, 232, 0.94)",
      "--gazette-card-soft": "rgba(250, 247, 242, 0.94)",
      "--gazette-aside": "rgba(241, 191, 0, 0.14)",
      "--gazette-details": "rgba(252, 249, 245, 0.98)",
      "--gazette-input": "#FFFFFF",
      "--gazette-ink": "#151515",
      "--gazette-body": "#2B2B2B",
      "--gazette-muted": "#5F5F5F",
      "--gazette-rule": "#202020",
      "--gazette-accent": "#D71920",
      "--gazette-secondary": "#F1BF00",
      "--font-serif": editorialFont,
      backgroundImage:
        "linear-gradient(90deg,rgba(215,25,32,.028),transparent 22%,transparent 78%,rgba(241,191,0,.04)),repeating-linear-gradient(0deg,rgba(20,20,20,.016) 0,rgba(20,20,20,.016) 1px,transparent 1px,transparent 3px)",
    } as CSSProperties;
  }

  if (theme === "tour") {
    return {
      "--gazette-paper": "#F5F4EF",
      "--gazette-feature": "rgba(255, 255, 255, 0.88)",
      "--gazette-card": "rgba(236, 236, 232, 0.9)",
      "--gazette-card-soft": "rgba(244, 244, 240, 0.88)",
      "--gazette-aside": "rgba(226, 229, 235, 0.78)",
      "--gazette-details": "rgba(245, 245, 242, 0.94)",
      "--gazette-input": "#FFFFFF",
      "--gazette-ink": "#111111",
      "--gazette-body": "#292929",
      "--gazette-muted": "#595959",
      "--gazette-rule": "#242424",
      "--gazette-accent": "#E30613",
      "--gazette-secondary": "#163B73",
      "--font-serif": editorialFont,
      backgroundImage:
        "radial-gradient(circle at 16% 8%,rgba(255,255,255,.94),transparent 30%),repeating-linear-gradient(0deg,rgba(20,20,20,.018) 0,rgba(20,20,20,.018) 1px,transparent 1px,transparent 3px)",
    } as CSSProperties;
  }

  if (theme === "giro") {
    return {
      "--gazette-paper": "#F2B8C6",
      "--gazette-feature": "rgba(255, 226, 233, 0.78)",
      "--gazette-card": "rgba(248, 208, 218, 0.8)",
      "--gazette-card-soft": "rgba(248, 208, 218, 0.64)",
      "--gazette-aside": "rgba(235, 157, 177, 0.36)",
      "--gazette-details": "rgba(251, 217, 225, 0.7)",
      "--gazette-input": "#FCE7EC",
      "--gazette-ink": "#241F18",
      "--gazette-body": "#493F2E",
      "--gazette-muted": "#695D43",
      "--gazette-rule": "#806C45",
      "--gazette-accent": "#A12742",
      "--gazette-secondary": "#426D58",
      "--font-serif": newspaperFont,
      backgroundImage:
        "radial-gradient(circle at 18% 10%,rgba(255,255,255,.72),transparent 28%),repeating-linear-gradient(0deg,rgba(123,24,55,.028) 0,rgba(123,24,55,.028) 1px,transparent 1px,transparent 4px)",
    } as CSSProperties;
  }

  return {
    "--gazette-paper": "#F4EBD2",
    "--gazette-feature": "rgba(234, 221, 190, 0.55)",
    "--gazette-card": "rgba(239, 228, 200, 0.72)",
    "--gazette-card-soft": "rgba(239, 228, 200, 0.6)",
    "--gazette-aside": "rgba(231, 215, 182, 0.55)",
    "--gazette-details": "rgba(233, 221, 188, 0.5)",
    "--gazette-input": "#F8F0DB",
    "--gazette-ink": "#241F18",
    "--gazette-body": "#493F2E",
    "--gazette-muted": "#695D43",
    "--gazette-rule": "#806C45",
    "--gazette-accent": "#A12742",
    "--gazette-secondary": "#426D58",
    "--font-serif": newspaperFont,
    backgroundImage:
      "radial-gradient(circle at 18% 10%,rgba(255,255,255,.68),transparent 28%),repeating-linear-gradient(0deg,rgba(80,61,31,.022) 0,rgba(80,61,31,.022) 1px,transparent 1px,transparent 4px)",
  } as CSSProperties;
}

function TourClassificationCard({ tour }: { tour: CyclogazetteTourSummary }) {
  const { locale } = useLocale();
  const isEnglish = locale === "en";
  return (
    <section className={styles.tour}>
      <p className="text-[9px] font-black uppercase tracking-[0.16em] text-[var(--gazette-accent)]">
        {isEnglish ? "After" : "Après"} {tour.stageLabel}
      </p>
      <Link
        href={tour.href}
        className="mt-1 block font-serif text-xl font-black hover:text-[var(--gazette-accent)]"
      >
        {tour.raceName}
      </Link>
      {tour.generalLeader ? (
        <p className="mt-3 border-y border-[var(--gazette-rule)]/35 py-2 text-sm">
          <span className="font-black">{isEnglish ? "Yellow jersey" : "Maillot jaune"} :</span>{" "}
          {tour.generalLeaderRiderId ? (
            <Link href={`/jeu/coureurs/${tour.generalLeaderRiderId}`} className="font-bold underline decoration-[var(--gazette-rule)] underline-offset-2 hover:text-[var(--gazette-accent)]">
              {tour.generalLeader}
            </Link>
          ) : tour.generalLeader}
        </p>
      ) : null}
      {tour.jerseys.length > 0 ? (
        <ul className="mt-3 space-y-1 text-xs">
          {tour.jerseys.map((jersey) => (
            <li key={`${jersey.label}:${jersey.holder}`}>
              <span className="font-black">{localizeJerseyLabel(jersey.label, isEnglish)} :</span>{" "}
              {jersey.riderId ? (
                <Link href={`/jeu/coureurs/${jersey.riderId}`} className="underline decoration-[var(--gazette-rule)] underline-offset-2 hover:text-[var(--gazette-accent)]">
                  {jersey.holder}
                </Link>
              ) : jersey.holder}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-xs italic text-[var(--gazette-muted)]">
          {isEnglish ? "The classifications are taking shape after this stage." : "Les classements se précisent après cette étape."}
        </p>
      )}
    </section>
  );
}

function columnExcerpt(article: CyclogazetteMediaArticle) {
  const text = article.blocks?.length ? getMediaCenterArticlePlainText(article.blocks) : article.body;
  const images = article.blocks?.filter((block) => block.type === "image").length ?? 0;
  if (text.length <= 420 && text.split("\n").length <= 6 && images <= 1) return;

  // Aim for a complete first paragraph or sentence in the front-page space.
  const compact = text.trim().replace(/\s+/gu, " ");
  if (compact.length <= 235) return compact;
  const intro = compact.slice(0, 235);
  const end = intro.lastIndexOf(". ");
  return end > 90 ? intro.slice(0, end + 1) : intro.replace(/\s+\S*$/u, "") + "…";
}

function MediaColumn({
  article,
  cover = false,
  excerpt,
}: {
  article: CyclogazetteMediaArticle;
  cover?: boolean;
  excerpt?: string;
}) {
  const { locale } = useLocale();
  const isEnglish = locale === "en";
  const Title = cover ? "h2" : "h3";
  const content = (
    <MediaCenterArticleContent
      blocks={article.blocks}
      body={article.body}
      className={cover ? styles.columnText : "mt-4 text-base leading-6 text-[var(--gazette-body)]"}
    />
  );
  return (
    <article
      id={`article-${article.id}`}
      className={cover ? styles.coverColumn : styles.column}
      data-formatted={article.blocks?.length ? "true" : undefined}
    >
      <p className={cover ? styles.kicker : "text-[9px] font-black uppercase tracking-[.18em] text-[var(--gazette-accent)]"}>
        {isEnglish ? "Guest column" : "Carte blanche"} · {article.teamName}
      </p>
      <Title className={cover ? styles.columnTitle : "mt-2 font-serif text-2xl font-black leading-6"}>
        {article.title}
      </Title>
      {excerpt ? (
        <details className={styles.continued}>
          <summary>
            <span className={styles.excerpt}>{excerpt}</span>
            <span className={styles.readMore}>{isEnglish ? "Read the full column" : "Lire la tribune en entier"} ↓</span>
            <span className={styles.readLess}>{isEnglish ? "Show summary" : "Replier la tribune"} ↑</span>
          </summary>
          {content}
        </details>
      ) : content}
      <p className="mt-4 border-t border-[var(--gazette-rule)]/35 pt-3 text-[9px] font-black uppercase tracking-[.14em] text-[var(--gazette-muted)]">
        {isEnglish ? "Column submitted by the SD" : "Tribune proposée par le DS"} · Media Center {isEnglish ? "L" : "N"}
        {article.buildingLevel}
      </p>
      <ArticleReactions kind="media" id={article.id} />
    </article>
  );
}

function LeadStory({ item, secondary }: { item: PublicGameNewsItem; secondary: boolean }) {
  const { locale } = useLocale();
  const isEnglish = locale === "en";
  const localizedItem = localizePublicGameNewsItem(item, locale);
  const { person, team, raceProfile } = localizedItem.visual ?? {};
  const victory = item.kind === "victory";
  const illustrated = victory && person?.kind === "rider";
  const heading = (
    <>
      <StoryLink item={localizedItem} className="group block">
        <h2 className="group-hover:text-[var(--gazette-accent)]">{localizedItem.title}</h2>
      </StoryLink>
      <p className={styles.deck}>{localizedItem.detail}</p>
    </>
  );

  return (
    <article className={secondary ? styles.finishColumn : styles.lead}>
      <div className={styles.kicker}>
        {secondary
          ? isEnglish ? "At the finish" : "Sur la ligne"
          : victory
            ? isEnglish ? "Front-page winner" : "Vainqueur à la Une"
            : isEnglish ? "Front page" : "À la Une"}
      </div>
      {secondary ? null : heading}
      <figure>
        {illustrated ? (
          <CyclogazetteFinish rider={person} team={team} />
        ) : (
          <div className={styles.photograph}>
            <NewsPortrait item={localizedItem} large />
            {team ? <WinningTeamJersey team={team} /> : null}
          </div>
        )}
        <figcaption className={styles.caption}>
          {illustrated && team ? (
            <div className={styles.kit}><WinningTeamJersey team={team} /></div>
          ) : null}
          <div className="min-w-0 flex-1">
            {secondary ? heading : null}
            <div className={styles.byline}>
              {team ? (
                <span>
                  {victory ? (isEnglish ? "Winning jersey" : "Maillot vainqueur") + " · " : null}
                  {team.name}
                </span>
              ) : null}
              <span>
                {formatNewsTime(localizedItem.happenedAt, locale)} · {isEnglish ? "By the newsroom" : "Par la rédaction"}
              </span>
            </div>
            <NewsEntityLinks item={localizedItem} />
          </div>
          {raceProfile?.length ? (
            <div aria-hidden="true" className={styles.profile}>
              <RaceStageProfile segments={raceProfile} compact />
            </div>
          ) : null}
        </figcaption>
      </figure>
      <ArticleReactions id={`race:${item.id}`} />
    </article>
  );
}

function WinnerCard({ item }: { item: PublicGameNewsItem }) {
  const { locale } = useLocale();
  const isEnglish = locale === "en";
  const localizedItem = localizePublicGameNewsItem(item, locale);
  return (
    <article className="group relative isolate overflow-hidden">
      {localizedItem.visual?.raceProfile?.length ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-2 -z-10 opacity-[0.15]"
        >
          <RaceStageProfile segments={localizedItem.visual.raceProfile} compact />
        </div>
      ) : null}
      <div className="flex items-start gap-3">
        <NewsPortrait item={localizedItem} />
        <div className="min-w-0 flex-1">
          <p className="text-[8px] font-black uppercase tracking-[0.17em] text-[var(--gazette-accent)]">
            {isEnglish ? "Victory" : "Victoire"}
          </p>
          <StoryLink item={localizedItem}>
            <h3 className="mt-1 font-serif text-xl font-black leading-5 group-hover:text-[var(--gazette-accent)]">
              {localizedItem.title}
            </h3>
          </StoryLink>
        </div>
        {localizedItem.visual?.team ? (
          <WinningTeamJersey team={localizedItem.visual.team} compact />
        ) : null}
      </div>
      <p className="mt-3 font-serif text-base leading-5 text-[var(--gazette-body)]">
        {localizedItem.detail}
      </p>
      <NewsEntityLinks item={localizedItem} />
      <ArticleReactions id={`race:${item.id}`} />
    </article>
  );
}

function WinningTeamJersey({
  team,
  compact = false,
}: {
  team: PublicGameNewsTeamVisual;
  compact?: boolean;
}) {
  const { locale } = useLocale();
  const className = compact
    ? "h-16 w-14 object-contain drop-shadow-[0_8px_8px_rgba(36,31,24,.25)]"
    : "h-28 w-24 object-contain drop-shadow-[0_12px_12px_rgba(36,31,24,.28)] sm:h-32 sm:w-28";

  if (team.jerseyArtwork.kind === "sponsor") {
    return (
      <div
        data-gazette-team-jersey={compact ? "compact" : "frontpage"}
        className={`relative shrink-0 overflow-hidden ${className}`}
      >
        <Image
          src={team.jerseyArtwork.imagePath}
          alt={locale === "en" ? `${team.name} jersey` : `Maillot de ${team.name}`}
          width={600}
          height={750}
          sizes={compact ? "56px" : "112px"}
          className="h-full w-full object-contain"
        />
        <SecondarySponsorJerseyOverlay
          sponsor={team.secondarySponsor}
          placement={team.secondaryLogoPlacement}
        />
      </div>
    );
  }

  return (
    <AmateurTeamJersey
      jersey={team.jerseyArtwork.jersey}
      teamName={team.name}
      className={className}
    />
  );
}

function InterviewReactionCard({
  reaction,
  interaction,
}: {
  reaction: CyclogazetteReaction;
  interaction?: CyclogazetteInterviewReactionState;
}) {
  const { locale } = useLocale();
  const isEnglish = locale === "en";
  const [answerReactions, setAnswerReactions] = useState(
    interaction?.answers ?? {},
  );
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [reactionError, setReactionError] = useState<string | null>(null);
  const excerptQuestionId =
    reaction.excerptQuestionId ??
    reaction.answers.find(
      (answer) =>
        answer.question === reaction.question &&
        answer.answer === reaction.answer,
    )?.questionId ??
    reaction.answers[0]?.questionId ??
    null;

  async function toggleReaction(
    questionId: string,
    emoji: CyclogazetteInterviewReactionEmoji,
  ) {
    if (!interaction?.canReact || pendingKey) return;
    const key = `${questionId}:${emoji}`;
    const previous = answerReactions;
    const current = previous[questionId] ?? [];
    const active = !current.some(
      (summary) => summary.emoji === emoji && summary.reactedByViewer,
    );
    setPendingKey(key);
    setReactionError(null);
    setAnswerReactions({
      ...previous,
      [questionId]: applyCyclogazetteInterviewReactionState(
        current,
        emoji,
        active,
      ),
    });

    const supabase = createSupabaseBrowserClient();
    const result = await supabase.rpc(
      "toggle_post_race_interview_answer_reaction",
      {
        p_interview_id: reaction.interviewId,
        p_question_id: questionId,
        p_emoji: emoji,
      },
    );

    if (result.error) {
      setAnswerReactions(previous);
      setReactionError(
        isEnglish
          ? "Unable to save this reaction."
          : "La réaction n’a pas pu être enregistrée.",
      );
      setPendingKey(null);
      return;
    }

    const response =
      result.data && typeof result.data === "object"
        ? (result.data as { active?: unknown; count?: unknown })
        : {};
    const confirmedActive =
      typeof response.active === "boolean" ? response.active : active;
    const confirmedCount = Number(response.count);
    setAnswerReactions((latest) => ({
      ...latest,
      [questionId]: applyCyclogazetteInterviewReactionState(
        latest[questionId] ?? [],
        emoji,
        confirmedActive,
        Number.isSafeInteger(confirmedCount) ? confirmedCount : undefined,
      ),
    }));
    setPendingKey(null);
  }

  return (
    <article className={styles.interview}>
      <p className="text-[10px] font-bold italic leading-4 text-[var(--gazette-muted)]">
        {reaction.question}
      </p>
      <blockquote className="relative mt-2">
        <span
          aria-hidden="true"
          className="absolute -left-1 -top-2 font-serif text-5xl leading-none text-[var(--gazette-accent)]/25"
        >
          “
        </span>
        <p data-i18n-skip className="relative pl-4 font-serif text-base font-bold leading-6">
          <GazetteCommentText commentKey={gazetteExcerptCommentKey(reaction)} text={reaction.answer} />
        </p>
      </blockquote>
      {excerptQuestionId ? (
        <InterviewAnswerReactionBar
          questionId={excerptQuestionId}
          reactions={answerReactions[excerptQuestionId] ?? []}
          canReact={interaction?.canReact ?? false}
          pending={Boolean(pendingKey)}
          isEnglish={isEnglish}
          onToggle={toggleReaction}
        />
      ) : null}
      <footer className="mt-3 flex items-center gap-3">
        <SportingDirectorAvatar
          avatarKey={reaction.directorAvatarKey}
          size="small"
          label={isEnglish ? `Portrait of ${reaction.directorName}` : `Portrait de ${reaction.directorName}`}
        />
        <div>
          <p className="text-xs font-black">{reaction.directorName}</p>
          <Link
            href={`/jeu/equipes/${reaction.teamId}`}
            className="text-[10px] font-bold uppercase tracking-[0.1em] text-[var(--gazette-accent)] hover:underline"
          >
            {reaction.teamName}
          </Link>
          <p className="text-[10px] text-[var(--gazette-muted)]">
            {isEnglish ? "after" : "après"} {reaction.stageName}
          </p>
        </div>
      </footer>
      <details className="group mt-3 border border-[var(--gazette-rule)]/40 bg-[var(--gazette-details)]">
        <summary className="cursor-pointer list-none px-3 py-2 text-[9px] font-black uppercase tracking-[0.13em] text-[var(--gazette-accent)] marker:hidden">
          <span className="flex items-center justify-between gap-2">
            {isEnglish ? "Full interview" : "Détail de l’interview"}
            <span
              aria-hidden="true"
              className="text-base transition group-open:rotate-45"
            >
              +
            </span>
          </span>
        </summary>
        <div className="space-y-4 border-t border-[var(--gazette-rule)]/35 px-3 py-3">
          {reaction.answers.map((answer) => (
            <div key={`${reaction.interviewId}:${answer.questionId}`}>
              <p className="text-[10px] font-bold italic leading-4 text-[var(--gazette-muted)]">
                {answer.question}
              </p>
              <p data-i18n-skip className="mt-1 font-serif text-sm font-semibold leading-5">
                <GazetteCommentText commentKey={gazetteAnswerCommentKey(reaction.interviewId, answer.questionId)} text={answer.answer} />
              </p>
              <InterviewAnswerReactionBar
                questionId={answer.questionId}
                reactions={answerReactions[answer.questionId] ?? []}
                canReact={interaction?.canReact ?? false}
                pending={Boolean(pendingKey)}
                isEnglish={isEnglish}
                onToggle={toggleReaction}
              />
            </div>
          ))}
          {reaction.closingNote ? (
            <div className="border-t border-[var(--gazette-rule)]/35 pt-3">
              <p className="text-[9px] font-black uppercase tracking-[0.13em] text-[var(--gazette-accent)]">
                {isEnglish ? "The SD's final word" : "Le dernier mot du DS"}
              </p>
              <p data-i18n-skip className="mt-1 font-serif text-sm italic">
                <GazetteCommentText commentKey={gazetteClosingCommentKey(reaction.interviewId)} text={reaction.closingNote} />
              </p>
            </div>
          ) : null}
        </div>
      </details>
      {reactionError ? (
        <p className="mt-2 text-[10px] font-bold text-[var(--gazette-accent)]" role="alert">
          {reactionError}
        </p>
      ) : null}
    </article>
  );
}

function PreRacePressCard({
  conference,
}: {
  conference: CyclogazettePreRacePressConference;
}) {
  const { locale } = useLocale();
  const isEnglish = locale === "en";
  const ambition = PRE_RACE_AMBITION_DETAILS[conference.ambition];
  const ambitionLabel = isEnglish
    ? {
        victory: "Victory",
        podium: "Podium",
        top_10: "Top 10",
        visibility: "A prominent finish",
      }[conference.ambition]
    : ambition.label;
  const intentLabel = isEnglish
    ? {
        control: "Control the race",
        attack: "Race on the attack",
        sprint: "Target the finale",
        development: "Develop the team",
      }[conference.raceIntent]
    : PRE_RACE_INTENT_LABELS[conference.raceIntent];
  const partial = !conference.targetMet && conference.achievementLevel === "partial";
  const resultLabel = partial
    ? `${isEnglish ? "Partial success" : "Réussite partielle"} · ${conference.achievementPercent} %`
    : conference.targetMet
      ? isEnglish
        ? "Promise kept"
        : "Promesse tenue"
      : isEnglish
        ? "Target missed"
        : "Objectif manqué";
  const leaderRank = conference.leaderFinalRank
    ? isEnglish
      ? `#${conference.leaderFinalRank}`
      : conference.leaderFinalRank === 1
        ? "1er"
        : `${conference.leaderFinalRank}e`
    : null;

  return (
    <article
      data-pre-race-conference={conference.conferenceId}
      className={styles.interview}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--gazette-rule)]/35 pb-3">
        <div>
          <p className="text-[9px] font-black uppercase tracking-[0.16em] text-[var(--gazette-accent)]">
            {conference.raceName}
          </p>
          <p className="mt-1 text-xs font-black">
            {ambitionLabel} · {intentLabel}
          </p>
        </div>
        {conference.status === "settled" ? (
          <span
            className={`border px-2 py-1 text-[8px] font-black uppercase tracking-[0.12em] ${
              conference.targetMet
                ? "border-emerald-700/40 text-emerald-800"
                : partial
                  ? "border-amber-700/40 text-amber-800"
                  : "border-[var(--gazette-accent)]/40 text-[var(--gazette-accent)]"
            }`}
          >
            {resultLabel}
          </span>
        ) : null}
      </div>
      <blockquote className="relative mt-4">
        <span
          aria-hidden="true"
          className="absolute -left-1 -top-2 font-serif text-5xl leading-none text-[var(--gazette-accent)]/25"
        >
          “
        </span>
        <p
          data-i18n-skip
          className="relative pl-4 font-serif text-base font-bold leading-6"
        >
          <GazetteCommentText commentKey={gazettePressCommentKey(conference.conferenceId)} text={conference.publicStatement} />
        </p>
      </blockquote>
      <footer className="mt-4 flex items-center gap-3">
        <SportingDirectorAvatar
          avatarKey={conference.directorAvatarKey}
          size="small"
          label={
            isEnglish
              ? `Portrait of ${conference.directorName}`
              : `Portrait de ${conference.directorName}`
          }
        />
        <div className="min-w-0">
          <p className="text-xs font-black">{conference.directorName}</p>
          <Link
            href={`/jeu/equipes/${conference.teamId}`}
            className="text-[10px] font-bold uppercase tracking-[0.1em] text-[var(--gazette-accent)] hover:underline"
          >
            {conference.teamName}
          </Link>
          <p className="text-[10px] text-[var(--gazette-muted)]">
            {isEnglish ? "Leader:" : "Leader :"}{" "}
            <Link
              href={`/jeu/coureurs/${conference.leaderRiderId}`}
              className="font-bold hover:underline"
            >
              {conference.leaderName}
            </Link>
            {leaderRank
              ? ` · ${isEnglish ? "finished" : "classé"} ${leaderRank}`
              : ""}
          </p>
        </div>
      </footer>
    </article>
  );
}

type ArticleReactionContextValue = {
  editionId: string;
  canReact: boolean;
  blockedArticleKeys: ReadonlySet<string>;
  articles: CyclogazetteArticleReactionStates["articles"];
  pending: ReadonlySet<string>;
  errors: ReadonlySet<string>;
  toggle: (target: CyclogazetteArticleReactionTarget, emoji: CyclogazetteInterviewReactionEmoji) => void;
};

const ArticleReactionContext = createContext<ArticleReactionContextValue | null>(null);

function ArticleReactionProvider({ editionId, initial, children }: {
  editionId: string;
  initial?: CyclogazetteArticleReactionStates;
  children: ReactNode;
}) {
  const canReact = initial?.canReact ?? false;
  const blockedArticleKeys = useMemo(() => new Set(initial?.blockedArticleKeys), [initial?.blockedArticleKeys]);
  const [articles, setArticles] = useState(initial?.articles ?? {});
  const [pending, setPending] = useState(() => new Set<string>());
  const [errors, setErrors] = useState(() => new Set<string>());
  const inFlight = useRef(new Set<string>());

  async function toggle(target: CyclogazetteArticleReactionTarget, emoji: CyclogazetteInterviewReactionEmoji) {
    const key = cyclogazetteArticleReactionKey(target);
    if (!canReact || blockedArticleKeys.has(key) || inFlight.current.has(key)) return;
    inFlight.current.add(key);
    setPending((current) => new Set(current).add(key));
    setErrors((current) => new Set([...current].filter((item) => item !== key)));

    const previous = articles[key] ?? [];
    const active = !previous.some((reaction) => reaction.emoji === emoji && reaction.reactedByViewer);
    setArticles((current) => ({
      ...current,
      [key]: applyCyclogazetteInterviewReactionState(previous, emoji, active),
    }));

    try {
      const result = await toggleCyclogazetteArticleReactionAction(target, emoji);
      if (!result.success) throw new Error(result.error);
      setArticles((current) => ({
        ...current,
        [key]: applyCyclogazetteInterviewReactionState(previous, emoji, result.active, result.count),
      }));
    } catch {
      setArticles((current) => ({ ...current, [key]: previous }));
      setErrors((current) => new Set(current).add(key));
    } finally {
      inFlight.current.delete(key);
      setPending((current) => new Set([...current].filter((item) => item !== key)));
    }
  }

  return (
    <ArticleReactionContext.Provider value={{ editionId, canReact, blockedArticleKeys, articles, pending, errors, toggle }}>
      {children}
    </ArticleReactionContext.Provider>
  );
}

function ArticleReactions({ id, kind = "edition" }: { id: string; kind?: "media" | "edition" }) {
  const interaction = useContext(ArticleReactionContext);
  const { locale } = useLocale();
  if (!interaction) return null;
  const target: CyclogazetteArticleReactionTarget = kind === "media"
    ? { kind, id }
    : { kind, id, editionId: interaction.editionId };
  const key = cyclogazetteArticleReactionKey(target);
  const isEnglish = locale === "en";

  const reactions = interaction.articles[key] ?? [];
  const canReact = interaction.canReact && !interaction.blockedArticleKeys.has(key);
  if (!canReact && reactions.length === 0) return null;
  const count = reactions.reduce((total, reaction) => total + reaction.count, 0);

  return (
    <details className={styles.reactions}>
      <summary>
        {canReact ? (isEnglish ? "React" : "Réagir") : (isEnglish ? "Reactions" : "Réactions")}
        {count > 0 ? " · " + count : null}
      </summary>
      <InterviewAnswerReactionBar
        questionId={key}
        reactions={reactions}
        canReact={canReact}
        pending={interaction.pending.has(key)}
        isEnglish={isEnglish}
        onToggle={(_, emoji) => interaction.toggle(target, emoji)}
        article
      />
      {interaction.errors.has(key) ? (
        <p role="alert" className="mt-2 text-xs font-bold text-[var(--gazette-accent)]">
          {isEnglish ? "Unable to save this reaction." : "La réaction n’a pas pu être enregistrée."}
        </p>
      ) : null}
    </details>
  );
}

function InterviewAnswerReactionBar({
  questionId,
  reactions,
  canReact,
  pending,
  isEnglish,
  onToggle,
  article = false,
}: {
  questionId: string;
  reactions: readonly CyclogazetteAnswerReactionSummary[];
  canReact: boolean;
  pending: boolean;
  isEnglish: boolean;
  article?: boolean;
  onToggle: (
    questionId: string,
    emoji: CyclogazetteInterviewReactionEmoji,
  ) => void;
}) {
  if (!canReact && reactions.length === 0) return null;

  return (
    <div
      data-interview-answer-reactions={article ? undefined : questionId}
      data-gazette-article-reactions={article ? questionId : undefined}
      className="mt-2 flex flex-wrap items-center gap-1.5"
    >
      <span className="mr-1 text-[9px] font-black uppercase tracking-[0.1em] text-[var(--gazette-muted)]">
        {canReact
          ? isEnglish
            ? "Your impression"
            : "Votre impression"
          : article
            ? (isEnglish ? "Reactions" : "Réactions")
          : isEnglish
            ? "SD reactions"
            : "Réactions des DS"}
      </span>
      {CYCLOGAZETTE_INTERVIEW_REACTION_DEFINITIONS.map((definition) => {
        const summary = reactions.find(
          (reaction) => reaction.emoji === definition.emoji,
        );
        if (!canReact && !summary?.count) return null;
        const label = article && definition.emoji === "🔥"
          ? (isEnglish ? "Striking article" : "Article marquant")
          : isEnglish ? definition.labelEn : definition.labelFr;
        const isNegative = definition.sentiment === "negative";
        return (
          <button
            key={definition.emoji}
            data-reaction-sentiment={definition.sentiment}
            type="button"
            onClick={() => onToggle(questionId, definition.emoji)}
            disabled={!canReact || pending}
            aria-label={`${label}${summary?.count ? ` · ${summary.count}` : ""}`}
            aria-pressed={summary?.reactedByViewer ?? false}
            title={label}
            className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-2 py-1 text-sm transition ${
              summary?.reactedByViewer
                ? "border-[var(--gazette-accent)] bg-[var(--gazette-accent)] text-white"
                : isNegative
                  ? "border-[#A12742]/45 bg-[#A12742]/5 text-[#6E1C2F] hover:border-[#A12742]"
                  : "border-[var(--gazette-rule)]/45 bg-[var(--gazette-card-soft)] text-[var(--gazette-ink)] hover:border-[var(--gazette-accent)]"
            } disabled:cursor-default disabled:hover:border-[var(--gazette-rule)]/45 disabled:opacity-80`}
          >
            <span aria-hidden="true">{definition.emoji}</span>
            {summary?.count ? (
              <span className="text-[10px] font-black">{summary.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function NewsBrief({
  item,
  showRaceEvent,
}: {
  item: PublicGameNewsItem;
  showRaceEvent: boolean;
}) {
  const { locale } = useLocale();
  const localizedItem = localizePublicGameNewsItem(item, locale);
  return (
    <article className={styles.brief}>
      <div className={styles.dateline}>
        {showRaceEvent ? <RaceEventLabel item={localizedItem} /> : null}
        <span>{formatNewsTime(localizedItem.happenedAt, locale)}</span>
      </div>
      <StoryLink item={localizedItem} className="group block">
        <h3 className="group-hover:text-[var(--gazette-accent)]">{localizedItem.title}</h3>
      </StoryLink>
      <div className={styles.copy}>
        {localizedItem.visual?.person ? (
          <div className="float-left mr-3 mb-1">
            <NewsPortrait item={localizedItem} />
          </div>
        ) : null}
        {localizedItem.detail}
      </div>
      <NewsEntityLinks item={localizedItem} />
      <ArticleReactions id={`race:${item.id}`} />
    </article>
  );
}

function NewsEntityLinks({ item }: { item: PublicGameNewsItem }) {
  const { locale } = useLocale();
  if (!item.profileLinks?.length) return null;

  return (
    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] font-bold text-[var(--gazette-secondary)]">
      {item.profileLinks.map((profile) => (
        <Link
          key={`${profile.kind}:${profile.href}`}
          href={profile.href}
          title={locale === "en" ? `Preview ${profile.label}` : `Aperçu de ${profile.label}`}
          className="max-w-full underline decoration-[var(--gazette-rule)] underline-offset-2 hover:text-[var(--gazette-accent)] focus-visible:outline-2"
        >
          {profile.kind === "rider"
            ? locale === "en" ? "Rider" : "Coureur"
            : locale === "en" ? "Team" : "Équipe"} · {profile.label} ↗
        </Link>
      ))}
    </div>
  );
}

function RaceEventLabel({ item }: { item: PublicGameNewsItem }) {
  const { locale } = useLocale();
  const isEnglish = locale === "en";
  const label =
    item.raceEventKind === "incident"
      ? isEnglish
        ? "Race incident"
        : "Incident de course"
      : item.raceEventKind === "breakaway"
        ? isEnglish
          ? "Breakaway rider"
          : "Animateur"
        : isEnglish
          ? "Classification"
          : "Classement";
  return (
    <p
      className={`mb-1 text-[8px] font-black uppercase tracking-[0.16em] ${
        item.raceEventKind === "incident"
          ? "text-[var(--gazette-accent)]"
          : "text-[var(--gazette-secondary)]"
      }`}
    >
      {label}
    </p>
  );
}

function StoryLink({
  item,
  className,
  children,
}: {
  item: PublicGameNewsItem;
  className?: string;
  children: ReactNode;
}) {
  return item.href ? (
    <Link href={item.href} className={className}>
      {children}
    </Link>
  ) : (
    <div className={className}>{children}</div>
  );
}

function NewsPortrait({
  item,
  large = false,
}: {
  item: PublicGameNewsItem;
  large?: boolean;
}) {
  const person = item.visual?.person;
  const sizeClass = large ? "h-28 w-28 sm:h-36 sm:w-36" : "h-14 w-14";
  if (!person) return null;
  if (person.kind === "director") {
    return (
      <SportingDirectorAvatar
        avatarKey={person.avatarKey}
        size={large ? "large" : "small"}
        label={person.label}
        className="grayscale-[20%]"
      />
    );
  }
  return (
    <RiderAvatar
      profileKey={person.profileKey}
      seed={person.seed}
      age={person.kind === "rider" ? person.age : 30}
      jersey={person.kind === "rider" ? person.jersey ?? item.visual?.team?.jersey : item.visual?.team?.jersey}
      label={person.label}
      className={`${sizeClass} border-2 border-[var(--gazette-ink)]/25 grayscale-[12%]`}
    />
  );
}

function SectionTitle({
  eyebrow,
  title,
  sportsDaily = false,
}: {
  eyebrow: string;
  title: string;
  sportsDaily?: boolean;
}) {
  return (
    <div data-gazette-section-title={sportsDaily ? "sports-daily" : undefined}>
      <p
        className={`text-[9px] font-black uppercase tracking-[0.2em] ${
          sportsDaily
            ? "inline-block bg-[var(--gazette-secondary)] px-2 py-1 text-white"
            : "text-[var(--gazette-accent)]"
        }`}
      >
        {eyebrow}
      </p>
      <h2
        className={`mt-1 pb-2 text-2xl font-black leading-none ${
          sportsDaily
            ? "border-b-4 border-[var(--gazette-accent)] font-serif uppercase italic tracking-[-0.03em]"
            : "border-b border-[var(--gazette-ink)] font-serif"
        }`}
      >
        {title}
      </h2>
    </div>
  );
}

function QuietNewsroom() {
  const { locale } = useLocale();
  const isEnglish = locale === "en";
  return (
    <section className="py-12 text-center sm:py-20">
      <p className="text-[10px] font-black uppercase tracking-[0.22em] text-[var(--gazette-accent)]">
        {isEnglish ? "Special edition" : "Édition spéciale"}
      </p>
      <h2 className="mt-3 font-serif text-4xl font-black">
        {isEnglish ? "A quiet day in the peloton" : "Une journée de calme dans le peloton"}
      </h2>
      <p className="mx-auto mt-4 max-w-xl font-serif italic text-[var(--gazette-muted)]">
        {isEnglish
          ? "The newsroom remains on watch. The next results, signings and reactions will appear in the next edition."
          : "La rédaction reste à l’affût. Les prochains résultats, signatures et réactions paraîtront dans l’édition suivante."}
      </p>
    </section>
  );
}

function uniqueStories(items: PublicGameNewsItem[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

function formatIssueDate(value: string, locale: "fr" | "en") {
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Paris",
  }).format(new Date(`${value}T12:00:00Z`));
}

function formatNewsTime(value: string, locale: "fr" | "en") {
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Paris",
  }).format(new Date(value));
}

function localizeJerseyLabel(label: string, isEnglish: boolean) {
  if (!isEnglish) return label;

  const labels: Readonly<Record<string, string>> = {
    "Maillot à pois": "Polka-dot jersey",
    "Maillot vert": "Green jersey",
    "Maillot blanc": "White jersey",
    "Classement équipes": "Team classification",
  };

  return labels[label] ?? label;
}
