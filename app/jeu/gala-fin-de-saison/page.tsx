import { redirect } from "next/navigation";
import { getCurrentGala } from "@/lib/game/gala-calendar";

export const dynamic = "force-dynamic";

export default function CurrentGalaRedirect() {
  const gala = getCurrentGala(Date.now());
  redirect(gala?.route ?? "/jeu");
}
