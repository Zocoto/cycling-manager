import "server-only";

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
    <dl aria-label="Cyclocross" className="col-span-2 grid min-w-0 grid-cols-2 gap-2">
      {skills.map(({ code, score, label, detail }) => (
        <div
          key={code}
          data-rating-importance="cyclocross"
          title={`Cyclocross · ${label} · ${detail}`}
          className="flex min-w-0 items-center justify-between gap-1 rounded-lg border border-[#62371F] bg-[#784529] px-2.5 py-2 text-white shadow-sm sm:px-3"
        >
          <dt className="flex items-center gap-1.5 text-[11px] font-black">
            <span aria-hidden="true" className="rounded bg-[#FFE2BB]/15 px-1 text-[9px] text-[#FFE2BB]">CX</span>
            <span>{code}</span>
            <span className="sr-only">{label} · {detail}</span>
          </dt>
          <dd className="text-sm font-black tabular-nums">{score}</dd>
        </div>
      ))}
    </dl>
  );
}
