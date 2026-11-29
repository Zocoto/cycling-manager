import { isAuthorizedCronRequest } from "@/lib/security/cron-authorization";
import { isNationsCupShowcasePhase } from "@/lib/game/nations-cup-schedule";
import { runNationsCupShowcase } from "@/services/nations-cup-showcase";

export const maxDuration = 300;

export async function GET(request: Request, { params }: { params: Promise<{ phase: string }> }) {
  if (!isAuthorizedCronRequest(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { phase } = await params;
  if (!isNationsCupShowcasePhase(phase)) return Response.json({ error: "Invalid Nations Cup phase" }, { status: 400 });
  const result = await runNationsCupShowcase(phase);
  console.info("nations_cup_showcase_cron", result);
  return Response.json(result);
}
