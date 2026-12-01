import { getFinancialMoralePenalty } from "@/lib/game/financial-morale";

export function FinancialMoraleNotice({ balance, isProfessionalTeam }: {
  balance: number;
  isProfessionalTeam: boolean;
}) {
  const atRisk = getFinancialMoralePenalty(balance, isProfessionalTeam) > 0;
  return (
    <details
      open={atRisk}
      className={`mt-6 rounded-2xl border px-5 py-4 text-sm ${atRisk
        ? "border-[#D29F32]/35 bg-[#FFF5D8] text-[#76530D]"
        : "border-[#315B3E]/15 bg-white text-[#315B3E]"}`}
    >
      <summary className="cursor-pointer font-black">
        Trésorerie et moral des coureurs
      </summary>
      <div className="mt-3 space-y-3 text-xs font-semibold leading-5">
        {!isProfessionalTeam ? <p>Les équipes amateurs sont exemptées de ce malus de moral.</p> : null}
        <p>
          Après 3 jours consécutifs avec au moins 10 000 € de découvert, chaque coureur perd du moral, puis à nouveau tous les 3 jours si le découvert persiste.
        </p>
        <ul className="space-y-1">
          <li>De 10 000 € à moins de 50 000 € de découvert : −1 point.</li>
          <li>De 50 000 € à moins de 150 000 € de découvert : −2 points.</li>
          <li>À partir de 150 000 € de découvert : −3 points.</li>
        </ul>
        <p>
          Maximum de 12 points perdus par coureur et par saison, même en cas de transfert ou de plusieurs épisodes de découvert.
        </p>
        <p>
          Le contrôle quotidien après 8 h, heure de Paris, inclut les recettes et charges déjà dues. Une prévision de fin de saison négative ne déclenche aucun malus.
        </p>
        <p>
          Sous 10 000 € de découvert, les pénalités cessent et le compteur de jours repart à zéro. Le moral remonte ensuite grâce aux mécanismes habituels.
        </p>
      </div>
    </details>
  );
}
