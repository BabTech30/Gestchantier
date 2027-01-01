# GestChantier — Analyse avant test et commercialisation

État au 1er janvier 2027. Trois parties : la sécurité, les obligations légales, les améliorations.

> La partie légale est un guide pratique, pas un avis juridique. Fais relire les CGV et la
> politique de confidentialité par un juriste ou ton expert-comptable avant de vendre.

## Fait depuis cette analyse

- Vérification de sécurité complète (base, réglages de connexion, code, historique du dépôt) et durcissement (`sql/018_durcissement.sql`) :
  - taille maximale sur tous les textes saisis ; une photo ne peut être rattachée qu'à une seule note ;
  - mot de passe : 8 caractères avec majuscule, minuscule et chiffre ; mot de passe actuel exigé pour en changer dans « Mon compte » ;
  - email d'alerte quand le mot de passe change ou que la double authentification est activée ou retirée ;
  - connexion par « lien magique » désactivée (non utilisée) ;
  - l'appli en ligne ne peut plus être redirigée vers un autre projet Supabase, et un faux lien « nouveau mot de passe » est ignoré ;
  - messages d'erreur techniques traduits, affichages protégés de façon systématique.
- Emails de compte envoyés depuis `no-reply@babtech.fr` (Resend, domaine vérifié), en français (`docs/emails/`) ; confirmation de l'adresse email obligatoire à l'inscription ; mot de passe de 8 caractères minimum imposé par le serveur.
- Mot de passe oublié (lien par email), changement de mot de passe dans « Mon compte », mot de passe provisoire créé par le super-admin.
- Pilotage super-admin : demandes, visites, comptes, fiche complète de chaque entreprise, suspension, journal des actions.
- Export des données par le patron (« Mon compte »).
- Widgets : ma journée avec itinéraire, livraisons et commandes, dernières notes du journal, devis à relancer.
- Thème clair ou sombre.
- Brouillons des documents légaux dans `docs/legal/`.
- Photos de chantier dans le journal (espace privé, réduites avant l'envoi).
- Planning au jour et à la semaine : équipe et intervenants, jusqu'à deux chantiers par personne et par jour (matin, après-midi), lié aux tâches.
- Cloche des nouveautés (tâches, messages, planning, notes) à l'ouverture de l'application.
- Double authentification par code à 6 chiffres, vérifiée côté base de données.
- Déconnexion de ses autres appareils.
- Plus aucun code chargé depuis un site extérieur, et règle de sécurité du navigateur (CSP) qui l'interdit.

## En résumé

| Étape | Verdict | Ce qui manque |
|---|---|---|
| Faire tester à des amis | **Possible maintenant** | « Mot de passe oublié », et prévenir que ce sont des données d'essai |
| Vendre à un premier client | **Pas encore** | Offre Supabase payante avec sauvegardes, emails, pages légales, suppression et export des données |

---

## 1. Sécurité

### Ce qui est en place (vérifié sur le site en ligne)

- **Cloisonnement entre entreprises.** Une entreprise ne peut ni lire ni modifier les données d'une autre. Testé sur la vraie base : 18 contrôles sur 18 réussis.
- **Budgets confidentiels.** Un compagnon ne reçoit jamais les montants, même en contournant l'écran.
- **Rôles protégés.** Personne ne peut se nommer lui-même patron ou super-admin, ni changer d'entreprise, ni réactiver son compte.
- **Visiteur non connecté : aucun accès** aux données.
- **Connexion chiffrée** (HTTPS obligatoire) et protections de base du navigateur activées.
- **Aucune clé secrète dans le code.** La seule clé présente est publique par conception.
- **Mots de passe** gérés par Supabase : ils ne sont jamais stockés en clair.
- **Base de données hébergée à Paris.**

### À corriger avant de faire tester

| # | Point | Pourquoi | Effort |
|---|---|---|---|
| 1 | **Pas de « mot de passe oublié »** | Un testeur bloqué ne peut pas revenir seul | Petit |
| 2 | **Mot de passe minimum côté serveur : 6 caractères** (l'écran en demande 8) | À aligner dans Supabase → Authentication | 2 minutes, par toi |

### À corriger avant de vendre

| # | Point | Pourquoi | Effort |
|---|---|---|---|
| 3 | **Offre Supabase gratuite** | Pas de sauvegarde quotidienne, et la base se met en pause après une semaine sans activité. Inacceptable pour un client payant. L'offre Pro coûte environ 25 $ par mois | Réglage |
| 4 | **Confirmation d'email désactivée** | Je l'ai fait désactiver pour les tests. Sans elle, n'importe qui peut créer un compte avec l'adresse de quelqu'un d'autre. À réactiver avec un vrai service d'envoi (Resend, Brevo…) | Moyen |
| 5 | **Pas de protection anti-robots à l'inscription** | Des robots peuvent créer des comptes en masse. Ajouter un captcha (Cloudflare Turnstile, gratuit) | Petit |
| 6 | **Deux briques chargées depuis des sites extérieurs** (Tailwind et la bibliothèque Supabase) | Si l'un de ces sites tombe ou est piraté, l'appli aussi. Tailwind en version « CDN » est d'ailleurs déconseillé en production. Il faut les intégrer au site et ajouter une règle CSP | Moyen |
| 7 | **Pas de double authentification** | À proposer au minimum pour ton compte super-admin, qui voit toutes les entreprises | Moyen |
| 8 | **Pas de journal des actions sensibles** | Savoir qui a supprimé un chantier ou changé un rôle, et quand | Moyen |
| 9 | **Pas de surveillance** | Tu n'es pas prévenu si l'appli plante chez un client (outil du type Sentry) | Petit |
| 10 | **Un seul environnement** | Les essais se font sur la base réelle. Il faut une base de test séparée | Petit |
| 11 | **Publication manuelle, pas de tests automatiques** | Relier Netlify à GitHub et rejouer les tests à chaque modification | Moyen |
| 12 | **Réglages de performance de la base** | Sans effet aujourd'hui, utiles au-delà de quelques milliers de lignes | Petit |

### Limites à connaître

- **Tous les membres d'une entreprise voient tous ses chantiers** (sans les budgets pour les compagnons). Il n'est pas encore possible de limiter un compagnon à « ses » chantiers.
- **Le super-admin est un compte unique** : si tu perds l'accès, il faut passer par Supabase pour le rétablir.

---

## 2. Obligations légales (France et Union européenne)

### Avant de vendre : ton entreprise

- **Un statut** (micro-entreprise ou société) avec un numéro SIRET. Sans lui, impossible de facturer.
- **Une assurance responsabilité civile professionnelle**, idéalement avec une garantie « cyber ». Non obligatoire, mais tes clients te confient leurs données.
- **Vérifier le nom « GestChantier »** sur le site de l'INPI avant d'investir dans la communication, puis déposer la marque si elle est libre.

### Les documents à publier sur le site

| Document | Contenu | Obligatoire |
|---|---|---|
| **Mentions légales** | Ton identité, SIRET, adresse, contact, et le nom de l'hébergeur | Oui |
| **CGV / contrat d'abonnement** | Prix, durée, résiliation, disponibilité du service, limites de responsabilité, récupération des données en fin de contrat | Oui pour vendre |
| **CGU** | Règles d'utilisation, comptes, usages interdits | Fortement conseillé |
| **Politique de confidentialité** | Quelles données, pourquoi, combien de temps, qui y a accès, comment exercer ses droits | Oui (RGPD) |
| **Accord de sous-traitance (DPA)** | Voir ci-dessous | Oui (RGPD, article 28) |

À l'inscription, il faudra une case « J'accepte les CGU et la politique de confidentialité », avec la date d'acceptation enregistrée.

### RGPD : tu as deux casquettes

1. **Responsable de traitement** pour les comptes de tes clients (nom, email, téléphone des artisans et de leurs salariés).
2. **Sous-traitant** pour ce que les artisans saisissent : noms et adresses de *leurs* clients, notes de chantier, informations sur leurs salariés. L'artisan reste responsable, et tu agis pour son compte. C'est pour cela qu'il faut un accord de sous-traitance, en général annexé aux CGV.

Ce que tu dois mettre en place :

- **Un registre des traitements** : un simple tableau (quelles données, dans quel but, quelle durée, quelles protections). La CNIL fournit un modèle.
- **Les droits des personnes** : accès, rectification, suppression, export. Dans l'appli, il manque donc la **suppression d'un compte et d'une entreprise**, et l'**export des données**.
- **Des durées de conservation** : par exemple, suppression des données 3 mois après la fin de l'abonnement.
- **La liste de tes prestataires**, à citer dans la politique de confidentialité : Supabase (base de données, à Paris), Netlify (site web, société américaine), puis Stripe et le service d'emails quand ils seront ajoutés. Il faut accepter le contrat « DPA » de chacun, disponible dans leur espace client.
- **Transferts hors Union européenne** : Netlify et Supabase sont des sociétés américaines. C'est autorisé avec leurs contrats types, mais il faut le mentionner.
- **En cas de fuite de données** : déclaration à la CNIL sous 72 heures, et information des clients touchés.
- **Pas de déclaration préalable à la CNIL** ni de délégué à la protection des données obligatoire à cette taille.

### Mesure des visites

Le tableau de bord du super-admin compte les ouvertures du site : un simple total par jour, **sans cookie, sans adresse IP, sans identifiant**. Aucun consentement n'est nécessaire. En revanche, la date de dernière activité de chaque utilisateur est enregistrée : à mentionner dans la politique de confidentialité.

### Cookies

L'appli n'utilise **aucun cookie publicitaire ni outil de mesure d'audience** : seulement la mémorisation de la connexion, qui est dispensée de consentement. **Pas de bandeau cookies nécessaire aujourd'hui.** Il le deviendra si tu ajoutes Google Analytics ou un pixel publicitaire.

### Salariés des artisans

Tes clients sont des employeurs. S'ils suivent l'activité de leurs salariés dans l'appli, ils doivent les en informer. À rappeler dans les CGU. **Attention** : si tu ajoutes un jour le pointage des heures ou la géolocalisation, les règles de la CNIL deviennent beaucoup plus strictes.

### Paiement

Avec Stripe, tu ne manipules jamais de numéro de carte : les obligations bancaires restent chez Stripe. À prévoir : factures d'abonnement conformes et TVA selon ton statut.

### Devis et factures : prudence

La **facturation électronique** devient obligatoire entre entreprises en France (réception depuis septembre 2026, émission pour les petites entreprises en septembre 2027, dates à vérifier). Un module de devis-factures « maison » devrait donc se brancher sur une plateforme agréée par l'État. **Mon conseil : ne pas le développer**, et plutôt se connecter à un logiciel existant.

---

## 3. Améliorations et widgets

### Ce qui bloque un vrai usage

| # | Fonction | Intérêt pour l'artisan |
|---|---|---|
| 1 | **Mot de passe oublié** | Indispensable |
| 2 | **Photos de chantier** dans le journal | C'est la première demande sur le terrain : preuve d'avancement, réserves, litiges |
| 3 | **Affecter les compagnons aux chantiers** | Chacun ne voit que ses chantiers |
| 4 | **Notifications** (email ou téléphone) | Être prévenu d'une tâche confiée ou d'un message urgent, sans ouvrir l'appli |
| 5 | **Page d'accueil commerciale** | Aujourd'hui le lien ouvre directement l'écran de connexion |
| 6 | **Abonnement en ligne (Stripe)** | Pour encaisser sans intervention manuelle |

### Widgets à ajouter au tableau de bord

| Widget | Ce qu'il montre |
|---|---|
| **Planning de la semaine** | Qui est sur quel chantier, jour par jour |
| **Météo des chantiers** | Prévisions par adresse : pluie, gel, vent (décisif pour la maçonnerie, la couverture, les façades) |
| **Livraisons attendues** | Le matériel commandé qui arrive cette semaine, et celui en retard |
| **Budget consommé** | Pour chaque chantier : prévu, dépensé, reste (réservé au patron) |
| **Carte des chantiers** | Tous les chantiers sur une carte, pour organiser les tournées |
| **Dernières notes du journal** | Les nouvelles du terrain sans ouvrir chaque chantier |
| **Devis à relancer** | Les chantiers restés au stade « devis » depuis plus de 15 jours |
| **Ma journée** (compagnon) | Chantier du jour, adresse avec bouton d'itinéraire, tâches |

### Pour se démarquer ensuite

- **Mode hors connexion** : saisir une note dans une cave sans réseau, envoi automatique ensuite.
- **Compte rendu de chantier en PDF**, à envoyer au client.
- **Procès-verbal de réception** signé au doigt sur le téléphone.
- **Documents du chantier** : plans, devis signés, notices.
- **Pointage des heures** par chantier (attention aux règles sur les salariés).
- **Modèles de tâches** par type de chantier : salle de bain, cloisons, toiture…
- **Recherche globale** et **historique des modifications**.

### Ordre conseillé

1. Mot de passe oublié, puis retours des testeurs.
2. Photos, affectation des compagnons, notifications.
3. Mise en conformité : offre Supabase payante, emails, pages légales, suppression et export.
4. Page d'accueil, Stripe, premiers clients payants.
5. Widgets planning et météo, puis le reste selon les demandes.
