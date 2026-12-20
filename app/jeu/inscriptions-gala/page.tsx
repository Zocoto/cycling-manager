import { redirect } from "next/navigation";
import { SEASON_SIX_GALA } from "@/lib/game/season-six-gala";

export default function CurrentGalaRedirect() {
  redirect(`${SEASON_SIX_GALA.route}#inscriptions-gala-s6`);
}
