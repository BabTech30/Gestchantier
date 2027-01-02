# Suivi du projet

Mis à jour à chaque lot de travail. C'est la mémoire commune : ce qui n'est pas ici ou dans `CLAUDE.md` est perdu à la fin d'une séance.

## En ce moment

- **En ligne** : tout, **Comptabilité** comprise, sur **https://gestchantier.babtech.fr**, chez Hostinger depuis le 1er janvier 2027 (base : migrations 001 à 028 ; fonctions `rappels` et `intervention` ; cache `gc-v13`, appli découpée en fichiers, mise en ligne le 2 janvier 2027, avec la languette et les nouveaux bâtiments du village).
- **Ancien site** : https://gestchantier-app.netlify.app reste ouvert en secours, sans la Comptabilité (`gc-v9`), sur la même base. Netlify n'accepte plus d'envoi : crédits gratuits épuisés. À fermer ou à rediriger quand tout le monde a changé d'adresse.
- **Sécurité, contrôlée sur le vrai site le 2 janvier 2027** : `tests/en-ligne/attaque.js` joue l'inconnu puis le client mal intentionné avec le compte d'essai : 21 contrôles bons (aucune table lisible sans compte ; aucune ligne d'une autre entreprise ; les fonctions du super-admin, le changement de rôle, d'entreprise ou d'offre refusés ; photos cloisonnées ; faux secret et faux lien refusés). Aucune clé secrète dans tout l'historique du dépôt. En-têtes de sécurité du site en place. Restent ouverts, à la main du propriétaire : voir plus bas.
- **Vidéos** (1er janvier 2027) : cinq courtes et une présentation de deux minutes sur le village, dans `docs/video/village/` ; elles se refont avec `video/` (voir son `README.md`). Le 2 janvier, une **présentation dynamique** de 51 secondes (large et téléphone) s'y ajoute : c'est elle qu'on publie, avec une place prévue pour une séquence filmée par le propriétaire. Le même jour, premier montage à partir d'une **vraie vidéo de chantier** du propriétaire (deux courtes de 13 secondes et un film « avant, après » de 55 secondes avec une voix qui pose des questions ; rien de cela n'est rangé dans le dépôt, seulement de quoi le refaire). Les présentations annoncent « bientôt » les couleurs de l'entreprise, le portfolio et le site internet : si l'ordre change, changer son texte.
- **Ensuite, ordre proposé au propriétaire le 1er janvier 2027** (chaque étape se décrit et s'accorde avant de construire) : ~~des bâtiments à l'image de leur fonction~~ (en ligne) ; le village aux couleurs et au logo de l'entreprise, débloqué par paliers de trophées (3, 6, 9, 12) ; le portfolio avec un bâtiment « Site internet » (publier les photos choisies, conseiller, puis gérer les sites faits par BabTech) ; l'IA du client, qui se connecte en s'identifiant plutôt qu'avec une clé, en lecture d'abord. Plus tard : plusieurs cartes de village, consolidation de la 3D.
- **Façon de travailler, revue le 2 janvier 2027** : l'appli est découpée en fichiers (voir Décidé) ; un **compte d'essai** existe sur le vrai site (entreprise « Démo (essais BabTech) », validée directement dans la base ce jour-là ; elle compte pour une entreprise, un utilisateur et quelques visites dans Pilotage) et `tests/en-ligne/tour.js` y fait le tour des onze pages du patron : 15 contrôles bons sur la version `gc-v12` ; le site seul se met en ligne sans redemander quand tout est vérifié, la base et les fonctions serveur restent sur accord ; la branche principale suit chaque mise en ligne ; la machine de travail se prépare par le script de l'environnement (le démarrage prévu dans `.claude/` ne se lance pas dans le nuage).

## Décidé

| Sujet | Décision |
|---|---|
| Récompenses | D'équipe, jamais de classement entre personnes |
| « J'ai fini » d'un intervenant | Ne compte qu'après validation du patron ou d'un chef |
| Prix des intervenants | Visibles du patron et des chefs seulement |
| Offres | Gratuit (sans intervenants), Pro, Équipe ; simulation, aucun paiement branché |
| Village 3D | Prototype à part (`prototypes/village-3d`), à consolider plus tard |
| Découpage de `app.js` | Fait le 2 janvier 2027 : `app.js` démarre, `public/app/` contient un fichier par écran, sans changer le texte des fonctions. Les liens entre fichiers sont contrôlés par `npm run verifier`. Reste l'établi, une fonction de 900 lignes, à découper quand on y touche |
| Alerte d'inscription | À la création de l'entreprise (pas du simple compte) ; nom et métier seulement, jamais d'e-mail dans la notification ; 20 par heure au plus |
| Message « lu » | Par « J'ai lu » ou en ouvrant la page Messages ; ouvrir la cloche ne vaut pas lecture. Un message reste 14 jours au panneau, épinglé tant qu'un plus récent ne le remplace pas |
| Menu du bas | Repliable en une languette, sur toutes les pages et pour tous les rôles ; un seul réglage, gardé sur l'appareil ; à l'accueil, la poignée du panneau replie les deux ; toucher un bâtiment rouvre tout, le retour replie |
| Place de la Comptabilité | En haut à gauche du village du patron ; les Trophées descendent près des chantiers livrés. Les autres rôles gardent les Trophées en haut |
| Bâtiments du village | Reconnaissables sans lire leur nom, et vrais : Comptabilité = banque, le ticket s'allonge d'une ligne par justificatif du mois (6 au plus) ; Bureau = tableau de liège, un papier par tâche, rose si en retard (8) ; Planning = tour de l'horloge (l'heure seule) et calendrier du jour montré, avec le monde placé du lundi au vendredi ; Dépôt = hangar, caisses en stock sur les rayons (8), commandes en pointillé devant (6) ; Atelier = outils au mur, orange et décrochés si à réparer (5, les cassés d'abord), teinte et emblème du métier ; Équipe = base de vie, un casque par personne, absent du mur quand elle est placée ce jour-là (8) ; Trophées = vitrine de 12 médailles. Une donnée pas lue laisse le dessin neutre, jamais un faux zéro |
| Ordre des cartes | Inchangé ; seule une annonce de GestChantier passe devant |
| Comptabilité | Le patron seul (ni chef, ni compagnon, ni intervenant ; le super-admin n'y a pas accès par l'appli) ; photo datée, six types, description écrite ou dictée, montant TTC facultatif ; PDF fabriqué dans l'appli |

## Idées du propriétaire (à construire une par une, après accord sur le fonctionnement)

- **Une photo, trois destinations** : en prenant une photo, choisir où elle va : un chantier (existe), le **portfolio** de l'entreprise (ses plus belles réalisations, à montrer), ou la **comptabilité**.
- **Bâtiment Comptabilité** : construit (voir ci-dessous). Reste de l'idée : que les documents ressortent pour faire les **bilans** au-delà du PDF par période.
- **Améliorations de style** de l'appli : à préciser écran par écran.
- **L'IA du client branchée sur l'appli** (évolution, à la vente) : le client connecte sa propre IA pour analyser ses documents ou modifier ses données lui-même. Demandera un accès réservé à son entreprise, limité et révocable, jamais les données d'un autre.

## Comptabilité : ce qui est construit, ce qui reste ouvert

- **Construit** : table `receipts` et coffre privé `justificatifs` (028), réservés au patron par la base ; page « Comptabilité » (mois par mois, filtre par type, total) ; le bouton photo du bas propose « Chantier » ou « Comptabilité » au patron ; corriger, supprimer ; « Envoyer au comptable » fabrique un PDF par mois, trimestre ou année (résumé par type, puis une page par justificatif), à partager ou télécharger ; bâtiment en haut à gauche du village, que seul le patron voit ; l'export des données du patron contient la liste.
- **Limites voulues** : 120 justificatifs par PDF (au-delà, l'appli propose plusieurs PDF de taille égale, numérotés à la suite) ; photos seulement (pas de facture reçue en PDF) ; le chiffre sur la photo n'est pas lu, le montant se tape.
- **À décider avec le propriétaire** : dans quelle offre (aujourd'hui : toutes) ; ce qu'on dit de la valeur d'une photo sans l'original papier et de la durée de conservation (l'écran dit « Garde aussi les originaux papier ») ; une facture en PDF comme justificatif.
- **À savoir** : le super-admin peut modifier n'importe quel profil, donc se donner le rôle de patron d'une entreprise (règle de la migration 014, d'avant ce lot) ; « le patron seul » tient tant qu'il ne le fait pas. À resserrer avant de vendre.
- **À faire un jour** : effacer du coffre les photos d'une entreprise supprimée (la base efface les lignes, pas les fichiers) et les rares photos restées sans ligne ; des vignettes légères dans la liste (la photo entière est chargée).

## Plus tard

- Notification au patron quand un intervenant a fini ; consignes par chantier pour l'intervenant ; absences ; prévenir une personne déplacée.
- Du devis à la livraison ; saisie sans réseau ; pointage ; bibliothèque de prix par région ; aide par l'IA.
- Paiement Stripe, conditions de vente, page de vente, mise en magasin iPhone et Android, option village à 5 €/mois.

## À la main du propriétaire

- Regarder les vidéos de `docs/video/village/` (textes et conseils dans son `LISEZ-MOI.md`) ; pour les présentations, enregistrer sa vraie voix à la place de la voix de synthèse, et filmer sa séquence de 15 à 20 secondes pour la présentation dynamique.
- Essayer sur un vrai iPhone : curseur, passages, menu, puis le lien de l'intervenant (photos comprises).
- Essayer la Comptabilité sur son téléphone : un ticket en photo, la dictée, puis « Envoyer au comptable » jusqu'à l'e-mail.
- Après la mise en ligne de l'alerte : ouvrir Pilotage sur son téléphone, « Activer les alertes ici », puis « Recevoir un essai ».
- Avant de vendre : Supabase payant (sauvegardes), protection contre les mots de passe volés, double authentification du super-admin, relecture juridique, Stripe.
- Passer à la nouvelle adresse sur chaque téléphone : se reconnecter, remettre l'appli sur l'écran d'accueil, réactiver les alertes ; renvoyer les liens aux intervenants.
- **Sécurité, par ordre d'urgence** : (1) passer le dépôt GitHub `Gestchantier` en privé : il est public, tout le code et ces notes se lisent sans compte ; (2) activer la double authentification sur le compte super-admin (« Mon compte ») : il voit toutes les entreprises et n'a qu'un mot de passe ; (3) fermer l'ancien site Netlify (`gc-v9`), qui parle à la même base : le connecteur Netlify ne sait pas supprimer un site et l'offre gratuite refuse le verrou par mot de passe (essayé le 2 janvier 2027) ; c'est donc au propriétaire de le supprimer dans Netlify (projet « gestchantier-app », Project configuration, General, « Delete this project »). L'adresse Netlify est retirée des réglages de connexion de Supabase depuis le 2 janvier 2027 (« Site URL » et adresses de retour ne citent plus que `https://gestchantier.babtech.fr`), donc la suppression est sans risque. Reste à retirer l'adresse Netlify des origines acceptées par les deux fonctions serveur, à leur prochaine mise en ligne ; (4) avant de vendre : offre Supabase payante (sauvegardes, refus des mots de passe déjà piratés), anti-robot à l'inscription.
- Réglages de Claude : ne garder branchés que Supabase, Hostinger, Resend et Graphify (et Netlify tant que l'ancien site existe) ; retirer les connecteurs et extensions sans rapport, qui alourdissent chaque démarrage. Ne choisir que le dépôt `Gestchantier` au début d'une discussion : `GuestChantier` ne contient qu'une ancienne page.
- Une discussion par sujet, commencée par « lis le suivi, puis… ».

## Jamais vérifié

- La Comptabilité sur un vrai téléphone : la photo, la dictée, et surtout le partage du PDF vers l'e-mail (iPhone et Android).

- La page de l'intervenant sur un vrai iPhone ancien (iOS 15 ou 16).
- L'alerte d'inscription reçue sur un vrai iPhone (il faut l'appli sur l'écran d'accueil, iOS 16.4 ou plus).
- Écrire sur le vrai site avec un vrai compte, par une machine (créer un chantier, prendre une photo…) : le tour en ligne du compte d'essai ne fait que lire les onze pages du patron ; les autres essais passent par la fausse base.
