import type { Metadata } from "next";
import { redirect } from "next/navigation";

import {
  saveRacePreparationAction,
  saveRaceTacticalBriefingAction,
  saveTimeTrialPreparationAction,
} from "./actions";
import { BackToOfficeLink } from "@/components/game/back-to-office-link";
import { GameHeader } from "@/components/game/game-header";
import { RacePreparationDivisionTabs } from "@/components/game/race-preparation-division-tabs";
import {
  RacePreparationWorkspace,
  type RacePreparationWorkspaceEdition,
  type RacePreparationWorkspaceNavigationEdition,
} from "@/components/game/race-preparation-workspace";
import { getStageLiveState } from "@/lib/game/race-live";
import { compareRacePreparationEditionsByDate, getNextPendingPreparationTarget } from "@/lib/game/race-preparation-ordering";
import {
  isRacePreparationStageAvailable,
  isRaceStagePreparationPending,
} from "@/lib/game/race-preparation";
import { getAuthenticatedUser } from "@/lib/supabase/authenticated-user";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getGameHeaderData } from "@/services/game-header-data";
import { getTeamSponsorProject } from "@/services/sponsor-project";
import { buildSponsorRaceBrief } from "@/lib/game/sponsor-project";
import { SponsorRaceBriefPanel } from "@/components/game/sponsor-project-panel";
import { getRaceEquipmentPlanningDataBatch } from "@/services/race-equipment-planning";
import {
  getRacePreparationCalendar,
  getCurrentTeamRacePreparation,
  getRacePreparationWithTourWear,
} from "@/services/race-calendar";

export const metadata: Metadata = {
  title: "Préparation de course",
  description:
    "Définissez le matériel, les rôles, les missions et les stratégies de votre équipe avant chaque course.",
};

type RacePreparationPageProps = {
  searchParams: Promise<{
    priorite?: string | string[];
    course?: string | string[];
    etape?: string | string[];
    enregistrement?: string | string[];
    erreur?: string | string[];
    materiel?: string | string[];
    tactique?: string | string[];
    stage?: string | string[];
  }>;
};

export default async function RacePreparationPage({
  searchParams,
}: RacePreparationPageProps) {
  const resolvedSearchParams = await searchParams;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authenticationError,
  } = await getAuthenticatedUser(supabase);

  if (authenticationError || !user) {
    redirect("/connexion");
  }

  const now = new Date();
  const headerPromise = getGameHeaderData(supabase, user.id);
  const projectPromise = headerPromise.then(header => header.teamSponsorIdentity ? getTeamSponsorProject(header.teamId) : null);
  const preparationPromise = getCurrentTeamRacePreparation(supabase)
    .then((preparations) => ({ preparations, error: null }))
    .catch((error: unknown) => ({ preparations: [], error }));
  const [headerData, calendarResult, preparationResult, sponsorProject] = await Promise.all([
    headerPromise,
    preparationPromise
      .then(({ preparations }) => getRacePreparationCalendar(supabase, now, preparations))
      .then((calendar) => ({ calendar, error: null }))
      .catch((error: unknown) => ({ calendar: null, error })),
    preparationPromise,
    projectPromise,
  ]);

  if (calendarResult.error) {
    console.error(
      "Impossible de charger les courses à préparer :",
      calendarResult.error,
    );
  }
  if (preparationResult.error) {
    console.error(
      "Impossible de charger les plans de course :",
      preparationResult.error,
    );
  }

  const plansByEditionId = new Map(
    preparationResult.preparations.map((plan) => [plan.editionId, plan]),
  );
  const preparableCalendarEditions =
    (calendarResult.calendar?.editions.flatMap((edition) => {
      const stages = edition.stages.filter((stage) =>
        isRacePreparationStageAvailable({ edition, stage }),
      );

      return plansByEditionId.has(edition.id) &&
        stages.some(
          (stage) => getStageLiveState(stage, now).status === "scheduled",
        )
        ? [{ ...edition, stages }]
        : [];
    }) ?? []).sort(compareRacePreparationEditionsByDate);
  const nextPending = readSingleSearchParam(resolvedSearchParams.priorite) === "prochaine"
    ? getNextPendingPreparationTarget(preparableCalendarEditions, plansByEditionId, now)
    : null;
  const requestedCourse = readSingleSearchParam(resolvedSearchParams.course) ?? nextPending?.slug;
  const requestedStageValue = readSingleSearchParam(resolvedSearchParams.etape);
  const requestedStageNumber = requestedStageValue && /^[1-9]\d*$/.test(requestedStageValue)
    ? Number(requestedStageValue)
    : nextPending?.stageNumber;
  const requestedEdition = requestedCourse
    ? preparableCalendarEditions.find(
        (edition) => edition.slug === requestedCourse,
      )
    : null;
  const selectedCalendarEdition =
    requestedEdition ?? preparableCalendarEditions[0] ?? null;
  const displayedCalendarEditions = selectedCalendarEdition
    ? [selectedCalendarEdition]
    : [];
  const navigationEditions: RacePreparationWorkspaceNavigationEdition[] =
    preparableCalendarEditions.map((edition) => {
      const orderedStages = [...edition.stages].sort(
        (first, second) =>
          first.dayNumber - second.dayNumber ||
          first.stageNumber - second.stageNumber,
      );
      const scheduledStages = orderedStages.filter(
        (stage) => getStageLiveState(stage, now).status === "scheduled",
      );
      const plan = plansByEditionId.get(edition.id)!;

      return {
        id: edition.id,
        slug: edition.slug,
        name: edition.name,
        shortName: edition.shortName,
        categoryCode: edition.categoryCode,
        categoryName: edition.categoryName,
        pendingWildcard:
          edition.categoryCode === "elite" &&
          edition.currentTeamRegistration?.status === "pending",
        startDepartureAt: orderedStages[0]?.departureAt ?? null,
        endDepartureAt: orderedStages.at(-1)?.departureAt ?? null,
        startDayNumber: orderedStages[0]?.dayNumber ?? null,
        endDayNumber: orderedStages.at(-1)?.dayNumber ?? null,
        pendingCount: scheduledStages.filter((stage) =>
          isRaceStagePreparationPending({
            edition,
            stage,
            plan: plan.stages[stage.id],
            scheduled: true,
          }),
        ).length,
        scheduledStageCount: scheduledStages.length,
      };
    });
  const fullSelectedEdition = calendarResult.calendar?.editions.find(
    (edition) => edition.id === selectedCalendarEdition?.id,
  );
  const selectedPlan = fullSelectedEdition ? plansByEditionId.get(fullSelectedEdition.id) : null;
  const planWithWear = fullSelectedEdition && selectedPlan
    ? getRacePreparationWithTourWear(supabase, fullSelectedEdition, selectedPlan, now)
      .catch((error: unknown) => {
        console.error("Impossible de charger l’usure du tour :", error);
        return selectedPlan;
      })
    : null;
  const equipmentPlanningResult = await getRaceEquipmentPlanningDataBatch({
    authUserId: user.id,
    entries: displayedCalendarEditions.map((edition) => ({
      edition,
      riderIds: plansByEditionId
        .get(edition.id)!
        .riders.map((rider) => rider.riderId),
    })),
    authenticatedClient: supabase,
    now,
  })
    .then((planningByEditionId) => ({ planningByEditionId, error: null }))
    .catch((error: unknown) => ({
      planningByEditionId: new Map(),
      error,
    }));

  if (equipmentPlanningResult.error) {
    console.error(
      "Impossible de charger les montages de course :",
      equipmentPlanningResult.error,
    );
  }
  const selectedPlanWithWear = await planWithWear;
  const editions: RacePreparationWorkspaceEdition[] =
    displayedCalendarEditions.map((edition) => ({
      id: edition.id,
      slug: edition.slug,
      name: edition.name,
      shortName: edition.shortName,
      countryCode: edition.countryCode,
      categoryCode: edition.categoryCode,
      categoryName: edition.categoryName,
      raceFormat: edition.raceFormat,
      competitionType: edition.competitionType,
      pendingWildcard:
        edition.categoryCode === "elite" &&
        edition.currentTeamRegistration?.status === "pending",
      stages: edition.stages,
      plan: selectedPlanWithWear ?? plansByEditionId.get(edition.id)!,
      equipmentPlanning:
        equipmentPlanningResult.planningByEditionId.get(edition.id) ?? null,
    }));
  const requestedError = readSingleSearchParam(resolvedSearchParams.erreur);
  const saved =
    readSingleSearchParam(resolvedSearchParams.enregistrement) === "confirme";

  return (
    <main className="min-h-screen bg-[#EAF5F3] text-[#082A2A]">
      <GameHeader
        simulatorEmail={user.email}
        displayName={headerData.displayName}
        sponsor={headerData.teamSponsorVisual}
        maxWidth="wide"
      />

      <section className="mx-auto max-w-[1600px] px-4 py-8 sm:px-8 sm:py-12">
        <BackToOfficeLink />
        <RacePreparationDivisionTabs division="pro" />

        <header className="relative mt-5 overflow-hidden rounded-[2rem] bg-[linear-gradient(135deg,#071A17,#176951)] px-6 py-8 text-white shadow-[0_24px_70px_rgba(7,26,23,0.2)] sm:px-10 sm:py-10">
          <div
            aria-hidden="true"
            className="absolute -right-14 -top-16 h-64 w-64 rounded-full border-[34px] border-white/5"
          />
          <div className="relative max-w-4xl">
            <p className="text-xs font-black uppercase tracking-[0.22em] text-[#9BE0BC]">
              Bureau du Directeur Sportif
            </p>
            <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">
              Préparation de course
            </h1>
            <p className="mt-4 max-w-3xl text-sm leading-6 text-[#D6DFD2] sm:text-base">
              Ouvrez une étape pour retrouver son profil, son matériel et ses
              préparatifs. Dosez aussi l’effort individuel et les relais des
              contre-la-montre avant que le plan ne soit figé au départ. Les
              courses internationales en ligne restent pilotées par les
              sélections nationales.
            </p>
          </div>
        </header>

        <div className="mt-5 grid gap-3 md:grid-cols-3">
          <PrincipleCard
            number="01"
            title="Une stratégie par étape"
            description="Chaque journée d’un tour garde ses propres rôles et consignes."
          />
          <PrincipleCard
            number="02"
            title="Des choix, pas des garanties"
            description="Forme, énergie, terrain et aléas décident encore de l’exécution."
          />
          <PrincipleCard
            number="03"
            title="Aucun recalcul superflu"
            description="Le plan est lu une fois et réutilisé par tous les spectateurs."
          />
        </div>

        {saved ? (
          <div className="mt-5 rounded-2xl border border-emerald-300 bg-emerald-50 px-5 py-4 text-sm font-bold text-emerald-900">
            Le plan de course a été enregistré
            {requestedStageNumber ? ` pour l’étape ${requestedStageNumber}` : " pour cette étape"}.
            {" "}Chaque étape possède son propre plan.
          </div>
        ) : null}
        {readSingleSearchParam(resolvedSearchParams.tactique) ===
        "enregistre" ? (
          <div className="mt-5 rounded-2xl border border-emerald-300 bg-emerald-50 px-5 py-4 text-sm font-bold text-emerald-900">
            Le briefing tactique a été verrouillé pour la prochaine simulation
            officielle.
          </div>
        ) : null}
        {requestedError ? (
          <div className="mt-5 rounded-2xl border border-red-300 bg-red-50 px-5 py-4 text-sm font-bold text-red-900">
            {requestedError}
          </div>
        ) : null}

        <div className="mt-6">
          {selectedCalendarEdition && sponsorProject?.seasonId === calendarResult.calendar?.seasonId ? <SponsorRaceBriefPanel brief={buildSponsorRaceBrief(sponsorProject, selectedCalendarEdition)} /> : null}
          {calendarResult.error || preparationResult.error ? (
            <EmptyState
              title="La préparation n’a pas pu être chargée"
              description="Réessayez dans quelques instants. Aucun plan existant n’a été modifié."
            />
          ) : editions.length > 0 ? (
            <RacePreparationWorkspace
              key={`${selectedCalendarEdition?.id}:${requestedStageNumber ?? "auto"}`}
              action={saveRacePreparationAction}
              tacticalAction={saveRaceTacticalBriefingAction}
              timeTrialAction={saveTimeTrialPreparationAction}
              editions={editions}
              navigationEditions={navigationEditions}
              gameYear={calendarResult.calendar?.gameYear ?? 1}
              tacticalCenterLevel={0}
              tacticalBriefingsByStageId={{}}
              tacticalError={false}
              nowIso={now.toISOString()}
              initialSlug={requestedCourse}
              initialStageNumber={requestedStageNumber}
              equipmentError={Boolean(equipmentPlanningResult.error)}
              equipmentSaveStatus={readSingleSearchParam(
                resolvedSearchParams.materiel,
              )}
              savedEquipmentStageId={readSingleSearchParam(
                resolvedSearchParams.stage,
              )}
            />
          ) : (
            <EmptyState
              title="Aucune course à préparer"
              description="Inscrivez d’abord votre équipe à une course depuis le calendrier. Elle apparaîtra ici dès que l’inscription sera acceptée."
            />
          )}
        </div>
      </section>
    </main>
  );
}

function PrincipleCard({
  number,
  title,
  description,
}: {
  number: string;
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-2xl border border-[#315B3E]/12 bg-white px-5 py-4 shadow-sm">
      <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#278B70]">
        {number}
      </p>
      <h2 className="mt-1 text-sm font-black text-[#0B302B]">{title}</h2>
      <p className="mt-1 text-xs font-semibold leading-5 text-[#66877C]">
        {description}
      </p>
    </div>
  );
}

function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-[2rem] border border-dashed border-[#315B3E]/25 bg-white px-6 py-14 text-center shadow-sm">
      <h2 className="text-xl font-black text-[#0B302B]">{title}</h2>
      <p className="mx-auto mt-3 max-w-2xl text-sm font-semibold leading-6 text-[#66877C]">
        {description}
      </p>
    </div>
  );
}

function readSingleSearchParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}
