import { SponsorCountryBadge } from "@/components/game/sponsor-country-badge";
import { SponsorJerseyPreview } from "@/components/game/sponsor-jersey-preview";
import { SponsorLogo } from "@/components/game/sponsor-logo";
import { SponsorObjectiveTitle } from "@/components/game/sponsor-objective-title";
import { SponsorMainObjectiveTermsCard } from "@/components/game/sponsor-main-objective-terms";
import { SponsorReputationInvestmentOptions } from "@/components/game/sponsor-reputation-investment-options";
import { getSeasonNegotiationStartDay } from "@/lib/game/season-clock";
import { DIVISION_RULES } from "@/lib/game/economy";
import { isSponsorObjectiveDifficulty, SPONSOR_OBJECTIVE_DIFFICULTY_CONFIG } from "@/lib/game/sponsor-negotiation";
import {
  SPONSOR_SPORTING_PHILOSOPHY_CONFIG,
  type SponsorSportingPhilosophy,
} from "@/lib/game/sponsor-philosophy";
import type { PersistedSponsorOffer } from "@/services/persisted-sponsor-offers";
import type { PersistedSponsorObjective } from "@/types/sponsor-objective";
import type {
  FutureSponsoringState,
  PersistedSponsorContract,
} from "@/services/sponsoring-workflow";

import { signSponsorOfferAction } from "./actions";
import {
  ConfirmSponsorButton,
  SponsorJerseySelector,
} from "./sponsoring-controls";
import { SponsorNegotiationControl } from "./sponsor-negotiation-control";

export function FutureSponsoringSection({
  state,
  reputationPoints,
}: {
  state: FutureSponsoringState;
  reputationPoints: number;
}) {
  return (
    <section className="mt-10 border-t border-[#315B3E]/15 pt-10">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#278B70]">
            Préparation de la saison suivante
          </p>

          <h2 className="mt-3 text-3xl font-black tracking-[-0.035em]">
            {getFutureSectionTitle(state)}
          </h2>

          <p className="mt-3 max-w-3xl leading-7 text-[#60756E]">
            {getFutureSectionIntroduction(state)}
          </p>
        </div>

        <span className="rounded-full border border-[#278B70]/25 bg-[#D7EEE8] px-4 py-2 text-sm font-black text-[#0B4A3B]">
          {getTargetSeasonName(state)}
        </span>
      </header>

      {state.kind === "unavailable" ? (
        <aside role="alert" className="mt-7 rounded-2xl border border-amber-300 bg-amber-50 px-6 py-5 text-amber-950">
          <p className="font-black">La préparation de la saison suivante est temporairement indisponible.</p>
          <p className="mt-2 leading-7">
            Vos informations de la saison en cours restent consultables.
            Réessayez en rechargeant cette page ; aucun nouveau contrat n’a été signé.
          </p>
          <a href="/jeu/sponsoring" className="mt-4 inline-block rounded-xl bg-amber-900 px-4 py-2 font-bold text-white">
            Réessayer
          </a>
        </aside>
      ) : null}

      {state.kind === "locked" ? (
        <FutureLockedNotice state={state} />
      ) : null}

      {state.kind === "reputation-locked" ? (
        <FutureReputationLockedNotice state={state} />
      ) : null}

      {state.kind === "continuing" ? (
        <ContinuingContractNotice state={state} />
      ) : null}

      {state.kind === "offers" ? (
        <FutureOffersSection state={state} reputationPoints={reputationPoints} />
      ) : null}

      {state.kind === "jersey-selection" ? (
        <FutureJerseySelection state={state} />
      ) : null}

      {state.kind === "planned" ? (
        <FuturePlannedContract state={state} />
      ) : null}
    </section>
  );
}

function FutureReputationLockedNotice({
  state,
}: {
  state: Extract<
    FutureSponsoringState,
    { kind: "reputation-locked" }
  >;
}) {
  const progress = Math.min(
    100,
    Math.round(
      (state.currentReputation / state.requiredReputation) * 100
    )
  );

  return (
    <aside className="mt-7 rounded-2xl border border-amber-300 bg-amber-50 px-6 py-5 text-amber-950 shadow-[0_14px_34px_rgba(120,83,20,0.06)]">
      <p className="font-black">
        Votre contrat actuel reste valable, mais les nouvelles offres sont
        verrouillées.
      </p>
      <p className="mt-2 leading-7">
        Atteignez {state.requiredReputation} points de réputation pour
        négocier le sponsor de {state.targetSeasonName}.
      </p>
      <div className="mt-4 h-3 overflow-hidden rounded-full bg-amber-200">
        <div
          className="h-full rounded-full bg-amber-600"
          style={{ width: `${progress}%` }}
        />
      </div>
      <p className="mt-2 text-sm font-black">
        {state.currentReputation} / {state.requiredReputation} points
      </p>
    </aside>
  );
}

function FutureLockedNotice({
  state,
}: {
  state: Extract<FutureSponsoringState, { kind: "locked" }>;
}) {
  const remainingDays = Math.max(
    state.opensOnDay - state.currentDayNumber,
    0
  );

  return (
    <aside className="mt-7 rounded-2xl border border-amber-300 bg-amber-50 px-6 py-5 text-amber-950 shadow-[0_14px_34px_rgba(120,83,20,0.06)]">
      <p className="font-black">
        La fenêtre de sponsoring ouvrira au jour {state.opensOnDay}.
      </p>

      <p className="mt-2 leading-7">
        Vous êtes actuellement au jour {state.currentDayNumber}. Les offres
        destinées à {state.targetSeasonName} seront accessibles dans{" "}
        {remainingDays} jour{remainingDays === 1 ? "" : "s"}. Aucune
        signature ne peut activer un nouveau sponsor pendant la saison en
        cours.
      </p>
      {state.renewalPending ? (
        <p className="mt-2 text-sm leading-6">
          À l’échéance, la reconduction dépend du bilan moyen du contrat, du prestige du sponsor et de votre réputation.
        </p>
      ) : null}
    </aside>
  );
}

function ContinuingContractNotice({
  state,
}: {
  state: Extract<
    FutureSponsoringState,
    { kind: "continuing" }
  >;
}) {
  const contract = state.contract;
  const selectedNextJerseyId =
    contract.pendingJerseySeasonId !== null
      ? contract.pendingJerseyId
      : contract.selectedJerseyId;

  return (
    <div>
      <aside className="mt-7 rounded-2xl border border-[#278B70]/25 bg-[#D7EEE8]/85 px-6 py-5 text-[#0B4A3B] shadow-[0_14px_34px_rgba(19,60,46,0.06)]">
        <p className="font-black">
          Votre contrat actuel couvre déjà {state.targetSeasonName}.
        </p>

        <p className="mt-2 leading-7 text-[#48665F]">
          Aucun renouvellement n’est nécessaire. Le partenariat reste valable
          jusqu’à la fin de la saison {state.contractEndGameYear}. Vous pouvez
          préparer son niveau d’ambition et choisir librement l’un des trois
          maillots pour {state.targetSeasonName}.
        </p>

        {!state.jerseySelectionOpen ? (
          <p className="mt-3 text-sm font-black">
            {`Le choix du prochain maillot et la renégociation des objectifs ouvriront au jour ${getSeasonNegotiationStartDay(state.targetGameYear - 1)}.`}
          </p>
        ) : contract.pendingJerseySeasonId ? (
          <p className="mt-3 text-sm font-black">
            Un maillot est déjà programmé pour {state.targetSeasonName}. Vous
            pouvez encore modifier ce choix avant le changement de saison.
          </p>
        ) : null}
      </aside>

      {state.objectivePlan ? (
        <article
          className="mt-7 overflow-hidden rounded-2xl border bg-white shadow-[0_18px_44px_rgba(19,60,46,0.08)]"
          style={{
            borderColor: `${contract.sponsor.colors.primary}35`,
          }}
        >
          <div
            className="grid gap-6 p-5 sm:p-6 xl:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.2fr)]"
            style={{
              background: `linear-gradient(145deg, ${contract.sponsor.colors.background}, #FFFFFF 48%)`,
            }}
          >
            <div>
              <p
                className="text-xs font-extrabold uppercase tracking-[0.15em]"
                style={{ color: contract.sponsor.colors.primary }}
              >
                Renégociation annuelle
              </p>
              <h3
                className="mt-2 text-2xl font-black tracking-[-0.025em]"
                style={{ color: contract.sponsor.colors.text }}
              >
                Ambition de {state.targetSeasonName}
              </h3>
              <p className="mt-3 text-sm font-semibold leading-6 text-[#60756E]">
                Le budget estimé cumule d’abord les résultats et objectifs de
                la saison en cours, puis le palier choisi ajuste les dix
                engagements et l’apport de la prochaine saison. Le contrat en
                cours ne change pas.
              </p>

              <div className="mt-4 rounded-xl border border-[#278B70]/15 bg-[#F3F8F6] px-4 py-3 text-xs font-semibold leading-5 text-[#48665F]">
                <p>
                  Satisfaction actuelle : {contract.satisfactionScore} % · base
                  estimée{" "}
                  {formatMoney(
                    state.objectivePlan.baseBudget,
                    contract.currencyCode,
                  )}
                </p>
                {!state.renewalBudgetIsFinal ? (
                  <p className="mt-1 text-[#7A6A3A]">
                    Estimation évolutive : le montant définitif sera recalculé
                    avec la satisfaction clôturée avant le changement de saison.
                  </p>
                ) : (
                  <p className="mt-1 text-[#28735F]">
                    Satisfaction clôturée : cette base est définitive.
                  </p>
                )}
              </div>

              <SponsorNegotiationControl
                offerId={state.objectivePlan.id}
                contractId={contract.id}
                negotiationMode="continuing-contract"
                sponsorName={contract.sponsor.name}
                targetSeasonName={state.targetSeasonName}
                baseBudget={state.objectivePlan.baseBudget}
                budgetCeiling={state.objectivePlan.negotiationBudgetCeiling}
                currentDifficulty={state.objectivePlan.objectiveDifficulty}
                primaryColor={contract.sponsor.colors.primary}
                textColor={contract.sponsor.colors.text}
                backgroundColor={contract.sponsor.colors.background}
              />
            </div>

            <section className="rounded-xl border border-black/10 bg-white/85 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p
                  className="text-xs font-extrabold uppercase tracking-[0.14em]"
                  style={{ color: contract.sponsor.colors.primary }}
                >
                  Objectifs proposés · 100 pts de satisfaction sponsor
                </p>
                <span
                  className="rounded-full px-3 py-1 text-xs font-black"
                  style={{
                    backgroundColor: contract.sponsor.colors.background,
                    color: contract.sponsor.colors.text,
                  }}
                >
                  {formatMoney(
                    state.objectivePlan.proposedBudget,
                    contract.currencyCode,
                  )} / saison
                </span>
              </div>

              <SportingObjectiveNotice objectives={state.objectivePlan.objectives} />

              <ol className="mt-4 grid gap-2.5 md:grid-cols-2">
                {state.objectivePlan.objectives.map((objective, index) => (
                  <li
                    key={objective.id}
                    className="flex items-start gap-2.5 rounded-lg bg-[#F4F7F5] px-3 py-2.5 text-sm font-bold leading-5"
                    style={{ color: contract.sponsor.colors.text }}
                  >
                    <span
                      className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-black"
                      style={{
                        backgroundColor: `${contract.sponsor.colors.accent}2A`,
                      }}
                    >
                      {index + 1}
                    </span>
                    <SponsorObjectiveTitle
                      targetDetails={objective.targetDetails}
                    >
                      {objective.name}
                    </SponsorObjectiveTitle>
                    <SponsorMainObjectiveTermsCard
                      terms={objective.mainObjectiveTerms}
                      compact
                    />
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </article>
      ) : null}

      {state.jerseySelectionOpen ? (
        <SponsorJerseySelector
          contractId={contract.id}
          sponsor={contract.sponsor}
          activationMode="next-season"
          targetSeasonName={state.targetSeasonName}
          initialJerseyId={selectedNextJerseyId}
        />
      ) : null}
    </div>
  );
}

function FutureOffersSection({
  state,
  reputationPoints,
}: {
  state: Extract<FutureSponsoringState, { kind: "offers" }>;
  reputationPoints: number;
}) {
  return (
    <>
      <aside className="mt-7 rounded-2xl border border-[#278B70]/20 bg-white/85 px-5 py-4 text-sm leading-7 text-[#48665F] shadow-[0_12px_30px_rgba(19,60,46,0.05)]">
        {state.mode === "renewal" ? (
          <RenewalAssessmentNotice state={state} />
        ) : state.mode === "first-contract" ? (
          <>
            Trois partenaires vous proposent le premier contrat professionnel
            de l’équipe pour {state.season.name}. Aucun d’eux ne prendra effet
            pendant la saison amateur en cours.
          </>
        ) : (
          <>
            Trois nouveaux partenaires sont proposés pour{" "}
            {state.season.name}. Le sponsor rompu pendant la saison actuelle
            est exclu de ce lot.
          </>
        )}
      </aside>

      <div className={`mt-7 grid items-stretch gap-6 ${state.offers.length === 4 ? "xl:grid-cols-2" : "xl:grid-cols-3"}`}>
        {state.offers.map((offer) => (
          <FutureSponsorOfferCard
            key={offer.id}
            offer={offer}
            targetSeasonName={state.season.name}
            targetGameYear={state.season.gameYear}
            renewalBudgetIsFinal={state.renewalBudgetIsFinal}
            reputationPoints={reputationPoints}
          />
        ))}
      </div>

      <p className="mt-5 text-sm leading-7 text-[#60756E]">
        La signature prépare uniquement la saison suivante. Le budget, le
        nom commercial et le maillot ne seront appliqués qu’au jour 1 de{" "}
        {state.season.name}.
      </p>

      <p className="mt-2 text-sm leading-7 text-[#60756E]">
        {state.season.gameYear >= 5 ? (
          <>La philosophie du sponsor guide le choix des épreuves. Parmi les courses compatibles avec votre niveau et accessibles à l’équipe, son pays puis ses voisins sont privilégiés. Les courses Continentales demandent 100 points de réputation, les Mondiales 200 points.</>
        ) : (
          <>Les objectifs de course privilégient le pays du sponsor, puis ses
          voisins et enfin son continent. Les courses Continentales deviennent
          accessibles à 100 points de réputation, les Mondiales à 200 points.</>
        )}
      </p>
    </>
  );
}

function RenewalAssessmentNotice({ state }: {
  state: Extract<FutureSponsoringState, { kind: "offers" }>;
}) {
  const assessment = state.renewalAssessment;
  return (
    <>
      <p className="font-extrabold">
        {assessment?.refused
          ? "Votre sponsor refuse la reconduction à ce stade."
          : state.offers.some((offer) => offer.isRenewal)
            ? "Votre sponsor vous propose une reconduction."
            : "D’autres partenaires vous proposent un contrat."}
      </p>
      {assessment ? (
        <p>
          Bilan moyen du contrat : {assessment.averageSatisfaction.toLocaleString("fr-FR")} %
          {" · "}Minimum requis : {assessment.minimumSatisfaction} %
          {" · "}{assessment.seasonsEvaluated} saison(s) évaluée(s).
        </p>
      ) : null}
      <p>
        {assessment?.refused
          ? "Les autres offres restent disponibles. Une amélioration du bilan peut rouvrir la reconduction avant signature."
          : "Vous pouvez aussi choisir un autre partenaire pour la saison suivante."}
        {" "}Votre contrat actuel reste respecté.
      </p>
      {state.offers.length === 0 ? (
        <p>Aucun partenaire éligible n’est disponible pour le moment. Consultez à nouveau les offres ultérieurement.</p>
      ) : null}
    </>
  );
}

function FutureSponsorOfferCard({
  offer,
  targetSeasonName,
  targetGameYear,
  renewalBudgetIsFinal,
  reputationPoints,
}: {
  offer: PersistedSponsorOffer;
  targetSeasonName: string;
  targetGameYear: number;
  renewalBudgetIsFinal: boolean;
  reputationPoints: number;
}) {
  const sponsor = offer.sponsor;

  return (
    <article
      className="relative flex h-full flex-col overflow-hidden rounded-2xl border bg-white shadow-[0_20px_50px_rgba(19,60,46,0.1)]"
      style={{
        borderColor: `${sponsor.colors.primary}45`,
        background: `linear-gradient(145deg, ${sponsor.colors.background}, #FFFFFF 34%, #FFFFFF 78%, ${sponsor.colors.secondary}66)`,
      }}
    >
      <div
        aria-hidden="true"
        className="h-2 w-full"
        style={{
          background: `linear-gradient(90deg, ${sponsor.colors.primary}, ${sponsor.colors.accent}, ${sponsor.colors.secondary})`,
        }}
      />

      <div className="flex flex-1 flex-col p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span
            className="rounded-full px-3 py-1.5 text-xs font-extrabold uppercase tracking-wider"
            style={{
              backgroundColor: sponsor.colors.background,
              color: sponsor.colors.text,
            }}
          >
            {offer.isRenewal
              ? "Reconduction proposée"
              : "Offre saison suivante"}
          </span>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <SponsorCountryBadge
              countryCode={sponsor.countryCode}
              primaryColor={sponsor.colors.primary}
            />
            <span className="text-xs font-black uppercase tracking-wider text-[#60756E]">
              {targetSeasonName}
            </span>
          </div>
        </div>

        <div
          className="mt-5 flex min-h-36 items-center justify-center rounded-2xl border bg-white/90 p-5"
          style={{
            borderColor: `${sponsor.colors.primary}28`,
          }}
        >
          <SponsorLogo
            src={sponsor.logoPath}
            alt={`Logo de ${sponsor.name}`}
            sponsorName={sponsor.name}
            primaryColor={sponsor.colors.primary}
            backgroundColor={sponsor.colors.background}
            textColor={sponsor.colors.text}
          />
        </div>

        <p
          className="mt-5 text-xs font-extrabold uppercase tracking-[0.15em]"
          style={{ color: sponsor.colors.primary }}
        >
          {sponsor.sector} · Prestige {sponsor.prestige} / 5
        </p>

        <h3
          className="mt-2 text-2xl font-black tracking-[-0.025em]"
          style={{ color: sponsor.colors.text }}
        >
          {sponsor.name}
        </h3>

        <p className="mt-3 leading-7 text-[#60756E]">
          {sponsor.description}
        </p>

        <SponsorPhilosophyPanel
          philosophy={offer.sportingPhilosophy}
          sponsor={sponsor}
        />

        <div className="mt-5 grid grid-cols-2 gap-3">
          <FutureMetric
            label={
              offer.isRenewal
                ? renewalBudgetIsFinal
                  ? "Budget annuel définitif"
                  : "Budget annuel à date"
                : "Budget annuel"
            }
            value={formatMoney(offer.proposedBudget)}
            sponsor={sponsor}
          />

          <FutureMetric
            label="Durée"
            value={formatDuration(
              offer.contractDurationSeasons
            )}
            sponsor={sponsor}
          />
        </div>

        {offer.isRenewal && !renewalBudgetIsFinal ? (
          <p className="mt-3 text-xs font-bold leading-5 text-[#60756E]">
            Estimation selon la satisfaction actuelle. Le budget réel de la
            saison suivante sera recalculé définitivement au dernier jour de la saison.
          </p>
        ) : null}

        {targetGameYear >= 3 ? (
          <SponsorNegotiationControl
            offerId={offer.id}
            sponsorName={sponsor.name}
            targetSeasonName={targetSeasonName}
            baseBudget={offer.baseBudget}
            budgetCeiling={offer.negotiationBudgetCeiling}
            currentDifficulty={offer.objectiveDifficulty}
            primaryColor={sponsor.colors.primary}
            textColor={sponsor.colors.text}
            backgroundColor={sponsor.colors.background}
          />
        ) : null}

        <section
          className="mt-5 rounded-xl border bg-white/80 p-4"
          style={{
            borderColor: `${sponsor.colors.primary}25`,
          }}
        >
          <p
            className="text-xs font-extrabold uppercase tracking-[0.14em]"
            style={{ color: sponsor.colors.primary }}
          >
            10 engagements · 100 pts de satisfaction sponsor
          </p>

          <SportingObjectiveNotice objectives={offer.objectives} />

          <ol className="mt-3 space-y-2.5">
            {offer.objectives.map((objective, index) => (
              <li
                key={objective.id}
                className="flex items-start gap-2.5 text-sm font-bold leading-5"
                style={{ color: sponsor.colors.text }}
              >
                <span
                  className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-black"
                  style={{
                    backgroundColor: `${sponsor.colors.accent}2A`,
                  }}
                >
                  {index + 1}
                </span>

                <div className="min-w-0">
                  <SponsorObjectiveTitle
                    targetDetails={objective.targetDetails}
                  >
                    {objective.name}
                  </SponsorObjectiveTitle>
                  <span className="mt-0.5 block text-[10px] font-extrabold uppercase tracking-[0.08em] text-[#72847E]">
                    +{objective.satisfactionPoints} pts de satisfaction sponsor
                  </span>
                  <SponsorMainObjectiveTermsCard
                    terms={objective.mainObjectiveTerms}
                    compact
                  />
                </div>
              </li>
            ))}
          </ol>
        </section>

        <div className="mt-auto pt-6">
          <form action={signSponsorOfferAction}>
            <input
              type="hidden"
              name="offerId"
              value={offer.id}
            />

            <SponsorReputationInvestmentOptions
              gameYear={targetGameYear}
              reputationPoints={reputationPoints}
            />

            <ConfirmSponsorButton
              sponsorName={sponsor.name}
              budgetLabel={formatMoney(offer.proposedBudget)}
              durationLabel={formatDuration(
                offer.contractDurationSeasons
              )}
              objectives={offer.objectives.map(
                (objective) => objective.name
              )}
              signatureMode="next-season"
              targetSeasonName={targetSeasonName}
            />
          </form>
        </div>
      </div>
    </article>
  );
}

function SportingObjectiveNotice({ objectives }: {
  objectives: readonly Pick<PersistedSponsorObjective,"targetDetails">[];
}) {
  const calibration = objectives.find((objective) => objective.targetDetails.sportingCalibration)
    ?.targetDetails.sportingCalibration;
  if (!calibration) return null;
  const projectedDivision = calibration.projectedDivision ?? calibration.currentDivision;
  const divisionName = projectedDivision === "amateur" ? "Amateur"
    : DIVISION_RULES.find((division) => division.code === projectedDivision)?.name;

  return (
    <p className="mt-3 text-xs font-medium leading-5 text-[#60756E]">
      Objectifs adaptés à la philosophie du sponsor, à la division projetée et aux forces de l’effectif lors de la proposition.
      {divisionName ? <> Projection retenue : {divisionName}.</> : null}
    </p>
  );
}

function FutureJerseySelection({
  state,
}: {
  state: Extract<
    FutureSponsoringState,
    { kind: "jersey-selection" }
  >;
}) {
  const contract = state.contract;
  const sponsor = contract.sponsor;

  return (
    <div className="mt-7">
      <article
        className="overflow-hidden rounded-2xl border bg-white shadow-[0_20px_50px_rgba(19,60,46,0.1)]"
        style={{
          borderColor: `${sponsor.colors.primary}45`,
          background: `linear-gradient(145deg, ${sponsor.colors.background}, #FFFFFF 42%)`,
        }}
      >
        <div
          aria-hidden="true"
          className="h-2 w-full"
          style={{
            background: `linear-gradient(90deg, ${sponsor.colors.primary}, ${sponsor.colors.accent}, ${sponsor.colors.secondary})`,
          }}
        />

        <div className="grid gap-7 p-6 sm:p-8 lg:grid-cols-[280px_1fr]">
          <div className="flex min-h-48 items-center justify-center rounded-2xl border border-black/10 bg-white/90 p-5">
            <SponsorLogo
              src={sponsor.logoPath}
              alt={`Logo de ${sponsor.name}`}
              sponsorName={sponsor.name}
              primaryColor={sponsor.colors.primary}
              backgroundColor={sponsor.colors.background}
              textColor={sponsor.colors.text}
            />
          </div>

          <div>
            <p
              className="text-xs font-extrabold uppercase tracking-[0.16em]"
              style={{ color: sponsor.colors.primary }}
            >
              Contrat futur signé
            </p>

            <h3
              className="mt-3 text-3xl font-black tracking-[-0.035em]"
              style={{ color: sponsor.colors.text }}
            >
              Choisissez le maillot de {sponsor.name}
            </h3>

            <p className="mt-4 leading-7 text-[#60756E]">
              Le contrat est réservé pour {state.season.name}. Le modèle
              choisi sera enregistré maintenant, mais le sponsor, le budget
              et l’identité commerciale ne seront activés qu’au jour 1 de la
              future saison.
            </p>

            <SponsorPhilosophyPanel
              philosophy={contract.sportingPhilosophy}
              sponsor={sponsor}
            />

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <FutureMetric
                label={
                  state.isRenewal
                    ? state.renewalBudgetIsFinal
                      ? "Budget annuel définitif"
                      : "Budget annuel à date"
                    : "Budget annuel futur"
                }
                value={formatMoney(
                  contract.budgetPerSeason,
                  contract.currencyCode
                )}
                sponsor={sponsor}
              />

              <FutureMetric
                label="Durée future"
                value={formatDuration(
                  contract.contractDurationSeasons
                )}
                sponsor={sponsor}
              />
            </div>

            {state.isRenewal && !state.renewalBudgetIsFinal ? (
              <p className="mt-3 text-xs font-bold leading-5 text-[#60756E]">
                Estimation selon la satisfaction actuelle. Le budget réel de
                la saison suivante sera recalculé définitivement au dernier jour de la saison.
              </p>
            ) : null}
          </div>
        </div>
      </article>

      <SignedFutureObjectives contract={contract} seasonName={state.season.name} />
      <SponsorJerseySelector
        contractId={contract.id}
        sponsor={sponsor}
        activationMode="next-season"
        targetSeasonName={state.season.name}
      />
    </div>
  );
}

function FuturePlannedContract({
  state,
}: {
  state: Extract<FutureSponsoringState, { kind: "planned" }>;
}) {
  const contract = state.contract;
  const sponsor = contract.sponsor;
  const selectedJersey = sponsor.jerseys.find(
    (jersey) => jersey.id === contract.selectedJerseyId
  );

  return (
    <div className="mt-7">
      <article
        className="overflow-hidden rounded-2xl border bg-white shadow-[0_20px_50px_rgba(19,60,46,0.1)]"
        style={{
          borderColor: `${sponsor.colors.primary}45`,
          background: `linear-gradient(145deg, ${sponsor.colors.background}, #FFFFFF 38%, #FFFFFF 76%, ${sponsor.colors.secondary}60)`,
        }}
      >
        <div
          aria-hidden="true"
          className="h-2 w-full"
          style={{
            background: `linear-gradient(90deg, ${sponsor.colors.primary}, ${sponsor.colors.accent}, ${sponsor.colors.secondary})`,
          }}
        />

      <div className="grid items-center gap-7 p-6 sm:p-8 lg:grid-cols-[250px_minmax(0,1fr)_190px]">
        <div className="flex min-h-44 items-center justify-center rounded-2xl border border-black/10 bg-white/90 p-5">
          <SponsorLogo
            src={sponsor.logoPath}
            alt={`Logo de ${sponsor.name}`}
            sponsorName={sponsor.name}
            primaryColor={sponsor.colors.primary}
            backgroundColor={sponsor.colors.background}
            textColor={sponsor.colors.text}
          />
        </div>

        <div>
          <span
            className="inline-flex rounded-full px-3 py-1.5 text-xs font-extrabold uppercase tracking-wider"
            style={{
              backgroundColor: sponsor.colors.primary,
              color: "#FFFFFF",
            }}
          >
            Contrat prêt pour J1
          </span>

          <h3
            className="mt-4 text-3xl font-black tracking-[-0.035em]"
            style={{ color: sponsor.colors.text }}
          >
            {sponsor.name}
          </h3>

          <p className="mt-3 leading-7 text-[#60756E]">
            Le sponsor et le maillot sont réservés pour{" "}
            {state.season.name}. Le partenariat et ses objectifs prendront
            effet au changement de saison.
          </p>

          <SponsorPhilosophyPanel
            philosophy={contract.sportingPhilosophy}
            sponsor={sponsor}
          />

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <FutureMetric
              label={
                state.isRenewal
                  ? state.renewalBudgetIsFinal
                    ? "Budget annuel définitif"
                    : "Budget annuel à date"
                  : "Budget à J1"
              }
              value={formatMoney(
                contract.budgetPerSeason,
                contract.currencyCode
              )}
              sponsor={sponsor}
            />

            <FutureMetric
              label="Durée"
              value={formatDuration(
                contract.contractDurationSeasons
              )}
              sponsor={sponsor}
            />

            <FutureMetric
              label="Maillot"
              value={
                selectedJersey?.name ?? "Maillot enregistré"
              }
              sponsor={sponsor}
            />
          </div>

          {state.isRenewal && !state.renewalBudgetIsFinal ? (
            <p className="mt-3 text-xs font-bold leading-5 text-[#60756E]">
              Estimation selon la satisfaction actuelle. Le budget réel de
              la saison suivante sera recalculé définitivement au dernier jour de la saison.
            </p>
          ) : null}
        </div>

        {selectedJersey ? (
          <div className="flex justify-center">
            <SponsorJerseyPreview
              sponsor={sponsor}
              jersey={selectedJersey}
              className="h-52 w-44 drop-shadow-xl"
            />
          </div>
        ) : null}
        </div>
      </article>

      <SignedFutureObjectives contract={contract} seasonName={state.season.name} />

      <SponsorJerseySelector
        contractId={contract.id}
        sponsor={sponsor}
        activationMode="next-season"
        targetSeasonName={state.season.name}
        initialJerseyId={contract.selectedJerseyId}
      />
    </div>
  );
}

function SignedFutureObjectives({contract,seasonName}: {
  contract: PersistedSponsorContract; seasonName: string;
}) {
  if (!contract.objectives.length) return null;
  const sponsor = contract.sponsor;
  const savedDifficulty = contract.objectives.find((objective) =>
    isSponsorObjectiveDifficulty(objective.targetDetails.objectiveDifficulty ?? ""),
  )?.targetDetails.objectiveDifficulty;
  return (
        <section className="mt-5 rounded-2xl border bg-white p-5 sm:p-6" style={{borderColor:`${sponsor.colors.primary}25`}}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-lg font-black" style={{color:sponsor.colors.text}}>
              Engagements signés · {seasonName}
            </h3>
            {savedDifficulty ? <span className="rounded-full px-3 py-1 text-xs font-black" style={{backgroundColor:sponsor.colors.background,color:sponsor.colors.text}}>
              {SPONSOR_OBJECTIVE_DIFFICULTY_CONFIG[savedDifficulty].label}
            </span> : null}
          </div>
          <SportingObjectiveNotice objectives={contract.objectives} />
          <ol className="mt-4 grid gap-2.5 md:grid-cols-2">
            {contract.objectives.map((objective,index)=><li key={objective.id} className="flex items-start gap-2.5 rounded-lg bg-[#F4F7F5] p-3 text-sm font-bold leading-5" style={{color:sponsor.colors.text}}>
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-black" style={{backgroundColor:`${sponsor.colors.accent}2A`}}>{index+1}</span>
              <div className="min-w-0">
                <SponsorObjectiveTitle targetDetails={objective.targetDetails}>{objective.name}</SponsorObjectiveTitle>
                <span className="mt-0.5 block text-[10px] font-extrabold uppercase tracking-[0.08em] text-[#72847E]">+{objective.satisfactionPoints} pts de satisfaction sponsor</span>
                <SponsorMainObjectiveTermsCard terms={objective.mainObjectiveTerms} compact />
              </div>
            </li>)}
          </ol>
        </section>
  );
}

function FutureMetric({
  label,
  value,
  sponsor,
}: {
  label: string;
  value: string;
  sponsor: PersistedSponsorContract["sponsor"];
}) {
  return (
    <div
      className="rounded-xl border p-4"
      style={{
        borderColor: `${sponsor.colors.primary}28`,
        backgroundColor: sponsor.colors.background,
      }}
    >
      <p
        className="text-xs font-extrabold uppercase tracking-[0.11em]"
        style={{ color: sponsor.colors.primary }}
      >
        {label}
      </p>

      <p
        className="mt-2 font-black"
        style={{ color: sponsor.colors.text }}
      >
        {value}
      </p>
    </div>
  );
}

function SponsorPhilosophyPanel({
  philosophy,
  sponsor,
}: {
  philosophy: SponsorSportingPhilosophy;
  sponsor: PersistedSponsorContract["sponsor"];
}) {
  const config = SPONSOR_SPORTING_PHILOSOPHY_CONFIG[philosophy];

  return (
    <aside
      className="mt-5 rounded-xl border px-4 py-3"
      style={{
        borderColor: `${sponsor.colors.primary}35`,
        backgroundColor: `${sponsor.colors.background}CC`,
      }}
    >
      <p
        className="text-[10px] font-extrabold uppercase tracking-[0.14em]"
        style={{ color: sponsor.colors.primary }}
      >
        Philosophie sportive
      </p>
      <p className="mt-1 font-black" style={{ color: sponsor.colors.text }}>
        {config.label}
      </p>
      <p className="mt-1 text-sm leading-6 text-[#60756E]">
        {config.description}
      </p>
    </aside>
  );
}

function getFutureSectionTitle(
  state: FutureSponsoringState
): string {
  if (state.kind === "unavailable") {
    return "Préparation temporairement indisponible";
  }
  if (state.kind === "locked") {
    return "La prochaine fenêtre n’est pas encore ouverte";
  }

  if (state.kind === "reputation-locked") {
    return "Développez votre réputation";
  }

  if (state.kind === "continuing") {
    return "Votre sponsor poursuit l’aventure";
  }

  if (state.kind === "offers") {
    if (state.mode === "renewal") {
      return "Renouveler ou changer de partenaire";
    }

    return state.mode === "first-contract"
      ? "Choisir votre premier sponsor"
      : "Choisir le prochain sponsor";
  }

  if (state.kind === "jersey-selection") {
    return "Finaliser l’identité de la future équipe";
  }

  return "Votre prochain sponsor est prêt";
}

function getFutureSectionIntroduction(
  state: FutureSponsoringState
): string {
  if (state.kind === "unavailable") {
    return "Les informations de la saison suivante n’ont pas pu être chargées. Votre situation actuelle reste inchangée.";
  }
  if (state.kind === "locked") {
    return "Les renouvellements et signatures destinés à la saison suivante sont regroupés en fin de saison.";
  }

  if (state.kind === "reputation-locked") {
    return "Votre partenariat actuel continue normalement. Le seuil global contrôle uniquement l’accès à de nouvelles offres.";
  }

  if (state.kind === "continuing") {
    return "La durée du contrat en cours couvre déjà la prochaine saison. Pendant la fenêtre de sponsoring, vous pouvez renégocier son niveau d’ambition et choisir un nouveau maillot.";
  }

  if (state.kind === "offers") {
    return "Comparez les engagements proposés. Le contrat choisi restera en attente jusqu’au début de la prochaine saison.";
  }

  if (state.kind === "jersey-selection") {
    return "Le sponsor est signé pour la prochaine saison. Il reste à sélectionner le maillot qui sera activé au jour 1.";
  }

  return "La signature et le maillot sont enregistrés. Le modèle reste modifiable avant son activation, le versement du budget et le changement d’identité au jour 1.";
}

function getTargetSeasonName(
  state: FutureSponsoringState
): string {
  if (
    state.kind === "offers" ||
    state.kind === "jersey-selection" ||
    state.kind === "planned"
  ) {
    return state.season.name;
  }

  return state.targetSeasonName;
}

function formatMoney(
  value: number,
  currencyCode = "EUR"
): string {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: currencyCode,
    maximumFractionDigits: 0,
  }).format(value);
}

function formatDuration(value: number): string {
  return `${value} saison${value === 1 ? "" : "s"}`;
}
