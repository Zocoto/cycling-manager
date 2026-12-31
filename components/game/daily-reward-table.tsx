"use client";

import { useId, useRef, useState } from "react";

type Gift = {
  reward_key: string;
  name: string;
  effect_summary: string;
  importance: number;
  item_level: string | null;
};

type Schedule = {
  levels: { level: number; days: number[] }[];
  nextDay: number;
};

export function DailyRewardTableLink({ levels, nextDay }: Schedule) {
  const dialog = useRef<HTMLDialogElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [catalog, setCatalog] = useState<"idle" | "loading" | "error" | Gift[]>("idle");

  function showNextGift() {
    const body = content.current;
    const target = body?.querySelector("[data-next-level]");
    if (!body || !target) return;
    // Keep the dialog title, close button and underlying page in place.
    const headingHeight = body.querySelector("thead")?.getBoundingClientRect().height ?? 0;
    body.scrollTop += target.getBoundingClientRect().top - body.getBoundingClientRect().top - headingHeight;
  }

  async function loadCatalog() {
    if (catalog === "loading" || Array.isArray(catalog)) return;
    setCatalog("loading");
    try {
      // Same active pool as the draw, under the player's read-only catalog policy.
      // No personal offer, inventory or claim is requested when opening the table.
      const { createSupabaseBrowserClient } = await import("@/lib/supabase/client");
      const { data, error }: { data: Gift[] | null; error: unknown } = await createSupabaseBrowserClient()
        .from("daily_reward_catalog")
        .select("reward_key,name,effect_summary,importance,item_level:effect_payload->>level")
        .eq("is_active", true)
        .order("importance")
        .order("name")
        .limit(101)
        .abortSignal(AbortSignal.timeout(8000));
      if (error || !data || data.length > 100 || levels.some(({ level }) => !data.some(gift => gift.importance === level))) {
        setCatalog("error");
        return;
      }
      setCatalog(data);
    } catch {
      setCatalog("error");
    }
  }

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          dialog.current?.showModal();
          void loadCatalog();
        }}
        className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#F2C94C]/40 bg-white/5 px-3 text-sm font-bold text-[#FFE28A] transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFE28A]"
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="size-4">
          <rect x="2" y="3" width="16" height="14" rx="2" />
          <path d="M2 8h16M2 12.5h16M8 8v9" />
        </svg>
        Voir le tableau des gains
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}
        className="m-auto w-[calc(100%-1rem)] max-w-4xl overflow-clip rounded-3xl bg-white p-0 text-left text-[#183F37] shadow-2xl backdrop:bg-[#041411]/65 sm:w-[calc(100%-3rem)]"
      >
        <div className="flex max-h-[calc(100dvh-3rem)] flex-col sm:max-h-[85dvh]">
          <div className="flex shrink-0 items-center justify-between gap-3 bg-[#0B302B] px-4 py-4 text-white sm:px-6">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#9BE0BC]">Cadeaux quotidiens</p>
              <h2 id={titleId} className="text-xl font-black sm:text-2xl">Tableau des gains</h2>
            </div>
            <button type="button" aria-label="Fermer" onClick={() => dialog.current?.close()}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-white/10 text-2xl hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-[#FFE28A]">×</button>
          </div>
          <div ref={content} className="min-h-0 overflow-y-auto overscroll-contain" tabIndex={0} aria-labelledby={titleId}>
            {Array.isArray(catalog) ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
                  <p className="max-w-xl text-sm font-semibold leading-relaxed text-[#49665D]">
                    J7 correspond au 7ᵉ cadeau du cycle, même après une absence.
                    Vous gagnez un seul objet par jour. Dès le niveau 8, vous pouvez le choisir.
                  </p>
                  <button type="button" onClick={showNextGift}
                    className="min-h-10 rounded-xl border border-[#D6A600]/40 bg-[#FFF9DB] px-3 text-xs font-black text-[#715700] hover:bg-[#FFF0AA]">
                    Prochain cadeau · J{nextDay} ↓
                  </button>
                </div>
                <DailyRewardTable levels={levels} nextDay={nextDay} gifts={catalog} />
              </>
            ) : catalog === "error" ? (
              <div role="alert" className="p-6 text-center text-sm font-bold">
                <p>Le tableau des gains est temporairement indisponible.</p>
                <button type="button" onClick={loadCatalog} className="mt-3 min-h-10 rounded-xl bg-[#176951] px-4 text-white">Réessayer</button>
              </div>
            ) : <p role="status" className="p-6 text-center text-sm font-bold">Chargement des gains…</p>}
          </div>
        </div>
      </dialog>
    </>
  );
}

export function DailyRewardTable({ levels, nextDay, gifts }: Schedule & { gifts: Gift[] }) {
  return (
    <table className="w-full table-fixed border-separate border-spacing-0 text-left text-sm">
      <caption className="sr-only">Gains possibles par niveau et par jour du cycle</caption>
      <thead className="sticky top-0 z-10 bg-[#EAF5F0] text-xs font-black text-[#315B4A] max-sm:sr-only">
        <tr>
          <th scope="col" className="w-24 py-3 pl-6">Niveau</th>
          <th scope="col" className="w-40 p-3">Jours du cycle</th>
          <th scope="col" className="px-4 py-3">Gains possibles</th>
        </tr>
      </thead>
      <tbody className="max-sm:block">
        {levels.map(({ level, days }) => {
          const current = days.includes(nextDay);
          const items = gifts.filter(gift => gift.importance === level);
          const choices = level >= 8 ? Math.min(items.length, 3) : 1;
          return (
            <tr key={level} data-next-level={current || undefined}
              className={`align-top max-sm:grid max-sm:grid-cols-[auto_1fr] ${current ? "bg-[#FFF9DB]" : "even:bg-[#F6F9F7]"}`}>
              <th scope="row" className="border-t border-[#DFE9E4] pt-4 pl-4 sm:pl-6">
                <span className={`inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-1.5 font-black ${current ? "bg-[#F2C94C] text-[#403200]" : "bg-[#176951] text-white"}`}>
                  <span className="mr-1 sm:sr-only">Niv.</span>{level}
                </span>
              </th>
              <td className="border-t border-[#DFE9E4] px-3 pt-4">
                <div className="flex flex-wrap gap-1">
                  {days.map(day => (
                    <span key={day} aria-current={day === nextDay ? "step" : undefined}
                      className={`inline-grid h-8 min-w-10 place-items-center rounded-lg border px-1 text-xs font-bold tabular-nums ${day === nextDay
                        ? "border-[#D6A600] bg-[#F2C94C] text-[#403200]" : "border-[#D6E4DC] bg-white text-[#315B4A]"}`}>J{day}</span>
                  ))}
                </div>
                {choices > 1 && <p className="mt-2 text-xs font-bold text-[#176951]">1 parmi {choices} proposés</p>}
              </td>
              <td className="px-4 py-1 max-sm:col-span-2 sm:border-t sm:border-[#DFE9E4] sm:pr-6">
                <ul className="divide-y divide-[#315B3E]/10">
                  {items.map(gift => (
                    <li key={gift.reward_key} className="grid gap-x-3 py-2.5 leading-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                      <strong className="font-extrabold">
                        {gift.name}
                        {gift.item_level && Number(gift.item_level) !== level && (
                          <span className="ml-1 inline-block rounded-md bg-[#E1EFE8] px-1.5 text-[11px] font-bold text-[#176951]">Objet niv. {gift.item_level}</span>
                        )}
                      </strong>
                      <span className="text-[13px] font-medium text-[#49665D]">{gift.effect_summary}</span>
                    </li>
                  ))}
                </ul>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
