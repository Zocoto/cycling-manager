import { getDashboardNationsCupProgressState, type DashboardNationsCupProgressEvent } from "@/lib/game/dashboard-nations-cup";
import { getDashboardNationsCupProgress } from "@/services/dashboard-nations-cup";

const parisTime = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" });

export async function DashboardNationsCupProgress({ seasonId, seasonDay, nowIso }: {
  seasonId: string;
  seasonDay: number | null;
  nowIso: string;
}) {
  if (seasonDay !== null && seasonDay < 24) return <>J24 · Préparez vos sélections et découvrez les primes.</>;
  let events: DashboardNationsCupProgressEvent[] = [];
  try {
    events = await getDashboardNationsCupProgress(seasonId);
  } catch {
    // A transient competition query must never block the DS office.
  }
  const progress = getDashboardNationsCupProgressState(events, new Date(nowIso));
  if (progress.complete) return <>5/5 épreuves terminées · Découvrez le classement final.</>;
  if (progress.current) return <>{progress.finished}/5 épreuves terminées · {progress.current.name} en cours.</>;
  if (progress.next?.departureAt) return <>{progress.finished}/5 épreuves terminées · Prochaine : {progress.next.name} · {parisTime.format(new Date(progress.next.departureAt))}.</>;
  return <>Programme, classements et enjeux de votre nation.</>;
}
