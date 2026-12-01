# Moral et jours de course dès la saison 6

Le malus est marginal : chaque nouvelle participation applique uniquement le
taux de sa tranche, sans modifier les jours déjà disputés.

| JDC dans la saison | Moral par nouvelle participation |
| --- | ---: |
| 0–30 | 0 |
| 31–35 | −1 |
| 36–40 | −2 |
| 41–45 | −3 |
| 46–50 | −4 |
| 51 et plus | −5 |

Exemples théoriques hors autres variations de moral : 35 JDC = −5 cumulés,
40 = −15, 45 = −30, 50 = −50, 51 = −55. Les limites habituelles du moral
continuent à s'appliquer. Étapovore conserve +0,5 par JDC au-delà de 30, à la
place du malus, si la capacité est débloquée au départ de l'étape.

La S5 conserve son moteur existant. Aucun compteur ni moral historique n'est
recalculé à l'installation. La migration refuse une S6 déjà commencée. Une
étape effectivement commencée compte pour un JDC ; un DNS n'en compte pas.
Le compteur reste attaché au coureur et à la saison lors d'un transfert.

Les participations S6 sont suivies dans un registre privé. Un rejeu officiel
conserve les participations identiques et leurs effets, même si les identifiants
de résultat changent. Une suppression réelle ajuste uniquement les cinq
frontières de tranche concernées et ne rembourse que le moral réellement
prélevé. Les saisons clôturées ne modifient jamais le moral actuel.

Les avertissements d'inscription, l'effectif, les fiches, le programme et le
guide utilisent la saison déjà chargée : aucune requête de page ajoutée. Les
insertions ont un coût constant par coureur ; les corrections consultent au
maximum les 50 premières participations du coureur via un index dédié.

Validation isolée : 251 assertions S6, 123 assertions du moteur S5 après
installation, tests d'interface et de traduction, vérification TypeScript.
Le scénario couvre notamment les plafonds 0/100, DNS/DNF, corrections hors
ordre, transferts, changement de capacité, rejeu officiel et échec atomique.
Les diagnostics en production restent bornés et en lecture seule.

Installation vérifiée le 1er décembre : migration `20261201173041`, moteur S5
et droits conservés, déclencheur inchangé, writer officiel conservé hors des
deux hooks de remplacement. Les empreintes des compteurs et débits S5/S6/S7
sont identiques avant/après ; registre S6 vide et privé ; santé des clôtures
verte, sans règlement manquant. L'identifiant initialement choisi était déjà
occupé : son garde-fou a refusé la transaction avant toute modification.

Après intégration des développements concurrents : 38 tests d'interface et de
règle, le nouveau test de traduction dynamique, ESLint et TypeScript passent ;
le catalogue ne contient aucune traduction manquante. La suite générale de
traduction signale aussi une divergence préexistante et hors périmètre : son
assertion attend « Cobblestones » pour « Pavés », le catalogue de référence
contient déjà « Cobbles ».
