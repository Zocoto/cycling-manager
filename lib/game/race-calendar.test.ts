import { describe, expect, it } from "vitest";

import {
  CALENDAR_RACE_PROFILES,
  RACE_CATEGORY_CODES,
  RACE_CATEGORY_STYLE,
  RACE_PROFILE_LABELS,
  getRaceProfileLabel,
  buildCalendarWeeks,
  consolidateFederationCalendarEditions,
  consolidateNationalChampionshipEvents,
  getCalendarRaceDisplayName,
  getCalendarRaceShortName,
  getEditionDayRange,
  getEffectiveSeasonDay,
  getGrandTourCalendarAccent,
  getRaceImportance,
  getRaceRegistrationDeadline,
  getRaceCategoryReputationThreshold,
  getRegistrationAvailability,
  getSeasonHalfDayIndex,
  isBeforeRegistrationDeadline,
  isCurrentTeamRegisteredForRace,
  isRaceEditionAvailableToCurrentTeam,
  isRaceEditionPast,
  isRaceRegistrationClosed,
  isRosterSelectionValid,
  isUnderfilledRaceRosterCorrectionOpen,
  matchesCalendarRaceProfile,
  type RaceCalendarEdition,
} from "./race-calendar";

describe("calendar profile filters", () => {
  it.each([
    ["sprint", null, ["flat"]],
    ["flat", "flat_hilly", ["flat", "hilly"]],
    ["hilly", "hilly_cobbles", ["hilly", "cobbles"]],
    ["hilly", "selective_cobbles", ["cobbles"]],
    ["cobbles", "sprint_cobbles", ["flat", "cobbles"]],
    ["time_trial", "hilly_cobbles", ["time_trial"]],
  ] as const)("matches the %s profile with the %s variant", (profileType, profileVariant, expected) => {
    const edition = createEdition("profile", [1]);
    edition.stages[0] = { ...edition.stages[0], profileType, profileVariant };
    expect(CALENDAR_RACE_PROFILES.filter((profile) => matchesCalendarRaceProfile(edition, profile))).toEqual(expected);
  });

  it("includes a tour only when a non-cancelled stage matches the selected profile", () => {
    const edition = createEdition("tour", [1, 2]);
    edition.stages[1].profileType = "cobbles";
    expect(matchesCalendarRaceProfile(edition, "cobbles")).toBe(true);
    edition.stages[1].status = "cancelled";
    expect(matchesCalendarRaceProfile(edition, "cobbles")).toBe(false);
  });
});

describe("race profile labels", () => {
  it("identifies hybrid road profiles while preserving unrelated sporting domains", () => {
    expect(getRaceProfileLabel({profileType:"flat",profileVariant:"flat_hilly"})).toBe("Plaine / Vallonné");
    expect(getRaceProfileLabel({profileType:"time_trial",profileVariant:"flat_hilly"})).toBe("Contre-la-montre");
    expect(getRaceProfileLabel({profileType:"hilly",profileVariant:"hilly_cobbles"})).toBe("Pavé / Vallonné");
    expect(getRaceProfileLabel({profileType:"cobbles",profileVariant:"hilly_cobbles"})).toBe("Pavé / Vallonné");
    expect(getRaceProfileLabel({profileType:"hilly"})).toBe("Vallonné");
    expect(getRaceProfileLabel({profileType:"mountain",profileVariant:"hilly_cobbles"})).toBe("Montagne");
    expect(getRaceProfileLabel({profileType:"time_trial",profileVariant:"hilly_cobbles"})).toBe("Contre-la-montre");
  });
  it("distinguishes sprint cobbles without changing the stored simulation domain", () => {
    expect(getRaceProfileLabel({profileType:"cobbles",profileVariant:"sprint_cobbles"})).toBe("Sprint / Pavé");
    expect(getRaceProfileLabel({profileType:"cobbles",profileVariant:"selective_cobbles"})).toBe("Pavés");
    expect(getRaceProfileLabel({profileType:"cobbles"})).toBe("Pavés");
    expect(getRaceProfileLabel({profileType:"time_trial",profileVariant:"sprint_cobbles"})).toBe("Contre-la-montre");
  });
  it("shows a cobbled dominance annotation without changing the sporting domain", () => {
    const stage = { profileType: "hilly" as const, profileVariant: "selective_cobbles" as const };
    expect(getRaceProfileLabel(stage)).toBe("Pavés");
    expect(stage.profileType).toBe("hilly");
    expect(getRaceProfileLabel({ profileType: "mountain", profileVariant: "selective_cobbles" })).toBe("Montagne");
    expect(getRaceProfileLabel({ profileType: "time_trial", profileVariant: "selective_cobbles" })).toBe("Contre-la-montre");
  });
  it("présente l'ancien profil sprint sous l'unique libellé Plaine", () => {
    expect(RACE_PROFILE_LABELS.flat).toBe("Plaine");
    expect(RACE_PROFILE_LABELS.sprint).toBe("Plaine");
  });
});

describe("race calendar importance", () => {
  it("falls back to the edition name only for renamed standard races from S7", () => {
    const race = { name: "Tour du Sakura", short_name: "TDS", competition_type: "standard" } as const;
    expect(getCalendarRaceShortName(6, race, "Sakura Meguri")).toBe("TDS");
    expect(getCalendarRaceShortName(7, race, "Sakura Meguri")).toBeNull();
    expect(getCalendarRaceShortName(8, race, race.name)).toBe("TDS");
    expect(getCalendarRaceShortName(8, {
      ...race, competition_type: "nations_cup", short_name: "NC",
    }, "Jeux quadriennaux")).toBe("NC");
  });

  it("préfixe uniquement les Grands Tours et sans doubler le libellé", () => {
    expect(
      getCalendarRaceDisplayName({
        name: "Boucle des Provinces",
        isGrandTour: true,
      }),
    ).toBe("Grand Tour : Boucle des Provinces");
    expect(
      getCalendarRaceDisplayName({
        name: "Grand Tour : Boucle des Provinces",
        isGrandTour: true,
      }),
    ).toBe("Grand Tour : Boucle des Provinces");
    expect(
      getCalendarRaceDisplayName({
        name: "Enfer des Dunes",
        isGrandTour: false,
      }),
    ).toBe("Enfer des Dunes");
  });

  it("classe un marqueur invalide double en Grand Tour par priorité", () => {
    expect(getRaceImportance({ isGrandTour: true, isMonument: true })).toBe(
      "grand_tour",
    );
    expect(getRaceImportance({ isGrandTour: false, isMonument: true })).toBe(
      "monument",
    );
    expect(getRaceImportance({})).toBeNull();
  });
});

describe("consolidateNationalChampionshipEvents", () => {
  it("remplace les deux liens CN par une entrée unique en J8", () => {
    const events = consolidateNationalChampionshipEvents([
      {
        id: "tt",
        dayNumber: 8,
        eventType: "national_time_trial_championships",
        title: "CN CLM",
        description: null,
        href: "/ancien-clm",
      },
      {
        id: "road",
        dayNumber: 9,
        eventType: "national_road_championships",
        title: "CN route",
        description: null,
        href: "/ancienne-route",
      },
    ]);

    expect(events).toEqual([
      expect.objectContaining({
        dayNumber: 8,
        title: "Championnats nationaux",
        href: "/jeu/championnats-nationaux",
      }),
    ]);
  });
});

describe("consolidateFederationCalendarEditions", () => {
  it("affiche une seule discipline olympique sans compter les huit séries comme huit épreuves", () => {
    const editions = Array.from({length:8},(_,i)=>({
      ...createEdition(`olympic-${i}`,[24],"late"),
      competitionType:"nations_cup" as const,name:`Jeux quadriennaux · Course en ligne · D${i+1}`,
      currentTeamInternationalRiderCount:i===1 ? 1 : 0,
    }));
    const [group] = consolidateFederationCalendarEditions(editions);
    expect(group).toMatchObject({name:"Jeux quadriennaux",currentTeamInternationalRiderCount:1,
      calendarGroup:{editionCount:1,locationLabel:"1 épreuve",profileLabel:"Montagne · Vallons · Pavés · Final plat"}});
    expect(editions[0].name).toContain("Course en ligne");
    expect(matchesCalendarRaceProfile(group, "cobbles")).toBe(true);
    expect(matchesCalendarRaceProfile(group, "time_trial")).toBe(false);
  });
  it("remplace les cinq courses de Nations Cup par une entrée unique en J24", () => {
    const editions = Array.from({ length: 5 }, (_, index) => {
      const edition = createEdition(`nations-cup-${index + 1}`, [24], "late");
      edition.competitionType = "nations_cup";
      edition.countryCode = "CH";
      edition.countryName = "Suisse";
      edition.currentTeamInternationalRiderCount = index < 3 ? 1 : 0;
      edition.stages[0].profileType = index === 4 ? "time_trial" : "hilly";
      return edition;
    });

    const consolidated = consolidateFederationCalendarEditions(editions);

    expect(consolidated).toHaveLength(1);
    expect(matchesCalendarRaceProfile(consolidated[0], "time_trial")).toBe(true);
    expect(matchesCalendarRaceProfile(consolidated[0], "mixed")).toBe(false);
    expect(consolidated[0]).toMatchObject({
      name: "Nations Cup",
      calendarHref: "/jeu/nations-cup",
      currentTeamInternationalRiderCount: 3,
      calendarGroup: {
        kind: "nations_cup",
        editionCount: 5,
      },
      stages: [expect.objectContaining({ dayNumber: 24, daySlot: "late" })],
    });
  });

  it("regroupe uniquement les CC pros et écarte les éditions juniors", () => {
    const professionalEditions = Array.from({ length: 10 }, (_, index) => {
      const edition = createEdition(
        `continental-${index + 1}`,
        [15],
        index % 2 === 0 ? "early" : "late",
      );
      edition.competitionType = "continental_championship";
      return edition;
    });
    const juniorEdition = createEdition("continental-junior", [22], "late");
    juniorEdition.competitionType = "continental_championship";
    juniorEdition.isJuniorChampionship = true;
    juniorEdition.calendarHref = "/jeu/resultats-juniors/continental-junior";

    const consolidated = consolidateFederationCalendarEditions([
      ...professionalEditions,
      juniorEdition,
    ]);

    expect(consolidated).toHaveLength(1);
    expect(consolidated[0]).toMatchObject({
      name: "Championnats continentaux",
      countryName: "International",
      countryCode: "UN",
      isJuniorChampionship: false,
      calendarHref:
        "/jeu/championnats-internationaux#championnats-continentaux",
      calendarGroup: {
        kind: "continental_championships",
        editionCount: 10,
      },
    });
    expect(consolidated.some((edition) => edition.isJuniorChampionship)).toBe(
      false,
    );
  });
});

describe("getGrandTourCalendarAccent", () => {
  it.each([
    ["IT", "italy", "Grand Tour italien", "#F0A1BB"],
    ["FR", "france", "Grand Tour français", "#F2C94C"],
    ["ES", "spain", "Grand Tour espagnol", "#E05252"],
  ] as const)(
    "associe le Grand Tour %s a son liseré national",
    (countryCode, key, label, color) => {
      expect(
        getGrandTourCalendarAccent({
          countryCode,
          isGrandTour: true,
        }),
      ).toEqual({ key, label, color });
    },
  );

  it("ne met pas en valeur une autre course Elite", () => {
    expect(
      getGrandTourCalendarAccent({
        countryCode: "FR",
        isGrandTour: false,
      }),
    ).toBeNull();
  });
});

describe("getEffectiveSeasonDay", () => {
  it("fait avancer le jour selon la date parisienne", () => {
    expect(
      getEffectiveSeasonDay({
        startsOn: "2026-07-17",
        persistedDayNumber: 1,
        parisDate: "2026-07-19",
      })
    ).toBe(3);
  });

  it("ne fait jamais reculer le jour persisté", () => {
    expect(
      getEffectiveSeasonDay({
        startsOn: "2026-07-17",
        persistedDayNumber: 8,
        parisDate: "2026-07-19",
      })
    ).toBe(8);
  });

  it("reste compris entre J1 et J28", () => {
    expect(
      getEffectiveSeasonDay({
        startsOn: "2026-07-17",
        persistedDayNumber: 1,
        parisDate: "2027-01-01",
      })
    ).toBe(28);
  });
});

describe("buildCalendarWeeks", () => {
  it("displays the fifth week and the S7 race days after J28", () => {
    const championship = createEdition("cm-test", [34], ["early"]);
    const weeks = buildCalendarWeeks([championship], 35);

    expect(weeks).toHaveLength(5);
    expect(weeks[4]).toMatchObject({ startDay: 29, endDay: 35, segments: [{ startDay: 34, endDay: 34 }] });
    expect(getEffectiveSeasonDay({ gameYear: 7, startsOn: "2027-01-01", persistedDayNumber: 28, parisDate: "2027-02-03" })).toBe(34);
    expect(getEffectiveSeasonDay({ gameYear: 7, startsOn: "2027-01-01", persistedDayNumber: 28, parisDate: "2027-02-05" })).toBe(35);
  });

  it("découpe une course traversant deux semaines", () => {
    const edition = createEdition(
      "tour-test",
      [6, 6, 7, 7, 8],
      ["early", "late", "early", "late", "early"]
    );
    const weeks = buildCalendarWeeks([
      edition,
    ]);

    expect(weeks[0].segments[0]).toMatchObject({
      startDay: 6,
      endDay: 7,
      startHalfDayIndex: 10,
      endHalfDayIndex: 13,
      continuesAfterWeek: true,
    });
    expect(weeks[1].segments[0]).toMatchObject({
      startDay: 8,
      endDay: 8,
      startsBeforeWeek: true,
    });
  });

  it("place deux courses simultanées sur deux lignes", () => {
    const weeks = buildCalendarWeeks([
      createEdition(
        "tour-a",
        [2, 2, 3],
        ["early", "late", "early"]
      ),
      createEdition(
        "tour-b",
        [2, 3, 3],
        ["late", "early", "late"]
      ),
    ]);

    expect(weeks[0].laneCount).toBe(2);
    expect(
      weeks[0].segments.map(
        (segment) => segment.lane
      )
    ).toEqual([0, 1]);
  });

  it("laisse J8 aux championnats nationaux entre les deux blocs du Giro", () => {
    const stages = [4, 4, 5, 5, 6, 6, 7, 7, 9, 9, 10, 10];
    const giro = createEdition(
      "corsa-delle-regioni",
      stages,
      stages.map((_, index) => index % 2 === 0 ? "early" : "late"),
    );
    expect(buildCalendarWeeks([giro], 35).flatMap(week =>
      week.segments.map(segment => [segment.startDay, segment.endDay]),
    )).toEqual([[4, 7], [9, 10]]);
  });

  it("condense cinq étapes de J2 matin à J4 matin", () => {
    const edition = createEdition(
      "tour-condense",
      [2, 2, 3, 3, 4],
      ["early", "late", "early", "late", "early"]
    );

    expect(getEditionDayRange(edition)).toEqual({
      startDay: 2,
      endDay: 4,
    });
    expect(
      edition.stages.map((stage) => [
        stage.dayNumber,
        stage.daySlot,
      ])
    ).toEqual([
      [2, "early"],
      [2, "late"],
      [3, "early"],
      [3, "late"],
      [4, "early"],
    ]);
  });

  it("place AM et PM dans deux sous-colonnes successives", () => {
    const weeks = buildCalendarWeeks([
      createEdition("course-am", [2], "early"),
      createEdition("course-pm", [2], "late"),
    ]);

    expect(weeks[0].laneCount).toBe(1);
    expect(weeks[0].segments.map((segment) => segment.lane)).toEqual([0, 0]);
    expect(weeks[0].segments.map((segment) => segment.startHalfDayIndex)).toEqual([
      getSeasonHalfDayIndex(2, "early"),
      getSeasonHalfDayIndex(2, "late"),
    ]);
  });

  it("n’invente pas une étape dans une demi-journée laissée vide", () => {
    const weeks = buildCalendarWeeks([
      createEdition(
        "tour-interrompu",
        [2, 3],
        ["early", "early"]
      ),
    ]);

    expect(weeks[0].segments).toHaveLength(2);
    expect(weeks[0].segments.map((segment) => segment.startHalfDayIndex)).toEqual([
      getSeasonHalfDayIndex(2, "early"),
      getSeasonHalfDayIndex(3, "early"),
    ]);
  });
});

describe("getRegistrationAvailability", () => {
  it("applique les paliers Continental 100 et Mondial 200", () => {
    expect(getRaceCategoryReputationThreshold("continental")).toBe(100);
    expect(getRaceCategoryReputationThreshold("world")).toBe(200);
    expect(getRaceCategoryReputationThreshold("national")).toBeNull();
    expect(getRaceCategoryReputationThreshold("regional")).toBeNull();
    expect(getRaceCategoryReputationThreshold("local")).toBeNull();
  });

  it("affiche les Régionales avec une identité grise dédiée", () => {
    expect(RACE_CATEGORY_STYLE.regional).toMatchObject({
      label: "Régional",
      shortLabel: "RÉG",
      background: "#D7DADD",
    });
  });

  it("affiche les Locales en blanc sans les confondre avec les Régionales", () => {
    expect(RACE_CATEGORY_STYLE.local).toMatchObject({
      label: "Local",
      shortLabel: "LOC",
      background: "#FFFFFF",
    });
  });

  it.each([
    ["continental", 100],
    ["world", 200],
  ] as const)(
    "verrouille puis ouvre une course %s exactement à %s points",
    (_categoryCode, threshold) => {
      expect(
        getRegistrationAvailability({
          policy: "open",
          closesAt: "2026-07-22T10:00:00Z",
          minimumReputation: threshold,
          reputationPoints: threshold - 1,
          now: new Date("2026-07-19T10:00:00Z"),
        })
      ).toBe("reputation_locked");

      expect(
        getRegistrationAvailability({
          policy: "open",
          closesAt: "2026-07-22T10:00:00Z",
          minimumReputation: threshold,
          reputationPoints: threshold,
          now: new Date("2026-07-19T10:00:00Z"),
        })
      ).toBe("open");
    }
  );
  it("ouvre une course nationale à réputation zéro", () => {
    expect(
      getRegistrationAvailability({
        policy: "open",
        closesAt: "2026-07-20T18:00:00Z",
        minimumReputation: 0,
        reputationPoints: 0,
        now: new Date("2026-07-19T10:00:00Z"),
      })
    ).toBe("open");
  });

  it("ferme les inscriptions à la date limite", () => {
    expect(
      getRegistrationAvailability({
        policy: "open",
        closesAt: "2026-07-19T10:00:00Z",
        minimumReputation: 0,
        reputationPoints: 0,
        now: new Date("2026-07-19T10:00:00Z"),
      })
    ).toBe("closed");
  });

  it("garde les catégories supérieures verrouillées tant que leurs critères ne sont pas fixés", () => {
    expect(
      getRegistrationAvailability({
        policy: "criteria_pending",
        closesAt: "2026-07-22T10:00:00Z",
        minimumReputation: null,
        reputationPoints: 100,
      })
    ).toBe("criteria_pending");
  });
});

describe("isRaceRegistrationClosed", () => {
  it("laisse les équipes Elite inscrites jusqu’à la clôture Elite, après la clôture des wildcards", () => {
    const edition = createEdition("elite-grand-tour", [2]);
    edition.categoryCode = "elite";
    edition.registrationPolicy = "open";
    edition.registrationClosesAt = "2026-09-12T06:00:00Z";
    edition.wildcardClosesAt = "2026-09-11T12:00:00Z";

    expect(
      getRaceRegistrationDeadline({ edition, divisionCode: "elite" }),
    ).toBe("2026-09-12T06:00:00Z");
    expect(
      getRaceRegistrationDeadline({ edition, divisionCode: "amateur" }),
    ).toBe("2026-09-11T12:00:00Z");
    expect(
      isRaceRegistrationClosed({
        edition,
        currentDayNumber: 1,
        divisionCode: "elite",
        now: new Date("2026-09-11T13:00:00Z"),
      }),
    ).toBe(false);
    expect(
      isRaceRegistrationClosed({
        edition,
        currentDayNumber: 1,
        divisionCode: "amateur",
        now: new Date("2026-09-11T13:00:00Z"),
      }),
    ).toBe(true);
  });

  it("hachure une course révolue même si sa politique n’est pas encore finalisée", () => {
    const edition = createEdition(
      "course-revolue",
      [8]
    );

    expect(
      isRaceRegistrationClosed({
        edition,
        currentDayNumber: 9,
        now: new Date(
          "2026-07-25T06:00:00Z"
        ),
      })
    ).toBe(true);
  });

  it.each(RACE_CATEGORY_CODES)(
    "ferme visuellement une course %s à son heure de gel",
    (categoryCode) => {
      const edition = createEdition(
        `course-${categoryCode}`,
        [10]
      );
      edition.categoryCode = categoryCode;
      edition.registrationPolicy = "open";
      edition.minimumReputation = 0;
      edition.registrationClosesAt =
        "2026-07-26T10:00:00Z";
      edition.wildcardClosesAt = edition.registrationClosesAt;

      expect(
        isRaceRegistrationClosed({
          edition,
          currentDayNumber: 10,
          now: new Date(
            "2026-07-26T10:00:00Z"
          ),
        })
      ).toBe(true);
    }
  );

  it("closes an Elite race at the Wild Card arbitration deadline", () => {
    const edition = createEdition("elite-j-minus-one", [10]);
    edition.categoryCode = "elite";
    edition.registrationPolicy = "open";
    edition.registrationClosesAt = "2026-07-26T18:00:00Z";
    edition.wildcardClosesAt = "2026-07-26T10:00:00Z";

    expect(
      isRaceRegistrationClosed({
        edition,
        currentDayNumber: 10,
        now: new Date("2026-07-26T10:00:00Z"),
      })
    ).toBe(true);
  });

  it("laisse nette une course dont les inscriptions sont encore ouvertes", () => {
    const edition = createEdition(
      "course-ouverte",
      [10]
    );
    edition.registrationPolicy = "open";
    edition.minimumReputation = 0;
    edition.registrationClosesAt =
      "2026-07-26T12:00:00Z";

    expect(
      isRaceRegistrationClosed({
        edition,
        currentDayNumber: 10,
        now: new Date(
          "2026-07-26T11:59:59Z"
        ),
      })
    ).toBe(false);
  });

  it("respecte l’heure de gel même si les critères ne sont pas encore finalisés", () => {
    const edition = createEdition(
      "course-criteres-en-attente",
      [10]
    );
    edition.categoryCode = "world";
    edition.registrationPolicy =
      "criteria_pending";
    edition.registrationClosesAt =
      "2026-07-26T10:00:00Z";

    expect(
      isRaceRegistrationClosed({
        edition,
        currentDayNumber: 10,
        now: new Date(
          "2026-07-26T10:00:00Z"
        ),
      })
    ).toBe(true);
  });
});

describe("isRaceEditionPast", () => {
  it("considère une course comme passée à partir du lendemain", () => {
    const edition = createEdition(
      "course-un-jour",
      [8]
    );

    expect(
      isRaceEditionPast({
        edition,
        currentDayNumber: 8,
      })
    ).toBe(false);
    expect(
      isRaceEditionPast({
        edition,
        currentDayNumber: 9,
      })
    ).toBe(true);
  });

  it("attend la fin de toutes les étapes d’un tour", () => {
    const edition = createEdition(
      "tour-trois-jours",
      [6, 7, 8]
    );

    expect(
      isRaceEditionPast({
        edition,
        currentDayNumber: 8,
      })
    ).toBe(false);
    expect(
      isRaceEditionPast({
        edition,
        currentDayNumber: 9,
      })
    ).toBe(true);
  });
});

describe("isUnderfilledRaceRosterCorrectionOpen", () => {
  it("closes a stage race from its first departure, not after its final stage", () => {
    const edition = createEdition("tour-commence", [9, 10, 11]);
    edition.stages[0]!.departureAt = "2026-07-25T12:00:00.000Z";

    expect(
      isUnderfilledRaceRosterCorrectionOpen({
        edition,
        currentDayNumber: 10,
        now: new Date("2026-07-25T12:00:00.000Z"),
      }),
    ).toBe(false);
  });

  it("allows a closed registration to be repaired until the actual departure", () => {
    const edition = createEdition("course-a-reparer", [10]);
    edition.status = "registration_closed";
    edition.stages[0]!.departureAt = "2026-07-26T12:00:00.000Z";

    expect(
      isUnderfilledRaceRosterCorrectionOpen({
        edition,
        currentDayNumber: 10,
        now: new Date("2026-07-26T11:59:59.000Z"),
      }),
    ).toBe(true);
  });
});

describe("filtres centrés sur l’équipe", () => {
  const now = new Date("2026-07-19T10:00:00Z");

  it("propose par défaut une course ouverte au niveau de réputation de l’équipe", () => {
    const edition = createEdition("course-ouverte", [4]);
    edition.categoryCode = "world";
    edition.registrationPolicy = "open";
    edition.registrationClosesAt = "2026-07-20T18:00:00Z";
    edition.minimumReputation = 20;

    expect(
      isRaceEditionAvailableToCurrentTeam({
        edition,
        reputationPoints: 20,
        now,
      })
    ).toBe(true);
    expect(
      isRaceEditionAvailableToCurrentTeam({
        edition,
        reputationPoints: 19,
        now,
      })
    ).toBe(false);
  });


  it("keeps every Elite race visible for a possible Wild Card request", () => {
    const edition = createEdition("elite-wildcard", [4]);
    edition.registrationPolicy = "open";
    edition.registrationClosesAt = "2026-07-20T18:00:00Z";
    edition.wildcardClosesAt = "2026-07-20T10:00:00Z";
    edition.minimumReputation = 999;

    expect(
      isRaceEditionAvailableToCurrentTeam({
        edition,
        reputationPoints: 0,
        now,
      })
    ).toBe(true);
  });
  it("conserve une course déjà acceptée même si ses inscriptions sont fermées", () => {
    const edition = createEdition("course-inscrite", [4]);
    edition.registrationPolicy = "closed";
    edition.currentTeamRegistration = {
      status: "accepted",
      rosterCount: 7,
    };

    expect(
      isRaceEditionAvailableToCurrentTeam({
        edition,
        reputationPoints: 0,
        now,
      })
    ).toBe(true);
  });

  it("écarte une réinscription dont la limite de retrait est dépassée", () => {
    const edition = createEdition("course-retiree", [4]);
    edition.categoryCode = "world";
    edition.registrationPolicy = "open";
    edition.registrationClosesAt = "2026-07-20T18:00:00Z";
    edition.withdrawalClosesAt = "2026-07-19T10:00:00Z";
    edition.minimumReputation = 0;
    edition.currentTeamRegistration = {
      status: "withdrawn",
      rosterCount: 0,
    };

    expect(
      isRaceEditionAvailableToCurrentTeam({
        edition,
        reputationPoints: 0,
        now,
      })
    ).toBe(false);
  });

  it("réserve Résultats / Live aux équipes réellement engagées", () => {
    const edition = createEdition("course-live", [4]);
    edition.currentTeamRegistration = {
      status: "accepted",
      rosterCount: 7,
    };
    expect(
      isCurrentTeamRegisteredForRace(edition)
    ).toBe(true);

    edition.currentTeamRegistration.rosterCount = 0;
    expect(
      isCurrentTeamRegisteredForRace(edition)
    ).toBe(false);
  });
});

describe("règles de composition et de retrait", () => {
  it.each([
    ["Elite minimum", 8, 8, 9, true],
    ["Elite sous le minimum", 7, 8, 9, false],
    ["Elite au-dessus du maximum", 10, 8, 9, false],
    ["National maximum", 6, 5, 6, true],
  ])(
    "%s",
    (_label, selectedCount, minimum, maximum, expected) => {
      expect(
        isRosterSelectionValid({
          selectedCount,
          minimum,
          maximum,
        })
      ).toBe(expected);
    }
  );

  it("autorise le retrait strictement avant le gel du créneau", () => {
    const cutoff = "2026-07-20T08:00:00Z";

    expect(
      isBeforeRegistrationDeadline(
        cutoff,
        new Date("2026-07-20T07:59:59Z")
      )
    ).toBe(true);
    expect(
      isBeforeRegistrationDeadline(
        cutoff,
        new Date("2026-07-20T08:00:00Z")
      )
    ).toBe(false);
  });
});

function createEdition(
  slug: string,
  dayNumbers: number[],
  daySlot: "early" | "late" | Array<"early" | "late"> = "early"
): RaceCalendarEdition {
  return {
    id: slug,
    raceId: `race-${slug}`,
    slug,
    name: slug,
    shortName: null,
    countryName: "France",
    countryCode: "FR",
    categoryCode: "elite",
    categoryName: "Elite",
    prestigeRank: 1,
    raceFormat: "stage_race",
    competitionType: "standard",
    registrationClosesAt: null,
    wildcardClosesAt: null,
    withdrawalClosesAt: null,
    registrationPolicy: "criteria_pending",
    minimumReputation: null,
    minimumRosterSize: 8,
    maximumRosterSize: 9,
    engagedRiderCount: 0,
    engagedRiders: [],
    currentTeamRegistration: null,
    stages: dayNumbers.map(
      (dayNumber, index) => ({
        id: `${slug}-${dayNumber}-${index + 1}`,
        dayNumber,
        stageNumber: index + 1,
        name: `Étape ${index + 1}`,
        stageType: "road",
        status: "planned",
        profileType: "mixed",
        distanceKm: 170,
        daySlot: Array.isArray(daySlot) ? daySlot[index] ?? "early" : daySlot,
        departureAt: null,
        segments: [],
      })
    ),
  };
}
