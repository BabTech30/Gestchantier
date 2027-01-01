# Suivi du projet

Mis à jour à chaque lot de travail. C'est la mémoire commune : ce qui n'est pas ici ou dans `CLAUDE.md` est perdu à la fin d'une séance.

## En ce moment

- **En ligne** : l'appli jusqu'aux passages et au menu simplifié (base : migrations 001 à 025 ; fonction `rappels`).
- **Prêt, pas en ligne** : le lien privé de l'intervenant (migration 026, fonction `intervention`, page `intervention.html`, écrans du patron, mentions légales). À mettre en ligne après accord.
- **Ensuite, dans cet ordre** : plusieurs cartes de village selon la taille de l'entreprise ; village personnalisé aux couleurs de l'entreprise comme grande récompense ; consolidation de la 3D.

## Décidé

| Sujet | Décision |
|---|---|
| Récompenses | D'équipe, jamais de classement entre personnes |
| « J'ai fini » d'un intervenant | Ne compte qu'après validation du patron ou d'un chef |
| Prix des intervenants | Visibles du patron et des chefs seulement |
| Offres | Gratuit (sans intervenants), Pro, Équipe ; simulation, aucun paiement branché |
| Village 3D | Prototype à part (`prototypes/village-3d`), à consolider plus tard |
| Découpage de `app.js` | Un écran à la fois, quand on le modifie ; pas de grande réécriture |

## Plus tard

- Notification au patron quand un intervenant a fini ; consignes par chantier pour l'intervenant ; absences ; prévenir une personne déplacée.
- Du devis à la livraison ; saisie sans réseau ; pointage ; bibliothèque de prix par région ; aide par l'IA.
- Paiement Stripe, conditions de vente, page de vente, mise en magasin iPhone et Android, option village à 5 €/mois.

## À la main du propriétaire

- Essayer sur un vrai iPhone : curseur, passages, menu, puis le lien de l'intervenant (photos comprises).
- Avant de vendre : Supabase payant (sauvegardes), protection contre les mots de passe volés, double authentification du super-admin, relecture juridique, Stripe.
- `gestchantier.babtech.fr` : à raccorder dans Netlify.

## Jamais vérifié

- La page de l'intervenant sur un vrai iPhone ancien (iOS 15 ou 16).
- L'appli en ligne avec un vrai compte connecté, par une machine : les essais passent par la fausse base.
