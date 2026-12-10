"use client";

import { useFormStatus } from "react-dom";

import { setYouthRiderPromotionDecisionAction } from "@/app/jeu/centre-de-formation/actions";

export function YouthPromotionDecisionForm({
  academyRiderId,
  skipped,
  preserveFinalYearFilter = false,
}: {
  academyRiderId: string;
  skipped: boolean;
  preserveFinalYearFilter?: boolean;
}) {
  const noticeId = `promotion-decision-${academyRiderId}`;

  return (
    <div className="mt-3 border-t border-[#315B3E]/10 pt-3">
      {skipped ? (
        <div id={noticeId} role="status" className="mb-2 rounded-lg bg-[#EEF3F1] px-3 py-2 text-[10px] leading-4 text-[#526B62]">
          <p className="font-black">Signature pro non prévue</p>
          <p className="mt-1 font-semibold">Le junior poursuit sa saison à l’école. Vous pouvez encore le faire signer.</p>
        </div>
      ) : null}
      <form action={setYouthRiderPromotionDecisionAction}>
        <input type="hidden" name="academyRiderId" value={academyRiderId} />
        <input type="hidden" name="skipPromotion" value={skipped ? "false" : "true"} />
        {preserveFinalYearFilter ? <input type="hidden" name="age" value="18" /> : null}
        <PromotionDecisionSubmitButton skipped={skipped} noticeId={skipped ? noticeId : undefined} />
      </form>
    </div>
  );
}

function PromotionDecisionSubmitButton({ skipped, noticeId }: { skipped: boolean; noticeId?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-describedby={noticeId}
      className="min-h-10 w-full rounded-lg border border-[#315B3E]/18 bg-white px-3 py-2 text-[10px] font-bold leading-4 text-[#526B62] transition hover:border-[#176951]/35 hover:bg-[#F1F7F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#278B70] disabled:cursor-wait disabled:opacity-60"
    >
      {pending ? "Enregistrement…" : skipped ? "Réactiver le rappel de signature" : "Ne pas signer en fin de saison"}
    </button>
  );
}
