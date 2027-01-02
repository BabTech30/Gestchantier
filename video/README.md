# Vidéos GestChantier

Trois vidéos de 20 secondes (1080 × 1920, 30 images/s) pour TikTok, Reels et Shorts,
avec voix off, sous-titres calés mot à mot et bruitages.

| Vidéo | Sujet | Fichier livré |
|---|---|---|
| `planning` | « Ton planning de la semaine, il est où ? » | `docs/video/tiktok/1-planning.mp4` |
| `journal` | « Vous en êtes où sur mon chantier ? » | `docs/video/tiktok/2-journal.mp4` |
| `poche` | « Tu as mieux à faire que de courir après les infos » | `docs/video/tiktok/3-tout-dans-la-poche.mp4` |

## Les vidéos du village (janvier 2027)

Cinq vidéos courtes (verticales, 20 secondes) et une présentation de deux minutes (horizontale, 1920 × 1080),
construites sur l'appli d'aujourd'hui : le village, la languette, la Comptabilité, le lien de l'intervenant.

| Vidéo | Idée | Fichier livré |
|---|---|---|
| `resolution` | « Ma résolution pour 2027 : arrêter de gérer mes chantiers par SMS » | `docs/video/village/1-resolution-2027.mp4` |
| `jeu` | « Tu joues encore sur ton téléphone ? — Non. Je gère mes chantiers. » (deux voix) | `docs/video/village/2-tu-joues.mp4` |
| `maison` | L'immeuble prend un étage par étape finie, puis devient une maison | `docs/video/village/3-l-immeuble-qui-monte.mp4` |
| `ticket` | « Janvier. Ton comptable réclame les tickets de l'année » | `docs/video/village/4-les-tickets.mp4` |
| `lien` | « Ton sous-traitant n'installera jamais ton appli » | `docs/video/village/5-le-lien.mp4` |
| `presentation` | À quoi sert l'appli, d'où elle vient, où elle va | `docs/video/village/presentation-2-minutes.mp4` |
| `dynamique`, `dynamique-haut` | Le même propos en 51 secondes, monté serré, en large et en format téléphone | `docs/video/village/presentation-dynamique.mp4`, `…-telephone.mp4` |

```bash
npm run voix:village              # le texte dit : scripts/voix-village.py (une vidéo : -- lien)
(cd .. && python3 -m http.server 8766 -d public &)
npm run captures:village          # les écrans, le dessin du village état par état, et la page de l'intervenant (vraie fonction, base d'essai)
python3 scripts/fond.py           # la musique de fond de la présentation
python3 scripts/rythme.py         # la musique rythmée de la présentation dynamique, calée sur sa voix (à refaire après la voix)
npm run rendu:village             # → out/*.mp4
```

- **Ce qu'on voit** : `src/histoires.tsx` (les cinq courtes), `src/Presentation.tsx` et `src/Dynamique.tsx` (un seul montage pour les deux formats ; les phrases 12 et 13 de sa voix sont la place de la séquence filmée). Tout est calé sur la voix par
  `at(phrase, "mot")` : changer le texte ne décale rien, mais un mot retiré du texte doit l'être aussi ici (l'erreur le dit).
- **Le village en grand** : `src/Monde.tsx` redessine le vrai dessin de l'appli, relevé dans `src/monde.json`
  (un état par clé : `e1` à `e6` les étages, `livre`, `t1` à `ticket` la banque). La caméra va sur un bâtiment avec `vers(t, "planning")`.
- Après un changement du village dans l'appli : `npm run captures:village`, puis le rendu.
- Les polices se chargent chez Google au rendu. Là où le navigateur de Remotion ne passe pas :
  `NAVIGATEUR=/chemin/vers/chrome npm run rendu:village`.
- Les fichiers livrés sont recompressés pour rester légers :
  `ffmpeg -i out/x.mp4 -c:v libx264 -crf 24 -preset slow -pix_fmt yuv420p -c:a aac -b:a 128k -movflags +faststart …`

## Les trois premières vidéos (écrans classiques)

## Refaire les vidéos

```bash
cd video && npm install

# 1. Voix off + minutage mot à mot (texte dans scripts/voix.py)
pip install edge-tts
npm run voix                      # ou : python3 scripts/voix.py fr-FR-HenriNeural

# 2. Captures de l'appli avec les données de démo (promo/fake-supabase.js)
(cd ../public && python3 -m http.server 8766 &)
npm run captures

# 3. Montage
npm run rendu                     # → out/planning.mp4, out/journal.mp4, out/poche.mp4
```

## Où changer quoi

- **Le texte dit** : `scripts/voix.py`, puis `npm run voix`. Les sous-titres et le rythme
  du montage suivent tout seuls (ils lisent `src/voix/*.json`).
- **La voix** : remplacer `public/voix/<video>.mp3` par un autre enregistrement
  *du même texte* ne suffit pas : il faut aussi son minutage dans `src/voix/<video>.json`
  (un mot = `{ t, s, e }`, début et fin en secondes).
- **Les plans** (quel écran, quel zoom, quoi entourer) : `src/videos.ts`.
- **L'habillage** (couleurs, téléphone, sous-titres, écran final) : `src/Ad.tsx`.
- **Les écrans montrés** : `scripts/captures.js` (il relève aussi la position des
  éléments entourés, dans `src/zones.json`).

## À savoir

- La voix actuelle est une voix de synthèse Microsoft (edge-tts), utilisée comme
  **maquette**. Avant de payer de la publicité, la remplacer par une voix sous licence
  (ou une vraie voix).
- Les bruitages de `public/sons/` sont fabriqués avec ffmpeg : aucun droit à payer.
- Pas de musique dans les fichiers : l'ajouter dans TikTok (son du moment, volume bas).
- Les 410 pixels du bas et le bord droit restent vides exprès : TikTok y affiche
  ses boutons et la description.
- Remotion est gratuit pour une entreprise de 3 personnes ou moins.

## Les vidéos de chantier (filmées par le propriétaire)

Montées à partir de vraies vidéos de chantier, dans `src/Chantier.tsx` :

- `chantier-question` (une question qui partage) et `chantier-details` (trois détails numérotés, on vote avec un chiffre) :
  13 secondes, sans voix ; la liste des plans donne où chacun commence dans la vidéo filmée, sa vitesse, sa durée en temps
  de musique et son étiquette.
- `chantier-film` : l'avant et l'après en 55 secondes, avec une voix qui pose des questions (`npm run voix:village -- chantier`,
  puis `python3 scripts/rythme.py chantier` pour la musique calée dessus). Un plan par bout de phrase ; la révélation tombe
  sur « Disparue », au retour du rythme. Une phrase dite par le propriétaire dans sa vidéo est gardée telle quelle
  (`public/perso/voix-1.wav`, découpée avec ffmpeg aux instants relevés par une transcription).

- Les vidéos filmées se posent dans `public/perso/` (hors du dépôt, comme les vidéos rendues) sous les noms attendus par le
  montage (`chantier-1.mp4` l'avant, `chantier-2.mp4` la suite), en 1080 × 1920 :
  `ffmpeg -i IMG.mp4 -vf scale=1080:1920,fps=60 -c:v libx264 -crf 15 -g 30 public/perso/chantier-2.mp4`.
- Un plan change sur un temps fort de `public/sons/rythme-court.mp3` (fabriqué par `scripts/rythme.py`). Le son d'origine est coupé.
- **Rien n'est écrit ni dit sur le chantier qui ne se voie à l'image ou que le propriétaire n'ait dit** : les faits (lieu, travaux, dates) viennent de lui.
- L'intérieur meublé d'un client ne se montre pas sans son accord : le film ne garde que l'étage en travaux.
- Une personne reconnaissable n'apparaît qu'avec son accord : sinon, choisir d'autres plans ou recadrer (`zoom`).
