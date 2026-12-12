import { RaceOfficialResults } from "@/components/game/race-official-results";
import { RaceStageProfile } from "@/components/game/race-stage-profile";
import {
  getRaceProfileLabel,
  type RaceCalendarEdition,
  type RaceCalendarStage,
} from "@/lib/game/race-calendar";
import {
  canSimulateRaceEdition,
  getStageLiveState,
} from "@/lib/game/race-live";
import type { OfficialRaceEditionResults } from "@/lib/game/race-results";
import type { RaceWeather } from "@/lib/game/race-weather";

export function NationalChampionshipStageResults({
  edition,
  gameYear,
  stage,
  nowIso,
  officialResults,
  weather = null,
}: {
  edition: RaceCalendarEdition;
  gameYear: number;
  stage: RaceCalendarStage;
  nowIso: string;
  officialResults: OfficialRaceEditionResults | null;
  weather?: RaceWeather | null;
}) {
  const state = getStageLiveState(stage, new Date(nowIso));
  const resultAvailable = Boolean(
    officialResults?.stages.some((result) => result.stageId === stage.id),
  );

  if (!canSimulateRaceEdition(edition)) {
    return (
      <StatusPanel
        eyebrow="Championnat non disputé"
        title="Aucun coureur engagé"
        description="Aucun classement n’est produit pour cette nation."
      />
    );
  }

  if (state.status === "cancelled") {
    return (
      <StatusPanel
        eyebrow="Championnat annulé"
        title="Aucun résultat officiel"
        description="Cette épreuve a été annulée."
      />
    );
  }

  if (state.status !== "finished" || !resultAvailable || !officialResults) {
    return (
      <StatusPanel
        eyebrow="Simulation automatique"
        title={
          state.status === "scheduled"
            ? "Les résultats seront publiés après le départ"
            : "Homologation du classement en cours"
        }
        description="Ce championnat est simulé en arrière-plan, sans direct, animation ni replay. Toutes les nations et les deux disciplines sont traitées en J8."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#176951]/20 bg-[#DFF2EA] px-5 py-4 text-sm font-bold leading-6 text-[#164C3E]">
        Classement officiel · aucune diffusion graphique ni replay n’a été
        généré pour cette épreuve.
      </div>
      <section
        aria-label="Profil du parcours"
        className="rounded-2xl border border-[#315B3E]/15 bg-white p-4 sm:p-6"
      >
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="text-lg font-black text-[#183F37]">
            Profil du parcours
          </h2>
          <p className="text-sm font-bold text-[#48665F]">
            {getRaceProfileLabel(stage)} ·{" "}
            {stage.distanceKm.toLocaleString("fr-FR", {
              maximumFractionDigits: 1,
            })}{" "}
            km
          </p>
        </div>
        <RaceStageProfile segments={stage.segments} showLegend />
      </section>
      <RaceOfficialResults
        edition={edition}
        gameYear={gameYear}
        selectedStageId={stage.id}
        officialResults={officialResults}
        weather={weather}
        postRaceInterview={null}
      />
    </div>
  );
}

function StatusPanel({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <section className="overflow-hidden rounded-[2rem] border border-[#315B3E]/15 bg-[#071A17] p-7 text-white shadow-[0_30px_80px_rgba(7,26,23,0.2)] sm:p-10">
      <p className="text-xs font-extrabold uppercase tracking-[0.22em] text-[#72D4B7]">
        {eyebrow}
      </p>
      <h2 className="mt-3 text-3xl font-black">{title}</h2>
      <p className="mt-4 max-w-3xl text-sm font-semibold leading-6 text-[#C8D7D0]">
        {description}
      </p>
    </section>
  );
}
