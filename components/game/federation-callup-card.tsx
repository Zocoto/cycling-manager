import Link from "@/components/ui/app-link";
import { answerFederationCallupAction, withdrawFederationCallupAction } from "@/app/jeu/selections-internationales/actions";
import { InternationalSelectionSubmitButton } from "@/components/game/international-selection-submit-button";
import {
  FEDERATION_CALLUP_AUTO_CONFIRM_NOTICE,
  FEDERATION_CALLUP_WITHDRAWAL_MORALE_COST,
  formatFederationSelectionDeadline,
  type FederationCallup,
} from "@/lib/game/federation-callups";

export function FederationCallupCard({ callup, raceEditionFilter }: {
  callup: FederationCallup;
  raceEditionFilter?: string | null;
}) {
  const canRespond = callup.response_status === "pending" && callup.can_respond;
  const autoConfirm = canRespond && callup.auto_confirm_on_deadline === true;
  const conflicts = [...callup.conflicting_race_names, ...(callup.conflicting_commitments ?? [])];
  const hasConflict = conflicts.length > 0;
  const canWithdraw = callup.response_status === "confirmed" && callup.can_withdraw;
  const withdrawn = callup.response_status === "withdrawn";
  const label = callup.response_status === "confirmed" ? "Participation confirmée"
    : withdrawn ? "Participation retirée"
    : callup.response_status === "declined" ? "Participation refusée"
    : callup.response_status === "ineligible" ? "Convocation devenue inéligible"
    : autoConfirm && !hasConflict ? "Réponse facultative"
    : canRespond ? "Réponse attendue" : "Délai de réponse dépassé";
  return (
    <article id={`convocation-${callup.member_id}`} className={`scroll-mt-24 rounded-[2rem] border border-[#315B3E]/15 bg-white shadow-sm ${canWithdraw ? "p-5" : "p-6 sm:p-8"}`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-black uppercase tracking-wider text-[#60756E]">Fédération · {callup.country_name}</p>
          <h2 className="mt-2 text-2xl font-black text-[#183F37]">{callup.rider_name}</h2>
          <p className="mt-2 font-bold text-[#315B3E]">{callup.competition_label}</p>
        </div>
        <span className={`rounded-full px-4 py-2 text-xs font-black ${withdrawn ? "bg-[#FFF1EF] text-[#9A3434]" : "bg-[#E8F7F1] text-[#176951]"}`}>{label}</span>
      </div>
      {callup.race_href ? <Link href={callup.race_href} className="mt-3 inline-block text-sm font-bold text-[#176951] underline underline-offset-4">Voir le profil et la startlist →</Link> : null}
      {canRespond ? (
        <>
          {hasConflict ? (
            <div className="mt-4 rounded-2xl border border-[#D4A82F]/35 bg-[#FFF7D9] px-4 py-3 text-sm font-bold leading-6 text-[#7A5B09]">
              <p>
                Conflit de calendrier : {conflicts.join(", ")}.
              </p>
              {!autoConfirm ? <p className="mt-1">
                Accepter la convocation désinscrira automatiquement le coureur {callup.conflicting_race_names.length > 1 ? "des courses en conflit" : "de la course en conflit"}. La compétition internationale sera prioritaire.
              </p> : null}
              {autoConfirm ? (
                <p className="mt-1">Sans réponse, si le conflit persiste à l’échéance, le coureur gardera ses engagements et ne rejoindra pas la sélection.</p>
              ) : null}
            </div>
          ) : null}
          <p className="mt-4 text-sm font-semibold leading-6 text-[#60756E]">
            Vous pouvez répondre dès maintenant, jusqu’au {formatFederationSelectionDeadline(callup.closes_at)} (heure de Paris).
            Après confirmation, le président ne pourra plus retirer ce coureur.
            {callup.rider_category === "professional"
              ? autoConfirm
                ? " Une confirmation manuelle donne la priorité à la sélection sur les courses et stages en conflit."
                : " La sélection est prioritaire sur tous les engagements et stages en conflit, y compris un tour verrouillé ou commencé."
              : " La participation sera inscrite dans la sélection nationale junior."}
          </p>
          {autoConfirm && !hasConflict ? (
            <p className="mt-2 text-sm font-bold text-[#176951]">{FEDERATION_CALLUP_AUTO_CONFIRM_NOTICE}</p>
          ) : null}
          <p className="mt-3 text-xs font-semibold leading-5 text-[#60756E]">Chaque convocation refusée retire 5 points de moral au coureur. Les refus de convocations distinctes se cumulent.</p>
          <div className="mt-5 flex flex-wrap gap-3">
            {(["confirm", "decline"] as const).map((decision) => (
              <form key={decision} action={answerFederationCallupAction}>
                <input type="hidden" name="memberId" value={callup.member_id} />
                <input type="hidden" name="audience" value={callup.rider_category} />
                <input type="hidden" name="decision" value={decision} />
                {raceEditionFilter ? <input type="hidden" name="epreuve" value={raceEditionFilter} /> : null}
                <InternationalSelectionSubmitButton variant={decision} pendingLabel="Enregistrement…">{decision === "confirm" ? "Confirmer la participation" : "Refuser"}</InternationalSelectionSubmitButton>
              </form>
            ))}
          </div>
        </>
      ) : canWithdraw ? (
        <>
          <p className="mt-3 text-sm font-semibold text-[#60756E]">
            {`Retrait possible jusqu’au ${formatFederationSelectionDeadline(callup.withdrawal_closes_at ?? null)} (heure de Paris).`}
          </p>
          <details className="mt-3">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center rounded-xl border border-[#B94848]/25 bg-white px-4 text-sm font-black text-[#9A3434] hover:bg-[#FFF1EF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B94848]">
              Retirer le coureur
            </summary>
            <form action={withdrawFederationCallupAction} className="mt-3 rounded-xl border border-[#B94848]/25 bg-[#FFF1EF] px-4 py-3">
              <input type="hidden" name="memberId" value={callup.member_id} />
              <input type="hidden" name="audience" value={callup.rider_category} />
              {raceEditionFilter ? <input type="hidden" name="epreuve" value={raceEditionFilter} /> : null}
              <p className="text-sm font-semibold leading-6 text-[#873527]">
                {`Ce retrait coûte ${FEDERATION_CALLUP_WITHDRAWAL_MORALE_COST} points de moral au coureur et libère sa place en sélection.`}
              </p>
              <p className="mt-1 text-sm font-semibold leading-6 text-[#873527]">
                Vous pourrez réinscrire le coureur aux courses de club dont les inscriptions sont encore ouvertes.
              </p>
              <div className="mt-3">
                <InternationalSelectionSubmitButton variant="decline" pendingLabel="Retrait en cours…">
                  Confirmer le retrait
                </InternationalSelectionSubmitButton>
              </div>
            </form>
          </details>
        </>
      ) : callup.response_status === "confirmed" ? (
        <p className="mt-4 text-sm font-semibold text-[#60756E]">La participation est enregistrée et verrouillée dans la liste du président.</p>
      ) : callup.response_status === "ineligible" ? (
        <p className="mt-4 text-sm font-semibold text-[#60756E]">Le coureur ne remplit plus les conditions de cette sélection. Aucune réponse n’est attendue.</p>
      ) : null}
    </article>
  );
}
