# Comment GestChantier est construit

Le détail (tables, fonctions, qui appelle quoi) est dans [`carte.md`](carte.md), fabriquée depuis le code. Ici, seulement ce que le code ne dit pas.

```
 téléphone du patron et de l'équipe          téléphone de l'intervenant (sans compte)
   app.html + app.js + app/ + etabli.js         intervention.html + intervention.js
              │ compte connecté                            │ lien privé
              ▼                                            ▼
   base Supabase (règles par entreprise)  ◄──  fonction serveur « intervention »
              │
              └── toutes les 5 min ──►  fonction serveur « rappels »  ──►  notifications
```

## Qui voit quoi

| | Super-admin (BabTech) | Patron | Chef | Compagnon | Intervenant |
|---|---|---|---|---|---|
| Entreprises, offres, annonces | ✅ | | | | |
| Équipe et invitations | | ✅ | lecture | lecture | |
| Chantiers, planning, tâches | | ✅ | ✅ | lit, coche, écrit au journal | ses jours et ses tâches |
| Budgets, taux, prix des intervenants | | ✅ | ✅ | **jamais** | **jamais** |
| Valider un travail fini | | ✅ | ✅ | | le déclare |

La protection est dans la base, pas dans les écrans : un écran caché n'est pas une sécurité.

## Le passage, pièce centrale

Un **passage** dit qui vient, sur quel chantier, quels jours, pour quelles tâches. Le planning, la fiche du chantier, l'accueil et la page de l'intervenant montrent tous ce même passage.

`prévu` → `fini` (quelqu'un l'a dit) → `vérifié` (le patron ou un chef l'a confirmé)

- Cocher toutes ses tâches le termine ; en décocher une le rouvre (sauf si l'intervenant a lui-même dit « J'ai fini » : il reste alors à vérifier).
- L'avancement des parties de travaux, le total du chantier et la maison du village en découlent, calculés par la base.
- Chaque écriture porte un numéro de version : si un collègue est passé avant, l'appli le dit au lieu d'écraser.

## Choix techniques

- **Pas de framework ni d'étape de construction** : le site est le dossier `public/`. Seuls la feuille de style et la bibliothèque Supabase sont fabriquées, puis enregistrées.
- **Aucun code extérieur** chargé par le navigateur, et une règle de sécurité l'interdit.
- **Les calculs à part** (`etabli.js`), pour les essayer sans navigateur.
- **Un fichier par écran** : `app.js` ne fait que démarrer ; le code vit dans `public/app/` (le socle, la connexion, le village, l'établi, les chantiers, le planning…). Les fichiers s'importent entre eux, et `npm run verifier` contrôle ces liens (`outils/liens.mjs`) : un nom utilisé sans import, une variable réécrite depuis un autre fichier, un fichier oublié dans la liste hors ligne. Reste un gros morceau : l'établi, une seule fonction de 900 lignes.
