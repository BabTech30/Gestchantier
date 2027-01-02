# GestChantier — à lire avant de travailler

Appli de suivi de chantier pour artisans, vendue par BabTech. JavaScript simple sans framework, base Supabase, site chez Hostinger (https://gestchantier.babtech.fr).
**Où on en est et ce qui suit : [`docs/suivi.md`](docs/suivi.md). Qui utilise quoi dans le code : [`docs/carte.md`](docs/carte.md).**

## Avec le propriétaire du projet

- Français simple, tutoiement, souvent lu sur téléphone. Ni jargon, ni nom de fichier, ni code dans les réponses.
- L'essentiel et le concret : pas de maquette ni d'illustration sans demande, une chose à la fois, finie.
- Construire et essayer librement. **Demander avant toute mise en ligne de la base ou d'une fonction serveur.** Le site seul (les fichiers de `public/`, sans rien d'autre) part sans redemander quand `npm run verifier:tout` est entièrement bon : le dire aussitôt, avec le résultat du tour en ligne (accord du 2 janvier 2027).
- Une discussion par sujet : un sujet fini et enregistré, proposer d'en ouvrir une nouvelle (« lis le suivi, puis… ») plutôt que d'allonger celle-ci.
- Ne jamais demander un mot de passe ou une clé dans la conversation.

## Commandes

| | |
|---|---|
| `npm run impact -- <table, fonction ou mot>` | **Avant de modifier** : tout ce qui s'en sert, et les essais concernés |
| `npm run verifier` | Après chaque changement (5 s) : code, calculs, style, carte, secrets, base |
| `npm run verifier:tout` | Avant d'enregistrer un lot ou de mettre en ligne : ajoute les écrans dans un vrai navigateur (1 min 30). `-- menu lien` = seulement ces suites |
| `npm run build:css` | Après toute classe CSS ajoutée ou changée |
| `npm run carte` | Refait `docs/carte.md` |
| `node outils/compte-essai.mjs`, sa requête, puis `node tests/en-ligne/tour.js` | Après une mise en ligne du site : le tour du vrai site avec le compte d'essai (15 contrôles, en lecture seule) |
| `node tests/en-ligne/attaque.js` (même compte d'essai) | Avant d'ouvrir à de nouveaux testeurs, après toute mise en ligne de la base : les essais d'intrusion sur le vrai site (21 contrôles ; n'écrit que sur le compte d'essai ou sur des identifiants inventés) |

Une suite seule : lancer `python3 -m http.server 8766 -d public`, puis `MENU=1 V=1 node tests/ecrans/menu-1.js 0/4`. Une base neuve : `bash tests/base/charger.sh gc_essai`.

## Où vit quoi

- `public/app.js` ne fait que démarrer ; l'appli vit dans `public/app/`, un fichier par écran (`socle.js` : réglages, état, outils communs ; `donnees.js` : lectures et écritures de la base ; puis `village.js`, `etabli-ecran.js`, `chantiers.js`, `planning.js`…), chacun découpé par titres `// ---------- Nom ----------`. `public/etabli.js` : les calculs, sans écran ni base (essais dans `tests/etabli.test.mjs`). `public/batiments.js` : les dessins des bâtiments du village, à partir de simples nombres (essais dans `tests/batiments.test.mjs`).
- `public/intervention.*` : la page sans compte de l'intervenant ; elle ne parle qu'à `supabase/functions/intervention`.
- `video/` : les vidéos de présentation (Remotion), à part de l'appli ; voir son `README.md`.
- `sql/` : les migrations, dans l'ordre. `tests/*.sql` : leurs essais. `tests/ecrans/` : les écrans, avec la fausse base `promo/fake-supabase.js`. `tests/lien/` : l'intervenant de bout en bout, avec la vraie fonction et la vraie base.

## Règles du code

- **Une information = un seul endroit.** Un passage, une tâche ou un avancement changé quelque part se voit partout : la base calcule (fonctions et déclencheurs), les écrans relisent.
- **Une migration déjà en ligne ne se modifie jamais** : en écrire une nouvelle. Pour réécrire une fonction, partir de sa dernière version (`npm run impact` la donne) ; une fonction recopiée d'une ancienne migration efface des corrections.
- Toute table : accès réglé par entreprise (RLS). Toute fonction `security definer` : vérifier l'appelant, `set search_path`, retirer les droits à `public` et `anon`.
- **Les prix, budgets et taux ne sortent jamais vers un compagnon ou un intervenant**, y compris dans une réponse du serveur que l'écran n'affiche pas.
- Ce que l'intervenant déclare ne compte qu'après validation par le patron ou un chef.
- Tout geste qui écrit : dire si ça n'est pas passé, pouvoir réessayer sans doublon, offrir « Annuler » quand c'est possible.
- Entre fichiers de `public/app/` : importer ce qu'on utilise ; ne jamais réécrire la variable d'un autre fichier (passer par sa fonction `set…`) ; au premier niveau d'un fichier, hors de toute fonction, ne rien lire d'un autre fichier sauf du socle, qui n'importe personne. Un nouveau fichier s'ajoute aux imports de `app.js` et à `SHELL` dans `sw.js`. `npm run verifier` contrôle tout cela.
- Texte saisi toujours affiché avec `escapeHtml`. Aucun script extérieur : la règle de sécurité (`public/.htaccess`, recopiée dans `netlify.toml`) les bloque.
- Un fichier de `public/` a changé : augmenter `CACHE` dans `public/sw.js` **à la mise en ligne**, sinon les téléphones gardent l'ancien.
- La fausse base doit imiter la vraie : une fonction SQL changée se change aussi dans `promo/fake-supabase.js`.
- Un essai SQL qui appelle `reminders_tick` lui donne une date proche d'aujourd'hui : il efface le journal de plus de 60 jours.
- Un essai SQL compare « aujourd'hui » au jour de Paris (`(now() at time zone 'Europe/Paris')::date`), pas à `current_date` : entre minuit et une heure, ils diffèrent.

## Méthode

1. Lire `docs/suivi.md`, puis `npm run impact` sur ce qu'on va toucher.
2. Écrire l'essai qui échoue, puis le code. Un essai n'est utile que s'il échoue sur l'ancienne version.
3. `npm run verifier` ; relire ses propres changements avec un œil critique ; `npm run verifier:tout`.
4. Mettre à jour `docs/suivi.md` dans le même enregistrement. Une règle apprise à ses dépens s'ajoute ici, en une ligne.

**Mise en ligne** : base d'abord (la migration exacte du dépôt, compter les données avant et après, relancer les conseils de sécurité de Supabase), puis les fonctions serveur sans contrôle automatique du jeton (elles le font elles-mêmes), puis le site. Le site : emballer le contenu de `public/` (avec `.htaccess`) dans un zip, l'envoyer puis le déployer sur `gestchantier.babtech.fr` avec le connecteur Hostinger (`hosting_files_generate-upload-url`, puis `hosting_websites_deploy-static-site-archive`), **jamais sur `babtech.fr`**, qui est un autre site du même hébergement. Rien n'est relié à GitHub : envoyer le code ne met rien en ligne. Comparer enfin les fichiers en ligne avec ceux du dépôt. Écart normal : les icônes PNG sont recompressées (mêmes pixels) ; toute autre différence est une erreur. Faire ensuite le tour du vrai site avec le compte d'essai, puis mettre la branche principale à jour avec la branche de travail (accord du 2 janvier 2027) : Graphify relit alors le code présent.

**Le compte d'essai en ligne** (`demo@gestchantier.babtech.fr`, entreprise « Démo (essais BabTech) », offre gratuite) : personne n'a son mot de passe ; `outils/compte-essai.mjs` en tire un nouveau à chaque vérification, et seule son empreinte part dans la base. N'y écrire que des données d'essai ; ne jamais toucher une autre entreprise ; ni ce mot de passe ni son fichier dans le dépôt ou la conversation.

**Graphify** ne lit que la branche principale. N'utiliser sa carte que si son `commitSha` est celui du dépôt (`git rev-parse HEAD`) ; sinon `npm run impact`, qui lit toujours le code présent.
