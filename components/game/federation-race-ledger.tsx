"use client";

import { useActionState, useState, type ReactNode } from "react";

import { manageFederationCourseAction } from "@/app/jeu/federations/governance-actions";
import { useLocale } from "@/components/i18n/locale-provider";
import Link from "@/components/ui/app-link";
import { initialFederationGovernanceActionState } from "@/lib/game/federation-action-states";
import { getFederationRaceCost, FEDERATION_RACE_TIER_REQUIREMENTS } from "@/lib/game/federation-race-creation";
import { getIntlLocale } from "@/lib/i18n/config";
import type { FederationCountryRace } from "@/services/federation-courses";
import type { FederationRaceCreationState } from "@/services/federation-race-creation";
import type { FederationRaceManagement, ManagedRaceCategory, RaceAccounts, RaceChangeAction, RaceDecision } from "@/services/federation-race-management";

const amount = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const signed = (n: number) => (n > 0 ? "+" : "") + amount.format(n);
const category = { regional: "Régionale", national: "Nationale", continental: "Continentale", world: "Mondiale" };
const up = { regional: "national", national: "continental", continental: "world" } as const;
const down = { regional: null, national: "regional", continental: "national" } as const;
const decisionLabel = { approved: "Adopté", rejected: "Rejeté", conflict: "Non appliqué", voting: "Vote en cours" };
const primaryButton = "min-h-11 rounded-xl bg-[#176349] px-4 py-2 text-sm font-black text-white hover:bg-[#103F33] disabled:opacity-50";

type Context = { creation: FederationRaceCreationState | null; gameYear: number };
type RaceContext = Context & { countryCode: string };

function Metric({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] font-bold">{label}</dt>
      <dd className="mt-1 text-base font-black tabular-nums sm:text-lg">{children}</dd>
    </div>
  );
}

export function FederationRaceLedger({ management, creation, gameYear }: Context & {
  management: FederationRaceManagement | null;
}) {
  const { locale } = useLocale();
  const terms = creation?.terms;
  const accounts = management?.accounts;
  const settled = accounts?.filter((row) => row.is_completed && row.net_return !== null);
  const completedNet = settled?.reduce((sum, row) => sum + (row.net_return ?? 0), 0);
  const hasPreview = gameYear < 7;
  const project = creation?.project;
  return (
    <header className="overflow-hidden rounded-[1.5rem] bg-[#123B34] text-white shadow-sm">
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[#AFDFCA]">Saison {gameYear}</p>
            <h2 className="mt-1 text-2xl font-black sm:text-3xl">Courses du pays</h2>
          </div>
          {creation && <a href="#creation-course" className="hidden min-h-11 items-center rounded-xl bg-[#FFE49A] sm:inline-flex px-4 text-sm font-black text-[#3A3016] hover:bg-[#FFEDA9]">
            {project?.status === "voting" ? "Consulter le vote" : project ? "Voir le projet" : "Créer une course"} · S{gameYear + 1} →
          </a>}
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-white/20 pt-4 sm:grid-cols-4">
          <Metric label="Courses hors locales">{terms ? `${terms.existingRaceCount} / ${terms.capacity}` : "—"}</Metric>
          <Metric label="Budget disponible">{terms && creation ? amount.format(creation.availableBalance) : "—"}</Metric>
          <Metric label="Entretien des épreuves">{accounts ? amount.format(accounts.reduce((sum, row) => sum + row.maintenance_cost, 0)) : "—"}</Metric>
          <Metric label={hasPreview ? "Solde simulé · courses terminées" : "Solde net · courses terminées"}>{settled?.length && completedNet !== undefined ? signed(completedNet) : "—"}</Metric>
        </dl>
        <p className="mt-4 text-sm font-semibold leading-6 text-[#DDEFE8]">
          Les décisions concernent la saison {gameYear + 1}.
          {creation?.voteDeadline && creation.viewerIsPresident && (
            <> {creation.voteWindowOpen ? <>Ouverture des votes jusqu’au <Deadline instant={creation.voteDeadline} locale={getIntlLocale(locale)} />.</> : "La période d’ouverture des votes est terminée."}</>
          )}
        </p>
        {project && (project.status === "voting" || project.status === "scheduled") && (
          <a className="mt-3 block rounded-xl bg-white/10 px-4 py-3 text-sm font-bold text-[#FFE49A]" href="#creation-course">
            {project.status === "voting" ? "Création soumise au vote" : "Nouvelle course adoptée"} · {project.name} · S{project.activationGameYear} →
          </a>
        )}
      </div>
      <div className="bg-[#EAF5EF] px-5 py-3 text-xs font-semibold leading-5 text-[#244C42] sm:px-6">
        {hasPreview
          ? <p className="font-bold">Simulation sur les résultats actuels. Le nouveau barème s’applique aux épreuves de S7, avec un premier règlement au début de S8.</p>
          : <p>Les recettes des épreuves terminées, déduction faite de l’entretien, seront réglées à l’ouverture de la saison {gameYear + 1}.</p>}
        <details className="mt-1">
          <summary className="cursor-pointer font-black">Combien de courses et de quel niveau ?</summary>
          <p className="mt-2">Le Bureau donne deux places au niveau 1, puis une de plus par niveau. À 800 de renommée, le pays gagne une place. La spécialisation Calendrier territorial en ajoute une dès le niveau 3.</p>
          <p>Une promotion remplace la catégorie de la course, sans utiliser de place supplémentaire.</p>
          <ul className="my-2 grid gap-2 sm:grid-cols-3">
            {(["national","continental","world"] as const).map((tier) => (
              <li key={tier} className="rounded-lg bg-white px-3 py-2">
                <strong className="block font-black">{category[tier]}</strong>
                Bureau niv. {FEDERATION_RACE_TIER_REQUIREMENTS[tier].office} · Renommée {FEDERATION_RACE_TIER_REQUIREMENTS[tier].renown}
              </li>
            ))}
          </ul>
          <p>La Mondiale est accessible uniquement par promotion si le pays n’en a aucune de prévue ou en vote. Les Mondiales existantes et les Élites sont protégées.</p>
        </details>
        <details className="mt-1">
          <summary className="cursor-pointer font-black">Comment une course rapporte-t-elle de l’argent ?</summary>
          <p className="mt-2">Les partants comptent pour 70 % et les pays de leurs équipes pour 30 %. Seul le départ de la première étape compte. Les équipes de détection sont exclues.</p>
          <p>À l’objectif, les recettes couvrent l’entretien. Le Bureau ajoute son bonus. Une faible participation peut entraîner une perte.</p>
          <p>Par étape, l’entretien coûte 20 000 € en régionale, 40 000 € en nationale et 80 000 € en continentale. La première édition d’une création fédérale est incluse.</p>
          <p>Une course promue en Mondiale coûte 160 000 € par étape à entretenir. Elle vise 160 partants et 20 pays.</p>
        </details>
        {(!accounts || !management?.decisions) && (
          <p className="mt-2 text-[#963C23]" role="status">Une partie des données est indisponible. Actualisez la page avant de prendre une décision.</p>
        )}
      </div>
    </header>
  );
}

function Deadline({ instant, locale }: { instant: string; locale: string }) {
  return (
    <time dateTime={instant}>
      {new Date(instant).toLocaleString(locale, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" })} (Paris)
    </time>
  );
}

export function RaceDecisionPanel({ race, account, decision, children, ...context }: RaceContext & {
  race: FederationCountryRace;
  account?: RaceAccounts;
  decision?: RaceDecision;
  children: ReactNode;
}) {
  const tier = decision?.source_category ?? account?.category_code;
  return (
    <div className="text-[#183F37]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-black uppercase tracking-widest text-[#427464]">
            {tier && category[tier]} · {race.format === "one_day" ? "Classique" : <>{race.totalStageCount} étapes</>}
          </p>
          <h3 className="mt-1 break-words text-lg font-black">
            <Link href={`/jeu/courses/${race.slug}`} className="hover:underline">{race.name} ↗</Link>
          </h3>
          {children}
        </div>
        {account && (
          <div className="rounded-xl bg-[#F0F6F2] px-3 py-2 text-sm font-black">
            {account.is_completed && account.net_return !== null ? (
              <span className={account.net_return < 0 ? "text-[#A43229]" : "text-[#176349]"}>
                {account.is_preview ? "Simulation" : "Solde net"} · {signed(account.net_return)}
              </span>
            ) : "En attente des résultats"}
          </div>
        )}
      </div>
      {account && (
        <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-[#315B3E]/10 p-3 text-[#375C53] sm:grid-cols-4">
          <Metric label="Partants / objectif">{account.is_completed ? account.starter_count : "—"} / {account.starter_target}</Metric>
          <Metric label="Pays / objectif">{account.is_completed ? account.country_count : "—"} / {account.country_target}</Metric>
          <Metric label="Recettes">{account.gross_revenue === null ? "—" : amount.format(account.gross_revenue)}</Metric>
          <Metric label="Entretien">{account.first_edition_included ? "Inclus" : amount.format(account.maintenance_cost)}</Metric>
        </dl>
      )}
      {decision && <Decision key={decision.change_id ?? race.id} row={decision} {...context} />}
    </div>
  );
}

function ChangeSummary({ target, cost, gameYear, stages }: {
  target: ManagedRaceCategory | null; cost: number; gameYear: number; stages: number;
}) {
  return (
    <div className="my-3 space-y-1 text-sm font-bold">
      {target ? (
        <>
          <p>S{gameYear + 1} · {category[target]} · {stages === 1 ? "Classique" : <>{stages} étapes</>}</p>
          <p>Entretien prévu · {amount.format((target === "world" ? 160_000 : getFederationRaceCost({ categoryCode: target, stageCount: 1 }).annualMaintenance) * stages)}</p>
          {cost > 0 && <p>Coût de promotion · {amount.format(cost)}</p>}
        </>
      ) : <p>Retrait du calendrier dès la saison {gameYear + 1}. La course libère une place à partir de cette saison et son palmarès est conservé.</p>}
    </div>
  );
}

function Requirement({ met, children }: { met: boolean; children: ReactNode }) {
  return (
    <li className={met ? "text-[#175D47]" : "font-bold text-[#8F331F]"}>
      <span className="mr-1 font-black">{met ? "✓" : "✗"}</span>{children}
    </li>
  );
}

function Decision({ row, countryCode, gameYear, creation }: RaceContext & { row: RaceDecision }) {
  const { locale } = useLocale();
  const [state, submit, pending] = useActionState(manageFederationCourseAction, initialFederationGovernanceActionState);
  const [choice, setChoice] = useState<RaceChangeAction | "">("");
  const message = state.status !== "idle" && (
    <p role="status" className={state.status === "error" ? "mt-2 font-bold text-[#A43229]" : "mt-2 font-bold text-[#176349]"}>{state.message}</p>
  );
  if (row.change_id && row.status) {
    return (
      <div className="mt-3 rounded-xl bg-[#FFF7DF] p-4 text-sm text-[#593F14]">
        <p className="font-black">{decisionLabel[row.status]} · {row.action === "retire" ? "Retrait" : row.action === "promote" ? "Promotion" : "Rétrogradation"}</p>
        {row.status === "rejected" || row.status === "conflict" ? <p>Course maintenue en S{gameYear + 1}.</p> : (
          <ChangeSummary target={row.target_category} cost={row.promotion_cost} gameYear={gameYear} stages={row.stage_count} />
        )}
        {row.status === "conflict" && <p>Le calendrier ou les engagements ont changé. La course est conservée.</p>}
        {row.promotion_cost > 0 && row.status !== "approved" && <p>{row.status === "voting" ? "Montant réservé jusqu’au résultat du vote." : "Montant remboursé."}</p>}
        <p>{row.approve_votes} pour · {row.reject_votes} contre · {row.electorate_count} votants</p>
        {row.status === "voting" && row.vote_closes_at && (
          <p>Fin du vote · <Deadline instant={row.vote_closes_at} locale={getIntlLocale(locale)} /></p>
        )}
        {row.can_vote && (
          <form action={submit} className="mt-3">
            <input type="hidden" name="countryCode" value={countryCode} />
            <input type="hidden" name="intent" value="vote" />
            <input type="hidden" name="changeId" value={row.change_id} />
            <p className="mb-2 text-xs">Vote modifiable jusqu’à la clôture. En cas d’égalité, le projet est rejeté.</p>
            <div className="flex flex-wrap gap-2">
              {(["approve", "reject"] as const).map((value) => (
                <button key={value} type="submit" name="choice" value={value} disabled={pending}
                  aria-pressed={row.viewer_vote === value}
                  className={row.viewer_vote === value ? primaryButton : "min-h-11 rounded-xl border border-[#805C21]/30 bg-white px-4 text-sm font-black disabled:opacity-50"}>
                  {row.viewer_vote === value ? "✓ " : ""}{value === "approve" ? "Pour" : "Contre"}
                </button>
              ))}
            </div>
            {message}
          </form>
        )}
      </div>
    );
  }
  if (row.blocked_reason) return <p className="mt-3 text-xs font-bold text-[#835414]">{row.blocked_reason}</p>;
  if (!creation?.viewerIsPresident) return null;
  if (!creation.voteWindowOpen) return <p className="mt-3 text-xs font-bold text-[#835414]">La période d’ouverture des votes est terminée.</p>;
  const higher = up[row.source_category];
  const lower = down[row.source_category];
  const level = creation.terms?.officeLevel ?? 0;
  const renown = creation.terms?.liveRenown ?? creation.terms?.renown ?? 0;
  const minimum = FEDERATION_RACE_TIER_REQUIREMENTS[higher];
  const qualified = row.qualifying_season != null;
  const slot = higher !== "world" || row.world_taken === false;
  const affordable = creation.availableBalance >= row.promotion_cost;
  const eligible = qualified && slot && affordable && level >= minimum.office && renown >= minimum.renown;
  const tooLate = row.last_start_at && creation.voteDeadline &&
    Date.parse(row.last_start_at) >= Date.parse(creation.voteDeadline);
  const cost = choice === "promote" ? row.promotion_cost : 0;
  const target = choice === "promote" ? higher : choice === "demote" ? lower : null;
  return (
    <details className="mt-3 rounded-xl bg-[#EBF5F1] text-sm">
      <summary className="cursor-pointer p-3 font-black text-[#175D47]">
        Gérer la course · S{gameYear + 1}
        <span className={`ml-2 inline-flex rounded-full px-2 py-1 text-[11px] ${eligible ? "bg-white" : "bg-[#FFF2D0] text-[#7F451A]"}`}>
          {eligible ? "Promotion possible" : "Voir les conditions de promotion"}
        </span>
      </summary>
      <form action={submit} className="px-3 pb-4">
        <input type="hidden" name="countryCode" value={countryCode} />
        <input type="hidden" name="intent" value="propose" />
        <input type="hidden" name="raceId" value={row.race_id} />
        <label className="block font-bold">Décision proposée
          <select className="mt-1 block min-h-11 w-full rounded-lg border border-[#315B3E]/25 bg-white px-2"
            name="action" value={choice} onChange={(event) => setChoice(event.target.value as typeof choice)} required disabled={pending}>
            <option value="">Conserver la course en l’état</option>
            <option value="promote">Promouvoir · {category[higher]}</option>
            {lower && <option value="demote">Rétrograder · {category[lower]}</option>}
            <option value="retire">Ne pas reconduire</option>
          </select>
        </label>
        {(choice === "promote" || (!choice && !eligible)) && (
          <section aria-live="polite" className="mt-3 rounded-xl border border-[#315B3E]/10 bg-white p-3 text-xs font-semibold leading-5">
            <h4 className="font-black text-[#183F37]">Accès à la catégorie · {category[higher]}</h4>
            <ul className="mt-1 grid gap-x-4 sm:grid-cols-2">
              <Requirement met={level >= minimum.office}>Bureau niv. {level} · minimum {minimum.office}</Requirement>
              <Requirement met={renown >= minimum.renown}>Renommée {renown} · minimum {minimum.renown}</Requirement>
              <Requirement met={qualified}>
                {qualified ? <>Édition terminée en S{row.qualifying_season} · {category[row.source_category]}</> :
                  <>Aucune édition terminée à ce niveau entre S{gameYear - 2} et S{gameYear}.</>}
              </Requirement>
              <Requirement met={affordable}>
                {affordable ? <>Fonds disponibles · {amount.format(creation.availableBalance)}</> :
                  <>Montant manquant · {amount.format(row.promotion_cost - creation.availableBalance)}</>}
              </Requirement>
              {higher === "world" && (
                <Requirement met={slot}>
                  {slot ? "Place mondiale disponible" : "Une Mondiale est déjà prévue ou en vote pour cette saison."}
                </Requirement>
              )}
            </ul>
            {!qualified && row.last_start_at && (
              <p className="mt-2 text-[#77421C]">
                Dernier départ · <Deadline instant={row.last_start_at} locale={getIntlLocale(locale)} />.{" "}
                {tooLate ? "Il intervient après la date limite. La promotion pourra être proposée la saison suivante si la course se termine."
                  : "La course doit être terminée avant l’ouverture du vote."}
              </p>
            )}
            {!choice && <p className="mt-1 font-bold">Coût de promotion · {amount.format(row.promotion_cost)}</p>}
          </section>
        )}
        {choice && (
          <>
            <ChangeSummary target={target} cost={cost} gameYear={gameYear} stages={row.stage_count} />
            {cost > 0 && (cost > creation.availableBalance
              ? <p className="font-bold text-[#A43229]">Budget disponible insuffisant pour réserver cette promotion.</p>
              : <p>Budget après réservation · {amount.format(creation.availableBalance - cost)}. Remboursement si la promotion échoue.</p>)}
            <p className="my-3 text-xs font-semibold leading-5">Un seul vote par course et par saison. Votre voix est enregistrée pour le projet. Il faut plus de voix pour que de voix contre.</p>
            <button type="submit" className={primaryButton} disabled={pending || (choice === "promote" && !eligible)}>
              {pending ? "Ouverture…" : "Ouvrir le vote · 24 h"}
            </button>
          </>
        )}
        {message}
      </form>
    </details>
  );
}
