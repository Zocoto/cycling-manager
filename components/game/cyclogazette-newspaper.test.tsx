import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { CyclogazetteEdition } from "@/lib/game/cyclogazette";
import type { CyclogazetteInterviewReactionStates } from "@/lib/game/cyclogazette-interview-reactions";
import type { SecondarySponsorIdentity } from "@/lib/game/secondary-sponsor";
import { createNationalChampionRiderJersey } from "@/lib/rider-jersey";
import { LocaleProvider } from "@/components/i18n/locale-provider";

import { CyclogazetteNewspaper } from "./cyclogazette-newspaper";
import { CyclogazetteHiddenStickerGift, CyclogazetteStickerGift } from "./cyclogazette-sticker-gift";

vi.mock("@/app/jeu/gazette/actions", () => ({
  claimCyclogazetteBoosterGiftAction: vi.fn(),
  toggleCyclogazetteArticleReactionAction: vi.fn(),
}));

const teamVisual = {
  name: "Veloria Mobilités",
  logoPath: "/sponsors/veloria/logo.png",
  sponsorName: "Veloria",
  jersey: {
    primaryColor: "#1E5A46",
    secondaryColor: "#F1C84B",
    accentColor: "#FFFFFF",
    pattern: "diagonal" as const,
    status: "sponsored" as const,
    imagePath: "/sponsors/veloria/jersey.png",
  },
  jerseyArtwork: {
    kind: "sponsor" as const,
    imagePath: "/sponsors/veloria/jersey.png",
  },
  colors: {
    primary: "#1E5A46",
    secondary: "#F1C84B",
    accent: "#FFFFFF",
    background: "#F8F3E4",
    text: "#102D25",
  },
};

const secondarySponsor: SecondarySponsorIdentity = {
  id: "ardennes-outillage",
  name: "Ardennes Outillage",
  countryCode: "BE",
  countryName: "Belgique",
  prestige: 2,
  primaryColor: "#123456",
  accentColor: "#FEDCBA",
  logoVariant: "badge",
  logoPath: "/images/sponsors/ardennes-outillage/logo.webp",
};

const edition: CyclogazetteEdition = {
  id: "edition-1",
  issueNumber: 12,
  seasonName: "2",
  dayNumber: 5,
  issueDate: "2026-08-02",
  title: "La Cyclogazette",
  subtitle: "Timo Willems impose sa pointe de vitesse",
  publishedAt: "2026-08-02T18:00:00.000Z",
  content: {
    lead: {
      id: "victory-1",
      kind: "victory",
      title: "Timo Willems règne sur le Circuit de Mazurie",
      detail: "Le sprinteur de Veloria Mobilités s’impose au terme d’un final maîtrisé.",
      happenedAt: "2026-08-02T16:00:00.000Z",
      href: "/jeu/resultats/circuit-de-mazurie",
      visual: {
        person: {
          kind: "rider",
          profileKey: null,
          seed: "timo-willems",
          age: 31,
          label: "Timo Willems",
        },
        team: teamVisual,
        raceProfile: [
          {
            segmentNumber: 1,
            distanceKm: 10,
            terrain: "flat",
            averageGradientPct: 0,
            surface: "asphalt",
            prime: null,
          },
          {
            segmentNumber: 2,
            distanceKm: 10,
            terrain: "climb",
            averageGradientPct: 3.2,
            surface: "asphalt",
            prime: null,
          },
        ],
      },
    },
    raceStories: [],
    raceHighlights: [
      {
        id: "incident-1",
        kind: "race_recap",
        raceEventKind: "incident",
        title: "Une bordure piège plusieurs favoris",
        detail: "Le vent a coupé le peloton en trois groupes.",
        happenedAt: "2026-08-02T15:50:00.000Z",
        visual: {
          person: {
            kind: "rider",
            profileKey: null,
            seed: "rider-caught",
            age: 27,
            label: "Coureur piégé",
          },
          team: teamVisual,
        },
      },
    ],
    mercatoStories: [],
    reactions: [
      {
        interviewId: "interview-1",
        directorName: "Roger Letesteur",
        directorAvatarKey: null,
        teamId: "team-1",
        teamName: "Veloria Mobilités",
        raceName: "Circuit de Mazurie",
        stageName: "Circuit de Mazurie",
        question: "Quand avez-vous compris que la victoire était possible ?",
        answer: "À cinq kilomètres, toute l’équipe était encore parfaitement placée.",
        closingNote: "On savoure ce succès collectif.",
        answers: [
          {
            questionId: "win-belief",
            question: "Quand avez-vous compris que la victoire était possible ?",
            answer: "À cinq kilomètres, toute l’équipe était encore parfaitement placée.",
          },
          {
            questionId: "tactics-leader",
            question: "Comment avez-vous préparé le sprint ?",
            answer: "Le train a protégé Timo jusque dans le dernier virage.",
          },
        ],
      },
    ],
    preRacePressConferences: [
      {
        conferenceId: "conference-1",
        directorName: "Roger Letesteur",
        directorAvatarKey: null,
        teamId: "team-1",
        teamName: "Veloria Mobilités",
        raceName: "Circuit de Mazurie",
        leaderRiderId: "rider-1",
        leaderName: "Timo Willems",
        ambition: "victory",
        raceIntent: "sprint",
        publicStatement:
          "Nous venons pour gagner et toute l’équipe croit en Timo.",
        status: "settled",
        targetMet: true,
        leaderFinalRank: 1,
        reputationDelta: 8,
      },
    ],
  },
};

const roadBriefs = [
  "Une bordure piège plusieurs favoris",
  "Le peloton reprend les échappés",
  "Un équipier sauve le maillot jaune",
].map((title, index) => ({
  ...edition.content.raceHighlights[0],
  id: `brief-road-${index}`,
  title,
}));

const marketBriefs = [
  "Un sprinteur rejoint Veloria",
  "Le grimpeur belge prolonge son contrat",
  "Un jeune rouleur passe professionnel",
].map((title, index) => ({
  id: `brief-market-${index}`,
  kind: "movement" as const,
  title,
  detail: "La signature a été annoncée ce matin.",
  happenedAt: edition.publishedAt,
}));

const interviewReactions: CyclogazetteInterviewReactionStates = {
  "interview-1": {
    canReact: true,
    answers: {
      "win-belief": [{ emoji: "😂", count: 2, reactedByViewer: false }],
    },
  },
};

describe("CyclogazetteNewspaper", () => {
  it("porte le maillot distinctif dans le portrait sans remplacer le maillot du club", () => {
    const nationalEdition = structuredClone(edition);
    const person = nationalEdition.content.lead!.visual!.person;
    if (person.kind !== "rider") throw new Error("Expected a rider fixture");
    person.jersey = createNationalChampionRiderJersey({ countryCode: "NO", championshipType: "road" });
    const markup = renderToStaticMarkup(<CyclogazetteNewspaper edition={nationalEdition} />);
    expect(markup).toContain('data-national-champion-flag="no"');
    expect(markup).toContain('data-gazette-team-jersey="frontpage"');
    expect(markup).not.toContain("/images/gala/champion-jerseys/");
  });

  it("attaches the gift under the masthead and sends a claimed pack to the album", () => {
    const render = (initiallyClaimed: boolean) => renderToStaticMarkup(
      <CyclogazetteNewspaper
        edition={{ ...edition, issueNumber: 114, issueDate: "2026-11-07", dayNumber: 2 }}
        stickerGift={<CyclogazetteStickerGift editionId={edition.id} sourceSeason={4} initiallyClaimed={initiallyClaimed} />}
      />,
    );

    const available = render(false);
    const masthead = available.indexOf("</header>");
    const gift = available.indexOf('data-cyclogazette-sticker-gift="available"');
    expect(gift).toBeGreaterThan(masthead);
    expect(gift).toBeLessThan(available.indexOf('data-gazette-column="lead"'));
    expect(available).toContain("Récupérer ma pochette");
    expect(available).not.toContain("/jeu/album?onglet=boosters");

    const claimed = render(true);
    expect(claimed).toContain('data-cyclogazette-sticker-gift="claimed"');
    expect(claimed).toContain('href="/jeu/album?onglet=boosters"');
    expect(claimed).not.toContain("Récupérer ma pochette");
  });

  it("embeds the hidden gift as a captionless masthead sticker and links claimed gifts to the album", () => {
    const render = (initiallyClaimed: boolean) => renderToStaticMarkup(
      <CyclogazetteNewspaper
        edition={edition}
        stickerHunt={<CyclogazetteHiddenStickerGift editionId={edition.id} initiallyClaimed={initiallyClaimed} />}
      />,
    );

    const available = render(false);
    const sticker = available.indexOf('data-cyclogazette-sticker-hunt="available"');
    expect(sticker).toBeGreaterThan(available.indexOf("<h1"));
    expect(sticker).toBeLessThan(available.indexOf("</header>"));
    expect(available).toContain('aria-label="Vignette de la Gazette"');
    expect(available).toContain('data-cyclo-stickers-icon="vashadze-sticker"');
    expect(available).not.toContain("Booster ajouté à ton album.");
    expect(available).not.toContain("Récupérer ma pochette");
    expect(available).not.toContain("/jeu/album?onglet=boosters");

    const claimed = render(true);
    expect(claimed).toContain('data-cyclogazette-sticker-hunt="claimed"');
    expect(claimed).toContain('href="/jeu/album?onglet=boosters"');
    expect(claimed).not.toContain('aria-label="Vignette de la Gazette"');
  });

  it("place le palmarès d'ouverture avant la Une", () => {
    const markup = renderToStaticMarkup(
      <CyclogazetteNewspaper
        edition={{ ...edition, dayNumber: 1 }}
        seasonOpeningAwards={<aside>Palmarès de la saison passée</aside>}
      />,
    );

    expect(markup.indexOf("Palmarès de la saison passée")).toBeLessThan(
      markup.indexOf('data-gazette-column="lead"'),
    );
  });

  it("habille l’édition 56 en soirée de gala et place awards puis quiz avant la Une", () => {
    const markup = renderToStaticMarkup(
      <CyclogazetteNewspaper
        edition={{ ...edition, issueNumber: 56, dayNumber: 28 }}
        seasonOpeningAwards={<aside>Les cinq lauréats</aside>}
        seasonQuizSection={<aside>Le grand quiz de la saison 2</aside>}
      />,
    );

    expect(markup).toContain('data-gazette-theme="gala"');
    expect(markup).toContain('data-gazette-gala-lights="true"');
    expect(markup).toContain("Édition spéciale · Soirée de gala");
    expect(markup).toContain("LA CYCLOGAZETTE GALA");
    expect(markup).toContain("--gazette-paper:#080C16");
    expect(markup.indexOf("Les cinq lauréats")).toBeLessThan(
      markup.indexOf("Le grand quiz de la saison 2"),
    );
    expect(markup.indexOf("Le grand quiz de la saison 2")).toBeLessThan(
      markup.indexOf('data-gazette-column="lead"'),
    );
  });

  it("publie la Une Nations Cup, les mouvements et conserve le teaser Halloween", () => {
    const markup = renderToStaticMarkup(
      <CyclogazetteNewspaper
        edition={{
          ...edition,
          dayNumber: 24,
          title: "La Cyclogazette — Spéciale Nations Cup",
          subtitle: "La France remporte la Division 1",
          content: {
            ...edition.content,
            raceHighlights: roadBriefs,
            mercatoStories: marketBriefs,
            nationsCupSpecial: {
              illustrationPath:
                "/images/cyclogazette/nations-cup-special.png",
              winner: {
                countryCode: "FR",
                countryName: "France",
                points: 184,
                wins: 2,
                podiums: 4,
              },
              promotions: [
                {
                  countryCode: "BE",
                  countryName: "Belgique",
                  currentDivision: 2,
                  projectedDivision: 1,
                  groupCode: "A",
                  points: 160,
                  divisionRank: 1,
                },
              ],
              relegations: [
                {
                  countryCode: "GB",
                  countryName: "Royaume-Uni",
                  currentDivision: 1,
                  projectedDivision: 2,
                  groupCode: null,
                  points: 72,
                  divisionRank: 20,
                },
              ],
            },
            featureStories: [
              {
                id: "event:cycling-hollow:2026-10-04",
                kind: "event_teaser",
                kicker: "Témoignages · La route après minuit",
                kickerEn: "Eyewitnesses · The road after midnight",
                title: "L’Équipier sans tête roule encore dans la nuit",
                titleEn: "The Headless Domestique still rides through the night",
                body: "Une roue orange tourne encore dans la brume.",
                bodyEn: "An orange wheel is still turning in the mist.",
              },
            ],
          },
        }}
      />,
    );

    expect(markup).toContain('data-gazette-theme="nations-cup"');
    expect(markup).toContain('data-gazette-nations-cup-frontpage="true"');
    expect(markup).toContain("France");
    expect(markup).toContain("remporte la Nations Cup");
    expect(markup).toContain("Belgique");
    expect(markup).toContain("D2 → D1");
    expect(markup).toContain("450 000 €");
    expect(markup).toContain("nations-cup-special.png");
    const cup = markup.indexOf('data-gazette-nations-cup-frontpage="true"');
    for (const story of [...roadBriefs, ...marketBriefs]) {
      expect(markup.indexOf(story.title)).toBeGreaterThan(cup);
      expect(markup.split(story.title)).toHaveLength(2);
    }
    expect(markup).toContain("L’Équipier sans tête roule encore dans la nuit");
    expect(markup).toContain('data-gazette-halloween-teaser="true"');
    expect(markup).toContain("#E8751A");
    expect(markup).toContain(
      "Dossier Halloween · La rédaction garde les lumières allumées",
    );
    expect(markup).toContain('href="/jeu/nations-cup"');
  });

  it("met la course et le vainqueur en Une avec le maillot de son équipe", () => {
    const markup = renderToStaticMarkup(
      <CyclogazetteNewspaper edition={edition} />,
    );

    expect(markup).toContain('data-gazette-column="lead"');
    expect(markup).toContain('data-gazette-column="road"');
    expect(markup).not.toContain('data-gazette-column="market"');
    expect(markup).not.toContain("Les vainqueurs des étapes");
    expect(markup).toContain("Timo Willems règne sur le Circuit de Mazurie");
    expect(markup).toContain("Maillot vainqueur · Veloria Mobilités");
    expect(markup).toContain("Maillot de Veloria Mobilités");
    expect(markup).toContain("Les forçats de la route");
    expect(markup).toContain("Incident de course");
    expect(markup).not.toContain('href="#gazette-road"');
    expect(markup).not.toContain('href="#gazette-market"');
    expect(markup).not.toContain('data-secondary-sponsor-logo="true"');
  });

  it("affiche le sponsor secondaire aux placements et couleurs choisis sur la Une et les cartes victoire", () => {
    const lead = {
      ...edition.content.lead!,
      visual: {
        ...edition.content.lead!.visual!,
        team: {
          ...teamVisual,
          secondarySponsor,
          secondaryLogoPlacement: {
            xPercent: 62,
            yPercent: 44,
            scale: 0.75,
            rotationDegrees: -8,
            colorMode: "white" as const,
          },
        },
      },
    };
    const markup = renderToStaticMarkup(
      <CyclogazetteNewspaper
        edition={{
          ...edition,
          content: {
            ...edition.content,
            lead,
            raceStories: [{
              ...lead,
              id: "victory-2",
              title: "Une deuxième victoire",
              visual: {
                ...lead.visual,
                team: {
                  ...lead.visual.team,
                  secondaryLogoPlacement: {
                    xPercent: 38,
                    yPercent: 57,
                    scale: 1.15,
                    rotationDegrees: 12,
                    colorMode: "black",
                  },
                },
              },
            }],
          },
        }}
      />,
    );

    const frontPageJersey = markup.match(/<div data-gazette-team-jersey="frontpage"[\s\S]*?<\/div>/)?.[0];
    const compactJersey = markup.match(/<div data-gazette-team-jersey="compact"[\s\S]*?<\/div>/)?.[0];

    expect(markup).toContain("Les vainqueurs des étapes");
    expect(markup.indexOf("Une deuxième victoire")).toBeGreaterThan(markup.indexOf("Les vainqueurs des étapes"));
    expect(markup.match(/data-secondary-sponsor-logo="true"/g)).toHaveLength(2);
    for (const jersey of [frontPageJersey, compactJersey]) {
      expect(jersey).toContain('alt="Maillot de Veloria Mobilités"');
      expect(jersey).toContain('src="/images/sponsors/ardennes-outillage/logo.webp"');
      expect(jersey).toContain('alt="Logo de Ardennes Outillage"');
      expect(jersey).toContain("relative shrink-0 overflow-hidden");
      expect(jersey).toContain("h-full w-full object-contain");
    }
    expect(frontPageJersey).toContain("left:62%;top:44%;transform:translate(-50%, -50%) rotate(-8deg) scale(0.75)");
    expect(frontPageJersey).toContain('data-secondary-logo-color="white"');
    expect(frontPageJersey).toContain("brightness(0) invert(1)");
    expect(frontPageJersey).toContain('sizes="112px"');
    expect(frontPageJersey).toContain("h-28 w-24");
    expect(frontPageJersey).toContain("sm:h-32 sm:w-28");
    expect(frontPageJersey).toContain("drop-shadow-[0_12px_12px_rgba(36,31,24,.28)]");

    expect(compactJersey).toContain("left:38%;top:57%;transform:translate(-50%, -50%) rotate(12deg) scale(1.15)");
    expect(compactJersey).toContain('data-secondary-logo-color="black"');
    expect(compactJersey).not.toContain("invert(1)");
    expect(compactJersey).toContain('sizes="56px"');
    expect(compactJersey).toContain("h-16 w-14");
    expect(compactJersey).toContain("drop-shadow-[0_8px_8px_rgba(36,31,24,.25)]");
  });

  it("présente la Une avant les deux couloirs et réserve les autres brèves aux suites", () => {
    const issue = structuredClone(edition);
    issue.content.raceHighlights = roadBriefs;
    issue.content.mercatoStories = marketBriefs;
    const markup = renderToStaticMarkup(<CyclogazetteNewspaper edition={issue} />);
    const lead = markup.indexOf('data-gazette-column="lead"');
    const road = markup.indexOf('data-gazette-column="road"');
    const market = markup.indexOf('data-gazette-column="market"');
    expect(lead).toBeGreaterThan(-1);
    expect(road).toBeGreaterThan(lead);
    expect(market).toBeGreaterThan(road);
    expect(markup.slice(lead, road)).toContain(issue.content.lead!.title);

    const roadFollowUp = markup.indexOf('id="gazette-road"');
    const marketFollowUp = markup.indexOf('id="gazette-market"');
    expect(roadFollowUp).toBeGreaterThan(market);
    expect(marketFollowUp).toBeGreaterThan(market);
    const roadColumn = markup.slice(road, market);
    const marketColumn = markup.slice(market, Math.min(roadFollowUp, marketFollowUp));
    expect(roadColumn).toContain("Les forçats de la route");
    expect(marketColumn).toContain("Le carnet du mercato");
    expect(roadColumn).toContain('href="#gazette-road"');
    expect(marketColumn).toContain('href="#gazette-market"');
    for (const story of roadBriefs.slice(0, 2)) expect(roadColumn).toContain(story.title);
    for (const story of marketBriefs.slice(0, 2)) expect(marketColumn).toContain(story.title);
    expect(markup.slice(roadFollowUp)).toContain("Ceux qui ont animé la course");
    expect(markup.slice(roadFollowUp)).toContain(roadBriefs[2].title);
    expect(markup.slice(marketFollowUp)).toContain(marketBriefs[2].title);
    for (const story of [...roadBriefs, ...marketBriefs]) {
      expect(markup.split(story.title)).toHaveLength(2);
    }
  });

  it.each([roadBriefs[0], marketBriefs[0]])("évite de répéter le sujet de la Une dans son couloir ($kind)", (lead) => {
    const issue = structuredClone(edition);
    issue.subtitle = lead.title;
    issue.content.lead = lead;
    issue.content.raceHighlights = lead.kind === "race_recap" ? [lead] : [];
    issue.content.mercatoStories = lead.kind === "movement" ? [lead] : [];
    const markup = renderToStaticMarkup(<CyclogazetteNewspaper edition={issue} />);
    expect(markup.split(lead.title)).toHaveLength(2);
    expect(markup).toContain('data-gazette-column="lead"');
    expect(markup).not.toContain('data-gazette-column="road"');
    expect(markup).not.toContain('data-gazette-column="market"');
    expect(markup).not.toContain("Vainqueur à la Une");
  });

  const guestColumn = {
    id: "guest-1", title: "Les pavés vus de la voiture", teamName: "Veloria",
    sponsorName: null, buildingLevel: 2, body: "Nous avons reconnu les secteurs pavés de la prochaine classique.",
  };

  it("donne la Une à la première tribune publiée et conserve chaque victoire une seule fois", () => {
    const issue = structuredClone(edition);
    const winner = issue.content.lead!;
    issue.subtitle = winner.title;
    issue.content.raceStories = [winner, { ...winner, id: "victory-2", title: "Un autre vainqueur" }];
    issue.content.mediaArticles = [guestColumn, { ...guestColumn, id: "guest-2", title: "Dans la roue des juniors" }];
    const html = renderToStaticMarkup(<CyclogazetteNewspaper edition={issue} />);
    const front = html.indexOf('data-gazette-column="lead"');
    expect(html.indexOf(guestColumn.title)).toBeGreaterThan(front);
    expect(html.indexOf(guestColumn.title)).toBeLessThan(html.indexOf(winner.title));
    expect(html.indexOf("Dans la roue des juniors")).toBeLessThan(html.indexOf("Un autre vainqueur"));
    for (const unique of ['id="article-guest-1"', 'id="article-guest-2"', winner.title, "Un autre vainqueur", 'data-gazette-finish="sponsored"']) {
      expect(html.split(unique)).toHaveLength(2);
    }
    expect(html).not.toContain("Vainqueur à la Une");
    expect(html).toContain("Timo Willems lève les bras à l’arrivée");
    expect(html).toContain('href="/sponsors/veloria/jersey.png"');
  });

  it.each([null, marketBriefs[0], roadBriefs[0]])("garde la tribune en Une sans victoire, avec ou sans brève", (lead) => {
    const issue = structuredClone(edition);
    issue.content.lead = lead;
    issue.content.raceHighlights = [];
    issue.content.mediaArticles = [guestColumn];
    issue.subtitle = guestColumn.title;
    const html = renderToStaticMarkup(<CyclogazetteNewspaper edition={issue} />);
    expect(html.split(guestColumn.title)).toHaveLength(2);
    if (lead) expect(html.split(lead.title)).toHaveLength(2);
    expect(html).not.toContain("data-gazette-finish");
    expect(html).not.toContain("Vainqueur à la Une");
  });

  it.each([guestColumn.body.repeat(12), Array(8).fill("Passage pavé.").join("\n")])(
    "affiche la tribune en texte brut intégralement dès la Une",
    (body) => {
      const issue = structuredClone(edition);
      issue.content.mediaArticles = [{ ...guestColumn, body }];
      const html = renderToStaticMarkup(<CyclogazetteNewspaper edition={issue} />);
      const cover = html.match(/<article id="article-guest-1"[\s\S]*?<\/article>/)?.[0] ?? "";
      expect(cover).toContain("À la Une");
      expect(cover).toContain(guestColumn.title);
      expect(cover).toContain("Carte blanche · Veloria");
      expect(cover).toContain(body);
      expect(cover).not.toContain("<details");
    },
  );

  it("garde la mise en forme et l’ancre de la tribune longue sans résumé repliable", () => {
    const issue = structuredClone(edition);
    issue.content.mediaArticles = [{
      ...guestColumn,
      body: "Corps de secours à ne pas afficher",
      blocks: [{ type: "text", font: "serif", content: [
        { text: guestColumn.body.repeat(12) },
        { text: "Dernier secteur", bold: true },
      ] }],
    }];
    const html = renderToStaticMarkup(<CyclogazetteNewspaper edition={issue} />);
    const cover = html.match(/<article id="article-guest-1"[\s\S]*?<\/article>/)?.[0] ?? "";
    expect(cover).not.toContain("<details");
    expect(cover).toContain(guestColumn.body.repeat(12));
    expect(cover).toContain("<strong>Dernier secteur</strong>");
    expect(html).not.toContain("Corps de secours");
  });

  it("met les deux illustrations en Une et conserve le vainqueur une seule fois dans les résultats", () => {
    const issue = structuredClone(edition);
    const image = (assetId: string, caption: string) => ({
      type: "image" as const, assetId, align: "wide" as const, width: 900, height: 600, alt: caption, caption,
      src: `/api/game/media-center/images/ed13be3d-2f4d-40ec-8d75-b0caf29593aa/${assetId}.webp`,
    });
    issue.content.mediaArticles = [{
      ...guestColumn,
      blocks: [
        image("cf78fb50-2f4d-40ec-8d75-b0caf29593aa", "Premier secteur"),
        { type: "text", font: "default", content: [{ text: guestColumn.body, italic: true }] },
        image("73cd047b-2f4d-40ec-8d75-b0caf29593aa", "La ligne droite"),
      ],
    }];
    const html = renderToStaticMarkup(
      <LocaleProvider initialLocale="en"><CyclogazetteNewspaper edition={issue} /></LocaleProvider>,
    );
    const cover = html.match(/<article id="article-guest-1"[\s\S]*?<\/article>/)?.[0] ?? "";
    expect(cover).toContain("Guest column · Veloria");
    expect(cover).not.toContain("<details");
    expect(cover).toContain(`<em>${guestColumn.body}</em>`);
    expect(cover.match(/<figure/g)).toHaveLength(2);
    expect(cover).toMatch(/Premier secteur<\/figcaption>[\s\S]*La ligne droite<\/figcaption>/);
    const results = html.indexOf("Today's stage winners".replace("'", "&#x27;"));
    expect(results).toBeGreaterThan(html.indexOf("La ligne droite"));
    expect(html.indexOf('data-gazette-finish="sponsored"')).toBeGreaterThan(results);
    expect(html.match(/data-gazette-finish="sponsored"/g)).toHaveLength(1);
  });

  it("affiche l’arrivée en anglais et ne fabrique pas de portrait si le coureur est absent", () => {
    const html = renderToStaticMarkup(
      <LocaleProvider initialLocale="en"><CyclogazetteNewspaper edition={edition} /></LocaleProvider>,
    );
    expect(html).toContain("Timo Willems raises both arms at the finish");
    expect(html).toContain("FINISH");
    const archive = structuredClone(edition);
    delete archive.content.lead!.visual;
    const older = renderToStaticMarkup(<CyclogazetteNewspaper edition={archive} />);
    expect(older).toContain(archive.content.lead!.title);
    expect(older).not.toContain("data-gazette-finish");
  });

  it("affiche les réactions propres à chaque article et respecte les restrictions du lecteur", () => {
    const articleEdition = {
      ...edition,
      content: {
        ...edition.content,
        mediaArticles: [{
          id: "media-1",
          title: "Tribune du DS",
          body: "Le peloton est prêt.",
          teamName: "Veloria",
          sponsorName: null,
          buildingLevel: 1,
        }],
        featureStories: [{
          id: "feature-1",
          kind: "injury" as const,
          kicker: "Le carnet",
          kickerEn: "The notebook",
          title: "Retour prochain",
          titleEn: "Coming back soon",
          body: "Le coureur reprend l’entraînement.",
          bodyEn: "The rider is training again.",
          href: "/jeu/coureurs/rider-1",
        }],
      },
    };
    const markup = renderToStaticMarkup(
      <CyclogazetteNewspaper
        edition={articleEdition}
        articleReactions={{
          canReact: true,
          articles: {
            "edition:edition-1:race:victory-1": [{ emoji: "👏", count: 4, reactedByViewer: true }],
            "media:media-1": [{ emoji: "❤️", count: 2, reactedByViewer: false }],
          },
          blockedArticleKeys: ["media:media-1"],
        }}
      />,
    );

    expect(markup).toContain('data-gazette-article-reactions="edition:edition-1:race:victory-1"');
    expect(markup).toContain('aria-label="Bravo · 4" aria-pressed="true"');
    expect(markup).toContain('data-gazette-article-reactions="edition:edition-1:joke:italy:0"');
    expect(markup).toContain('data-gazette-article-reactions="edition:edition-1:feature:feature-1"');
    expect(markup).toContain('data-gazette-article-reactions="media:media-1"');
    expect(markup).toContain("Le peloton est prêt.");
    expect(markup).toContain("Tribune du DS");
    expect(markup.indexOf("Tribune du DS")).toBeLessThan(markup.indexOf('data-gazette-column="road"'));
    expect(markup).toContain('disabled="" aria-label="J’adore · 2"');
    expect(markup).not.toMatch(/<a\b[^>]*>(?:(?!<\/a>)[\s\S])*data-gazette-article-reactions=/);
  });

  it("conserve la mise en forme et l’ordre des blocs d’une tribune illustrée", () => {
    const assetId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const src = `/api/game/media-center/images/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/${assetId}.webp`;
    const illustratedEdition: CyclogazetteEdition = {
      ...edition,
      content: {
        ...edition.content,
        mediaArticles: [{
          id: "media-illustrated",
          title: "Notre équipe à l’entraînement",
          body: "Texte brut de secours.",
          teamName: "Veloria",
          sponsorName: null,
          buildingLevel: 1,
          blocks: [
            { type: "text", font: "mono", content: [{ text: "Le départ", bold: true }] },
            { type: "image", assetId, src, width: 800, height: 400, alt: "Les coureurs au départ", caption: "La sortie du samedi", align: "right" },
            { type: "text", font: "default", content: [{ text: "Le retour <au club>", italic: true }] },
          ],
        }],
      },
    };
    const markup = renderToStaticMarkup(<CyclogazetteNewspaper edition={illustratedEdition} />);

    expect(markup).toContain('id="article-media-illustrated"');
    expect(markup.indexOf("Notre équipe à l’entraînement")).toBeLessThan(markup.indexOf("Les vainqueurs des étapes"));
    expect(markup.indexOf('data-gazette-finish="sponsored"')).toBeGreaterThan(markup.indexOf("Les vainqueurs des étapes"));
    expect(markup).toContain('font-family:var(--font-geist-mono), monospace');
    expect(markup).toContain(`<figure class="ml-auto w-full sm:w-3/4"><img alt="Les coureurs au départ"`);
    expect(markup).toContain(`src="${src}"`);
    expect(markup).toMatch(/<strong>Le départ<\/strong>[\s\S]*<figcaption[^>]*>La sortie du samedi<\/figcaption>[\s\S]*<em>Le retour &lt;au club&gt;<\/em>/);
    expect(markup).not.toContain("Texte brut de secours.");
  });

  it("affiche la question et permet de déplier toutes les réponses du DS", () => {
    const markup = renderToStaticMarkup(
      <CyclogazetteNewspaper
        edition={edition}
        interviewReactions={interviewReactions}
      />,
    );

    expect(markup).toContain(
      "Quand avez-vous compris que la victoire était possible ?",
    );
    expect(markup).toContain("Détail de l’interview");
    expect(markup).toContain("Comment avez-vous préparé le sprint ?");
    expect(markup).toContain("Le dernier mot du DS");
    expect(markup).toContain("Votre impression");
    expect(markup.match(/data-interview-answer-reactions="win-belief"/g)).toHaveLength(2);
    expect(markup).toContain("Trait d’humour · 2");
    expect(markup).toContain("Réponse marquante");
    expect(markup).toContain('aria-label="Pas d’accord"');
    expect(markup).toContain('aria-label="Pas convaincu"');
    expect(markup).toContain('aria-label="Ça fâche"');
    expect(markup).toContain('aria-label="Mauvais perdant"');
    expect(markup.match(/data-reaction-sentiment="negative"/g)).toHaveLength(
      12,
    );
  });

  it("publie les conférences d’avant-course dans l’édition du soir", () => {
    const markup = renderToStaticMarkup(
      <CyclogazetteNewspaper edition={edition} />,
    );

    expect(markup).toContain('data-pre-race-press="true"');
    expect(markup).toContain('data-pre-race-conference="conference-1"');
    expect(markup).toContain("Avant le départ");
    expect(markup).toContain("Les DS annoncent la couleur");
    expect(markup).toContain(
      "Nous venons pour gagner et toute l’équipe croit en Timo.",
    );
    expect(markup).toContain("La victoire · Miser sur le final");
    expect(markup).toContain("Promesse tenue");
    expect(markup).toContain("/jeu/coureurs/rider-1");
  });

  it("publie une réussite partielle sans annoncer une promesse tenue", () => {
    const partialEdition = { ...edition, content: { ...edition.content,
      preRacePressConferences: (edition.content.preRacePressConferences ?? []).map((conference) => ({
        ...conference, targetMet: false, leaderFinalRank: 2, reputationDelta: 3,
        achievementLevel: "partial" as const, achievementPercent: 40,
      })),
    } };
    const markup = renderToStaticMarkup(<CyclogazetteNewspaper edition={partialEdition} />);
    expect(markup).toContain("Réussite partielle · 40 %");
    expect(markup).not.toContain("Promesse tenue");
    expect(markup).toContain("classé 2e");
  });

  it("devient Cyclo Gazetta sur papier rose de J2 à J7", () => {
    const markup = renderToStaticMarkup(
      <CyclogazetteNewspaper edition={{ ...edition, dayNumber: 7 }} />,
    );

    expect(markup).toContain('data-gazette-theme="giro"');
    expect(markup).toContain("Cyclo Gazetta");
    expect(markup).toContain("Edizione rosa");
    expect(markup).toContain("Il giornale del Giro");
    expect(markup).toContain("--gazette-paper:#F2B8C6");
    expect(markup).toContain('data-gazetta-tricolore="true"');
    expect(markup).toContain("Pubblicità italiana");
    expect(markup).toContain("Pasta Passista");
    expect(markup).toContain("Cronaca rosa");
    expect(markup).toContain("Le chat Coppi neutralise le peloton");
    expect(markup).toContain("Un mécanicien gonfle un ravioli à huit bars");
    expect(markup).toContain("Une attaque déclenchée par le mot « pasta »");
  });

  it("fait tourner les réclames et les brèves italiennes selon le numéro", () => {
    const tiramisuMarkup = renderToStaticMarkup(
      <CyclogazetteNewspaper
        edition={{ ...edition, issueNumber: 13, dayNumber: 5 }}
      />,
    );
    const pizzaMarkup = renderToStaticMarkup(
      <CyclogazetteNewspaper
        edition={{ ...edition, issueNumber: 14, dayNumber: 5 }}
      />,
    );

    expect(tiramisuMarkup).toContain("Tiramisù Domestique");
    expect(tiramisuMarkup).toContain("Le bus des DS doublé par une Vespa");
    expect(tiramisuMarkup).toContain(
      "Un sprinteur porte plainte contre la tour de Pise",
    );
    expect(tiramisuMarkup).toContain(
      "Le classement général bouleversé par un tiramisù",
    );
    expect(pizzaMarkup).toContain("Pizza a Ruota");
  });

  it("adopte la maquette d’un quotidien sportif français pendant le Tour", () => {
    const markup = renderToStaticMarkup(
      <CyclogazetteNewspaper
        edition={{ ...edition, issueNumber: 12, dayNumber: 9 }}
      />,
    );

    expect(markup).toContain('data-gazette-theme="tour"');
    expect(markup).toContain('data-gazette-masthead="tour"');
    expect(markup).toContain("LA CYCLOGAZETTE");
    expect(markup).toContain("Édition spéciale");
    expect(markup).toContain("Le quotidien du Tour");
    expect(markup).toContain("--gazette-paper:#F5F4EF");
    expect(markup).toContain("--gazette-accent:#E30613");
    expect(markup).toContain('data-gazette-tricolore="france"');
    expect(markup).toContain('data-gazette-tour-rubriques="true"');
    expect(markup).toContain("Maillot jaune");
    expect(markup).toContain('data-gazette-section-title="sports-daily"');
    expect(markup).toContain('data-gazette-french-chronicle="true"');
    expect(markup).toContain("La réclame du Tour");
    expect(markup).toContain("Baguette Braquet");
    expect(markup).toContain("Une baguette se glisse dans l’échappée");
    expect(markup).toContain("Le béret déclaré plus aérodynamique qu’un casque");
    expect(markup).toContain(
      "Trois croissants attribués au classement de la montagne",
    );
  });

  it("fait tourner les histoires de chocolatine, choucroute et cassoulet", () => {
    const markup = renderToStaticMarkup(
      <CyclogazetteNewspaper
        edition={{ ...edition, issueNumber: 13, dayNumber: 15 }}
      />,
    );

    expect(markup).toContain("Croissant de l’Échappée");
    expect(markup).toContain(
      "Pain au chocolat ou chocolatine : le peloton coupé en deux",
    );
    expect(markup).toContain("La choucroute remplace le gel énergétique");
    expect(markup).toContain("Le cassoulet provoque un vent de côté");
  });

  it("retrouve la maquette classique après le Tour français", () => {
    const markup = renderToStaticMarkup(
      <CyclogazetteNewspaper edition={{ ...edition, dayNumber: 16 }} />,
    );

    expect(markup).toContain('data-gazette-theme="classic"');
    expect(markup).not.toContain('data-gazette-french-chronicle="true"');
    expect(markup).not.toContain("La réclame du Tour");
    expect(markup).toContain("--gazette-paper:#F4EBD2");
  });

  it("adopte une maquette façon quotidien sportif espagnol de J17 à J22", () => {
    const markup = renderToStaticMarkup(
      <CyclogazetteNewspaper
        edition={{ ...edition, issueNumber: 12, dayNumber: 17 }}
      />,
    );

    expect(markup).toContain('data-gazette-theme="vuelta"');
    expect(markup).toContain('data-gazette-masthead="vuelta"');
    expect(markup).toContain("CICLO MARCA");
    expect(markup).toContain("Edición roja");
    expect(markup).toContain("El diario de la Vuelta");
    expect(markup).toContain("--gazette-paper:#F5F3EE");
    expect(markup).toContain("--gazette-accent:#D71920");
    expect(markup).toContain('data-gazette-tricolore="spain"');
    expect(markup).toContain('data-gazette-tour-rubriques="vuelta"');
    expect(markup).toContain("Maillot rojo");
    expect(markup).toContain("Los favoritos");
    expect(markup).toContain('data-gazette-spanish-chronicle="true"');
    expect(markup).toContain("Publicidad de la Vuelta");
    expect(markup).toContain("Paella Pelotón");
    expect(markup).toContain(
      "Des castagnettes prises pour un dérailleur électronique",
    );
    expect(markup).toContain(
      "Le jambon ibérique passe le contrôle aérodynamique",
    );
    expect(markup).toContain(
      "Don Quichotte attaque les éoliennes du dernier col",
    );
  });

  it("fait tourner trois brèves parmi les dix histoires espagnoles", () => {
    const markup = renderToStaticMarkup(
      <CyclogazetteNewspaper
        edition={{ ...edition, issueNumber: 13, dayNumber: 22 }}
      />,
    );

    expect(markup).toContain("Tapas de Meta");
    expect(markup).toContain("Un bidon de sangria saisi avant le sprint");
    expect(markup).toContain(
      "Une paella neutralise la zone de ravitaillement",
    );
    expect(markup).toContain("Les tapas provoquent une bordure au comptoir");
    expect(markup.match(/Vuelta confidencial/g)).toHaveLength(3);
  });

  it.each([
    [143, 3, "Le campanile réclame le chrono intermédiaire"],
    [149, 9, "Le grimpeur remercie le mauvais village"],
    [157, 17, "Le panneau de l’Angliru révise ses pourcentages"],
  ] as const)("affiche les nouvelles brèves dans le numéro %i", (issueNumber, dayNumber, title) => {
    const markup = renderToStaticMarkup(
      <CyclogazetteNewspaper edition={{ ...edition, issueNumber, dayNumber }} />,
    );

    expect(markup).toContain(title);
    expect(markup.match(/Brève n° [123]/g)).toHaveLength(3);
  });

  it("affiche en anglais la même sélection de brèves du jour", () => {
    const markup = renderToStaticMarkup(
      <LocaleProvider initialLocale="en">
        <CyclogazetteNewspaper edition={{ ...edition, issueNumber: 157, dayNumber: 17 }} />
      </LocaleProvider>,
    );

    expect(markup).toContain("The Angliru sign recalculates its gradient");
    expect(markup).toContain("Forty riders and one olive tree");
    expect(markup).toContain("The Vuelta races its own echo");
  });

  it("retrouve la maquette classique après le Tour espagnol", () => {
    const markup = renderToStaticMarkup(
      <CyclogazetteNewspaper edition={{ ...edition, dayNumber: 23 }} />,
    );

    expect(markup).toContain('data-gazette-theme="classic"');
    expect(markup).not.toContain('data-gazette-spanish-chronicle="true"');
    expect(markup).not.toContain("Publicidad de la Vuelta");
  });

  it("publie les nouveaux dossiers éditoriaux avec leurs liens directs", () => {
    const markup = renderToStaticMarkup(
      <CyclogazetteNewspaper
        edition={{
          ...edition,
          content: {
            ...edition.content,
            featureStories: [
              {
                id: "startlist:1",
                kind: "startlist",
                kicker: "Start-list · J18",
                kickerEn: "Start list · Day 18",
                title: "Les favoris sortent du bois",
                titleEn: "The favourites step forward",
                body: "Une sélection ambitieuse se présente au départ.",
                bodyEn: "An ambitious selection lines up at the start.",
                href: "/jeu/courses/ruta-de-las-sierras",
              },
              {
                id: "injury:1",
                kind: "injury",
                kicker: "Carnet de convalescence",
                kickerEn: "Recovery diary",
                title: "Dans la roue de la convalescence",
                titleEn: "Following the road to recovery",
                body: "Le coureur prépare déjà son retour.",
                bodyEn: "The rider is already preparing a comeback.",
              },
            ],
          },
        }}
      />,
    );

    expect(markup).toContain('data-gazette-editorial-features="true"');
    expect(markup).toContain('data-gazette-feature-kind="startlist"');
    expect(markup).toContain('data-gazette-feature-kind="injury"');
    expect(markup).toContain("Les histoires qui préparent demain");
    expect(markup).toContain("Les favoris sortent du bois");
    expect(markup).toContain('href="/jeu/courses/ruta-de-las-sierras"');
  });

  it("reprend La Cyclogazette et son papier classique dès J8", () => {
    const markup = renderToStaticMarkup(
      <CyclogazetteNewspaper edition={{ ...edition, dayNumber: 8 }} />,
    );

    expect(markup).toContain('data-gazette-theme="classic"');
    expect(markup).toContain("La Cyclogazette");
    expect(markup).not.toContain("Cyclo Gazetta");
    expect(markup).not.toContain("Edizione rosa");
    expect(markup).not.toContain("Pubblicità italiana");
    expect(markup).not.toContain("Cronaca rosa");
    expect(markup).toContain("--gazette-paper:#F4EBD2");
  });
});
