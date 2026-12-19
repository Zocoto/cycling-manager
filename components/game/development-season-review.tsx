import Link from "@/components/ui/app-link";
import { getDevelopmentSeasonReview } from "@/lib/game/development-season-review";
import { RIDER_RATING_AXES } from "@/lib/game/rider-profile";
import type { DevelopmentTeamOverview } from "@/services/development-team";

function ordinal(rank: number) {
  return rank === 1 ? "1er" : `${rank}e`;
}

export function DevelopmentSeasonReview({ overview }: { overview: DevelopmentTeamOverview }) {
  const { standings, revelation } = getDevelopmentSeasonReview(overview);
  if (!standings.length) return null;

  return (
    <section className="space-y-3">
      {revelation ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E6D8AF] bg-[#FFF9E6] px-4 py-3 text-[#654B12] sm:px-5">
          <div className="min-w-0">
            <h3 className="text-[10px] font-black uppercase tracking-widest">Révélation de la semaine</h3>
            <p className="mt-1 break-words text-sm font-bold">
              <Link className="font-black hover:underline" href={`/jeu/centre-de-formation/development/${revelation.rider.id}`}>
                {revelation.rider.firstName} {revelation.rider.lastName}
              </Link>
              <span> · {revelation.weekRace}</span>
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold">Meilleure place de la saison au classement final</p>
            <p className="font-black tabular-nums">{ordinal(revelation.previousBest)} → {ordinal(revelation.weekBest)}</p>
          </div>
        </div>
      ) : null}
      <details className="rounded-2xl border border-[#315B3E]/15 bg-white text-[#123F36]">
        <summary className="cursor-pointer p-4 text-sm font-black sm:px-5">
          Bilan individuel de la saison
        </summary>
        <div className="divide-y divide-[#315B3E]/10 border-t border-[#315B3E]/10">
          {standings.map(({ rider, points, editions, wins, podiums, stageWins, gains, bestRank }) => (
            <article key={rider.id} className="grid gap-2 p-4 text-xs sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-center sm:px-5">
              <div>
                <Link className="break-words text-sm font-black hover:underline" href={`/jeu/centre-de-formation/development/${rider.id}`}>
                  {rider.firstName} {rider.lastName}
                </Link>
                <span className="ml-2 font-black text-[#176951]">{points} pts</span>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 font-semibold text-[#526B63]">
                  <span>Épreuves · {editions.size}</span>
                  {Number.isFinite(bestRank) ? <span>Meilleure place · {ordinal(bestRank)}</span> : null}
                  <span>Victoires · {wins}</span>
                  <span>Podiums · {podiums}</span>
                  {stageWins ? <span>Étapes gagnées · {stageWins}</span> : null}
                </div>
              </div>
              {gains.size ? (
                <div className="flex flex-wrap items-center gap-1 font-bold text-[#176951]">
                  <span className="w-full text-[11px] text-[#526B63]">Progression en course</span>
                  {RIDER_RATING_AXES.map((axis) => {
                    const value = gains.get(axis.key);
                    return value ? (
                      <span key={axis.key} title={axis.label} className="rounded-md bg-[#E8F4EB] px-2 py-1 tabular-nums">
                        +{value.toLocaleString("fr-FR", { maximumFractionDigits: 3 })} {axis.shortLabel}
                      </span>
                    ) : null;
                  })}
                </div>
              ) : null}
            </article>
          ))}
        </div>
      </details>
    </section>
  );
}
