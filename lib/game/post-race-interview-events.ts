import { seededInterviewIndex } from "@/lib/game/post-race-interview";
import type { RiderPersonalityKey } from "@/lib/game/rider-personalities";
import { getRiderMoraleBand } from "./rider-morale";
import { buildRiderCommunicationOutcome } from "./post-race-interview-communication";
import {
  RIDER_INTERVIEW_SCENARIOS,
  type RiderInterviewScenarioRequirement,
} from "./post-race-interview-rider-scenarios";
import type {
  PostRaceInterviewContext,
  ZoneMixteEvent,
  ZoneMixteEventRarity,
} from "@/lib/game/post-race-interview";

export type {
  ZoneMixteEvent,
  ZoneMixteEventChoice,
  ZoneMixteEventOutcome,
  ZoneMixteEventRarity,
  ZoneMixteEventRisk,
} from "@/lib/game/post-race-interview";

type EventRequirement =
  | "sponsor" | "road-rivalry" | "rival-sprint" | "road-race" | "podium"
  | "rider-crash" | "rider-dropped" | "rider-pursuit" | "leader-drought"
  | "arrival" | "sale" | "rival-finish" | "rider-setback" | "leader-finish-outside-top-ten";

type ZoneMixteEventDefinition = ZoneMixteEvent & {
  requires?: EventRequirement;
  family?: "general" | "rider_director_relationship";
  personality?: RiderPersonalityKey;
};

export type ZoneMixtePersonalityRider = Pick<
  PostRaceInterviewContext,
  "riderId" | "riderName" | "riderPersonalityKey" | "riderHadSetback" | "bestRank" | "wasTeamLeader" | "wasSprintLeader"
> & {
  riderMorale?: number | null;
  riderResultStatus?: "finished" | "did_not_finish" | "outside_time_limit";
  wasTeamSupport?: boolean;
};

const EVENT_DEFINITIONS: readonly ZoneMixteEventDefinition[] = [
  {
    id: "personality-discret-debrief",
    family: "rider_director_relationship",
    personality: "discret",
    requires: "rider-setback",
    rarity: "notable",
    title: "Un débrief loin des micros",
    story: "Les journalistes veulent revenir sur la course difficile de {{riderName}}. Il vous attend au bus. Comment gérez-vous le débrief ?",
    choices: [
      {
        id: "private-debrief",
        label: "En parler d’abord au bus",
        description: "Garder vos observations pour un échange en tête-à-tête.",
        impactPreview: "Conséquence cachée",
        risk: "safe",
        outcomes: [{ weight: 100, riderMoraleDelta: 2, summary: "Le débrief en privé met {{riderName}} à l’aise : +2 moral." }],
      },
      {
        id: "name-rider-publicly",
        label: "Débriefer son incident devant les micros",
        description: "Expliquer ce que vous auriez aimé voir de sa part.",
        impactPreview: "Conséquence cachée",
        risk: "balanced",
        outcomes: [{ weight: 100, riderMoraleDelta: -2, summary: "{{riderName}} se sent exposé par la critique publique : −2 moral." }],
      },
    ],
  },
  {
    id: "personality-franc-parleur-debrief",
    family: "rider_director_relationship",
    personality: "franc_parleur",
    requires: "leader-finish-outside-top-ten",
    rarity: "notable",
    title: "Mettre les choses au clair",
    story: "{{riderName}} a terminé hors du top 10 alors que l’équipe lui avait confié un rôle de leader. Il vous écoute répondre à une question sur le plan de course.",
    choices: [
      {
        id: "own-tactical-decision",
        label: "Assumer ce que vous changeriez",
        description: "Donner un exemple de décision que vous prendriez autrement.",
        impactPreview: "Conséquence cachée",
        risk: "safe",
        outcomes: [{ weight: 100, riderMoraleDelta: 2, summary: "{{riderName}} apprécie que vous assumiez vos décisions : +2 moral." }],
      },
      {
        id: "shift-blame",
        label: "Mettre l’accent sur les erreurs du coureur",
        description: "Lui demander publiquement de revoir sa façon de courir.",
        impactPreview: "Conséquence cachée",
        risk: "balanced",
        outcomes: [{ weight: 100, riderMoraleDelta: -2, summary: "{{riderName}} regrette que vous lui renvoyiez la responsabilité : −2 moral." }],
      },
    ],
  },
  {
    id: "personality-chambreur-rivalry",
    personality: "chambreur",
    requires: "road-rivalry",
    rarity: "notable",
    title: "La petite phrase",
    story: "On vous relance sur {{rivalTeamName}}. {{riderName}} vous tend le micro avec un sourire. Est-ce le moment d’envoyer une pique ?",
    choices: [
      {
        id: "stay-on-the-race",
        label: "Rester sur l’analyse de la course",
        description: "Parler de ce que vous avez observé chez les deux équipes.",
        impactPreview: "Conséquence cachée",
        risk: "safe",
        outcomes: [{ weight: 100, reputationDelta: 1, summary: "Votre analyse est bien reçue : +1 réputation." }],
      },
      {
        id: "playful-dig",
        label: "Lancer une petite pique sportive",
        description: "Défier le rival avant votre prochain rendez-vous.",
        impactPreview: "Conséquence cachée",
        risk: "bold",
        outcomes: [
          { weight: 60, reputationDelta: 3, summary: "Le chambrage fait sourire et relance la rivalité : +3 réputation." },
          { weight: 40, reputationDelta: -2, summary: "La pique passe mal auprès des supporters : −2 réputation." },
        ],
      },
    ],
  },
  {
    id: "verified-crash-debrief",
    family: "rider_director_relationship",
    requires: "rider-crash",
    rarity: "notable",
    title: "Après la chute",
    story: "{{riderName}} est tombé au km {{incidentKm}} et a terminé la course. Que lui dites-vous au pied du bus ?",
    choices: [
      {
        id: "ask-for-feelings",
        label: "Lui demander comment il a vécu la suite",
        description: "Lui demander comment il a repris la course et ce qui l’a aidé à terminer.",
        impactPreview: "Conséquence cachée",
        risk: "safe",
        outcomes: [{ weight: 100, riderMoraleDelta: 2, summary: "{{riderName}} se sent écouté après une journée difficile : +2 moral." }],
      },
      {
        id: "value-recovery",
        label: "Saluer publiquement sa persévérance",
        description: "Remercier le coureur d’avoir rejoint l’arrivée et laisser les questions sur la chute au vestiaire.",
        impactPreview: "Conséquence cachée",
        risk: "balanced",
        outcomes: [
          { weight: 65, riderMoraleDelta: 3, riderPopularityDelta: 1, summary: "{{riderName}} apprécie que son retour sur le vélo soit remarqué : +3 moral et +1 popularité." },
          { weight: 35, riderMoraleDelta: -1, summary: "{{riderName}} aurait préféré parler de la chute en privé : −1 moral." },
        ],
      },
    ],
  },
  {
    id: "rider-dropped-debrief",
    family: "rider_director_relationship",
    requires: "rider-dropped",
    rarity: "common",
    title: "Au moment de perdre la roue",
    story: "{{riderName}} a perdu le contact avec son groupe au km {{dropKm}}. Il vous demande ce que vous avez vu depuis la voiture.",
    choices: [
      {
        id: "review-the-moment",
        label: "Revoir ensemble le moment du décrochage",
        description: "Comparer ce qu’il a ressenti avec ce que le staff a vu du placement et du rythme.",
        impactPreview: "Conséquence cachée",
        risk: "safe",
        outcomes: [{ weight: 100, riderMoraleDelta: 2, summary: "Le débriefing donne à {{riderName}} un point de travail concret : +2 moral." }],
      },
      {
        id: "encourage-own-pace",
        label: "Le laisser mieux gérer son rythme",
        description: "Lui demander de prévenir la voiture dès qu’il peine à suivre le rythme.",
        impactPreview: "Conséquence cachée",
        risk: "balanced",
        outcomes: [
          { weight: 60, riderMoraleDelta: 3, summary: "{{riderName}} apprécie de pouvoir faire remonter son ressenti plus tôt : +3 moral." },
          { weight: 40, riderMoraleDelta: -1, summary: "{{riderName}} attendait une consigne plus précise de la voiture : −1 moral." },
        ],
      },
    ],
  },
  {
    id: "rider-pursuit-debrief",
    family: "rider_director_relationship",
    requires: "rider-pursuit",
    rarity: "common",
    title: "Dans le groupe de poursuite",
    story: "{{riderName}} était dans le groupe de poursuite au km {{pursuitKm}}. Qu’allez-vous lui dire au débriefing ?",
    choices: [
      {
        id: "acknowledge-the-move",
        label: "Reconnaître la prise d’initiative",
        description: "Lui demander ce qu’il avait repéré au moment où la poursuite s’est formée.",
        impactPreview: "Conséquence cachée",
        risk: "safe",
        outcomes: [{ weight: 100, riderMoraleDelta: 2, summary: "{{riderName}} apprécie que sa lecture de course soit prise au sérieux : +2 moral." }],
      },
      {
        id: "set-a-chase-rule",
        label: "Fixer une consigne plus claire pour la prochaine poursuite",
        description: "Voir avec lui quelles attaques méritent d’être suivies lors de la prochaine course.",
        impactPreview: "Conséquence cachée",
        risk: "balanced",
        outcomes: [
          { weight: 65, riderMoraleDelta: 3, summary: "La ligne de conduite convient à {{riderName}} : +3 moral." },
          { weight: 35, riderMoraleDelta: -1, summary: "{{riderName}} craint d’avoir moins de marge pour lire lui-même la course : −1 moral." },
        ],
      },
    ],
  },
  {
    id: "declared-leader-win-drought",
    family: "rider_director_relationship",
    requires: "leader-drought",
    rarity: "notable",
    title: "Toujours en quête d’une victoire",
    story: "Avant la course du jour, votre leader {{riderName}} avait disputé {{leaderDays}} jours de course en individuel cette saison, sans gagner d’étape ni de classique. Il vous demande comment vous jugez son bilan.",
    choices: [
      {
        id: "look-beyond-wins",
        label: "Faire le point sur les occasions déjà créées",
        description: "Revenir sur les finales et convenir d’un objectif intermédiaire avec lui.",
        impactPreview: "Conséquence cachée",
        risk: "safe",
        outcomes: [{ weight: 100, riderMoraleDelta: 2, summary: "Un objectif intermédiaire redonne un cap à {{riderName}} : +2 moral." }],
      },
      {
        id: "reduce-pressure",
        label: "Proposer de partager la responsabilité sur une prochaine course",
        description: "Lui proposer de partager le rôle de leader sur une course qui convient aussi à un équipier.",
        impactPreview: "Conséquence cachée",
        risk: "balanced",
        outcomes: [
          { weight: 55, riderMoraleDelta: 4, summary: "Le partage de la pression soulage {{riderName}} : +4 moral." },
          { weight: 45, riderMoraleDelta: -2, summary: "{{riderName}} y voit un signal de défiance : −2 moral." },
        ],
      },
    ],
  },
  {
    id: "confirmed-arrival-role",
    requires: "arrival",
    rarity: "common",
    title: "Le rôle de la nouvelle recrue",
    story: "{{arrivalName}} a rejoint {{teamName}} à J{{arrivalDay}}. Quel rôle comptez-vous lui donner sur ses premières courses ?",
    choices: [
      {
        id: "explain-integration",
        label: "Décrire son intégration au groupe",
        description: "Expliquer comment vous ferez évoluer son rôle au fil des courses et des briefings.",
        impactPreview: "Conséquence cachée",
        risk: "safe",
        outcomes: [{ weight: 100, reputationDelta: 1, summary: "La presse salue une intégration présentée sans précipitation : +1 réputation." }],
      },
      {
        id: "open-competition",
        label: "Annoncer que les places se joueront sur la route",
        description: "Dire que les résultats des prochaines courses aideront à fixer les rôles.",
        impactPreview: "Conséquence cachée",
        risk: "balanced",
        outcomes: [
          { weight: 60, reputationDelta: 2, summary: "La franchise sur les rôles est bien accueillie : +2 réputation." },
          { weight: 40, reputationDelta: -1, summary: "Les journalistes y lisent trop tôt une remise en cause de la hiérarchie : −1 réputation." },
        ],
      },
    ],
  },
  {
    id: "confirmed-sale-place-in-squad",
    requires: "sale",
    rarity: "common",
    title: "La place libérée",
    story: "{{departureName}} a quitté {{teamName}} à J{{departureDay}} après un transfert payant. Comptez-vous recruter un coureur qui remplit le même rôle ou confier ce rôle à un coureur de l’équipe ?",
    choices: [
      {
        id: "shout-out-and-redistribute",
        label: "Envisager une solution dans l’équipe",
        description: "Remercier le coureur et expliquer comment ses anciens équipiers pourraient prendre le relais.",
        impactPreview: "Conséquence cachée",
        risk: "safe",
        outcomes: [{ weight: 100, reputationDelta: 1, summary: "Les supporters apprécient l’hommage et la confiance accordée à l’effectif : +1 réputation." }],
      },
      {
        id: "describe-next-recruitment",
        label: "Expliquer ce que vous cherchez chez son remplaçant",
        description: "Décrire le type de coureur que vous aimeriez recruter sans citer de cible.",
        impactPreview: "Conséquence cachée",
        risk: "balanced",
        outcomes: [
          { weight: 60, reputationDelta: 2, summary: "La presse comprend la logique sportive du départ : +2 réputation." },
          { weight: 40, reputationDelta: -1, summary: "Vos propos sont lus comme une annonce de recrutement prématurée : −1 réputation." },
        ],
      },
    ],
  },
  {
    id: "opponent-same-time-debrief",
    requires: "rival-finish",
    rarity: "common",
    title: "Même temps à l’arrivée",
    story: "{{opponentName}}, de {{opponentTeam}}, a devancé {{riderName}} au classement officiel alors qu’ils sont crédités du même temps. Comment réagissez-vous à chaud ?",
    choices: [
      {
        id: "credit-the-opponent",
        label: "Saluer la place acquise par l’adversaire",
        description: "Reconnaître son résultat et garder votre analyse du final pour l’équipe.",
        impactPreview: "Conséquence cachée",
        risk: "safe",
        outcomes: [{ weight: 100, reputationDelta: 1, summary: "Le respect affiché pour le classement est apprécié : +1 réputation." }],
      },
      {
        id: "talk-through-the-finish",
        label: "Raconter comment vous aviez préparé le final",
        description: "Partager votre lecture des décisions prises avant l’arrivée.",
        impactPreview: "Conséquence cachée",
        risk: "balanced",
        outcomes: [
          { weight: 60, reputationDelta: 2, summary: "Votre lecture du final intéresse la presse : +2 réputation." },
          { weight: 40, reputationDelta: -1, summary: "Certains y entendent une justification qui minimise le résultat adverse : −1 réputation." },
        ],
      },
    ],
  },
  {
    id: "rider-confidence",
    family: "rider_director_relationship",
    rarity: "common",
    title: "Le doute derrière le sourire",
    story:
      "À l’écart des micros, {{riderName}} vous demande franchement si vous avez encore confiance en lui.",
    choices: [
      {
        id: "reassure-with-plan",
        label: "Le rassurer avec un plan précis",
        description: "Lui expliquer ce que l’équipe attend de lui sur les prochaines courses.",
        impactPreview: "Conséquence cachée",
        risk: "safe",
        outcomes: [
          { weight: 100, riderMoraleDelta: 3, summary: "Le plan concret redonne confiance à {{riderName}} : +3 moral." },
        ],
      },
      {
        id: "demand-reaction",
        label: "Exiger une réaction immédiate",
        description: "Lui rappeler que sa place se gagne sur la route.",
        impactPreview: "Conséquence cachée",
        risk: "bold",
        outcomes: [
          { weight: 35, riderMoraleDelta: 2, summary: "Le défi réveille l’orgueil de {{riderName}} : +2 moral." },
          { weight: 65, riderMoraleDelta: -3, summary: "{{riderName}} vit cette pression comme un désaveu : −3 moral." },
        ],
      },
    ],
  },
  {
    id: "public-rider-credit",
    family: "rider_director_relationship",
    rarity: "common",
    title: "À qui revient le mérite ?",
    story:
      "Un journaliste vous demande quel rôle {{riderName}} a joué dans le résultat de {{teamName}}. Que choisissez-vous de mettre en avant ?",
    choices: [
      {
        id: "credit-rider",
        label: "Mettre le coureur en lumière",
        description: "Insister sur son talent et sur la qualité de son exécution.",
        impactPreview: "Conséquence cachée",
        risk: "safe",
        outcomes: [
          { weight: 100, riderMoraleDelta: 3, riderPopularityDelta: 1, summary: "{{riderName}} apprécie cette reconnaissance publique : +3 moral et +1 popularité." },
        ],
      },
      {
        id: "credit-team",
        label: "Célébrer uniquement le collectif",
        description: "Mettre en avant le travail de l’ensemble de l’équipe.",
        impactPreview: "Conséquence cachée",
        risk: "balanced",
        outcomes: [
          { weight: 55, riderMoraleDelta: 1, reputationDelta: 1, summary: "Le discours collectif rassemble l’équipe et convient à {{riderName}} : +1 moral et +1 réputation." },
          { weight: 45, riderMoraleDelta: -2, reputationDelta: 1, summary: "Le collectif est salué, mais {{riderName}} se sent effacé : −2 moral et +1 réputation." },
        ],
      },
    ],
  },
  {
    id: "tactical-disagreement",
    family: "rider_director_relationship",
    rarity: "common",
    title: "Une consigne discutée",
    story:
      "{{riderName}} vous dit qu’il aurait aimé des consignes plus claires dans le final. Comment lui répondez-vous ?",
    choices: [
      {
        id: "review-privately",
        label: "Revoir la séquence en privé",
        description: "Reporter le débat au briefing vidéo, loin des micros.",
        impactPreview: "Conséquence cachée",
        risk: "safe",
        outcomes: [
          { weight: 100, riderMoraleDelta: 2, summary: "La discussion posée restaure la confiance de {{riderName}} : +2 moral." },
        ],
      },
      {
        id: "assert-authority",
        label: "Rappeler publiquement la hiérarchie",
        description: "Expliquer qu’une consigne doit être exécutée avant d’être débattue.",
        impactPreview: "Conséquence cachée",
        risk: "bold",
        outcomes: [
          { weight: 25, riderMoraleDelta: 1, reputationDelta: 1, summary: "{{riderName}} accepte le rappel et respecte votre franchise : +1 moral et +1 réputation." },
          { weight: 75, riderMoraleDelta: -4, summary: "{{riderName}} se sent désavoué publiquement : −4 moral." },
        ],
      },
    ],
  },
  {
    id: "domestique-recognition",
    family: "rider_director_relationship",
    rarity: "common",
    title: "Le travail invisible",
    story:
      "En zone mixte, {{riderName}} vous dit que son travail pour l’équipe passe souvent inaperçu. Comment lui répondez-vous ?",
    choices: [
      {
        id: "name-contribution",
        label: "Détailler publiquement son travail",
        description: "Nommer précisément ce qu’il a apporté à l’équipe.",
        impactPreview: "Conséquence cachée",
        risk: "safe",
        outcomes: [
          { weight: 100, riderMoraleDelta: 4, riderPopularityDelta: 1, summary: "Enfin reconnu, {{riderName}} ressort grandi de l’interview : +4 moral et +1 popularité." },
        ],
      },
      {
        id: "normal-duty",
        label: "Parler d’un travail normal",
        description: "Dire que ce travail fait partie du rôle de chaque équipier.",
        impactPreview: "Conséquence cachée",
        risk: "balanced",
        outcomes: [
          { weight: 100, riderMoraleDelta: -2, summary: "{{riderName}} a le sentiment que ses efforts sont tenus pour acquis : −2 moral." },
        ],
      },
    ],
  },
  {
    id: "training-complaint",
    family: "rider_director_relationship",
    rarity: "notable",
    title: "Le programme commence à peser",
    story:
      "{{riderName}} vous confie qu’il commence à se lasser de son programme d’entraînement. Comment réagissez-vous ?",
    choices: [
      {
        id: "listen-and-adjust",
        label: "Écouter et réévaluer le programme",
        description: "Promettre un échange avec le staff avant la prochaine séance.",
        impactPreview: "Conséquence cachée",
        risk: "safe",
        outcomes: [
          { weight: 100, riderMoraleDelta: 3, summary: "Le simple fait d’être écouté soulage {{riderName}} : +3 moral." },
        ],
      },
      {
        id: "keep-program",
        label: "Maintenir le programme",
        description: "Insister sur les bénéfices futurs de cette charge de travail.",
        impactPreview: "Conséquence cachée",
        risk: "balanced",
        outcomes: [
          { weight: 30, riderMoraleDelta: 1, summary: "{{riderName}} adhère finalement à l’objectif annoncé : +1 moral." },
          { weight: 70, riderMoraleDelta: -3, summary: "{{riderName}} repart avec le sentiment de ne pas avoir été entendu : −3 moral." },
        ],
      },
    ],
  },
  {
    id: "crash-confidence",
    family: "rider_director_relationship",
    requires: "rider-crash",
    rarity: "notable",
    title: "La peur n’est pas tout à fait partie",
    story:
      "Après sa chute, {{riderName}} vous dit qu’il a hésité à reprendre sa place dans le peloton. Comment l’aidez-vous à retrouver confiance ?",
    choices: [
      {
        id: "protect-return",
        label: "Lui laisser le temps de retrouver ses repères",
        description: "Lui proposer d’adapter ses objectifs sur les prochaines courses.",
        impactPreview: "Conséquence cachée",
        risk: "safe",
        outcomes: [
          { weight: 100, riderMoraleDelta: 3, summary: "{{riderName}} se sent protégé et compris : +3 moral." },
        ],
      },
      {
        id: "face-fear",
        label: "L’encourager à affronter immédiatement sa peur",
        description: "Lui demander de reprendre sa place dès la prochaine course.",
        impactPreview: "Conséquence cachée",
        risk: "bold",
        outcomes: [
          { weight: 30, riderMoraleDelta: 3, summary: "Le défi libère {{riderName}}, qui se sent prêt à repartir : +3 moral." },
          { weight: 70, riderMoraleDelta: -4, summary: "{{riderName}} se sent précipité vers un retour qu’il ne maîtrise pas : −4 moral." },
        ],
      },
    ],
  },
  {
    id: "transfer-rumor",
    family: "rider_director_relationship",
    rarity: "notable",
    title: "La rumeur de transfert arrive au micro",
    story:
      "Un journaliste demande si {{riderName}} pourrait rejoindre une autre équipe. Que souhaitez-vous dire sur son avenir chez {{teamName}} ?",
    choices: [
      {
        id: "affirm-place",
        label: "Réaffirmer clairement sa place",
        description: "Couper court aux rumeurs et rappeler son importance dans le projet.",
        impactPreview: "Conséquence cachée",
        risk: "safe",
        outcomes: [
          { weight: 100, riderMoraleDelta: 4, summary: "Votre confiance publique rassure profondément {{riderName}} : +4 moral." },
        ],
      },
      {
        id: "avoid-commitment",
        label: "Refuser de commenter son avenir",
        description: "Rester strictement concentré sur la course du jour.",
        impactPreview: "Conséquence cachée",
        risk: "balanced",
        outcomes: [
          { weight: 100, riderMoraleDelta: -2, summary: "L’absence de soutien nourrit les doutes de {{riderName}} : −2 moral." },
        ],
      },
    ],
  },
  {
    id: "leadership-question",
    family: "rider_director_relationship",
    rarity: "notable",
    title: "Un leader pour la suite ?",
    story:
      "Un journaliste vous demande si vous envisagez de donner à {{riderName}} un rôle de leader sur une prochaine course.",
    choices: [
      {
        id: "open-door",
        label: "Envisager de lui confier le rôle de leader",
        description: "Dire qu’il pourrait courir comme leader sur un parcours qui lui convient.",
        impactPreview: "Conséquence cachée",
        risk: "balanced",
        outcomes: [
          { weight: 75, riderMoraleDelta: 4, summary: "{{riderName}} se sent récompensé et responsabilisé : +4 moral." },
          { weight: 25, riderMoraleDelta: 2, reputationDelta: -1, summary: "{{riderName}} est ravi, même si le reste du groupe goûte peu l’annonce : +2 moral et −1 réputation." },
        ],
      },
      {
        id: "keep-hierarchy",
        label: "Maintenir la hiérarchie actuelle",
        description: "Rappeler qu’une course ne suffit pas à redistribuer les rôles.",
        impactPreview: "Conséquence cachée",
        risk: "safe",
        outcomes: [
          { weight: 100, riderMoraleDelta: -2, summary: "{{riderName}} comprend la prudence, mais repart déçu : −2 moral." },
        ],
      },
    ],
  },
  {
    id: "mistake-responsibility",
    family: "rider_director_relationship",
    rarity: "rare",
    title: "Qui porte la responsabilité ?",
    story:
      "Un journaliste estime que {{riderName}} s’est mal placé dans le final. Il vous demande si vous comptez lui en parler publiquement.",
    choices: [
      {
        id: "share-responsibility",
        label: "Assumer une responsabilité partagée",
        description: "Rappeler que les décisions et leur préparation appartiennent à toute l’équipe.",
        impactPreview: "Conséquence cachée",
        risk: "safe",
        outcomes: [
          { weight: 100, riderMoraleDelta: 3, reputationDelta: 1, summary: "Votre protection responsabilise {{riderName}} sans l’accabler : +3 moral et +1 réputation." },
        ],
      },
      {
        id: "announce-sanction",
        label: "Lui adresser un avertissement public",
        description: "Expliquer devant les micros quel point il devra améliorer.",
        impactPreview: "Conséquence cachée",
        risk: "bold",
        outcomes: [
          { weight: 20, riderMoraleDelta: 1, reputationDelta: 1, summary: "{{riderName}} accepte la remarque et promet de répondre sur la route : +1 moral et +1 réputation." },
          { weight: 80, riderMoraleDelta: -5, summary: "Humilié par l’annonce publique, {{riderName}} perd confiance : −5 moral." },
        ],
      },
    ],
  },
  {
    id: "private-promise",
    family: "rider_director_relationship",
    rarity: "rare",
    title: "Une promesse rappelée devant les caméras",
    story:
      "Devant la presse, {{riderName}} dit qu’il pensait avoir votre accord pour prendre le rôle de leader lors d’une prochaine course. Que lui répondez-vous ?",
    choices: [
      {
        id: "honor-promise",
        label: "Confirmer votre engagement",
        description: "Assumer publiquement que la parole donnée sera tenue.",
        impactPreview: "Conséquence cachée",
        risk: "balanced",
        outcomes: [
          { weight: 100, riderMoraleDelta: 5, reputationDelta: 1, summary: "{{riderName}} sait désormais qu’il peut compter sur votre parole : +5 moral et +1 réputation." },
        ],
      },
      {
        id: "deny-promise",
        label: "Nier toute promesse",
        description: "Refuser que la composition de l’équipe se décide devant les médias.",
        impactPreview: "Conséquence cachée",
        risk: "bold",
        outcomes: [
          { weight: 100, riderMoraleDelta: -5, summary: "{{riderName}} vit votre réponse comme une rupture de confiance : −5 moral." },
        ],
      },
    ],
  },
  {
    id: "open-micro",
    rarity: "common",
    title: "Le micro était encore ouvert",
    story:
      "Une remarque de {{directorName}}, destinée au seul staff, vient de partir en direct dans toute la zone mixte.",
    choices: [
      {
        id: "apologize",
        label: "Présenter des excuses",
        description: "Une prise de parole sobre pour refermer immédiatement l’incident.",
        impactPreview: "+1 réputation",
        risk: "safe",
        outcomes: [
          { weight: 100, reputationDelta: 1, summary: "Les excuses franches ont été appréciées : +1 réputation." },
        ],
      },
      {
        id: "own-the-joke",
        label: "Assumer avec humour",
        description: "Transformer la gaffe en séquence virale, au risque d’en faire un peu trop.",
        impactPreview: "70 % : +1 réputation et +2 popularité · 30 % : −1 réputation et +3 popularité",
        risk: "bold",
        outcomes: [
          { weight: 70, reputationDelta: 1, riderPopularityDelta: 2, summary: "La répartie a fait rire sans choquer : +1 réputation et +2 popularité." },
          { weight: 30, reputationDelta: -1, riderPopularityDelta: 3, summary: "La formule divise, mais elle devient virale : −1 réputation et +3 popularité." },
        ],
      },
    ],
  },
  {
    id: "mispronounced-rider",
    rarity: "common",
    title: "Un nom proprement massacré",
    story:
      "Après trois tentatives, le journaliste n’est toujours pas parvenu à prononcer le nom de {{riderName}}.",
    choices: [
      {
        id: "gentle-correction",
        label: "Le corriger gentiment",
        description: "Rendre son vrai nom au coureur sans humilier le journaliste.",
        impactPreview: "+1 réputation",
        risk: "safe",
        outcomes: [{ weight: 100, reputationDelta: 1, summary: "La correction élégante est saluée : +1 réputation." }],
      },
      {
        id: "invent-nickname",
        label: "Lui inventer un surnom",
        description: "Faire de l’erreur un nouveau surnom de supporters.",
        impactPreview: "80 % : +3 popularité · 20 % : −1 réputation et +3 popularité",
        risk: "balanced",
        outcomes: [
          { weight: 80, riderPopularityDelta: 3, summary: "Le surnom est immédiatement adopté : +3 popularité." },
          { weight: 20, reputationDelta: -1, riderPopularityDelta: 3, summary: "Le surnom plaît aux fans mais agace les puristes : −1 réputation et +3 popularité." },
        ],
      },
    ],
  },
  {
    id: "discarded-bottle",
    rarity: "common",
    title: "Le bidon qui ne devait pas être là",
    story:
      "Une photo montre un bidon de {{teamName}} abandonné bien au-delà de la zone de collecte.",
    choices: [
      {
        id: "fund-cleanup",
        label: "Financer le nettoyage",
        description: "Prendre immédiatement en charge une opération locale de ramassage.",
        impactPreview: "−1 200 € et +1 réputation",
        risk: "safe",
        outcomes: [{ weight: 100, cashDelta: -1200, reputationDelta: 1, summary: "L’opération de nettoyage coûte 1 200 € et rapporte +1 réputation." }],
      },
      {
        id: "rider-apology",
        label: "Faire témoigner le coureur",
        description: "{{riderName}} présente personnellement ses excuses.",
        impactPreview: "+1 réputation et −1 popularité",
        risk: "balanced",
        outcomes: [{ weight: 100, reputationDelta: 1, riderPopularityDelta: -1, summary: "Les excuses sont crédibles, mais le coureur perd un peu de son aura : +1 réputation et −1 popularité." }],
      },
    ],
  },
  {
    id: "young-fan-souvenir",
    rarity: "common",
    title: "Un bidon pour un petit fan",
    story:
      "Un jeune supporter de {{riderName}} s’est faufilé jusqu’à la barrière avec une demande très précise : repartir avec un souvenir.",
    choices: [
      {
        id: "signed-bottle",
        label: "Offrir un bidon signé",
        description: "Préparer un vrai souvenir au nom du jeune supporter.",
        impactPreview: "−200 €, +1 réputation et +2 popularité",
        risk: "safe",
        outcomes: [{ weight: 100, cashDelta: -200, reputationDelta: 1, riderPopularityDelta: 2, summary: "Le geste fait mouche : −200 €, +1 réputation et +2 popularité." }],
      },
      {
        id: "photo",
        label: "Improviser une photo",
        description: "Une photo avec le coureur, simple et immédiate.",
        impactPreview: "+1 popularité",
        risk: "safe",
        outcomes: [{ weight: 100, riderPopularityDelta: 1, summary: "La photo fait un heureux : +1 popularité." }],
      },
    ],
  },
  {
    id: "wheel-sucker",
    rarity: "common",
    requires: "road-rivalry",
    title: "« Suceur de roue ! »",
    story:
      "Un rival accuse {{riderName}} d’avoir passé la journée bien au chaud avant de surgir au dernier moment.",
    choices: [
      {
        id: "praise-rival",
        label: "Saluer le rival",
        description: "Désamorcer la polémique en reconnaissant la qualité de l’adversaire.",
        impactPreview: "+1 réputation et +1 popularité",
        risk: "safe",
        outcomes: [{ weight: 100, reputationDelta: 1, riderPopularityDelta: 1, summary: "La réponse sportive apaise tout le monde : +1 réputation et +1 popularité." }],
      },
      {
        id: "counterattack",
        label: "Répliquer sèchement",
        description: "Rappeler que suivre le rythme du groupe fait aussi partie de la course.",
        impactPreview: "60 % : +1 réputation et +3 popularité · 40 % : −2 réputation et +3 popularité",
        risk: "bold",
        outcomes: [
          { weight: 60, reputationDelta: 1, riderPopularityDelta: 3, summary: "La pique est jugée brillante : +1 réputation et +3 popularité." },
          { weight: 40, reputationDelta: -2, riderPopularityDelta: 3, summary: "La tension monte, mais les supporters adorent : −2 réputation et +3 popularité." },
        ],
      },
    ],
  },
  {
    id: "chase-potato-meme",
    rarity: "common",
    requires: "rider-pursuit",
    title: "La poursuite fait le tour des réseaux",
    story:
      "{{riderName}} était dans le groupe de poursuite au km {{pursuitKm}}. Un supporter a monté la séquence sur une musique dramatique et la vidéo circule déjà sur les réseaux.",
    choices: [
      {
        id: "embrace-meme",
        label: "Jouer le jeu",
        description: "Publier la vidéo depuis le compte officiel de l’équipe.",
        impactPreview: "+3 popularité",
        risk: "safe",
        outcomes: [{ weight: 100, riderPopularityDelta: 3, summary: "Le coureur devient le héros du jour : +3 popularité." }],
      },
      {
        id: "tactical-defense",
        label: "Défendre la tactique",
        description: "Expliquer calmement pourquoi cette poursuite avait du sens.",
        impactPreview: "+1 réputation",
        risk: "safe",
        outcomes: [{ weight: 100, reputationDelta: 1, summary: "L’analyse convainc les observateurs : +1 réputation." }],
      },
    ],
  },
  {
    id: "competitor-gel",
    rarity: "common",
    requires: "sponsor",
    title: "Le gel du concurrent",
    story:
      "Une photo de {{riderName}} avec un gel énergétique d’une marque concurrente circule. {{sponsorName}} vous demande comment vous comptez réagir.",
    choices: [
      {
        id: "sponsor-apology",
        label: "Présenter des excuses au sponsor",
        description: "Organiser immédiatement un nouveau contenu aux couleurs de {{sponsorName}}.",
        impactPreview: "−1 000 € et +1 réputation",
        risk: "safe",
        outcomes: [{ weight: 100, cashDelta: -1000, reputationDelta: 1, summary: "La réparation commerciale coûte 1 000 € et rapporte +1 réputation." }],
      },
      {
        id: "blind-tasting",
        label: "Lancer une dégustation à l’aveugle",
        description: "Faire de la bourde une séquence volontairement absurde.",
        impactPreview: "60 % : +3 popularité · 40 % : −1 réputation et +2 popularité",
        risk: "bold",
        outcomes: [
          { weight: 60, riderPopularityDelta: 3, summary: "La séquence devient un succès : +3 popularité." },
          { weight: 40, reputationDelta: -1, riderPopularityDelta: 2, summary: "Le sponsor goûte peu la plaisanterie : −1 réputation et +2 popularité." },
        ],
      },
    ],
  },
  {
    id: "banner-typo",
    rarity: "common",
    title: "La banderole presque parfaite",
    story:
      "Des supporters ont préparé une banderole pour {{riderName}}, mais son nom est mal orthographié. Ils lui demandent de poser devant.",
    choices: [
      {
        id: "pose-with-banner",
        label: "Poser fièrement devant",
        description: "Considérer que l’intention compte davantage que l’orthographe.",
        impactPreview: "+1 réputation et +2 popularité",
        risk: "safe",
        outcomes: [{ weight: 100, reputationDelta: 1, riderPopularityDelta: 2, summary: "La photo attendrit le public : +1 réputation et +2 popularité." }],
      },
      {
        id: "fund-reprint",
        label: "Financer une nouvelle banderole",
        description: "Offrir aux supporters une version corrigée pour la prochaine course.",
        impactPreview: "−800 € et +1 réputation",
        risk: "safe",
        outcomes: [{ weight: 100, cashDelta: -800, reputationDelta: 1, summary: "La nouvelle banderole coûte 800 € et rapporte +1 réputation." }],
      },
    ],
  },
  {
    id: "wrong-rider-congratulated",
    rarity: "common",
    title: "Ce n’était pas lui",
    story:
      "Un journaliste félicite longuement {{riderName}} pour une action réalisée par un autre coureur de {{teamName}}.",
    choices: [
      {
        id: "restore-credit",
        label: "Rendre le mérite au bon coureur",
        description: "Corriger immédiatement le récit et valoriser le collectif.",
        impactPreview: "+1 réputation et +2 popularité",
        risk: "safe",
        outcomes: [{ weight: 100, reputationDelta: 1, riderPopularityDelta: 2, summary: "L’honnêteté et l’esprit collectif sont salués : +1 réputation et +2 popularité." }],
      },
      {
        id: "play-along",
        label: "Entretenir la confusion",
        description: "Laisser le coureur improviser comme s’il y était vraiment.",
        impactPreview: "−1 réputation et +3 popularité",
        risk: "bold",
        outcomes: [{ weight: 100, reputationDelta: -1, riderPopularityDelta: 3, summary: "La scène amuse beaucoup mais manque d’élégance : −1 réputation et +3 popularité." }],
      },
    ],
  },
  {
    id: "local-specialty",
    rarity: "common",
    title: "Une spécialité locale taille peloton",
    story:
      "Les organisateurs arrivent avec {{localSpecialty}} aux proportions déraisonnables et cherchent une équipe pour l’accueillir.",
    choices: [
      {
        id: "share-public",
        label: "Partager avec le public",
        description: "Installer une dégustation improvisée devant le bus.",
        impactPreview: "−500 €, +1 réputation et +2 popularité",
        risk: "safe",
        outcomes: [{ weight: 100, cashDelta: -500, reputationDelta: 1, riderPopularityDelta: 2, summary: "La dégustation coûte 500 € et rapporte +1 réputation et +2 popularité." }],
      },
      {
        id: "charity-auction",
        label: "Organiser une vente caritative",
        description: "Mettre la pièce géante aux enchères au profit d’un club local.",
        impactPreview: "−1 000 € et +2 réputation",
        risk: "safe",
        outcomes: [{ weight: 100, cashDelta: -1000, reputationDelta: 2, summary: "L’opération coûte 1 000 € et rapporte +2 réputation." }],
      },
    ],
  },
  {
    id: "stuck-horn",
    rarity: "common",
    title: "Le klaxon refuse de se taire",
    story:
      "La voiture de {{teamName}} traverse la zone mixte avec un klaxon bloqué sur une note particulièrement autoritaire.",
    choices: [
      {
        id: "make-joke",
        label: "En faire une blague",
        description: "Prétendre qu’il s’agit du nouvel hymne officiel de l’équipe.",
        impactPreview: "80 % : +2 popularité · 20 % : −1 réputation et +2 popularité",
        risk: "balanced",
        outcomes: [
          { weight: 80, riderPopularityDelta: 2, summary: "La panne amuse la galerie : +2 popularité." },
          { weight: 20, reputationDelta: -1, riderPopularityDelta: 2, summary: "L’organisation rit moins que les supporters : −1 réputation et +2 popularité." },
        ],
      },
      {
        id: "reimburse-organizer",
        label: "Indemniser l’organisation",
        description: "Prendre en charge les désagréments causés autour du podium.",
        impactPreview: "−1 500 € et +1 réputation",
        risk: "safe",
        outcomes: [{ weight: 100, cashDelta: -1500, reputationDelta: 1, summary: "Le geste coûte 1 500 € et rapporte +1 réputation." }],
      },
    ],
  },
  {
    id: "chalk-name-typo",
    rarity: "common",
    title: "Même la route écorche son nom",
    story:
      "Le nom de {{riderName}} a été peint en lettres immenses sur la chaussée, mais pas tout à fait dans le bon ordre.",
    choices: [
      {
        id: "sign-correction",
        label: "Signer la correction",
        description: "Ajouter une flèche et une signature à côté de la faute.",
        impactPreview: "+2 popularité",
        risk: "safe",
        outcomes: [{ weight: 100, riderPopularityDelta: 2, summary: "La correction devient une photo culte : +2 popularité." }],
      },
      {
        id: "fan-contest",
        label: "Lancer un concours de supporters",
        description: "Récompenser la meilleure nouvelle inscription lors de la prochaine course.",
        impactPreview: "−500 €, +1 réputation et +1 popularité",
        risk: "safe",
        outcomes: [{ weight: 100, cashDelta: -500, reputationDelta: 1, riderPopularityDelta: 1, summary: "Le concours coûte 500 € et rapporte +1 réputation et +1 popularité." }],
      },
    ],
  },
  {
    id: "sticky-bottle-video",
    rarity: "notable",
    requires: "road-race",
    title: "Le bidon était vraiment très collant",
    story:
      "Sur une vidéo au ralenti, {{riderName}} semble s’accrocher à un bidon que lui tend la voiture de l’équipe. Un journaliste vous demande de commenter la scène.",
    choices: [
      {
        id: "acknowledge",
        label: "Reconnaître le geste",
        description: "Admettre une limite franchie dans le feu de l’action.",
        impactPreview: "−1 réputation et +1 popularité",
        risk: "safe",
        outcomes: [{ weight: 100, reputationDelta: -1, riderPopularityDelta: 1, summary: "La franchise limite les dégâts : −1 réputation et +1 popularité." }],
      },
      {
        id: "deny",
        label: "Contester l’interprétation",
        description: "Soutenir que le ralenti déforme totalement la scène.",
        impactPreview: "40 % : +1 réputation · 60 % : −2 réputation",
        risk: "bold",
        outcomes: [
          { weight: 40, reputationDelta: 1, summary: "Un autre angle de caméra vous donne raison : +1 réputation." },
          { weight: 60, reputationDelta: -2, summary: "Une deuxième vidéo ruine la défense : −2 réputation." },
        ],
      },
    ],
  },
  {
    id: "public-tactics-criticism",
    rarity: "notable",
    title: "Le coureur critique la tactique",
    story:
      "À peine descendu du vélo, {{riderName}} déclare qu’il aurait préféré courir très différemment.",
    choices: [
      {
        id: "collective-responsibility",
        label: "Assumer collectivement",
        description: "Reconnaître que le plan pouvait être meilleur sans désigner de responsable.",
        impactPreview: "+1 réputation et +1 popularité",
        risk: "safe",
        outcomes: [{ weight: 100, reputationDelta: 1, riderPopularityDelta: 1, summary: "La réponse rassemble l’équipe : +1 réputation et +1 popularité." }],
      },
      {
        id: "protect-rider",
        label: "Défendre totalement le coureur",
        description: "Prendre sur soi et reconnaître publiquement une erreur personnelle.",
        impactPreview: "−1 réputation et +4 popularité",
        risk: "balanced",
        outcomes: [{ weight: 100, reputationDelta: -1, riderPopularityDelta: 4, summary: "Le coureur sort grandi, le DS un peu moins : −1 réputation et +4 popularité." }],
      },
    ],
  },
  {
    id: "sponsor-slogan",
    rarity: "notable",
    requires: "sponsor",
    title: "Le slogan impossible de {{sponsorName}}",
    story:
      "Le sponsor demande à {{riderName}} de réciter en direct une formule publicitaire que personne n’oserait écrire sur un bidon.",
    choices: [
      {
        id: "recite-slogan",
        label: "Réciter le slogan",
        description: "Jouer le jeu commercial jusqu’au bout.",
        impactPreview: "+5 000 € et −3 popularité",
        risk: "safe",
        outcomes: [{ weight: 100, cashDelta: 5000, riderPopularityDelta: -3, summary: "Le sponsor verse 5 000 €, mais la séquence coûte −3 popularité." }],
      },
      {
        id: "improvise",
        label: "Improviser une autre formule",
        description: "Tenter de sauver l’honneur du coureur et la visibilité du sponsor.",
        impactPreview: "60 % : +1 réputation et +3 popularité · 40 % : −1 réputation et +1 popularité",
        risk: "bold",
        outcomes: [
          { weight: 60, reputationDelta: 1, riderPopularityDelta: 3, summary: "L’improvisation devient la vraie campagne : +1 réputation et +3 popularité." },
          { weight: 40, reputationDelta: -1, riderPopularityDelta: 1, summary: "Le sponsor est perplexe, les fans un peu moins : −1 réputation et +1 popularité." },
        ],
      },
    ],
  },
  {
    id: "local-charity",
    rarity: "notable",
    title: "L’association locale tend la main",
    story:
      "Une association cycliste locale sollicite {{teamName}} devant les caméras pour soutenir son prochain projet.",
    choices: [
      {
        id: "donate",
        label: "Faire un don",
        description: "Financer directement une partie du projet.",
        impactPreview: "−5 000 €, +2 réputation et +2 popularité",
        risk: "safe",
        outcomes: [{ weight: 100, cashDelta: -5000, reputationDelta: 2, riderPopularityDelta: 2, summary: "Le don coûte 5 000 € et rapporte +2 réputation et +2 popularité." }],
      },
      {
        id: "send-rider",
        label: "Envoyer le coureur",
        description: "Organiser une rencontre et une séance de vélo avec {{riderName}}.",
        impactPreview: "−1 000 €, +1 réputation et +4 popularité",
        risk: "safe",
        outcomes: [{ weight: 100, cashDelta: -1000, reputationDelta: 1, riderPopularityDelta: 4, summary: "La rencontre coûte 1 000 € et rapporte +1 réputation et +4 popularité." }],
      },
    ],
  },
  {
    id: "swapped-musette",
    rarity: "notable",
    title: "La mauvaise musette",
    story:
      "En rentrant au bus, un membre du staff de {{teamName}} découvre une musette d’une autre équipe. Elle est encore fermée.",
    choices: [
      {
        id: "return-unopened",
        label: "La restituer intacte",
        description: "Faire remettre la musette sans même regarder son contenu.",
        impactPreview: "+2 réputation",
        risk: "safe",
        outcomes: [{ weight: 100, reputationDelta: 2, summary: "Le fair-play est unanimement salué : +2 réputation." }],
      },
      {
        id: "souvenir-swap",
        label: "Proposer un échange de souvenirs",
        description: "Transformer l’erreur en troc amical entre équipes.",
        impactPreview: "70 % : Module explosivité · 30 % : −1 réputation",
        risk: "balanced",
        outcomes: [
          { weight: 70, inventoryItemKey: "acceleration-focus", inventoryItemName: "Module explosivité", summary: "L’échange vous rapporte un Module explosivité." },
          { weight: 30, reputationDelta: -1, summary: "L’équipe rivale juge l’idée déplacée : −1 réputation." },
        ],
      },
    ],
  },
  {
    id: "artisan-prototype",
    rarity: "notable",
    title: "Le prototype de l’artisan local",
    story:
      "Un artisan présente un petit appareil d’entraînement fait main. Il est étrange, mais il a manifestement travaillé toute la nuit.",
    choices: [
      {
        id: "buy-prototype",
        label: "Acheter le prototype",
        description: "Soutenir l’artisan et ramener son module au siège.",
        impactPreview: "−6 000 € et un Module explosivité",
        risk: "safe",
        outcomes: [{ weight: 100, cashDelta: -6000, inventoryItemKey: "acceleration-focus", inventoryItemName: "Module explosivité", summary: "Le prototype coûte 6 000 € et devient un Module explosivité utilisable." }],
      },
      {
        id: "promote-artisan",
        label: "Promouvoir l’artisan",
        description: "Lui offrir la visibilité de l’équipe sans acheter l’appareil.",
        impactPreview: "+1 réputation et +2 popularité",
        risk: "safe",
        outcomes: [{ weight: 100, reputationDelta: 1, riderPopularityDelta: 2, summary: "Le portrait de l’artisan touche le public : +1 réputation et +2 popularité." }],
      },
    ],
  },
  {
    id: "podium-cork",
    rarity: "notable",
    requires: "podium",
    title: "Le bouchon frappe la presse",
    story:
      "Sur le podium, un coureur de {{teamName}} ouvre une bouteille. Le bouchon touche un journaliste qui est en direct.",
    choices: [
      {
        id: "pay-cleaning",
        label: "Présenter des excuses",
        description: "Prendre en charge le nettoyage et les petits dégâts.",
        impactPreview: "−1 500 € et +1 réputation",
        risk: "safe",
        outcomes: [{ weight: 100, cashDelta: -1500, reputationDelta: 1, summary: "Les excuses et le nettoyage coûtent 1 500 € et rapportent +1 réputation." }],
      },
      {
        id: "laugh-together",
        label: "En rire avec lui",
        description: "Inviter le journaliste à rejouer la scène devant les caméras.",
        impactPreview: "60 % : +3 popularité · 40 % : −2 réputation et +3 popularité",
        risk: "bold",
        outcomes: [
          { weight: 60, riderPopularityDelta: 3, summary: "Le journaliste joue le jeu : +3 popularité." },
          { weight: 40, reputationDelta: -2, riderPopularityDelta: 3, summary: "La plaisanterie est mal reçue : −2 réputation et +3 popularité." },
        ],
      },
    ],
  },
  {
    id: "dangerous-sprint-claim",
    rarity: "notable",
    requires: "rival-sprint",
    title: "Le sprint était-il dangereux ?",
    story:
      "Après le sprint, un adversaire du même groupe affirme que {{riderName}} a changé de ligne et l’a gêné. La presse vous demande de réagir.",
    choices: [
      {
        id: "calm-response",
        label: "Apaiser le jeu",
        description: "Rappeler que les commissaires disposent des images et respecter leur décision.",
        impactPreview: "+1 réputation",
        risk: "safe",
        outcomes: [{ weight: 100, reputationDelta: 1, summary: "La retenue est appréciée : +1 réputation." }],
      },
      {
        id: "demand-video",
        label: "Réclamer la vidéo",
        description: "Défendre fermement le coureur en demandant une diffusion immédiate des images.",
        impactPreview: "55 % : +1 réputation et +2 popularité · 45 % : −2 réputation et +1 popularité",
        risk: "bold",
        outcomes: [
          { weight: 55, reputationDelta: 1, riderPopularityDelta: 2, summary: "Les images innocentent le coureur : +1 réputation et +2 popularité." },
          { weight: 45, reputationDelta: -2, riderPopularityDelta: 1, summary: "Les images sont moins favorables que prévu : −2 réputation et +1 popularité." },
        ],
      },
    ],
  },
  {
    id: "lost-young-fan",
    rarity: "rare",
    title: "Un jeune fan cherche son groupe",
    story:
      "L’organisation a pris en charge un jeune supporter séparé de son groupe près du bus de {{teamName}} et demande un coup de main à l’équipe.",
    choices: [
      {
        id: "help-reunion",
        label: "Participer aux recherches",
        description: "Mobiliser discrètement quelques membres du staff jusqu’aux retrouvailles.",
        impactPreview: "+3 réputation et +3 popularité",
        risk: "safe",
        outcomes: [{ weight: 100, reputationDelta: 3, riderPopularityDelta: 3, summary: "Le groupe est retrouvé et le geste marque les esprits : +3 réputation et +3 popularité." }],
      },
      {
        id: "vip-welcome",
        label: "Préparer un accueil VIP",
        description: "Ajouter une visite du bus et un maillot signé après les retrouvailles.",
        impactPreview: "−3 000 €, +2 réputation et +5 popularité",
        risk: "safe",
        outcomes: [{ weight: 100, cashDelta: -3000, reputationDelta: 2, riderPopularityDelta: 5, summary: "L’accueil coûte 3 000 € et rapporte +2 réputation et +5 popularité." }],
      },
    ],
  },
  {
    id: "roller-challenge",
    rarity: "rare",
    title: "Le défi sur rouleaux",
    story:
      "Un influenceur installe deux vélos devant les caméras et défie {{teamName}} sur un sprint de trente secondes.",
    choices: [
      {
        id: "send-rider",
        label: "Envoyer le coureur",
        description: "Confier le défi à {{riderName}} malgré la fatigue de la course.",
        impactPreview: "60 % : +1 réputation et +5 popularité · 40 % : −3 popularité",
        risk: "balanced",
        outcomes: [
          { weight: 60, reputationDelta: 1, riderPopularityDelta: 5, summary: "Le coureur remporte le défi : +1 réputation et +5 popularité." },
          { weight: 40, riderPopularityDelta: -3, summary: "Les jambes ne répondent plus et la vidéo tourne en boucle : −3 popularité." },
        ],
      },
      {
        id: "director-rides",
        label: "Le DS relève le défi",
        description: "{{directorName}} monte lui-même sur le vélo, costume compris.",
        impactPreview: "70 % : +2 réputation et +3 popularité · 30 % : −2 réputation et +4 popularité",
        risk: "bold",
        outcomes: [
          { weight: 70, reputationDelta: 2, riderPopularityDelta: 3, summary: "La performance surprend tout le monde : +2 réputation et +3 popularité." },
          { weight: 30, reputationDelta: -2, riderPopularityDelta: 4, summary: "La chute est sans gravité et immédiatement culte : −2 réputation et +4 popularité." },
        ],
      },
    ],
  },
  {
    id: "vintage-musette",
    rarity: "rare",
    title: "La musette vintage anonyme",
    story:
      "Un paquet sans expéditeur, emballé dans un vieux journal cycliste, attend devant le bus de {{teamName}}.",
    choices: [
      {
        id: "open-parcel",
        label: "Ouvrir le paquet",
        description: "Accepter le mystère et vérifier ce que contient la musette.",
        impactPreview: "65 % : Module explosivité · 35 % : −4 000 €",
        risk: "bold",
        outcomes: [
          { weight: 65, inventoryItemKey: "acceleration-focus", inventoryItemName: "Module explosivité", summary: "La musette contient un Module explosivité parfaitement utilisable." },
          { weight: 35, cashDelta: -4000, summary: "Le colis cache une fausse facture particulièrement crédible : −4 000 €." },
        ],
      },
      {
        id: "donate-museum",
        label: "La confier au musée local",
        description: "Ne rien ouvrir et transmettre le paquet à une institution cycliste.",
        impactPreview: "+3 réputation",
        risk: "safe",
        outcomes: [{ weight: 100, reputationDelta: 3, summary: "Le musée remercie publiquement l’équipe : +3 réputation." }],
      },
    ],
  },
  {
    id: "honorary-goat",
    rarity: "rare",
    title: "Une chèvre comme mascotte",
    story:
      "Le maire remet officiellement à {{teamName}} une chèvre locale, ruban aux couleurs de la course compris.",
    choices: [
      {
        id: "adopt-goat",
        label: "L’adopter pour la journée",
        description: "Prévoir le transport, la nourriture et une séance photo avec {{riderName}}.",
        impactPreview: "75 % : −2 000 € et +4 popularité · 25 % : −2 000 €, −1 réputation et +4 popularité",
        risk: "balanced",
        outcomes: [
          { weight: 75, cashDelta: -2000, riderPopularityDelta: 4, summary: "La mascotte conquiert le public : −2 000 € et +4 popularité." },
          { weight: 25, cashDelta: -2000, reputationDelta: -1, riderPopularityDelta: 4, summary: "La chèvre mange le micro en direct : −2 000 €, −1 réputation et +4 popularité." },
        ],
      },
      {
        id: "local-club",
        label: "La confier au club local",
        description: "Faire de la chèvre la mascotte permanente de l’école de cyclisme.",
        impactPreview: "+2 réputation et +1 popularité",
        risk: "safe",
        outcomes: [{ weight: 100, reputationDelta: 2, riderPopularityDelta: 1, summary: "Le club local adopte sa nouvelle mascotte : +2 réputation et +1 popularité." }],
      },
    ],
  },
];

export const ZONE_MIXTE_EVENT_DEFINITIONS = EVENT_DEFINITIONS;

export function selectZoneMixteEvent({
  context,
  seed,
  usedEventIds = [],
  personalityRiders = [context],
}: {
  context: PostRaceInterviewContext;
  seed: string;
  usedEventIds?: readonly string[];
  personalityRiders?: readonly ZoneMixtePersonalityRider[];
}): ZoneMixteEvent | null {
  const triggerRoll = seededInterviewIndex(`${seed}:event-trigger`, 6);
  if (triggerRoll > 3) return null;
  const coachingRiders = personalityRiders.filter((rider) => rider.riderId && rider.riderResultStatus);
  if (triggerRoll > 1 && !coachingRiders.length) return null;
  const selectedFamily =
    triggerRoll === 0 ? "general" : "rider_director_relationship";

  if (
    selectedFamily === "rider_director_relationship" &&
    coachingRiders.length &&
    (triggerRoll > 1 || seededInterviewIndex(`${seed}:coaching`, 4) !== 0)
  ) {
    const event = selectRiderCommunicationEvent(context, coachingRiders, seed, usedEventIds);
    if (event) return event;
  }

  const used = new Set(usedEventIds);
  const available = EVENT_DEFINITIONS.filter(
    (event) =>
      (event.family ?? "general") === selectedFamily &&
      !used.has(event.id),
  );
  const tailored = available.flatMap((event) => {
    if (!event.personality) return [];
    return personalityRiders.flatMap((rider) => {
      if (!rider.riderId || rider.riderPersonalityKey !== event.personality) return [];
      const riderContext = { ...context, ...rider };
      return meetsRequirement(event, riderContext) ? [{ event, riderContext }] : [];
    });
  });
  if (tailored.length) {
    const { event, riderContext } = tailored[seededInterviewIndex(`${seed}:personality-event`, tailored.length)];
    return renderEvent(event, riderContext);
  }
  const eligible = available.filter((event) => !event.personality && meetsRequirement(event, context));
  if (eligible.length === 0) return null;

  const rarityRoll = seededInterviewIndex(`${seed}:event-rarity`, 100);
  const rarity: ZoneMixteEventRarity =
    rarityRoll < 65 ? "common" : rarityRoll < 93 ? "notable" : "rare";
  const rarityCandidates = eligible.filter((event) => event.rarity === rarity);
  const candidates = rarityCandidates.length > 0 ? rarityCandidates : eligible;
  const selected = candidates[seededInterviewIndex(`${seed}:event-choice`, candidates.length)];
  return renderEvent(selected, context);
}

function selectRiderCommunicationEvent(
  context: PostRaceInterviewContext,
  riders: readonly ZoneMixtePersonalityRider[],
  seed: string,
  usedEventIds: readonly string[],
): ZoneMixteEvent | null {
  const candidates = RIDER_INTERVIEW_SCENARIOS.flatMap((scenario) => {
    const eligible = riders.filter((rider) => matchesRiderScenario(scenario.requires, context, rider));
    return eligible.length ? [{ scenario, eligible, lastSeen: usedEventIds.indexOf(scenario.id) }] : [];
  });
  if (!candidates.length) return null;

  const unseen = candidates.filter(({ lastSeen }) => lastSeen === -1);
  const available = unseen.length ? unseen : candidates.filter(({ lastSeen }) => lastSeen >= 6);
  const specific = available.filter(({ scenario }) => scenario.requires !== "finished");
  const pool = specific.length ? specific : available;
  if (!pool.length) return null;

  const urgent = pool.filter(({ scenario }) => ["dnf", "otl", "crash", "low-morale"].includes(scenario.requires));
  const prioritized = urgent.length && seededInterviewIndex(`${seed}:coaching-priority`, 3) !== 0 ? urgent : pool;
  const { scenario, eligible } = prioritized[seededInterviewIndex(`${seed}:coaching-situation`, prioritized.length)];
  const rider = eligible[seededInterviewIndex(`${seed}:${scenario.id}:coaching-rider`, eligible.length)];
  if (!rider.riderId) return null;

  const rendered = renderEvent({
    id: scenario.id,
    rarity: scenario.rarity,
    title: scenario.title,
    story: scenario.story,
    choices: scenario.choices.map((choice) => ({
      id: choice.id,
      label: choice.label,
      description: choice.description,
      impactPreview: "Conséquence cachée",
      risk: choice.approach === "challenge" ? "bold" : "balanced",
      outcomes: [buildRiderCommunicationOutcome({
        approach: choice.approach,
        baseMorale: choice.baseMorale,
        popularityDelta: choice.popularityDelta,
        personalityKey: rider.riderPersonalityKey,
        morale: rider.riderMorale,
      })],
    })),
  }, { ...context, ...rider });
  return {
    ...rendered,
    riderId: rider.riderId,
    riderName: rider.riderName,
    riderPersonalityKey: rider.riderPersonalityKey,
    riderMorale: rider.riderMorale,
  };
}

function matchesRiderScenario(
  requirement: RiderInterviewScenarioRequirement,
  context: PostRaceInterviewContext,
  rider: ZoneMixtePersonalityRider,
): boolean {
  const finished = rider.riderResultStatus === "finished";
  const road = !context.stageType || context.stageType === "road";
  const teamTrial = context.stageType === "team_time_trial";
  const rank = finished && !teamTrial ? rider.bestRank : null;
  const race = context.detailedRaceFacts;
  switch (requirement) {
    case "win": return rank === 1;
    case "runner-up": return rank === 2;
    case "podium": return rank === 2 || rank === 3;
    case "top-ten": return rank !== null && rank >= 4 && rank <= 10;
    case "leader-off-pace": return road && expectsLeaderTopTen(context, rider) && rank !== null && rank > 10;
    case "setback": return road && finished && rider.riderHadSetback === true;
    case "crash": return road && finished && Boolean(interviewRiderCrash({ ...context, ...rider }));
    case "dropped": return road && finished && Boolean(rider.riderId && race?.lostContact?.riderId === rider.riderId);
    case "pursuit": return road && finished && Boolean(rider.riderId && race?.pursuit?.riderId === rider.riderId);
    case "dnf": return rider.riderResultStatus === "did_not_finish";
    case "otl": return rider.riderResultStatus === "outside_time_limit";
    case "individual-time-trial": return finished && (context.stageType === "individual_time_trial" || context.stageType === "prologue");
    case "team-time-trial": return finished && teamTrial && Boolean(race?.teamTimeTrial);
    case "low-morale":
      return rider.riderMorale != null && ["dejected", "fragile"].includes(getRiderMoraleBand(rider.riderMorale));
    case "support-after-team-podium":
      return road && rider.wasTeamSupport === true && context.bestRank !== null &&
        context.bestRank >= 1 && context.bestRank <= 3 && rank !== null && rank > context.bestRank;
    case "finished": return finished;
  }
}

function expectsLeaderTopTen(
  context: PostRaceInterviewContext,
  rider: Pick<ZoneMixtePersonalityRider, "wasTeamLeader" | "wasSprintLeader">,
) {
  return rider.wasTeamLeader === true && (!context.isFlatTourStage || rider.wasSprintLeader === true);
}

function meetsRequirement(
  event: ZoneMixteEventDefinition,
  context: PostRaceInterviewContext,
) {
  if (event.personality && event.personality !== context.riderPersonalityKey) return false;
  const isRoadRace = !context.stageType || context.stageType === "road";
  const race = context.detailedRaceFacts;
  const editorial = context.editorialFacts;
  if (event.requires === "sponsor") return Boolean(context.sponsorName);
  if (event.requires === "road-race") return isRoadRace;
  if (event.requires === "road-rivalry") return isRoadRace && Boolean(context.rivalry);
  if (event.requires === "rival-sprint") {
    return isRoadRace
      && (race?.finishMode === "mass_sprint" || race?.finishMode === "reduced_sprint")
      && race.winnerGapMs === 0
      && Boolean(editorial?.opponent?.sameTimeAsOwn);
  }
  if (event.requires === "podium") {
    return context.bestRank !== null && context.bestRank >= 1 && context.bestRank <= 3;
  }
  if (event.requires === "rider-crash") return Boolean(context.riderId && interviewRiderCrash(context));
  if (event.requires === "rider-setback") {
    return Boolean(context.riderId && (context.riderHadSetback ?? (
      Boolean(interviewRiderCrash(context)) || race?.lostContact?.riderId === context.riderId
    )));
  }
  if (event.requires === "leader-finish-outside-top-ten") {
    return isRoadRace && Boolean(context.riderId && expectsLeaderTopTen(context, context) && context.bestRank !== null && context.bestRank > 10);
  }
  if (event.requires === "rider-dropped") return Boolean(context.riderId && race?.lostContact?.riderId === context.riderId);
  if (event.requires === "rider-pursuit") return Boolean(context.riderId && race?.pursuit?.riderId === context.riderId);
  if (event.requires === "leader-drought") {
    const leader = editorial?.seasonLeader;
    return Boolean(context.riderId && leader && leader.riderId === context.riderId && leader.daysRaced >= 5 && leader.wins === 0);
  }
  if (event.requires === "arrival") return Boolean(editorial?.recentArrival);
  if (event.requires === "sale") return Boolean(editorial?.recentDeparture?.isSale);
  if (event.requires === "rival-finish") {
    const opponent = editorial?.opponent;
    return Boolean(opponent?.ownRiderRank && opponent.sameTimeAsOwn && opponent.rank < opponent.ownRiderRank);
  }
  return true;
}

function interviewRiderCrash(context: PostRaceInterviewContext) {
  return context.detailedRaceFacts?.incidents.find((incident) =>
    (incident.type === "crash_individual" || incident.type === "crash_mass") &&
    incident.finished && incident.riderId === context.riderId,
  );
}

function renderKm(km: number | undefined) {
  return km === undefined ? "" : new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(km);
}

function renderEvent(
  definition: ZoneMixteEventDefinition,
  context: PostRaceInterviewContext,
): ZoneMixteEvent {
  const values: Record<string, string> = {
    teamName: context.teamName,
    raceName: context.raceName,
    riderName: context.riderName,
    riderRank: String(context.bestRank ?? ""),
    directorName: context.directorName,
    sponsorName: context.sponsorName ?? "votre sponsor",
    localSpecialty: getLocalSpecialty(context.raceCountryCode),
    incidentKm: renderKm(interviewRiderCrash(context)?.km),
    dropKm: renderKm(context.detailedRaceFacts?.lostContact?.km),
    pursuitKm: renderKm(context.detailedRaceFacts?.pursuit?.km),
    leaderDays: String(context.editorialFacts?.seasonLeader?.daysRaced ?? ""),
    arrivalName: context.editorialFacts?.recentArrival?.riderName ?? "",
    arrivalDay: String(context.editorialFacts?.recentArrival?.gameDay ?? ""),
    departureName: context.editorialFacts?.recentDeparture?.riderName ?? "",
    departureDay: String(context.editorialFacts?.recentDeparture?.gameDay ?? ""),
    opponentName: context.editorialFacts?.opponent?.riderName ?? "",
    opponentTeam: context.editorialFacts?.opponent?.teamName ?? "",
    rivalTeamName: context.rivalry?.teamName ?? "",
  };
  const render = (value: string) =>
    value.replace(/{{(\w+)}}/g, (_match, key: string) => values[key] ?? "");

  return {
    id: definition.id,
    ...(definition.personality && context.riderId ? { riderId: context.riderId } : {}),
    rarity: definition.rarity,
    title: render(definition.title),
    story: render(definition.story),
    choices: definition.choices.map((choice) => ({
      ...choice,
      label: render(choice.label),
      description: render(choice.description),
      outcomes: choice.outcomes.map((outcome) => ({
        ...outcome,
        summary: render(outcome.summary),
      })),
    })),
  };
}

function getLocalSpecialty(countryCode?: string | null) {
  const specialties: Record<string, string> = {
    BE: "une gaufre géante",
    CH: "une meule de fromage géante",
    DE: "un bretzel géant",
    DK: "une montagne de roulés à la cannelle",
    ES: "une tortilla géante",
    FR: "une meule de fromage géante",
    GB: "un pudding géant",
    IE: "un soda bread géant",
    IT: "un tiramisu géant",
    LU: "une tarte aux quetsches géante",
    NL: "un stroopwafel géant",
    NO: "une pile de gaufres norvégiennes",
    PT: "un pastel de nata géant",
  };
  return specialties[countryCode ?? ""] ?? "une spécialité locale géante";
}
