"use client";

import { useEffect, useState } from "react";
import Link from "@/components/ui/app-link";
import {
  CYCLO_STICKERS_INVENTORY_CHANGED_EVENT,
  type CycloStickersInventoryChangedDetail,
} from "@/lib/game/cyclo-stickers-booster-sync";
import {
  cycloStickersObjectivesHref,
  cycloStickersWorkspaceHref,
  getCycloStickersActionCount,
  type CycloStickersLibraryEntry,
  type CycloStickersWorkspaceTab,
} from "@/lib/game/cyclo-stickers-library";
import { useCycloStickersPendingIncomingCount } from "./game-header-indicators-provider";
import styles from "./cyclo-stickers-workspace.module.css";

export function CycloStickersWorkspaceNavigation({ editions, tab, selectedEditionId, pendingIncomingCount }: {
  editions: readonly CycloStickersLibraryEntry[];
  tab: CycloStickersWorkspaceTab;
  selectedEditionId?: string;
  pendingIncomingCount: number;
}) {
  const [inventory, setInventory] = useState<Record<string, CycloStickersInventoryChangedDetail>>({});
  const incomingCount = useCycloStickersPendingIncomingCount(pendingIncomingCount);

  useEffect(() => {
    const updateInventory = (event: Event) => {
      const { detail } = event as CustomEvent<CycloStickersInventoryChangedDetail>;
      if (!detail?.editionId) return;
      setInventory((previous) => ({
        ...previous,
        [detail.editionId]: { ...previous[detail.editionId], ...detail },
      }));
    };

    window.addEventListener(CYCLO_STICKERS_INVENTORY_CHANGED_EVENT, updateInventory);
    return () => window.removeEventListener(CYCLO_STICKERS_INVENTORY_CHANGED_EVENT, updateInventory);
  }, []);

  const summaries = editions.map((edition) => ({ ...edition, ...inventory[edition.editionId] }));
  const unopened = summaries.reduce((count, edition) => count + (edition.unopenedBoosterCount ?? 0), 0);
  const ready = summaries.reduce((count, edition) => count + (edition.readyToPasteCount ?? 0), 0);
  const duplicates = summaries.reduce((count, edition) => count + (edition.tradableDuplicateCount ?? 0), 0);
  const rewards = summaries.reduce((count, edition) => count + (edition.achievementReadyCount ?? 0), 0);
  const inStickers = tab === "paste" || tab === "duplicates" || tab === "converter";
  const links = [
    { key: "library", label: "Albums", active: tab === "library" || tab === "album" },
    { key: "paste", label: "Vignettes", active: inStickers, count: ready },
    { key: "boosters", label: "Boosters", active: tab === "boosters", count: unopened },
    { key: "trades", label: "Échanges", active: tab === "trades", count: incomingCount },
    { key: "leaderboard", label: "Classement", active: tab === "leaderboard" },
  ] as const;
  const stickerLinks = [
    { key: "paste", label: "À coller", count: ready },
    { key: "duplicates", label: "Doubles", count: duplicates },
    { key: "converter", label: "Convertisseur" },
  ] as const;

  return (
    <header className={styles.workspace} data-sticker-workspace={tab}>
      <h1>Cyclo-Stickers</h1>
      {editions.length > 0 ? (
        <>
          <nav className={styles.primary} aria-label="Menu Cyclo-Stickers">
            {links.map(({ key, label, active, ...item }) => (
              <Link
                key={key}
                href={cycloStickersWorkspaceHref(key, undefined,
                  key === "trades" && incomingCount > 0 ? { tradeView: "inbox" } : undefined)}
                prefetch={false}
                scroll
                aria-current={active ? "page" : undefined}
              >
                {label}
                {"count" in item && typeof item.count === "number" && item.count > 0 ? <span className={styles.count}>{item.count}</span> : null}
              </Link>
            ))}
          </nav>
          {rewards > 0 || tab === "library" ? (
            <Link className={styles.objectivesLink} href={cycloStickersObjectivesHref(rewards > 0)} prefetch={false}>
              {rewards > 0 ? "Récompenses à récupérer" : "Succès Cyclo-Stickers"}
              {rewards > 0 ? <span className={styles.count}>{rewards}</span> : null}
            </Link>
          ) : null}
          {inStickers ? (
            <nav className={styles.secondary} aria-label="Gérer les vignettes">
              {stickerLinks.map(({ key, label, ...item }) => (
                <Link
                  key={key}
                  href={cycloStickersWorkspaceHref(key, key === "converter" ? selectedEditionId : undefined)}
                  prefetch={false}
                  scroll
                  aria-current={tab === key ? "page" : undefined}
                >
                  {label}
                  {"count" in item && typeof item.count === "number" && item.count > 0 ? <span className={styles.count}>{item.count}</span> : null}
                </Link>
              ))}
            </nav>
          ) : null}
          {selectedEditionId && tab !== "trades" ? (
            <nav className={styles.seasons} aria-label="Changer de saison">
              <span className={styles.seasonLabel}>Album</span>
              {summaries.map((edition) => {
                const count = getCycloStickersActionCount(edition, tab);
                return (
                  <Link
                    key={edition.editionId}
                    href={cycloStickersWorkspaceHref(tab, edition.editionId)}
                    prefetch={false}
                    scroll
                    aria-current={edition.editionId === selectedEditionId ? "page" : undefined}
                  >
                    S{edition.sourceSeason}
                    {count === undefined ? null : <span className={styles.count}>{count}</span>}
                  </Link>
                );
              })}
            </nav>
          ) : null}
        </>
      ) : null}
    </header>
  );
}
