# Vidéo de présentation

- **Fichier** : [`video/gestchantier-promo.mp4`](video/gestchantier-promo.mp4) — 2 minutes, Full HD (1920 × 1080), sans son.
- **Contenu** : 13 scènes animées, construites avec les vrais écrans de l'application.
- **Données affichées** : une entreprise fictive, « Dupont Plâtrerie ». Aucune donnée réelle.

La vidéo n'a ni voix ni musique : tu peux enregistrer le texte ci-dessous par-dessus (CapCut, iMovie…),
ou la diffuser telle quelle, les textes à l'écran suffisent.

## Texte à dire, scène par scène

| Temps | Scène | Voix off |
|---|---|---|
| 0:00 | Ouverture | GestChantier. Tous vos chantiers, dans votre poche. |
| 0:05 | Le problème | Un chantier, c'est vite le bazar. Les infos sont éparpillées entre le carnet, les SMS et WhatsApp. Personne ne sait vraiment qui fait quoi demain. Le matériel est commandé trop tard. Et l'outil dont on a besoin reste introuvable. |
| 0:15 | La solution | GestChantier réunit tout dans une seule application. Le patron, le chef de chantier et les compagnons partagent les mêmes informations, sur ordinateur, tablette ou téléphone. |
| 0:22 | Tableau de bord | Dès l'ouverture, l'essentiel : les chantiers en cours, les tâches en retard, le matériel à commander et les outils à réparer. |
| 0:32 | Chantiers | Chaque chantier a sa fiche : client, adresse, dates, priorité, et son budget, du devis jusqu'à la fin des travaux. |
| 0:42 | Journal | Le journal, c'est la mémoire du chantier. L'équipe note ce qui a été fait, les demandes du client ne se perdent plus. Et on peut dicter, les mains prises. |
| 0:51 | À prévoir | Chaque tâche a un responsable et une date. Les retards ressortent en rouge. Le compagnon coche, le patron le voit aussitôt. |
| 1:00 | Matériel et outillage | Fini les oublis de commande : vous savez quoi commander, pour quel chantier et pour quand. Et pour chaque outil, son état et l'endroit où il se trouve. |
| 1:11 | Messages | Une réunion, une consigne de sécurité ? Toute l'équipe est prévenue d'un coup. |
| 1:19 | Rôles | Vos chiffres restent confidentiels. Le patron voit les budgets, le compagnon ne les voit pas. Chacun voit ce qui le concerne. |
| 1:30 | Téléphone | Sur le chantier, tout se fait depuis le téléphone, sans rien installer. Le compagnon voit ses tâches, les coche d'un appui, et laisse une note avant de partir. |
| 1:41 | Sécurité | Vos données restent les vôtres : chaque entreprise est isolée, la base est hébergée en France, la connexion est chiffrée, et on ne rejoint une équipe que sur invitation. |
| 1:51 | Conclusion | GestChantier : moins de paperasse, plus de chantier. Demandez votre accès de test. |

## Modifier la vidéo

Tout est dans le dossier `promo/` :

- `video.html` : les scènes, les textes et les durées. S'ouvre dans un navigateur pour un aperçu.
- `fake-supabase.js` : les données de démonstration affichées dans les captures.
- `capture.js` : refait les captures d'écran de l'application (`node capture.js`, avec `public/` servi sur le port 8766).
- `render.js` : fabrique le fichier vidéo (`node render.js`).
