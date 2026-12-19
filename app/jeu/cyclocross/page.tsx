import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CyclocrossPilot } from "@/components/game/cyclocross-pilot";
import { GameHeader } from "@/components/game/game-header";
import { canAccessCyclocross } from "@/lib/game/cyclocross-access";
import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CxError, getCxPilot } from "@/services/cyclocross";
import { loadCxKits } from "@/services/cyclocross-kits";
import { loadCxSkin } from "@/services/cyclocross-skin";
import { getGameHeaderData } from "@/services/game-header-data";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function CyclocrossPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await getAuthenticatedUser(supabase);
  if (error || !user || !canAccessCyclocross(user.id)) notFound();
  const [header, initial] = await Promise.all([
    getGameHeaderData(supabase, user.id),
    getCxPilot(user.id).catch((err: unknown) => {
      if (err instanceof CxError && err.status === 404) notFound();
      throw err;
    }),
  ]);

  const [kits, skins] = await Promise.all([loadCxKits(initial), loadCxSkin(initial)]);
  return (
    <main className="min-h-screen bg-[#f7f5ed] text-[#14382f]">
      <GameHeader simulatorEmail={user.email} displayName={header.displayName}
        sponsor={header.teamSponsorVisual} maxWidth="wide" />
      <CyclocrossPilot initial={{ ...initial, kits, skins }} />
    </main>
  );
}
