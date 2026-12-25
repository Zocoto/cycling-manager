"use client";

import Link from "@/components/ui/app-link";

import { useLocale } from "@/components/i18n/locale-provider";
import { localizeCyclogazetteText } from "@/lib/i18n/cyclogazette-en";
import type { CyclogazetteArchiveSeason } from "@/lib/game/cyclogazette";

export function CyclogazetteArchiveNavigation({
  seasons,
  currentEditionId,
  latestEditionId,
}: {
  seasons: CyclogazetteArchiveSeason[];
  currentEditionId: string;
  latestEditionId: string;
}) {
  const { locale } = useLocale();
  const isEnglish = locale === "en";
  if (seasons.length === 0) return null;

  return (
    <nav
      aria-label={isEnglish ? "The Cyclogazette archives" : "Archives de La Cyclogazette"}
      className="mx-auto mb-2 grid max-w-[1380px] grid-cols-2 items-start border-y border-[#8B7956]/50 bg-[#F4EBD2] text-[#241F18]"
    >
      <details key={currentEditionId} className="group/archive col-start-1 col-end-3 row-start-1 min-w-0">
        <summary
          className={`flex min-h-11 cursor-pointer list-none items-center gap-1.5 px-2 font-serif text-xs font-bold hover:text-[#A12742] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#A12742] sm:gap-2 sm:px-4 sm:text-base [&::-webkit-details-marker]:hidden ${
            currentEditionId !== latestEditionId ? "w-1/2" : ""
          }`}
        >
          <span>{isEnglish ? "Gazette archives" : "Archives de la Gazette"}</span>
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className="size-3.5 shrink-0 text-[#A12742] transition-transform group-open/archive:rotate-180"
          >
            <path d="m3 6 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
        </summary>
        <div className="grid items-start gap-2 border-t border-[#241F18]/30 p-2 sm:p-3 lg:grid-cols-2">
          {seasons.map((season) => {
            const containsCurrent = season.editions.some(
              (edition) => edition.id === currentEditionId,
            );
            return (
              <details
                key={season.seasonId}
                open={containsCurrent}
                className="group/season border border-[#806C45]/35 bg-[#F6EDD7]/70"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-xs font-black uppercase tracking-[0.15em] marker:hidden [&::-webkit-details-marker]:hidden">
                  <span>{isEnglish ? "Season" : "Saison"} {season.seasonName}</span>
                  <span className="flex items-center gap-2 text-[9px] text-[#7A6B4B]">
                    {season.editions.length} {isEnglish ? `issue${season.editions.length > 1 ? "s" : ""}` : `numéro${season.editions.length > 1 ? "s" : ""}`}
                    <span aria-hidden="true" className="text-base transition group-open/season:rotate-45">
                      +
                    </span>
                  </span>
                </summary>
                <div className="grid max-h-64 gap-px overflow-y-auto border-t border-[#806C45]/35 bg-[#806C45]/20 sm:grid-cols-2">
                  {season.editions.map((edition) => {
                    const isCurrent = edition.id === currentEditionId;
                    const isLatest = edition.id === latestEditionId;
                    return (
                      <Link
                        key={edition.id}
                        prefetch={false}
                        href={`/jeu/gazette?edition=${edition.id}`}
                        aria-current={isCurrent ? "page" : undefined}
                        className={`min-w-0 bg-[#F6EDD7] px-3 py-3 transition hover:bg-[#E4D4AE] ${
                          isCurrent ? "ring-2 ring-inset ring-[#A12742]" : ""
                        }`}
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-[9px] font-black uppercase tracking-[0.13em] text-[#A12742]">
                            {isEnglish ? "Day" : "Jour"} {edition.dayNumber} · N° {edition.issueNumber}
                          </span>
                          {isLatest ? (
                            <span className="bg-[#241F18] px-1.5 py-0.5 text-[8px] font-black uppercase tracking-[0.12em] text-[#F4EBD2]">
                              {isEnglish ? "Latest" : "Dernière"}
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-1 block truncate font-serif text-sm font-black">
                          {localizeCyclogazetteText(edition.subtitle, locale)}
                        </span>
                        <time
                          dateTime={edition.issueDate}
                          className="mt-1 block text-[9px] font-bold uppercase tracking-[0.1em] text-[#7A6B4B]"
                        >
                          {formatArchiveDate(edition.issueDate, locale)}
                        </time>
                      </Link>
                    );
                  })}
                </div>
              </details>
            );
          })}
        </div>
      </details>
      {currentEditionId !== latestEditionId ? (
        <Link
          href="/jeu/gazette"
          className="z-10 col-start-2 row-start-1 flex min-h-11 justify-self-end items-center justify-end px-2 text-right text-[10px] font-bold text-[#8D2139] underline decoration-current/40 underline-offset-2 hover:decoration-current focus-visible:outline-2 focus-visible:-outline-offset-2 sm:px-4 sm:text-xs"
        >
          {isEnglish ? "Back to the latest front page" : "Revenir à la dernière Une"}
        </Link>
      ) : null}
    </nav>
  );
}

function formatArchiveDate(value: string, locale: "fr" | "en") {
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", {
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Paris",
  }).format(new Date(`${value}T12:00:00Z`));
}
