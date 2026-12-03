import Link from "@/components/ui/app-link";
import { cancelDirectTransferOfferAction } from "@/app/jeu/transferts/actions";
import type { DirectTransferOffer } from "@/services/transfer-market";
import { TransferSubmitButton } from "./transfer-submit-button";

export function SentDirectTransferOffers({ offers, teamId, returnPath }: {
  offers: DirectTransferOffer[];
  teamId: string;
  returnPath: string;
}) {
  const pending = offers.filter(offer => offer.buyerTeamId === teamId && offer.status === "pending");

  return <section className="mt-7" aria-labelledby="sent-transfer-offers-title" data-sent-direct-offers>
    <header>
      <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#658F42]">Vos négociations</p>
      <h2 id="sent-transfer-offers-title" className="mt-2 text-2xl font-black text-[#183F37]">Offres envoyées</h2>
      <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-[#60756E]">Retirez une proposition tant que l’autre Directeur Sportif n’a pas répondu.</p>
    </header>
    {pending.length === 0 ? <div className="mt-5 rounded-2xl border border-[#315B3E]/12 bg-white p-5">
      <h3 className="text-base font-black text-[#183F37]">Aucune offre envoyée en attente</h3>
      <p className="mt-2 text-xs font-semibold leading-5 text-[#60756E]">Vos nouvelles propositions apparaîtront ici jusqu’à la réponse du DS.</p>
    </div> : <div className="mt-5 grid gap-4 lg:grid-cols-2">
      {pending.map(offer => {
        const money = (amount: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: offer.currency, maximumFractionDigits: 0 }).format(amount);
        return <article key={offer.id} className="min-w-0 rounded-2xl border border-[#315B3E]/15 bg-white p-4 shadow-[0_8px_24px_rgba(19,60,46,0.05)] sm:p-5" data-sent-direct-offer={offer.id}>
          <div className="flex min-w-0 items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="break-words text-[10px] font-black uppercase tracking-wider text-[#658F42]"><span>Destinataire :</span> {offer.sellerTeamName ?? "Équipe inconnue"}</p>
              <Link href={`/jeu/coureurs/${offer.rider.id}`} className="mt-2 block break-words text-lg font-black text-[#183F37] underline decoration-[#315B3E]/25 underline-offset-4">{offer.rider.firstName} {offer.rider.lastName} ↗</Link>
            </div>
            <span className="shrink-0 rounded-full bg-[#FFF5D5] px-2.5 py-1 text-[9px] font-black text-[#856714]">En attente</span>
          </div>
          <p className="mt-2 text-[10px] font-semibold text-[#789087]">Envoyée le {formatDate(offer.createdAt)}</p>
          <p className="mt-2 text-xs font-bold text-[#527633]">{offer.effectiveSeasonYear ? <>Début de la saison {offer.effectiveSeasonYear}</> : "Arrivée à l’acceptation"}</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="min-w-0 rounded-xl bg-[#F3F8F6] p-3">
              <p className="text-[9px] font-black uppercase tracking-wider text-[#60756E]">Indemnité proposée</p>
              <p className="mt-1 break-words text-sm font-black tabular-nums text-[#183F37] [overflow-wrap:anywhere] sm:text-base">{money(offer.amount)}</p>
            </div>
            <div className="min-w-0 rounded-xl bg-[#F3F8F6] p-3">
              <p className="text-[9px] font-black uppercase tracking-wider text-[#60756E]">Salaire à votre charge</p>
              <p className="mt-1 break-words text-sm font-black tabular-nums text-[#183F37] [overflow-wrap:anywhere]">{money(offer.salaryPerSeason)} <span className="text-[10px] font-semibold">/ saison</span></p>
            </div>
          </div>
          {offer.offeredRider ? <div className="mt-3 rounded-xl border border-[#42B99A]/20 bg-[#EAF5F3] p-3">
            <p className="text-[9px] font-black uppercase tracking-wider text-[#278B70]">Coureur que vous proposez</p>
            <Link href={`/jeu/coureurs/${offer.offeredRider.id}`} className="mt-1 block break-words text-sm font-black text-[#183F37] underline underline-offset-4">{offer.offeredRider.firstName} {offer.offeredRider.lastName} ↗</Link>
            <p className="mt-1 text-[10px] font-semibold leading-5 text-[#48665F]">Salaire repris par l’autre équipe : {money(offer.offeredRider.salaryPerSeason)} / saison</p>
          </div> : null}
          <form action={cancelDirectTransferOfferAction} className="mt-4">
            <input type="hidden" name="offerId" value={offer.id} />
            <input type="hidden" name="returnPath" value={returnPath} />
            <TransferSubmitButton pendingLabel="Retrait de l’offre…" tone="dark">Retirer mon offre</TransferSubmitButton>
          </form>
        </article>;
      })}
    </div>}
  </section>;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" }).format(new Date(value));
}
