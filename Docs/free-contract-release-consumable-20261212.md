# Bon de sortie

Consommable ordinaire de niveau 5/10, rareté « Peu courant », catégorie Autres.
Un exemplaire permet de rompre sans indemnité un contrat de staff actif ou
celui d'un coureur professionnel de l'équipe. Il rejoint le catalogue des
cadeaux de niveau 5 et le catalogue d'inventaire ; aucun exemplaire n'est offert
à l'installation. Les exemplaires restent conservés d'une saison à l'autre.

L'inventaire regroupe les exemplaires des deux sources dans une même tuile.
Le DS ouvre la sélection, choisit Staff ou Coureur, puis confirme explicitement
la personne concernée. L'utilisation reste unitaire, avec contrôle d'éligibilité
répété côté serveur. Les membres du staff de niveau 5 sont aussi proposés.
Le consommable n'est pas dépensé si la rupture est déjà gratuite.

La dispense concerne uniquement l'indemnité de rupture, pas les dettes ou
salaires déjà exigibles. Le départ conserve le traitement normal des contrats,
affectations et missions. Un coureur engagé dans une course en cours ou un
transfert déjà validé ne peut pas être libéré par cet objet. Les engagements
futurs du même club sont fermés dans l'ordre nécessaire aux déclencheurs de
départ, sans annuler un engagement auprès d'un autre club.

La rupture, la consommation d'un exemplaire et le reçu d'utilisation forment
une seule transaction. Une relance du même identifiant de demande réutilise
le reçu ; une erreur annule toutes les modifications. La dispense interne
est limitée à la transaction, à l'équipe et à la personne ; aucun paramètre
de session modifiable par un joueur ne permet de contourner le paiement.

La liste des cibles est chargée uniquement à l'ouverture du formulaire, avec
une lecture dédiée sans règlement financier ni génération du marché du staff.
Aucune requête supplémentaire n'est ajoutée au chargement habituel des pages.

Validation : 207 contrôles sur PostgreSQL isolé, sans action ni personnage de test en production :
ruptures staff/coureur, consommation et rejeu, fonds et salaires, contrats futurs,
propriété, courses et transferts bloquants, annulation sur erreur, droits et
conservation du comportement ordinaire sans consommable. Tests applicatifs du
formulaire, de la confirmation, du regroupement et des traductions FR/EN.
