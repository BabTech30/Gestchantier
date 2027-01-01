# GestChantier SaaS

Application SaaS de gestion de chantier pour artisans BTP (plaquistes, plombiers, électriciens, maçons, etc.).

## 🔗 Liens

- **Application en ligne** : https://gestchantier-app.netlify.app
- **Netlify** : https://app.netlify.com/projects/gestchantier-app
- **Supabase** : https://supabase.com/dashboard/project/btxottwdtqfqtievrwwd (Paris)
- **Fiche à envoyer à un testeur** : [`docs/mode-emploi-testeur.md`](docs/mode-emploi-testeur.md)
- **Vidéo de présentation** : [`docs/video/gestchantier-promo.mp4`](docs/video/gestchantier-promo.mp4) — texte de la voix off dans [`docs/video-promo.md`](docs/video-promo.md)
- **Mentions légales et confidentialité** : page publiée [`public/mentions-legales.html`](public/mentions-legales.html) ; CGU/CGV encore en brouillon dans [`docs/legal/`](docs/legal/LISEZ-MOI.md)
- **Analyse avant commercialisation** (sécurité, obligations légales, améliorations) : [`docs/audit-avant-commercialisation.md`](docs/audit-avant-commercialisation.md)

Le site est publié à la main depuis la branche de travail : il n'est pas encore relié à GitHub.

## 🏗️ Stack

- **Frontend** : React + Tailwind CSS (en HTML monofichier au démarrage)
- **Backend** : Supabase (Auth + PostgreSQL + Storage + Edge Functions)
- **Emails** : Resend
- **Hosting** : Netlify

## 👥 Architecture multi-tenant

| Niveau | Rôle |
|---|---|
| 🔱 Super-admin | Propriétaire du SaaS — valide les inscriptions |
| 👔 Admin entreprise | Patron-artisan — gère son entreprise |
| 🧢 Chef de chantier | Crée chantiers, gère matériel, assigne équipe |
| 🦺 Ouvrier | Consulte (sans budget/taux), coche tâches |

## 🔐 Sécurité

- Row-Level Security (RLS) sur toutes les tables
- Cloisonnement strict entre entreprises
- Confidentialité financière : ouvriers ne voient ni budgets ni taux horaires

## 📁 Structure du projet

\`\`\`
GestChantier-SaaS/
├── docs/      → Documentation (architecture, décisions, roadmap)
├── sql/       → Scripts SQL (migrations Supabase)
├── public/    → Fichiers HTML/CSS/JS du frontend
├── .env.example → Template des variables d'environnement
└── README.md
\`\`\`

## 🚀 Roadmap

- [x] Phase 0 — Setup comptes Supabase + Resend
- [x] Phase 1 — Schéma de la base (companies, profiles, projects)
- [x] Phase 2 — Sécurité RLS multi-tenant (companies, profiles, projects)
- [x] Phase 3 — Auth + page inscription (app.html)
- [x] Phase 4 — Page de login (app.html)
- [x] Phase 5 — Dashboard super-admin (validation des entreprises)
- [x] Phase 6 — Système d'invitations (token UUID + page Équipe + RPCs)
- [x] Phase 6.5 — PWA installable (manifest + service worker + mode offline shell)
- [x] Phase 6.6 — Déploiement Netlify (`netlify.toml` + headers + SPA fallback)
- [ ] Phase 6.7 — Edge Function Resend pour envoi auto des invitations par email
- [x] Phase 7 — Modules métier : À prévoir (tâches), Matériel, Outillage, Messages, Journal de chantier + dictée vocale
- [x] Phase 7.1 — Correctif sécurité : budgets réellement invisibles pour les ouvriers (migration 013)
- [ ] Phase 8 — Polish + paiement Stripe

## ▶️ Démarrer en local

**Option 1 — Manuel (5 min) :**
1. Applique les migrations SQL dans Supabase (SQL Editor) **dans l'ordre** : `001`, `002`, puis `004` → `026`.
   - `020` = récompenses (série du journal, chantier qui monte, trophées de l'équipe — aucun classement).
   - `021` = rappels (notifications sur le téléphone). Avant de l'exécuter, remplace `TON-PROJET` par la référence de ton projet Supabase,
     puis déploie la fonction `supabase/functions/rappels` **sans** vérification automatique du jeton (`supabase functions deploy rappels --no-verify-jwt`).
     Elle crée elle-même ses clés de signature au premier appel ; aucun secret à saisir.
   - `022` = intervenants et sous-traitants (carnet, rôle et prix par chantier). Visible par le patron et les chefs uniquement.
   - `023` = offres Gratuit / Pro / Équipe en simulation (aucun paiement : le patron demande, le super-admin active, avec une date de fin possible), limites par offre (personnes, chantiers actifs, chefs, intervenants, rappels), encart partenaire de l'offre gratuite, accord « conseils par e-mail » avec lien de désinscription. Les entreprises déjà créées passent en Équipe, les nouvelles démarrent en Gratuit.
   - `024` = curseur d'avancement par partie de travaux.
   - `025` = passages : qui vient, où, quels jours, pour quelles tâches (équipe et intervenants). Reprend les plannings déjà saisis. À passer **juste avant** de mettre en ligne l'appli qui va avec.
   - `026` = lien privé de l'intervenant : il ouvre `intervention.html` sans compte, voit ses jours et ses tâches (jamais les prix), envoie des photos et touche « J'ai fini » ; le patron vérifie.
     Déploie ensuite la fonction `supabase/functions/intervention`, **sans** vérification automatique du jeton (`supabase functions deploy intervention --no-verify-jwt`).
   - Les deux fonctions n'acceptent que les adresses du secret `APP_ORIGINS` (séparées par des virgules). Ton site a une autre adresse, ou tu essaies en local (`http://localhost:8000`) : règle ce secret, sinon la page de l'intervenant affiche « Pas de réseau ».
2. Crée ton compte super-admin dans Supabase Auth, puis exécute `sql/003_seed_super_admin.sql` (en dernier).
3. Ouvre `public/app.html` dans un navigateur (double-clic ou `python3 -m http.server` dans `/public`).
4. Pour utiliser un autre projet Supabase, change `DEFAULT_CFG` (URL + clé publishable) dans `public/app.js`, `API` dans `public/intervention.js` et l'adresse Supabase de la règle `Content-Security-Policy` dans `netlify.toml`.
5. Connecte-toi avec ton compte super-admin → tu vois le panneau "Entreprises" pour valider les inscriptions.

**Option 2 — Script automatisé :**
```bash
brew install supabase/tap/supabase   # si pas déjà fait
./setup.sh                           # link projet + applique toutes les migrations
```

## 🚀 Déploiement Netlify

1. Sur [netlify.com](https://netlify.com), "Add new site → Import from Git" → sélectionne ce repo.
2. Build settings : Netlify détecte `netlify.toml` automatiquement (publish dir = `public`).
3. Deploy → Netlify te donne une URL `https://xxx.netlify.app`.
4. Chaque `git push origin main` déclenche un redéploiement automatique.

## 📱 Installation PWA (mobile chantier)

Sur le téléphone des ouvriers : ouvrir l'URL Netlify dans Safari/Chrome → "Ajouter à l'écran d'accueil".
L'app s'installe comme une vraie app native, fonctionne en mode plein écran, et le shell est mis en cache pour les zones de chantier sans réseau.

## 🧰 Modules métier (Phase 7)

| Module | Admin / Chef | Ouvrier |
|---|---|---|
| **À prévoir** (tâches) | crée, modifie, assigne, supprime | voit, **coche** les tâches |
| **Planning** (passages de l'équipe et des intervenants) | place, décale, remplace, valide « C'est fini ? » | consulte le sien et celui de l'équipe, sans les prix |
| **Matériel** (à commander → commandé → en stock → livré) | gère | consulte |
| **Outillage** (état + emplacement) | gère | consulte |
| **Messages** internes | publie, épingle | lit |
| **Journal de chantier** (bouton « Journal » sur chaque chantier) | écrit, supprime | **écrit**, supprime ses notes |

Le tableau de bord remonte les alertes : tâches en retard, tâches du jour, matériel à commander, outils à réparer.
Sur mobile (Chrome/Android, Safari récent), un bouton micro permet de **dicter** titres et notes.

Présentation non technique du produit : [`docs/presentation-commerciale.md`](docs/presentation-commerciale.md).

## 👥 Inviter un membre

Page **Équipe** (admin uniquement) → bouton "Inviter un membre" → email + rôle → l'app génère un lien `?invite=TOKEN`. Envoie-le par mail/SMS/WhatsApp. Le destinataire crée son compte avec le même email et est automatiquement rattaché à ton entreprise.

## 📝 Licence

Privé — © BabTech30

## Modifier l'apparence ou mettre à jour la bibliothèque Supabase

L'application ne charge aucun code depuis un site extérieur : la feuille de style et la bibliothèque Supabase sont servies depuis `public/`.

- Après avoir ajouté ou changé des classes dans `public/app.html` ou `public/app.js` : `npm install` puis `npm run build:css` (régénère `public/app.css` à partir de `src/app.css`).
- Pour changer de version de Supabase : modifier `package.json`, puis `npm install && npm run build:vendor`.
- Les fichiers générés (`public/app.css`, `public/vendor/supabase.js`) sont enregistrés dans le dépôt : Netlify ne construit rien.
