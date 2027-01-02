// GestChantier, l'appli. Ce fichier ne fait que démarrer : le code vit dans app/, un fichier par écran (docs/carte.md en donne le contenu).
import { supa, state, $, $$ } from './app/socle.js';
import { showAuth } from './app/connexion.js';
import './app/compte.js';
import { navigate } from './app/navigation.js';
import './app/offres.js';
import './app/village.js';
import './app/etabli-ecran.js';
import { setAdminCache } from './app/admin.js';
import './app/accueil.js';
import './app/chantiers.js';
import './app/donnees.js';
import './app/listes.js';
import './app/journal.js';
import './app/compta.js';
import './app/planning.js';
import './app/equipe.js';
import './app/recompenses.js';
import './app/rappels.js';
import { wipe, boot } from './app/session.js';

// Auto-refresh on auth change (other tab logout, etc.)
if (supa) {
  supa.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') { if (state.user) wipe(); showAuth(); }
  });
}

// PWA : enregistrement du service worker (silencieux en cas d'echec)
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
  // Appui sur une notification alors que l'appli est deja ouverte : on va sur le bon ecran
  navigator.serviceWorker.addEventListener('message', e => {
    if (e.data?.type !== 'go' || !state.profile || !$('#page')) return;
    $$('[data-modal]').forEach(m => m.remove());
    if (state.profile.role === 'super_admin') setAdminCache(null);   // l'inscription annoncee doit etre a l'ecran
    navigate(String(e.data.page));
  });
}

// Go!
boot();
