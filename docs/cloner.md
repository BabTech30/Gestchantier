# Faire une autre appli à partir de celle-ci

À faire quand l'appli d'origine est stable et vendue : deux copies jumelles, c'est chaque correction à faire deux fois.

## Ce qu'on garde tel quel

Comptes et invitations, cloisonnement par entreprise, offres, super-admin, rappels, thème, e-mails, installation sur téléphone, outils de vérification.

## Ce qui appartient à GestChantier

| À changer | Où |
|---|---|
| Base de données (adresse et clé publique) | `public/app/socle.js` (`DEFAULT_CFG`), `public/intervention.js` (`API`), `public/.htaccess` et `netlify.toml` (règle de sécurité) — `npm run verifier` vérifie que les trois concordent |
| Adresse du site | `APP_ORIGINS` des deux fonctions serveur, adresses de retour dans Supabase |
| Adresse de la fonction de rappels | `sql/021_rappels.sql` (`TON-PROJET`) |
| Compte super-admin | `sql/003_seed_super_admin.sql` |
| Nom, icônes, couleurs | `public/app.html`, `public/manifest.webmanifest`, `public/icons/`, `public/icon.svg`, `tailwind.config.js` |
| Mentions légales | `public/mentions-legales.html` : à réécrire, les données et prestataires changent |
| E-mails | `docs/emails/` |
| Nom du cache | `public/sw.js` |
| Métier (chantier, passage, intervenant) | `docs/carte.md` donne, table par table, ce qui en dépend |

## Ordre

1. Copier le dépôt, créer un projet Supabase et un site **neufs**. Ne jamais partager la base de GestChantier.
2. Changer les lignes du tableau, puis `npm run verifier`.
3. Passer les migrations dans l'ordre (README), déployer les fonctions, puis le site.
4. Seulement ensuite, transformer le métier, une table à la fois, avec `npm run impact`.
