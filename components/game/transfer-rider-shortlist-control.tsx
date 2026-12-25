"use client";

import { useFormStatus } from "react-dom";
import { setTransferRiderShortlistAction } from "@/app/jeu/transferts/actions";

export function TransferRiderShortlistControl({ riderId, riderName, saved, returnPath, compact = false, tone = "light" }: {
  riderId: string;
  riderName: string;
  saved: boolean;
  returnPath: string;
  compact?: boolean;
  tone?: "light" | "dark";
}) {
  return (
    <form action={setTransferRiderShortlistAction} className={tone === "dark" ? "min-w-0" : compact ? "shrink-0" : "mt-3"}>
      <input type="hidden" name="rider_id" value={riderId} />
      <input type="hidden" name="saved" value={saved ? "false" : "true"} />
      <input type="hidden" name="return_path" value={returnPath} />
      <ShortlistButton riderName={riderName} saved={saved} compact={compact} dark={tone === "dark"} />
    </form>
  );
}

function ShortlistButton({ riderName, saved, compact, dark }: { riderName: string; saved: boolean; compact: boolean; dark: boolean }) {
  const { pending } = useFormStatus();
  const label = pending ? (saved ? "Retrait…" : "Ajout…")
    : compact ? "Retirer" : saved ? "Dans ma shortlist · retirer" : "Ajouter à ma shortlist";
  const colors = dark
    ? saved
      ? "border-[#F2C94C]/50 bg-[#F2C94C]/15 text-[#FFE28A] hover:bg-[#F2C94C]/25"
      : "border-white/20 bg-white/10 text-white hover:bg-white/15"
    : saved
      ? "border-[#278B70]/30 bg-[#ECF8F1] text-[#176951] hover:bg-[#DDF3E7]"
      : "border-[#315B3E]/20 bg-white text-[#48665F] hover:bg-[#EEF5F1]";

  return (
    <button type="submit" disabled={pending} aria-busy={pending}
      className={`inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-black transition focus-visible:outline-none focus-visible:ring-2 disabled:cursor-wait disabled:opacity-60 ${compact ? "" : "w-full"} ${dark ? "min-h-10 focus-visible:ring-[#F2C94C]" : "min-h-11 focus-visible:ring-[#42B99A]"} ${colors}`}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.7" className="h-4 w-4 shrink-0">
        <path strokeLinecap="round" strokeLinejoin="round" d="m12 3 2.8 5.7 6.3.9-4.55 4.43 1.07 6.27L12 17.34l-5.62 2.96 1.07-6.27L2.9 9.6l6.3-.9L12 3Z" />
      </svg>
      <span aria-live="polite">{label}</span>
      <span className="sr-only">{compact ? " de la shortlist" : ""} : {riderName}</span>
    </button>
  );
}
