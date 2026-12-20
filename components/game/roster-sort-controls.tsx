"use client";

import Link from "@/components/ui/app-link";
import { useSearchParams } from "next/navigation";
import { createContext, Fragment, useContext, useMemo, type ComponentProps, type ReactNode } from "react";
import { GameExportMenu } from "@/components/game/game-export-menu";
import { MobileRosterSummary } from "@/components/game/mobile-roster-summary";
import { MobileRosterViewSwitch } from "@/components/game/mobile-roster-view-switch";
import type { GameExportData } from "@/lib/game/game-export";
import type { RiderRatingImportance } from "@/lib/game/rider-profile";
import type { RosterMobileView } from "@/lib/game/roster-mobile-view";
import {
  changeRosterOrder, getNextRosterSortDirection, parseRosterSortDirection, parseRosterSortKey, sortRosterItems,
  type RosterSortKey, type RosterSortDirection, type RosterSortValue,
} from "@/lib/game/roster-sort";

export type RosterSortRow = { id: string; values: Record<RosterSortKey, RosterSortValue> };

const SortContext = createContext<{
  currentSortKey: RosterSortKey | null;
  currentDirection: RosterSortDirection;
  mobileView: RosterMobileView;
  indices: number[];
  ids: string[];
} | null>(null);

function useRosterOrder() {
  const order = useContext(SortContext);
  if (!order) throw new Error("La liste doit être dans RosterSortProvider.");
  return order;
}

// Keep the rendered rows on the server. Only a permutation of their indices
// changes, shared by both layouts and the downloadable sheet.
export function RosterSortProvider({ rows, mobileView, children }: {
  rows: RosterSortRow[];
  mobileView: RosterMobileView;
  children: ReactNode;
}) {
  const query = useSearchParams();
  const currentSortKey = parseRosterSortKey(query.get("sort") ?? undefined);
  const currentDirection = currentSortKey
    ? parseRosterSortDirection(query.get("direction") ?? undefined, currentSortKey)
    : "asc";
  const value = useMemo(() => {
    const indices = rows.map((_, index) => index);
    return {
      currentSortKey, currentDirection, mobileView, ids: rows.map(row => row.id),
      indices: currentSortKey ? sortRosterItems({
        items: indices,
        direction: currentDirection,
        getValue: (index) => rows[index].values[currentSortKey],
        getTieBreaker: (index) => String(rows[index].values.rider),
      }) : indices,
    };
  }, [rows, mobileView, currentSortKey, currentDirection]);
  return <SortContext.Provider value={value}>{children}</SortContext.Provider>;
}

export function RosterTableSection({ children }: { children: ReactNode }) {
  const { indices, ids } = useRosterOrder();
  const firstId = ids[indices[0]];
  return (
    <section
      className="mt-4 overflow-hidden rounded-2xl border border-[#315B3E]/20 bg-white/95 shadow-[0_22px_55px_rgba(19,60,46,0.12)]"
      data-tutorial-id="roster-rating-table"
      data-tutorial-route={firstId ? `/jeu/coureurs/${firstId}` : undefined}
    >
      {children}
    </section>
  );
}

export function SortedRosterRows({ children }: { children: ReactNode[] }) {
  const { indices, ids } = useRosterOrder();
  return indices.map(index => <Fragment key={ids[index]}>{children[index]}</Fragment>);
}

export function SortedRosterExport({ data }: { data: GameExportData }) {
  const { indices } = useRosterOrder();
  return <GameExportMenu data={{
    ...data, sheets: data.sheets.map(sheet => ({ ...sheet, rows: indices.map(index => sheet.rows[index]) })),
  }} />;
}

export function RosterMobileSwitch() {
  const { currentSortKey, currentDirection, mobileView } = useRosterOrder();
  return <MobileRosterViewSwitch activeView={mobileView} currentSortKey={currentSortKey} currentDirection={currentDirection} />;
}

export function SortedMobileRosterSummary(props: Omit<ComponentProps<typeof MobileRosterSummary>, "currentSortKey" | "currentDirection">) {
  const { currentSortKey, currentDirection, indices } = useRosterOrder();
  return <MobileRosterSummary {...props} riders={indices.map(index => props.riders[index])} currentSortKey={currentSortKey} currentDirection={currentDirection} />;
}

export function SortableTableHeader({
  sortKey,
  label,
  fullLabel,
  align = "center",
  className,
  linkClassName,
  importance,
}: {
  sortKey: RosterSortKey;
  label: string;
  fullLabel: string;
  align?: "left" | "center" | "right";
  className?: string;
  linkClassName?: string;
  importance?: RiderRatingImportance;
}) {
  const { currentSortKey, currentDirection, mobileView } = useRosterOrder();
  const isActive = currentSortKey === sortKey;
  const nextDirection = getNextRosterSortDirection({
    sortKey,
    currentSortKey,
    currentDirection,
  });
  const nextDirectionLabel =
    nextDirection === "asc" ? "croissant" : "décroissant";
  const alignmentClass =
    align === "left"
      ? "justify-start text-left"
      : align === "right"
        ? "justify-end text-right"
        : "justify-center text-center";

  return (
    <th
      scope="col"
      aria-sort={
        isActive
          ? currentDirection === "asc"
            ? "ascending"
            : "descending"
          : undefined
      }
      className={[
        "sticky top-0 z-20 p-0 text-xs font-extrabold uppercase tracking-wider",
        isActive
          ? "bg-[#E1F0EA] text-[#176951]"
          : importance === "primary"
            ? "bg-[#EAF4EF] text-[#234E45]"
            : importance === "secondary"
              ? "bg-[#F7F9F8] text-[#82928F]"
              : "bg-[#F3F8F6] text-[#48665F]",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <Link
        href={{
          pathname: "/jeu/effectif",
          query: {
            vue: "statistiques",
            mobile: mobileView,
            sort: sortKey,
            direction: nextDirection,
          },
        }}
        onClick={changeRosterOrder}
        scroll={false}
        title={`Trier par ${fullLabel} (${nextDirectionLabel})`}
        aria-label={`Trier par ${fullLabel}, ordre ${nextDirectionLabel}`}
        className={[
          "flex w-full items-center gap-1.5 px-3 py-4 transition hover:bg-[#DCEBE5] hover:text-[#0F5944] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#278B70]",
          alignmentClass,
          linkClassName,
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <span>{label}</span>
        <span
          aria-hidden="true"
          className={[
            "text-[0.7rem] leading-none",
            isActive ? "text-[#176951]" : "text-[#91A69F]",
          ].join(" ")}
        >
          {isActive ? (currentDirection === "asc" ? "↑" : "↓") : "↕"}
        </span>
      </Link>
    </th>
  );
}

export function SortableHealthTableHeader() {
  const { currentSortKey, currentDirection, mobileView } = useRosterOrder();
  const isHealthSort = currentSortKey === "form" || currentSortKey === "morale";

  return (
    <th
      scope="col"
      aria-sort={
        isHealthSort
          ? currentDirection === "asc" ? "ascending" : "descending"
          : undefined
      }
      className={`sticky top-0 z-20 min-w-28 p-0 text-center text-xs font-extrabold uppercase tracking-wider ${
        isHealthSort
          ? "bg-[#E1F0EA] text-[#176951]"
          : "bg-[#F3F8F6] text-[#48665F]"
      }`}
    >
      <span className="block px-2 pt-2">Santé</span>
      <div className="flex items-center justify-center">
        {([
          { key: "form", label: "Forme" },
          { key: "morale", label: "Moral" },
        ] as const).map(({ key, label }) => {
          const isActive = currentSortKey === key;
          const nextDirection = getNextRosterSortDirection({
            sortKey: key,
            currentSortKey,
            currentDirection,
          });

          return (
            <Link
              key={key}
              href={{
                pathname: "/jeu/effectif",
                query: { vue: "statistiques", mobile: mobileView, sort: key, direction: nextDirection },
              }}
              onClick={changeRosterOrder}
              scroll={false}
              aria-label={`Trier par ${label.toLocaleLowerCase("fr")}, ordre ${nextDirection === "asc" ? "croissant" : "décroissant"}`}
              className={`flex items-center gap-1 px-1.5 py-2 text-[10px] tracking-normal transition hover:bg-[#DCEBE5] hover:text-[#0F5944] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#278B70] ${isActive ? "text-[#176951] underline underline-offset-2" : "text-[#48665F]"}`}
            >
              {label}
              <span aria-hidden="true" className={isActive ? "text-[#176951]" : "text-[#91A69F]"}>
                {isActive ? (currentDirection === "asc" ? "↑" : "↓") : "↕"}
              </span>
            </Link>
          );
        })}
      </div>
    </th>
  );
}

export function MobileRosterSortMenu({ ratingColumns }: {
  ratingColumns: { key: RosterSortKey; label: string; fullLabel: string }[];
}) {
  const { mobileView, currentSortKey, currentDirection } = useRosterOrder();
  const sortOptions: Array<{
    key: RosterSortKey;
    label: string;
    fullLabel: string;
  }> = [
    { key: "rider", label: "Nom", fullLabel: "nom du coureur" },
    { key: "age", label: "\u00c2ge", fullLabel: "\u00e2ge" },
    { key: "profile", label: "Profil", fullLabel: "profil" },
    {
      key: "squad_status",
      label: "Statut effectif",
      fullLabel: "statut dans l’effectif",
    },
    { key: "potential", label: "Potentiel", fullLabel: "potentiel" },
    {
      key: "form",
      label: "Santé (forme)",
      fullLabel: "santé du coureur, triée par forme physique",
    },
    { key: "morale", label: "Moral", fullLabel: "moral" },
    ...ratingColumns.map((column) => ({
      key: column.key,
      label: column.label,
      fullLabel: column.fullLabel,
    })),
    { key: "average", label: "Moyenne", fullLabel: "moyenne" },
  ];
  const activeOption = sortOptions.find(
    (option) => option.key === currentSortKey,
  );

  return (
    <details className="border-b border-[#315B3E]/12 bg-[#F3F8F6] px-4 py-3">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg text-sm font-black text-[#183F37] marker:hidden">
        <span>Trier l&apos;effectif</span>
        <span className="rounded-full bg-white px-3 py-1 text-[11px] text-[#176951] shadow-sm">
          {activeOption?.label ?? "Par d\u00e9faut"}
          {activeOption
            ? currentDirection === "asc"
              ? "  \u2191"
              : "  \u2193"
            : ""}
        </span>
      </summary>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {sortOptions.map((option) => {
          const isActive = option.key === currentSortKey;
          const nextDirection = getNextRosterSortDirection({
            sortKey: option.key,
            currentSortKey,
            currentDirection,
          });

          return (
            <Link
              key={option.key}
              href={{
                pathname: "/jeu/effectif",
                query: {
                  vue: "statistiques",
                  mobile: mobileView,
                  sort: option.key,
                  direction: nextDirection,
                },
              }}
              onClick={changeRosterOrder}
              scroll={false}
              aria-current={isActive ? "page" : undefined}
              aria-label={`Trier par ${option.fullLabel}`}
              className={[
                "flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-extrabold transition",
                isActive
                  ? "border-[#278B70] bg-[#D7EEE8] text-[#0F5944]"
                  : "border-[#315B3E]/12 bg-white text-[#48665F] hover:border-[#278B70]/40 hover:bg-[#EAF5F3]",
              ].join(" ")}
            >
              <span>{option.label}</span>
              <span aria-hidden="true">
                {isActive
                  ? currentDirection === "asc"
                    ? "\u2191"
                    : "\u2193"
                  : "\u2195"}
              </span>
            </Link>
          );
        })}
      </div>
    </details>
  );
}
