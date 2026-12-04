"use client";

import { useId, useRef, useState } from "react";

import { useLocale } from "@/components/i18n/locale-provider";
import type { GameExportData } from "@/lib/game/game-export";

type GameExportMenuProps = ({ data: GameExportData; loadHref?: never } | { data?: never; loadHref: string }) & {
  printHref?: string;
};

const optionClass = "flex w-full rounded-md px-3 py-2 text-left text-sm font-medium text-[#214238] hover:bg-[#E9F2ED] focus-visible:outline-2 focus-visible:outline-[#278B70] disabled:opacity-50";

export function GameExportMenu({ data, loadHref, printHref }: GameExportMenuProps) {
  const { locale } = useLocale();
  const english = locale === "en";
  const details = useRef<HTMLDetailsElement>(null);
  const statusId = useId();
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function exportAs(format: "csv" | "xlsx" | "pdf") {
    if (running.current) return;
    const preview = format === "pdf" ? window.open("about:blank", "_blank") : null;
    if (format === "pdf" && !preview) {
      setError(english ? "Allow the print preview to open in your browser." : "Autorisez l’ouverture de l’aperçu d’impression dans votre navigateur.");
      return;
    }
    if (preview) preview.opener = null;
    running.current = true;
    setBusy(true);
    setError("");

    try {
      let payload = data;
      if (!payload && loadHref?.startsWith("/") && !loadHref.startsWith("//")) {
        const response = await fetch(loadHref, { cache: "no-store", mode: "same-origin" });
        if (!response.ok) throw new Error("Unavailable export");
        payload = await response.json() as GameExportData;
      }
      if (!payload?.sheets?.[0]?.columns?.length) throw new Error("Empty export structure");

      if (preview) {
        const { createGameExportPrintPage } = await import("@/lib/game/game-export-print");
        preview.document.open();
        preview.document.write(createGameExportPrintPage(payload, locale));
        preview.document.close();
        preview.document.querySelector(".print-button")?.addEventListener("click", () => preview.print());
        preview.focus();
      } else if (format !== "pdf") {
        const { createGameExportCsv, createGameExportWorkbook, saveGameExport } = await import("@/lib/game/game-export-files");
        const contents = format === "csv"
          ? createGameExportCsv(payload.sheets[0], locale)
          : new Uint8Array(createGameExportWorkbook(payload.sheets)).buffer;
        saveGameExport(contents, payload.filename, format);
      }
      if (details.current) {
        details.current.open = false;
        if (!preview) details.current.querySelector("summary")?.focus();
      }
    } catch {
      preview?.close();
      setError(english ? "The export could not be prepared. Please try again." : "L’export n’a pas pu être préparé. Réessayez.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <details ref={details} className="relative inline-block text-left" aria-busy={busy}
      onBlur={(event) => {
        if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget) && !running.current) {
          event.currentTarget.open = false;
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && event.currentTarget.open) {
          event.stopPropagation();
          event.currentTarget.open = false;
          event.currentTarget.querySelector("summary")?.focus();
        }
      }}>
      <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg border border-[#315B3E]/25 bg-white px-3 py-1.5 text-xs font-semibold text-[#214238] hover:bg-[#E9F2ED] focus-visible:outline-2 focus-visible:outline-[#278B70] [&::-webkit-details-marker]:hidden"
        aria-describedby={statusId}>
        <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4" />
        </svg>
        {english ? "Export" : "Exporter"}
      </summary>
      <div className="absolute right-0 z-30 mt-1 min-w-44 rounded-lg border border-[#315B3E]/20 bg-white p-1.5 shadow-lg">
        <button type="button" className={optionClass} disabled={busy} onClick={() => void exportAs("xlsx")}>Excel (.xlsx)</button>
        <button type="button" className={optionClass} disabled={busy} onClick={() => void exportAs("csv")}>CSV (.csv)</button>
        {printHref ? (
          <a className={optionClass} href={printHref} target="_blank" rel="noopener noreferrer" onClick={() => { if (details.current) details.current.open = false; }}>
            {english ? "PDF / Print" : "PDF / Imprimer"}
          </a>
        ) : (
          <button type="button" className={optionClass} disabled={busy} onClick={() => void exportAs("pdf")}>
            {english ? "PDF / Print" : "PDF / Imprimer"}
          </button>
        )}
        <span id={statusId} role="status" className={error ? "block px-3 py-2 text-xs text-[#8B2929]" : "sr-only"}>
          {error || (busy ? (english ? "Preparing export…" : "Préparation de l’export…") : "")}
        </span>
      </div>
    </details>
  );
}
