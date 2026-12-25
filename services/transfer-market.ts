import "server-only";

import { parseRiderPersonalityKey, type RiderPersonalityKey } from "@/lib/game/rider-personalities";

import { randomInt } from "node:crypto";

import type { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  generateRiderIdentities,
  hasRiderNameLibrary,
} from "@/lib/rider-names/generate-rider-identities";
import { loadNameDrawContexts } from "@/services/recent-generated-names";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  calculateMinimumNextBid,
  calculateWeeklySalary,
  DAILY_TRANSFER_RIDER_COUNT,
  type TransferContractFilter,
  type TransferRiderProfileFilter,
} from "@/lib/game/transfer-market";
import { getParisHour } from "@/lib/game/staff-market-waves";
import {
  getFeaturedNationalDaysForMarketDate,
  NATIONAL_DAY_BONUS_RIDER_COUNT,
} from "@/lib/game/national-days";
import { calculateRiderSeasonSalary } from "@/lib/game/economy";
import {
  getRiderSportingProfile,
  type RiderRatings,
  type RiderSportingProfile,
} from "@/lib/game/rider-profile";
import {
  getRosterManagementRenewalDiscountPercent,
} from "@/lib/game/team-roster-capacity";
import {
  calculateRiderRenewalSalary,
  getRiderRenewalPremiumPercent,
  getRiderRenewalTargetYears,
  getRiderRenewalUpgradeBaseSalary,
  resolveEffectiveTeamContractEndYear,
} from "@/lib/game/team-contract-management";
import {
  createExactTransferScoutingReport,
  createStandardTransferScoutingReport,
  type TransferScoutingReport,
} from "@/lib/game/transfer-scouting";
import { selectWeightedRandomDistinct } from "@/lib/game/weighted-random-selection";
import { loadFederationMarketNationalityWeights } from "@/services/federation-market-nationality";
import { loadTeamRosterCapacitySummary } from "@/services/team-roster-capacity";
import { getTeamSeasonScoutingVisibility } from "@/services/scouting-visibility";

type SupabaseServerClient = Awaited<
  ReturnType<typeof createSupabaseServerClient>
>;

const RIDER_SEARCH_PAGE_SIZE = 48;

type DirectorRow = { id: string };
type AssignmentRow = { team_id: string };
type SeasonRow = {
  id: string;
  name: string;
  game_year: number;
  current_day_number: number | null;
};
type TeamSeasonRow = {
  id: string;
  team_id: string;
  display_name: string;
  cash_balance: number | string;
  currency: string;
};
type ListingRow = {
  id: string;
  rider_id: string;
  season_id: string;
  listing_type: "daily" | "director";
  seller_team_id: string | null;
  market_date: string | null;
  daily_slot: number | null;
  is_national_day_bonus: boolean;
  minimum_bid: number | string;
  salary_per_season: number | string;
  currency_code: string;
  opens_at: string;
  closes_at: string;
  status: "open" | "settled" | "no_bid" | "cancelled";
  winning_team_id: string | null;
  winning_bid: number | string | null;
  settled_at: string | null;
  created_at: string;
  has_received_bid: boolean;
};
type BidRow = {
  id: string;
  listing_id: string;
  team_id: string;
  amount: number | string;
  created_at: string;
};
type RiderRow = {
  id: string;
  country_id: string;
  first_name: string;
  last_name: string;
  status: string;
  avatar_profile_key: string;
  avatar_seed: number | string;
  potential_steps: number;
  personality_key?: string | null;
};
type RatingRow = {
  rider_id: string;
  age: number;
  mountain: number;
  hills: number;
  flat: number;
  time_trial: number;
  cobbles: number;
  sprint: number;
  acceleration: number;
  downhill: number;
  endurance: number;
  resistance: number;
  recovery: number;
  breakaway: number;
  prologue: number;
};
type CountryRow = {
  id: string;
  name: string;
  iso_alpha2: string;
  is_active: boolean;
};
type GenerationProfileRow = { country_id: string; name_profile_code: string };
type ContractRow = {
  id: string;
  rider_id: string;
  team_id: string;
  start_season_id: string;
  end_season_id: string;
  salary_per_season: number | string;
  transfer_locked_season_id: string | null;
  status: "active" | "planned";
  acquisition_type?: string | null;
  homegrown_salary_before_discount?: number | string | null;
  roster_management_salary_before_discount?: number | string | null;
};
type FinanceRow = { amount: number | string };
type DirectOfferRow = {
  id: string;
  season_id: string;
  rider_id: string;
  buyer_team_id: string;
  seller_team_id: string;
  offered_amount: number | string;
  salary_per_season: number | string;
  offered_rider_id: string | null;
  offered_rider_salary_per_season: number | string | null;
  currency_code: string;
  status: "pending" | "accepted" | "rejected" | "cancelled";
  created_at: string;
  responded_at: string | null;
  effective_season_id?: string | null;
  effective_season?: { game_year: number } | null;
};
type SalaryQuoteRow = {
  rider_id: string;
  salary_per_season: number | string;
};
type RiderSearchRow = {
  rider_id: string;
  team_id: string | null;
  team_name: string | null;
  total_count: number | string;
};

export type TransferMarketRider = {
  id: string;
  firstName: string;
  lastName: string;
  overall: number;
  countryName: string;
  countryCode: string;
  avatarProfileKey: string;
  avatarSeed: number | string;
  age: number;
  profileLabel: RiderSportingProfile;
  personalityKey?: RiderPersonalityKey | null;
  salaryPerSeason: number;
  scoutingReport: TransferScoutingReport;
};

export type TransferRiderSearchResult = TransferMarketRider & {
  contractStatus: TransferContractFilter;
  teamId: string | null;
  teamName: string | null;
  hasChangedTeamThisSeason: boolean;
};

export type TransferRosterRider = {
  id: string;
  firstName: string;
  lastName: string;
  overall: number;
};

export type TransferMarketListing = {
  id: string;
  type: "daily" | "director";
  status: ListingRow["status"];
  sellerTeamId: string | null;
  sellerTeamName: string | null;
  isNationalDayBonus: boolean;
  minimumBid: number;
  currentBid: number | null;
  minimumNextBid: number;
  bidCount: number;
  hasReceivedBid: boolean;
  leaderTeamName: string | null;
  leaderTeamId: string | null;
  ownBid: number | null;
  isOwnTeamLeading: boolean;
  salaryPerSeason: number;
  salaryPerWeek: number;
  currency: string;
  opensAt: string;
  closesAt: string;
  rider: TransferMarketRider;
};

export type TransferRosterCandidate = {
  rider: TransferMarketRider;
  currentSalary: number;
  currency: string;
  recommendedPrice: number;
  canList: boolean;
  listBlockedReason: string | null;
  canRenew: boolean;
  renewalSalary: number;
};

type LoadedMarketRider = TransferRosterRider & {
  countryName: string;
  countryCode: string;
  avatarProfileKey: string;
  avatarSeed: number | string;
  age: number;
  potentialSteps: number;
  ratings: RiderRatings;
  profileLabel: RiderSportingProfile;
  personalityKey: RiderPersonalityKey | null;
};

export type TransferMarketFilters = {
  contractStatus?: TransferContractFilter;
  profile?: TransferRiderProfileFilter;
  country?: string;
  minimumAge?: number;
  maximumAge?: number;
  minimumPotentialSteps?: number;
  rating?: keyof RiderRatings | "overall";
  minimumRating?: number;
  page?: number;
};

export type TransferMarketOverview = {
  directorId: string;
  teamId: string;
  teamName: string;
  seasonId: string;
  seasonName: string;
  currentDayNumber: number;
  currency: string;
  cashBalance: number;
  projectedBudget: number;
  reservedBudget: number;
  availableBudget: number;
  dataRoomLevel: number;
  scoutingRevealActiveUntil: string | null;
  rosterSize: number;
  rosterLimit: number;
  rosterYouthReserveSlots: number;
  rosterIsFull: boolean;
  marketDate: string;
  nationalDayFeatures: Array<{
    countryName: string;
    countryCode: string;
    bonusRiderCount: number;
    isExceptionalOverride: boolean;
  }>;
  dailyListings: TransferMarketListing[];
  directorListings: TransferMarketListing[];
  auctionListings: TransferMarketListing[];
  riderSearchResults: TransferRiderSearchResult[];
  riderSearchTotal: number;
  riderSearchPage: number;
  riderSearchPageSize: number;
  countries: Array<{ name: string; code: string }>;
  roster: TransferRosterCandidate[];
  directOffers: DirectTransferOffer[];
  sentDirectOffers?: DirectTransferOffer[];
  scheduledTransfers?: Array<DirectTransferOffer & { direction: "arrival" | "departure"; counterpartTeamName: string }>;
};

export type DirectTransferOffer = {
  id: string;
  amount: number;
  salaryPerSeason: number;
  currency: string;
  status: DirectOfferRow["status"];
  createdAt: string;
  respondedAt: string | null;
  buyerTeamId: string;
  buyerTeamName: string;
  sellerTeamId?: string;
  sellerTeamName?: string;
  rider: TransferRosterRider;
  offeredRider: (TransferRosterRider & { salaryPerSeason: number }) | null;
  effectiveSeasonYear?: number | null;
};

export type DirectTransferTiming = "immediate" | "next_season";

export type NextSeasonDirectTransferOption = {
  gameYear: number;
  salaryPerSeason: number;
  canMakeCashOffer: boolean;
  canMakeTradeOffer: boolean;
  blockedReason: string | null;
};

export type DirectTransferTradeCandidate = {
  id: string;
  firstName: string;
  lastName: string;
  currentSalary: number;
  salaryPerSeason: number;
};

export type TransferMarketOverviewOptions = {
  includeDirectOffers?: boolean;
  includeRiderSearch?: boolean;
  includeRoster?: boolean;
};

export type RiderTransferManagement = {
  isFreeAgent: boolean;
  canSignFreeAgent: boolean;
  freeAgentSalary: number | null;
  freeAgentWeeklySalary: number | null;
  freeAgentBlockedReason: string | null;
  canRenew: boolean;
  renewalOptions: Array<{
    targetEndSeasonYear: number;
    startSeasonYear: number;
    salaryPerSeason: number;
    premiumPercent: number;
  }>;
  rosterSize: number;
  rosterLimit: number;
  rosterYouthReserveSlots: number;
  rosterIsFull: boolean;
  renewalSalary: number | null;
  contractEndSeasonYear: number | null;
  ownsRider: boolean;
  canListRider: boolean;
  listingBlockedReason: string | null;
  recommendedListingPrice: number;
  currentSalary: number | null;
  activeListing: {
    id: string;
    minimumBid: number;
    closesAt: string;
    canCancel: boolean;
    hasReceivedBid: boolean;
  } | null;
  canDismiss: boolean;
  dismissalCost: number | null;
  dismissalCurrency: string;
  canMakeDirectOffer: boolean;
  canMakeCashOffer: boolean;
  canMakeTradeOffer: boolean;
  directOfferSalary: number | null;
  directOfferBlockedReason: string | null;
  pendingDirectOfferAmount: number | null;
  pendingDirectOfferId: string | null;
  pendingOfferedRider: DirectTransferTradeCandidate | null;
  pendingDirectOfferSeasonYear?: number | null;
  scheduledDirectTransferSeasonYear?: number | null;
  nextSeasonDirectOffer?: NextSeasonDirectTransferOption | null;
  availableBudget: number;
  cashBalance: number;
  currency: string;
};

export async function getTransferMarketOverview(
  supabase: SupabaseServerClient,
  authUserId: string,
  filters: TransferMarketFilters = {},
  options: TransferMarketOverviewOptions = {},
): Promise<TransferMarketOverview | null> {
  const admin = createSupabaseAdminClient();
  const context = await loadCurrentContext(admin, authUserId);

  if (!context) return null;

  const [
    currentRosterCapacity,
    nextRosterCapacity,
    scoutingVisibility,
  ] = await Promise.all([
    loadTeamRosterCapacitySummary({
      admin,
      teamId: context.teamSeason.team_id,
      gameYear: context.season.game_year,
    }),
    loadTeamRosterCapacitySummary({
      admin,
      teamId: context.teamSeason.team_id,
      gameYear: context.season.game_year + 1,
    }),
    getTeamSeasonScoutingVisibility(admin, context.teamSeason.id),
  ]);

  const marketDate = formatParisDate(new Date());
  const recentlyEndedCutoff = new Date(
    Date.now() - 36 * 60 * 60 * 1000,
  ).toISOString();
  const pendingDirectOfferFields =
    "id, season_id, rider_id, buyer_team_id, seller_team_id, offered_amount, salary_per_season, offered_rider_id, offered_rider_salary_per_season, currency_code, status, created_at, responded_at" +
    (options.includeDirectOffers
      ? ", effective_season_id, effective_season:seasons!effective_season_id(game_year)"
      : "");
  const [
    listingsResult,
    contractsResult,
    transactionsResult,
    countriesResult,
    riderSearchResult,
    seasonYears,
    dataRoomResult,
    pendingDirectOffersResult,
    receivedDirectOffersResult,
    scheduledSentOffersResult,
  ] = await Promise.all([
    admin
      .from("transfer_market_listings")
      .select(
        "id, rider_id, season_id, listing_type, seller_team_id, market_date, daily_slot, is_national_day_bonus, minimum_bid, salary_per_season, currency_code, opens_at, closes_at, status, winning_team_id, winning_bid, settled_at, created_at, has_received_bid",
      )
      .eq("season_id", context.season.id)
      .or(
        `status.eq.open,and(listing_type.eq.daily,market_date.eq.${marketDate}),and(listing_type.eq.director,status.neq.open,closes_at.gte.${recentlyEndedCutoff})`,
      )
      .order("closes_at", { ascending: true })
      .returns<ListingRow[]>(),
    admin
      .from("rider_contracts")
      .select(
        "id, rider_id, team_id, start_season_id, end_season_id, salary_per_season, transfer_locked_season_id, status, acquisition_type, homegrown_salary_before_discount, roster_management_salary_before_discount",
      )
      .eq("team_id", context.teamSeason.team_id)
      .in("status", ["active", "planned"])
      .returns<ContractRow[]>(),
    admin
      .from("team_finance_transactions")
      .select("amount")
      .eq("team_season_id", context.teamSeason.id)
      .eq("status", "pending")
      .returns<FinanceRow[]>(),
    admin
      .from("countries")
      .select("id, name, iso_alpha2, is_active")
      .eq("is_active", true)
      .order("name")
      .returns<CountryRow[]>(),
    options.includeRiderSearch
      ? admin
          .rpc("search_transfer_riders", {
            p_season_id: context.season.id,
            p_contract_status: filters.contractStatus ?? "all",
            p_country_code: filters.country || null,
            p_minimum_age: filters.minimumAge ?? null,
            p_maximum_age: filters.maximumAge ?? null,
            p_minimum_potential_steps:
              filters.minimumPotentialSteps ?? null,
            p_rating: filters.rating ?? "overall",
            p_minimum_rating: filters.minimumRating ?? null,
            p_profile: filters.profile ?? null,
            p_team_id: context.teamSeason.team_id,
            p_limit: RIDER_SEARCH_PAGE_SIZE,
            p_offset:
              (Math.max(1, filters.page ?? 1) - 1) * RIDER_SEARCH_PAGE_SIZE,
          })
          .returns<RiderSearchRow[]>()
      : Promise.resolve({ data: [] as RiderSearchRow[], error: null }),
    options.includeRoster
      ? loadSeasonYears(admin)
      : Promise.resolve(new Map<string, number>()),
    admin
      .from("team_infrastructures")
      .select("level")
      .eq("team_id", context.teamSeason.team_id)
      .eq("infrastructure_code", "recruitment_data_room")
      .maybeSingle<{ level: number }>(),
    admin
      .from("direct_transfer_offers")
      .select(pendingDirectOfferFields)
      .eq("buyer_team_id", context.teamSeason.team_id)
      .eq("season_id", context.season.id)
      .eq("status", "pending")
      .returns<DirectOfferRow[]>(),
    options.includeDirectOffers
      ? admin
          .from("direct_transfer_offers")
          .select(
            "id, season_id, rider_id, buyer_team_id, seller_team_id, offered_amount, salary_per_season, offered_rider_id, offered_rider_salary_per_season, currency_code, status, created_at, responded_at, effective_season_id, effective_season:seasons!effective_season_id(game_year)",
          )
          .eq("seller_team_id", context.teamSeason.team_id)
          .eq("season_id", context.season.id)
          .order("created_at", { ascending: false })
          .limit(100)
          .returns<DirectOfferRow[]>()
      : Promise.resolve({ data: [] as DirectOfferRow[], error: null }),
    options.includeDirectOffers
      ? admin.from("direct_transfer_offers")
          .select("id, season_id, rider_id, buyer_team_id, seller_team_id, offered_amount, salary_per_season, offered_rider_id, offered_rider_salary_per_season, currency_code, status, created_at, responded_at, effective_season_id, effective_season:seasons!effective_season_id(game_year)")
          .eq("buyer_team_id", context.teamSeason.team_id)
          .eq("season_id", context.season.id)
          .eq("status", "accepted")
          .not("effective_season_id", "is", null)
          .order("created_at", { ascending: false })
          .limit(100)
          .returns<DirectOfferRow[]>()
      : Promise.resolve({ data: [] as DirectOfferRow[], error: null }),
  ]);

  assertQuery(listingsResult.error, "les enchères");
  const listings = (listingsResult.data ?? []).filter((listing) =>
    isTransferListingVisibleOnMarketDate(listing, marketDate),
  );
  const listingIds = listings.map((listing) => listing.id);
  const bidsResult = listingIds.length > 0
    ? await admin
        .from("transfer_market_bids")
        .select("id, listing_id, team_id, amount, created_at")
        .in("listing_id", listingIds)
        .order("amount", { ascending: false })
        .order("created_at", { ascending: true })
        .returns<BidRow[]>()
    : { data: [] as BidRow[], error: null };
  assertQuery(bidsResult.error, "les offres");
  assertQuery(contractsResult.error, "les contrats de l’effectif");
  assertQuery(transactionsResult.error, "le budget projeté");
  assertQuery(countriesResult.error, "les nationalités");
  assertQuery(riderSearchResult.error, "la recherche de coureurs");
  assertQuery(dataRoomResult.error, "la Data Room de recrutement");
  assertQuery(pendingDirectOffersResult.error, "les offres directes réservées");
  assertQuery(receivedDirectOffersResult.error, "les offres directes reçues");
  assertQuery(scheduledSentOffersResult.error, "les transferts programmés");
  const dataRoomLevel = dataRoomResult.data?.level ?? 0;

  const bids = bidsResult.data ?? [];
  const activeContracts = (contractsResult.data ?? []).filter(
    (contract) => contract.status === "active",
  );
  const riderIds = new Set(listings.map((listing) => listing.rider_id));
  if (options.includeRoster) {
    activeContracts.forEach((contract) => riderIds.add(contract.rider_id));
  }
  const rosterSize = new Set(
    activeContracts.map((contract) => contract.rider_id),
  ).size;
  const rosterIsFull =
    currentRosterCapacity.availableGeneralSlots <= 0 ||
    nextRosterCapacity.availableGeneralSlots <= 0;

  const riderSearchRows = Array.isArray(riderSearchResult.data)
    ? (riderSearchResult.data as RiderSearchRow[])
    : [];
  riderSearchRows.forEach((rider) => riderIds.add(rider.rider_id));
  const directOffers = receivedDirectOffersResult.data ?? [];
  const scheduledSentOffers = scheduledSentOffersResult.data ?? [];
  // The pending outbox is already read for budget reservations. Hydrate its
  // rider/team presentation only when the offers section is actually opened.
  const sentDirectOffers = options.includeDirectOffers
    ? [...(pendingDirectOffersResult.data ?? [])]
        .filter(offer => offer.status === "pending")
        .sort((left, right) => Date.parse(right.created_at) - Date.parse(left.created_at)
          || right.id.localeCompare(left.id))
    : [];
  const visibleDirectOffers = options.includeDirectOffers
    ? [...directOffers, ...scheduledSentOffers, ...sentDirectOffers]
    : [];
  visibleDirectOffers.forEach((offer) => {
    riderIds.add(offer.rider_id);
    if (offer.offered_rider_id) riderIds.add(offer.offered_rider_id);
  });

  const salaryRiderIds = [...riderIds];
  const nextSeasonId = options.includeRoster
    ? ([...seasonYears.entries()].find(
        ([, gameYear]) => gameYear === context.season.game_year + 1,
      )?.[0] ?? null)
    : null;
  const [
    riders,
    teams,
    currentSalaryQuotes,
    renewalSalaryQuotes,
    teamChangeLockedRiderIds,
  ] = await Promise.all([
    loadMarketRiders(
      admin,
      salaryRiderIds,
      context.season.id,
      countriesResult.data ?? [],
    ),
    loadTeamNames(
      admin,
      [
        ...new Set(
          listings
            .flatMap((listing) => [
              listing.seller_team_id,
              listing.winning_team_id,
            ])
            .concat(bids.map((bid) => bid.team_id))
            .concat(visibleDirectOffers.flatMap((offer) => [offer.buyer_team_id, offer.seller_team_id]))
            .filter((value): value is string => Boolean(value)),
        ),
      ],
      context.season.id,
    ),
    loadRiderSalaryQuotes(admin, salaryRiderIds, context.season.id),
    loadRiderSalaryQuotes(admin, salaryRiderIds, nextSeasonId),
    loadSeasonTeamChangeLockedRiderIds(
      admin,
      salaryRiderIds,
      context.season.id,
    ),
  ]);

  const riderById = new Map(riders.map((rider) => [rider.id, rider]));
  const bidGroups = groupBids(bids);
  const teamNames = new Map(teams.map((team) => [team.id, team.name]));
  const mappedListings = listings.flatMap((listing) => {
    const rider = riderById.get(listing.rider_id);
    if (!rider) return [];
    const listingBids = bidGroups.get(listing.id) ?? [];
    const openLeader = listingBids[0] ?? null;
    const visibleLeaderTeamId =
      listing.status === "settled"
        ? listing.winning_team_id
        : listing.status === "open"
          ? (openLeader?.team_id ?? null)
          : null;
    const ownBid = listingBids
      .filter((bid) => bid.team_id === context.teamSeason.team_id)
      .reduce((maximum, bid) => Math.max(maximum, toNumber(bid.amount)), 0);
    const currentBid =
      listing.status === "settled" && listing.winning_bid !== null
        ? toNumber(listing.winning_bid)
        : listing.status === "open" && openLeader
          ? toNumber(openLeader.amount)
          : null;

    return [
      {
        id: listing.id,
        type: listing.listing_type,
        status: listing.status,
        sellerTeamId: listing.seller_team_id,
        sellerTeamName: listing.seller_team_id
          ? (teamNames.get(listing.seller_team_id) ?? "Équipe inconnue")
          : null,
        isNationalDayBonus: listing.is_national_day_bonus,
        minimumBid: toNumber(listing.minimum_bid),
        currentBid,
        minimumNextBid:
          currentBid === null
            ? toNumber(listing.minimum_bid)
            : calculateMinimumNextBid(currentBid),
        bidCount: listingBids.length,
        hasReceivedBid: listing.has_received_bid || listingBids.length > 0,
        leaderTeamName: visibleLeaderTeamId
          ? (teamNames.get(visibleLeaderTeamId) ?? "Équipe inconnue")
          : null,
        leaderTeamId: visibleLeaderTeamId,
        ownBid: ownBid > 0 ? ownBid : null,
        isOwnTeamLeading:
          visibleLeaderTeamId === context.teamSeason.team_id,
        salaryPerSeason: toNumber(listing.salary_per_season),
        salaryPerWeek: calculateWeeklySalary(
          toNumber(listing.salary_per_season),
        ),
        currency: listing.currency_code,
        opensAt: listing.opens_at,
        closesAt: listing.closes_at,
        rider: toTransferMarketRider({
          rider,
          seasonId: context.season.id,
          salaryPerSeason: toNumber(listing.salary_per_season),
          dataRoomLevel,
          revealExactValues:
            listing.listing_type === "director" ||
            (scoutingVisibility.active && listing.seller_team_id === null),
        }),
      } satisfies TransferMarketListing,
    ];
  });
  mappedListings.sort(compareTransferMarketListings);

  const openListingRiderIds = new Set(
    listings
      .filter((listing) => listing.status === "open")
      .map((listing) => listing.rider_id),
  );
  const riderSearchResults = riderSearchRows.flatMap((searchRow) => {
    const rider = riderById.get(searchRow.rider_id);
    if (!rider) return [];

    return [{
      ...toTransferMarketRider({
        rider,
        seasonId: context.season.id,
        salaryPerSeason:
          currentSalaryQuotes.get(rider.id) ??
          calculateSalaryApproximation(rider.overall),
        dataRoomLevel,
        revealExactValues:
          scoutingVisibility.active && searchRow.team_id === null,
      }),
      contractStatus: searchRow.team_id ? "contracted" : "free",
      teamId: searchRow.team_id,
      teamName: searchRow.team_name,
      hasChangedTeamThisSeason: teamChangeLockedRiderIds.has(rider.id),
    } satisfies TransferRiderSearchResult];
  });
  const pendingTotal = (transactionsResult.data ?? []).reduce(
    (total, transaction) => total + toNumber(transaction.amount),
    0,
  );
  const cashBalance = toNumber(context.teamSeason.cash_balance);
  const projectedBudget = cashBalance + pendingTotal;
  const openListingIds = new Set(
    listings
      .filter((listing) => listing.status === "open")
      .map((listing) => listing.id),
  );
  const leadingByListing = [...bidGroups.entries()]
    .filter(([listingId]) => openListingIds.has(listingId))
    .flatMap(([, group]) => (group[0] ? [group[0]] : []));
  const reservedBudget =
    leadingByListing
      .filter((bid) => bid.team_id === context.teamSeason.team_id)
      .reduce((total, bid) => total + toNumber(bid.amount), 0) +
    (pendingDirectOffersResult.data ?? []).reduce(
      (total, offer) => total + toNumber(offer.offered_amount),
      0,
    );
  const plannedRiderIds = new Set(
    (contractsResult.data ?? [])
      .filter((contract) => contract.status === "planned")
      .map((contract) => contract.rider_id),
  );
  const currentSeasonYear = context.season.game_year;
  const featuredNationalDays = getFeaturedNationalDaysForMarketDate(marketDate);
  const countryByCode = new Map(
    (countriesResult.data ?? []).map((country) => [country.iso_alpha2, country]),
  );
  const mapDirectOffer = (offer: DirectOfferRow): DirectTransferOffer[] => {
      const rider = riderById.get(offer.rider_id);
      const offeredRider = offer.offered_rider_id
        ? riderById.get(offer.offered_rider_id)
        : null;
      if (!rider) return [];
      return [
        {
          id: offer.id,
          amount: toNumber(offer.offered_amount),
          salaryPerSeason: toNumber(offer.salary_per_season),
          currency: offer.currency_code,
          status: offer.status,
          createdAt: offer.created_at,
          respondedAt: offer.responded_at,
          effectiveSeasonYear: offer.effective_season?.game_year ?? null,
          buyerTeamId: offer.buyer_team_id,
          buyerTeamName:
            teamNames.get(offer.buyer_team_id) ?? "Équipe inconnue",
          sellerTeamId: offer.seller_team_id,
          sellerTeamName:
            teamNames.get(offer.seller_team_id) ?? "Équipe inconnue",
          rider: {
            id: rider.id,
            firstName: rider.firstName,
            lastName: rider.lastName,
            overall: rider.overall,
          },
          offeredRider: offer.offered_rider_id ? {
            id: offer.offered_rider_id,
            firstName: offeredRider?.firstName ?? "Coureur",
            lastName: offeredRider?.lastName ?? "indisponible",
            overall: offeredRider?.overall ?? 0,
            salaryPerSeason: toNumber(offer.offered_rider_salary_per_season),
          } : null,
        } satisfies DirectTransferOffer,
      ];
  };

  return {
    teamId: context.teamSeason.team_id,
    teamName: context.teamSeason.display_name,
    directorId: context.director.id,
    seasonId: context.season.id,
    seasonName: context.season.name,
    currentDayNumber: context.season.current_day_number ?? 1,
    currency: context.teamSeason.currency,
    cashBalance,
    projectedBudget,
    reservedBudget,
    availableBudget: Math.max(0, cashBalance - reservedBudget),
    dataRoomLevel,
    scoutingRevealActiveUntil: scoutingVisibility.activeUntil,
    marketDate,
    nationalDayFeatures: featuredNationalDays.flatMap((featuredNationalDay) => {
      const country = countryByCode.get(featuredNationalDay.isoAlpha2);
      return country
        ? [{
          countryName: country.name,
          countryCode: country.iso_alpha2,
          bonusRiderCount: NATIONAL_DAY_BONUS_RIDER_COUNT,
          isExceptionalOverride:
            featuredNationalDay.isExceptionalOverride,
        }]
        : [];
    }),
    dailyListings: mappedListings.filter((listing) => listing.type === "daily"),
    directorListings: mappedListings.filter(
      (listing) => listing.type === "director",
    ),
    auctionListings: mappedListings,
    rosterSize,
    rosterLimit: currentRosterCapacity.baseLimit,
    rosterYouthReserveSlots: currentRosterCapacity.youthReserveSlots,
    rosterIsFull,
    riderSearchResults,
    riderSearchTotal: toNumber(riderSearchRows[0]?.total_count),
    riderSearchPage: Math.max(1, filters.page ?? 1),
    riderSearchPageSize: RIDER_SEARCH_PAGE_SIZE,
    countries: (countriesResult.data ?? []).map((country) => ({
      name: country.name,
      code: country.iso_alpha2,
    })),
    directOffers: directOffers.flatMap(mapDirectOffer),
    sentDirectOffers: sentDirectOffers.flatMap(mapDirectOffer),
    scheduledTransfers: visibleDirectOffers.filter(offer => offer.status === "accepted" && offer.effective_season_id).flatMap(offer =>
      mapDirectOffer(offer).map(mapped => ({ ...mapped,
        direction: offer.buyer_team_id === context.teamSeason.team_id ? "arrival" as const : "departure" as const,
        counterpartTeamName: teamNames.get(offer.buyer_team_id === context.teamSeason.team_id ? offer.seller_team_id : offer.buyer_team_id) ?? "Équipe inconnue",
      })),
    ),
    roster: activeContracts.flatMap((contract) => {
      const rider = riderById.get(contract.rider_id);
      if (!rider) return [];
      const listed = openListingRiderIds.has(rider.id);
      const locked = contract.transfer_locked_season_id === context.season.id;
      const endYear =
        seasonYears.get(contract.end_season_id) ?? currentSeasonYear;
      const renewalSalary =
        renewalSalaryQuotes.get(rider.id) ??
        calculateSalaryApproximation(rider.overall);

      return [
        {
          rider: toTransferMarketRider({
            rider,
            seasonId: context.season.id,
            salaryPerSeason: toNumber(contract.salary_per_season),
            dataRoomLevel,
            revealExactValues: true,
          }),
          currentSalary: toNumber(contract.salary_per_season),
          currency: context.teamSeason.currency,
          recommendedPrice: calculateDirectorListingRecommendedPrice(
            rider.overall,
          ),
          canList: !listed && !locked,
          listBlockedReason: listed
            ? "Déjà proposé sur le marché"
            : locked
              ? "Déjà transféré cette saison : nouvelle revente impossible"
              : null,
          canRenew:
            endYear <= currentSeasonYear && !plannedRiderIds.has(rider.id),
          renewalSalary,
        } satisfies TransferRosterCandidate,
      ];
    }),
  };
}

export async function getRiderTransferManagement(
  authUserId: string,
  riderId: string,
): Promise<RiderTransferManagement | null> {
  const admin = createSupabaseAdminClient();
  const context = await loadCurrentContext(admin, authUserId);
  if (!context) return null;

  const [currentRosterCapacity, nextRosterCapacity] = await Promise.all([
    loadTeamRosterCapacitySummary({
      admin,
      teamId: context.teamSeason.team_id,
      gameYear: context.season.game_year,
    }),
    loadTeamRosterCapacitySummary({
      admin,
      teamId: context.teamSeason.team_id,
      gameYear: context.season.game_year + 1,
    }),
  ]);

  const [
    riderResult,
    ratingResult,
    contractsResult,
    listingResult,
    teamContractsResult,
    pendingOfferResult,
    reservationsResult,
    teamChangeLockResult,
  ] = await Promise.all([
    admin
      .from("riders")
      .select("id, status")
      .eq("id", riderId)
      .maybeSingle<{ id: string; status: string }>(),
    admin
      .from("rider_season_ratings")
      .select(
        "age, mountain, hills, flat, time_trial, cobbles, sprint, acceleration, downhill, endurance, resistance, recovery, breakaway, prologue",
      )
      .eq("rider_id", riderId)
      .eq("season_id", context.season.id)
      .maybeSingle<Omit<RatingRow, "rider_id">>(),
    admin
      .from("rider_contracts")
      .select(
        "id, rider_id, team_id, start_season_id, end_season_id, salary_per_season, transfer_locked_season_id, status, acquisition_type, homegrown_salary_before_discount, roster_management_salary_before_discount",
      )
      .eq("rider_id", riderId)
      .in("status", ["active", "planned"])
      .returns<ContractRow[]>(),
    admin
      .from("transfer_market_listings")
      .select("id, minimum_bid, opens_at, closes_at, listing_type, seller_team_id, season_id, has_received_bid")
      .eq("rider_id", riderId)
      .eq("status", "open")
      .maybeSingle<{
        id: string;
        minimum_bid: number | string;
        opens_at: string;
        closes_at: string;
        listing_type: ListingRow["listing_type"];
        seller_team_id: string | null;
        season_id: string;
        has_received_bid: boolean;
      }>(),
    admin
      .from("rider_contracts")
      .select("rider_id")
      .eq("team_id", context.teamSeason.team_id)
      .eq("status", "active")
      .returns<Array<{ rider_id: string }>>(),
    admin
      .from("direct_transfer_offers")
      .select("id, offered_amount, offered_rider_id, offered_rider_salary_per_season, effective_season_id, effective_season:seasons!effective_season_id(game_year)")
      .eq("buyer_team_id", context.teamSeason.team_id)
      .eq("rider_id", riderId)
      .eq("status", "pending")
      .maybeSingle<{
        id: string;
        offered_amount: number | string;
        offered_rider_id: string | null;
        offered_rider_salary_per_season: number | string | null;
        effective_season?: { game_year: number } | null;
      }>(),
    admin.rpc("get_team_transfer_reserved_budget", {
      p_team_id: context.teamSeason.team_id,
      p_excluded_offer_id: null,
      p_excluded_listing_id: null,
    }),
    admin
      .from("rider_contracts")
      .select("id")
      .eq("rider_id", riderId)
      .eq("transfer_locked_season_id", context.season.id)
      .in("status", ["active", "terminated", "completed"])
      .limit(1)
      .returns<Array<{ id: string }>>(),
  ]);
  assertQuery(riderResult.error, "le statut du coureur");
  assertQuery(ratingResult.error, "le niveau du coureur");
  assertQuery(contractsResult.error, "les contrats du coureur");
  assertQuery(listingResult.error, "la disponibilité du coureur");
  assertQuery(teamContractsResult.error, "la capacité de l’effectif");
  assertQuery(pendingOfferResult.error, "l'offre directe en attente");
  assertQuery(reservationsResult.error, "les engagements de transfert");
  assertQuery(teamChangeLockResult.error, "l’historique des transferts");
  if (!riderResult.data || !ratingResult.data) return null;

  const ratings = toRatings(ratingResult.data);
  const riderAge = ratingResult.data.age;
  const overall = calculateOverall(ratings);
  const contracts = contractsResult.data ?? [];
  const rosterSize = new Set(
    (teamContractsResult.data ?? []).map((contract) => contract.rider_id),
  ).size;
  const rosterIsFull =
    currentRosterCapacity.availableGeneralSlots <= 0 ||
    nextRosterCapacity.availableGeneralSlots <= 0;
  const activeContract =
    contracts.find((contract) => contract.status === "active") ?? null;
  const ownsRider = activeContract?.team_id === context.teamSeason.team_id;
  const seasonYears = await loadSeasonYears(admin);
  const activeContractEndSeasonYear = activeContract
    ? seasonYears.get(activeContract.end_season_id) ?? null
    : null;
  const nextSeasonContract = contracts
    .filter((contract) => contract.id !== activeContract?.id)
    .filter((contract) => {
      const startYear = seasonYears.get(contract.start_season_id);
      const endYear = seasonYears.get(contract.end_season_id);
      return (
        startYear !== undefined &&
        endYear !== undefined &&
        startYear <= context.season.game_year + 1 &&
        endYear >= context.season.game_year + 1
      );
    })
    .sort(
      (left, right) =>
        (seasonYears.get(right.end_season_id) ?? 0) -
        (seasonYears.get(left.end_season_id) ?? 0),
    )[0];
  const successorContractEndSeasonYear = nextSeasonContract
    ? seasonYears.get(nextSeasonContract.end_season_id) ?? null
    : null;
  const contractEndSeasonYear = activeContractEndSeasonYear
    ? resolveEffectiveTeamContractEndYear({
        currentContractEndYear: activeContractEndSeasonYear,
        currentTeamId: context.teamSeason.team_id,
        successorTeamId: nextSeasonContract?.team_id ?? null,
        successorContractEndYear: successorContractEndSeasonYear,
      })
    : null;
  const nextSeasonId = [...seasonYears.entries()].find(
    ([, gameYear]) => gameYear === context.season.game_year + 1,
  )?.[0];
  const [
    currentSalaryQuotes,
    renewalSalaryQuotes,
    homegrownAbilityResult,
    homegrownAcademyResult,
  ] = await Promise.all([
    loadRiderSalaryQuotes(admin, [riderId], context.season.id),
    loadRiderSalaryQuotes(admin, [riderId], nextSeasonId ?? null),
    admin
      .from("rider_special_abilities")
      .select("rider_id")
      .eq("rider_id", riderId)
      .eq("ability_code", "homegrown")
      .limit(1)
      .returns<Array<{ rider_id: string }>>(),
    admin
      .from("youth_academy_riders")
      .select("id")
      .eq("promoted_rider_id", riderId)
      .eq("team_id", context.teamSeason.team_id)
      .eq("status", "promoted")
      .limit(1)
      .returns<Array<{ id: string }>>(),
  ]);
  assertQuery(homegrownAbilityResult.error, "la réduction Formé au club");
  assertQuery(homegrownAcademyResult.error, "le club formateur");
  const salary =
    currentSalaryQuotes.get(riderId) ?? calculateSalaryApproximation(overall);
  const renewalSalary =
    renewalSalaryQuotes.get(riderId) ?? calculateSalaryApproximation(overall);
  const homegrownSalaryDiscount =
    (homegrownAbilityResult.data?.length ?? 0) > 0 &&
    (homegrownAcademyResult.data?.length ?? 0) > 0;
  const quotedRenewalSalaryBeforeRosterDiscount = homegrownSalaryDiscount
    ? Math.round(renewalSalary * 50) / 100
    : renewalSalary;
  const renewalDiscountPercent = getRosterManagementRenewalDiscountPercent({
    buildingLevel: currentRosterCapacity.buildingLevel,
    specialization: currentRosterCapacity.specialization,
  });
  const quotedRenewalSalary = applyPercentageDiscount(
    quotedRenewalSalaryBeforeRosterDiscount,
    renewalDiscountPercent,
  );
  const blockingContracts = contracts
    .filter(
      (contract) =>
        contract.id !== activeContract?.id &&
        (contract.id !== nextSeasonContract?.id ||
          contract.team_id !== context.teamSeason.team_id ||
          contract.status !== "planned" ||
          contract.acquisition_type !== "renewal"),
    )
    .flatMap((contract) => {
      const startYear = seasonYears.get(contract.start_season_id);
      const endYear = seasonYears.get(contract.end_season_id);
      return startYear !== undefined && endYear !== undefined
        ? [{ startYear, endYear }]
        : [];
    });
  const renewalOptions =
    ownsRider && activeContractEndSeasonYear !== null && contractEndSeasonYear !== null
      ? getRiderRenewalTargetYears({
          effectiveContractEndYear: contractEndSeasonYear,
          currentSeasonYear: context.season.game_year,
          blockingContracts,
        }).map((targetEndSeasonYear) => {
          const premiumPercent = getRiderRenewalPremiumPercent({
            activeContractEndYear: activeContractEndSeasonYear,
            currentSeasonYear: context.season.game_year,
            targetEndYear: targetEndSeasonYear,
            age: riderAge,
          });
          const upgradedSalary =
            nextSeasonContract?.team_id === context.teamSeason.team_id &&
            activeContractEndSeasonYear === context.season.game_year &&
            targetEndSeasonYear === context.season.game_year + 2
              ? getRiderRenewalUpgradeBaseSalary({
                  estimatedSalary: renewalSalary,
                  homegrown: homegrownSalaryDiscount,
                  homegrownSalaryBeforeDiscount: nextSeasonContract.homegrown_salary_before_discount,
                  rosterSalaryBeforeDiscount: nextSeasonContract.roster_management_salary_before_discount,
                  salaryPerSeason: nextSeasonContract.salary_per_season,
                  renewalDiscountPercent,
                })
              : quotedRenewalSalary;
          return {
            targetEndSeasonYear,
            startSeasonYear: activeContractEndSeasonYear + 1,
            salaryPerSeason: calculateRiderRenewalSalary(
              upgradedSalary,
              premiumPercent,
            ),
            premiumPercent,
          };
        })
      : [];
  const canRenew = renewalOptions.length > 0;
  const isFreeAgent =
    riderResult.data.status === "free_agent" && !activeContract;
  const availableBudget = Math.max(
    0,
    toNumber(context.teamSeason.cash_balance) -
      toNumber(reservationsResult.data),
  );
  const sourceContractLocked =
    activeContract?.transfer_locked_season_id === context.season.id;
  const hasChangedTeamThisSeason =
    (teamChangeLockResult.data?.length ?? 0) > 0;
  const hasDeferredDeparture = Boolean(
    ownsRider && nextSeasonContract?.status === "planned" &&
    nextSeasonContract.team_id !== context.teamSeason.team_id &&
    nextSeasonContract.acquisition_type === "direct_offer",
  );
  const canListRider = Boolean(
    ownsRider && !listingResult.data && !sourceContractLocked && !hasDeferredDeparture,
  );
  const listingBlockedReason = ownsRider
    ? listingResult.data
      ? "Ce coureur est déjà proposé sur le marché."
      : hasDeferredDeparture
        ? "Ce coureur a déjà un départ programmé pour la saison suivante."
        : sourceContractLocked
        ? "Ce coureur a déjà changé d’équipe cette saison : un nouveau transfert sera possible la saison suivante."
        : null
    : null;
  const canTargetRider = Boolean(activeContract && !ownsRider && !isFreeAgent);
  const dismissalResult = ownsRider
    ? await admin.rpc("calculate_rider_dismissal_compensation", {
        p_team_id: context.teamSeason.team_id,
        p_rider_id: riderId,
        p_active_season_id: context.season.id,
      })
    : { data: null, error: null };
  assertQuery(dismissalResult.error, "le solde de licenciement");

  const directOfferBlockedReason = canTargetRider
    ? pendingOfferResult.data
      ? "Votre équipe a déjà une offre en attente pour ce coureur."
      : sourceContractLocked || hasChangedTeamThisSeason
        ? "Ce coureur a déjà changé d’équipe cette saison et ne peut pas être transféré une seconde fois."
        : null
    : null;
  const cashOfferBlockedReason = directOfferBlockedReason ?? (canTargetRider
    ? rosterIsFull
          ? `La capacité de recrutement de votre effectif (${currentRosterCapacity.baseLimit} places) est atteinte.`
          : availableBudget < 500
            ? "Votre trésorerie disponible ne couvre pas l’offre minimale."
            : null
    : null);
  const canMakeTradeOffer = canTargetRider && directOfferBlockedReason === null &&
    !listingResult.data && riderResult.data.status === "active";
  const hasConflictingFutureContract = contracts.some((contract) => {
    return contract.status === "planned" &&
      !(contract.team_id === activeContract?.team_id && contract.status === "planned" && contract.acquisition_type === "renewal");
  });
  const deferredBlockedReason = pendingOfferResult.data
    ? "Votre équipe a déjà une offre en attente pour ce coureur."
    : listingResult.data
      ? "Ce coureur est déjà proposé sur le marché."
      : hasConflictingFutureContract
        ? "Ce coureur dispose déjà d’un engagement incompatible pour la saison suivante."
        : riderResult.data.status !== "active"
          ? "Ce coureur n’est pas disponible pour un transfert différé."
          : null;
  const canMakeDeferredTradeOffer = canTargetRider && Boolean(nextSeasonId) && deferredBlockedReason === null;
  const canMakeDeferredCashOffer = canMakeDeferredTradeOffer && nextRosterCapacity.availableGeneralSlots > 0 && availableBudget >= 500;
  const pendingOfferedRiderId = pendingOfferResult.data?.offered_rider_id;
  const pendingOfferedRiderResult = pendingOfferedRiderId
    ? await admin.from("riders")
        .select("id, first_name, last_name")
        .eq("id", pendingOfferedRiderId)
        .maybeSingle<{ id: string; first_name: string; last_name: string }>()
    : { data: null, error: null };
  assertQuery(pendingOfferedRiderResult.error, "le coureur proposé en échange");

  return {
    isFreeAgent,
    canSignFreeAgent:
      isFreeAgent &&
      !listingResult.data &&
      !rosterIsFull &&
      !hasChangedTeamThisSeason,
    freeAgentSalary: isFreeAgent ? salary : null,
    freeAgentWeeklySalary: isFreeAgent ? calculateWeeklySalary(salary) : null,
    freeAgentBlockedReason: isFreeAgent
      ? listingResult.data
        ? "Ce coureur est encore engagé dans une enchère."
        : hasChangedTeamThisSeason
          ? "Ce coureur a déjà changé d’équipe cette saison et ne peut pas en rejoindre une nouvelle."
          : rosterIsFull
            ? `La capacité de recrutement de votre effectif (${currentRosterCapacity.baseLimit} places) est atteinte.`
            : null
      : null,
    rosterSize,
    rosterLimit: currentRosterCapacity.baseLimit,
    rosterYouthReserveSlots: currentRosterCapacity.youthReserveSlots,
    rosterIsFull,
    canRenew,
    renewalOptions,
    renewalSalary: ownsRider ? quotedRenewalSalary : null,
    contractEndSeasonYear,
    ownsRider,
    canListRider,
    listingBlockedReason,
    recommendedListingPrice: calculateDirectorListingRecommendedPrice(overall),
    currentSalary:
      ownsRider && activeContract
        ? toNumber(activeContract.salary_per_season)
        : null,
    activeListing: listingResult.data
      ? {
          id: listingResult.data.id,
          minimumBid: toNumber(listingResult.data.minimum_bid),
          closesAt: listingResult.data.closes_at,
          canCancel:
            ownsRider &&
            listingResult.data.listing_type === "director" &&
            listingResult.data.seller_team_id === context.teamSeason.team_id &&
            listingResult.data.season_id === context.season.id &&
            !listingResult.data.has_received_bid &&
            new Date(listingResult.data.opens_at).getTime() <= Date.now() &&
            new Date(listingResult.data.closes_at).getTime() > Date.now(),
          hasReceivedBid: listingResult.data.has_received_bid,
        }
      : null,
    canDismiss: Boolean(ownsRider && activeContract && !hasDeferredDeparture),
    dismissalCost: ownsRider ? toNumber(dismissalResult.data) : null,
    dismissalCurrency: context.teamSeason.currency,
    canMakeDirectOffer: canTargetRider &&
      (cashOfferBlockedReason === null || canMakeTradeOffer || canMakeDeferredCashOffer || canMakeDeferredTradeOffer),
    canMakeCashOffer: canTargetRider && cashOfferBlockedReason === null,
    canMakeTradeOffer,
    directOfferSalary: canTargetRider ? salary : null,
    directOfferBlockedReason: cashOfferBlockedReason,
    pendingDirectOfferAmount: pendingOfferResult.data
      ? toNumber(pendingOfferResult.data.offered_amount)
      : null,
    pendingDirectOfferId: pendingOfferResult.data?.id ?? null,
    pendingDirectOfferSeasonYear: pendingOfferResult.data?.effective_season?.game_year ?? null,
    scheduledDirectTransferSeasonYear: canTargetRider && nextSeasonContract?.team_id === context.teamSeason.team_id
      ? context.season.game_year + 1 : null,
    nextSeasonDirectOffer: canTargetRider && nextSeasonId ? {
      gameYear: context.season.game_year + 1,
      salaryPerSeason: renewalSalary,
      canMakeCashOffer: canMakeDeferredCashOffer,
      canMakeTradeOffer: canMakeDeferredTradeOffer,
      blockedReason: deferredBlockedReason ?? (nextRosterCapacity.availableGeneralSlots <= 0
        ? "Votre effectif de la saison suivante est complet : un échange doit libérer la place nécessaire."
        : availableBudget < 500 ? "Votre trésorerie disponible ne couvre pas l’offre minimale." : null),
    } : null,
    pendingOfferedRider: pendingOfferedRiderId ? {
      id: pendingOfferedRiderId,
      firstName: pendingOfferedRiderResult.data?.first_name ?? "Coureur",
      lastName: pendingOfferedRiderResult.data?.last_name ?? "indisponible",
      currentSalary: 0,
      salaryPerSeason: toNumber(pendingOfferResult.data?.offered_rider_salary_per_season),
    } : null,
    availableBudget,
    cashBalance: toNumber(context.teamSeason.cash_balance),
    currency: context.teamSeason.currency,
  };
}

export async function getCurrentTeamDirectTransferTradeCandidates(
  authUserId: string,
  timing: DirectTransferTiming = "immediate",
): Promise<DirectTransferTradeCandidate[]> {
  const admin = createSupabaseAdminClient();
  const context = await loadCurrentContext(admin, authUserId);
  if (!context) return [];
  const contractsResult = await admin.from("rider_contracts")
    .select("id, rider_id, team_id, start_season_id, end_season_id, salary_per_season, transfer_locked_season_id, status, acquisition_type")
    .eq("team_id", context.teamSeason.team_id)
    .in("status", ["active", "planned"])
    .limit(200)
    .returns<ContractRow[]>();
  assertQuery(contractsResult.error, "vos contrats échangeables");
  const seasonYears = timing === "next_season" ? await loadSeasonYears(admin) : null;
  const salarySeasonId = seasonYears
    ? [...seasonYears.entries()].find(([, year]) => year === context.season.game_year + 1)?.[0]
    : context.season.id;
  if (!salarySeasonId) return [];
  return loadDirectTransferTradeCandidates({
    admin,
    contracts: contractsResult.data ?? [],
    seasonId: context.season.id,
    timing,
    salarySeasonId,
  });
}

// Loaded only on explicit request from the composer, never on initial rendering.
// The RPC repeats every check under locks; these bounded batches are UX hints only.
async function loadDirectTransferTradeCandidates({
  admin,
  contracts,
  seasonId,
  timing,
  salarySeasonId,
}: {
  admin: ReturnType<typeof createSupabaseAdminClient>;
  contracts: ContractRow[];
  seasonId: string;
  timing: DirectTransferTiming;
  salarySeasonId: string;
}): Promise<DirectTransferTradeCandidate[]> {
  const candidates = contracts.filter((contract) =>
    contract.status === "active" &&
    (timing === "next_season" || contract.transfer_locked_season_id !== seasonId) &&
    !contracts.some((other) => other.rider_id === contract.rider_id &&
      other.status === "planned" && other.acquisition_type !== "renewal"),
  );
  const riderIds = [...new Set(candidates.map((contract) => contract.rider_id))];
  if (riderIds.length === 0) return [];
  const contractByRider = new Map(candidates.map((contract) => [contract.rider_id, contract]));
  const [ridersResult, listingsResult, offersResult, futureContractsResult, lockedIds, salaryQuotes] = await Promise.all([
    admin.from("riders")
      .select("id, first_name, last_name")
      .in("id", riderIds)
      .eq("status", "active")
      .limit(200)
      .returns<Array<{ id: string; first_name: string; last_name: string }>>(),
    admin.from("transfer_market_listings")
      .select("rider_id")
      .in("rider_id", riderIds)
      .eq("status", "open")
      .limit(200)
      .returns<Array<{ rider_id: string }>>(),
    admin.from("direct_transfer_offers")
      .select("rider_id, offered_rider_id")
      .eq("status", "pending")
      .or(`rider_id.in.(${riderIds.join(",")}),offered_rider_id.in.(${riderIds.join(",")})`)
      .limit(1000)
      .returns<Array<{ rider_id: string; offered_rider_id: string | null }>>(),
    admin.from("rider_contracts")
      .select("rider_id, team_id, acquisition_type")
      .in("rider_id", riderIds)
      .eq("status", "planned")
      .limit(1000)
      .returns<Array<Pick<ContractRow, "rider_id" | "team_id" | "acquisition_type">>>(),
    timing === "next_season" ? Promise.resolve(new Set<string>()) : loadSeasonTeamChangeLockedRiderIds(admin, riderIds, seasonId),
    loadRiderSalaryQuotes(admin, riderIds, salarySeasonId),
  ]);
  assertQuery(ridersResult.error, "vos coureurs échangeables");
  assertQuery(listingsResult.error, "leurs enchères");
  assertQuery(offersResult.error, "leurs offres en attente");
  assertQuery(futureContractsResult.error, "leurs engagements futurs");
  const unavailable = new Set([
    ...lockedIds,
    ...(listingsResult.data ?? []).map((listing) => listing.rider_id),
    ...(offersResult.data ?? []).flatMap((offer) =>
      offer.offered_rider_id ? [offer.rider_id, offer.offered_rider_id] : [offer.rider_id]),
    ...(futureContractsResult.data ?? []).filter((contract) =>
      contract.team_id !== contractByRider.get(contract.rider_id)?.team_id ||
      contract.acquisition_type !== "renewal",
    ).map((contract) => contract.rider_id),
  ]);
  return (ridersResult.data ?? []).flatMap((rider) => {
    const contract = contractByRider.get(rider.id);
    const salary = salaryQuotes.get(rider.id);
    if (!contract || salary === undefined || unavailable.has(rider.id)) return [];
    return [{
      id: rider.id,
      firstName: rider.first_name,
      lastName: rider.last_name,
      currentSalary: toNumber(contract.salary_per_season),
      salaryPerSeason: salary,
    }];
  }).sort((left, right) =>
    `${left.lastName} ${left.firstName}`.localeCompare(`${right.lastName} ${right.firstName}`, "fr"),
  );
}

async function ensureTodayDailyMarket(
  admin: ReturnType<typeof createSupabaseAdminClient>,
) {
  const now = new Date();
  if (getParisHour(now) < 9) return 0;

  const marketDate = formatParisDate(now);
  const { data: batch, error: batchError } = await admin
    .from("transfer_daily_batches")
    .select("id")
    .eq("market_date", marketDate)
    .maybeSingle<{ id: string }>();
  assertQuery(batchError, "la génération quotidienne");
  if (batch) return 0;

  const [countriesResult, profilesResult, nationalityWeights] =
    await Promise.all([
    admin
      .from("countries")
      .select("id, name, iso_alpha2, is_active")
      .eq("is_active", true)
      .returns<CountryRow[]>(),
    admin
      .from("country_rider_generation_profiles")
      .select("country_id, name_profile_code")
      .returns<GenerationProfileRow[]>(),
    loadFederationMarketNationalityWeights(admin),
  ]);
  assertQuery(countriesResult.error, "les pays de génération");
  assertQuery(profilesResult.error, "les profils de noms");
  const profileByCountry = new Map(
    (profilesResult.data ?? []).map((profile) => [
      profile.country_id,
      profile.name_profile_code,
    ]),
  );
  const candidates = (countriesResult.data ?? []).filter((country) => {
    const code = profileByCountry.get(country.id);
    return Boolean(code && hasRiderNameLibrary(code));
  });
  const featuredNationalDays = getFeaturedNationalDaysForMarketDate(marketDate);
  const nationalDayCountries = featuredNationalDays.flatMap((featured) => {
    const country = candidates.find(
      (candidate) => candidate.iso_alpha2 === featured.isoAlpha2,
    );
    if (!country) {
      console.error(
        `La sélection de fête nationale ${featured.isoAlpha2} ne dispose pas d’un profil de génération valide.`,
      );
      return [];
    }
    return [country];
  });
  const nationalDayCountryIds = new Set(
    nationalDayCountries.map((country) => country.id),
  );
  const regularCandidates = candidates.filter(
    (country) => !nationalDayCountryIds.has(country.id),
  );
  const selectedCountries = selectWeightedRandomDistinct({
    values: regularCandidates,
    count: DAILY_TRANSFER_RIDER_COUNT,
    getWeight: (country) => nationalityWeights.get(country.id) ?? 1,
    random: () => randomInt(0, 1_000_000) / 1_000_000,
  });
  const selectionsByProfile = new Map<string, CountryRow[]>();
  const contexts = await loadNameDrawContexts([...selectedCountries, ...nationalDayCountries], admin);
  for (const country of selectedCountries) {
    const code = profileByCountry.get(country.id)!;
    selectionsByProfile.set(code, [
      ...(selectionsByProfile.get(code) ?? []),
      country,
    ]);
  }
  const identities: Array<{
    country_id: string;
    first_name: string;
    last_name: string;
    is_national_day_bonus: boolean;
  }> = [];
  for (const [profileCode, countries] of selectionsByProfile) {
    const generated = generateRiderIdentities(profileCode, countries.length, countries.map(country => contexts.get(country.id)));
    generated.forEach((identity, index) =>
      identities.push({
        country_id: countries[index]!.id,
        first_name: identity.first_name,
        last_name: identity.last_name,
        is_national_day_bonus: false,
      }),
    );
  }
  shuffle(identities);

  for (const nationalDayCountry of nationalDayCountries) {
    const profileCode = profileByCountry.get(nationalDayCountry.id)!;
    const generated = generateRiderIdentities(
      profileCode,
      NATIONAL_DAY_BONUS_RIDER_COUNT,
      contexts.get(nationalDayCountry.id),
    );
    generated.forEach((identity) =>
      identities.push({
        country_id: nationalDayCountry.id,
        first_name: identity.first_name,
        last_name: identity.last_name,
        is_national_day_bonus: true,
      }),
    );
  }

  const { data, error } = await admin.rpc("create_daily_transfer_market", {
    p_market_date: marketDate,
    p_rider_identities: identities,
    p_force: false,
  });
  assertQuery(error, "les coureurs du marché quotidien");
  return Number(data ?? 0);
}

async function prepareCurrentTransferMarket(
  admin: ReturnType<typeof createSupabaseAdminClient>,
) {
  const startedAt = Date.now();
  const firstSettlementStartedAt = Date.now();
  const { data: firstSettled, error: marketSettlementError } = await admin.rpc(
    "settle_transfer_market",
  );
  assertQuery(marketSettlementError, "les enchères arrivées à échéance");
  const firstSettlementDurationMs = Date.now() - firstSettlementStartedAt;

  const dailyMarketStartedAt = Date.now();
  const generatedListings = await ensureTodayDailyMarket(admin);
  const dailyMarketDurationMs = Date.now() - dailyMarketStartedAt;

  let secondSettled = 0;
  let secondSettlementDurationMs = 0;
  if (generatedListings > 0) {
    const secondSettlementStartedAt = Date.now();
    const { data, error: secondSettlementError } = await admin.rpc(
      "settle_transfer_market",
    );
    assertQuery(secondSettlementError, "la clôture du marché quotidien");
    secondSettled = Number(data ?? 0);
    secondSettlementDurationMs = Date.now() - secondSettlementStartedAt;
  }

  return {
    settledListings: Number(firstSettled ?? 0) + secondSettled,
    generatedListings,
    firstSettlementDurationMs,
    dailyMarketDurationMs,
    secondSettlementDurationMs,
    durationMs: Date.now() - startedAt,
  };
}

export async function runTransferMarketMaintenance() {
  const admin = createSupabaseAdminClient();
  const specializationSettlement = await admin.rpc(
    "settle_due_infrastructure_specializations",
  );
  assertQuery(
    specializationSettlement.error,
    "l’activation des orientations d’infrastructure",
  );
  return {
    ...(await prepareCurrentTransferMarket(admin)),
    activatedSpecializations: Number(specializationSettlement.data ?? 0),
  };
}

async function loadCurrentContext(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  authUserId: string,
) {
  const { data: director, error: directorError } = await admin
    .from("sporting_directors")
    .select("id")
    .eq("auth_user_id", authUserId)
    .eq("status", "active")
    .maybeSingle<DirectorRow>();
  assertQuery(directorError, "le Directeur Sportif");
  if (!director) return null;
  const [
    { data: assignment, error: assignmentError },
    { data: season, error: seasonError },
  ] = await Promise.all([
    admin
      .from("team_manager_assignments")
      .select("team_id")
      .eq("sporting_director_id", director.id)
      .eq("role", "general_manager")
      .eq("status", "active")
      .maybeSingle<AssignmentRow>(),
    admin
      .from("seasons")
      .select("id, name, game_year, current_day_number")
      .eq("status", "active")
      .maybeSingle<SeasonRow>(),
  ]);
  assertQuery(assignmentError, "l’équipe du DS");
  assertQuery(seasonError, "la saison active");
  if (!assignment || !season) return null;
  const { data: teamSeason, error: teamSeasonError } = await admin
    .from("team_seasons")
    .select("id, team_id, display_name, cash_balance, currency")
    .eq("team_id", assignment.team_id)
    .eq("season_id", season.id)
    .maybeSingle<TeamSeasonRow>();
  assertQuery(teamSeasonError, "la saison de l’équipe");
  if (!teamSeason) return null;
  return { director, season, teamSeason };
}

async function loadMarketRiders(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  riderIds: string[],
  seasonId: string,
  countries: CountryRow[],
): Promise<LoadedMarketRider[]> {
  if (riderIds.length === 0) return [];
  const [ridersResult, ratingsResult] = await Promise.all([
    admin
      .from("riders")
      .select(
        "id, country_id, first_name, last_name, status, avatar_profile_key, avatar_seed, potential_steps, personality_key",
      )
      .in("id", riderIds)
      .returns<RiderRow[]>(),
    admin
      .from("rider_season_ratings")
      .select(
        "rider_id, age, mountain, hills, flat, time_trial, cobbles, sprint, acceleration, downhill, endurance, resistance, recovery, breakaway, prologue",
      )
      .eq("season_id", seasonId)
      .in("rider_id", riderIds)
      .returns<RatingRow[]>(),
  ]);
  assertQuery(ridersResult.error, "les coureurs du marché");
  assertQuery(ratingsResult.error, "leurs caractéristiques");
  const ratingByRider = new Map(
    (ratingsResult.data ?? []).map((rating) => [rating.rider_id, rating]),
  );
  const countryById = new Map(
    countries.map((country) => [country.id, country]),
  );

  return (ridersResult.data ?? []).flatMap((rider) => {
    const rating = ratingByRider.get(rider.id);
    const country = countryById.get(rider.country_id);
    if (!rating || !country) return [];
    const ratings = toRatings(rating);
    return [
      {
        id: rider.id,
        firstName: rider.first_name,
        lastName: rider.last_name,
        countryName: country.name,
        countryCode: country.iso_alpha2,
        avatarProfileKey: rider.avatar_profile_key,
        avatarSeed: rider.avatar_seed,
        age: rating.age,
        overall: calculateOverall(ratings),
        potentialSteps: rider.potential_steps,
        ratings,
        profileLabel: getRiderSportingProfile(ratings),
        personalityKey: parseRiderPersonalityKey(rider.personality_key),
      } satisfies LoadedMarketRider,
    ];
  });
}

async function loadTeamNames(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  teamIds: string[],
  seasonId: string,
) {
  if (teamIds.length === 0) return [];
  const { data, error } = await admin
    .from("team_seasons")
    .select("team_id, display_name")
    .eq("season_id", seasonId)
    .in("team_id", teamIds)
    .returns<Array<{ team_id: string; display_name: string }>>();
  assertQuery(error, "les équipes du marché");
  return (data ?? []).map((team) => ({
    id: team.team_id,
    name: team.display_name,
  }));
}

async function loadSeasonYears(
  admin: ReturnType<typeof createSupabaseAdminClient>,
) {
  const { data, error } = await admin
    .from("seasons")
    .select("id, game_year")
    .returns<Array<{ id: string; game_year: number }>>();
  assertQuery(error, "les saisons contractuelles");
  return new Map((data ?? []).map((season) => [season.id, season.game_year]));
}

async function loadRiderSalaryQuotes(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  riderIds: string[],
  seasonId: string | null,
) {
  if (!seasonId || riderIds.length === 0) return new Map<string, number>();

  const { data, error } = await admin
    .rpc("calculate_rider_season_salary_quotes", {
      p_rider_ids: riderIds,
      p_season_id: seasonId,
    })
    .returns<SalaryQuoteRow[]>();
  assertQuery(error, "les demandes salariales des coureurs");
  const quotes = Array.isArray(data) ? (data as SalaryQuoteRow[]) : [];

  return new Map(
    quotes.map((quote) => [
      quote.rider_id,
      toNumber(quote.salary_per_season),
    ]),
  );
}

async function loadSeasonTeamChangeLockedRiderIds(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  riderIds: string[],
  seasonId: string,
) {
  if (riderIds.length === 0) return new Set<string>();

  const { data, error } = await admin
    .from("rider_contracts")
    .select("rider_id")
    .eq("transfer_locked_season_id", seasonId)
    .in("status", ["active", "terminated", "completed"])
    .in("rider_id", riderIds)
    .returns<Array<{ rider_id: string }>>();
  assertQuery(error, "l’historique des transferts");

  return new Set((data ?? []).map((contract) => contract.rider_id));
}

function groupBids(bids: BidRow[]) {
  const groups = new Map<string, BidRow[]>();
  for (const bid of bids)
    groups.set(bid.listing_id, [...(groups.get(bid.listing_id) ?? []), bid]);
  for (const group of groups.values()) {
    group.sort(
      (left, right) =>
        toNumber(right.amount) - toNumber(left.amount) ||
        left.created_at.localeCompare(right.created_at),
    );
  }
  return groups;
}

function toTransferMarketRider({
  rider,
  seasonId,
  salaryPerSeason,
  dataRoomLevel,
  revealExactValues,
}: {
  rider: LoadedMarketRider;
  seasonId: string;
  salaryPerSeason: number;
  dataRoomLevel: number;
  revealExactValues: boolean;
}): TransferMarketRider {
  return {
    id: rider.id,
    firstName: rider.firstName,
    lastName: rider.lastName,
    overall: rider.overall,
    countryName: rider.countryName,
    countryCode: rider.countryCode,
    avatarProfileKey: rider.avatarProfileKey,
    avatarSeed: rider.avatarSeed,
    age: rider.age,
    profileLabel: rider.profileLabel,
    personalityKey: rider.personalityKey,
    salaryPerSeason,
    scoutingReport: revealExactValues
      ? createExactTransferScoutingReport({
          ratings: rider.ratings,
          potentialSteps: rider.potentialSteps,
        })
      : createStandardTransferScoutingReport({
          riderId: rider.id,
          seasonId,
          ratings: rider.ratings,
          potentialSteps: rider.potentialSteps,
          dataRoomLevel,
        }),
  };
}

function toRatings(row: Omit<RatingRow, "rider_id" | "age">): RiderRatings {
  return {
    mountain: row.mountain,
    hills: row.hills,
    flat: row.flat,
    timeTrial: row.time_trial,
    cobbles: row.cobbles,
    sprint: row.sprint,
    acceleration: row.acceleration,
    downhill: row.downhill,
    endurance: row.endurance,
    resistance: row.resistance,
    recovery: row.recovery,
    breakaway: row.breakaway,
    prologue: row.prologue,
  };
}

function calculateOverall(ratings: RiderRatings) {
  const values = Object.values(ratings);
  return (
    Math.round(
      (values.reduce((sum, value) => sum + value, 0) / values.length) * 10,
    ) / 10
  );
}

function calculateSalaryApproximation(overall: number) {
  return calculateRiderSeasonSalary({ overall });
}

function calculateDirectorListingRecommendedPrice(overall: number) {
  return Math.max(
    500,
    Math.round(((overall - 35) ** 2 * 110) / 500) * 500,
  );
}

function isTransferListingVisibleOnMarketDate(
  listing: ListingRow,
  marketDate: string,
) {
  if (listing.status === "open") return true;
  if (listing.listing_type === "daily") {
    return listing.market_date === marketDate;
  }

  const endedAt = listing.settled_at ?? listing.closes_at;
  return formatParisDate(new Date(endedAt)) === marketDate;
}

function compareTransferMarketListings(
  left: TransferMarketListing,
  right: TransferMarketListing,
) {
  const leftIsOpen = left.status === "open";
  const rightIsOpen = right.status === "open";

  if (leftIsOpen !== rightIsOpen) return leftIsOpen ? -1 : 1;

  const leftCloseTime = new Date(left.closesAt).getTime();
  const rightCloseTime = new Date(right.closesAt).getTime();
  const chronologicalDifference = leftIsOpen
    ? leftCloseTime - rightCloseTime
    : rightCloseTime - leftCloseTime;

  return chronologicalDifference || left.id.localeCompare(right.id);
}

function formatParisDate(date: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function shuffle<T>(values: T[]) {
  for (let index = values.length - 1; index > 0; index -= 1) {
    const selectedIndex = randomInt(0, index + 1);
    [values[index], values[selectedIndex]] = [
      values[selectedIndex]!,
      values[index]!,
    ];
  }
}

function toNumber(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function applyPercentageDiscount(value: number, percentage: number) {
  return Math.round(value * (1 - percentage / 100) * 100) / 100;
}

function assertQuery(
  error: { message: string } | null,
  resource: string,
): asserts error is null {
  if (error)
    throw new Error(`Impossible de charger ${resource} : ${error.message}`);
}
