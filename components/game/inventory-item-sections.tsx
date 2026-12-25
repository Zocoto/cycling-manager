import type { ReactNode } from "react";
import type { InventoryCategory, TeamInventoryItem } from "@/lib/game/inventory";
import { groupOtherInventoryItems } from "@/lib/game/inventory-other";

const grid = "mt-5 grid gap-5 md:grid-cols-2 xl:grid-cols-3";

export function InventoryItemSections({ items, category, children }: {
  items: readonly TeamInventoryItem[];
  category: InventoryCategory | null;
  children: (item: TeamInventoryItem) => ReactNode;
}) {
  if (category !== "other") return <div className={grid}>{items.map(children)}</div>;

  const sections = groupOtherInventoryItems(items);
  const shortcuts = sections.length > 1;
  return (
    <>
      {shortcuts ? (
        <nav id="inventaire-effets" aria-label="Accès rapide par effet"
          className="mt-4 grid scroll-mt-28 grid-cols-2 gap-2 min-[520px]:grid-cols-3 md:flex md:flex-wrap">
          {sections.map(({ id, label }) => (
            <a key={id} href={`#divers-${id}`}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#176951]/25 bg-white px-2 py-1 text-center text-xs font-bold text-[#176951] hover:bg-[#0B302B] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 md:min-h-10 md:rounded-full md:px-2.5 md:text-[13px]">
              {label}
            </a>
          ))}
        </nav>
      ) : null}
      {sections.map(({ id, label, items: references }) => {
        const quantity = references.reduce((total, item) => total + item.quantity, 0);
        return (
          <section key={id} id={`divers-${id}`} aria-labelledby={`titre-divers-${id}`}
            className="mt-7 scroll-mt-28">
            <div className="flex items-center justify-between gap-2 border-b border-[#176951]/20 pb-2">
              <h3 id={`titre-divers-${id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xl font-black text-[#183F37]">
                {label}
                <span className="text-sm font-bold text-[#45675C]">
                  {quantity} {quantity === 1 ? "objet" : "objets"}
                </span>
              </h3>
              {shortcuts ? (
                <a href="#inventaire-effets" className="inline-flex min-h-10 shrink-0 items-center gap-1 text-xs font-bold text-[#176951] hover:underline">
                  <span aria-hidden="true">↑</span> Tous les effets
                </a>
              ) : null}
            </div>
            <div className={grid}>{references.map(children)}</div>
          </section>
        );
      })}
    </>
  );
}
