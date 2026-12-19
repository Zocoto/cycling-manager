import type { createSupabaseServerClient } from "@/lib/supabase/server";

const SHORTLIST_PAGE_SIZE = 24;

type ShortlistRequest =
  | { view: "search"; riderIds: string[] }
  | { view: "shortlist"; page: number };

type ShortlistEntry = {
  riderId: string;
  firstName: string;
  lastName: string;
};

type ShortlistResult = {
  savedRiderIds: string[];
  entries: ShortlistEntry[];
  page: number;
  pageSize: number;
  total: number;
  error: boolean;
};

export async function loadTransferRiderShortlist(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  directorId: string,
  request: ShortlistRequest,
): Promise<ShortlistResult> {
  const empty: ShortlistResult = {
    savedRiderIds: [],
    entries: [],
    page: 1,
    pageSize: SHORTLIST_PAGE_SIZE,
    total: 0,
    error: false,
  };

  if (request.view === "search") {
    if (request.riderIds.length === 0) return empty;

    const { data, error } = await supabase
      .from("rider_shortlist")
      .select("rider_id")
      .eq("sporting_director_id", directorId)
      .in("rider_id", request.riderIds);
    if (error) {
      console.error("transfer_rider_shortlist_status_failed", error.code);
      return { ...empty, error: true };
    }
    return { ...empty, savedRiderIds: data.map((entry) => entry.rider_id) };
  }

  const { data: shortlist, error } = await supabase
    .rpc("get_rider_shortlist_page", { p_page: request.page })
    .single<{ page: number; total_count: number; entries: ShortlistEntry[] }>();
  if (error) {
    console.error("transfer_rider_shortlist_page_failed", error.code);
    return { ...empty, error: true };
  }

  return {
    ...empty,
    page: shortlist.page,
    total: shortlist.total_count,
    entries: shortlist.entries,
  };
}
