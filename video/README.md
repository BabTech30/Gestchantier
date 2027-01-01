# Vidéos verticales GestChantier

Trois vidéos de 20 secondes (1080 × 1920, 30 images/s) pour TikTok, Reels et Shorts,
avec voix off, sous-titres calés mot à mot et bruitages.

| Vidéo | Sujet | Fichier livré |
|---|---|---|
| `planning` | « Ton planning de la semaine, il est où ? » | `docs/video/tiktok/1-planning.mp4` |
| `journal` | « Vous en êtes où sur mon chantier ? » | `docs/video/tiktok/2-journal.mp4` |
| `poche` | « Tu as mieux à faire que de courir après les infos » | `docs/video/tiktok/3-tout-dans-la-poche.mp4` |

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
