"use client";

import type { CSSProperties } from "react";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import {
  charterFanClubCarsAction,
  loadFanClubInternationalTripsAction,
  purchaseFanClubCarAction,
  purchaseFanClubStockAction,
  sellFanClubCarAction,
  updateFanClubSalePriceAction,
  updateFanClubAutoRestockAction,
  type FanClubActionResult,
} from "@/app/jeu/fan-club/actions";
import {
  GameSectionTabButton,
  GameSectionTabs,
} from "@/components/game/game-section-tabs";
import { FanClubProgress } from "@/components/game/fan-club-progress";
import { getFanClubLevel, getFanClubTripCost } from "@/lib/game/fan-club-levels";
import { SponsorJerseyPreview } from "@/components/game/sponsor-jersey-preview";
import Link from "@/components/ui/app-link";
import {
  estimateDailyProductSalesForecast,
  getAvailableCarsForRace,
  type FanClubInternationalTrip,
  type FanClubManagementState,
  type FanClubTripAllocation,
  type FanClubWholesalePrice,
} from "@/lib/game/fan-club-management";
import { calculateFanClubRaceBoost } from "@/lib/game/fan-club-race-boost";
import {
  calculateCarResalePrice,
  FAN_CLUB_CAR_MODELS,
  FAN_CLUB_FLEET_CAPACITY_BY_HEADQUARTERS_LEVEL,
  FAN_CLUB_PRODUCTS,
  FAN_CLUB_SHOP_LEVELS,
  getAvailableFanClubProducts,
  getAvailableTravelingSupporters,
  getCurrentWholesalePrice,
  getWholesaleTrendPercent,
  type FanClubLiveData,
  type FanClubPilotRider,
  type FanClubPilotTab,
} from "@/lib/game/fan-club-pilot";
import { createTeamProfileTheme } from "@/lib/game/team-profile-theme";
import type { Sponsor } from "@/types/sponsor";
import type {
  SecondarySponsorIdentity,
  SecondarySponsorLogoPlacement,
} from "@/lib/game/secondary-sponsor";

const BASE_TABS: ReadonlyArray<{
  id: FanClubPilotTab;
  label: string;
  description: string;
}> = [
  {
    id: "overview",
    label: "Vue d’ensemble",
    description: "Audience, revenus et fidélité",
  },
  {
    id: "riders",
    label: "Popularité des coureurs",
    description: "Soutien autour de l’effectif",
  },
  {
    id: "travel",
    label: "Déplacements",
    description: "Présence sur les courses",
  },
];

const euroFormatter = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});
const decimalEuroFormatter = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

type ExecuteAction = (
  action: () => Promise<FanClubActionResult>,
  reloadInternationalTrips?: boolean,
) => void;

export type FanClubSponsorIdentity = {
  sponsor: Sponsor;
  selectedJersey: Sponsor["jerseys"][number];
  secondarySponsor?: SecondarySponsorIdentity | null;
  secondaryLogoPlacement?: SecondarySponsorLogoPlacement | null;
};

export function FanClub({
  headquartersLevel,
  shopLevel,
  data,
  management,
  sponsorIdentity,
  initialTab = "overview",
}: {
  headquartersLevel: number;
  shopLevel: number;
  data: FanClubLiveData;
  management: FanClubManagementState;
  sponsorIdentity: FanClubSponsorIdentity | null;
  initialTab?: FanClubPilotTab;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<FanClubPilotTab>(
    initialTab === "store" && shopLevel <= 0 ? "overview" : initialTab,
  );
  const [selectedRiderId, setSelectedRiderId] = useState("");
  const [feedback, setFeedback] = useState("");
  const [isPending, startTransition] = useTransition();
  const [isLoadingInternationalTrips, startLoadingInternationalTrips] = useTransition();
  const [loadedInternationalTrips, setLoadedInternationalTrips] = useState<FanClubInternationalTrip[]>();
  const internationalTrips = management.internationalTrips ?? loadedInternationalTrips;
  const tabs = shopLevel > 0
    ? [
        ...BASE_TABS,
        {
          id: "store" as const,
          label: "Magasin",
          description: "Stocks, ventes et tarifs",
        },
      ]
    : BASE_TABS;
  const theme = createTeamProfileTheme(
    sponsorIdentity?.sponsor.colors ?? {
      primary: "#176951",
      secondary: "#278B70",
      accent: "#F2C94C",
      background: "#F5FAF7",
      text: "#183F37",
    },
  );
  const themeStyle = {
    "--fan-primary": theme.primary,
    "--fan-secondary": theme.secondary,
    "--fan-accent": theme.accent,
    "--fan-surface": theme.surface,
    "--fan-soft": theme.soft,
    "--fan-ink": theme.ink,
    "--fan-muted": theme.muted,
    "--fan-line": theme.line,
    "--fan-shadow": theme.shadow,
  } as CSSProperties;

  const navigate = (tab: FanClubPilotTab) => {
    setActiveTab(tab);
    setFeedback("");
    if (tab === "travel" && (data.gameYear ?? 0) >= 6 && !internationalTrips && !isLoadingInternationalTrips) {
      startLoadingInternationalTrips(async () => setLoadedInternationalTrips(await loadFanClubInternationalTripsAction()));
    }
  };
  const openFromOverview = (tab: FanClubPilotTab) => {
    navigate(tab);
    // A shortcut can be several screens below the tabs on a phone.
    const control = document.getElementById(getTabId(tab));
    control?.focus({ preventScroll: true });
    control?.closest("nav")?.scrollIntoView({ block: "start" });
  };
  const execute: ExecuteAction = (action, reloadInternationalTrips) => {
    setFeedback("");
    startTransition(async () => {
      const result = await action();
      setFeedback(result.message);
      if (result.ok) {
        if (reloadInternationalTrips && management.internationalTrips === undefined) {
          setLoadedInternationalTrips(await loadFanClubInternationalTripsAction());
        }
        router.refresh();
      }
    });
  };

  return (
    <div className="mt-4" style={themeStyle}>
      <FanClubProgress
        data={data}
        shopLevel={shopLevel}
        headquartersLevel={headquartersLevel}
        stock={management.inventory.reduce((sum, item) => sum + item.quantity, 0)}
      />
      <GameSectionTabs
        ariaLabel="Rubriques du Fan Club"
        className="scroll-mt-24 max-sm:grid-cols-2 max-sm:[&>button]:items-center max-sm:[&>button]:px-2.5 max-sm:[&>button]:py-3 max-sm:[&>button:last-child:nth-child(odd)]:col-span-2 max-sm:[&>button>span>span+span]:hidden"
        columns={tabs.length === 4 ? 4 : 3}
        role="tablist"
      >
        {tabs.map((tab) => (
          <GameSectionTabButton
            key={tab.id}
            id={getTabId(tab.id)}
            active={activeTab === tab.id}
            label={tab.label}
            description={tab.description}
            ariaControls={getPanelId(tab.id)}
            onClick={() => navigate(tab.id)}
          />
        ))}
      </GameSectionTabs>

      <div className="pt-4">
        {activeTab === "overview" ? (
          <Panel tab="overview">
            <OverviewPanel
              data={data}
              management={management}
              shopLevel={shopLevel}
              onNavigate={openFromOverview}
              onRider={(id) => { setSelectedRiderId(id); openFromOverview("riders"); }}
            />
          </Panel>
        ) : null}
        {activeTab === "riders" ? (
          <Panel tab="riders">
            <RidersPanel riders={data.riders} selectedRiderId={selectedRiderId} onSelect={setSelectedRiderId} />
          </Panel>
        ) : null}
        {activeTab === "travel" ? (
          <Panel tab="travel">
            <TravelPanel
              data={data}
              management={{ ...management, internationalTrips }}
              headquartersLevel={headquartersLevel}
              execute={execute}
              isPending={isPending}
              isLoadingInternationalTrips={isLoadingInternationalTrips}
              feedback={feedback}
            />
          </Panel>
        ) : null}
        {activeTab === "store" && shopLevel > 0 ? (
          <Panel tab="store">
            <StorePanel
              data={data}
              management={management}
              shopLevel={shopLevel}
              execute={execute}
              isPending={isPending}
              feedback={feedback}
              sponsorIdentity={sponsorIdentity}
            />
          </Panel>
        ) : null}
      </div>
    </div>
  );
}

function Panel({ tab, children }: { tab: FanClubPilotTab; children: React.ReactNode }) {
  return (
    <section id={getPanelId(tab)} role="tabpanel" aria-labelledby={getTabId(tab)}>
      {children}
    </section>
  );
}

function OverviewPanel({
  data,
  management,
  shopLevel,
  onNavigate,
  onRider,
}: {
  data: FanClubLiveData;
  management: FanClubManagementState;
  shopLevel: number;
  onNavigate: (tab: FanClubPilotTab) => void;
  onRider: (riderId: string) => void;
}) {
  const availableProducts = getAvailableFanClubProducts(shopLevel, management.eligibleCollectorProductIds);
  const totalCars = Object.values(management.fleet).reduce((total, count) => total + count, 0);
  const { supporterBreakdown: breakdown } = data;

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <Surface>
          <Heading
            eyebrow="Popularité individuelle"
            title="Coureurs les plus suivis"
            action={<TextButton onClick={() => onNavigate("riders")}>Voir l’effectif</TextButton>}
          />
          <div className="mt-3 divide-y divide-[var(--fan-line)]">
            {data.riders.slice(0, 5).map((rider) => (
              <button
                key={rider.id} type="button" onClick={() => onRider(rider.id)}
                className="flex w-full items-center justify-between gap-2 rounded-lg py-3 text-left hover:bg-[var(--fan-soft)] sm:px-2"
              >
                <RiderIdentity rider={rider} />
                <span className="min-w-fit text-right text-xs font-bold tabular-nums">
                  <strong className="block text-base font-black text-[var(--fan-primary)]">
                    {rider.popularity}<span className="text-xs"> / 100</span>
                  </strong>
                  {rider.prestige && <span>Prestige · {rider.prestige.points.toLocaleString("fr-FR")}</span>}
                </span>
              </button>
            ))}
            {!data.riders.length && <p className="text-sm font-bold">Aucun coureur actif</p>}
          </div>
        </Surface>
        <Surface>
          <Heading eyebrow="Votre communauté" title="Origine des supporters" />
          <dl className="mt-3 divide-y divide-[var(--fan-line)] text-sm">
            <AudienceLine label="Socle du Fan Club" value={breakdown.foundation} />
            <AudienceLine label="Public historique" value={breakdown.reputation} />
            <AudienceLine label="Popularité et prestige des coureurs" value={breakdown.riders} />
            <AudienceLine label="Palmarès de l’équipe" value={breakdown.recentResults} />
            {!!breakdown.specializationBonus && <AudienceLine label="Bonus de l’orientation" value={breakdown.specializationBonus} />}
            {!!breakdown.mediaInterventionBonus && <AudienceLine label="Interventions média" value={breakdown.mediaInterventionBonus} />}
            <AudienceLine label="Bonus du Siège" value={breakdown.headquartersBonus} />
          </dl>
        </Surface>
      </div>
      {(data.races[0] || shopLevel > 0) && (
        <div className={data.races[0] && shopLevel > 0 ? "grid gap-5 md:grid-cols-2" : undefined}>
          {data.races[0] && (
            <DecisionCard
              eyebrow="Prochaine course"
              title={data.races[0].name}
              detail={<>{data.races[0].timing} · {totalCars} {totalCars === 1 ? "car dans le parc" : "cars dans le parc"}</>}
              buttonLabel="Gérer les déplacements"
              onClick={() => onNavigate("travel")}
            />
          )}
          {shopLevel > 0 && (
            <DecisionCard
              eyebrow="Boutique officielle"
              title="Stock et prix de vente"
              detail={<>{availableProducts.length} {availableProducts.length === 1 ? "référence disponible" : "références disponibles"}</>}
              buttonLabel="Ouvrir le magasin"
              onClick={() => onNavigate("store")}
            />
          )}
        </div>
      )}
    </div>
  );
}

function DecisionCard({ eyebrow, title, detail, buttonLabel, onClick }: {
  eyebrow: string; title: string; detail: React.ReactNode; buttonLabel: string; onClick: () => void;
}) {
  return (
    <aside className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--fan-line)] bg-[var(--fan-soft)] p-4 sm:px-6">
      <div>
        <p className="text-xs font-black text-[var(--fan-primary)]">{eyebrow}</p>
        <h2 className="mt-1 text-lg font-black text-[var(--fan-ink)]">{title}</h2>
        <p className="mt-1 text-xs font-bold text-[var(--fan-ink)]">{detail}</p>
      </div>
      <button type="button" onClick={onClick} className="min-h-11 rounded-xl bg-[var(--fan-primary)] px-4 text-sm font-black text-white">{buttonLabel} →</button>
    </aside>
  );
}

function RidersPanel({ riders, selectedRiderId, onSelect }: {
  riders: ReadonlyArray<FanClubPilotRider>;
  selectedRiderId: string;
  onSelect: (id: string) => void;
}) {
  const rider = riders.find((candidate) => candidate.id === selectedRiderId) ?? riders[0];
  if (!rider) return <Surface><Heading eyebrow="Effectif" title="Aucun coureur actif" /></Surface>;
  const prestige = rider.prestige;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)]">
      <div className="min-w-0 lg:hidden">
        <SelectField
          label="Choisir un coureur"
          value={rider.id}
          onChange={onSelect}
          options={riders.map((entry) => ({ value: entry.id, label: `${entry.name} · ${entry.popularity} / 100` }))}
        />
      </div>
      <div className="hidden lg:block">
        <Surface>
          <Heading eyebrow="Effectif" title="Popularité des coureurs" />
          <div className="mt-4 max-h-[34rem] divide-y divide-[var(--fan-line)] overflow-y-auto">
            {riders.map((candidate) => (
              <button
                key={candidate.id}
                type="button"
                aria-pressed={candidate.id === rider.id}
                data-site-theme-preserve
                onClick={() => onSelect(candidate.id)}
                className={[
                  "flex w-full items-center justify-between gap-3 px-2 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--fan-secondary)]",
                  candidate.id === rider.id ? "bg-[var(--fan-soft)]" : "hover:bg-[var(--fan-surface)]",
                ].join(" ")}
              >
                <RiderIdentity rider={candidate} />
                <span className="shrink-0 text-right">
                  <strong className="block text-base text-[var(--fan-primary)]">{candidate.popularity} / 100</strong>
                  {candidate.prestige && <span className="text-xs font-bold">Prestige · {candidate.prestige.points.toLocaleString("fr-FR")}</span>}
                </span>
              </button>
            ))}
          </div>
        </Surface>
      </div>

      <Surface ariaLive>
        <div className="flex items-center gap-3 sm:gap-4">
          <div className="grid size-16 shrink-0 place-items-center rounded-full border-[5px] border-[var(--fan-accent)] bg-[var(--fan-primary)] text-xl font-black text-white sm:size-20 sm:text-2xl">
            {rider.popularity}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-black text-[var(--fan-primary)]">Popularité · {rider.status}</p>
            <h2 className="mt-1 break-words text-xl font-black text-[var(--fan-ink)] sm:text-2xl">{rider.name}</h2>
            <p className="mt-1 text-xs font-bold text-[var(--fan-ink)] sm:text-sm">{formatTrend(rider.trend)} · {rider.currentDriver}</p>
          </div>
        </div>
        {prestige && (
          <section className="mt-5 rounded-2xl bg-[var(--fan-ink)] p-4 text-white">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm font-bold">
              <h3>Prestige de carrière</h3>
              <strong className="text-[var(--fan-accent)]">+{prestige.supporters.toLocaleString("fr-FR")} supporters</strong>
            </div>
            <p className="mt-3 text-xs font-bold">
              <strong className="text-2xl font-black">{prestige.points.toLocaleString("fr-FR")}</strong> / {prestige.nextMilestone.toLocaleString("fr-FR")} pts
            </p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/15" aria-hidden="true">
              <div className="h-full rounded-full bg-[var(--fan-accent)]" style={{ width: `${100 * prestige.points / prestige.nextMilestone}%` }} />
            </div>
            <p className="mt-2 text-xs font-bold leading-5">Au prochain palier, 20 supporters en plus.</p>
            <details className="mt-2 text-xs font-semibold leading-5 text-white/90">
              <summary className="cursor-pointer font-black text-[var(--fan-accent)]">Comment gagner du prestige ?</summary>
              <p className="mt-2">Le top 20 d’une course, le top 10 d’une étape, les échappées et les points médias rapportent du prestige, même à 100 de popularité.</p>
              <p className="mt-1">Le prestige se cumule sans limite. Le talent « Coup de pression » utilise la popularité sur 100.</p>
              <p className="mt-1">Points médias inclus · {prestige.mediaPoints.toLocaleString("fr-FR")}</p>
            </details>
          </section>
        )}
        <h3 className="mt-5 text-sm font-black text-[var(--fan-ink)]">Détail de la popularité</h3>
        <div className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {rider.factors.map((factor) => (
            <div key={factor.label}>
              <div className="flex justify-between gap-3 text-xs font-bold text-[var(--fan-ink)]">
                <span>{factor.label}</span><span>{factor.value} / {factor.maximum}</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--fan-soft)]">
                <div className="h-full rounded-full bg-[var(--fan-secondary)]" style={{ width: `${Math.min(100, factor.value / factor.maximum * 100)}%` }} />
              </div>
            </div>
          ))}
        </div>
        <div className="mt-5 rounded-xl border border-[var(--fan-line)] bg-[var(--fan-soft)] p-4">
          <p className="text-xs font-black uppercase tracking-[0.13em] text-[var(--fan-primary)]">Impact d’un départ</p>
          <p className="mt-2 text-sm font-bold leading-6 text-[var(--fan-ink)]">{rider.departureImpact}</p>
        </div>
      </Surface>
    </div>
  );
}

function TravelPanel({
  data,
  management,
  headquartersLevel,
  execute,
  isPending,
  isLoadingInternationalTrips,
  feedback,
}: {
  data: FanClubLiveData;
  management: FanClubManagementState;
  headquartersLevel: number;
  execute: ExecuteAction;
  isPending: boolean;
  isLoadingInternationalTrips: boolean;
  feedback: string;
}) {
  const [raceId, setRaceId] = useState(data.races[0]?.id ?? "");
  const [raceSearch, setRaceSearch] = useState("");
  const [modelId, setModelId] = useState("regional");
  const [requestedCars, setRequestedCars] = useState(1);
  const internationalTrips = management.internationalTrips ?? [];
  const bookedTrips = internationalTrips.filter((trip) => trip.status !== "available");
  const internationalRaces = internationalTrips.filter((trip) => trip.status === "available");
  const internationalEditionIds = new Set(internationalTrips.map((trip) => trip.editionId));
  const races = [
    ...data.races.filter((race) => !internationalEditionIds.has(race.id)),
    ...internationalRaces.map((trip) => ({
      id: trip.editionId,
      name: trip.name,
      timing: `J${trip.dayNumber}`,
      distanceKm: trip.distanceKm,
    })),
  ];
  const search = normalizeRaceSearch(raceSearch);
  const visibleRaces = search
    ? races.filter((candidate) => normalizeRaceSearch(candidate.name).includes(search))
    : races;
  const race = visibleRaces.find((candidate) => candidate.id === raceId) ?? visibleRaces[0];
  const internationalRace = internationalRaces.find((trip) => trip.editionId === race?.id);
  const ownedModels = FAN_CLUB_CAR_MODELS.filter((candidate) => (management.fleet[candidate.id] ?? 0) > 0);
  const model = ownedModels.find((candidate) => candidate.id === modelId) ?? ownedModels[0] ?? FAN_CLUB_CAR_MODELS[0];
  const fleetLimit = FAN_CLUB_FLEET_CAPACITY_BY_HEADQUARTERS_LEVEL[headquartersLevel] ?? 2;
  const totalCars = Object.values(management.fleet).reduce((sum, value) => sum + value, 0);
  const raceTrips = management.trips.filter((trip) => trip.raceId === race?.id);
  const allocatedByModel = Object.fromEntries(
    FAN_CLUB_CAR_MODELS.map((candidate) => [
      candidate.id,
      raceTrips.find((trip) => trip.modelId === candidate.id)?.carCount ?? 0,
    ]),
  );
  const availableCars = getAvailableCarsForRace({
    owned: management.fleet[model.id] ?? 0,
    allocated: allocatedByModel[model.id] ?? 0,
  });
  const cars = Math.min(Math.max(1, requestedCars), Math.max(1, availableCars));
  const allocatedSeats = raceTrips.reduce((total, trip) => {
    const tripModel = FAN_CLUB_CAR_MODELS.find((candidate) => candidate.id === trip.modelId);
    const effectiveCapacity = Math.round(
      (tripModel?.capacity ?? 0) *
        (1 + (data.carCapacityBonusPercentage ?? 0) / 100),
    );
    return total + effectiveCapacity * trip.carCount;
  }, 0);
  const supporterLimit = getAvailableTravelingSupporters(data.supporterCount);
  const remainingSupporters = Math.max(0, supporterLimit - allocatedSeats);
  const effectiveModelCapacity = Math.round(
    model.capacity * (1 + (data.carCapacityBonusPercentage ?? 0) / 100),
  );
  const seats = availableCars > 0 ? cars * effectiveModelCapacity : 0;
  const travelers = Math.min(remainingSupporters, seats);
  const raceBoost = calculateFanClubRaceBoost({
    supporterCount: data.supporterCount,
    fervor: data.fervor,
    seatCapacity: allocatedSeats + seats,
  });
  const level = getFanClubLevel(data.supporterCount);
  const carCount = race && availableCars > 0 && travelers > 0 ? cars : 0;
  const cost = getFanClubTripCost(carCount, race?.distanceKm ?? 0, model.operatingCostPerKm, data.supporterCount);
  const standardCost = getFanClubTripCost(carCount, race?.distanceKm ?? 0, model.operatingCostPerKm, 0);

  return (
    <div className="space-y-6">
      <Surface>
        <Heading
          eyebrow="Patrimoine du Fan Club"
          title={`Parc de cars · ${totalCars} / ${fleetLimit}`}
          detail="Un car peut être engagé une fois par course. Il reste disponible pour toutes les autres épreuves du calendrier."
        />
        <div className="mt-5 grid gap-4 lg:grid-cols-3">
          {FAN_CLUB_CAR_MODELS.map((candidate) => {
            const owned = management.fleet[candidate.id] ?? 0;
            const unlocked = candidate.requiredHeadquartersLevel <= headquartersLevel;
            const effectiveCapacity = Math.round(
              candidate.capacity *
                (1 + (data.carCapacityBonusPercentage ?? 0) / 100),
            );
            const purchasePrice = Math.round(
              candidate.purchasePrice *
                (1 - (data.carPurchaseDiscountPercentage ?? 0) / 100),
            );
            return (
              <article key={candidate.id} className="rounded-2xl border border-[var(--fan-line)] bg-[var(--fan-surface)] p-5">
                <p className="text-xs font-black uppercase tracking-[0.12em] text-[var(--fan-secondary)]">{owned} dans le parc</p>
                <h3 className="mt-2 text-lg font-black text-[var(--fan-ink)]">{candidate.name}</h3>
                <p className="mt-2 text-xs font-semibold leading-5 text-[var(--fan-muted)]">{effectiveCapacity} supporters mobilisables · {candidate.description}</p>
                <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
                  <Metric label="Achat" value={euroFormatter.format(purchasePrice)} />
                  <Metric label="Revente" value={euroFormatter.format(calculateCarResalePrice(candidate))} />
                </dl>
                {!unlocked ? <p className="mt-3 text-xs font-black text-[var(--fan-primary)]">Siège niveau {candidate.requiredHeadquartersLevel} requis</p> : null}
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <ActionButton
                    disabled={isPending || !unlocked || totalCars >= fleetLimit}
                    financialExpense={purchasePrice}
                    financialLabel={`le car ${candidate.name}`}
                    onClick={() => execute(() => purchaseFanClubCarAction(candidate.id))}
                  >Acheter</ActionButton>
                  <ActionButton
                    secondary
                    disabled={isPending || owned <= 0}
                    onClick={() => execute(() => sellFanClubCarAction(candidate.id))}
                  >Vendre</ActionButton>
                </div>
              </article>
            );
          })}
        </div>
      </Surface>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.62fr)]">
        <Surface>
          <Heading
            eyebrow="Affrètement multi-course"
            title="Préparer un déplacement"
            detail="Choisissez n’importe quelle course à venir où votre inscription est acceptée. Jusqu’à 40 % des supporters peuvent être mobilisés par épreuve."
          />
          {races.length > 0 ? (
            <div className="mt-6 grid gap-5 md:grid-cols-2">
              <label className="block md:col-span-2">
                <span className="text-sm font-black text-[var(--fan-ink)]">
                  Rechercher une épreuve
                </span>
                <input
                  type="search"
                  value={raceSearch}
                  onChange={(event) => {
                    setRaceSearch(event.target.value);
                    setRequestedCars(1);
                  }}
                  className="mt-2 min-h-12 w-full rounded-xl border border-[var(--fan-line)] bg-[var(--fan-surface)] px-4 text-sm font-bold text-[var(--fan-ink)] outline-none focus:border-[var(--fan-secondary)] focus:ring-2 focus:ring-[var(--fan-secondary)]"
                />
              </label>
              {race ? (
                <SelectField
                  label="Épreuve ciblée"
                  value={race.id}
                  onChange={(value) => { setRaceId(value); setRequestedCars(1); }}
                  options={visibleRaces.map((candidate) => ({ value: candidate.id, label: `${candidate.name} · ${candidate.timing}` }))}
                />
              ) : (
                <p className="self-end text-sm font-bold text-[var(--fan-muted)]" role="status">
                  Aucune épreuve trouvée
                </p>
              )}
              <SelectField
                label="Modèle à envoyer"
                value={model.id}
                onChange={(value) => { setModelId(value); setRequestedCars(1); }}
                options={ownedModels.map((candidate) => ({
                  value: candidate.id,
                  label: `${candidate.name} · ${getAvailableCarsForRace({ owned: management.fleet[candidate.id] ?? 0, allocated: allocatedByModel[candidate.id] ?? 0 })} disponible(s) ici`,
                }))}
              />
            </div>
          ) : (
            <p role="status" className="mt-5 rounded-xl bg-[var(--fan-soft)] p-4 text-sm font-bold text-[var(--fan-muted)]">
              {isLoadingInternationalTrips ? "Chargement des déplacements internationaux…" : "Aucune course à venir n’est actuellement ouverte à l’affrètement."}
            </p>
          )}
          <label className="mt-6 block">
            <span className="flex justify-between gap-3 text-sm font-black text-[var(--fan-ink)]">
              {internationalRace ? "Cars à envoyer" : "Cars à ajouter"} <strong className="text-[var(--fan-primary)]">{availableCars > 0 ? cars : 0} / {availableCars}</strong>
            </span>
            <input
              type="range"
              min={1}
              max={Math.max(1, availableCars)}
              value={cars}
              disabled={availableCars <= 0}
              onChange={(event) => setRequestedCars(Number(event.target.value))}
              className="mt-3 w-full accent-[var(--fan-accent)]"
            />
          </label>
        </Surface>

        <aside className="rounded-[1.5rem] bg-[linear-gradient(145deg,var(--fan-ink),var(--fan-primary))] p-6 text-white shadow-[0_18px_45px_var(--fan-shadow)]">
          <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[var(--fan-accent)]">
            {internationalRace ? "Déplacement international" : "Déplacement réel"}
          </p>
          <h2 className="mt-3 text-2xl font-black">{race?.name ?? "Aucune course"}</h2>
          <dl className="mt-5 divide-y divide-white/10 border-y border-white/10 text-sm">
            {internationalRace ? (
              <PreviewLine label="Supporters mobilisés" value={travelers.toLocaleString("fr-FR")} />
            ) : (
              <>
                <PreviewLine label="Déjà affectés" value={`${raceTrips.reduce((sum, trip) => sum + trip.carCount, 0)} car(s)`} />
                <PreviewLine label="Supporters encore mobilisables" value={remainingSupporters.toLocaleString("fr-FR")} />
                <PreviewLine label="Places ajoutées" value={seats.toLocaleString("fr-FR")} />
                <PreviewLine label="Voyageurs supplémentaires" value={travelers.toLocaleString("fr-FR")} />
                <PreviewLine
                  label="Supporters mobilisés au total"
                  value={raceBoost.mobilizedSupporters.toLocaleString("fr-FR")}
                />
                <PreviewLine
                  label="Multiplicateur de ferveur"
                  value={`${data.fervor} / 100 · × ${formatRaceRating(raceBoost.fervorMultiplier)}`}
                />
                {level.raceBonus > 0 && (
                  <PreviewLine label="Soutien du palier" value={`+${level.raceBonus} %`} />
                )}
                <PreviewLine
                  label="Bonus sur la course"
                  value={`+${formatRaceRating(raceBoost.ratingBoost)} note principale`}
                />
                <PreviewLine
                  label="Soutien à l’effort"
                  value={`+${formatRaceRating(raceBoost.ratingBoost / 2)} en ACC, END et RES`}
                />
                <PreviewLine
                  label="Exemple montagne"
                  value={`70 MO → ${formatRaceRating(raceBoost.projectedMountainRatingAt70)} MO`}
                />
              </>
            )}
            {standardCost > cost && (
              <PreviewLine label="Économie sur le trajet" value={decimalEuroFormatter.format(standardCost - cost)} />
            )}
            <PreviewLine label="Coût du trajet" value={decimalEuroFormatter.format(cost)} />
          </dl>
          {internationalRace ? (
            <p className="mt-4 text-xs font-semibold leading-5 text-white/75">
              Les supporters contribuent aux recettes de la fédération hôte si l’un de vos coureurs prend le départ.
            </p>
          ) : (
            <details className="mt-4 text-xs font-semibold leading-5 text-white/90">
              <summary className="cursor-pointer font-black">Comment fonctionne le soutien ?</summary>
              <p className="mt-2">Le nombre de supporters et la ferveur déterminent le bonus sur la note principale. ACC, END et RES en reçoivent la moitié.</p>
              <p className="mt-1">Le palier renforce le soutien de {level.raceBonus} %. Le soutien atteint jusqu’à +3 points avant les bonus fédéraux.</p>
            </details>
          )}
          <button
            type="button"
            disabled={isPending || !race || availableCars <= 0 || travelers <= 0}
            data-financial-expense={cost}
            data-financial-label="cet affrètement de supporters"
            onClick={() => race && execute(() => charterFanClubCarsAction({
              raceId: race.id,
              modelId: model.id,
              carCount: cars,
              internationalKind: internationalRace?.kind,
            }), Boolean(internationalRace))}
            className="mt-6 min-h-11 w-full rounded-xl bg-[var(--fan-accent)] px-4 text-sm font-black text-[var(--fan-ink)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
          >{isPending ? "Enregistrement…" : "Confirmer l’affrètement"}</button>
          <StatusMessage message={feedback} dark />
        </aside>
      </div>

      <Surface>
        <Heading
          eyebrow="Suivi des cars envoyés"
          title="Déplacements enregistrés"
          detail="Cette vue conserve les cars déjà engagés, course par course."
        />
        {management.trips.length > 0 || bookedTrips.length > 0 ? (
          <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {bookedTrips.map((trip) => (
              <TripCard key={trip.id} trip={{
                raceName: trip.name,
                raceStatus: trip.status,
                modelId: trip.modelId,
                carCount: trip.carCount,
                tripCost: trip.tripCost,
              }} mobilizedSupporters={trip.mobilizedSupporters} />
            ))}
            {management.trips.map((trip) => <TripCard key={trip.id} trip={trip} />)}
          </div>
        ) : <p className="mt-5 text-sm font-bold text-[var(--fan-muted)]">Aucun car n’a encore été envoyé.</p>}
      </Surface>
    </div>
  );
}

function StorePanel({
  data,
  management,
  shopLevel,
  execute,
  isPending,
  feedback,
  sponsorIdentity,
}: {
  data: FanClubLiveData;
  management: FanClubManagementState;
  shopLevel: number;
  execute: ExecuteAction;
  isPending: boolean;
  feedback: string;
  sponsorIdentity: FanClubSponsorIdentity | null;
}) {
  const products = getAvailableFanClubProducts(
    shopLevel,
    management.eligibleCollectorProductIds,
  );
  const { shopBonus } = getFanClubLevel(data.supporterCount);
  const inventoryByProduct = new Map(management.inventory.map((item) => [item.productId, item]));
  const [prices, setPrices] = useState<Record<string, number>>(() => Object.fromEntries(
    products.map((product) => [product.id, inventoryByProduct.get(product.id)?.salePrice ?? product.suggestedSalePrice]),
  ));
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [autoRestockEnabled, setAutoRestockEnabled] = useState(management.autoRestock?.enabled ?? false);
  const [allowNegativeProjection, setAllowNegativeProjection] = useState(management.autoRestock?.allowNegativeProjection ?? false);
  const [minimumStocks, setMinimumStocks] = useState<Record<string, number>>(
    () => ({ ...management.autoRestock?.minimumStocks }),
  );
  const restockDirty = autoRestockEnabled !== (management.autoRestock?.enabled ?? false) ||
    allowNegativeProjection !== (management.autoRestock?.allowNegativeProjection ?? false) ||
    products.some((product) => (minimumStocks[product.id] ?? 0) !== (management.autoRestock?.minimumStocks[product.id] ?? 0));
  const minimumTotal = products.reduce((sum, product) => sum + (minimumStocks[product.id] ?? 0), 0);
  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [quantity, setQuantity] = useState(20);
  const level = FAN_CLUB_SHOP_LEVELS.find((candidate) => candidate.level === shopLevel) ?? FAN_CLUB_SHOP_LEVELS[0];
  const totalStock = management.inventory.reduce((sum, item) => sum + item.quantity, 0);
  const capacityLeft = Math.max(0, level.capacity - totalStock);
  const selectedProduct = products.find((product) => product.id === productId) ?? products[0];
  const wholesaleHistoryByProduct = new Map(
    products.map((product) => [
      product.id,
      [...management.wholesaleMarket]
        .filter((quote) => quote.productId === product.id)
        .sort((left, right) => left.dayNumber - right.dayNumber),
    ]),
  );
  const selectedWholesaleHistory = selectedProduct
    ? wholesaleHistoryByProduct.get(selectedProduct.id) ?? []
    : [];
  const unitCost = selectedProduct
    ? getCurrentWholesalePrice(selectedProduct, selectedWholesaleHistory.map((quote) => quote.unitCost))
    : 0;
  const wholesaleDiscount = management.financialDirectorWholesaleDiscountPercentage ?? 0;

  return (
    <div className="space-y-6">
      <Surface>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <Heading
            eyebrow="Boutique officielle"
            title="Stock et prix de vente"
            detail="Les ventes sont automatiques chaque jour. Les prévisions tiennent compte de vos supporters, de la ferveur, du prix et des stocks."
          />
          <div className="flex flex-wrap gap-2">
            <Link
              href="/jeu/fan-club/rapport-ventes"
              className="inline-flex min-h-11 items-center rounded-xl border border-[var(--fan-primary)] px-4 text-sm font-black text-[var(--fan-primary)] transition hover:bg-[var(--fan-soft)]"
            >
              Rapport des ventes
            </Link>
            <button type="button" onClick={() => setPurchaseOpen((open) => !open)} aria-expanded={purchaseOpen} className="min-h-11 rounded-xl bg-[var(--fan-primary)] px-4 text-sm font-black text-white transition hover:bg-[var(--fan-secondary)]">
              Acheter du stock
              {wholesaleDiscount > 0 && (
                <span className="ml-2 inline-block rounded-full bg-[var(--fan-accent)] px-2 py-0.5 text-xs text-[var(--fan-ink)]">
                  −{wholesaleDiscount.toLocaleString("fr-FR")} %
                </span>
              )}
            </button>
          </div>
        </div>
        {shopBonus > 0 && (
          <p className="mt-3 text-sm font-bold text-[var(--fan-primary)]">
            <strong>+{shopBonus} %</strong> de demande grâce au palier du Fan Club. Ce bonus est inclus dans les prévisions.
          </p>
        )}
        <section aria-label="Réapprovisionnement automatique" className="mt-5 rounded-2xl border border-[var(--fan-line)] bg-[var(--fan-soft)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex min-h-10 cursor-pointer items-center gap-3 text-sm font-black text-[var(--fan-ink)]">
              <input type="checkbox" checked={autoRestockEnabled} onChange={(event) => setAutoRestockEnabled(event.target.checked)} className="h-5 w-5 accent-[var(--fan-primary)]" />
              Réapprovisionnement automatique
            </label>
            <button type="button" disabled={isPending || !restockDirty || minimumTotal > level.capacity}
              onClick={() => execute(() => updateFanClubAutoRestockAction({ enabled: autoRestockEnabled, allowNegativeProjection,
                minimumStocks: Object.fromEntries(products.map((product) => [product.id, minimumStocks[product.id] ?? 0])),
              }))}
              className="min-h-10 rounded-xl bg-[var(--fan-primary)] px-4 text-xs font-black text-white disabled:opacity-40">
              {isPending ? "Enregistrement…" : "Enregistrer les réglages"}
            </button>
          </div>
          <p className="mt-2 text-xs font-semibold leading-5 text-[var(--fan-muted)]">Après les ventes quotidiennes, la boutique complète chaque article jusqu’au minimum choisi, dans la limite de sa capacité et du budget disponible. Aucun achat si la trésorerie est négative. Minimum à 0 : aucun achat automatique pour cet article.</p>
          <label className="mt-3 flex cursor-pointer items-start gap-2 text-xs font-bold leading-5 text-[var(--fan-muted)]">
            <input type="checkbox" checked={allowNegativeProjection} onChange={(event) => setAllowNegativeProjection(event.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--fan-primary)]" />
            Autoriser les achats malgré une projection de fin de saison négative
          </label>
          {!allowNegativeProjection ? <p className="mt-1 pl-6 text-xs text-[var(--fan-muted)]">Les achats doivent préserver une projection de fin de saison positive ou nulle.</p> : null}
          <fieldset className="mt-4 border-t border-[var(--fan-line)] pt-4">
            <legend className="px-1 text-xs font-black text-[var(--fan-ink)]">
              Minimum à maintenir par article
            </legend>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {products.map((product) => (
                <label
                  key={product.id}
                  className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-[var(--fan-line)] bg-[var(--fan-surface)] p-3"
                >
                  <span className="min-w-0 flex-1 text-xs font-bold text-[var(--fan-ink)]">
                    {product.name}
                  </span>
                  <input
                    aria-label={"Stock minimum de " + product.name}
                    type="number" min={0} max={level.capacity} step={1}
                    value={minimumStocks[product.id] ?? 0}
                    onChange={(event) => setMinimumStocks((current) => ({ ...current, [product.id]: Math.max(0, Math.min(level.capacity, Math.floor(Number(event.target.value) || 0))) }))}
                    className="min-h-11 w-20 shrink-0 rounded-xl border border-[var(--fan-line)] bg-white px-3 font-black text-[var(--fan-ink)] outline-none focus:border-[var(--fan-secondary)] focus:ring-2 focus:ring-[var(--fan-secondary)]"
                  />
                </label>
              ))}
            </div>
          </fieldset>
          {minimumTotal > level.capacity ? <p role="alert" className="mt-2 text-xs font-bold text-[#B34A42]">Les minimums cumulés ({minimumTotal}) dépassent la capacité du magasin ({level.capacity}).</p> : null}
        </section>
        {purchaseOpen && selectedProduct ? (
          <section
            aria-live="polite"
            className="mt-5 rounded-[1.35rem] border border-[var(--fan-line)] bg-[var(--fan-soft)] p-4 sm:p-5"
          >
            <Heading
              eyebrow="Approvisionnement"
              title="Acheter des articles"
              detail="Seuls les articles actuellement disponibles dans votre magasin sont proposés."
            />
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {products.map((product) => {
                const wholesaleHistory = wholesaleHistoryByProduct.get(product.id) ?? [];
                const wholesalePrices = wholesaleHistory.map((quote) => quote.unitCost);
                const trend = getWholesaleTrendPercent(product, wholesalePrices);
                const currentWholesalePrice = getCurrentWholesalePrice(
                  product,
                  wholesalePrices,
                );
                return (
                  <button
                    key={product.id} type="button" aria-pressed={product.id === selectedProduct.id}
                    onClick={() => setProductId(product.id)}
                    className={[
                      "rounded-2xl border p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fan-secondary)]",
                      product.id === selectedProduct.id ? "border-[var(--fan-accent)] bg-[var(--fan-surface)] ring-2 ring-[var(--fan-accent)]" : "border-[var(--fan-line)] bg-[var(--fan-surface)] hover:border-[var(--fan-secondary)]",
                    ].join(" ")}
                  >
                    <StoreProductVisual productId={product.id} sponsorIdentity={sponsorIdentity} compact />
                    <span className="block font-black text-[var(--fan-ink)]">{product.name}</span>
                    <span className="mt-3 block text-lg font-black text-[var(--fan-secondary)]">{decimalEuroFormatter.format(currentWholesalePrice)}</span>
                    <span className={[
                      "mt-1 block text-xs font-black",
                      trend >= 0 ? "text-[var(--fan-primary)]" : "text-[#B34A42]",
                    ].join(" ")}>{trend >= 0 ? "+" : ""}{trend.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} % sur 7 jours</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(300px,0.5fr)]">
              <div className="rounded-2xl border border-[var(--fan-line)] bg-[var(--fan-surface)] p-5">
                <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[var(--fan-secondary)]">Cours des sept derniers jours</p>
                <h3 className="mt-1 text-xl font-black text-[var(--fan-ink)]">{selectedProduct.name}</h3>
                <p className="mt-2 text-sm font-semibold leading-6 text-[var(--fan-muted)]">
                  Cours mondial actualisé à chaque nouvelle journée de jeu.
                  {management.shopSpecialization?.code === "limited_editions"
                    ? " Les prix affichés incluent la remise de votre orientation Commerce opportuniste."
                    : wholesaleDiscount > 0 ? null : " Il est identique pour toutes les équipes."}
                </p>
                <PriceCourse
                  product={selectedProduct}
                  history={selectedWholesaleHistory}
                />
                <WholesaleForecast
                  current={selectedWholesaleHistory.at(-1)}
                  discount={wholesaleDiscount}
                  quotes={management.wholesaleForecast}
                />
              </div>
              <aside className="rounded-2xl bg-[var(--fan-primary)] p-5 text-white">
                <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[var(--fan-accent)]">Bon de commande</p>
                <label className="mt-4 block">
                  <span className="text-xs font-black text-[#D6DFD2]">Quantité</span>
                  <input type="number" min={1} max={Math.max(1, capacityLeft)} value={quantity} onChange={(event) => setQuantity(Math.max(1, Math.floor(Number(event.target.value))))} className="mt-2 min-h-11 w-full rounded-xl border border-white/15 bg-white/10 px-4 font-black text-white outline-none focus:border-[var(--fan-accent)]" />
                </label>
                <dl className="mt-5 divide-y divide-white/10 border-y border-white/10 text-sm">
                  <PreviewLine label="Prix unitaire" value={decimalEuroFormatter.format(unitCost)} />
                  <PreviewLine label="Total" value={decimalEuroFormatter.format(quantity * unitCost)} />
                </dl>
                <button
                  type="button" disabled={isPending || capacityLeft <= 0 || quantity > capacityLeft}
                  data-financial-expense={quantity * unitCost}
                  data-financial-label={`le stock ${selectedProduct.name}`}
                  onClick={() => execute(() => purchaseFanClubStockAction({ productId: selectedProduct.id, quantity }))}
                  className="mt-5 min-h-11 w-full rounded-xl bg-[var(--fan-accent)] px-4 text-sm font-black text-[var(--fan-ink)] transition hover:opacity-90 disabled:opacity-45"
                >{isPending ? "Enregistrement…" : "Acheter ce stock"}</button>
              </aside>
            </div>
          </section>
        ) : null}
        {management.eligibleCollectorProductIds.length > 0 ? (
          <div className="mt-5 rounded-2xl border border-[var(--fan-accent)] bg-[var(--fan-soft)] px-4 py-3 text-sm font-bold leading-6 text-[var(--fan-ink)]">
            <strong className="text-[var(--fan-primary)]">Victoire en Grand Tour :</strong>{" "}
            {management.eligibleCollectorProductIds.length > 1
              ? `${management.eligibleCollectorProductIds.length} maillots collectors sont disponibles`
              : "un maillot collector est disponible"}{" "}
            jusqu’à la fin de la saison. Son stock partage la capacité du magasin.
          </div>
        ) : null}
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          {products.map((product) => {
            const inventory = inventoryByProduct.get(product.id);
            const stock = inventory?.quantity ?? 0;
            const price = prices[product.id] ?? product.suggestedSalePrice;
            const averageCost = inventory?.averageUnitCost ?? 0;
            const marginRate =
              averageCost > 0 ? ((price - averageCost) / averageCost) * 100 : null;
            const forecast = estimateDailyProductSalesForecast({
              product,
              salePrice: price,
              unitCost: averageCost,
              supporterCount: data.supporterCount,
              fervor: data.fervor,
              shopSpecialization: management.shopSpecialization,
              financialDirectorSalesBonusPercentage:
                management.financialDirectorSalesBonusPercentage,
            });
            return (
              <article key={product.id} className="group overflow-hidden rounded-[1.35rem] border border-[var(--fan-line)] bg-[var(--fan-surface)] shadow-[0_12px_30px_var(--fan-shadow)] transition hover:-translate-y-0.5 hover:border-[var(--fan-secondary)] hover:shadow-[0_18px_38px_var(--fan-shadow)]">
                <div aria-hidden="true" className="h-2 bg-[repeating-linear-gradient(90deg,var(--fan-primary)_0_28px,var(--fan-soft)_28px_56px,var(--fan-accent)_56px_84px,var(--fan-soft)_84px_112px)]" />
                <div className="p-4 sm:p-5">
                  <div className="flex items-start gap-4">
                    <StoreProductVisual productId={product.id} sponsorIdentity={sponsorIdentity} />
                    <div className="min-w-0 flex-1">
                      <span className="inline-flex rounded-full bg-[var(--fan-soft)] px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.13em] text-[var(--fan-primary)]">
                        {product.collectorJerseyColor ? "Collector saisonnier" : "En vitrine"}
                      </span>
                      <h3 className="mt-2 text-lg font-black text-[var(--fan-ink)]">{product.name}</h3>
                      <p className="mt-1 text-xs font-semibold leading-5 text-[var(--fan-muted)]">{product.description}</p>
                    </div>
                  </div>
                  <dl className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    <StoreMetric label="Stock restant" value={String(stock)} tone="gold" />
                    <StoreMetric label="Marge / unité" value={formatStoreMargin(price - averageCost, marginRate)} tone={price - averageCost >= 0 ? "green" : "red"} />
                    <StoreMetric label="Ventes prévues" value={[Math.min(stock, forecast.low), " à ", Math.min(stock, forecast.high), " / jour"].join("")} />
                  </dl>
                  <div className="mt-4 flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-[var(--fan-line)] bg-[var(--fan-soft)] p-3">
                    <div className="w-full min-w-0 sm:w-auto sm:min-w-[12rem] sm:flex-1">
                      <span className="block text-[10px] font-black uppercase tracking-[0.12em] text-[var(--fan-muted)]">Prix en boutique</span>
                      <span className="mt-2 flex flex-wrap items-center gap-2">
                        <input
                          aria-label={"Prix de vente de " + product.name}
                          type="number" min={0.5} max={999} step={0.5} value={price}
                          onChange={(event) => setPrices((current) => ({ ...current, [product.id]: Math.max(0.5, Number(event.target.value)) }))}
                          className="min-h-10 w-24 rounded-xl border border-[var(--fan-line)] bg-white px-3 font-black text-[var(--fan-ink)] outline-none focus:border-[var(--fan-secondary)] focus:ring-2 focus:ring-[var(--fan-secondary)]"
                        />
                        <button
                          type="button" disabled={isPending || price === inventory?.salePrice}
                          onClick={() => execute(() => updateFanClubSalePriceAction({ productId: product.id, salePrice: price }))}
                          className="min-h-10 rounded-xl bg-[var(--fan-primary)] px-3 text-xs font-black text-white transition hover:bg-[var(--fan-secondary)] disabled:opacity-40"
                        >Valider</button>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:block sm:text-right"><span className="block text-[9px] font-black uppercase tracking-[0.12em] text-[var(--fan-muted)] sm:mb-1">Demande estimée</span><DemandBadge assessment={forecast.assessment} /></div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--fan-soft)] px-4 py-3 text-sm font-bold text-[var(--fan-muted)]">
          <span>Stock total : <strong className="text-[var(--fan-primary)]">{totalStock} / {level.capacity}</strong></span>
          <span>Capacité disponible : <strong className="text-[var(--fan-primary)]">{capacityLeft}</strong></span>
        </div>
        <StatusMessage message={feedback} />
      </Surface>

      <Surface>
        <Heading
          eyebrow="Ventes réalisées"
          title="Aperçu des dernières ventes"
          detail="Le rapport complet regroupe le CR du jour et les journées précédentes de la saison en cours."
          action={
            <Link
              href="/jeu/fan-club/rapport-ventes"
              className="inline-flex min-h-10 items-center rounded-xl bg-[var(--fan-soft)] px-3 text-xs font-black text-[var(--fan-primary)]"
            >
              Consulter la saison →
            </Link>
          }
        />
        {management.recentSales.length > 0 ? (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[660px] border-collapse text-left text-sm">
              <thead><tr className="border-b border-[var(--fan-line)] text-xs font-black uppercase tracking-[0.1em] text-[var(--fan-muted)]"><th className="px-2 py-3">Journée</th><th className="px-2 py-3">Article</th><th className="px-2 py-3">Vendus</th><th className="px-2 py-3">Recette</th><th className="px-2 py-3">Conjoncture</th></tr></thead>
              <tbody>{management.recentSales.map((sale) => {
                const product = FAN_CLUB_PRODUCTS.find((candidate) => candidate.id === sale.productId);
                return <tr key={sale.id} className="border-b border-[var(--fan-line)] last:border-0"><td className="px-2 py-4 font-bold text-[var(--fan-muted)]">{sale.seasonName} · J{sale.dayNumber}</td><td className="px-2 py-4 font-black text-[var(--fan-ink)]">{product?.name ?? "Article"}</td><td className="px-2 py-4 font-black text-[var(--fan-secondary)]">{sale.unitsSold}</td><td className="px-2 py-4 font-black text-[var(--fan-primary)]">{decimalEuroFormatter.format(sale.revenue)}</td><td className="px-2 py-4 font-bold text-[var(--fan-muted)]">{sale.demandFactor >= 1.15 ? "Journée prolifique" : sale.demandFactor <= 0.8 ? "Journée calme" : "Demande normale"}</td></tr>;
              })}</tbody>
            </table>
          </div>
        ) : <p className="mt-5 text-sm font-bold text-[var(--fan-muted)]">Aucune vente enregistrée pour le moment. Les premières ventes seront calculées au prochain changement de journée.</p>}
      </Surface>
    </div>
  );
}

function TripCard({ trip, mobilizedSupporters }: {
  trip: Pick<FanClubTripAllocation, "raceName" | "raceStatus" | "modelId" | "carCount" | "tripCost">;
  mobilizedSupporters?: number;
}) {
  const model = FAN_CLUB_CAR_MODELS.find((candidate) => candidate.id === trip.modelId);
  const status = trip.raceStatus === "completed" ? "Terminée" : trip.raceStatus === "cancelled" ? "Annulée" : mobilizedSupporters === undefined ? "À venir" : "Confirmé";
  return (
    <article className="rounded-xl border border-[var(--fan-line)] bg-[var(--fan-surface)] p-4">
      <div className="flex items-start justify-between gap-3">
        <div><p className="font-black text-[var(--fan-ink)]">{trip.raceName}</p><p className="mt-1 text-xs font-bold text-[var(--fan-muted)]">{model?.name ?? "Car"} · {trip.carCount} engagé{trip.carCount > 1 ? "s" : ""}</p></div>
        <span className="rounded-full bg-[var(--fan-soft)] px-2.5 py-1 text-[10px] font-black uppercase text-[var(--fan-primary)]">{status}</span>
      </div>
      {mobilizedSupporters === undefined ? null : (
        <p className="mt-2 text-xs font-semibold text-[var(--fan-muted)]">
          <span>Supporters prévus</span>{" · "}{mobilizedSupporters.toLocaleString("fr-FR")}
        </p>
      )}
      <p className="mt-3 text-sm font-black text-[var(--fan-secondary)]">{decimalEuroFormatter.format(trip.tripCost)}</p>
    </article>
  );
}

export function StoreProductVisual({
  productId,
  sponsorIdentity,
  compact = false,
}: {
  productId: string;
  sponsorIdentity: FanClubSponsorIdentity | null;
  compact?: boolean;
}) {
  const collectorColor = {
    "collector-jersey-france": "#F2C94C",
    "collector-jersey-italy": "#F0A1BB",
    "collector-jersey-spain": "#D84848",
  }[productId];

  return (
    <span
      aria-hidden="true"
      className={[
        "relative grid shrink-0 place-items-center overflow-hidden rounded-2xl border border-[var(--fan-line)] bg-[radial-gradient(circle_at_70%_18%,var(--fan-accent)_0_12%,transparent_13%),linear-gradient(145deg,var(--fan-surface),var(--fan-soft))] shadow-inner",
        compact ? "mb-3 h-14 w-14" : "h-20 w-20",
      ].join(" ")}
    >
      <span className="absolute bottom-2 left-2 right-2 h-1.5 rounded-full bg-[var(--fan-accent)] opacity-35" />
      {collectorColor ? (
        <svg viewBox="0 0 48 48" className={compact ? "h-10 w-10" : "h-14 w-14"} fill="none" stroke="var(--fan-ink)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="m16 8 5-3c.8 2 1.8 3 3 3s2.2-1 3-3l5 3 7 8-6 5-3-4v24H18V17l-3 4-6-5 7-8Z" fill={collectorColor} />
          <path d="M18 22h12M18 27h12" stroke="white" strokeOpacity="0.8" />
          <path d="M21 5c.5 2 1.5 3 3 3s2.5-1 3-3" />
        </svg>
      ) : productId === "team-jersey" && sponsorIdentity ? (
        <SponsorJerseyPreview
          sponsor={sponsorIdentity.sponsor}
          jersey={sponsorIdentity.selectedJersey}
          secondarySponsor={sponsorIdentity.secondarySponsor}
          secondaryLogoPlacement={sponsorIdentity.secondaryLogoPlacement}
          className={compact ? "h-12 w-11" : "h-[4.5rem] w-16"}
        />
      ) : (
        <svg viewBox="0 0 48 48" className={compact ? "h-10 w-10" : "h-14 w-14"} fill="none" stroke="var(--fan-ink)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {productId === "team-jersey" ? (
          <><path d="m16 8 5-3c.8 2 1.8 3 3 3s2.2-1 3-3l5 3 7 8-6 5-3-4v24H18V17l-3 4-6-5 7-8Z" fill="var(--fan-primary)" /><path d="M18 22h12M18 27h12" stroke="var(--fan-accent)" /><path d="M21 5c.5 2 1.5 3 3 3s2.5-1 3-3" /></>
        ) : productId === "bottle" ? (
          <><path d="M20 6h8v6l3 4v24H17V16l3-4V6Z" fill="var(--fan-surface)" /><path d="M20 12h8M17 22h14M17 31h14" /><path d="M19 22h10v9H19z" fill="var(--fan-primary)" stroke="none" /><path d="m21 29 6-5" stroke="var(--fan-accent)" /></>
        ) : productId === "pennant" ? (
          <><path d="M13 6v36" /><path d="M14 9h25L28 20l11 11H14V9Z" fill="var(--fan-primary)" /><path d="m19 14 14 12M19 26l14-12" stroke="var(--fan-accent)" /></>
        ) : productId === "cap" ? (
          <><path d="M11 27c0-10 5-16 13-16 7 0 12 5 13 14l-26 2Z" fill="var(--fan-primary)" /><path d="M11 27c9-3 20-3 29 1-4 5-11 6-18 3l-11-4Z" fill="var(--fan-accent)" /><path d="M19 13c1 4 1 8 0 12" /></>
        ) : (
          <><path d="M24 7c8 0 14 7 14 16 0 8-5 14-12 15l-2 4-2-4C15 37 10 31 10 23 10 14 16 7 24 7Z" fill="var(--fan-accent)" /><path d="M22 38c-2 3 3 3 1 6" /><path d="m18 17 12 12M30 17 18 29" stroke="var(--fan-primary)" /></>
        )}
        </svg>
      )}
    </span>
  );
}

function StoreMetric({ label, value, tone = "neutral" }: { label: string; value: string; tone?: "neutral" | "gold" | "green" | "red" }) {
  const toneClass = tone === "gold" ? "text-[var(--fan-secondary)]" : tone === "green" ? "text-[var(--fan-primary)]" : tone === "red" ? "text-[#B34A42]" : "text-[var(--fan-muted)]";
  return (
    <div className="rounded-xl border border-[var(--fan-line)] bg-white px-3 py-2.5">
      <dt className="text-[9px] font-black uppercase tracking-[0.1em] text-[var(--fan-muted)]">{label}</dt>
      <dd className={["mt-1 text-sm font-black", toneClass].join(" ")}>{value}</dd>
    </div>
  );
}

function DemandBadge({ assessment }: { assessment: ReturnType<typeof estimateDailyProductSalesForecast>["assessment"] }) {
  const labels = { attractive: "Forte", balanced: "Équilibrée", expensive: "Faible", "very-expensive": "Très faible", unmarketable: "Nulle" } as const;
  return <span className={[
    "inline-flex rounded-full px-2.5 py-1 text-xs font-black",
    assessment === "attractive" ? "bg-[var(--fan-soft)] text-[var(--fan-primary)]" : assessment === "balanced" ? "bg-[var(--fan-accent)] text-[var(--fan-ink)]" : "bg-[#FBE5E2] text-[#B34A42]",
  ].join(" ")}>{labels[assessment]}</span>;
}

function formatStoreMargin(amount: number, rate: number | null): string {
  const formattedAmount = decimalEuroFormatter.format(amount);
  if (rate === null || !Number.isFinite(rate)) return formattedAmount;
  const formattedRate = Math.round(rate).toLocaleString("fr-FR");
  return `${formattedAmount} · ${rate >= 0 ? "+" : ""}${formattedRate} %`;
}

export function WholesaleForecast({
  current,
  discount,
  quotes = [],
}: {
  current?: FanClubWholesalePrice;
  discount: number;
  quotes?: ReadonlyArray<FanClubWholesalePrice>;
}) {
  if (!current || !(discount > 0)) return null;
  const forecast = quotes
    .filter((quote) => quote.productId === current.productId &&
      quote.dayNumber > current.dayNumber && quote.dayNumber <= current.dayNumber + 3)
    .sort((a, b) => a.dayNumber - b.dayNumber);

  return (
    <div className="mt-4 border-t border-[var(--fan-line)] pt-4 tabular-nums">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-black text-[var(--fan-primary)]">Achats stratégiques</h4>
        <div className="flex flex-wrap items-center gap-2 text-xs font-black">
          {current.unitCostBeforeDirector != null && (
            <span className="text-[var(--fan-muted)]">
              <span className="sr-only">Avant remise </span>
              <s>{decimalEuroFormatter.format(current.unitCostBeforeDirector)}</s>
            </span>
          )}
          <span className="rounded-full bg-[var(--fan-primary)] px-2 py-1 text-white">
            −{discount.toLocaleString("fr-FR")} %
          </span>
          <span className="text-sm text-[var(--fan-ink)]">{decimalEuroFormatter.format(current.unitCost)}</span>
        </div>
      </div>
      <p className="mt-1 text-xs font-semibold leading-5 text-[var(--fan-muted)]">
        La remise du directeur financier s’applique aux achats manuels et automatiques.
      </p>
      {forecast.length ? (
        <>
          <p className="mt-3 text-xs font-bold text-[var(--fan-ink)]">Prix nets prévus · écart avec aujourd’hui</p>
          <dl className="mt-2 grid gap-1.5 sm:auto-cols-fr sm:grid-flow-col sm:gap-2">
            {forecast.map((quote) => {
              const cents = Math.round((quote.unitCost - current.unitCost) * 100);
              const trend = cents < 0 ? "text-[#216947]" : cents > 0 ? "text-[#A23D34]" : "text-[var(--fan-muted)]";
              return (
                <div key={quote.dayNumber} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--fan-line)] bg-white px-3 py-2 sm:flex-col sm:gap-1">
                  <dt className="text-xs font-black text-[var(--fan-secondary)]">J{quote.dayNumber}</dt>
                  <dd className="flex flex-1 flex-wrap items-center justify-between gap-1 text-sm font-black text-[var(--fan-ink)] sm:flex-col">
                    {decimalEuroFormatter.format(quote.unitCost)}
                    <span className={`text-xs font-bold ${trend}`}>
                      {cents === 0 ? "Stable" : (cents < 0 ? "−" : "+") + decimalEuroFormatter.format(Math.abs(cents) / 100)}
                    </span>
                  </dd>
                </div>
              );
            })}
          </dl>
        </>
      ) : (
        <p className="mt-2 text-xs font-bold text-[var(--fan-muted)]">Aucun autre jour à prévoir cette saison.</p>
      )}
    </div>
  );
}

function PriceCourse({
  product,
  history,
}: {
  product: (typeof FAN_CLUB_PRODUCTS)[number];
  history: ReadonlyArray<FanClubWholesalePrice>;
}) {
  const quotes = history.length > 0
    ? history
    : [{ productId: product.id, dayNumber: 1, unitCost: product.baseWholesalePrice }];
  const prices = quotes.map((quote) => quote.unitCost);
  const minimum = Math.min(...prices);
  const maximum = Math.max(...prices);
  const range = Math.max(0.01, maximum - minimum);
  const denominator = Math.max(1, prices.length - 1);
  const points = prices.map((price, index) => `${index / denominator * 100},${34 - (price - minimum) / range * 28}`).join(" ");
  const accessibleHistory = quotes
    .map((quote) => `J${quote.dayNumber} : ${decimalEuroFormatter.format(quote.unitCost)}`)
    .join(", ");

  return (
    <div className="mt-5">
      <svg viewBox="0 0 100 40" role="img" aria-label={`Évolution du cours de ${product.name}. ${accessibleHistory}`} className="h-32 w-full overflow-visible" preserveAspectRatio="none">
        <line x1="0" y1="34" x2="100" y2="34" stroke="var(--fan-line)" strokeWidth="0.6" />
        <polyline points={points} fill="none" stroke="var(--fan-primary)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        {prices.map((price, index) => (
          <circle
            key={quotes[index]?.dayNumber ?? index}
            cx={index / denominator * 100}
            cy={34 - (price - minimum) / range * 28}
            r="1.4"
            fill="var(--fan-accent)"
            stroke="var(--fan-primary)"
            strokeWidth="0.8"
          />
        ))}
      </svg>
      <div className="mt-2 flex justify-between text-[10px] font-black text-[var(--fan-muted)]">
        <span>J{quotes[0]?.dayNumber}</span>
        <span>{decimalEuroFormatter.format(prices.at(-1) ?? product.baseWholesalePrice)} aujourd’hui</span>
        <span>J{quotes.at(-1)?.dayNumber}</span>
      </div>
    </div>
  );
}

function Surface({ children, ariaLive = false }: { children: React.ReactNode; ariaLive?: boolean }) {
  return <section aria-live={ariaLive ? "polite" : undefined} className="min-w-0 rounded-[1.5rem] border border-[var(--fan-line)] bg-white p-4 shadow-[0_14px_36px_var(--fan-shadow)] sm:p-6">{children}</section>;
}
function Heading({ eyebrow, title, detail, action }: { eyebrow: string; title: string; detail?: string; action?: React.ReactNode }) {
  return <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-[10px] font-black uppercase tracking-[0.17em] text-[var(--fan-secondary)]">{eyebrow}</p><h2 className="mt-1 text-xl font-black text-[var(--fan-ink)] sm:text-2xl">{title}</h2>{detail ? <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-[var(--fan-muted)]">{detail}</p> : null}</div>{action}</div>;
}
function RiderIdentity({ rider }: { rider: FanClubPilotRider }) {
  return <span className="flex min-w-0 items-center gap-2 text-sm sm:gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--fan-primary)] text-xs font-black text-[var(--fan-accent)]">{rider.initials}</span><span className="min-w-0 [overflow-wrap:anywhere]"><span className="block font-black text-[var(--fan-ink)]">{rider.name}</span><span className="mt-0.5 block text-xs font-bold text-[var(--fan-muted)]">{rider.role} · {rider.country}</span></span></span>;
}
function AudienceLine({ label, value }: { label: string; value: number }) {
  return <div className="flex items-center justify-between gap-4 py-3"><dt className="font-bold text-[var(--fan-muted)]">{label}</dt><dd className="font-black text-[var(--fan-primary)]">+{value.toLocaleString("fr-FR")}</dd></div>;
}
function TextButton({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="min-h-10 rounded-xl px-2 text-sm font-black text-[var(--fan-primary)]">{children} →</button>;
}
function SelectField({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: ReadonlyArray<{ value: string; label: string }> }) {
  return <label className="block min-w-0"><span className="text-sm font-black text-[var(--fan-ink)]">{label}</span><select value={value} onChange={(event) => onChange(event.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--fan-line)] bg-[var(--fan-surface)] px-4 text-sm font-bold text-[var(--fan-ink)] outline-none focus:border-[var(--fan-secondary)] focus:ring-2 focus:ring-[var(--fan-secondary)]">{options.length > 0 ? options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>) : <option value="">Aucun car disponible</option>}</select></label>;
}
function Metric({ label, value }: { label: string; value: string }) {
  return <div><dt className="font-bold text-[var(--fan-muted)]">{label}</dt><dd className="mt-1 font-black text-[var(--fan-ink)]">{value}</dd></div>;
}
function PreviewLine({ label, value }: { label: string; value: string }) {
  return <div className="flex items-start justify-between gap-4 py-3"><dt className="font-bold text-[#BFD1C6]">{label}</dt><dd className="text-right font-black text-white">{value}</dd></div>;
}
function ActionButton({ children, disabled, secondary = false, financialExpense, financialLabel, onClick }: { children: React.ReactNode; disabled: boolean; secondary?: boolean; financialExpense?: number; financialLabel?: string; onClick: () => void }) {
  return <button type="button" disabled={disabled} data-financial-expense={financialExpense} data-financial-label={financialLabel} onClick={onClick} className={[
    "min-h-10 rounded-xl px-3 text-xs font-black transition disabled:cursor-not-allowed disabled:opacity-45",
    secondary ? "border border-[var(--fan-line)] bg-white text-[var(--fan-primary)] hover:bg-[var(--fan-soft)]" : "bg-[var(--fan-primary)] text-white hover:bg-[var(--fan-secondary)]",
  ].join(" ")}>{children}</button>;
}
function StatusMessage({ message, dark = false }: { message: string; dark?: boolean }) {
  return <p className={[
    "mt-4 min-h-5 text-sm font-bold",
    dark ? "text-[var(--fan-accent)]" : "text-[var(--fan-primary)]",
  ].join(" ")} role="status">{message}</p>;
}
function getTabId(tab: FanClubPilotTab): string { return `fan-club-tab-${tab}`; }
function getPanelId(tab: FanClubPilotTab): string { return `fan-club-panel-${tab}`; }
function normalizeRaceSearch(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[’‘]/g, "'")
    .toLowerCase()
    .trim();
}

function formatTrend(value: number): string { return value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : "Stable"; }
function formatRaceRating(value: number): string {
  return value.toLocaleString("fr-FR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
