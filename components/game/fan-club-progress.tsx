import {
  FAN_CLUB_THRESHOLDS,
  getFanClubLevel,
} from "@/lib/game/fan-club-levels";
import { FAN_CLUB_SHOP_LEVELS, type FanClubLiveData } from "@/lib/game/fan-club-pilot";

const count = new Intl.NumberFormat("fr-FR");
type Level = ReturnType<typeof getFanClubLevel>;

function gain(value: number, saving = false) {
  return value ? `${saving ? "−" : "+"}${value} %` : "—";
}

export function FanClubProgress({
  data, headquartersLevel, shopLevel, stock,
}: {
  data: FanClubLiveData;
  headquartersLevel: number;
  shopLevel: number;
  stock: number;
}) {
  const active = getFanClubLevel(data.supporterCount);
  const next = active.nextThreshold === null ? null : getFanClubLevel(active.nextThreshold);
  const capacity = FAN_CLUB_SHOP_LEVELS.find((item) => item.level === shopLevel)?.capacity;
  const progress = next ? (data.supporterCount - active.threshold) / (next.threshold - active.threshold) : 1;

  return (
    <header className="mb-4 overflow-hidden rounded-3xl border border-[var(--fan-line)] bg-white shadow-[0_14px_36px_var(--fan-shadow)]">
      <div className="relative overflow-hidden bg-[linear-gradient(115deg,var(--fan-ink),var(--fan-primary))] p-4 text-white sm:px-7 sm:py-5">
        <div aria-hidden="true" className="pointer-events-none absolute -right-8 -top-20 h-80 w-60 skew-x-[-22deg] border-x-[30px] border-white/[.04] bg-white/[.025]" />
        <div className="relative flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-white/15 pb-3">
          <h1 className="min-w-0 text-xl font-black tracking-tight [overflow-wrap:anywhere] sm:text-2xl">
            <span className="text-[var(--fan-accent)]">Fan Club</span> · {data.teamName}
          </h1>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-bold text-white/90">
            <span>Siège · N{headquartersLevel}</span>
            {capacity ? <span>Magasin · N{shopLevel} · {count.format(stock)} / {count.format(capacity)}</span> : null}
          </div>
        </div>

        <div className="relative mt-4 grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center lg:gap-10">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-white/85">Supporters</p>
                <strong className="text-3xl font-black tabular-nums tracking-tight sm:text-4xl">{count.format(data.supporterCount)}</strong>
              </div>
              <div className="text-right">
                <p className="text-xs font-bold text-white/85">Ferveur</p>
                <strong className="text-2xl font-black tabular-nums">{data.fervor}<span className="text-sm text-white/75"> / 100</span></strong>
              </div>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/15" aria-hidden="true">
              <div className="h-full rounded-full bg-[var(--fan-accent)]" style={{ width: `${progress * 100}%` }} />
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-3 text-xs">
              <strong className="shrink-0 font-black text-[var(--fan-accent)]">
                {active.level ? <>Palier {active.level}</> : "Départ"}
              </strong>
              <span className="text-right font-bold text-white/95">
                {next ? <>Encore {count.format(next.threshold - data.supporterCount)} pour atteindre {count.format(next.threshold)}</> : "Dernier palier atteint"}
              </span>
            </div>
          </div>
          <div data-site-theme-preserve className="rounded-2xl bg-black/20 px-3 py-2 sm:px-5">
            <table className="w-full text-right text-xs font-extrabold tabular-nums sm:text-sm">
              <thead className="text-xs text-white/80">
                <tr>
                  <th scope="col" className="py-1 text-left">Avantages</th>
                  <th scope="col" className="px-2">Actuels</th>
                  {next && <th scope="col">À {count.format(next.threshold)}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {([
                  ["Demande en boutique", "shopBonus"],
                  ["Trajets en car", "tripDiscount"],
                  ["Soutien en course", "raceBonus"],
                ] as const).map(([label, key]) => (
                  <tr key={key}>
                    <th scope="row" className="py-1.5 text-left text-white!">{label}</th>
                    <td className="whitespace-nowrap px-2 font-black text-[var(--fan-accent)]">{gain(active[key], key === "tripDiscount")}</td>
                    {next && <td className="whitespace-nowrap text-white/90">{gain(next[key], key === "tripDiscount")}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <details className="group px-4 sm:px-7">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-black text-[var(--fan-primary)]">
          Comment progresser ?
          <span aria-hidden="true" className="text-lg group-open:rotate-180">⌄</span>
        </summary>
        <div className="grid gap-4 pb-5 text-sm font-semibold leading-6 text-[var(--fan-ink)] lg:grid-cols-2 lg:gap-10">
          <div className="space-y-2">
            <p>Les résultats de l’équipe, ses coureurs et le Siège attirent des supporters. Dépenser des points de réputation du DS ne fait plus partir de supporters.</p>
            <p>Les résultats des sept derniers jours font varier la ferveur. Plus elle monte, plus les supporters achètent en boutique et encouragent vos coureurs.</p>
            <p>Le bilan du matin intègre les résultats et les transferts de la veille. Les interventions médias ont un effet immédiat.</p>
            {data.supporterBreakdown.reputation > 0 && <p>Le public historique protège les anciens clubs pendant la transition. Le palmarès prend progressivement le relais.</p>}
            <p>Le palier dépend du nombre actuel de supporters. Les avantages du palier remplacent ceux du précédent.</p>
            {!shopLevel && <p>La hausse de la demande s’appliquera dès l’ouverture du magasin.</p>}
          </div>
          <table className="w-full self-start text-right text-xs tabular-nums sm:text-sm">
            <thead>
              <tr>
                <th scope="col" className="py-1 text-left">Supporters</th>
                <th scope="col">Boutique</th>
                <th scope="col">Trajets</th>
                <th scope="col">Soutien</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--fan-line)]">
              {FAN_CLUB_THRESHOLDS.map((threshold) => (
                <LevelRow key={threshold} tier={getFanClubLevel(threshold)} current={threshold === active.threshold} />
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </header>
  );
}

function LevelRow({ tier, current }: { tier: Level; current: boolean }) {
  return (
    <tr aria-current={current || undefined} className={current ? "bg-[var(--fan-soft)] font-black text-[var(--fan-primary)]" : undefined}>
      <th scope="row" className="py-1.5 text-left">{count.format(tier.threshold)}{current && " ✓"}</th>
      <td>{gain(tier.shopBonus)}</td>
      <td>{gain(tier.tripDiscount, true)}</td>
      <td>{gain(tier.raceBonus)}</td>
    </tr>
  );
}
