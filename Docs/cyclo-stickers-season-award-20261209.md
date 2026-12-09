# Le Collectionneur — prix de fin de saison

À compter de la cérémonie de S6, une médaille « Le Collectionneur » distingue
le DS humain qui a collé le plus de vignettes dans l'album consacré à la saison
précédente : album S5 à la fin de S6, album S6 à la fin de S7, etc.

Le nombre de vignettes distinctes **collées** fait foi. Les doublons, cartes
encore dans l'inventaire et boosters fermés ne comptent pas. À score égal,
le nombre de cartes holographiques collées départage, puis les cartes or,
argent, le nom du DS et enfin son identifiant. Un seul lauréat est désigné,
dans la continuité des autres prix annuels ; les deuxième et troisième places
sont conservées pour l'affichage du podium.

La médaille rejoint la cérémonie dans la gazette et la vitrine du DS. Comme
les autres distinctions annuelles, elle n'ajoute pas de prime financière.
Le détail conserve la saison de l'album, les vignettes collées et le total,
le pourcentage de complétion et les raretés ayant servi au départage.

Seuls les humains actifs authentifiés, hors gestionnaires bots, sont éligibles.
L'album doit être public et activé, rattaché à la saison de collecte concernée,
et sa saison source doit être terminée. Les prototypes privés, anciens albums
et albums futurs ne participent pas. S'il n'existe aucun candidat ayant collé
une vignette, cette catégorie reste absente sans bloquer la cérémonie.

Le calcul s'insère dans la finalisation existante, avant son reçu immuable.
Les relances n'attribuent rien deux fois et les collages ultérieurs ne changent
pas le résultat. Les anciens palmarès ne sont ni recalculés ni complétés à
l'installation. La disponibilité des résultats et les calendriers de fin de
saison restent inchangés, notamment J35 à partir de S7.

La vérification isolée a aussi révélé que la préparation de la cérémonie
utilisait `v_season.game_year` sans sélectionner ce champ. La migration ajoute
uniquement cette colonne au SELECT existant ; les gardes et les droits de
la fonction restent identiques. Les tests couvrent son déclenchement actif à
J28 en S6 et J35 dès S7, ainsi que le refus des journées prématurées.

La lecture agrège une seule édition d'inventaire, grâce au préfixe de sa clé
primaire. Le rattachement aux équipes ne concerne que les trois premiers.
Aucune table, tâche récurrente ou requête de page n'est ajoutée. Les requêtes
de cérémonie et de vitrine déjà en place présentent cette nouvelle catégorie.

Validation : 103 contrôles SQL isolés avec les migrations réelles du palmarès,
tests des médailles, de la cérémonie et de la traduction FR/EN, TypeScript.
Les diagnostics en production sont en lecture seule et limités à cinq secondes.
