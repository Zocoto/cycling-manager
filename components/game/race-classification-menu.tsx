import type { KeyboardEvent } from "react";

export const RACE_CLASSIFICATIONS = {
  stage: { label: "Résultat de l’étape", shortLabel: "Étape", accent: "#79D2B9", swatch: "repeating-conic-gradient(#103C34 0% 25%, #D6EEE6 0% 50%) 50% / 10px 10px" },
  general: { label: "Classement général", shortLabel: "Général", accent: "#F2C94C", swatch: "linear-gradient(135deg,#FFE892,#EAB32B)" },
  sprint: { label: "Classement par points", shortLabel: "Points", accent: "#68D29D", swatch: "linear-gradient(135deg,#76DFA8,#21865A)" },
  mountain: { label: "Meilleur grimpeur", shortLabel: "Grimpeur", accent: "#F48D9D", swatch: "radial-gradient(circle,#BC3A53 2px,#FFF9F5 2.5px) 2px 2px / 8px 8px" },
  youth: { label: "Meilleur jeune", shortLabel: "Jeunes", accent: "#E4EDE6", swatch: "linear-gradient(135deg,#FFFDF5,#D2DED7)" },
  team: { label: "Classement par équipes", shortLabel: "Équipes", accent: "#B2C7E9", swatch: "repeating-linear-gradient(130deg,#213D57 0 5px,#93B1D7 5px 9px)" },
} as const;

export type RaceClassificationKey = keyof typeof RACE_CLASSIFICATIONS;

export function RaceClassificationMenu({ tabs, active, isStageRace, stageNumber, id, onSelect }: {
  tabs: readonly RaceClassificationKey[];
  active: RaceClassificationKey;
  isStageRace: boolean;
  stageNumber?: number;
  id: string;
  onSelect: (classification: RaceClassificationKey) => void;
}) {
  if (tabs.length < 2) return null;

  const primary = tabs.filter((tab) => tab === "stage" || tab === "general");
  const secondary = tabs.filter((tab) => tab !== "stage" && tab !== "general");

  function navigate(event: KeyboardEvent<HTMLButtonElement>, current: RaceClassificationKey) {
    const index = tabs.indexOf(current);
    const target = event.key === "Home" ? tabs[0]
      : event.key === "End" ? tabs.at(-1)
      : event.key === "ArrowLeft" ? tabs[(index - 1 + tabs.length) % tabs.length]
      : event.key === "ArrowRight" ? tabs[(index + 1) % tabs.length]
      : null;
    if (!target) return;
    event.preventDefault();
    onSelect(target);
    event.currentTarget.ownerDocument.getElementById(`${id}-${target}`)?.focus();
  }

  function renderTab(tab: RaceClassificationKey) {
    const classification = RACE_CLASSIFICATIONS[tab];
    const selected = tab === active;
    const label = tab === "stage" && !isStageRace ? "Classement" : classification.shortLabel;
    const compact = tab !== "stage" && tab !== "general";
    return (
      <button
        key={tab}
        id={`${id}-${tab}`}
        role="tab"
        type="button"
        tabIndex={selected ? 0 : -1}
        aria-selected={selected}
        aria-controls={`${id}-panel`}
        onClick={() => onSelect(tab)}
        onKeyDown={(event) => navigate(event, tab)}
        className={`relative flex min-h-11 min-w-0 items-center rounded-xl border text-left font-black transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#176951] @min-[34rem]:min-h-12 @min-[34rem]:flex-row @min-[34rem]:gap-2 @min-[34rem]:px-2.5 @min-[34rem]:py-2 @min-[34rem]:text-sm ${compact ? "flex-col justify-center gap-1 px-0.5 py-1.5 text-[10px] @min-[34rem]:justify-start" : "gap-2 px-2.5 py-2 text-xs"} ${selected
          ? "border-[#0B302B] bg-[#0B302B] text-white shadow-[0_5px_13px_rgba(11,48,43,.22)]"
          : "border-[#C9DBD3] bg-white text-[#173E35] hover:border-[#278B70] hover:bg-[#F0F7F2]"}`}
      >
        <span aria-hidden="true" className="shrink-0 drop-shadow-[0_1px_1px_rgba(7,26,23,.32)]">
          <span
            className={`relative block h-5 w-5 @min-[34rem]:h-6 @min-[34rem]:w-6 ${tab === "stage" ? "rounded border border-[#0B302B]/15" : ""}`}
            style={{
              background: classification.swatch,
              clipPath: tab === "stage" ? undefined : "polygon(34% 4%, 42% 13%, 58% 13%, 66% 4%, 86% 13%, 100% 38%, 84% 50%, 76% 41%, 76% 96%, 24% 96%, 24% 41%, 16% 50%, 0 38%, 14% 13%)",
            }}
          >
            {tab !== "stage" ? <span className="absolute inset-y-0 left-1/2 w-px bg-black/10" /> : null}
          </span>
        </span>
        <span className="max-w-full min-w-0 truncate">{label}</span>
        {tab === "stage" && isStageRace && stageNumber ? (
          <span aria-hidden="true" className={`ml-auto rounded-md px-1.5 py-0.5 text-[10px] tabular-nums ${selected ? "bg-white/15" : "bg-[#EAF5F0] text-[#315B3E]"}`}>{stageNumber}</span>
        ) : null}
      </button>
    );
  }

  return (
    <div
      role="tablist"
      aria-label="Classements de la course"
      className={`grid gap-2 border-b border-[#CFDED7] bg-[#EEF6F1] p-2.5 @min-[34rem]:px-5 @min-[34rem]:py-3 ${primary.length && secondary.length ? "@min-[54rem]:grid-cols-[1fr_2fr] @min-[54rem]:gap-4" : ""}`}
    >
      {primary.length > 0 ? (
        <div role="presentation" className={`grid gap-2 ${primary.length > 1 ? "grid-cols-2" : ""}`}>
          {primary.map(renderTab)}
        </div>
      ) : null}
      {secondary.length > 0 ? (
        <div role="presentation" className="grid auto-cols-fr grid-flow-col gap-1.5 @min-[34rem]:gap-2">
          {secondary.map(renderTab)}
        </div>
      ) : null}
    </div>
  );
}
