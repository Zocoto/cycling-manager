# Moral et trésorerie des équipes

## Règles

- Équipes professionnelles uniquement : sponsor principal actif, selon la règle canonique d’accès aux courses. Les équipes amateurs sont exemptées, quelle que soit leur division.
- À partir de 10 000 € de découvert pendant trois observations quotidiennes consécutives, perte de moral à la troisième observation puis toutes les trois observations.
- Découvert de 10 000 à moins de 50 000 € : −1 ; de 50 000 à moins de 150 000 € : −2 ; à partir de 150 000 € : −3.
- Plafond de 12 points réellement perdus par coureur et par saison, partagé entre clubs et épisodes de découvert. Aucun remboursement de moral lors du rétablissement du solde.
- Sous 10 000 € de découvert, ou lors du retour au statut amateur, la série de jours est remise à zéro.
- La série peut traverser J28/J1 ; le plafond du coureur se renouvelle à la nouvelle saison.
- Premier contrôle le lendemain de l’installation, après 8 h de Paris. Aucun historique de dette n’est rejoué. Une date de contrôle manquée interrompt la série au lieu d’inventer des observations.

## Intégration et ressources

`settle_due_team_financial_morale()` est appelé par la maintenance santé existante, avec le traitement nocturne comme secours. Aucun nouveau cron Vercel ni requête de lecture supplémentaire sur les pages joueurs. Une seule photographie des soldes par date ; les appels suivants lisent seulement un verrou de contrôle.

Le contrôle utilise le solde d’ouverture et les opérations comptabilisées ou déjà dues, avec les économies/bonus DF dus. Les revenus et charges futurs sont exclus. Le calcul ne comptabilise aucune opération et ne modifie pas la trésorerie. La contrepartie DF reprend la fonction de projection existante avec son filtre de dates limité aux échéances dues ; si les règles DF changent, conserver la cohérence de cette contrepartie.

Les compteurs sont privés, sous RLS, sans droits joueurs ni service direct. Seule la RPC de maintenance sans paramètres est accessible au service. Le plafond est protégé par le verrou du coureur et les événements de moral existants restent idempotents. Les délais de verrouillage et d’exécution sont bornés.

L’extension de la contrainte de sources de moral conserve intégralement l’ancien prédicat et ajoute `financial_anxiety`. La contrainte élargie est créée `NOT VALID` pour éviter un scan historique ; les anciennes lignes satisfaisaient déjà le prédicat plus strict, et les nouvelles écritures sont vérifiées.

Le DS est averti dans son courrier au début d’un épisode. L’alerte de trésorerie de l’assistant précise le risque pour les professionnels ; le barème est consultable dans les finances. Les pertes sont expliquées dans l’historique individuel du moral.

## Vérification et livraison

Les scénarios SQL sont exécutés uniquement dans PGlite isolé : `node scripts/test-team-financial-morale-sql.mjs <module-pglite-local>`. Ils couvrent les bornes, la grâce, les répétitions, les dates manquées, les amateurs, les échéances et économies DF, le plafond, les transferts, les saisons et les permissions.

`scripts/deliver-team-financial-morale.mjs` épingle la migration et ses dépendances, applique uniquement cette migration puis vérifie les définitions et permissions. Les diagnostics sont en lecture seule et bornés. Aucun scénario de test ni rattrapage de moral n’est lancé en production.
