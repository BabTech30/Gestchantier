// Le socle : réglages, état, outils d'écran, thème, messages, fenêtres, dates, libellés. N'importe aucun autre fichier de app/.
import { createClient } from '../vendor/supabase.js';

// ============================================================
// CONFIG
// ============================================================
export const CFG_KEY = 'gc.config.v1';
export const TAB_KEY = 'gc.tab';
// Projet Supabase de l'application. La clé "publishable" est publique par
// conception : la securite vient des regles RLS de la base.
const hashParams = new URLSearchParams(location.hash.replace(/^#/, ''));
export const recoveryToken = hashParams.get('type') === 'recovery' ? hashParams.get('access_token') : null;
const isRecoveryLink = !!recoveryToken;
export const linkError = /error=/.test(location.hash);
export let recoveryPending = isRecoveryLink;
export const setRecoveryPending = v => (recoveryPending = v);   // recoveryPending se réécrit aussi depuis un autre fichier
export let recoveryVerified = false;
export const setRecoveryVerified = v => (recoveryVerified = v);   // recoveryVerified se réécrit aussi depuis un autre fichier

const DEFAULT_CFG = {
  url: 'https://btxottwdtqfqtievrwwd.supabase.co',
  key: 'sb_publishable_rttYMFCyyAh9ofA4MxaCIA_bmy4-33p',
};
// Autre projet Supabase : uniquement en developpement local. En ligne, l'adresse est figee,
// sinon un reglage glisse dans le navigateur pourrait detourner la connexion.
export let customCfg = null;
if (['localhost', '127.0.0.1'].includes(location.hostname)) {
  try { customCfg = JSON.parse(localStorage.getItem(CFG_KEY) || 'null'); } catch { customCfg = null; }
} else {
  localStorage.removeItem(CFG_KEY);
}
const cfg = customCfg || DEFAULT_CFG;

export let supa = null;
if (cfg && cfg.url && cfg.key) {
  try { supa = createClient(cfg.url, cfg.key); }
  catch(e) { console.error('Init Supabase failed', e); }
}

// ============================================================
// STATE
// ============================================================
// Page demandee par une notification (?go=planning) : retenue ici, verifiee a l'affichage (pagesFor)
export let pendingGo = null;
export const setPendingGo = v => (pendingGo = v);   // pendingGo se réécrit aussi depuis un autre fichier
{
  const q = new URLSearchParams(location.search), go = q.get('go');
  if (go) {
    pendingGo = go; q.delete('go');
    history.replaceState({}, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
  }
}

export const state = {
  user: null,
  profile: null,
  company: null,
  page: 'dashboard',
  projects: [],
  search: '',
  filterStatus: '',
  editing: null,
  plan: null,      // offre de l'entreprise (my_plan)
  sponsor: null,   // encart partenaire deja charge
};

// ============================================================
// DOM HELPERS
// ============================================================
export const $  = (s, p=document) => p.querySelector(s);
export const $$ = (s, p=document) => Array.from(p.querySelectorAll(s));
const root  = $('#root');
const toast = $('#toast');

export function tpl(id) {
  const t = document.getElementById(id);
  if (!t) throw new Error('Template missing: ' + id);
  return t.content.cloneNode(true);
}

export function render(node) {
  root.innerHTML = '';
  root.appendChild(node);
  // Ecrans sans en-tete (connexion, attente...) : bouton de theme flottant
  if (!$('[data-action="theme"]', root)) {
    const b = document.createElement('button');
    b.dataset.action = 'theme';
    b.className = 'fixed top-4 left-4 z-30 p-2.5 rounded-full glass text-slate-300';
    b.title = 'Thème clair / sombre'; b.setAttribute('aria-label', 'Changer de thème');
    root.appendChild(b);
  }
  paintThemeButtons();
}

// ---------- Theme clair / sombre ----------
const ICON_SUN  = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const ICON_MOON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
export function isLight() { return document.documentElement.classList.contains('light'); }
export function paintThemeButtons() {
  // L'icone montre le theme vers lequel on bascule
  $$('[data-action="theme"]').forEach(b => { b.innerHTML = isLight() ? ICON_MOON : ICON_SUN; });
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isLight() ? '#eef2f7' : '#04060d');
}
document.addEventListener('click', e => {
  if (!e.target.closest('[data-action="theme"]')) return;
  const light = !isLight();
  document.documentElement.classList.toggle('light', light);
  try { localStorage.setItem('gc.theme', light ? 'light' : 'dark'); } catch (err) {}
  paintThemeButtons();
});

export function bind(scope, key, val) {
  $$(`[data-bind="${key}"]`, scope).forEach(el => { el.textContent = val ?? ''; });
}

// Traduit les messages techniques de la base en francais simple
export function friendly(msg) {
  const m = String(msg ?? '');
  if (/violates check constraint "[^"]*_len"/i.test(m)) return 'Texte trop long : raccourcis-le puis réessaie.';
  if (/row-level security|permission denied/i.test(m))  return 'Action non autorisée avec ton compte.';
  if (/deadlock detected/i.test(m))                      return 'Vous êtes deux à modifier la même chose. Réessaie.';
  if (/duplicate key/i.test(m))                          return 'Cet élément existe déjà.';
  if (/violates (check|foreign key|not-null) constraint/i.test(m)) return 'Information manquante ou incorrecte. Vérifie le formulaire.';
  if (/failed to fetch|networkerror|load failed/i.test(m)) return 'Pas de connexion internet. Réessaie dans un instant.';
  return m;
}
export function notify(msg, type='info', act=null) {   // act : { label, run }, un bouton dans le message
  msg = friendly(msg);
  const colors = {
    info:    'bg-slate-800 border-slate-600',
    success: 'bg-emerald-900/80 border-emerald-600',
    error:   'bg-rose-900/80 border-rose-600',
  };
  const div = document.createElement('div');
  div.className = `${colors[type]} border text-sm px-4 py-2.5 rounded-lg shadow-lg backdrop-blur-md anim-in max-w-sm`;
  div.textContent = msg;
  if (act) { const b = document.createElement('button'); b.type = 'button'; b.className = 'block min-h-[44px] font-bold underline'; b.textContent = act.label; b.addEventListener('click', () => { div.remove(); act.run(); }); div.appendChild(b); }
  toast.appendChild(div);
  const stay = act ? 12000 : 3500;
  setTimeout(() => { div.style.transition = 'opacity .4s'; div.style.opacity = '0'; }, stay);
  setTimeout(() => div.remove(), stay + 500);
}

// Messages d'erreur Supabase Auth les plus courants, en francais
export function authError(error) {
  const m = error.message || '';
  if (/invalid login credentials/i.test(m))  return 'Email ou mot de passe incorrect.';
  if (/email not confirmed/i.test(m))        return 'Confirme d\'abord ton adresse avec le lien reçu par email.';
  if (/already registered/i.test(m))         return 'Un compte existe déjà avec cet email. Connecte-toi.';
  if (/rate limit|not authorized/i.test(m))  return 'L\'email n\'a pas pu être envoyé. Contacte l\'administrateur, il peut te donner un nouveau mot de passe.';
  if (/is invalid/i.test(m))                  return 'Cette adresse email n\'est pas acceptée.';
  if (/IP addresses mismatch/i.test(m))       return 'Ta connexion internet a changé pendant la vérification. Appuie de nouveau sur Valider.';
  if (/invalid totp|mfa.*invalid|code.*invalid/i.test(m)) return 'Code incorrect ou expiré. Réessaie avec le code affiché en ce moment.';
  if (/different from the old/i.test(m))     return 'Choisis un mot de passe différent de l\'ancien.';
  if (/at least \d+ characters/i.test(m))    return 'Mot de passe trop court : 8 caractères minimum.';
  if (/current password/i.test(m))            return 'Mot de passe actuel incorrect.';
  if (/one character of each/i.test(m))       return passwordProblem('');
  if (/password/i.test(m))                   return 'Mot de passe refusé : choisis-en un plus long ou plus complexe.';
  return m;
}

const PW_RULE = '8 caractères minimum, avec une majuscule, une minuscule et un chiffre';
// Renvoie un message si le mot de passe ne respecte pas la regle du serveur, sinon ''
export function passwordProblem(pw) {
  const ok = pw.length >= 8 && /[a-z]/.test(pw) && /[A-Z]/.test(pw) && /[0-9]/.test(pw);
  return ok ? '' : 'Mot de passe trop simple : ' + PW_RULE + '.';
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

export function fmtMoney(n) {
  if (n == null || isNaN(n)) return '-';
  return Number(n).toLocaleString('fr-FR', { style:'currency', currency:'EUR', maximumFractionDigits: 0 });
}
export function fmtDate(d) {
  if (!d) return '';
  return new Date(d).toLocaleDateString('fr-FR', { day:'2-digit', month:'short', year:'numeric' });
}
export function initials(first, last) {
  return ((first||'?').charAt(0) + (last||'').charAt(0)).toUpperCase();
}

// Fenetre generique : titre + contenu HTML
export function openPanel(title, html, wide = false) {
  const el = document.createElement('div');
  el.className = 'fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 anim-in';
  el.dataset.modal = '';
  el.innerHTML = `
    <div class="glass rounded-2xl p-6 w-full ${wide ? 'max-w-4xl' : 'max-w-md'} max-h-[90vh] overflow-y-auto">
      <div class="flex items-center justify-between gap-3 mb-4">
        <h2 class="text-xl font-bold min-w-0 truncate">${escapeHtml(title)}</h2>
        <button type="button" data-action="close" class="text-slate-400 hover:text-white p-1" aria-label="Fermer">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <div data-bind="body">${html}</div>
    </div>`;
  el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-action="close"]')) el.remove(); });
  document.body.appendChild(el);
  return el;
}

// Panneau qui monte du bas de l'ecran (telephone)
export function openSheet(title, html) {
  const el = document.createElement('div');
  el.className = 'fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-end justify-center';
  el.dataset.modal = '';
  el.innerHTML = `
    <div class="sheet glass rounded-t-3xl px-4 pt-3 w-full max-w-lg max-h-[88vh] overflow-y-auto" role="dialog" aria-label="${escapeHtml(title)}">
      <div class="w-10 h-1 rounded-full bg-ink-600 mx-auto mb-3"></div>
      <div class="sheet-top flex items-center justify-between gap-3 mb-2 px-2">
        <h2 class="text-lg font-bold min-w-0 truncate">${escapeHtml(title)}</h2>
        <button type="button" data-action="close" class="text-slate-400 hover:text-white min-w-[44px] min-h-[44px] flex items-center justify-center -mr-2 shrink-0" aria-label="Fermer">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <div data-bind="body">${html}</div>
    </div>`;
  el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-action="close"]')) el.remove(); });
  document.body.appendChild(el);
  return el;
}

// ---------- Dates du planning ----------
export const isoOf = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
export const dateOf = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (iso, n) => { const d = dateOf(iso); d.setDate(d.getDate() + n); return isoOf(d); };
export const mondayOf = iso => addDays(iso, -((dateOf(iso).getDay() + 6) % 7));
export const fmtDay = iso => dateOf(iso).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
export const projectAddress = p => p ? [p.address, p.zip_code, p.city].filter(Boolean).join(' ') : '';
export const mapUrl = p => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(projectAddress(p))}`;
export const mapLink = p => projectAddress(p)
  ? `<a href="${mapUrl(p)}" target="_blank" rel="noopener" class="badge bg-sky-900/60 text-sky-300">Itinéraire</a>` : '';

export const ROLE_LABELS = {
  super_admin: 'Super-admin',
  admin:       "Patron d'entreprise",
  chef:        'Chef de chantier',
  ouvrier:     'Compagnon',
};

export const STATUS_LABELS = {
  devis:    'Devis',
  planifie: 'Planifié',
  en_cours: 'En cours',
  termine:  'Terminé',
  archive:  'Archivé',
};
export const STATUS_COLORS = {
  devis:    'bg-slate-700 text-slate-200',
  planifie: 'bg-sky-900/60 text-sky-300',
  en_cours: 'bg-amber-900/60 text-amber-300',
  termine:  'bg-emerald-900/60 text-emerald-300',
  archive:  'bg-slate-800 text-slate-500',
};
export const PRIO_COLORS = {
  basse:    'bg-slate-800 text-slate-400',
  normale:  'bg-slate-700 text-slate-300',
  haute:    'bg-orange-900/60 text-orange-300',
  urgente:  'bg-rose-900/70 text-rose-300',
};
