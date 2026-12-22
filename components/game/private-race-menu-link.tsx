import Link from "@/components/ui/app-link";
import type { PrivateRaceLink } from "@/lib/game/game-navigation";

/** The server only supplies the destination and its name to eligible accounts. */
export function PrivateRaceMenuLink({
  link,
  english,
  active,
  onNavigate,
}: {
  link: PrivateRaceLink;
  english: boolean;
  active: boolean;
  onNavigate: () => void;
}) {
  return (
    <Link
      href={link.href}
      prefetch={false}
      showPendingIndicator={false}
      onNavigate={onNavigate}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-11 items-center gap-2.5 rounded-lg px-2 py-1.5 text-[#FFCAAA] transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2C94C] ${active ? "bg-[#B26A37]/25" : ""}`}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6 shrink-0">
        <circle cx="6" cy="14" r="4" />
        <circle cx="18" cy="14" r="4" />
        <path d="m6 14 4-6 2 6H6m6 0 4-6h-6m8 6-3-9h3M8 5h3m-2 0 1 3M2 21l5-1 5 1 5-1 5 1" />
      </svg>
      <span className="min-w-0 flex-1 leading-4">
        <span className="block text-[13px] font-bold">{english ? link.en : link.fr}</span>
        <span className="block text-[11px] font-medium text-[#D6DFD2]">{english ? "Calendar & results" : "Calendrier & résultats"}</span>
      </span>
      <span aria-hidden="true" className="pr-1 text-lg">{active ? "✓" : "›"}</span>
    </Link>
  );
}
