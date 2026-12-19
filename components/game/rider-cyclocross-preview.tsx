import "server-only";

import Link from "@/components/ui/app-link";
import { canAccessCyclocross } from "@/lib/game/cyclocross-access";
import { cxRatings } from "@/lib/game/cyclocross-types";
import type { RiderRatings } from "@/lib/game/rider-profile";
import { getRequestLocale } from "@/lib/i18n/server";

export async function RiderCyclocrossPreview({ viewerAuthUserId, ratings }: {
  viewerAuthUserId: string;
  ratings: RiderRatings | null;
}) {
  // Use only the exact ratings already visible to this viewer. A scouting
  // report must never reveal even a derived value for a transfer target.
  if (!ratings || !canAccessCyclocross(viewerAuthUserId)) return null;

  const { ter, rel } = cxRatings(ratings);
  const english = (await getRequestLocale()) === "en";
  const skills = [
    { code: "TER", score: ter, label: "Terrain", detail: english ? "Mud and obstacles · 70% cobbles" : "Boue et obstacles · 70 % PAV" },
    { code: "REL", score: rel, label: english ? "Kick" : "Relance", detail: english ? "Out of corners" : "Sortie de virage" },
  ];

  return (
    <section aria-labelledby="cx-preview-heading" className="rounded-3xl border-2 border-dashed border-[#C78160] bg-[#FFF2E6] p-4 text-[#512911] sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="cx-preview-heading" className="flex flex-wrap items-center gap-2 text-xl font-black">
          Cyclocross
          <span className="rounded-full bg-[#8B391B] px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-white">
            {english ? "Private test" : "Test privé"}
          </span>
        </h2>
        <Link href="/jeu/cyclocross" className="inline-flex min-h-10 items-center gap-2 rounded-lg text-sm font-bold text-[#8B391B] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">
          {english ? "CX calendar" : "Calendrier CX"} <span aria-hidden="true">→</span>
        </Link>
      </div>
      <p className="mt-1 text-sm font-medium text-[#764331]">
        {english ? "These estimates use road ratings and apply only to cyclocross." : "Ces estimations utilisent les notes route et s’appliquent uniquement au cyclocross."}
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-2 sm:gap-3">
        {skills.map(({ code, score, label, detail }) => (
          <div key={code} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/80 p-3 sm:px-4">
            <dt>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-black">
                <span className="rounded-md bg-[#F8DCCB] px-1.5 py-0.5 text-xs tracking-wide text-[#7D2D13]">{code}</span>
                {label}
              </span>
              <span className="mt-1 block text-xs font-medium text-[#764331]">{detail}</span>
            </dt>
            <dd className="text-2xl font-black tabular-nums text-[#8B391B]">{score}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
