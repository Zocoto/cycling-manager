import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LocaleProvider } from "@/components/i18n/locale-provider";
import { RIDER_PERSONALITIES } from "@/lib/game/rider-personalities";
import { getRaceLoadRuleDescription } from "@/lib/game/rider-race-load";
import { createNationalChampionRiderJersey, FREE_AGENT_RIDER_JERSEY } from "@/lib/rider-jersey";
import { normalizeNationalJerseyDraft } from "@/lib/game/national-jersey-preview";
import type { RaceRosterOption } from "@/services/race-calendar";

import {
  RaceRosterSelector,
  formatRosterForm,
  getRosterFormClasses,
  sortAndFilterRaceRosterOptions,
  toggleRaceRosterSelection,
} from "./race-roster-selector";
import {
  SEASON_RACE_DAYS_OVERLOAD_WARNING,
  SeasonRaceDaysBadge,
} from "./season-race-days-badge";

const rider = {
  riderId: "00000000-0000-4000-8000-000000000001",
  firstName: "Émile",
  lastName: "Martin",
  countryName: "France",
  countryCode: "FR",
  avatarProfileKey: "western_europe",
  avatarSeed: 42,
  age: 24,
  mountain: 78,
  hills: 76,
  flat: 69,
  timeTrial: 66,
  cobbles: 63,
  sprint: 61,
  breakaway: 73,
  form: 87.5,
  morale: 72,
  personalityKey: "metronome",
  seasonRaceDays: 0,
  squadStatus: "lieutenant",
  protectedLeaderId: null,
  climateProfile: { strength: "sun", weakness: "rain" },
  isSelected: false,
  currentRole: "auto",
  isAvailable: true,
  unavailability: null,
  conflict: null,
} satisfies RaceRosterOption;

describe("RaceRosterSelector", () => {
  it("montre le maillot distinctif dans la liste sans sélectionner automatiquement le champion", () => {
    const markup = renderToStaticMarkup(<form><RaceRosterSelector riders={[rider]} minimum={1} maximum={1} jersey={FREE_AGENT_RIDER_JERSEY} championshipJerseys={{ [rider.riderId]: createNationalChampionRiderJersey({ countryCode: "FR", championshipType: "road", nationalDesign: normalizeNationalJerseyDraft({ baseColor: "#13579B" }) }) }} isStageRace={false} /></form>);
    expect(markup).toContain("#13579B");
    expect(markup).toContain("Émile Martin");
    expect(markup).not.toContain('checked=""');
  });

  it("affiche la forme actuelle à côté du coureur et conserve les notes principales", () => {
    const markup = renderToStaticMarkup(
      <form>
        <RaceRosterSelector
          riders={[
            rider,
            {
              ...rider,
              riderId: "00000000-0000-4000-8000-000000000002",
              seasonRaceDays: 24,
              projectedSeasonRaceDays: 32,
              isSelected: true,
            },
          ]}
          minimum={1}
          maximum={1}
          jersey={FREE_AGENT_RIDER_JERSEY}
          isStageRace={false}
        />
      </form>,
    );

    expect(markup).toContain("Forme 87,5/100");
    expect(markup).toContain(">0 JDC</span>");
    expect(markup).toContain(">32 JDC prév.</span>");
    expect(markup).toContain('title="Jours de course projetés · 32 (24 disputés, 8 à venir)"');
    expect(markup).toContain("Surcharge prévue");
    expect(markup).toContain("Au-delà de 30 JDC, le malus est de 1 point de moral par jour supplémentaire pour les coureurs sans le talent Étapovore.");
    expect(markup).toContain("Lieutenant");
    expect(markup).toContain(`>${RIDER_PERSONALITIES.metronome.label}</span>`);
    expect(markup).toContain(`>${RIDER_PERSONALITIES.metronome.description}</span>`);
    expect(markup).toContain("MON 78 · VAL 76 · PLA 69");
    expect(markup).toContain("Sélectionnez 1 à 1 coureurs");
    expect(markup).toContain("CLM 66 · PAV 63 · SPR 61 · BAR 73");
    expect(markup).toContain("Trier par");
    expect(markup).toContain("Jours de course disputés (JDC)");
    expect(markup).toContain("Vallons (VAL)");
    expect(markup).toContain("Baroudeur (BAR)");
    expect(markup).toContain("Masquer les coureurs déjà engagés");
    expect(markup).not.toContain("Tout l’effectif");
    expect(markup).toContain("+ Soleil");
    expect(markup).toContain("− Pluie");
    expect(markup).toContain("bonus de 1,5 point");
    expect(markup).toContain("malus de 1,25 point");
  });

  it("propose uniquement les groupes présents dans le vivier sans cocher leurs membres", () => {
    const markup = renderToStaticMarkup(
      <form>
        <RaceRosterSelector
          riders={[rider]}
          riderGroups={[
            { id: "climbers", name: "Grimpeurs", riderIds: [rider.riderId] },
            { id: "empty", name: "Groupe vide", riderIds: [] },
            { id: "unrelated", name: "Ancien effectif", riderIds: ["departed"] },
          ]}
          minimum={1}
          maximum={1}
          jersey={FREE_AGENT_RIDER_JERSEY}
          isStageRace={false}
        />
      </form>,
    );

    expect(markup).toContain('selected="">Tout l’effectif</option>');
    expect(markup).toContain(">Grimpeurs</option>");
    expect(markup).not.toContain("Groupe vide");
    expect(markup).not.toContain("Ancien effectif");
    expect(markup).not.toContain('checked=""');
    expect(markup).not.toContain("Cocher les disponibles");
  });

  it("affiche les noms et abréviations anglais dans le tri et les notes sans changer les valeurs des champs", () => {
    const markup = renderToStaticMarkup(
      <LocaleProvider initialLocale="en">
        <form>
          <RaceRosterSelector
            riders={[rider]}
            minimum={1}
            maximum={1}
            jersey={FREE_AGENT_RIDER_JERSEY}
            isStageRace={false}
          />
        </form>
      </LocaleProvider>,
    );

    expect(markup).toContain("24 years · MO 78 · HIL 76 · FL 69 · TT 66 · COB 63 · SP 61 · FTR 73");
    expect(markup).toContain("Select 1 to 1 riders");
    for (const [value, label] of [
      ["mountain", "Mountain (MO)"],
      ["hills", "Hills (HIL)"],
      ["flat", "Flat (FL)"],
      ["timeTrial", "Time Trial (TT)"],
      ["cobbles", "Cobblestones (COB)"],
      ["sprint", "Sprint (SP)"],
      ["breakaway", "Fighter (FTR)"],
    ]) {
      expect(markup).toContain(`<option value="${value}" class="bg-[#102A25] text-white">${label}</option>`);
    }
    expect(markup).not.toContain("Baroudeur (BAR)");
    expect(markup).not.toContain("Vallons (VAL)");
    expect(markup).not.toContain("BAR 73");
    expect(markup).toContain(`name="riderIds" value="${rider.riderId}"`);
  });

  it("signale le dépassement du seuil pour les coureurs soumis au malus de moral", () => {
    const atThreshold = renderToStaticMarkup(<SeasonRaceDaysBadge seasonRaceDays={30} />);
    const overThreshold = renderToStaticMarkup(<SeasonRaceDaysBadge seasonRaceDays={31} />);
    const noPenalty = renderToStaticMarkup(
      <SeasonRaceDaysBadge seasonRaceDays={31} projectedSeasonRaceDays={32} warnOnOverload={false} />,
    );
    const etapovore = renderToStaticMarkup(
      <SeasonRaceDaysBadge seasonRaceDays={29} projectedSeasonRaceDays={32} hasEtapovore />,
    );

    expect(atThreshold).not.toContain("bg-red-100");
    expect(overThreshold).toContain("bg-red-100");
    expect(overThreshold).toContain("Calendrier surchargé");
    expect(noPenalty).toContain(">32 JDC prév.</span>");
    expect(noPenalty).not.toContain("bg-red-100");
    expect(etapovore).toContain("bg-emerald-100");
    expect(etapovore).toContain("+0,5 de moral par JDC au-delà de 30.");
    expect(etapovore).not.toContain("Surcharge prévue");
  });

  it("situe les JDC disputés par rapport au seuil de la saison", () => {
    const renderSeason = (days: number) =>
      renderToStaticMarkup(<SeasonRaceDaysBadge seasonRaceDays={days} showThreshold />);
    const etapovore = renderToStaticMarkup(
      <SeasonRaceDaysBadge seasonRaceDays={31} hasEtapovore showThreshold />,
    );
    const beforeRule = renderToStaticMarkup(
      <SeasonRaceDaysBadge seasonRaceDays={27} warnOnOverload={false} showThreshold />,
    );

    expect(renderSeason(0)).toContain(">0 / 30</span>");
    expect(renderSeason(24)).not.toContain("bg-amber-100");
    expect(renderSeason(25)).toContain("bg-amber-100");
    expect(renderSeason(30)).toContain("bg-amber-100");
    expect(renderSeason(31)).toContain("bg-red-100");
    expect(etapovore).toContain("bg-emerald-100");
    expect(beforeRule).toContain(">27</span>");
    expect(beforeRule).not.toContain("bg-amber-100");
  });

  it.each([6, 7])("affiche le barème progressif dans le badge et l’alerte de sélection en saison %s", (gameYear) => {
    const description = getRaceLoadRuleDescription(gameYear);
    const badge = renderToStaticMarkup(
      <SeasonRaceDaysBadge gameYear={gameYear} seasonRaceDays={41} showThreshold />,
    );
    const selector = renderToStaticMarkup(
      <form>
        <RaceRosterSelector
          gameYear={gameYear}
          riders={[{ ...rider, seasonRaceDays: 39, projectedSeasonRaceDays: 41 }]}
          minimum={1}
          maximum={1}
          jersey={FREE_AGENT_RIDER_JERSEY}
          isStageRace
        />
      </form>,
    );

    expect(description).not.toBe(SEASON_RACE_DAYS_OVERLOAD_WARNING);
    expect(badge).toContain(description);
    expect(selector).toContain(description);
    expect(badge).not.toContain(SEASON_RACE_DAYS_OVERLOAD_WARNING);
    expect(selector).not.toContain(SEASON_RACE_DAYS_OVERLOAD_WARNING);
  });

  it("conserve les exemptions Étapovore et développement avec le barème S6", () => {
    const etapovore = renderToStaticMarkup(
      <SeasonRaceDaysBadge gameYear={6} seasonRaceDays={51} hasEtapovore showThreshold />,
    );
    const development = renderToStaticMarkup(
      <form>
        <RaceRosterSelector
          gameYear={6}
          riders={[{ ...rider, seasonRaceDays: 51 }]}
          minimum={1}
          maximum={1}
          jersey={FREE_AGENT_RIDER_JERSEY}
          isStageRace={false}
          warnOnRaceLoad={false}
        />
      </form>,
    );

    expect(etapovore).toContain("+0,5 de moral par JDC au-delà de 30.");
    expect(etapovore).not.toContain("Calendrier surchargé");
    expect(development).not.toContain(getRaceLoadRuleDescription(6));
    expect(development).not.toContain("Calendrier surchargé");
    expect(development).not.toContain("bg-red-100");
  });

  it("permet de modifier la sélection et les rôles existants dans le même formulaire", () => {
    const markup = renderToStaticMarkup(
      <form>
        <RaceRosterSelector
          riders={[{ ...rider, isSelected: true, isAvailable: false, currentRole: "leader" }]}
          minimum={1}
          maximum={2}
          jersey={FREE_AGENT_RIDER_JERSEY}
          isStageRace={true}
          selectionOnly
          allowRoleEditing
          submitLabel="Enregistrer la composition"
        />
      </form>,
    );

    expect(markup).toContain('name="riderIds"');
    expect(markup).toContain("checked");
    expect(markup).toContain("Rôle en course");
    expect(markup).toContain(`${rider.riderId}:leader`);
    expect(markup).toContain("rôles généraux de la course");
    expect(markup).toContain("disabled");
  });

  it("garde inscrit le leader annoncé en conférence même si sa case est verrouillée", () => {
    const markup = renderToStaticMarkup(
      <form>
        <RaceRosterSelector
          riders={[{ ...rider, isSelected: true }]}
          minimum={1}
          maximum={2}
          jersey={FREE_AGENT_RIDER_JERSEY}
          isStageRace={true}
          selectionOnly
          lockedRiderIds={[rider.riderId]}
        />
      </form>,
    );

    expect(markup).toContain("Leader annoncé en conférence");
    expect(markup).toContain(
      `type="hidden" name="riderIds" value="${rider.riderId}"`,
    );
  });

  it("coche seulement les gardes disponibles du leader sélectionné dans la limite des places", () => {
    const leader: RaceRosterOption = {
      ...rider,
      riderId: "leader",
      squadStatus: "co_leader",
    };
    const guard: RaceRosterOption = {
      ...rider,
      riderId: "guard",
      squadStatus: "close_guard",
      protectedLeaderId: leader.riderId,
    };
    const riders: RaceRosterOption[] = [
      { ...guard, riderId: "other-guard", protectedLeaderId: "other-leader" },
      { ...guard, riderId: "other-status", squadStatus: "lieutenant" },
      { ...guard, riderId: "unavailable", isAvailable: false },
      { ...guard, riderId: "locked" },
      {
        ...guard,
        riderId: "conflict",
        conflict: { raceSlug: "autre-course", raceName: "Autre course", startDay: 12, endDay: 12 },
      },
      guard,
      { ...guard, riderId: "extra-guard" },
      leader,
    ];
    const selection = {
      selectedIds: [rider.riderId],
      rider: leader,
      riders,
      isRiderLocked: (riderId: string) => riderId === "locked",
    };

    expect(toggleRaceRosterSelection({ ...selection, maximum: 4 })).toEqual([
      rider.riderId, "leader", "guard", "extra-guard",
    ]);
    expect(toggleRaceRosterSelection({ ...selection, maximum: 3 })).toEqual([
      rider.riderId, "leader", "guard",
    ]);
    expect(toggleRaceRosterSelection({ ...selection, maximum: 2 })).toEqual([
      rider.riderId, "leader",
    ]);
  });

  it("laisse modifier les coches une par une et retrouve la garde si le leader est recoché", () => {
    const leader: RaceRosterOption = {
      ...rider,
      riderId: "leader",
      squadStatus: "absolute_leader",
    };
    const guard: RaceRosterOption = {
      ...rider,
      riderId: "guard",
      squadStatus: "close_guard",
      protectedLeaderId: leader.riderId,
    };
    const options = {
      riders: [leader, guard, rider],
      maximum: 4,
      isRiderLocked: () => false,
    };

    const initialSelection = toggleRaceRosterSelection({ ...options, selectedIds: [], rider: leader });
    expect(initialSelection).toEqual(["leader", "guard"]);
    const withoutGuard = toggleRaceRosterSelection({ ...options, selectedIds: initialSelection, rider: guard });
    expect(withoutGuard).toEqual(["leader"]);
    expect(toggleRaceRosterSelection({ ...options, selectedIds: withoutGuard, rider })).toEqual([
      "leader", rider.riderId,
    ]);
    const withoutLeader = toggleRaceRosterSelection({ ...options, selectedIds: initialSelection, rider: leader });
    expect(withoutLeader).toEqual(["guard"]);
    expect(toggleRaceRosterSelection({ ...options, selectedIds: withoutLeader, rider: leader })).toEqual([
      "guard", "leader",
    ]);
    const emptySelection = toggleRaceRosterSelection({ ...options, selectedIds: withoutGuard, rider: leader });
    expect(toggleRaceRosterSelection({ ...options, selectedIds: emptySelection, rider: leader })).toEqual([
      "leader", "guard",
    ]);
  });

  it("trie les coureurs par statistique dans les deux sens", () => {
    const strongerClimber = {
      ...rider,
      riderId: "00000000-0000-4000-8000-000000000002",
      firstName: "Lina",
      lastName: "Durand",
      mountain: 84,
      breakaway: 65,
    } satisfies RaceRosterOption;

    expect(
      sortAndFilterRaceRosterOptions({
        riders: [rider, strongerClimber],
        sortKey: "mountain",
        sortDirection: "descending",
        hideConflicting: false,
      }).map((option) => option.riderId),
    ).toEqual([strongerClimber.riderId, rider.riderId]);

    expect(
      sortAndFilterRaceRosterOptions({
        riders: [rider, strongerClimber],
        sortKey: "breakaway",
        sortDirection: "ascending",
        hideConflicting: false,
      }).map((option) => option.riderId),
    ).toEqual([strongerClimber.riderId, rider.riderId]);
  });

  it("masque les conflits sans faire disparaître un coureur déjà sélectionné", () => {
    const conflictingRider = {
      ...rider,
      riderId: "00000000-0000-4000-8000-000000000003",
      firstName: "Noah",
      lastName: "Bernard",
      isAvailable: false,
      conflict: {
        raceSlug: "course-concurrente",
        raceName: "Course concurrente",
        startDay: 12,
        endDay: 14,
      },
    } satisfies RaceRosterOption;

    expect(
      sortAndFilterRaceRosterOptions({
        riders: [conflictingRider, rider],
        sortKey: "roster",
        sortDirection: "descending",
        hideConflicting: true,
      }).map((option) => option.riderId),
    ).toEqual([rider.riderId]);

    expect(
      sortAndFilterRaceRosterOptions({
        riders: [conflictingRider, rider],
        sortKey: "roster",
        sortDirection: "descending",
        hideConflicting: true,
        selectedRiderIds: new Set([conflictingRider.riderId]),
      }).map((option) => option.riderId),
    ).toEqual([conflictingRider.riderId, rider.riderId]);
  });

  it("combine le groupe, le tri et les conflits tout en gardant les coches hors groupe", () => {
    const selected = { ...rider, riderId: "selected", isSelected: true, mountain: 71 };
    const conflicting = {
      ...rider,
      riderId: "busy",
      isAvailable: false,
      conflict: { raceSlug: "autre-course", raceName: "Autre course", startDay: 4, endDay: 4 },
    };

    expect(sortAndFilterRaceRosterOptions({
      riders: [selected, rider, conflicting, { ...rider, riderId: "unrelated" }],
      sortKey: "mountain",
      sortDirection: "descending",
      hideConflicting: true,
      groupRiderIds: new Set([rider.riderId, "busy"]),
      selectedRiderIds: new Set(["selected"]),
    }).map(({ riderId }) => riderId)).toEqual([rider.riderId, "selected"]);
  });

  it("trie les JDC disputés sans confondre zéro, projections et données manquantes", () => {
    const options: RaceRosterOption[] = [
      { ...rider, riderId: "unknown", seasonRaceDays: undefined, projectedSeasonRaceDays: 2 },
      { ...rider, riderId: "ten", seasonRaceDays: 10 },
      { ...rider, riderId: "zero", seasonRaceDays: 0, projectedSeasonRaceDays: 20 },
      { ...rider, riderId: "another-zero", seasonRaceDays: 0 },
    ];
    const sortedIds = (sortDirection: "ascending" | "descending") =>
      sortAndFilterRaceRosterOptions({
        riders: options,
        sortKey: "seasonRaceDays",
        sortDirection,
        hideConflicting: false,
      }).map(({ riderId }) => riderId);

    expect(sortedIds("ascending")).toEqual(["zero", "another-zero", "ten", "unknown"]);
    expect(sortedIds("descending")).toEqual(["ten", "zero", "another-zero", "unknown"]);
  });

  it("borne l’affichage et distingue visuellement les niveaux de forme", () => {
    expect(formatRosterForm(103)).toBe("100");
    expect(formatRosterForm(-4)).toBe("0");
    expect(getRosterFormClasses(90)).toContain("emerald");
    expect(getRosterFormClasses(70)).toContain("amber");
    expect(getRosterFormClasses(50)).toContain("rose");
  });

  it("charge la dernière forme de la saison depuis la base", () => {
    const migration = readFileSync(
      join(
        process.cwd(),
        "supabase/migrations/20260822154500_expose_rider_form_in_race_roster_options.sql",
      ),
      "utf8",
    );
    const service = readFileSync(
      join(process.cwd(), "services/race-calendar.ts"),
      "utf8",
    );

    expect(migration).toContain("current_form numeric");
    expect(migration).toContain("order by season_day.day_number desc");
    expect(migration).toContain("coalesce(latest_condition.form, 75::numeric)");
    expect(service).toContain("form: Number(rider.current_form)");
    expect(service).toContain("climateProfile: getRiderClimateProfile({");
  });

  it("expose la note baroudeur dans les options d’inscription", () => {
    const migration = readFileSync(
      join(
        process.cwd(),
        "supabase/migrations/20260913100000_expose_breakaway_in_race_roster_options.sql",
      ),
      "utf8",
    );
    const service = readFileSync(
      join(process.cwd(), "services/race-calendar.ts"),
      "utf8",
    );

    expect(migration).toContain("breakaway integer");
    expect(migration).toContain("coalesce(rating.breakaway, 50)::integer");
    expect(service).toContain("breakaway: rider.breakaway");
  });
});
