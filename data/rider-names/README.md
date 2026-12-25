# Bibliothèques de noms des coureurs et du staff

Le serveur utilise ces listes pour créer les coureurs, les membres du staff et les jeunes repérés. Les changements de bibliothèque s'appliquent uniquement aux nouvelles identités.

## Couverture mondiale

Les 71 profils de base et les 40 compléments nationaux réunissent 13 805 prénoms et 21 166 noms distincts, après dédoublonnage entre pays sans distinction de casse. Chaque profil de base compte au moins 120 prénoms et 160 noms. Chaque complément national contient au moins 100 prénoms et 100 noms.

Les ajouts privilégient les formes locales attestées et les variantes de romanisation pertinentes. Certaines listes, notamment en Corée et au Vietnam, restent plus compactes pour tenir compte de la concentration des patronymes.

## Choix des noms

Pour les 40 pays africains dont le profil de base est partagé, le tirage privilégie le complément de `national/africa.json` correspondant au code ISO du pays. Le profil de base sert de réserve. Ce mécanisme complète les 11 profils nationaux africains déjà en place.

Le serveur écarte en priorité les prénoms et les noms des 12 dernières personnes créées dans chaque catégorie du pays (coureurs, staff, jeunes repérés). Il ignore les différences d'accents, d'espaces, de traits d'union et d'apostrophes pour cette comparaison. Si la lecture de l'historique échoue, le tirage reste possible. Des homonymes peuvent réapparaître au fil du temps.

Les nouveaux adversaires juniors virtuels utilisent des échantillons des mêmes listes, avec une rotation par saison. Le script `node scripts/generate-development-virtual-rider-names.mjs --check` vérifie la correspondance avec la migration initiale. Lors d'un prochain enrichissement, créer une nouvelle migration pour actualiser ces échantillons sans modifier les migrations déjà appliquées.

## Profils nationaux de base

Vingt-six profils nationaux ont été séparés des anciens regroupements régionaux :

- Afrique : Afrique du Sud, Cameroun, Côte d’Ivoire, Érythrée, Éthiopie, Ghana, Kenya, Madagascar, Nigeria, Sénégal et Somalie ;
- Asie : Bangladesh, Cambodge, Inde, Indonésie, Laos, Malaisie, Mongolie, Myanmar, Népal, Pakistan, Philippines, Sri Lanka, Taïwan, Thaïlande et Vietnam.

Les profils régionaux historiques sont conservés pour les pays dont la couverture reste plus fiable à cette échelle et pour assurer la traçabilité des coureurs déjà créés. Une évolution du rattachement d’un pays ne renomme jamais les identités existantes : elle s’applique uniquement aux générations futures.

Les cultures patronymiques sont représentées explicitement. Pour l’Éthiopie et l’Érythrée, les deux champs techniques `firstNames` et `lastNames` contiennent donc des noms personnels utilisables respectivement comme prénom et patronyme, plutôt qu’une fausse liste de noms de famille héréditaires.

## Profil belge

Le code `belgium_national` est réservé à la Belgique. Le vivier s'appuie sur les [prénoms masculins](https://statbel.fgov.be/sites/default/files/files/documents/bevolking/5.10%20Namen%20en%20voornamen/5.10.2%20Voornamen%20van%20vrouwen%20en%20mannen/First%20names_Population_2022.xlsx) et les [noms de famille](https://statbel.fgov.be/sites/default/files/files/documents/bevolking/5.10%20Namen%20en%20voornamen/5.10.1%20Familienamen/Family_names_2022.xlsx) de Statbel pour 2022, transcrits dans les profils [nl_BE](https://github.com/joke2k/faker/blob/master/faker/providers/person/nl_BE/__init__.py) et [fr_BE](https://github.com/joke2k/faker/blob/master/faker/providers/person/fr_BE/__init__.py) de Faker, sous licence MIT.

Le vivier retient les entrées les plus fréquentes de Flandre (244 prénoms et 250 patronymes), puis complète avec les entrées les plus fréquentes de Wallonie qui ne sont pas déjà présentes (176 prénoms et 181 patronymes). Les listes sont dédupliquées sans distinction de casse, préservent les accents et les particules, puis sont triées par ordre alphabétique. Le code `belgium` identifie l'ancien vivier commun à la Belgique et au Luxembourg. Le Luxembourg utilise ce fichier, également conservé pour la traçabilité des anciennes générations.

## Profil grec

Le catalogue grec est limité aux formes masculines grecques romanisées. Les entrées à très faible fréquence provenant de résidents étrangers ne sont pas utilisées comme repli : elles avaient introduit des noms sans rapport avec le profil, dont une valeur tronquée `Rm`. Une garde de non-régression contrôle désormais la longueur minimale des entrées et la cohérence morphologique du corpus de noms de famille.

Les graphies ont été recoupées avec le fournisseur grec de [Faker](https://github.com/joke2k/faker/tree/master/faker/providers/person/el_GR) et contrôlées au regard des usages de translittération en alphabet latin décrits par l’[Autorité hellénique de protection des données](https://www.dpa.gr/el/enimerwtiko/prakseisArxis/odigia-gia-ti-metagrafi-me-latinika-stoiheia-toy-onomatos-ton-prosopon).

## Sources et licences

Les listes ont été normalisées en alphabet latin, dédupliquées et filtrées pour retirer les identifiants, titres, initiales isolées, prénoms employés par erreur comme patronymes et formes féminines incompatibles avec les coureurs générés. Elles ont été constituées et recoupées à partir des sources suivantes :

- [Fichier des noms de l’Insee](https://www.insee.fr/fr/statistiques/3536630), utilisé pour renforcer la profondeur et la fréquence des noms français ;
- [Faker](https://github.com/faker-js/faker), données localisées sous licence MIT ;
- [Wikidata](https://www.wikidata.org/wiki/Wikidata:Licensing), données CC0 utilisées pour compléter les pays insuffisamment couverts et conserver des graphies attestées ;
- [Popular names by country](https://github.com/sigpwned/popular-names-by-country-dataset), données CC0 avec codes ISO et formes romanisées ;
- Names data from [Onomaverse](https://onomaverse.com/datasets), dont la version 2026.10 sous licence [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Les entrées sélectionnées ont été filtrées, normalisées et dédupliquées.

La convention patronymique éthiopienne et érythréenne a également été vérifiée avec la documentation de l’[Université de Bergen](https://www.uib.no/lle/23168/navn-i-etiopia-og-eritrea).

## Profils nordiques

Depuis août 2026, le Danemark, la Finlande, l'Islande, la Norvège et la Suède disposent chacun de leur propre catalogue. Le fichier `nordic.json` est conservé uniquement pour la compatibilité et la traçabilité des coureurs déjà générés ; aucun nouveau pays n'y est raccordé.

Les listes ont été recoupées avec les registres et statistiques nationaux :

- Danemark : [Statistics Denmark](https://www.dst.dk/en/Statistik/emner/borgere/navne/hvor-mange-hedder), statistiques de prénoms et noms issues du registre CPR ;
- Finlande : [Finnish Name Statistics](https://nimipalvelu.dvv.fi/en), Digital and Population Data Services Agency ;
- Islande : [registre officiel des prénoms](https://island.is/en/search-in-icelandic-names) et [règles d'attribution](https://island.is/en/name-giving) ;
- Norvège : [Statistics Norway](https://www.ssb.no/en/befolkning/navn/statistikk/navn), statistiques de la population enregistrée ;
- Suède : [Statistics Sweden](https://www.scb.se/en/finding-statistics/statistics-by-subject-area/population-and-living-conditions/other-statistics/name-statistics/), tableaux de prénoms et noms de la population enregistrée.

Chaque catalogue reste une sélection destinée au jeu : il combine plusieurs générations, conserve les graphies nationales et évite les doublons exacts. Les identités existantes ne sont jamais renommées lors d'un simple raffinement géographique.
