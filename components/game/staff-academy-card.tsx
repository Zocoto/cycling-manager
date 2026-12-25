"use client";

import { StaffAdditionalSkills } from "./staff-skills";
import { useState, type ReactNode } from "react";

import {
  startInfrastructureProjectAction,
  startStaffAcademyTrainingAction,
  chooseStaffAcademyTalentAction,
} from "@/app/jeu/infrastructures/actions";
import { InfrastructureArchitectSelect } from "@/components/game/infrastructure-architect-select";
import { InfrastructureBuildingHero } from "@/components/game/infrastructure-building-hero";
import { InfrastructureSubmitButton } from "@/components/game/infrastructure-submit-button";
import { StaffAcademySubmitButton } from "@/components/game/staff-academy-submit-button";
import {
  calculateStaffAcademyTraining,
  getStaffAcademyTalentCapacity,
  STAFF_ACADEMY_LEVELS,
} from "@/lib/game/staff-academy";
import {
  TEAM_INFRASTRUCTURE_DEFINITIONS,
  canDirectorBuildInfrastructureLevel,
  getRequiredDirectorLevelForInfrastructureLevel,
  getTeamInfrastructureLevelDefinition,
} from "@/lib/game/infrastructure";
import { calculateConstructionWithArchitect } from "@/lib/game/staff";
import { getInfrastructureConstructionOptions } from "@/lib/game/infrastructure-construction";
import type { StaffAcademyOverview, StaffAcademyTraining } from "@/services/staff-academy";
import type {
  InfrastructureArchitect,
  InfrastructureProject,
} from "@/services/team-infrastructures";

export function StaffAcademyCard({
  academy,
  currentEfficiencyBonusPercentage = 0,
  architects,
  activeProjects,
  directorLevel,
  balance,
  currency,
  mode = "complete",
  children,
}: {
  academy: StaffAcademyOverview;
  currentEfficiencyBonusPercentage?: number;
  architects: InfrastructureArchitect[];
  activeProjects: InfrastructureProject[];
  directorLevel: number;
  balance: number;
  currency: string;
  mode?: "complete" | "construction" | "training";
  children?: ReactNode;
}) {
  const showConstructionManagement = mode !== "training";
  const showTrainingManagement = mode !== "construction";
  const [architectContractId, setArchitectContractId] = useState("");
  const constructionOptions = getInfrastructureConstructionOptions({
    architects,
    activeProjects,
  });
  const [selectedContractId, setSelectedContractId] = useState("");
  const [selectedTrainerContractId, setSelectedTrainerContractId] = useState("");
  const architect =
    architects.find(
      (candidate) => candidate.contractId === architectContractId,
    ) ?? null;
  const member =
    academy.members.find(
      (candidate) => candidate.contractId === selectedContractId,
    ) ?? (academy.members.length === 1 ? academy.members[0] : null);
  const nextLevel = getTeamInfrastructureLevelDefinition(
    "staff_academy",
    academy.academyLevel + 1,
  );
  const constructionQuote = nextLevel
    ? calculateConstructionWithArchitect({
        baseCost: nextLevel.cost,
        baseDurationDays: nextLevel.durationDays,
        architectLevel: architect?.level,
        architectSpecialty: architect?.specialty,
        costReductionPercentage: architect?.costReductionPercentage,
        durationReductionPercentage: architect?.durationReductionPercentage,
      })
    : null;
  const requiredDirectorLevel = nextLevel
    ? getRequiredDirectorLevelForInfrastructureLevel(nextLevel.level)
    : null;
  const constructionBlockReason =
    nextLevel &&
    !canDirectorBuildInfrastructureLevel(directorLevel, nextLevel.level)
      ? `Le niveau ${requiredDirectorLevel} de Directeur Sportif est requis pour construire le niveau ${nextLevel.level}.`
    : activeProjects.some((project) => project.code === "staff_academy")
      ? "Un chantier est déjà en cours pour l’Académie."
      : constructionOptions.capacityBlockReason
        ? constructionOptions.capacityBlockReason
        : constructionOptions.selectionBlockReason && !architectContractId
          ? constructionOptions.selectionBlockReason
      : !nextLevel
        ? "L’Académie a atteint son niveau maximal."
        : constructionQuote && balance < constructionQuote.cost
          ? "Trésorerie insuffisante."
          : null;
  const capacityReached =
    academy.activeTrainingCount >= academy.capacity;
  const eligibleEducators = academy.educators.filter(
    (candidate) => candidate.memberId !== member?.memberId,
  );
  const educator =
    eligibleEducators.find(
      (candidate) => candidate.contractId === selectedTrainerContractId,
    ) ?? (eligibleEducators.length === 1 ? eligibleEducators[0] : null);
  const trainerSelectionBlockReason = academy.educators.length === 0
    ? "Recrutez un formateur actif pour lancer un stage."
    : eligibleEducators.length === 0
      ? "Choisissez un autre membre à former ou recrutez un autre formateur."
      : !educator
        ? "Choisissez un formateur."
        : null;
  const levelTraining = member?.canImproveLevel
    ? calculateStaffAcademyTraining({
        improvementType: "level",
        staffLevel: member.level,
        talentCount: member.talents.length,
        educatorBonuses: educator?.bonuses,
      })
    : null;
  const talentTraining = member?.canAddTalent
    ? calculateStaffAcademyTraining({
        improvementType: "talent",
        staffLevel: member.level,
        talentCount: member.talents.length,
        educatorBonuses: educator?.bonuses,
      })
    : null;
  const compatibleTalentCount = member?.availableTalentLabels.length ?? 0;
  const talentChoiceCount = Math.min(compatibleTalentCount, talentTraining?.talentChoiceCount ?? 0);

  return (
    <article className="overflow-hidden rounded-[2rem] border border-[#315B3E]/15 bg-white shadow-[0_18px_50px_rgba(19,60,46,0.1)]">
      <InfrastructureBuildingHero
        definition={TEAM_INFRASTRUCTURE_DEFINITIONS.staff_academy}
        currency={currency}
        levelLabel={`Niveau ${academy.academyLevel}/5`}
        secondaryLabel={`${academy.activeTrainingCount}/${academy.capacity} stage(s)`}
        description={
          mode === "construction"
            ? "Construisez puis améliorez l’Académie. Chaque niveau ouvre une place de formation supplémentaire dans la rubrique Staff."
            : "Le tarif dépend des étoiles du membre à former au moment de l’inscription. Il reste en poste pendant le stage et progresse à la fin."
        }
      />

      {currentEfficiencyBonusPercentage > 0 ? (
        <p className="border-b border-[#315B3E]/10 bg-[#E5F4ED] px-6 py-3 text-xs font-black text-[#176951] sm:px-8">
          Conception haute performance · +{currentEfficiencyBonusPercentage} %
          d’efficacité
        </p>
      ) : null}

      <div className="p-6 sm:p-8">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {STAFF_ACADEMY_LEVELS.map((definition) => (
            <div
              key={definition.level}
              className={`rounded-2xl border p-4 ${
                academy.academyLevel >= definition.level
                  ? "border-[#278B70]/35 bg-[#E5F4ED]"
                  : "border-[#315B3E]/10 bg-[#F6F8F6]"
              }`}
            >
              <p className="text-[9px] font-black uppercase tracking-[0.14em] text-[#60756E]">
                Niveau {definition.level} · DS N
                {getRequiredDirectorLevelForInfrastructureLevel(
                  definition.level,
                )}
              </p>
              <p className="mt-2 text-2xl font-black text-[#183F37]">
                {definition.capacity}
              </p>
              <p className="mt-1 text-xs font-bold text-[#60756E]">
                stage{definition.capacity > 1 ? "s" : ""} simultané
                {definition.capacity > 1 ? "s" : ""}
              </p>
            </div>
          ))}
        </div>

        <div
          className={`mt-5 rounded-2xl border p-5 ${
            academy.educatorBonuses.activeEducatorCount > 0
              ? "border-[#8B5FA8]/25 bg-[#F6F0FA]"
              : "border-[#315B3E]/12 bg-[#F6F8F6]"
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#8B5FA8]">
                Formateurs de l’équipe
              </p>
              <p className="mt-2 text-sm font-black text-[#183F37]">
                {academy.educatorBonuses.activeEducatorCount > 0
                  ? `${academy.educatorBonuses.activeEducatorCount} formateur${academy.educatorBonuses.activeEducatorCount > 1 ? "s" : ""} actif${academy.educatorBonuses.activeEducatorCount > 1 ? "s" : ""}`
                  : "Aucun formateur actif"}
              </p>
              <p className="mt-1 max-w-2xl text-xs font-semibold leading-5 text-[#60756E]">
                Le formateur choisi peut réduire la durée du stage et proposer plusieurs talents.
              </p>
            </div>
            {academy.educatorBonuses.extraCapacity > 0 ? (
              <dl>
                <QuoteMetric
                  label="Places supplémentaires"
                  value={`+${academy.educatorBonuses.extraCapacity}`}
                />
              </dl>
            ) : null}
          </div>
        </div>

        {showConstructionManagement ? (nextLevel && constructionQuote ? (
          <form
            action={startInfrastructureProjectAction}
            className="mt-6 grid gap-5 rounded-2xl border border-[#315B3E]/12 bg-[#F6F8F6] p-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.62fr)]"
            data-financial-expense={constructionQuote.cost}
            data-financial-label="le chantier Académie des métiers"
          >
            <input
              type="hidden"
              name="infrastructureCode"
              value="staff_academy"
            />
            <div>
              <p className="text-xs font-black uppercase tracking-[0.18em] text-[#278B70]">
                {academy.academyLevel === 0 ? "Construction" : "Agrandissement"} · niveau {nextLevel.level} · DS N{requiredDirectorLevel}
              </p>
              <p className="mt-2 text-sm font-semibold leading-6 text-[#60756E]">
                {nextLevel.effect} Les travaux sont volontairement longs et
                coûteux : cette infrastructure s’adresse aux DS expérimentés.
              </p>
              <div className="mt-4">
                <InfrastructureArchitectSelect
                  id="architect-staff_academy"
                  value={architectContractId}
                  onValueChange={setArchitectContractId}
                  architects={constructionOptions.eligibleArchitects}
                  canStartWithoutArchitect={
                    constructionOptions.canStartWithoutArchitect
                  }
                />
              </div>
            </div>
            <div className="rounded-2xl border border-[#F2C94C]/35 bg-[#FFF9E5] p-5">
              <dl className="grid grid-cols-2 gap-3">
                <QuoteMetric
                  label="Coût"
                  value={formatMoney(constructionQuote.cost, currency)}
                />
                <QuoteMetric
                  label="Délai"
                  value={`${constructionQuote.durationDays} jours`}
                />
              </dl>
              {architect?.buildingEfficiencyBonusPercentage ? (
                <p className="mt-3 text-xs font-bold text-[#176951]">
                  Bâtiment livré : +
                  {architect.buildingEfficiencyBonusPercentage} % d’efficacité
                </p>
              ) : null}
              <div className="mt-4">
                <InfrastructureSubmitButton
                  disabled={Boolean(constructionBlockReason)}
                >
                  {academy.academyLevel === 0
                    ? "Construire l’Académie"
                    : `Lancer le niveau ${nextLevel.level}`}
                </InfrastructureSubmitButton>
              </div>
              {constructionBlockReason ? (
                <p className="mt-3 text-xs font-bold text-[#B54242]">
                  {constructionBlockReason}
                </p>
              ) : null}
            </div>
          </form>
        ) : (
          <p className="mt-6 rounded-2xl bg-[#E5F4ED] p-5 text-sm font-black text-[#176951]">
            L’Académie a atteint son niveau maximal : {academy.capacity} stage
            {academy.capacity > 1 ? "s" : ""} peuvent être menés en parallèle
            {academy.educatorBonuses.extraCapacity > 0
              ? ", bonus du formateur inclus"
              : ""}
            .
          </p>
        )) : null}

        {showTrainingManagement ? (academy.academyLevel > 0 ? (
          <div className="mt-8 border-t border-[#315B3E]/12 pt-8">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.18em] text-[#278B70]">
                  Sessions de perfectionnement
                </p>
                <h3 className="mt-2 text-2xl font-black text-[#183F37]">
                  Envoyer un membre du staff en stage
                </h3>
              </div>
              <span
                className={`rounded-full px-4 py-2 text-xs font-black ${
                  capacityReached
                    ? "bg-[#FFF0EE] text-[#B54242]"
                    : "bg-[#E5F4ED] text-[#176951]"
                }`}
              >
                {capacityReached
                  ? "Tous les emplacements sont occupés"
                  : `${academy.capacity - academy.activeTrainingCount} emplacement(s) disponible(s)`}
              </span>
            </div>

            {academy.pendingTalentChoices.length ? (
              <div className="mt-5 space-y-3">
                {academy.pendingTalentChoices.map((training) => (
                  <div key={training.id} className="rounded-2xl border border-[#8B5FA8]/25 bg-[#F6F0FA] p-5">
                    <p className="font-black text-[#183F37]">{training.memberName} · choisissez son nouveau talent</p>
                    <p className="mt-1 text-xs font-semibold text-[#60756E]">Stage terminé · place de formation libérée. Les propositions sont définitives.</p>
                    <p className="mt-1 text-xs font-bold text-[#183F37]">{formatTrainingCost(training.cost, currency)}</p>
                    <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {training.talentChoices.map((choice) => (
                        <form key={choice.code} action={chooseStaffAcademyTalentAction} className="rounded-xl bg-white p-4">
                          <input type="hidden" name="trainingId" value={training.id} />
                          <input type="hidden" name="talentCode" value={choice.code} />
                          <p className="text-sm font-black text-[#183F37]">{choice.label}</p>
                          <p className="mt-2 min-h-10 text-xs font-semibold leading-5 text-[#60756E]">{choice.description}</p>
                          <div className="mt-3"><StaffAcademySubmitButton pendingLabel="Validation du talent…">Choisir ce talent</StaffAcademySubmitButton></div>
                        </form>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            {academy.activeTrainings.length ? (
              <section className="mt-5" aria-label="Stages en cours">
                <h4 className="text-xs font-black uppercase tracking-[0.16em] text-[#60756E]">
                  Stages en cours
                </h4>
                <div className="mt-3 grid gap-3 lg:grid-cols-2">
                  {academy.activeTrainings.map((training) => (
                    <ActiveTraining key={training.id} training={training} currency={currency} />
                  ))}
                </div>
              </section>
            ) : null}

            {academy.members.length ? (
              <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(280px,0.42fr)_minmax(0,1fr)]">
                <div>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                    <label>
                      <span className="text-[10px] font-black uppercase tracking-[0.15em] text-[#60756E]">
                        Membre à former
                      </span>
                      <select
                        value={member?.contractId ?? ""}
                        onChange={(event) => {
                          const contractId = event.target.value;
                          setSelectedContractId(contractId);
                          const nextMember = academy.members.find(
                            (candidate) => candidate.contractId === contractId,
                          );
                          if (educator && nextMember?.memberId === educator.memberId) {
                            setSelectedTrainerContractId("");
                          }
                        }}
                        className="mt-2 min-h-12 w-full rounded-xl border border-[#315B3E]/15 bg-white px-3 text-sm font-bold text-[#183F37] outline-none focus:border-[#278B70]"
                      >
                        <option value="" disabled>Choisir le membre à former</option>
                        {academy.members.map((candidate) => (
                          <option key={candidate.contractId} value={candidate.contractId}>
                            {candidate.fullName} · {candidate.roleLabel} · {candidate.level}★
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span className="text-[10px] font-black uppercase tracking-[0.15em] text-[#60756E]">
                        Formateur
                      </span>
                      <select
                        value={educator?.contractId ?? ""}
                        onChange={(event) => setSelectedTrainerContractId(event.target.value)}
                        disabled={eligibleEducators.length === 0}
                        className="mt-2 min-h-12 w-full rounded-xl border border-[#315B3E]/15 bg-white px-3 text-sm font-bold text-[#183F37] outline-none focus:border-[#278B70] disabled:cursor-not-allowed disabled:opacity-65"
                      >
                        <option value="" disabled>Choisir le formateur</option>
                        {eligibleEducators.map((candidate) => (
                          <option key={candidate.contractId} value={candidate.contractId}>
                            {candidate.fullName} · {candidate.level}★
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {member ? <div className="mt-4 rounded-2xl bg-[#0B302B] p-5 text-white">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-lg font-black">{member.fullName}</p>
                        <p className="mt-1 text-xs font-bold text-[#9BE0BC]">
                          {member.roleLabel}
                          {member.trainerSpecialtyLabel
                            ? ` · domaine ${member.trainerSpecialtyLabel}`
                            : ""}
                        </p>
                      </div>
                      <span className="text-sm font-black text-[#F2C94C]">
                        {"★".repeat(member.level)}
                        <span className="text-white/25">
                          {"★".repeat(5 - member.level)}
                        </span>
                      </span>
                    </div>
                    <StaffAdditionalSkills talents={member.talents}
                      capacity={getStaffAcademyTalentCapacity(member.role, member.level)} />
                    {member.federalDurationReductionPercentage > 0 ? (
                      <p className="mt-2 text-[10px] font-black text-[#F2C94C]">
                        Institut fédéral · formations −
                        {formatPercentage(member.federalDurationReductionPercentage)}
                      </p>
                    ) : null}
                  </div> : null}
                </div>

                {member ? <div className="grid gap-4 lg:grid-cols-2" key={member.contractId}>
                  <TrainingOption
                    contractId={member.contractId}
                    trainerContractId={educator?.contractId ?? ""}
                    improvementType="level"
                    eyebrow="Progression"
                    title={
                      member.canImproveLevel
                        ? `Passer de ${member.level} à ${member.level + 1} étoiles`
                        : "Niveau maximal atteint"
                    }
                    description="La nouvelle étoile augmente l’efficacité de toutes les compétences actuelles du staff."
                    staffLevel={member.level}
                    cost={levelTraining?.cost}
                    balance={balance}
                    currency={currency}
                    durationDays={educator && levelTraining
                      ? applyFederalDurationReduction(levelTraining.durationDays, member.federalDurationReductionPercentage)
                      : null}
                    mentorshipReductionDays={levelTraining?.mentorshipReductionDays}
                    disabledReason={getTrainingBlockReason({
                      trainerSelectionBlockReason,
                      capacityReached,
                      alreadyTraining: Boolean(member.activeTrainingId),
                      eligible: member.canImproveLevel,
                      ineligibleReason: "Ce membre possède déjà cinq étoiles.",
                    })}
                    buttonLabel="Ajouter une étoile"
                  />
                  <TrainingOption
                    contractId={member.contractId}
                    trainerContractId={educator?.contractId ?? ""}
                    improvementType="talent"
                    eyebrow="Spécialisation"
                    title={
                      talentChoiceCount > 1
                        ? "Ajouter un talent au choix"
                        : educator && talentTraining && compatibleTalentCount > 1
                          ? "Ajouter un bonus aléatoire"
                          : "Ajouter un talent"
                    }
                    description={
                      compatibleTalentCount === 0
                        ? "Aucun domaine compatible supplémentaire n’est disponible."
                        : !educator
                          ? "Les propositions dépendent du formateur choisi."
                          : talentChoiceCount > 1
                            ? `À la fin du stage, choisissez parmi ${talentChoiceCount} talents proposés.`
                            : compatibleTalentCount === 1
                              ? "Le seul talent disponible sera attribué à la fin du stage."
                              : `Tirage parmi les domaines manquants : ${member.availableTalentLabels.join(", ")}.`
                    }
                    staffLevel={member.level}
                    cost={talentTraining?.cost}
                    balance={balance}
                    currency={currency}
                    durationDays={educator && talentTraining
                      ? applyFederalDurationReduction(talentTraining.durationDays, member.federalDurationReductionPercentage)
                      : null}
                    disabledReason={getTrainingBlockReason({
                      trainerSelectionBlockReason,
                      capacityReached,
                      alreadyTraining: Boolean(member.activeTrainingId),
                      eligible: member.canAddTalent,
                      ineligibleReason:
                        member.role === "financial_director"
                          ? "Augmentez son niveau pour débloquer un emplacement supplémentaire (trois maximum), puis formez-le à l’Académie."
                          : "Le maximum de trois bonus ou tous les domaines compatibles sont atteints.",
                    })}
                    buttonLabel="Ajouter une ligne"
                  />
                </div> : null}
              </div>
            ) : (
              <p className="mt-6 rounded-2xl bg-[#F6F8F6] p-5 text-sm font-bold text-[#60756E]">
                Recrutez au moins un membre du staff pour ouvrir une session de
                perfectionnement.
              </p>
            )}
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border border-dashed border-[#315B3E]/20 bg-[#F6F8F6] p-6 text-center">
            <p className="text-sm font-black text-[#183F37]">
              Les stages seront disponibles dès la livraison du niveau 1.
            </p>
            <p className="mt-2 text-xs font-semibold text-[#60756E]">
              Le premier niveau ouvre une session simultanée ; chaque niveau
              suivant ajoute un emplacement, jusqu’à cinq.
            </p>
          </div>
        )) : null}

        {showTrainingManagement && academy.recentTrainings.length ? (
          <div className="mt-8 border-t border-[#315B3E]/12 pt-6">
            <p className="text-xs font-black uppercase tracking-[0.18em] text-[#278B70]">
              Stages terminés
            </p>
            <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {academy.recentTrainings.slice(0, 6).map((training) => (
                <div
                  key={training.id}
                  className="rounded-2xl border border-[#315B3E]/12 bg-[#F6F8F6] p-4"
                >
                  <p className="font-black text-[#071A17]">
                    {training.memberName}
                  </p>
                  <p className="mt-1 text-xs font-bold text-[#176951]">
                    {training.improvementType === "level"
                      ? `Niveau ${training.previousLevel + 1} obtenu`
                      : training.awardedTalentLabel ?? "Nouveau bonus obtenu"}
                  </p>
                  <p className="mt-2 text-[10px] font-semibold text-[#60756E]">
                    {formatTrainingDuration(training.durationDays)} · {formatTrainingCost(training.cost, currency)}
                  </p>
                  {(training.cost > 0 &&
                    training.educatorCostReductionPercentage > 0) ||
                  training.educatorDurationReductionPercentage > 0 ? (
                    <p className="mt-1 text-[10px] font-black text-[#8B5FA8]">
                      Bonus formateur : {training.cost > 0 &&
                      training.educatorCostReductionPercentage > 0
                        ? `coût −${formatPercentage(training.educatorCostReductionPercentage)} · `
                        : ""}délai −
                      {formatPercentage(
                        training.educatorDurationReductionPercentage,
                      )}
                    </p>
                  ) : null}
                  {training.federalDurationReductionPercentage > 0 ? (
                    <p className="mt-1 text-[10px] font-black text-[#176951]">
                      Institut fédéral : délai −
                      {formatPercentage(
                        training.federalDurationReductionPercentage,
                      )}
                    </p>
                  ) : null}
                  {training.educatorMentorshipReductionDays > 0 ? (
                    <p className="mt-1 text-[10px] font-black text-[#8B5FA8]">Mentorat ciblé · −{training.educatorMentorshipReductionDays} jour(s)</p>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
      {children}
    </article>
  );
}

function TrainingOption({
  contractId,
  trainerContractId,
  improvementType,
  eyebrow,
  title,
  description,
  staffLevel,
  cost,
  balance,
  currency,
  durationDays,
  mentorshipReductionDays = 0,
  disabledReason,
  buttonLabel,
}: {
  contractId: string;
  trainerContractId: string;
  improvementType: "level" | "talent";
  eyebrow: string;
  title: string;
  description: string;
  staffLevel: number;
  cost?: number;
  balance: number;
  currency: string;
  durationDays: number | null;
  mentorshipReductionDays?: number;
  disabledReason: string | null;
  buttonLabel: string;
}) {
  const remainingBalance = cost === undefined ? null : balance - cost;
  const insufficient = remainingBalance !== null && remainingBalance < 0;
  const blockReason = disabledReason ?? (insufficient ? "Trésorerie insuffisante." : null);
  return (
    <form
      action={startStaffAcademyTrainingAction}
      data-financial-expense={cost}
      data-financial-label="le stage du staff"
      className="flex flex-col rounded-2xl border border-[#315B3E]/12 bg-[#F6F8F6] p-5"
    >
      <input type="hidden" name="staffContractId" value={contractId} />
      <input type="hidden" name="trainerContractId" value={trainerContractId} />
      <input type="hidden" name="improvementType" value={improvementType} />
      {cost !== undefined ? <input type="hidden" name="expectedCost" value={cost} /> : null}
      <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#278B70]">
        {eyebrow}
      </p>
      <h4 className="mt-2 text-lg font-black text-[#071A17]">{title}</h4>
      <p className="mt-2 flex-1 text-xs font-semibold leading-5 text-[#60756E]">
        {description}
      </p>
      {cost !== undefined && remainingBalance !== null ? (
        <dl aria-live="polite" className="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-white p-3">
          <QuoteMetric label={`Coût · ${staffLevel}★`} value={formatMoney(cost, currency)} />
          <QuoteMetric label="Durée" value={durationDays === null ? "—" : formatTrainingDuration(durationDays)} />
          <div className={`col-span-2 flex flex-wrap justify-between gap-1 border-t border-[#315B3E]/10 pt-2 text-xs font-semibold ${insufficient ? "text-[#B54242]" : "text-[#60756E]"}`}>
            <dt>{insufficient ? "Montant manquant" : "Solde après inscription"}</dt>
            <dd className="font-black tabular-nums">{formatMoney(Math.abs(remainingBalance), currency)}</dd>
          </div>
        </dl>
      ) : null}
      {mentorshipReductionDays > 0 ? (
        <p className="mt-2 text-[10px] font-bold text-[#8B5FA8]">Mentorat ciblé : {mentorshipReductionDays} jour(s) gagné(s), déjà inclus dans la durée.</p>
      ) : null}
      <div className="mt-4">
        <StaffAcademySubmitButton
          disabled={cost === undefined || Boolean(blockReason)}
          pendingLabel="Inscription au stage…"
        >
          {buttonLabel}
        </StaffAcademySubmitButton>
      </div>
      {blockReason ? (
        <p className="mt-3 text-xs font-bold text-[#B54242]">
          {blockReason}
        </p>
      ) : null}
    </form>
  );
}

function getTrainingBlockReason({
  trainerSelectionBlockReason,
  capacityReached,
  alreadyTraining,
  eligible,
  ineligibleReason,
}: {
  trainerSelectionBlockReason: string | null;
  capacityReached: boolean;
  alreadyTraining: boolean;
  eligible: boolean;
  ineligibleReason: string;
}) {
  if (alreadyTraining) return "Ce membre suit déjà un stage.";
  if (capacityReached) return "Tous les emplacements sont occupés.";
  if (!eligible) return ineligibleReason;
  if (trainerSelectionBlockReason) return trainerSelectionBlockReason;
  return null;
}

function ActiveTraining({ training, currency }: { training: StaffAcademyTraining; currency: string }) {
  const trainer = training.trainerName
    ? training.trainerLevel
      ? `${training.trainerName} · ${training.trainerLevel}★`
      : training.trainerName
    : "Non renseigné";
  const progress = Math.round(training.progressPercentage);

  return (
    <article className="rounded-2xl border border-[#F2C94C]/40 bg-[#FFF9E5] p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-black text-[#071A17]">{training.memberName}</p>
          <p className="mt-1 text-xs font-semibold text-[#60756E]">
            {training.memberRoleLabel}
          </p>
          <p className="mt-1 text-sm font-bold text-[#7B6B37]">
            {training.improvementLabel}
          </p>
        </div>
        <div className="shrink-0 rounded-xl bg-[#F2C94C]/25 px-3 py-1 text-right text-[#71580A]">
          <p className="text-[10px] font-semibold">Jours restants</p>
          <p className="text-sm font-black tabular-nums">{training.remainingDays}</p>
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-3 border-y border-[#F2C94C]/35 py-3 sm:grid-cols-5">
        <TrainingDetail label="Coût" value={formatTrainingCost(training.cost, currency)} />
        <TrainingDetail label="Formateur" value={trainer} />
        <TrainingDetail label="Début" value={formatTrainingDay(training.startGameYear, training.startDayNumber)} />
        <TrainingDetail label="Fin prévue" value={formatTrainingDay(training.completionGameYear, training.completionDayNumber)} />
        <TrainingDetail label="Durée totale" value={formatTrainingDuration(training.durationDays)} />
      </dl>
      <div
        role="progressbar"
        aria-label="Progression du stage"
        aria-valuenow={progress}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-3 h-2 overflow-hidden rounded-full bg-[#E8DCA8]"
      >
        <div
          className="h-full rounded-full bg-[#E4B72E]"
          style={{ width: `${progress}%` }}
        />
      </div>
      {(training.cost > 0 && training.educatorCostReductionPercentage > 0) ||
      training.educatorDurationReductionPercentage > 0 ? (
        <p className="mt-2 text-[10px] font-black text-[#8B5FA8]">
          Bonus formateur : {training.cost > 0 && training.educatorCostReductionPercentage > 0
            ? `coût −${formatPercentage(training.educatorCostReductionPercentage)} · `
            : ""}délai −{formatPercentage(training.educatorDurationReductionPercentage)}
        </p>
      ) : null}
      {training.educatorMentorshipReductionDays > 0 ? (
        <p className="mt-1 text-[10px] font-black text-[#8B5FA8]">
          Mentorat ciblé · −{training.educatorMentorshipReductionDays} jour(s)
        </p>
      ) : null}
      {training.federalDurationReductionPercentage > 0 ? (
        <p className="mt-1 text-[10px] font-black text-[#176951]">
          Institut fédéral · délai −{formatPercentage(training.federalDurationReductionPercentage)}
        </p>
      ) : null}
    </article>
  );
}

function TrainingDetail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[10px] font-semibold text-[#7B6B37]">{label}</dt>
      <dd className="mt-1 text-xs font-bold text-[#183F37]">{value}</dd>
    </div>
  );
}

function applyFederalDurationReduction(days: number, reductionPercentage: number) {
  return Math.max(1, Math.ceil(days * (1 - reductionPercentage / 100)));
}

function formatTrainingDay(gameYear: number, dayNumber: number) {
  return `S${gameYear} · J${dayNumber}`;
}

function formatTrainingDuration(days: number) {
  return days === 1 ? "1 jour" : `${days} jours`;
}

function formatTrainingCost(cost: number, currency: string) {
  return cost > 0 ? formatMoney(cost, currency) : "Stage gratuit";
}

function QuoteMetric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[9px] font-black uppercase tracking-[0.14em] text-[#60756E]">
        {label}
      </dt>
      <dd className="mt-1 text-lg font-black text-[#071A17]">{value}</dd>
    </div>
  );
}

function formatMoney(value: number, currency: string) {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
  }).format(value);
}

function formatPercentage(value: number) {
  return `${value.toLocaleString("fr-FR", {
    maximumFractionDigits: 1,
  })} %`;
}
