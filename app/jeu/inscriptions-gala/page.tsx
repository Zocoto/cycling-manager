import { redirect } from "next/navigation";
import { SEASON_FIVE_GALA } from "@/lib/game/season-five-gala";

export default function CurrentGalaRedirect() {
  redirect(`${SEASON_FIVE_GALA.route}?vue=programme#inscriptions-gala-s5`);
}
