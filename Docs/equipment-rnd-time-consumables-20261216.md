# Accélérateurs de recherche R&D

| Objet | Réduction maximale par exemplaire | Cadeau | Rareté |
| --- | ---: | ---: | --- |
| Carnet d’essais | 2 jours | Niveau 4 | Peu courant |
| Protocole d’innovation | 7 jours | Niveau 7 | Rare |

Le DS choisit une recherche R&D active depuis l’inventaire. Comme pour les
outils d’architecte, un jour de recherche reste obligatoire. La quantité est
plafonnée au nombre d’exemplaires utiles, et l’aperçu indique les jours
réellement retirés et le nouveau délai. Les exemplaires d’un même objet sont
regroupés entre les stocks quotidiens et ordinaires ; les deux puissances
restent deux objets distincts.

La réduction change uniquement l’échéance du projet. Les paramètres choisis
au lancement, l’ingénieur, le financement, la probabilité, les statistiques et
les instantanés sont conservés. Le moteur R&D habituel produit le résultat
à la nouvelle échéance. Une recherche achevée, annulée ou avec au plus un
jour restant ne peut pas consommer d’accélérateur.

Le chargement des recherches se fait au clic, sans lecture supplémentaire
au chargement des autres pages. Il réutilise le jour de saison enregistré
et le calcul d’index commun, y compris les saisons de 35 jours dès S7.
Le getter ne déclenche aucun règlement ni finalisation globale.

Le serveur verrouille saison, équipe, projet et stock avant de réduire
l’échéance. Réduction, consommation et reçu sont atomiques. Le même identifiant
de demande peut être relancé après une interruption réseau sans deuxième
réduction ; le changer de cible, de puissance ou de quantité est refusé.
Le formulaire permet ensuite une nouvelle utilisation avec un nouvel identifiant.

Déploiement : la migration d’installation prépare les objets avec les deux
nouveaux cadeaux désactivés. Leur activation suit la vérification du déploiement
applicatif afin que les anciennes interfaces ne reçoivent pas encore un type
de cadeau inconnu. Aucun stock n’est offert, aucun projet existant n’est modifié
à l’installation, et les offres quotidiennes déjà tirées restent conservées.

Validation isolée : 508 contrôles R&D couvrant les réductions de 2/7 jours, minimum d’un jour, quantités et
stocks mixtes, sécurité et appartenance, reprises, erreurs et annulation de
transaction, horloge S6/S7 et finalisation normale d’un prototype. Les tests
réutilisent le moteur R&D et ses investissements existants. Diagnostics en
production uniquement en lecture seule et limités à cinq secondes.
