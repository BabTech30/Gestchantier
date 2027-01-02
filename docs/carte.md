# Carte du code

Fabriquée par `npm run carte` à partir du code : ne pas la modifier à la main. `npm run verifier` échoue si elle n'est plus à jour.
Pour l'impact détaillé d'un changement, avec les lignes : `npm run impact -- <table, fonction ou mot>`.

## Les écrans

- **app.html**
- **app.js**
- **app/accueil.js** : DASHBOARD
- **app/admin.js** : Pilotage (super-admin) · Espace super-admin : Pilotage, Entreprises, Utilisateurs, Annonces, Journal · Pilotage : les chiffres, ce qui attend une decision, qui relancer · Annonces : un message affiche chez les artisans (accueil + cloche) · Journal : tout ce qui a ete fait depuis l'espace super-admin
- **app/chantiers.js** : PROJECTS
- **app/compta.js** : COMPTABILITÉ (les justificatifs du patron : tickets et factures en photo) · Comptabilité
- **app/compte.js** : Barre du bas : repliable en une languette · Double authentification (code a 6 chiffres) · Nouveautes (cloche)
- **app/connexion.js** : SETUP SCREEN · AUTH SCREEN · ONBOARDING · MOT DE PASSE · PENDING
- **app/donnees.js** : MODULES METIER (Phase 7) : outillage, matériel, a prevoir, messages · Dictée vocale (pratique sur chantier, gants aux mains) · Formulaire generique
- **app/equipe.js** : TEAM (équipe : membres + invitations)
- **app/etabli-ecran.js** : L'ÉTABLI : une vraie chose à régler, sous le pouce
- **app/journal.js** : JOURNAL DE CHANTIER (notes datees, ouvert a toute l'équipe)
- **app/listes.js** : Libelles / couleurs · Page generique · Intervenants et sous-traitants (prix confidentiels : patron et chefs)
- **app/navigation.js** : MAIN APP · NAVIGATION
- **app/offres.js** : OFFRES : ce que comprend l'offre de l'entreprise, l'encart partenaire, les conseils par e-mail · « Mon offre » : l'offre en cours, ce qui est utilise, les trois offres · Encart partenaire (offres avec publicite) : toujours signale comme tel · Conseils par e-mail : case dans « Mon compte », lien de desinscription dans chaque e-mail · Super-admin : offre d'une entreprise · Super-admin : page « Offres » (offres et prix, partenaires, conseils par e-mail)
- **app/planning.js** : PLANNING (qui est sur quel chantier, semaine par semaine)
- **app/rappels.js** : RAPPELS : notifications sur le telephone
- **app/recompenses.js** : RÉCOMPENSES : le chantier qui monte, la série du journal, les trophées de l'équipe
- **app/session.js** : AUTH FLOW
- **app/socle.js** : CONFIG · STATE · DOM HELPERS · Theme clair / sombre · Dates du planning
- **app/village.js** : ACCUEIL « VILLAGE » : le tableau de bord sous forme de petit village · Habillages par metier · La rue des chantiers livres : une maison par chantier termine ou archive · L'accueil ouvert : les donnees lues, le village, l'établi · Le planning : des passages (qui vient, ou, quels jours, pour quelles taches), equipe et intervenants confondus
- **batiments.js** : LES BÂTIMENTS DU VILLAGE : un dessin par métier de bureau, qui montre ce qui se passe dans l'entreprise · Comptabilité : une petite banque ; le ticket qui sort de la façade s'allonge à chaque justificatif du mois · Bureau : le tableau de liège en façade ; un papier par tâche à faire, rose si elle est en retard · Planning : la tour de l'horloge, et un grand calendrier ; une barre par jour de la semaine, haute selon le monde placé · Dépôt : un hangar ouvert ; les caisses en stock sont sur les rayons · Atelier : toit en dents de scie, grande porte ouverte ; les outils au mur, en orange et décrochés s'ils sont à réparer · Équipe : la base de vie du chantier ; un casque au mur par personne, qui part quand elle est placée le jour montré · Trophées : la vitrine, une coupe d'or sur le toit ; une médaille s'allume par trophée gagné
- **etabli.js** : L'ÉTABLI : les calculs, sans écran ni base de données · Jours · Tâches · Étages · Avancement par travaux · Équipe · Passages : qui vient, où, quels jours, pour quoi · Décaler · La file : une seule chose à la fois, toujours dans le même ordre · Partagé avec la page de l'intervenant · Comptabilité : les justificatifs du patron (tickets, factures en photo) · Le PDF pour le comptable : écrit ici, sans bibliothèque (aucun script extérieur n'est permis)
- **intervention-secours.js**
- **intervention.html**
- **intervention.js** : LA PAGE DE L'INTERVENANT : un lien privé, pas de compte · Écrans
- **mentions-legales.html**
- **sw.js** : Rappels
- **theme.js**

## Les données

| Table | Née en | Écrans | Fonctions de la base | Déclencheurs |
|---|---|---|---|---|
| `admin_log` | 016 | — | `admin_log_add`, `admin_recent_log` | — |
| `announcements` | 011 | app/accueil.js (DASHBOARD), app/compte.js (Nouveautes (cloche)), app/donnees.js (MODULES METIER (Phase 7)), app/etabli-ecran.js (L'ÉTABLI), app/listes.js (Intervenants et sous-traitants (prix confidentiels), app/village.js (L'accueil ouvert ; Le planning), etabli.js (La file) | `admin_company_detail` | `handle_updated_at` |
| `assignments` | 017 | app/chantiers.js (PROJECTS), app/compte.js (Nouveautes (cloche)), app/donnees.js (MODULES METIER (Phase 7)), app/etabli-ecran.js (L'ÉTABLI), app/village.js (Le planning), etabli.js (Décaler ; La file) | `team_rewards`, `reminder_compose`, `passage_last_day`, `write_passages`, `planning`, `ext_open` | `check_project_same_company`, `check_assignment_member` |
| `companies` | 001 | app.html, app/admin.js (Espace super-admin ; Pilotage ; Annonces), app/compte.js (Barre du bas), app/navigation.js (NAVIGATION), app/offres.js (Super-admin ; Super-admin), app/session.js (AUTH FLOW) | `create_company_and_become_admin`, `approve_company`, `reject_company`, `is_company_member`, `is_company_manager`, `admin_overview`, `admin_set_company_status`, `admin_company_detail`, `admin_send_notice`, `reminders_tick`, `push_test_targets`, `company_plan_key`, `enforce_plan_members`, `enforce_plan_invitations`, `enforce_plan_projects`, `my_plan`, `admin_set_company_plan`, `admin_refuse_plan_request`, `get_sponsor`, `admin_offers`, `pulse`, `ext_link`, `ext_open`, `notify_signup`, `is_company_owner` | `protect_company_status`, `protect_company_plan`, `notify_signup` |
| `company_pulse` | 025 | app/village.js (Le planning) | `pulse` | — |
| `company_trophies` | 020 | — | `team_rewards` | — |
| `contractor_events` 🔒 | 026 | — | `passage_follows_todos`, `write_passages`, `ext_open`, `ext_photo_start`, `ext_photo_save`, `ext_report` | — |
| `contractor_links` 🔒 | 026 | — | `contractor_link`, `cut_contractor_link`, `ext_link`, `ext_passage`, `ext_open`, `ext_photo_start`, `ext_photo_save`, `ext_report` | — |
| `contractors` | 022 | app.html, app/chantiers.js (PROJECTS), app/compte.js (Nouveautes (cloche)), app/donnees.js (MODULES METIER (Phase 7)), app/etabli-ecran.js (L'ÉTABLI), app/listes.js (Intervenants et sous-traitants (prix confidentiels), app/navigation.js (NAVIGATION), app/offres.js (OFFRES ; Super-admin), app/village.js (La rue des chantiers livres ; Le planning) | `check_contractor_same_company`, `company_can`, `admin_update_plan`, `write_passages`, `planning`, `contractor_link`, `cut_contractor_link`, `ext_open`, `ext_photo_start`, `ext_photo_save`, `ext_report` | `handle_updated_at`, `keep_company_id` |
| `invitations` | 009 | app.html, app/admin.js (Espace super-admin), app/equipe.js (TEAM (équipe), app/offres.js (« Mon offre ») | `invite_member`, `accept_invitation`, `revoke_invitation`, `admin_company_detail`, `enforce_plan_invitations`, `my_plan` | `check_inviter_active`, `enforce_plan_invitations` |
| `mail_prefs` | 023 | — | `handle_new_user`, `my_mail_pref`, `set_mail_pref`, `mail_unsubscribe`, `admin_offers` | — |
| `materials` | 011 | app.html, app/accueil.js (DASHBOARD), app/admin.js (Espace super-admin), app/compte.js (Nouveautes (cloche)), app/donnees.js (MODULES METIER (Phase 7)), app/etabli-ecran.js (L'ÉTABLI), app/listes.js (Intervenants et sous-traitants (prix confidentiels), app/navigation.js (NAVIGATION), app/village.js (La rue des chantiers livres ; Le planning), batiments.js (LES BÂTIMENTS DU VILLAGE ; Dépôt ; Trophées), etabli.js (La file), sw.js (Rappels) | `admin_company_detail`, `reminder_compose` | `handle_updated_at`, `check_project_same_company` |
| `passage_sends` | 025 | — | `write_passages`, `review_passage` | — |
| `passages` | 025 | app/accueil.js (DASHBOARD), app/chantiers.js (PROJECTS), app/compte.js (Nouveautes (cloche)), app/etabli-ecran.js (L'ÉTABLI), app/planning.js (PLANNING (qui est sur quel chantier, semaine par semaine)), app/village.js (Le planning), etabli.js (Passages ; Décaler ; La file), intervention.js (LA PAGE DE L'INTERVENANT ; Écrans), mentions-legales.html, intervention (serveur) | `todo_follows_passage`, `passage_follows_todos`, `write_passages`, `review_passage`, `planning`, `ext_passage`, `ext_open`, `ext_photo_start`, `ext_photo_save`, `ext_report` | — |
| `plan_requests` | 023 | — | `my_plan`, `request_plan`, `cancel_plan_request`, `admin_set_company_plan`, `admin_refuse_plan_request`, `admin_offers` | — |
| `plans` | 023 | app/admin.js (Espace super-admin), app/offres.js (OFFRES ; « Mon offre » ; Encart partenaire (offres avec publicite) ; Super-admin ; Super-admin) | `reminders_tick`, `company_can`, `enforce_plan_members`, `enforce_plan_invitations`, `enforce_plan_projects`, `my_plan`, `request_plan`, `admin_set_company_plan`, `admin_update_plan`, `admin_offers` | — |
| `platform_notices` | 019 | app/admin.js (Annonces), app/compte.js (Nouveautes (cloche)), app/village.js (L'accueil ouvert) | `admin_send_notice`, `admin_delete_notice`, `admin_set_company_plan` | — |
| `profiles` | 002 | app/connexion.js (AUTH SCREEN), app/donnees.js (MODULES METIER (Phase 7)), app/equipe.js (TEAM (équipe), app/session.js (AUTH FLOW) | `handle_new_user`, `get_my_role`, `get_my_company_id`, `is_super_admin`, `create_company_and_become_admin`, `approve_company`, `invite_member`, `accept_invitation`, `revoke_invitation`, `check_todo_assignee`, `is_company_member`, `is_company_manager`, `log_visit`, `admin_overview`, `admin_set_user_status`, `admin_reset_password`, `admin_company_detail`, `admin_recent_log`, `check_assignment_member`, `team_rewards`, `reminder_settings`, `reminder_compose`, `reminders_tick`, `push_test_targets`, `my_reminders`, `enforce_plan_members`, `enforce_plan_invitations`, `my_plan`, `request_plan`, `cancel_plan_request`, `get_sponsor`, `sponsor_click`, `admin_offers`, `write_passages`, `notify_signup`, `my_signup_alerts`, `is_company_owner` | `handle_updated_at`, `protect_profile_sensitive_fields`, `enforce_plan_members` |
| `project_contractors` | 022 | app/chantiers.js (PROJECTS), app/compte.js (Nouveautes (cloche)), app/donnees.js (MODULES METIER (Phase 7)), app/etabli-ecran.js (L'ÉTABLI), app/listes.js (Intervenants et sous-traitants (prix confidentiels), app/village.js (Le planning) | `passage_follows_todos`, `write_passages`, `review_passage` | `handle_updated_at`, `check_project_same_company`, `check_contractor_same_company`, `keep_company_id`, `line_dates_moved` |
| `project_notes` | 011 | app/accueil.js (DASHBOARD), app/chantiers.js (PROJECTS), app/compte.js (Nouveautes (cloche)), app/journal.js (JOURNAL DE CHANTIER (notes datees, ouvert a toute l'équipe)), app/planning.js (PLANNING (qui est sur quel chantier, semaine par semaine)) | `admin_company_detail`, `journal_streak`, `team_rewards`, `reminder_compose`, `ext_photo_start`, `ext_photo_save`, `ext_report` | `check_project_same_company`, `note_label_guard` |
| `project_progress` | 024 | app/chantiers.js (PROJECTS), app/compte.js (Nouveautes (cloche)), app/donnees.js (MODULES METIER (Phase 7)), app/etabli-ecran.js (L'ÉTABLI), app/listes.js (Intervenants et sous-traitants (prix confidentiels), app/recompenses.js (RÉCOMPENSES), app/village.js (Le planning) | `team_rewards`, `refresh_progress`, `project_steps_changed`, `progress_out`, `set_progress`, `review_passage` | — |
| `project_steps` | 024 | app/chantiers.js (PROJECTS), app/compte.js (Nouveautes (cloche)), app/donnees.js (MODULES METIER (Phase 7)), app/etabli-ecran.js (L'ÉTABLI), app/listes.js (Libelles / couleurs ; Intervenants et sous-traitants (prix confidentiels), app/recompenses.js (RÉCOMPENSES), app/village.js (Le planning) | `refresh_progress`, `project_steps_changed`, `todo_moves_progress`, `add_steps`, `set_progress`, `set_step_weight`, `drop_steps`, `write_passages`, `review_passage` | `handle_updated_at`, `project_steps_changed` |
| `projects` | 007 | app.html, app/accueil.js (DASHBOARD), app/admin.js (Espace super-admin ; Pilotage), app/chantiers.js (PROJECTS), app/compte.js (Nouveautes (cloche)), app/donnees.js (MODULES METIER (Phase 7)), app/etabli-ecran.js (L'ÉTABLI), app/journal.js (JOURNAL DE CHANTIER (notes datees, ouvert a toute l'équipe)), app/listes.js (Intervenants et sous-traitants (prix confidentiels), app/navigation.js (NAVIGATION), app/offres.js (Super-admin), app/recompenses.js (RÉCOMPENSES), app/session.js (AUTH FLOW), app/socle.js (STATE), app/village.js (La rue des chantiers livres ; Le planning), etabli.js (Décaler ; La file), sw.js (Rappels) | `check_project_same_company`, `admin_overview`, `admin_company_detail`, `team_rewards`, `reminder_compose`, `enforce_plan_projects`, `my_plan`, `refresh_progress`, `progress_project`, `add_steps`, `set_progress`, `write_passages`, `planning`, `ext_passage`, `ext_open` | `handle_updated_at`, `enforce_plan_projects` |
| `projects_safe` (vue) | 008 | app/chantiers.js (PROJECTS) | — | — |
| `push_config` 🔒 | 021 | — | `push_config_get`, `push_config_init`, `my_reminders`, `push_flush` | — |
| `push_subscriptions` | 021 | — | `reminders_tick`, `push_outbox`, `push_report`, `push_test_targets`, `push_subscribe`, `push_unsubscribe`, `my_reminders` | — |
| `receipts` | 028 | app/compta.js (Comptabilité), app/compte.js (Nouveautes (cloche)), app/village.js (Le planning) | — | `handle_updated_at`, `keep_company_id` |
| `reminder_log` | 021 | — | `reminders_tick`, `push_outbox`, `my_reminders`, `notify_signup` | — |
| `reminder_prefs` | 021 | — | `reminder_settings`, `push_test_targets`, `save_reminder_prefs` | — |
| `site_visits` | 015 | — | `log_visit`, `admin_overview` | — |
| `sponsor_stats` | 023 | — | `get_sponsor`, `sponsor_click`, `admin_offers` | — |
| `sponsors` | 023 | app/offres.js (Super-admin) | `get_sponsor`, `sponsor_click`, `admin_save_sponsor`, `admin_delete_sponsor`, `admin_offers` | — |
| `todos` | 011 | app.html, app/accueil.js (DASHBOARD), app/chantiers.js (PROJECTS), app/compte.js (Nouveautes (cloche)), app/donnees.js (MODULES METIER (Phase 7)), app/etabli-ecran.js (L'ÉTABLI), app/listes.js (Intervenants et sous-traitants (prix confidentiels), app/navigation.js (NAVIGATION), app/recompenses.js (RÉCOMPENSES), app/village.js (La rue des chantiers livres ; Le planning), batiments.js (LES BÂTIMENTS DU VILLAGE ; Bureau ; Trophées), etabli.js (Étages ; Avancement par travaux ; Passages ; Décaler ; La file), sw.js (Rappels) | `set_todo_done`, `admin_company_detail`, `team_rewards`, `reminder_compose`, `tasks_floor`, `todo_moves_progress`, `set_progress`, `passage_follows_todos`, `write_passages`, `review_passage`, `planning`, `ext_open`, `ext_report` | `handle_updated_at`, `check_project_same_company`, `check_todo_assignee`, `todo_moves_progress`, `todo_follows_passage`, `passage_follows_todos` |
| `tools` | 011 | app.html, app/accueil.js (DASHBOARD), app/admin.js (Espace super-admin), app/compte.js (Nouveautes (cloche)), app/donnees.js (MODULES METIER (Phase 7)), app/etabli-ecran.js (L'ÉTABLI), app/listes.js (Intervenants et sous-traitants (prix confidentiels), app/navigation.js (NAVIGATION), app/recompenses.js (RÉCOMPENSES), app/village.js (La rue des chantiers livres ; Le planning), batiments.js (LES BÂTIMENTS DU VILLAGE ; Atelier ; Trophées), sw.js (Rappels) | `admin_company_detail`, `team_rewards` | `handle_updated_at`, `check_project_same_company` |

🔒 = invisible de l'application, seulement par les fonctions de la base.

## Les fonctions de la base

La **dernière** migration est la seule version qui compte : partir d'elle pour toute modification.

| Fonction | Écrite en | Appelée par les écrans | Par d'autres fonctions | Essais |
|---|---|---|---|---|
| `accept_invitation` | **010** | app/session.js (AUTH FLOW) | — | — |
| `add_steps` | **024** | app/etabli-ecran.js (L'ÉTABLI) | `write_passages` | avancement.sql, lien.sql, passages.sql |
| `admin_company_detail` | **016** | app/admin.js (Espace super-admin) | — | — |
| `admin_delete_notice` | **019** | app/admin.js (Espace super-admin) | — | — |
| `admin_delete_sponsor` | **023** | app/offres.js (Super-admin) | — | — |
| `admin_log_add` | **016** | — | `approve_company`, `reject_company`, `admin_set_company_status`, `admin_set_user_status`, `admin_reset_password`, `admin_send_notice`, `admin_delete_notice`, `admin_set_company_plan`, `admin_refuse_plan_request`, `admin_update_plan`, `admin_save_sponsor`, `admin_delete_sponsor` | — |
| `admin_offers` | **023** | app/admin.js (Espace super-admin) | — | — |
| `admin_overview` | 015 → **019** | app/admin.js (Espace super-admin) | — | ecrans/alerte.js |
| `admin_recent_log` | 016 → **019** | app/admin.js (Journal) | — | — |
| `admin_refuse_plan_request` | **023** | app/admin.js (Espace super-admin) | — | — |
| `admin_reset_password` | **016** | app/admin.js (Espace super-admin) | — | — |
| `admin_save_sponsor` | **023** | app/offres.js (Super-admin) | — | — |
| `admin_send_notice` | **019** | app/admin.js (Annonces) | — | — |
| `admin_set_company_plan` | **023** | app/admin.js (Espace super-admin), app/offres.js (Super-admin) | — | — |
| `admin_set_company_status` | 015 → **016** | app/admin.js (Espace super-admin) | — | — |
| `admin_set_user_status` | 015 → **016** | app/admin.js (Espace super-admin) | — | — |
| `admin_update_plan` | **023** | app/offres.js (Super-admin) | — | — |
| `approve_company` | 006 → **016** | app/admin.js (Espace super-admin) | — | en-ligne/attaque.js |
| `cancel_plan_request` | **023** | app/offres.js (« Mon offre ») | — | — |
| `check_assignment_member` | 017 → **025** | — | déclencheur sur `assignments` | — |
| `check_contractor_same_company` | **022** | — | déclencheur sur `project_contractors` | — |
| `check_inviter_active` | **014** | — | déclencheur sur `invitations` | — |
| `check_project_same_company` | **011** | — | déclencheur sur `tools`, déclencheur sur `materials`, déclencheur sur `todos`, déclencheur sur `project_notes`, déclencheur sur `assignments`, déclencheur sur `project_contractors` | — |
| `check_todo_assignee` | **011** | — | déclencheur sur `todos` | — |
| `company_can` | **023** | — | `get_sponsor`, `sponsor_click`, `write_passages`, `contractor_link` | — |
| `company_plan_key` | **023** | — | `reminders_tick`, `company_can`, `enforce_plan_members`, `enforce_plan_invitations`, `enforce_plan_projects`, `my_plan`, `request_plan`, `admin_offers` | — |
| `contractor_link` | **026** | app/etabli-ecran.js (L'ÉTABLI) | — | lien.sql, lien/semer.py |
| `create_company_and_become_admin` | 006 → **027** | app/connexion.js (ONBOARDING) | — | inscriptions.sql |
| `cut_contractor_link` | **026** | app/etabli-ecran.js (L'ÉTABLI) | — | lien.sql |
| `drop_steps` | **024** | app/etabli-ecran.js (L'ÉTABLI) | — | avancement.sql |
| `enforce_plan_invitations` | **023** | — | déclencheur sur `invitations` | — |
| `enforce_plan_members` | **023** | — | déclencheur sur `profiles` | — |
| `enforce_plan_projects` | **023** | — | déclencheur sur `projects` | — |
| `ext_link` | **026** | — | `ext_open`, `ext_photo_start`, `ext_photo_save`, `ext_report` | — |
| `ext_open` | **026** | intervention (serveur) | — | lien.sql |
| `ext_passage` | **026** | — | `ext_open`, `ext_photo_start`, `ext_photo_save`, `ext_report` | — |
| `ext_photo_save` | **026** | intervention (serveur) | — | lien.sql |
| `ext_photo_start` | **026** | intervention (serveur) | — | lien.sql |
| `ext_report` | **026** | intervention (serveur) | — | lien.sql |
| `get_my_company_id` | **004** | — | `team_rewards`, `push_subscribe`, `my_reminders`, `save_reminder_prefs`, `write_passages`, `review_passage`, `planning` | — |
| `get_my_role` | **004** | — | `protect_profile_sensitive_fields` | — |
| `get_sponsor` | **023** | app/offres.js (Encart partenaire (offres avec publicite)) | — | en-ligne/attaque.js |
| `handle_new_user` | 002 → 014 → 018 → **023** | — | déclencheur sur `users` | — |
| `handle_updated_at` | **002** | — | déclencheur sur `profiles`, déclencheur sur `projects`, déclencheur sur `tools`, déclencheur sur `materials`, déclencheur sur `todos`, déclencheur sur `announcements`, déclencheur sur `contractors`, déclencheur sur `project_contractors`, déclencheur sur `project_steps`, déclencheur sur `receipts` | — |
| `invite_member` | **010** | app/equipe.js (TEAM (équipe) | — | — |
| `is_company_manager` | 012 → 015 → **017** | — | `protect_profile_sensitive_fields`, `progress_project`, `passage_follows_todos`, `write_passages`, `review_passage`, `planning`, `contractor_link`, `cut_contractor_link` | — |
| `is_company_member` | 012 → 015 → **017** | — | `set_todo_done`, `check_inviter_active`, `team_rewards`, `push_subscribe`, `my_reminders`, `save_reminder_prefs`, `company_can`, `my_plan`, `request_plan`, `cancel_plan_request`, `planning` | — |
| `is_company_owner` | **028** | — | — | — |
| `is_super_admin` | 004 → **017** | — | `protect_profile_sensitive_fields`, `approve_company`, `reject_company`, `set_todo_done`, `protect_company_status`, `check_inviter_active`, `log_visit`, `admin_overview`, `admin_set_company_status`, `admin_set_user_status`, `admin_reset_password`, `admin_company_detail`, `admin_recent_log`, `admin_send_notice`, `admin_delete_notice`, `company_can`, `protect_company_plan`, `admin_set_company_plan`, `admin_refuse_plan_request`, `admin_update_plan`, `admin_save_sponsor`, `admin_delete_sponsor`, `admin_offers`, `my_signup_alerts` | — |
| `journal_streak` | **020** | — | `team_rewards`, `reminder_compose` | — |
| `keep_company_id` | **022** | — | déclencheur sur `contractors`, déclencheur sur `project_contractors`, déclencheur sur `receipts` | — |
| `line_dates_moved` | **025** | — | déclencheur sur `project_contractors` | — |
| `log_visit` | **015** | app/session.js (AUTH FLOW) | — | droits.sql |
| `mail_unsubscribe` | **023** | app/offres.js (Conseils par e-mail) | — | droits.sql |
| `mfa_ok` | **017** | — | `is_super_admin`, `is_company_member`, `is_company_manager`, `is_company_owner` | — |
| `my_mail_pref` | **023** | app/offres.js (Conseils par e-mail) | — | — |
| `my_plan` | **023** | app/offres.js (OFFRES), app/socle.js (STATE) | — | en-ligne/attaque.js |
| `my_reminders` | 021 → **027** | app/rappels.js (RAPPELS) | — | ecrans/alerte.js, inscriptions.sql |
| `my_signup_alerts` | **027** | — | `push_subscribe`, `my_reminders` | — |
| `note_label_guard` | **026** | — | déclencheur sur `project_notes` | — |
| `notify_signup` | **027** | — | déclencheur sur `companies` | inscriptions.sql |
| `passage_follows_todos` | 025 → **026** | — | déclencheur sur `todos` | — |
| `passage_last_day` | **025** | — | `todo_follows_passage`, `write_passages`, `ext_passage` | — |
| `photo_company` | 017 → **018** | — | — | — |
| `planning` | **025** | app.html, app.js, app/admin.js (Annonces), app/chantiers.js (PROJECTS), app/compte.js (Barre du bas ; Nouveautes (cloche)), app/donnees.js (MODULES METIER (Phase 7)), app/etabli-ecran.js (L'ÉTABLI), app/journal.js, app/listes.js (Intervenants et sous-traitants (prix confidentiels), app/navigation.js (NAVIGATION), app/planning.js (PLANNING (qui est sur quel chantier, semaine par semaine)), app/rappels.js (RAPPELS), app/socle.js (STATE ; Dates du planning), app/village.js (La rue des chantiers livres ; Le planning), batiments.js (LES BÂTIMENTS DU VILLAGE ; Planning ; Trophées), etabli.js (La file), mentions-legales.html, sw.js (Rappels) | `reminder_compose`, `line_dates_moved`, `todo_follows_passage`, `write_passages`, `review_passage`, `ext_report` | batiments.test.mjs, ecrans/accueil-b.js, ecrans/accueil-c.js, ecrans/batiments.js, ecrans/compta.js, ecrans/decor-planning.js, ecrans/encoche.js, ecrans/kit.js, ecrans/languette.js, ecrans/lien-patron.js, ecrans/menu-2.js, ecrans/menu-3.js, ecrans/navigation.js, ecrans/passages-1.js, ecrans/passages-2.js, ecrans/passages-3.js, en-ligne/attaque.js, etabli.test.mjs, lien.sql, passages.sql |
| `progress_out` | **024** | — | `set_progress`, `set_step_weight`, `drop_steps` | — |
| `progress_project` | **024** | — | `add_steps`, `set_progress`, `set_step_weight`, `drop_steps` | — |
| `project_steps_changed` | **024** | — | déclencheur sur `project_steps` | — |
| `protect_company_plan` | **023** | — | déclencheur sur `companies` | — |
| `protect_company_status` | **014** | — | déclencheur sur `companies` | — |
| `protect_profile_sensitive_fields` | 005 → 006 → **014** | — | déclencheur sur `profiles` | — |
| `pulse` | **025** | app/village.js (Le planning) | — | — |
| `push_config_get` | **021** | rappels (serveur) | `push_config_init` | — |
| `push_config_init` | **021** | rappels (serveur) | — | — |
| `push_flush` | **027** | — | `reminders_tick`, `notify_signup` | inscriptions.sql |
| `push_outbox` | **021** | rappels (serveur) | — | droits.sql, inscriptions.sql |
| `push_report` | **021** | rappels (serveur) | — | droits.sql |
| `push_subscribe` | 021 → **027** | app/rappels.js (RAPPELS) | — | inscriptions.sql |
| `push_test_targets` | 021 → **027** | rappels (serveur) | — | inscriptions.sql |
| `push_unsubscribe` | **021** | app/rappels.js (RAPPELS) | — | — |
| `refresh_progress` | **024** | — | `project_steps_changed` | avancement.sql |
| `reject_company` | 006 → **016** | app/admin.js (Espace super-admin) | — | en-ligne/attaque.js |
| `reminder_compose` | 021 → **025** | — | `reminders_tick` | passages.sql |
| `reminder_settings` | **021** | — | `reminders_tick`, `my_reminders` | — |
| `reminders_tick` | 021 → 023 → **027** | rappels (serveur) | — | inscriptions.sql |
| `request_plan` | **023** | app/offres.js (« Mon offre ») | — | — |
| `review_passage` | 025 → **026** | app/etabli-ecran.js (L'ÉTABLI) | — | lien.sql, passages.sql |
| `revoke_invitation` | **010** | app/equipe.js (TEAM (équipe) | — | — |
| `save_reminder_prefs` | **021** | app/rappels.js (RAPPELS) | — | — |
| `set_mail_pref` | **023** | app/offres.js (Conseils par e-mail) | — | — |
| `set_progress` | **024** | app/etabli-ecran.js (L'ÉTABLI) | — | avancement.sql, ecrans/accueil-e.js, ecrans/accueil-f.js |
| `set_step_weight` | **024** | app/etabli-ecran.js (L'ÉTABLI) | — | avancement.sql |
| `set_todo_done` | 012 → **024** | app/etabli-ecran.js (L'ÉTABLI), app/listes.js (Intervenants et sous-traitants (prix confidentiels) | — | avancement.sql, lien.sql, passages.sql |
| `sponsor_click` | **023** | app/offres.js (Encart partenaire (offres avec publicite)) | — | — |
| `tasks_floor` | **024** | — | `refresh_progress` | avancement.sql |
| `team_rewards` | 020 → **024** | app/recompenses.js (RÉCOMPENSES) | — | avancement.sql, ecrans/accueil-b.js, en-ligne/attaque.js |
| `todo_follows_passage` | **025** | — | déclencheur sur `todos` | — |
| `todo_moves_progress` | 024 → **025** | — | déclencheur sur `todos` | — |
| `write_passages` | 025 → **026** | app/chantiers.js (PROJECTS), app/etabli-ecran.js (L'ÉTABLI) | — | ecrans/accueil-gestes.js, ecrans/passages-5.js, lien.sql, passages.sql |
