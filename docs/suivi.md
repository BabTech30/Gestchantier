# Suivi du projet

Mis à jour à chaque lot de travail. C'est la mémoire commune : ce qui n'est pas ici ou dans `CLAUDE.md` est perdu à la fin d'une séance.

## En ce moment

- **En ligne** : l'appli jusqu'au lien privé de l'intervenant (base : migrations 001 à 026 ; fonctions `rappels` et `intervention` ; cache `gc-v8`).
- **Prêt, pas en ligne** (migration 027 + site, cache `gc-v9` ; la fonction `rappels` ne change pas) :
  - *Alerte d'inscription* : chaque entreprise qui s'inscrit prévient le super-admin sur son téléphone, tout de suite, dimanche compris. Il branche son téléphone depuis Pilotage. Pilotage se relit seul quand il revient sur l'appli. Une inscription lancée deux fois en même temps ne crée plus deux entreprises.
  - *Messages dans le village* : le panneau affiche le dernier message (le sien aussi), la fiche permet d'en écrire un ; les annonces du super-admin s'y lisent en premier au lieu d'être cachées sous le village.
- **Ensuite, dans cet ordre** : le module Comptabilité (voir « Idées du propriétaire ») ; plusieurs cartes de village selon la taille de l'entreprise ; village personnalisé aux couleurs de l'entreprise comme grande récompense ; consolidation de la 3D.

## Décidé

| Sujet | Décision |
|---|---|
| Récompenses | D'équipe, jamais de classement entre personnes |
| « J'ai fini » d'un intervenant | Ne compte qu'après validation du patron ou d'un chef |
| Prix des intervenants | Visibles du patron et des chefs seulement |
| Offres | Gratuit (sans intervenants), Pro, Équipe ; simulation, aucun paiement branché |
| Village 3D | Prototype à part (`prototypes/village-3d`), à consolider plus tard |
| Découpage de `app.js` | Un écran à la fois, quand on le modifie ; pas de grande réécriture |
| Alerte d'inscription | À la création de l'entreprise (pas du simple compte) ; nom et métier seulement, jamais d'e-mail dans la notification ; 20 par heure au plus |
| Message « lu » | Par « J'ai lu » ou en ouvrant la page Messages ; ouvrir la cloche ne vaut pas lecture. Un message reste 14 jours au panneau, épinglé tant qu'un plus récent ne le remplace pas |
| Ordre des cartes | Inchangé ; seule une annonce de GestChantier passe devant |

## Idées du propriétaire (à construire une par une, après accord sur le fonctionnement)

- **Une photo, trois destinations** : en prenant une photo, choisir où elle va : un chantier (existe), le **portfolio** de l'entreprise (ses plus belles réalisations, à montrer), ou la **comptabilité**.
- **Bâtiment Comptabilité** dans le village : tickets et factures pris en photo, rangés par type de justificatif : carburant, repas (note de frais), perso, achat ponctuel, entretien locaux/véhicules, administratif. Les documents sont gardés et **ressortent pour faire les bilans**.
  - Décidé par le propriétaire : **le patron seul** voit les justificatifs (ni chef, ni compagnon, ni intervenant) ; chaque photo est **datée**, avec une **description écrite ou dictée** ; le comptable reçoit un **PDF**.
  - Proposé, à confirmer : montant facultatif (pour les totaux par type dans le PDF) ; PDF fabriqué dans l'appli, sans service extérieur (résumé par type, puis une page par justificatif) ; rangement à part des photos de chantier.
  - À vérifier avant de le dire aux clients : la valeur d'une photo de ticket sans l'original papier, et la durée de conservation.
- **Améliorations de style** de l'appli : à préciser écran par écran.
- **L'IA du client branchée sur l'appli** (évolution, à la vente) : le client connecte sa propre IA pour analyser ses documents ou modifier ses données lui-même. Demandera un accès réservé à son entreprise, limité et révocable, jamais les données d'un autre.

## Plus tard

- Notification au patron quand un intervenant a fini ; consignes par chantier pour l'intervenant ; absences ; prévenir une personne déplacée.
- Du devis à la livraison ; saisie sans réseau ; pointage ; bibliothèque de prix par région ; aide par l'IA.
- Paiement Stripe, conditions de vente, page de vente, mise en magasin iPhone et Android, option village à 5 €/mois.

## À la main du propriétaire

- Essayer sur un vrai iPhone : curseur, passages, menu, puis le lien de l'intervenant (photos comprises).
- Après la mise en ligne de l'alerte : ouvrir Pilotage sur son téléphone, « Activer les alertes ici », puis « Recevoir un essai ».
- Avant de vendre : Supabase payant (sauvegardes), protection contre les mots de passe volés, double authentification du super-admin, relecture juridique, Stripe.
- `gestchantier.babtech.fr` : à raccorder dans Netlify.

## Jamais vérifié

- La page de l'intervenant sur un vrai iPhone ancien (iOS 15 ou 16).
- L'alerte d'inscription reçue sur un vrai iPhone (il faut l'appli sur l'écran d'accueil, iOS 16.4 ou plus).
- L'appli en ligne avec un vrai compte connecté, par une machine : les essais passent par la fausse base.
