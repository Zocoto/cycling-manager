import Link from "@/components/ui/app-link";
import { canAccessCyclocross } from "@/lib/game/cyclocross-access";

export function DashboardCyclocrossShortcut({ userId }: { userId: string }) {
  if (!canAccessCyclocross(userId)) return null;

  return (
    <Link
      href="/jeu/cyclocross"
      prefetch={false}
      className="group relative inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#DFC3A8] bg-[#FFF5E7] pl-2.5 pr-3 text-xs font-extrabold text-[#784529] transition-colors max-[375px]:gap-1 max-[375px]:px-2 max-[375px]:text-[11px] after:absolute after:inset-x-0 after:-inset-y-1 hover:border-[#B77E52] hover:bg-[#FBE9D3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#784529]"
    >
      <svg aria-hidden="true" viewBox="0 0 32 24" className="h-5 w-7 max-[375px]:w-5" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="8" cy="16" r="5" />
        <circle cx="25" cy="13" r="5" />
        <path d="m8 16 4-9 5 7.5L8 16m4-9 9-1.5-4 9m8-1.5-5-11h4m-15 3 4-.7" />
        <path d="m2 23 14-2.5 4 .5 10-2M2 9l2 1m3-4 .5 1" stroke="#BC6C32" />
      </svg>
      Cyclo-cross
      <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5 max-[375px]:hidden transition-transform group-hover:translate-x-0.5"
        fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 8h11m-4-4 4 4-4 4" />
      </svg>
    </Link>
  );
}
