import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MouseEvent } from "react";
import { changeRosterOrder, ROSTER_SORT_KEYS } from "@/lib/game/roster-sort";
import {
  RosterSortProvider, RosterTableSection, SortedRosterExport, SortedRosterRows,
  type RosterSortRow,
} from "./roster-sort-controls";

const query = vi.hoisted(() => ({ value: "" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(query.value) }));
vi.mock("@/components/game/game-export-menu", () => ({
  GameExportMenu: ({ data }: { data: { sheets: { rows: string[][] }[] } }) =>
    <span>{data.sheets[0].rows.join(",")}</span>,
}));

const rows: RosterSortRow[] = ["A", "B", "C"].map((id, i) => ({
  id,
  values: Object.fromEntries(ROSTER_SORT_KEYS.map(key => [
    key, key === "rider" ? id : [50, 90, 90][i],
  ])) as RosterSortRow["values"],
}));

describe("roster sorting", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["", "ABC"], ["sort=morale", "BCA"], ["sort=form&direction=asc", "ABC"],
    ["sort=mountain", "BCA"], ["sort=rider&direction=desc", "CBA"],
  ])("shares %s between the rows, tutorial and export", (search, order) => {
    query.value = search;
    const markup = renderToStaticMarkup(
      <RosterSortProvider rows={rows} mobileView="fiches">
        <RosterTableSection>
          <SortedRosterRows>{rows.map(row => row.id)}</SortedRosterRows>
          <SortedRosterExport data={{
            title: "Test", filename: "test",
            sheets: [{ name: "test", columns: ["id"], rows: rows.map(row => [row.id]) }],
          }} />
        </RosterTableSection>
      </RosterSortProvider>,
    );
    expect(markup).toContain(`data-tutorial-route="/jeu/coureurs/${order[0]}"`);
    expect(markup).toContain(`>${order}<span>${order.split("").join(",")}</span>`);
  });

  it("uses native history on an ordinary click and leaves modified clicks alone", () => {
    const pushState = vi.fn();
    vi.stubGlobal("window", { history: { pushState } });
    const href = "/jeu/effectif?mobile=fiches&sort=morale&direction=asc";
    const event = { preventDefault: vi.fn(), button: 0, currentTarget: { href } };
    changeRosterOrder({ ...event, ctrlKey: true } as unknown as MouseEvent<HTMLAnchorElement>);
    expect(event.preventDefault).not.toHaveBeenCalled();
    changeRosterOrder(event as unknown as MouseEvent<HTMLAnchorElement>);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(pushState).toHaveBeenCalledExactlyOnceWith(null, "", href);
  });
});
