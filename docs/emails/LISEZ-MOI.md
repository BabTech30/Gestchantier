# Emails envoyés par GestChantier

Modèles en français des emails de compte, à installer dans Supabase
(Authentication, puis Emails). L'objet de chaque email est dans `objets.json`.

| Fichier | Quand il part |
|---|---|
| `recovery.html` | « Mot de passe oublié ? » |
| `confirmation.html` | Inscription, quand la confirmation d'email est activée |
| `email_change.html` | Changement d'adresse email |

`{{ .ConfirmationURL }}` est remplacé par Supabase par le lien personnel du destinataire.
