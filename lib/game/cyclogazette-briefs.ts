import {
  getCyclogazetteGrandTourDays,
  getCyclogazetteIssueGameYear,
  getCyclogazetteIssueNumber,
  type CyclogazetteGrandTour,
  type CyclogazetteEdition,
} from "./cyclogazette";
import { frenchGrandTourBriefs } from "./cyclogazette-briefs-france";
import { italianGrandTourBriefs } from "./cyclogazette-briefs-italy";
import { spanishGrandTourBriefs } from "./cyclogazette-briefs-spain";

export type GrandTourBrief = { title: string; copy: string };
export type BilingualGrandTourBrief = { fr: GrandTourBrief; en: GrandTourBrief };

const BRIEFS_PER_ISSUE = 3;
// Preserve the original texts and reaction positions in already published issues.
const FIRST_ISSUE_WITH_NEW_BRIEFS = 143;

const ITALIAN_GAZETTA_INCIDENTS: readonly GrandTourBrief[] = [
  {
    title: "Le chat Coppi neutralise le peloton",
    copy: "Installé sur la ligne blanche, il a refusé de bouger sans parmesan. Quatre minutes d’arrêt et le prix de la combativité pour le chat.",
  },
  {
    title: "Un mécanicien gonfle un ravioli à huit bars",
    copy: "La confusion avec un boyau n’a été découverte qu’au contrôle technique. Le ravioli a tenu la pression et négocie déjà un contrat pour les pavés.",
  },
  {
    title: "Une attaque déclenchée par le mot « pasta »",
    copy: "La radio disait « resta », le coureur a compris « pasta ». Résultat : 38 secondes d’avance et une réservation pour quatre au sommet.",
  },
  {
    title: "Le bus des DS doublé par une Vespa",
    copy: "La Vespa transportait douze espressos dans un lacet. Les commissaires réclament désormais un contrôle moteur de la machine à café.",
  },
  {
    title: "Un sprinteur porte plainte contre la tour de Pise",
    copy: "Il juge la ligne d’arrivée « manifestement pas verticale ». Réclamation rejetée : la tour conserve la victoire à la photo-finish.",
  },
  {
    title: "Le classement général bouleversé par un tiramisù",
    copy: "Une deuxième part aurait été comptée comme bonification. Les commissaires ont mangé la preuve : enquête classée, assiettes léchées.",
  },
];

const ITALIAN_GAZETTA_INCIDENTS_EN: readonly GrandTourBrief[] = [
  { title: "Coppi the cat neutralises the peloton", copy: "Sitting on the white line, he refused to move without parmesan. A four-minute stop and the combativity prize for the cat." },
  { title: "A mechanic inflates a raviolo to eight bars", copy: "The mix-up with a tubular tyre was discovered at inspection. The raviolo held its pressure and is already negotiating a cobbles contract." },
  { title: "An attack triggered by the word ‘pasta’", copy: "The radio said ‘resta’; the rider heard ‘pasta’. The result: a 38-second lead and a table for four at the summit." },
  { title: "The SD bus overtaken by a Vespa", copy: "The Vespa carried twelve espressos through a hairpin. Commissaires now demand a motor check on the coffee machine." },
  { title: "A sprinter files a complaint against the Leaning Tower", copy: "He considers the finish line ‘clearly not vertical’. Complaint rejected: the tower keeps its photo-finish victory." },
  { title: "The general classification overturned by a tiramisù", copy: "A second helping was allegedly counted as a time bonus. The commissaires ate the evidence: case closed, plates clean." },
];

const FRENCH_TOUR_BRIEFS: readonly GrandTourBrief[] = [
  {
    title: "Une baguette se glisse dans l’échappée",
    copy: "Coincée dans la poche d’un baroudeur, elle a pris le vent à vingt kilomètres du but. Le jury l’a classée première Française et meilleure croustillante.",
  },
  {
    title: "Le béret déclaré plus aérodynamique qu’un casque",
    copy: "Un directeur sportif l’avait posé de travers pour gagner trois watts. Les commissaires l’ont confisqué, puis porté pour la photo officielle.",
  },
  {
    title: "Trois croissants attribués au classement de la montagne",
    copy: "Le boulanger du col avait mal lu le règlement à pois. Deux croissants au beurre ont été validés, le troisième attend le contrôle antidopage.",
  },
  {
    title: "Pain au chocolat ou chocolatine : le peloton coupé en deux",
    copy: "Le débat a créé une bordure dès la sortie du village. Le Sud-Ouest refuse de rouler et réclame désormais dix secondes de bonification linguistique.",
  },
  {
    title: "La choucroute remplace le gel énergétique",
    copy: "Servie dans la musette, elle promettait une récupération express. Le coureur a surtout récupéré une fourchette et demandé une deuxième assiette.",
  },
  {
    title: "Le cassoulet provoque un vent de côté",
    copy: "La météo n’avait rien annoncé, mais le peloton s’est mis en éventail après le ravitaillement. Les données aérodynamiques restent classées secret-défense.",
  },
];

const FRENCH_TOUR_BRIEFS_EN: readonly GrandTourBrief[] = [
  { title: "A baguette joins the breakaway", copy: "Wedged into a rider’s pocket, it caught the wind twenty kilometres from the finish. The jury named it best French rider and crispest attacker." },
  { title: "The beret declared more aerodynamic than a helmet", copy: "A sports director had tilted it sideways to save three watts. Commissaires confiscated it, then wore it for the official photograph." },
  { title: "Three croissants awarded in the mountains classification", copy: "The baker at the summit had misread the polka-dot rules. Two butter croissants were approved; the third awaits doping control." },
  { title: "Pain au chocolat or chocolatine: the peloton splits in two", copy: "The argument created a crosswind split just outside the village. The south-west group refuses to work and demands a ten-second language bonus." },
  { title: "Choucroute replaces the energy gel", copy: "Served in a musette, it promised express recovery. The rider mostly recovered a fork and asked for a second helping." },
  { title: "Cassoulet creates a crosswind", copy: "The forecast said nothing, but the peloton formed echelons after the feed zone. The aerodynamic data remains a state secret." },
];

const SPANISH_VUELTA_BRIEFS: readonly GrandTourBrief[] = [
  {
    title: "Une paella neutralise la zone de ravitaillement",
    copy: "Le commissaire comptait les grains de riz pour vérifier le poids réglementaire. Le peloton est reparti avant la fin du calcul, sauf deux équipiers restés pour le socarrat.",
  },
  {
    title: "Les tapas provoquent une bordure au comptoir",
    copy: "Six assiettes, trois tabourets et un dernier croqueta : l’équipe la mieux placée a pris une demi-longueur d’avance sans même quitter le bar.",
  },
  {
    title: "Un chorizo réclame le maillot rouge",
    copy: "Sa couleur était irréprochable et son attaque particulièrement piquante. Le jury refuse encore de valider son temps, faute de transpondeur dans la ficelle.",
  },
  {
    title: "La sieste classée contre-la-montre par équipes",
    copy: "Les huit coureurs se sont allongés exactement au même instant. Synchronisation parfaite, réveil plus discutable : deux sont encore annoncés hors délais.",
  },
  {
    title: "Un flamenco règle la cadence du peloton",
    copy: "À 96 claquements de mains par minute, personne n’a osé changer de braquet. Le métronome officiel demande désormais des chaussures à cales et à talons.",
  },
  {
    title: "Une tortilla contrôlée trop épaisse au sommet",
    copy: "Les commissaires soupçonnaient un avantage aérodynamique. Après dégustation contradictoire, il ne reste plus assez de preuve pour prononcer une sanction.",
  },
  {
    title: "Des castagnettes prises pour un dérailleur électronique",
    copy: "Chaque claquement déclenchait une relance du leader. Le mécanicien nie tout branchement clandestin et réclame seulement un rappel au tempo.",
  },
  {
    title: "Le jambon ibérique passe le contrôle aérodynamique",
    copy: "Profil fin, affinage long et excellente tenue dans le vent : le produit obtient son homologation, mais disparaît mystérieusement avant la pesée finale.",
  },
  {
    title: "Don Quichotte attaque les éoliennes du dernier col",
    copy: "Il jurait avoir vu trente géants former une bordure. Son directeur sportif salue le panache et lui retire discrètement l’accès à la radio de course.",
  },
  {
    title: "Un bidon de sangria saisi avant le sprint",
    copy: "Le soigneur plaidait la boisson isotonique avec fruits frais. L’échantillon B a été servi avec des glaçons ; l’audience disciplinaire a fini en terrasse.",
  },
];

const SPANISH_VUELTA_BRIEFS_EN: readonly GrandTourBrief[] = [
  { title: "A paella neutralises the feed zone", copy: "The commissaire was counting every grain of rice to check the regulation weight. The bunch left before the total was known; two domestiques stayed for the socarrat." },
  { title: "Tapas create a split at the counter", copy: "Six plates, three stools and one final croqueta: the best-positioned team gained half a length without even leaving the bar." },
  { title: "A chorizo demands the red jersey", copy: "Its colour was flawless and its attack particularly spicy. The jury still refuses to validate the time because the string carried no transponder." },
  { title: "The siesta becomes a team time trial", copy: "All eight riders lay down at exactly the same time. Perfect synchronisation, questionable wake-up: two are still being listed outside the time limit." },
  { title: "Flamenco sets the peloton's cadence", copy: "At 96 handclaps per minute, nobody dared change gear. The official metronome now wants cycling shoes with cleats and heels." },
  { title: "A tortilla is ruled too thick at the summit", copy: "Commissaires suspected an aerodynamic advantage. After a contradictory tasting, too little evidence remained to impose a penalty." },
  { title: "Castanets mistaken for electronic shifting", copy: "Every click triggered another leader's acceleration. The mechanic denies any secret wiring and asks only for a reminder of the tempo." },
  { title: "Jamón ibérico passes the aero test", copy: "Slim profile, long ageing and excellent stability in the wind: approval was granted, but the exhibit mysteriously vanished before the final weigh-in." },
  { title: "Don Quixote attacks the wind turbines", copy: "He swore thirty giants were forming an echelon. His sports director praised the panache and quietly removed his race-radio access." },
  { title: "A bottle of sangria seized before the sprint", copy: "The carer argued it was an isotonic drink with fresh fruit. Sample B was served over ice; the disciplinary hearing ended on a terrace." },
];

const tours = {
  italy: {
    archive: { fr: ITALIAN_GAZETTA_INCIDENTS, en: ITALIAN_GAZETTA_INCIDENTS_EN },
    briefs: italianGrandTourBriefs,
  },
  france: {
    archive: { fr: FRENCH_TOUR_BRIEFS, en: FRENCH_TOUR_BRIEFS_EN },
    briefs: frenchGrandTourBriefs,
  },
  spain: {
    archive: { fr: SPANISH_VUELTA_BRIEFS, en: SPANISH_VUELTA_BRIEFS_EN },
    briefs: spanishGrandTourBriefs,
  },
};

export function getGrandTourBriefs(
  tour: CyclogazetteGrandTour,
  { issueNumber, dayNumber }: Pick<CyclogazetteEdition, "issueNumber" | "dayNumber">,
  isEnglish: boolean,
): GrandTourBrief[] {
  const language = isEnglish ? "en" : "fr";
  const { archive, briefs } = tours[tour];
  if (issueNumber < FIRST_ISSUE_WITH_NEW_BRIEFS) {
    const previousBriefs = archive[language];
    const ordinal = Math.abs(Math.trunc(issueNumber));
    const start = tour === "spain"
      ? (ordinal * BRIEFS_PER_ISSUE) % previousBriefs.length
      : (ordinal % 2) * BRIEFS_PER_ISSUE;
    return Array.from({ length: BRIEFS_PER_ISSUE }, (_, offset) =>
      previousBriefs[(start + offset) % previousBriefs.length],
    );
  }

  const season = getCyclogazetteIssueGameYear(issueNumber);
  const launchSeason = getCyclogazetteIssueGameYear(FIRST_ISSUE_WITH_NEW_BRIEFS);
  const launchDay = FIRST_ISSUE_WITH_NEW_BRIEFS - getCyclogazetteIssueNumber(launchSeason, 1) + 1;
  const { startDay } = getCyclogazetteGrandTourDays(tour, season);
  let ordinal = dayNumber - startDay;
  // Only count this Tour's previous editions. Season 6 uses the archived dates.
  for (let gameYear = launchSeason; gameYear < season; gameYear += 1) {
    const previous = getCyclogazetteGrandTourDays(tour, gameYear);
    ordinal += previous.endDay - previous.startDay + 1;
  }
  const launchTour = getCyclogazetteGrandTourDays(tour, launchSeason);
  ordinal -= Math.min(launchTour.endDay - launchTour.startDay + 1, Math.max(0, launchDay - launchTour.startDay));
  const start = (ordinal * BRIEFS_PER_ISSUE) % briefs.length;
  return Array.from({ length: BRIEFS_PER_ISSUE }, (_, offset) =>
    briefs[(start + offset) % briefs.length][language],
  );
}
