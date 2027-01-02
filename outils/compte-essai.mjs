// Le compte d'essai du site en ligne : l'entreprise « Démo (essais BabTech) », qui ne sert qu'à vérifier le vrai site après une mise en ligne.
// Personne ne connaît son mot de passe. Au début d'une vérification, on en tire un nouveau au hasard, ici, sur la machine de travail :
//   node outils/compte-essai.mjs
// Le mot de passe s'écrit dans un fichier hors du dépôt ; seule son empreinte, illisible, est affichée. Lancer la requête affichée
// avec le connecteur Supabase (elle ne touche que ce compte), puis : node tests/en-ligne/tour.js
// Entre deux vérifications, le fichier disparaît avec la machine : le compte est alors inutilisable, par quiconque.
import crypto from 'node:crypto'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import bcrypt from 'bcryptjs';
export const ESSAI_EMAIL = 'demo@gestchantier.babtech.fr', ESSAI_ENTREPRISE = 'Démo (essais BabTech)';
export const fichierMdp = () => process.env.ESSAI_MDP || path.join(os.tmpdir(), 'gc-essai', 'mdp');
if (import.meta.filename === path.resolve(process.argv[1] || '')) {
  const mdp = crypto.randomBytes(24).toString('base64url') + 'aA1', f = fichierMdp();
  fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 }); fs.writeFileSync(f, mdp, { mode: 0o600 });
  console.log(`Mot de passe écrit dans ${f} (jamais affiché).\nRequête à lancer dans la base :\n`);
  console.log(`update auth.users set encrypted_password = '${bcrypt.hashSync(mdp, 10)}', updated_at = now() where email = '${ESSAI_EMAIL}' returning email;`);
}
