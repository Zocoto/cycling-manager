import "server-only";

import type {
  FanClubInventoryItem,
  FanClubInternationalTrip,
  FanClubManagementState,
  FanClubShopSale,
  FanClubTripAllocation,
  FanClubWholesalePrice,
} from "@/lib/game/fan-club-management";
import { isFanClubCollectorProductId } from "@/lib/game/fan-club-pilot";
import type { ClubShopSpecialization } from "@/lib/game/club-shop-specialization";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

type FleetRow = { model_code: string; quantity: number };
type TripRow = {
  id: string;
  race_edition_id: string;
  model_code: string;
  car_count: number;
  trip_cost: number | string;
  created_at: string;
};
type InternationalTripRow = {
  id: string | null;
  edition_id: string;
  is_junior: boolean;
  edition_name: string;
  day_number: number | null;
  distance_km: number | string | null;
  edition_status: string;
  model_code: string | null;
  car_count: number | null;
  mobilized_supporters: number | null;
  trip_cost: number | string | null;
};
type InventoryRow = {
  product_code: string;
  quantity: number;
  average_unit_cost: number | string;
  sale_price: number | string;
};
type SaleRow = {
  id: string;
  season_id: string;
  day_number: number;
  product_code: string;
  units_sold: number;
  unit_price: number | string;
  revenue: number | string;
  demand_factor: number | string;
};
type EditionRow = { id: string; display_name: string; status: string };
type SeasonRow = { id: string; name: string };
type WholesalePriceRow = {
  product_code: string;
  day_number: number;
  unit_cost: number | string;
  unit_cost_before_director: number | string;
  director_discount_pct: number | string;
  is_forecast: boolean;
};
type CollectorProductRow = { product_code: string };

// The server prices each unit exactly as at checkout. Keep forecasts out of
// the history: its last entry determines today's price, trend and order total.
export function mapFanClubWholesaleMarket(
  rows: readonly WholesalePriceRow[],
  collectorIds: readonly string[],
) {
  const wholesaleMarket: FanClubWholesalePrice[] = [];
  const wholesaleForecast: FanClubWholesalePrice[] = [];
  const discount = Number(rows[0]?.director_discount_pct ?? 0);
  for (const row of rows) {
    if (row.is_forecast && !(discount > 0)) continue;
    const target = row.is_forecast ? wholesaleForecast : wholesaleMarket;
    const quote: FanClubWholesalePrice = {
      productId: row.product_code,
      dayNumber: row.day_number,
      unitCost: Number(row.unit_cost),
      ...(discount > 0 ? { unitCostBeforeDirector: Number(row.unit_cost_before_director) } : {}),
    };
    target.push(quote);
    if (quote.productId === "team-jersey") {
      for (const productId of collectorIds) target.push({ ...quote, productId });
    }
  }
  return { wholesaleMarket, wholesaleForecast, financialDirectorWholesaleDiscountPercentage: discount };
}

export async function getFanClubManagementState({
  supabase,
  teamId,
  shopSpecialization,
}: {
  supabase: ServerClient;
  teamId: string;
  shopSpecialization: ClubShopSpecialization | null;
}): Promise<FanClubManagementState> {
  const admin = createSupabaseAdminClient();

  const [
    fleetResult,
    tripsResult,
    inventoryResult,
    salesResult,
    wholesaleMarketResult,
    collectorProductsResult,
    restockResult,
    financialDirectorSalesBonusResult,
  ] =
    await Promise.all([
      supabase
        .from("fan_club_fleet")
        .select("model_code, quantity")
        .eq("team_id", teamId)
        .returns<FleetRow[]>(),
      supabase
        .from("fan_club_trip_allocations")
        .select(
          "id, race_edition_id, model_code, car_count, trip_cost, created_at",
        )
        .eq("team_id", teamId)
        .order("created_at", { ascending: false })
        .limit(30)
        .returns<TripRow[]>(),
      supabase
        .from("fan_club_shop_inventory")
        .select("product_code, quantity, average_unit_cost, sale_price")
        .eq("team_id", teamId)
        .returns<InventoryRow[]>(),
      supabase
        .from("fan_club_shop_sales")
        .select(
          "id, season_id, day_number, product_code, units_sold, unit_price, revenue, demand_factor",
        )
        .eq("team_id", teamId)
        .order("created_at", { ascending: false })
        .limit(20)
        .returns<SaleRow[]>(),
      supabase.rpc("get_current_team_fan_club_wholesale_market"),
      supabase.rpc("get_current_team_fan_club_collector_products"),
      supabase.from("fan_club_shop_restock_settings")
        .select("enabled, allow_negative_projection, minimum_stocks")
        .eq("team_id", teamId).maybeSingle(),
      supabase.rpc("get_current_team_fan_club_finance_sales_bonus"),
    ]);

  assertQuery(fleetResult.error, "le parc de cars du Fan Club");
  assertQuery(restockResult.error, "le réapprovisionnement de la boutique");
  assertQuery(tripsResult.error, "les déplacements du Fan Club");
  assertQuery(inventoryResult.error, "le stock du Fan Club");
  assertQuery(salesResult.error, "les ventes du Fan Club");
  assertQuery(
    wholesaleMarketResult.error,
    "le cours des matières premières du Fan Club",
  );
  assertQuery(
    collectorProductsResult.error,
    "les maillots collectors du Fan Club",
  );
  assertQuery(
    financialDirectorSalesBonusResult.error,
    "le bonus de ventes du Directeur financier",
  );

  const tripRows = tripsResult.data ?? [];
  const saleRows = salesResult.data ?? [];
  const wholesaleMarketRows = Array.isArray(wholesaleMarketResult.data)
    ? (wholesaleMarketResult.data as unknown as WholesalePriceRow[])
    : [];
  const eligibleCollectorProductIds = Array.isArray(collectorProductsResult.data)
    ? [
        ...new Set(
          (collectorProductsResult.data as unknown as CollectorProductRow[])
            .map((row) => row.product_code)
            .filter(isFanClubCollectorProductId),
        ),
      ]
    : [];
  const editionIds = [...new Set(tripRows.map((row) => row.race_edition_id))];
  const seasonIds = [...new Set(saleRows.map((row) => row.season_id))];
  const [editionsResult, seasonsResult] = await Promise.all([
    editionIds.length > 0
      ? admin
          .from("race_editions")
          .select("id, display_name, status")
          .in("id", editionIds)
          .returns<EditionRow[]>()
      : Promise.resolve({ data: [] as EditionRow[], error: null }),
    seasonIds.length > 0
      ? admin
          .from("seasons")
          .select("id, name")
          .in("id", seasonIds)
          .returns<SeasonRow[]>()
      : Promise.resolve({ data: [] as SeasonRow[], error: null }),
  ]);
  assertQuery(editionsResult.error, "les courses des déplacements");
  assertQuery(seasonsResult.error, "les saisons des ventes");

  const editionById = new Map(
    (editionsResult.data ?? []).map((row) => [row.id, row]),
  );
  const seasonNameById = new Map(
    (seasonsResult.data ?? []).map((row) => [row.id, row.name]),
  );

  return {
    autoRestock: {
      enabled: restockResult.data?.enabled ?? false,
      allowNegativeProjection: restockResult.data?.allow_negative_projection ?? false,
      minimumStocks: restockResult.data?.minimum_stocks ?? {},
    },
    shopSpecialization,
    financialDirectorSalesBonusPercentage: Number(financialDirectorSalesBonusResult.data ?? 0),
    fleet: Object.fromEntries(
      (fleetResult.data ?? []).map((row) => [row.model_code, row.quantity]),
    ),
    trips: tripRows.map<FanClubTripAllocation>((row) => {
      const edition = editionById.get(row.race_edition_id);
      return {
        id: row.id,
        raceId: row.race_edition_id,
        raceName: edition?.display_name ?? "Course",
        raceStatus: edition?.status ?? "planned",
        modelId: row.model_code,
        carCount: row.car_count,
        tripCost: Number(row.trip_cost),
        createdAt: row.created_at,
      };
    }),
    inventory: (inventoryResult.data ?? []).map<FanClubInventoryItem>(
      (row) => ({
        productId: row.product_code,
        quantity: row.quantity,
        averageUnitCost: Number(row.average_unit_cost),
        salePrice: Number(row.sale_price),
      }),
    ),
    recentSales: saleRows.map<FanClubShopSale>((row) => ({
      id: row.id,
      productId: row.product_code,
      seasonName: seasonNameById.get(row.season_id) ?? "Saison",
      dayNumber: row.day_number,
      unitsSold: row.units_sold,
      unitPrice: Number(row.unit_price),
      revenue: Number(row.revenue),
      demandFactor: Number(row.demand_factor),
    })),
    ...mapFanClubWholesaleMarket(wholesaleMarketRows, eligibleCollectorProductIds),
    eligibleCollectorProductIds,
  };
}

export async function getFanClubInternationalTrips(supabase: ServerClient): Promise<FanClubInternationalTrip[] | undefined> {
  const { data, error } = await supabase.rpc("get_current_team_international_fan_club_trips");
  if (error) {
    console.error("Impossible de charger les déplacements internationaux du Fan Club", error);
    return undefined;
  }
  return Array.isArray(data) ? (data as unknown as InternationalTripRow[]).map(mapInternationalTrip) : [];
}

function mapInternationalTrip(row: InternationalTripRow): FanClubInternationalTrip {
  const edition = {
    editionId: row.edition_id,
    name: row.edition_name,
    kind: row.is_junior ? "junior" as const : "professional" as const,
  };
  if (row.id === null) {
    return { ...edition, status: "available", dayNumber: Number(row.day_number), distanceKm: Number(row.distance_km) };
  }
  return {
    ...edition,
    id: row.id,
    status: row.edition_status === "completed" || row.edition_status === "cancelled" ? row.edition_status : "confirmed",
    modelId: row.model_code ?? "",
    carCount: Number(row.car_count),
    mobilizedSupporters: Number(row.mobilized_supporters),
    tripCost: Number(row.trip_cost),
  };
}

function assertQuery(
  error: { message: string } | null,
  label: string,
): asserts error is null {
  if (error) {
    throw new Error(`Impossible de charger ${label} : ${error.message}`);
  }
}
