import Link from "@/components/ui/app-link";
import type { DevelopmentRaceResult } from "@/services/development-team";

export function DevelopmentResultRiderLink({
  result,
}: {
  result: Pick<DevelopmentRaceResult, "academyRiderId" | "riderName">;
}) {
  return result.academyRiderId ? (
    <Link
      href={`/jeu/centre-de-formation/development/${result.academyRiderId}`}
      className="hover:underline"
      data-i18n-skip
    >
      {result.riderName}
    </Link>
  ) : (
    result.riderName
  );
}
