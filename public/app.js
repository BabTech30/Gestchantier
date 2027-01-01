import { createClient } from './vendor/supabase.js';
import * as E from './etabli.js';   // les calculs de l'établi : ordre des cartes, étages, jours travaillés

// ============================================================
// CONFIG
// ============================================================
const CFG_KEY = 'gc.config.v1';
const TAB_KEY = 'gc.tab';
// Projet Supabase de l'application. La clé "publishable" est publique par
// conception : la securite vient des regles RLS de la base.
const hashParams = new URLSearchParams(location.hash.replace(/^#/, ''));
const recoveryToken = hashParams.get('type') === 'recovery' ? hashParams.get('access_token') : null;
const isRecoveryLink = !!recoveryToken;
const linkError = /error=/.test(location.hash);
let recoveryPending = isRecoveryLink;
let recoveryVerified = false;

const DEFAULT_CFG = {
  url: 'https://btxottwdtqfqtievrwwd.supabase.co',
  key: 'sb_publishable_rttYMFCyyAh9ofA4MxaCIA_bmy4-33p',
};
// Autre projet Supabase : uniquement en developpement local. En ligne, l'adresse est figee,
// sinon un reglage glisse dans le navigateur pourrait detourner la connexion.
let customCfg = null;
if (['localhost', '127.0.0.1'].includes(location.hostname)) {
  try { customCfg = JSON.parse(localStorage.getItem(CFG_KEY) || 'null'); } catch { customCfg = null; }
} else {
  localStorage.removeItem(CFG_KEY);
}
const cfg = customCfg || DEFAULT_CFG;

let supa = null;
if (cfg && cfg.url && cfg.key) {
  try { supa = createClient(cfg.url, cfg.key); }
  catch(e) { console.error('Init Supabase failed', e); }
}

// ============================================================
// STATE
// ============================================================
// Page demandee par une notification (?go=planning) : retenue ici, verifiee a l'affichage (pagesFor)
let pendingGo = null;
{
  const q = new URLSearchParams(location.search), go = q.get('go');
  if (go) {
    pendingGo = go; q.delete('go');
    history.replaceState({}, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
  }
}

const state = {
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
const $  = (s, p=document) => p.querySelector(s);
const $$ = (s, p=document) => Array.from(p.querySelectorAll(s));
const root  = $('#root');
const toast = $('#toast');

function tpl(id) {
  const t = document.getElementById(id);
  if (!t) throw new Error('Template missing: ' + id);
  return t.content.cloneNode(true);
}

function render(node) {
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
function isLight() { return document.documentElement.classList.contains('light'); }
function paintThemeButtons() {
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

function bind(scope, key, val) {
  $$(`[data-bind="${key}"]`, scope).forEach(el => { el.textContent = val ?? ''; });
}

// Traduit les messages techniques de la base en francais simple
function friendly(msg) {
  const m = String(msg ?? '');
  if (/violates check constraint "[^"]*_len"/i.test(m)) return 'Texte trop long : raccourcis-le puis réessaie.';
  if (/row-level security|permission denied/i.test(m))  return 'Action non autorisée avec ton compte.';
  if (/deadlock detected/i.test(m))                      return 'Vous êtes deux à modifier la même chose. Réessaie.';
  if (/duplicate key/i.test(m))                          return 'Cet élément existe déjà.';
  if (/violates (check|foreign key|not-null) constraint/i.test(m)) return 'Information manquante ou incorrecte. Vérifie le formulaire.';
  if (/failed to fetch|networkerror|load failed/i.test(m)) return 'Pas de connexion internet. Réessaie dans un instant.';
  return m;
}
function notify(msg, type='info', act=null) {   // act : { label, run }, un bouton dans le message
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
function authError(error) {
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
function passwordProblem(pw) {
  const ok = pw.length >= 8 && /[a-z]/.test(pw) && /[A-Z]/.test(pw) && /[0-9]/.test(pw);
  return ok ? '' : 'Mot de passe trop simple : ' + PW_RULE + '.';
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function fmtMoney(n) {
  if (n == null || isNaN(n)) return '-';
  return Number(n).toLocaleString('fr-FR', { style:'currency', currency:'EUR', maximumFractionDigits: 0 });
}
function fmtDate(d) {
  if (!d) return '';
  return new Date(d).toLocaleDateString('fr-FR', { day:'2-digit', month:'short', year:'numeric' });
}
function initials(first, last) {
  return ((first||'?').charAt(0) + (last||'').charAt(0)).toUpperCase();
}

// ============================================================
// SETUP SCREEN
// ============================================================
function showSetup() {
  const node = tpl('tpl-setup');
  $('form[data-form="setup"]', node).addEventListener('submit', e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const url = f.get('url').trim();
    const key = f.get('key').trim();
    if (!url.startsWith('https://') || !url.includes('.supabase.co')) {
      notify("URL Supabase invalide", 'error'); return;
    }
    localStorage.setItem(CFG_KEY, JSON.stringify({ url, key }));
    location.reload();
  });
  render(node);
}

// ============================================================
// AUTH SCREEN
// ============================================================
function showAuth() {
  const node = tpl('tpl-auth');
  const tabs = $$('.tab-btn', node);
  const formLogin  = $('form[data-form="login"]',  node);
  const formSignup = $('form[data-form="signup"]', node);

  function setTab(name) {
    localStorage.setItem(TAB_KEY, name);
    tabs.forEach(b => {
      const active = b.dataset.tab === name;
      b.classList.toggle('bg-brand-500', active);
      b.classList.toggle('text-onbrand', active);
      b.classList.toggle('text-slate-400', !active);
    });
    formLogin.classList.toggle('hidden',  name !== 'login');
    formSignup.classList.toggle('hidden', name !== 'signup');
  }
  tabs.forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
  setTab(localStorage.getItem(TAB_KEY) || 'login');

  // Adresse e-mail retenue sur cet appareil. Le mot de passe, lui, n'est jamais garde par l'appli :
  // c'est le telephone ou le navigateur qui propose de l'enregistrer (trousseau, Face ID...).
  const savedEmail = lsGet('gc.email');
  if (savedEmail) formLogin.elements.email.value = savedEmail;

  formLogin.addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const btn = e.target.querySelector('button[type=submit]') || e.target.querySelector('button');
    btn.disabled = true; btn.textContent = '...';
    const { data, error } = await supa.auth.signInWithPassword({
      email: f.get('email').trim(),
      password: f.get('password'),
    });
    btn.disabled = false; btn.textContent = 'Se connecter';
    if (error) { notify(authError(error), 'error'); return; }
    lsSet('gc.email', f.get('remember') ? f.get('email').trim() : null);
    await boot();
    if (data && data.weakPassword) notify('Ton mot de passe ne respecte plus les règles de sécurité. Change-le dans « Mon compte ».', 'info');
  });

  formSignup.addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const btn = e.target.querySelector('button[type=submit]') || e.target.querySelector('button');
    btn.disabled = true; btn.textContent = '...';
    const email = f.get('email').trim();
    const password = f.get('password');
    const pb = passwordProblem(password);
    if (pb) { btn.disabled = false; btn.textContent = 'Créer mon compte'; notify(pb, 'error'); return; }
    const { data, error } = await supa.auth.signUp({
      email, password,
      options: { emailRedirectTo: location.origin + location.pathname, data: {
        first_name: f.get('first_name').trim(),
        last_name:  f.get('last_name').trim(),
        ...(f.get('conseils') ? { conseils: true } : {}),
      }}
    });
    btn.disabled = false; btn.textContent = 'Créer mon compte';
    if (error) { notify(authError(error), 'error'); return; }
    if (!data.session) {
      notify('Un email vient de t\'être envoyé : appuie sur le lien qu\'il contient pour activer ton compte. Pense à regarder dans les spams.', 'success');
      setTab('login');
    } else {
      // Mettre a jour le profile avec first_name / last_name
      await supa.from('profiles').update({
        first_name: f.get('first_name').trim(),
        last_name:  f.get('last_name').trim(),
      }).eq('id', data.user.id);
      boot();
    }
  });

  $('button[data-action="forgot"]', node).addEventListener('click', async e => {
    const email = formLogin.querySelector('[name=email]').value.trim();
    if (!email) { notify("Saisis d'abord ton email ci-dessus, puis appuie de nouveau ici.", 'info'); return; }
    e.target.disabled = true;
    const { error } = await supa.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    e.target.disabled = false;
    if (error) { notify(authError(error), 'error'); return; }
    notify('Si un compte existe avec cet email, un lien vient de lui être envoyé. Pense à regarder dans les spams.', 'success');
  });

  const resetBtn = $('button[data-action="reset-config"]', node);
  if (!customCfg) resetBtn.remove();
  resetBtn.addEventListener('click', () => {
    if (confirm('Effacer la configuration Supabase locale ?')) {
      localStorage.removeItem(CFG_KEY);
      location.reload();
    }
  });

  render(node);
}

// ============================================================
// ONBOARDING
// ============================================================
function showOnboarding() {
  const node = tpl('tpl-onboarding');
  $('form[data-form="create-company"]', node).addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = '...';
    const { error } = await supa.rpc('create_company_and_become_admin', {
      p_company_name: f.get('name').trim(),
      p_trade: f.get('trade'),
    });
    btn.disabled = false; btn.textContent = "Créer l'entreprise";
    if (error) { notify(error.message, 'error'); return; }
    notify('Entreprise créée !', 'success');
    boot();
  });
  $('button[data-action="logout"]', node).addEventListener('click', logout);
  render(node);
}

// ============================================================
// MOT DE PASSE
// ============================================================
// Branche un formulaire "nouveau mot de passe + confirmation" ; appelle done() en cas de succes
function wirePasswordForm(form, done) {
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(form);
    if (f.get('password') !== f.get('confirm')) { notify('Les deux mots de passe sont différents.', 'error'); return; }
    const pb = passwordProblem(f.get('password'));
    if (pb) { notify(pb, 'error'); return; }
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    const attrs = { password: f.get('password') };
    if (f.get('current')) attrs.current_password = f.get('current');   // exige dans « Mon compte »
    const { error } = await supa.auth.updateUser(attrs);
    btn.disabled = false;
    if (error) { notify(authError(error), 'error'); return; }
    notify('Mot de passe enregistré', 'success');
    done();
  });
}
function showNewPassword() {
  const node = tpl('tpl-newpass');
  wirePasswordForm($('form[data-form="newpass"]', node), () => { recoveryPending = false; boot(); });
  $('button[data-action="logout"]', node).addEventListener('click', () => { recoveryPending = false; logout(); });
  render(node);
}

// Fenetre generique : titre + contenu HTML
function openPanel(title, html, wide = false) {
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
function openSheet(title, html) {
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

// Menu « Plus » : les pages moins frequentes, puis les reglages
const ico = d => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const MORE_ICONS = {
  todos:     '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  materials: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.27 6.96L12 12.01l8.73-5.05M12 22.08V12"/>',
  tools:     '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  messages:  '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  offer:     '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><path d="M7 7h.01"/>',
  team:      '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  contractors: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
  accounting: '<path d="M5 3h14v18l-2.5-1.8L14 21l-2-1.8L10 21l-2.5-1.8L5 21z"/><path d="M9 8h6M9 12h6"/>',
  rewards:   '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  bell:      '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  account:   '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  refresh:   '<path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
  logout:    '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  sun:       '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon:      '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
};
// ---------- Barre du bas : repliable en une languette ----------
// Un seul réglage, gardé sur l'appareil, pour la barre et pour le panneau du village.
const barMin = () => lsGet('gc.v.fold') === '1';
const setBarMin = v => lsSet('gc.v.fold', v ? '1' : null);
let barPanel = null;   // le panneau du village est posé sur la barre : 'open' ou 'folded' (sa poignée commande alors les deux) ; sinon null
function drawTabbar(panel = barPanel) {
  barPanel = panel;
  const bar = $('.tabbar'), tab = bar && $('.bar-tab', bar); if (!tab) return 0;
  const mini = panel ? panel === 'folded' : barMin();
  bar.classList.toggle('mini', mini); bar.classList.toggle('on-panel', !!panel);
  tab.setAttribute('aria-expanded', String(!mini)); tab.setAttribute('aria-label', mini ? 'Ouvrir le menu' : 'Réduire le menu');
  const h = getComputedStyle(bar).display === 'none' ? 0 : bar.offsetHeight;
  document.documentElement.style.setProperty('--tab-h', `${h}px`);
  return h;
}
addEventListener('resize', () => drawTabbar());
// Une poignée se touche, ou se tire : vers le bas pour réduire, vers le haut pour dérouler
function pullable(box, sel, folded, set) {
  let from = null, mute = 0;
  box.addEventListener('pointerdown', e => { const grip = e.isPrimary && e.target.closest(sel); from = grip ? e.clientY : null;
    if (grip) try { grip.setPointerCapture(e.pointerId); } catch (err) {} });   // le doigt (ou la souris) peut finir son geste hors de la poignee
  box.addEventListener('pointercancel', () => { from = null; });
  box.addEventListener('pointerup', e => { if (from === null) return; const d = e.clientY - from; from = null;
    if (Math.abs(d) < 24) return;
    mute = performance.now() + 350;   // le clic qui suit le geste ne doit pas defaire ce qu'il vient de faire
    if (d < 0 === folded()) set(d > 0); });
  box.addEventListener('click', e => { if (performance.now() < mute && e.target.closest(sel)) { mute = 0; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
}

function openMore() {
  const pages = MORE_PAGES.filter(p => pagesFor(state.profile.role).includes(p));
  const row = (attr, icon, label, on = false) => `<button type="button" ${attr} class="sheet-row ${on ? 'on' : ''}">${ico(MORE_ICONS[icon])}<span>${label}</span></button>`;
  const el = openSheet('Plus', `
    ${pages.filter(p => !LIST_PAGES.includes(p)).map(p => row(`data-go="${p}"`, p, PAGE_TITLES[p], state.page === p)).join('')}
    <div class="sheet-h">Les listes de tous les chantiers</div>
    ${pages.filter(p => LIST_PAGES.includes(p)).map(p => row(`data-go="${p}"`, p, PAGE_TITLES[p], state.page === p)).join('')}
    <div class="border-t border-ink-700/50 my-2"></div>
    ${state.profile.role === 'admin' ? row('data-do="offer"', 'offer', 'Mon offre') : ''}
    ${row('data-do="reminders"', 'bell', 'Rappels')}
    ${row('data-do="account"', 'account', 'Mon compte')}
    ${row('data-do="theme"', isLight() ? 'moon' : 'sun', isLight() ? 'Passer en thème sombre' : 'Passer en thème clair')}
    ${row('data-do="refresh"', 'refresh', 'Rafraîchir')}
    ${row('data-do="logout"', 'logout', 'Déconnexion')}
    <p class="text-xs text-slate-500 px-3 pt-3">${escapeHtml(`${state.profile.first_name || ''} ${state.profile.last_name || ''}`.trim() || state.profile.email)} · ${escapeHtml(ROLE_LABELS[state.profile.role] || '')}</p>`);
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-go], [data-do]'); if (!b) return;
    el.remove();
    if (b.dataset.go) return navigate(b.dataset.go);
    ({ account: openAccount, offer: openOffer, reminders: openReminders, refresh: () => renderPage(true), logout,
       theme: () => { const light = !isLight(); document.documentElement.classList.toggle('light', light);
                      try { localStorage.setItem('gc.theme', light ? 'light' : 'dark'); } catch (err) {} paintThemeButtons(); } })[b.dataset.do]?.();
  });
}

// Mon compte : changer son mot de passe, exporter les donnees (patron)
function openAccount() {
  const input = 'w-full bg-ink-900 border border-ink-700 rounded-lg px-3 py-2.5 focus:outline-none focus:border-brand-500';
  const isAdmin = state.profile.role === 'admin';
  const el = openPanel('Mon compte', `
    <p class="text-sm text-slate-400 mb-5">${escapeHtml(state.profile.email)} · ${escapeHtml(ROLE_LABELS[state.profile.role] || '')}</p>
    <h3 class="font-semibold mb-3">Changer mon mot de passe</h3>
    <form data-form="password" class="space-y-3">
      <input name="current" type="password" required autocomplete="current-password" placeholder="Mot de passe actuel" class="${input}">
      <input name="password" type="password" required minlength="8" autocomplete="new-password" placeholder="Nouveau mot de passe" class="${input}">
      <input name="confirm" type="password" required minlength="8" autocomplete="new-password" placeholder="Confirmation" class="${input}">
      <button type="submit" class="w-full bg-brand-500 hover:bg-brand-400 text-onbrand font-bold py-2.5 rounded-lg transition">Enregistrer</button>
    </form>
    <h3 class="font-semibold mt-7 mb-1">Double authentification</h3>
    <div data-bind="mfa"><div class="spinner my-3"></div></div>
    ${state.profile.role === 'super_admin' ? '' : `
      <h3 class="font-semibold mt-7 mb-1">Rappels</h3>
      <p class="text-sm text-slate-400 mb-3">Ta journée le matin, le journal le soir : choisis tes rappels et leurs horaires.</p>
      <button type="button" data-action="reminders" class="w-full bg-ink-700 hover:bg-ink-600 font-bold py-2.5 rounded-lg transition">Régler mes rappels</button>`}
    ${isAdmin && state.company ? `
      <h3 class="font-semibold mt-7 mb-1">Mon entreprise</h3>
      <p class="text-sm text-slate-400 mb-3">Le métier de <b class="text-slate-200">${escapeHtml(state.company.name || 'ton entreprise')}</b>. Il sert à adapter l'appli à ton métier, par exemple l'habillage du village.</p>
      <label class="block text-xs uppercase tracking-wide text-slate-400 mb-1" for="company-trade">Corps de métier</label>
      <select id="company-trade" data-bind="company-trade" class="${input}">
        <option value="">Non précisé</option>
        ${[...new Set([...TRADES, state.company.trade].filter(Boolean))].map(t => `<option ${state.company.trade === t ? 'selected' : ''}>${escapeHtml(t)}</option>`).join('')}
      </select>` : ''}
    ${isAdmin ? `
      <h3 class="font-semibold mt-7 mb-1">Mon offre</h3>
      <p class="text-sm text-slate-400 mb-3">${state.plan?.plan ? `Ton entreprise est en offre <b class="text-slate-200">${escapeHtml(state.plan.plan.name)}</b>.` : 'Ce que comprend ton offre, et les autres offres.'}</p>
      <button type="button" data-action="offer" class="w-full bg-ink-700 hover:bg-ink-600 font-bold py-2.5 rounded-lg transition">Voir mon offre</button>` : ''}
    ${state.profile.role === 'super_admin' ? '' : `
      <div data-bind="conseils-wrap">
        <h3 class="font-semibold mt-7 mb-2">Conseils par e-mail</h3>
        <label class="flex items-start gap-3 text-sm text-slate-300 cursor-pointer">
          <input type="checkbox" data-bind="conseils" disabled class="mt-0.5 w-5 h-5 shrink-0 accent-brand-500">
          <span>Recevoir les conseils et les nouveautés de GestChantier. Quelques e-mails par mois, désinscription en un clic. <a href="mentions-legales.html#conseils" class="underline">En savoir plus</a></span>
        </label>
      </div>`}
    <h3 class="font-semibold mt-7 mb-1">Mes appareils</h3>
    <p class="text-sm text-slate-400 mb-3">Téléphone perdu ou ordinateur prêté ? Ferme ta session partout ailleurs, tu restes connecté ici.</p>
    <button type="button" data-action="signout-others" class="w-full bg-ink-700 hover:bg-ink-600 font-bold py-2.5 rounded-lg transition">Déconnecter mes autres appareils</button>
    ${isAdmin ? `
      <h3 class="font-semibold mt-7 mb-1">Mes données</h3>
      <p class="text-sm text-slate-400 mb-3">Télécharge une copie de toutes les données de ton entreprise : chantiers, tâches, planning, intervenants et prix, matériel, outillage, messages, journal.</p>
      <button type="button" data-action="export" class="w-full bg-ink-700 hover:bg-ink-600 font-bold py-2.5 rounded-lg transition">Exporter mes données</button>` : ''}
    <p class="text-xs text-slate-500 text-center mt-7"><a href="mentions-legales.html" data-legal class="underline hover:text-slate-300">Mentions légales et confidentialité</a></p>`);
  wirePasswordForm($('form[data-form="password"]', el), () => el.remove());
  $('[data-action="export"]', el)?.addEventListener('click', exportCompanyData);
  $('[data-action="reminders"]', el)?.addEventListener('click', () => { el.remove(); openReminders(); });
  $('[data-action="signout-others"]', el).addEventListener('click', async () => {
    const { error } = await supa.auth.signOut({ scope: 'others' });
    notify(error ? authError(error) : 'Tes autres appareils sont déconnectés', error ? 'error' : 'success');
  });
  paintMfa($('[data-bind="mfa"]', el));
  wireMailPref($('[data-bind="conseils"]', el));
  // Le patron peut corriger le metier de son entreprise (choisi a l'inscription)
  const tradeSel = $('[data-bind="company-trade"]', el);
  tradeSel?.addEventListener('change', async () => {
    const before = state.company.trade || '', trade = tradeSel.value || null;
    tradeSel.disabled = true;
    // on redemande la ligne : si la base refuse en silence (aucune ligne modifiee), on le voit
    const { data, error } = await supa.from('companies').update({ trade }).eq('id', state.company.id).select('id');
    tradeSel.disabled = false;
    if (error || (Array.isArray(data) && !data.length)) { tradeSel.value = before; notify("Le métier n'a pas pu être enregistré. Réessaie dans un instant.", 'error'); return; }
    state.company.trade = trade;
    notify(trade ? `Métier enregistré : ${trade}` : 'Métier retiré', 'success');
    if (state.page === 'dashboard') renderPage();
  });
}

// ---------- Double authentification (code a 6 chiffres) ----------
const BTN_SOFT = 'w-full bg-ink-700 hover:bg-ink-600 font-bold py-2.5 rounded-lg transition';
const BTN_MAIN = 'w-full bg-brand-500 hover:bg-brand-400 text-onbrand font-bold py-2.5 rounded-lg transition';
async function paintMfa(box) {
  const { data, error } = await supa.auth.mfa.listFactors();
  if (error) { box.innerHTML = `<p class="text-sm text-rose-300">${escapeHtml(authError(error))}</p>`; return; }
  const active = (data.all || []).find(f => f.status === 'verified');
  if (active) {
    box.innerHTML = `
      <p class="text-sm mb-3"><span class="badge bg-emerald-900/60 text-emerald-300">Activée</span> <span class="text-slate-400">Un code est demandé à chaque connexion.</span></p>
      <button type="button" class="${BTN_SOFT}">Désactiver</button>`;
    $('button', box).addEventListener('click', async () => {
      if (!confirm('Désactiver la double authentification ? Ton compte ne sera plus protégé que par ton mot de passe.')) return;
      const { error } = await supa.auth.mfa.unenroll({ factorId: active.id });
      if (error) { notify(authError(error), 'error'); return; }
      await supa.auth.refreshSession();
      notify('Double authentification désactivée', 'info');
      paintMfa(box);
    });
    return;
  }
  box.innerHTML = `
    <p class="text-sm text-slate-400 mb-3">En plus du mot de passe, un code à 6 chiffres donné par ton téléphone est demandé à la connexion. Même si quelqu'un vole ton mot de passe, il ne peut pas entrer.</p>
    <button type="button" class="${BTN_SOFT}">Activer</button>`;
  $('button', box).addEventListener('click', () => startMfaEnroll(box, (data.all || []).filter(f => f.status !== 'verified')));
}
async function startMfaEnroll(box, stale) {
  box.innerHTML = '<div class="spinner my-3"></div>';
  for (const f of stale) await supa.auth.mfa.unenroll({ factorId: f.id });   // tentatives non terminees
  const { data, error } = await supa.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'GestChantier ' + Date.now() });
  if (error) { notify(authError(error), 'error'); paintMfa(box); return; }
  box.innerHTML = `
    <ol class="text-sm text-slate-400 space-y-2 list-decimal pl-5 mb-3">
      <li>Installe une application d'authentification sur ton téléphone (Google Authenticator, Microsoft Authenticator…).</li>
      <li>Sur ce téléphone, appuie sur le bouton ci-dessous. Sur un ordinateur, scanne le QR code avec l'application.</li>
      <li>Saisis le code à 6 chiffres qu'elle affiche.</li>
    </ol>
    <a data-bind="uri" class="${BTN_SOFT} block text-center mb-3">Ouvrir mon application d'authentification</a>
    <img data-bind="qr" alt="QR code" class="bg-white p-2 rounded-lg w-44 h-44 mx-auto mb-3">
    <p class="text-xs text-slate-500 mb-3 break-all text-center">Clé à saisir à la main si besoin : <b class="font-mono text-slate-300">${escapeHtml(data.totp.secret)}</b></p>
    <form class="space-y-3">
      <input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code" placeholder="Code à 6 chiffres" class="w-full bg-ink-900 border border-ink-700 rounded-lg px-3 py-2.5 text-center font-mono tracking-widest focus:outline-none focus:border-brand-500">
      <button type="submit" class="${BTN_MAIN}">Valider et activer</button>
    </form>`;
  $('[data-bind="qr"]', box).src = data.totp.qr_code;
  $('[data-bind="uri"]', box).href = data.totp.uri;
  $('form', box).addEventListener('submit', async e => {
    e.preventDefault();
    const { error } = await supa.auth.mfa.challengeAndVerify({ factorId: data.id, code: e.target.elements.code.value.trim() });
    if (error) { notify(authError(error), 'error'); return; }
    notify('Double authentification activée', 'success');
    paintMfa(box);
  });
}
function showMfaChallenge() {
  const node = tpl('tpl-mfa');
  const form = $('form[data-form="mfa"]', node);
  $('[data-action="logout"]', node).addEventListener('click', logout);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    const { data } = await supa.auth.mfa.listFactors();
    const factor = (data?.all || []).find(f => f.status === 'verified');
    const { error } = factor ? await supa.auth.mfa.challengeAndVerify({ factorId: factor.id, code: form.elements.code.value.trim() })
                             : { error: { message: 'Aucune double authentification trouvée sur ce compte.' } };
    btn.disabled = false;
    if (error) { notify(authError(error), 'error'); form.reset(); return; }
    boot();
  });
  render(node);
}

// ---------- Nouveautes (cloche) ----------
const seenKey = () => `gc.seen.${state.user.id}`;
let notifs = [];
async function refreshBell() {
  const badge = $('[data-bind="bell-count"]');
  if (!badge || !state.company) return;
  let since = null;
  try { since = localStorage.getItem(seenKey()); } catch (e) {}
  since = since || new Date(Date.now() - 7 * 86400e3).toISOString();
  const me = state.user.id;
  const q = (table, filter = x => x) => filter(supa.from(table).select('*').gt('created_at', since))
    .order('created_at', { ascending: false }).limit(20).then(r => r.data || []);
  const [notices, todos, msgs, assigns, notes] = await Promise.all([
    q('platform_notices', x => x.gt('expires_at', new Date().toISOString())),
    q('todos', x => x.eq('assigned_to', me).eq('done', false)),
    q('announcements'),
    supa.from('assignments').select('*').eq('user_id', me).gt('created_at', since).gte('day', todayISO()).order('created_at', { ascending: false }).limit(100).then(r => r.data || []),
    canManage() ? q('project_notes') : [],
  ]);
  notifs = [
    ...notices.filter(n => !readNotices().includes(n.id)).map(n => ({ at: n.created_at, page: 'dashboard', title: 'Message de GestChantier', text: n.title })),
    ...todos.filter(t => t.created_by !== me).map(t => ({ at: t.created_at, page: 'todos', title: 'Nouvelle tâche pour toi', text: t.title, project: t.project_id })),
    ...msgs.filter(m => m.author_id !== me && !readMsgs().includes(m.id)).map(m => ({ at: m.created_at, page: 'messages', title: 'Nouveau message', text: m.title })),
    // une ligne par passage, pas une par jour
    ...Object.values(Object.groupBy ? Object.groupBy(assigns.filter(a => a.created_by !== me), a => a.passage_id || a.id) : assigns.filter(a => a.created_by !== me).reduce((o, a) => { (o[a.passage_id || a.id] ||= []).push(a); return o; }, {}))
      .map(l => ({ at: l[0].created_at, page: 'planning', title: 'Tu es placé', text: E.cap(E.daysWords(l.map(a => ({ d: a.day, s: a.slot })), todayISO())), project: l[0].project_id })),
    ...notes.filter(n => n.author_id !== me).map(n => ({ at: n.created_at, page: 'projects', title: n.photo_path ? 'Nouvelle photo de chantier' : 'Nouvelle note de chantier', text: [(n.author_label || '').split(' · ')[0], n.content].filter(Boolean).join(' : '), project: n.project_id })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  badge.textContent = notifs.length > 9 ? '9+' : notifs.length;
  badge.classList.toggle('hidden', !notifs.length);
  badge.classList.toggle('flex', !!notifs.length);
}
async function openBell() {
  if (needProjects()) await loadProjects();
  const el = openPanel('Nouveautés', notifs.length ? `<div class="space-y-2">${notifs.map((n, i) => `
      <button type="button" data-i="${i}" class="w-full text-left p-3 rounded-lg bg-ink-900/40 hover:bg-ink-700/50 transition">
        <div class="flex justify-between gap-3 text-xs text-slate-500"><b class="text-slate-300">${escapeHtml(n.title)}</b><span class="whitespace-nowrap">${fmtAgo(n.at)}</span></div>
        <div class="text-sm truncate">${escapeHtml([n.text, projectName(n.project)].filter(Boolean).join(' · '))}</div>
      </button>`).join('')}</div>` : '<p class="text-sm text-slate-500">Rien de nouveau depuis ta dernière visite.</p>');
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-i]'); if (!b) return;
    el.remove(); navigate(notifs[b.dataset.i]?.page || 'dashboard');
  });
  try { localStorage.setItem(seenKey(), new Date().toISOString()); } catch (e) {}
  const shown = notifs; await refreshBell(); notifs = shown;   // la pastille disparait, la liste ouverte reste cliquable
}
setInterval(() => { if (document.visibilityState === 'visible' && state.profile) refreshBell(); }, 120000);

// ---------- Dates du planning ----------
const isoOf = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
const dateOf = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (iso, n) => { const d = dateOf(iso); d.setDate(d.getDate() + n); return isoOf(d); };
const mondayOf = iso => addDays(iso, -((dateOf(iso).getDay() + 6) % 7));
const fmtDay = iso => dateOf(iso).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const projectAddress = p => p ? [p.address, p.zip_code, p.city].filter(Boolean).join(' ') : '';
const mapUrl = p => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(projectAddress(p))}`;
const mapLink = p => projectAddress(p)
  ? `<a href="${mapUrl(p)}" target="_blank" rel="noopener" class="badge bg-sky-900/60 text-sky-300">Itinéraire</a>` : '';

async function exportCompanyData() {
  // par tranches de 1000 : la base n'en rend jamais plus d'un coup. Une seule lecture ratee, et rien n'est telecharge.
  const all = async (table, col, key = 'id') => { const out = []; for (;;) { let q = supa.from(table).select('*').order(col); if (key !== col) q = q.order(key); const { data, error } = await q.range(out.length, out.length + 999); if (error) throw error; out.push(...data); if (data.length < 1000) return out; } };
  let got; try { const kept = fellBack; await Promise.all([loadMembers(true), loadProjects()]); if (kept !== fellBack || loadFailed.has('members') || loadFailed.has('projects')) throw new Error("Je n'ai pas pu relire l'équipe ou les chantiers.");
    got = await Promise.all([all('project_notes', 'created_at'), all('todos', 'created_at'), all('project_steps', 'created_at'), all('project_progress', 'project_id', 'project_id'), all('materials', 'created_at'), all('tools', 'created_at'), all('announcements', 'created_at'),
      ...(canManage() ? [all('contractors', 'created_at'), all('project_contractors', 'created_at'), all('passages', 'created_at')] : [[], [], []]), all('assignments', 'day'), isOwner() ? all('receipts', 'day') : []]);
  } catch (e) { notify(`L'export n'est pas complet, je ne l'ai pas téléchargé. ${friendly(e.message)}`, 'error'); return; }
  const [journal, taches, travaux, avancement, materiel, outillage, messages, intervenants, intervenants_par_chantier, passages, planning, justificatifs] = got;
  const data = { export_du: new Date().toISOString(), entreprise: state.company, equipe: await loadMembers(), chantiers: state.projects, journal, taches, travaux, avancement, materiel, outillage, messages, intervenants, intervenants_par_chantier, passages, planning, justificatifs };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = `gestchantier-export-${todayISO()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  notify('Export téléchargé', 'success');
}

// ============================================================
// PENDING
// ============================================================
function showPending(title, message) {
  const node = tpl('tpl-pending');
  bind(node, 'company-name', state.company?.name || '');
  if (title) { $('h1', node).textContent = title; $('p', node).textContent = message; }
  $('button[data-action="refresh"]', node).addEventListener('click', boot);
  $('button[data-action="logout"]',  node).addEventListener('click', logout);
  render(node);
}

// ============================================================
// MAIN APP
// ============================================================
function showApp() {
  const node = tpl('tpl-app');
  // Demande au navigateur de ne pas effacer la session quand il fait de la place
  try { navigator.storage?.persist?.().catch(() => {}); } catch (e) {}
  bind(node, 'company-name', state.company?.name || (state.profile.role === 'super_admin' ? 'Super-admin' : ''));
  bind(node, 'full-name',    `${state.profile.first_name || ''} ${state.profile.last_name || ''}`.trim() || state.profile.email);
  bind(node, 'role-label',   ROLE_LABELS[state.profile.role] || '-');
  bind(node, 'avatar',       initials(state.profile.first_name, state.profile.last_name));
  const isSuper = state.profile.role === 'super_admin';
  if (isSuper) { bind(node, 'home-label', 'Pilotage'); bind(node, 'home-tab', 'Pilotage'); }
  // Sur telephone, ces boutons sont ranges dans « Plus » (le super-admin, lui, n'a pas de « Plus »)
  if (!isSuper) $$('[data-mobile-more]', node).forEach(b => b.classList.add('hidden', 'md:block'));

  // Filter nav by role
  $$('[data-role]', node).forEach(el => {
    const allowed = el.dataset.role.split(',').map(s => s.trim());
    if (!allowed.includes(state.profile.role)) el.remove();
  });

  // Wire nav
  $$('[data-page]', node).forEach(b => {
    b.addEventListener('click', () => navigate(b.dataset.page));
  });

  // Logout / refresh
  $$('[data-action="logout"]',  node).forEach(b => b.addEventListener('click', logout));
  $$('[data-action="refresh"]', node).forEach(b => b.addEventListener('click', () => renderPage(true)));
  $$('[data-action="account"]', node).forEach(b => b.addEventListener('click', openAccount));
  $$('[data-action="bell"]', node).forEach(b => b.addEventListener('click', openBell));
  $$('[data-action="more"]', node).forEach(b => b.addEventListener('click', openMore));
  const setMin = v => { setBarMin(v); drawTabbar(); }, tabbar = $('.tabbar', node);
  $('[data-action="bar"]', tabbar).addEventListener('click', () => setMin(!barMin()));
  pullable(tabbar, '.bar-tab', barMin, setMin);
  const quick = $('[data-bind="quick-photo"]', node);
  quick?.addEventListener('change', () => { const f = quick.files[0]; quick.value = ''; if (f) openQuickPhoto(f); });

  render(node);
  drawTabbar(null);
  // Ouverture depuis une notification : on arrive directement sur le bon ecran
  if (pendingGo) { state.page = pendingGo; pendingGo = null; }
  if (!pagesFor(state.profile.role).includes(state.page)) state.page = 'dashboard';
  navigate(state.page);
  refreshBell();
  if (!isSuper) loadRewards().catch(() => {});
  syncPush().catch(() => {});
}

const ROLE_LABELS = {
  super_admin: 'Super-admin',
  admin:       "Patron d'entreprise",
  chef:        'Chef de chantier',
  ouvrier:     'Compagnon',
};

const STATUS_LABELS = {
  devis:    'Devis',
  planifie: 'Planifié',
  en_cours: 'En cours',
  termine:  'Terminé',
  archive:  'Archivé',
};
const STATUS_COLORS = {
  devis:    'bg-slate-700 text-slate-200',
  planifie: 'bg-sky-900/60 text-sky-300',
  en_cours: 'bg-amber-900/60 text-amber-300',
  termine:  'bg-emerald-900/60 text-emerald-300',
  archive:  'bg-slate-800 text-slate-500',
};
const PRIO_COLORS = {
  basse:    'bg-slate-800 text-slate-400',
  normale:  'bg-slate-700 text-slate-300',
  haute:    'bg-orange-900/60 text-orange-300',
  urgente:  'bg-rose-900/70 text-rose-300',
};

// ============================================================
// OFFRES : ce que comprend l'offre de l'entreprise, l'encart partenaire, les conseils par e-mail
// ============================================================
// La base verifie toutes les limites (sql/023) : ici on explique, et on cache ce qui n'est pas compris.
// Tant que l'offre n'a pas pu etre lue, rien n'est verrouille a l'ecran (et aucune pub n'est affichee).
const planCan = f => state.plan?.plan ? !!state.plan.plan[f] : f !== 'ads';
async function loadPlan() {
  const { data, error } = await supa.rpc('my_plan');
  state.plan = error ? null : data;
  return state.plan;
}
const PLAN_BADGE = { gratuit: 'bg-slate-700 text-slate-200', pro: 'bg-brand-500/20 text-brand-400', equipe: 'bg-sky-900/60 text-sky-300' };
const PLAN_ORDER = ['gratuit', 'pro', 'equipe'];
const planPrice = pl => Number(pl.price_month) > 0 ? `${fmtPrice(pl.price_month)} HT / mois` : '0 €';
const planBadge = (pl, extra = '') => `<span class="badge ${PLAN_BADGE[pl.key] || 'bg-slate-700'} whitespace-nowrap">${escapeHtml(pl.name)}${extra}</span>`;
function planFeatures(pl) {
  const n = (v, one, many) => `${v} ${v > 1 ? many : one}`;
  return [
    pl.max_members == null ? 'Équipe sans limite' : pl.max_members === 1 ? 'Pour 1 personne' : `Jusqu'à ${pl.max_members} personnes`,
    pl.max_open_projects == null ? 'Chantiers illimités' : n(pl.max_open_projects, 'chantier actif', 'chantiers actifs'),
    pl.max_chefs == null ? "Plusieurs chefs d'équipe" : pl.max_chefs > 0 ? n(pl.max_chefs, "chef d'équipe", "chefs d'équipe") : null,
    pl.contractors ? 'Intervenants et sous-traitants' : null,
    pl.reminders ? 'Rappels sur le téléphone' : null,
    pl.ai ? 'Assistant IA (à venir)' : null,
    pl.ads ? 'Avec un encart partenaire' : 'Sans publicité',
  ].filter(Boolean);
}
// La premiere offre qui comprend une fonction (pour dire « fait partie de l'offre Pro »)
const planWith = f => (state.plan?.plans || []).find(p => p[f])?.name || 'supérieure';

// Ecran affiche a la place d'une fonction que l'offre ne comprend pas
function lockedHtml(title, text) {
  return `
    <div class="glass rounded-2xl p-6 text-center max-w-md mx-auto" data-locked>
      <div class="text-3xl mb-2" aria-hidden="true">🔒</div>
      <h2 class="text-lg font-bold mb-1">${title}</h2>
      <p class="text-sm text-slate-400 mb-4">${text}</p>
      ${state.profile.role === 'admin'
        ? `<button type="button" data-action="offer" class="bg-brand-500 hover:bg-brand-400 text-onbrand font-bold px-5 py-2.5 rounded-lg transition">Voir les offres</button>`
        : `<p class="text-sm text-slate-500">Parles-en à ton patron : c'est lui qui choisit l'offre.</p>`}
    </div>`;
}
document.addEventListener('click', e => { if (e.target.closest('[data-action="offer"]')) openOffer(); });

// ---------- « Mon offre » : l'offre en cours, ce qui est utilise, les trois offres ----------
async function openOffer() {
  $$('[data-modal]').forEach(m => m.remove());
  const el = openPanel('Mon offre', '<div class="spinner mx-auto my-8"></div>');
  const body = $('[data-bind="body"]', el);
  const isAdmin = state.profile.role === 'admin';
  const paint = async () => {
    const d = await loadPlan();
    if (!el.isConnected) return;
    if (!d) { body.innerHTML = '<p class="text-sm text-slate-400">Les offres ne sont pas disponibles pour le moment. Réessaie dans un instant.</p>'; return; }
    const cur = d.plan, u = d.usage, people = Number(u.members) + Number(u.invitations), open = Number(u.open_projects);
    const chosen = d.plans.find(p => p.key === d.chosen) || cur;
    const gauge = (label, used, max, hint) => `
      <div class="mt-3" data-gauge>
        <div class="flex justify-between text-sm"><span>${label}</span><b>${used}${max == null ? '' : ` / ${max}`}</b></div>
        ${max == null ? '' : `<div class="h-1.5 rounded-full bg-ink-700 mt-1 overflow-hidden"><div class="h-full rounded-full ${used >= max ? 'bg-amber-400' : 'bg-brand-500'}" style="width:${Math.min(100, used / max * 100)}%"></div></div>`}
        ${hint ? `<div class="text-xs text-slate-500 mt-1">${hint}</div>` : ''}
      </div>`;
    const card = pl => {
      const mine = pl.key === d.key, asked = d.request?.plan === pl.key;
      const up = PLAN_ORDER.indexOf(pl.key) > PLAN_ORDER.indexOf(d.key);
      let action = '';
      if (mine) action = `<div class="text-sm font-semibold text-emerald-300 mt-3">✓ C'est ton offre${d.until && !d.expired ? ` jusqu'au ${fmtDate(d.until)}` : ''}</div>`;
      else if (asked) action = `
        <div class="text-sm text-amber-300 mt-3">Demande envoyée ${fmtAgo(d.request.created_at)}. BabTech te répond vite.</div>
        <button type="button" data-do="cancel" class="w-full bg-ink-700 hover:bg-ink-600 font-bold py-2.5 rounded-lg transition mt-2">Annuler ma demande</button>`;
      else if (isAdmin) action = `<button type="button" data-do="ask" data-plan="${escapeHtml(pl.key)}" class="w-full ${up ? 'bg-brand-500 hover:bg-brand-400 text-onbrand' : 'bg-ink-700 hover:bg-ink-600'} font-bold py-2.5 rounded-lg transition mt-3">${up ? 'Passer à' : 'Revenir à'} ${escapeHtml(pl.name)}</button>`;
      return `
        <div class="rounded-2xl border ${mine ? 'border-brand-500/70 bg-brand-500/5' : 'border-ink-700 bg-ink-900/40'} p-4" data-plan-card="${escapeHtml(pl.key)}">
          <div class="flex items-baseline justify-between gap-3">
            <h3 class="text-lg font-bold">${escapeHtml(pl.name)}</h3>
            <div class="font-bold whitespace-nowrap ${Number(pl.price_month) > 0 ? 'text-brand-400' : 'text-slate-300'}">${planPrice(pl)}</div>
          </div>
          ${pl.tagline ? `<p class="text-sm text-slate-400 mt-0.5">${escapeHtml(pl.tagline)}</p>` : ''}
          <ul class="text-sm text-slate-300 mt-2.5 space-y-1">${planFeatures(pl).map(f => `<li class="flex gap-2"><span class="text-emerald-400" aria-hidden="true">✓</span><span>${escapeHtml(f)}</span></li>`).join('')}</ul>
          ${action}
        </div>`;
    };
    body.innerHTML = `
      <div class="rounded-xl bg-ink-900/50 p-4 mb-4" data-bind="current">
        <div class="flex items-center justify-between gap-2"><span class="text-sm text-slate-400">Offre actuelle de ${escapeHtml(state.company?.name || "l'entreprise")}</span>${planBadge(cur)}</div>
        ${d.expired ? `<p class="text-sm text-amber-300 mt-2">Ton offre ${escapeHtml(chosen.name)} s'est terminée le ${fmtDate(d.until)}. Rien n'est supprimé : tu ne peux simplement plus ajouter au-delà des limites.</p>`
          : d.until ? `<p class="text-sm text-slate-400 mt-2">Active jusqu'au ${fmtDate(d.until)}.</p>` : ''}
        ${gauge('Personnes', people, cur.max_members, Number(u.invitations) ? `dont ${u.invitations} invitation(s) en cours` : '')}
        ${gauge('Chantiers actifs', open, cur.max_open_projects, cur.max_open_projects == null ? '' : 'planifiés ou en cours')}
        ${(cur.max_members != null && people > cur.max_members) || (cur.max_open_projects != null && open > cur.max_open_projects)
          ? `<p class="text-xs text-amber-300 mt-3">Tu dépasses les limites de cette offre : rien n'est retiré, mais tu ne peux plus ajouter.</p>` : ''}
      </div>
      <p class="text-sm text-slate-400 mb-4">Phase de test : <b class="text-slate-200">aucun paiement n'est demandé</b>. ${isAdmin ? "Tu choisis une offre, BabTech l'active." : "Seul le patron peut changer d'offre."} Tes données ne sont jamais supprimées, quelle que soit l'offre.</p>
      <div class="space-y-3">${d.plans.map(card).join('')}</div>`;
  };
  body.addEventListener('click', async e => {
    const b = e.target.closest('[data-do]'); if (!b) return;
    if (b.dataset.do === 'ask') {
      const pl = state.plan.plans.find(p => p.key === b.dataset.plan);
      if (!confirm(`Demander l'offre ${pl.name} ? Aucun paiement n'est demandé pendant la phase de test.`)) return;
      b.disabled = true;
      const { error } = await supa.rpc('request_plan', { p_plan: pl.key });
      if (error) { b.disabled = false; notify(friendly(error.message), 'error'); return; }
      notify("Demande envoyée. Un message t'attendra sur l'accueil dès que l'offre est active.", 'success');
    } else if (b.dataset.do === 'cancel') {
      const { error } = await supa.rpc('cancel_plan_request');
      if (error) { notify(friendly(error.message), 'error'); return; }
      notify('Demande annulée', 'info');
    }
    paint();
  });
  paint();
}

// ---------- Encart partenaire (offres avec publicite) : toujours signale comme tel ----------
async function paintSponsorCard(box) {
  if (!box || !planCan('ads')) return;
  const isAdmin = state.profile.role === 'admin';
  let s = state.sponsor && Date.now() - state.sponsor.at < 10 * 60e3 ? state.sponsor.data : undefined;
  if (s === undefined) {                      // une seule demande (et une seule vue comptee) toutes les 10 minutes
    const { data, error } = await supa.rpc('get_sponsor');
    s = error ? null : data;
    state.sponsor = { at: Date.now(), data: s };
  }
  const link = 'bg-ink-700 hover:bg-ink-600 text-sm font-bold px-3.5 py-2 rounded-lg transition';
  const remove = isAdmin ? `<button type="button" data-action="offer" class="text-xs text-slate-400 underline">Retirer la publicité</button>` : '';
  if (!s) {
    if (!isAdmin) return;                     // pas de partenaire en ce moment : on presente l'offre suivante au patron
    const next = (state.plan?.plans || []).find(p => !p.ads);
    if (!next) return;
    box.innerHTML = `
      <div class="glass rounded-2xl p-4 md:p-5" data-sponsor="maison">
        <div class="text-[11px] uppercase tracking-wider text-brand-400 font-bold mb-1">Offre ${escapeHtml(next.name)}</div>
        <div class="font-semibold">Travaille avec ton équipe</div>
        <div class="text-sm text-slate-300 mt-0.5">${escapeHtml(planFeatures(next).slice(0, 4).join(' · '))}.</div>
        <button type="button" data-action="offer" class="mt-3 bg-brand-500 hover:bg-brand-400 text-onbrand text-sm font-bold px-3.5 py-2 rounded-lg transition">Voir les offres</button>
      </div>`;
    box.hidden = false;
    return;
  }
  const url = /^https:\/\/\S+$/.test(s.url || '') ? s.url : null;
  const tel = String(s.phone || '').replace(/[^+\d]/g, '');
  box.innerHTML = `
    <div class="glass rounded-2xl p-4 md:p-5" data-sponsor="${escapeHtml(s.id)}">
      <div class="flex items-center justify-between gap-3 mb-1.5">
        <span class="text-[11px] uppercase tracking-wider text-slate-500 font-bold">Publicité · Partenaire</span>${remove}
      </div>
      <div class="text-xs text-slate-400">${escapeHtml(s.name)}</div>
      <div class="font-semibold break-words">${escapeHtml(s.title)}</div>
      ${s.body ? `<div class="text-sm text-slate-300 break-words mt-0.5">${escapeHtml(s.body)}</div>` : ''}
      <div class="flex flex-wrap gap-2 mt-3">
        ${url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer sponsored" data-sponsor-click class="bg-brand-500 hover:bg-brand-400 text-onbrand text-sm font-bold px-3.5 py-2 rounded-lg transition">${escapeHtml(s.cta || 'En savoir plus')}</a>` : ''}
        ${tel ? `<a href="tel:${escapeHtml(tel)}" data-sponsor-click class="${link}">Appeler</a>` : ''}
      </div>
    </div>`;
  box.hidden = false;
  box.addEventListener('click', e => {
    if (e.target.closest('[data-sponsor-click]')) supa.rpc('sponsor_click', { p_sponsor_id: s.id }).then(() => {}, () => {});
  });
}

// ---------- Conseils par e-mail : case dans « Mon compte », lien de desinscription dans chaque e-mail ----------
async function wireMailPref(box) {
  if (!box) return;
  const { data, error } = await supa.rpc('my_mail_pref');
  if (error || !box.isConnected) { box.closest('[data-bind="conseils-wrap"]')?.remove(); return; }
  box.checked = !!data; box.disabled = false;
  box.addEventListener('change', async () => {
    box.disabled = true;
    const { error: err } = await supa.rpc('set_mail_pref', { p_on: box.checked });
    box.disabled = false;
    if (err) { box.checked = !box.checked; notify(friendly(err.message), 'error'); return; }
    notify(box.checked ? 'Tu recevras nos conseils par e-mail' : 'Tu ne recevras plus nos conseils par e-mail', 'success');
  });
}
async function handleUnsubscribeLink() {
  const token = new URLSearchParams(location.search).get('stop');
  if (!token) return;
  history.replaceState({}, '', location.pathname);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) return;
  const { error } = await supa.rpc('mail_unsubscribe', { p_token: token });
  setTimeout(() => openPanel('Désinscription', error
    ? `<p class="text-sm text-slate-300">La désinscription n'a pas pu être enregistrée. Réessaie dans un instant, ou décoche la case dans « Mon compte ».</p>`
    : `<p class="text-sm text-slate-300">C'est noté : tu ne recevras plus les conseils de GestChantier par e-mail.</p>
       <p class="text-sm text-slate-400 mt-3">Tu peux changer d'avis à tout moment dans « Mon compte ». Les e-mails liés à ton compte (confirmation, mot de passe oublié, sécurité) continuent d'arriver. <a href="mentions-legales.html#conseils" class="underline">En savoir plus</a></p>`), 500);
}

// ---------- Super-admin : offre d'une entreprise ----------
const aRow = (main, sub, actions) => `
  <div class="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-ink-900/50">
    <div class="min-w-0"><div class="font-medium break-words">${main}</div><div class="text-xs text-slate-500 break-words">${sub}</div></div>
    <div class="flex flex-wrap gap-2">${actions}</div>
  </div>`;
const offerPlan = key => (adminCache?.offers?.plans || []).find(p => p.key === key) || { key, name: key, price_month: 0 };
const offerOf = id => (adminCache?.offers?.companies || []).find(x => x.id === id);
const requestRows = offers => offers.requests.map(r => aRow(escapeHtml(r.company_name),
  `demande l'offre ${escapeHtml(offerPlan(r.plan).name)} · aujourd'hui en ${escapeHtml(offerPlan(r.current_plan).name)} · ${fmtAgo(r.created_at)}${r.requester_email ? ` · ${escapeHtml(r.requester_email)}` : ''}`,
  aBtn(B_OK, 'plan-accept', r.id, 'Activer') + aBtn(B_DANGER, 'plan-refuse', r.id, 'Refuser') + aBtn(B_SOFT, 'view-company', r.company_id, 'Voir'))).join('');

function openCompanyPlan(id) {
  const c = adminCache.companies.find(x => x.id === id), o = offerOf(id);
  if (!c || !o) return;
  const input = 'w-full bg-ink-900 border border-ink-700 rounded-lg px-3 py-2.5 focus:outline-none focus:border-brand-500';
  const el = (innerWidth < 768 ? openSheet : openPanel)(`Offre de ${c.name}`, `
    <form data-form="company-plan" class="space-y-4 px-1 pb-2">
      <div class="space-y-2">${adminCache.offers.plans.map(pl => `
        <label class="flex items-center gap-3 p-3 rounded-xl bg-ink-900/50 cursor-pointer">
          <input type="radio" name="plan" value="${escapeHtml(pl.key)}" ${o.plan === pl.key ? 'checked' : ''} class="w-5 h-5 accent-brand-500 shrink-0">
          <span class="flex-1 min-w-0"><b>${escapeHtml(pl.name)}</b><span class="block text-xs text-slate-400">${escapeHtml(planFeatures(pl).slice(0, 3).join(' · '))}</span></span>
          <span class="text-sm font-bold whitespace-nowrap">${planPrice(pl)}</span>
        </label>`).join('')}</div>
      <label class="block text-sm font-medium">Jusqu'au (facultatif)
        <input type="date" name="until" value="${escapeHtml(o.plan_until || '')}" min="${todayISO()}" class="${input} mt-1">
      </label>
      <div class="flex flex-wrap gap-2">
        <button type="button" data-days="14" class="chip-btn">14 jours d'essai</button>
        <button type="button" data-days="30" class="chip-btn">1 mois</button>
        <button type="button" data-days="0" class="chip-btn">Sans date de fin</button>
      </div>
      <p class="text-xs text-slate-500">Avec une date, l'entreprise revient en Gratuit le lendemain, sans rien perdre. Sans date, l'offre reste jusqu'à ce que tu la changes. L'entreprise reçoit un message sur son accueil.</p>
      <button type="submit" class="w-full ${B_MAIN} font-bold py-3 rounded-lg transition">Appliquer</button>
    </form>`);
  const form = $('form', el);
  form.addEventListener('click', e => {
    const b = e.target.closest('[data-days]'); if (!b) return;
    const n = Number(b.dataset.days), d = new Date(); d.setDate(d.getDate() + n); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    form.elements.until.value = n ? d.toISOString().slice(0, 10) : '';
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const plan = form.elements.plan.value, until = plan === 'gratuit' ? null : form.elements.until.value || null;
    const { error } = await supa.rpc('admin_set_company_plan', { p_company_id: id, p_plan: plan, p_until: until });
    if (error) { notify(error.message, 'error'); return; }
    el.remove();
    notify(`${c.name} : offre ${offerPlan(plan).name}${until ? ` jusqu'au ${fmtDate(until)}` : ''}`, 'success');
    renderPage(true);
  });
}

// ---------- Super-admin : page « Offres » (offres et prix, partenaires, conseils par e-mail) ----------
const TRADES = ['Plaquiste', 'Plombier', 'Électricien', 'Maçon', 'Menuisier', 'Couvreur', 'Carreleur', 'Peintre', 'Chauffagiste', 'Autre'];
const csvCell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
function adminOffers(wrap, { companies, offers }) {
  if (!offers) { wrap.innerHTML = aEmpty("Les offres n'ont pas pu être chargées. Appuie sur Rafraîchir."); return; }
  const input = 'w-full bg-ink-900 border border-ink-700 rounded-lg px-3 py-2.5 focus:outline-none focus:border-brand-500';
  const tabs = [['plans', 'Offres', offers.requests.length], ['sponsors', 'Partenaires', offers.sponsors.filter(s => s.live).length], ['contacts', 'Conseils e-mail', offers.contacts.length]];
  if (!tabs.some(t => t[0] === adminUI.offersTab)) adminUI.offersTab = 'plans';
  const tab = adminUI.offersTab;
  const active = companies.filter(c => c.status === 'active');
  const eff = id => (offerOf(id) || {}).effective || 'gratuit';
  const byPlan = key => active.filter(c => eff(c.id) === key).length;
  let body = '';

  if (tab === 'plans') {
    const revenue = offers.plans.reduce((s, pl) => s + Number(pl.price_month) * byPlan(pl.key), 0);
    const num = (name, label, value, attrs = '') => `
      <label class="block text-xs uppercase tracking-wide text-slate-400">${label}
        <input name="${name}" type="number" inputmode="decimal" value="${value ?? ''}" ${attrs} class="${input} mt-1 text-base normal-case text-slate-100">
      </label>`;
    const check = (name, label, on) => `<label class="flex items-center gap-2.5 text-sm"><input type="checkbox" name="${name}" ${on ? 'checked' : ''} class="w-5 h-5 accent-brand-500">${label}</label>`;
    body = `
      ${offers.requests.length ? aCard(`Demandes d'offre <span class="text-amber-400">(${offers.requests.length})</span>`, "Ces patrons ont demandé à changer d'offre. Aucun paiement n'est pris : tu actives à la main.", `<div class="space-y-2">${requestRows(offers)}</div>`) : ''}
      ${aCard('Revenu simulé', 'Ce que rapporteraient les entreprises actives si chacune payait son offre. Aucun paiement réel pour le moment.', `
        <div class="text-3xl font-bold text-brand-400" data-bind="revenue">${fmtPrice(revenue)} <span class="text-base font-semibold text-slate-400">HT / mois</span></div>
        <div class="flex flex-wrap gap-2 mt-3">${offers.plans.map(pl => planBadge(pl, ` · ${byPlan(pl.key)}`)).join('')}</div>`)}
      ${offers.plans.map(pl => aCard(`${escapeHtml(pl.name)} <span class="text-slate-500 font-normal text-sm">· ${byPlan(pl.key)} entreprise(s) active(s)</span>`, escapeHtml(pl.tagline || ''), `
        <form data-form="plan" data-key="${escapeHtml(pl.key)}" class="space-y-4">
          <div class="grid grid-cols-2 gap-3">
            ${num('price', 'Prix HT / mois (€)', Number(pl.price_month), `min="0" max="9999" step="0.5" required ${pl.key === 'gratuit' ? 'disabled' : ''}`)}
            ${num('members', 'Personnes max', pl.max_members, 'min="1" step="1" placeholder="Illimité"')}
            ${num('projects', 'Chantiers actifs max', pl.max_open_projects, 'min="1" step="1" placeholder="Illimité"')}
            ${num('chefs', "Chefs d'équipe max", pl.max_chefs, 'min="0" step="1" placeholder="Illimité"')}
          </div>
          <div class="flex flex-wrap gap-x-5 gap-y-2.5">
            ${check('contractors', 'Intervenants', pl.contractors)}${check('reminders', 'Rappels', pl.reminders)}${check('ads', 'Encart partenaire (pub)', pl.ads)}
          </div>
          <p class="text-xs text-slate-500">Case vide = sans limite. Le changement s'applique tout de suite à toutes les entreprises de cette offre.</p>
          <button type="submit" class="${B_SOFT} font-bold px-5 py-2.5 rounded-lg transition">Enregistrer ${escapeHtml(pl.name)}</button>
        </form>`)).join('')}`;
  }

  if (tab === 'sponsors') {
    const adPlans = offers.plans.filter(p => p.ads).map(p => p.key);
    const reach = active.filter(c => adPlans.includes(eff(c.id))).length;
    const ed = offers.sponsors.find(s => s.id === adminUI.sponsorEdit) || null;
    const v = k => escapeHtml(ed ? ed[k] ?? '' : '');
    const state_ = s => !s.active ? ['En pause', 'bg-slate-700 text-slate-300'] : s.live ? ['En ligne', 'bg-emerald-900/60 text-emerald-300']
      : s.starts_on > todayISO() ? ['À venir', 'bg-sky-900/60 text-sky-300'] : ['Terminé', 'bg-orange-900/60 text-orange-300'];
    body = `
      ${aCard(ed ? `Modifier ${escapeHtml(ed.name)}` : 'Nouveau partenaire', `Un encart affiché sur l'accueil des entreprises dont l'offre comporte de la publicité (${reach} entreprise(s) active(s) aujourd'hui). Il est toujours signalé « Publicité · Partenaire ».`, `
        <form data-form="sponsor" class="space-y-3">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label class="block text-sm font-medium">Nom du partenaire<input name="name" required maxlength="60" value="${v('name')}" placeholder="Ex : Négoce du Sud" class="${input} mt-1"></label>
            <label class="block text-sm font-medium">Métier visé<select name="trade" class="${input} mt-1"><option value="">Tous les métiers</option>${TRADES.map(t => `<option ${ed && ed.trade === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          </div>
          <label class="block text-sm font-medium">Accroche<input name="title" required maxlength="80" value="${v('title')}" placeholder="Ex : -10 % sur le placo jusqu'à fin mars" class="${input} mt-1"></label>
          <label class="block text-sm font-medium">Texte (facultatif)<textarea name="body" rows="2" maxlength="200" placeholder="Une ou deux lignes." class="${input} mt-1">${v('body')}</textarea></label>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label class="block text-sm font-medium">Lien (https://…)<input name="url" type="url" inputmode="url" maxlength="500" value="${v('url')}" placeholder="https://" class="${input} mt-1"></label>
            <label class="block text-sm font-medium">Texte du bouton<input name="cta" maxlength="30" value="${v('cta')}" placeholder="En savoir plus" class="${input} mt-1"></label>
            <label class="block text-sm font-medium">Téléphone (facultatif)<input name="phone" type="tel" maxlength="25" value="${v('phone')}" class="${input} mt-1"></label>
            <div class="grid grid-cols-2 gap-3">
              <label class="block text-sm font-medium">Du<input name="starts_on" type="date" value="${ed ? v('starts_on') : todayISO()}" class="${input} mt-1"></label>
              <label class="block text-sm font-medium">Au<input name="ends_on" type="date" value="${v('ends_on')}" class="${input} mt-1"></label>
            </div>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="submit" class="${B_MAIN} font-bold px-5 py-2.5 rounded-lg transition">${ed ? 'Enregistrer' : 'Mettre en ligne'}</button>
            ${ed ? `<button type="button" data-do="sponsor-new" class="${B_SOFT} font-bold px-5 py-2.5 rounded-lg transition">Annuler</button>` : ''}
          </div>
        </form>`)}
      ${aCard(`Partenaires <span class="text-slate-500 font-normal">(${offers.sponsors.length})</span>`, '', offers.sponsors.length ? `<div class="space-y-2">${offers.sponsors.map(s => `
        <div class="p-3 rounded-lg bg-ink-900/50" data-sponsor-row="${escapeHtml(s.id)}">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0"><div class="font-medium break-words">${escapeHtml(s.name)}</div><div class="text-sm text-slate-300 break-words">${escapeHtml(s.title)}</div></div>
            <span class="badge ${state_(s)[1]} whitespace-nowrap shrink-0">${state_(s)[0]}</span>
          </div>
          <div class="text-xs text-slate-500 mt-1">${escapeHtml(s.trade || 'Tous les métiers')} · du ${fmtDate(s.starts_on)}${s.ends_on ? ` au ${fmtDate(s.ends_on)}` : ', sans date de fin'}</div>
          <div class="text-xs text-slate-400 mt-1">30 jours : <b>${Number(s.views_30)}</b> vue(s), <b>${Number(s.clicks_30)}</b> clic(s) · depuis le début : ${Number(s.views)} vue(s), ${Number(s.clicks)} clic(s)</div>
          <div class="flex flex-wrap gap-2 mt-2.5">
            ${aBtn(B_SOFT, 'sponsor-edit', s.id, 'Modifier')}${aBtn(B_SOFT, 'sponsor-toggle', s.id, s.active ? 'Mettre en pause' : 'Remettre en ligne')}${aBtn(B_SOFT, 'sponsor-delete', s.id, 'Supprimer')}
          </div>
        </div>`).join('')}</div>` : aEmpty("Aucun partenaire pour l'instant. Sans partenaire, le patron en offre gratuite voit à la place une présentation de l'offre suivante."))}`;
  }

  if (tab === 'contacts') {
    const list = offers.contacts;
    body = `
      ${aCard(`Ils ont demandé les conseils <span class="text-slate-500 font-normal">(${list.length})</span>`, "Seules les personnes qui ont coché la case (à l'inscription ou dans « Mon compte ») et confirmé leur adresse sont ici. La date et l'origine de l'accord sont gardées comme preuve.", `
        <div class="flex flex-wrap gap-2 mb-4">
          <button type="button" data-do="contacts-copy" class="${B_MAIN} ${A_BTN}" ${list.length ? '' : 'disabled'}>Copier les adresses</button>
          <button type="button" data-do="contacts-csv" class="${B_SOFT} ${A_BTN}" ${list.length ? '' : 'disabled'}>Télécharger le fichier</button>
        </div>
        ${list.length ? `<div class="space-y-2">${list.map(c => `
          <div class="p-3 rounded-lg bg-ink-900/50">
            <div class="font-medium break-words">${escapeHtml(`${c.first_name || ''} ${c.last_name || ''}`.trim() || c.email)}</div>
            <div class="text-xs text-slate-400 break-all">${escapeHtml(c.email)}</div>
            <div class="text-xs text-slate-500">${escapeHtml([c.company_name, c.trade, ROLE_LABELS[c.role]].filter(Boolean).join(' · ') || 'Sans entreprise')} · accord du ${fmtDate(c.opt_in_at)} (${c.source === 'inscription' ? "à l'inscription" : 'dans Mon compte'})</div>
          </div>`).join('')}</div>` : aEmpty("Personne pour l'instant. La case est proposée à l'inscription et dans « Mon compte », jamais cochée d'avance.")}`)}
      ${aCard('Les règles à respecter', '', `
        <ul class="text-sm text-slate-300 space-y-2 list-disc pl-5">
          <li>N'écris qu'aux personnes de cette liste, et seulement pour des conseils ou des nouveautés en lien avec leur métier.</li>
          <li>Chaque e-mail doit dire qui l'envoie (BabTech) et contenir le lien de désinscription de la personne : il est dans le fichier, colonne « lien_desinscription ».</li>
          <li>N'utilise jamais les adresses des clients saisies dans les chantiers : elles appartiennent aux artisans.</li>
          <li>Retélécharge le fichier avant chaque envoi : ceux qui se sont désinscrits n'y sont plus.</li>
        </ul>`)}`;
  }

  wrap.innerHTML = `
    <div class="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">${tabs.map(([id, label, n]) =>
      `<button type="button" data-offers-tab="${id}" class="chip-btn ${tab === id ? 'on' : ''}" aria-pressed="${tab === id}">${label} <span class="opacity-70">${n}</span></button>`).join('')}</div>
    ${body}`;

  const saveSponsor = (s, msg) => adminAction('admin_save_sponsor', {
    p_id: s.id || null, p_name: s.name, p_title: s.title, p_body: s.body || '', p_cta: s.cta || '', p_url: s.url || '', p_phone: s.phone || '',
    p_trade: s.trade || '', p_active: s.active ?? true, p_starts_on: s.starts_on || null, p_ends_on: s.ends_on || null }, msg);
  wrap.addEventListener('click', async e => {
    const t = e.target.closest('[data-offers-tab]');
    if (t) { adminUI.offersTab = t.dataset.offersTab; renderPage(); return; }
    const b = e.target.closest('[data-do]'); if (!b) return;
    const s = offers.sponsors.find(x => x.id === b.dataset.id);
    const links = () => offers.contacts.map(c => `${location.origin}${location.pathname}?stop=${c.token}`);
    ({
      'sponsor-edit':   () => { adminUI.sponsorEdit = s.id; renderPage(); },
      'sponsor-new':    () => { adminUI.sponsorEdit = null; renderPage(); },
      'sponsor-toggle': () => saveSponsor({ ...s, active: !s.active }, s.active ? 'Partenaire mis en pause' : 'Partenaire remis en ligne'),
      'sponsor-delete': () => confirm(`Supprimer « ${s.name} » ? Ses chiffres (vues, clics) sont effacés aussi.`) && adminAction('admin_delete_sponsor', { p_id: s.id }, 'Partenaire supprimé'),
      'contacts-copy':  async () => {
        const text = offers.contacts.map(c => c.email).join(', ');
        try { await navigator.clipboard.writeText(text); notify(`${offers.contacts.length} adresse(s) copiée(s)`, 'success'); } catch (err) { prompt('Copie les adresses :', text); }
      },
      'contacts-csv':   () => {
        const l = links();
        const rows = [['email', 'prenom', 'nom', 'entreprise', 'metier', 'role', 'accord_le', 'origine', 'lien_desinscription'],
          ...offers.contacts.map((c, i) => [c.email, c.first_name, c.last_name, c.company_name, c.trade, ROLE_LABELS[c.role] || '', String(c.opt_in_at || '').slice(0, 10), c.source, l[i]])];
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(csvCell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
        a.download = `gestchantier-conseils-${todayISO()}.csv`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        notify('Fichier téléchargé', 'success');
      },
    })[b.dataset.do]?.();
  });
  wrap.addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target.elements, nOrNull = x => x.value === '' ? null : Number(x.value);
    if (e.target.dataset.form === 'plan') {
      adminAction('admin_update_plan', { p_key: e.target.dataset.key, p_price: f.price.disabled ? 0 : Number(f.price.value), p_max_members: nOrNull(f.members),
        p_max_open_projects: nOrNull(f.projects), p_max_chefs: nOrNull(f.chefs), p_contractors: f.contractors.checked, p_reminders: f.reminders.checked, p_ads: f.ads.checked }, 'Offre enregistrée');
    } else if (e.target.dataset.form === 'sponsor') {
      const ed = offers.sponsors.find(s => s.id === adminUI.sponsorEdit);
      const s = { id: ed?.id, active: ed ? ed.active : true };
      ['name', 'title', 'body', 'cta', 'url', 'phone', 'trade', 'starts_on', 'ends_on'].forEach(k => { s[k] = f[k].value.trim(); });
      if (!s.url && !s.phone) { notify('Indique un lien ou un téléphone.', 'error'); return; }
      adminUI.sponsorEdit = null;
      saveSponsor(s, ed ? 'Partenaire enregistré' : 'Partenaire mis en ligne');
    }
  });
}

// ============================================================
// ACCUEIL « VILLAGE » : le tableau de bord sous forme de petit village
// ============================================================
// Chaque bâtiment est une rubrique de l'appli et montre ce qui s'y passe aujourd'hui.
// Un appui : l'essentiel dans une fiche, puis « Entrer » ouvre le vrai écran.
// Dessin original (SVG) ; les couleurs suivent le thème (voir .village dans src/app.css).
const homeMode = () => lsGet('gc.home') === 'village' ? 'village' : 'classic';
function homeSwitch() {
  const m = homeMode();
  const b = (k, l) => `<button type="button" data-home="${k}" aria-pressed="${m === k}" class="px-3.5 py-1.5 rounded-full text-sm font-bold transition ${m === k ? 'bg-brand-500 text-onbrand' : 'text-slate-400 hover:text-slate-200'}">${l}</button>`;
  return `<div class="inline-flex bg-ink-800 border border-ink-700 rounded-full p-1" role="group" aria-label="Présentation de l'accueil">${b('classic', 'Classique')}${b('village', 'Village')}</div>`;
}
const V_ROOF = { amber: ['#f59e0b', '#d97706'], teal: ['#0d9488', '#0f766e'], indigo: ['#6366f1', '#4f46e5'], rose: ['#e11d48', '#be123c'], slate: ['#64748b', '#475569'], sky: ['#0ea5e9', '#0284c7'], emerald: ['#10b981', '#059669'] };
const V_PAWN = ['#10b981', '#38bdf8', '#a78bfa', '#f472b6', '#fb923c', '#34d399'];
const V_BADGE = { amber: '#f59e0b', rose: '#f43f5e', green: '#10b981', orange: '#fb923c' };
const vShort = (s, n = 15) => { s = String(s || '').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
const vRow = (main, sub = '', right = '') => `
  <div class="flex items-center justify-between gap-3 p-3 rounded-xl bg-ink-900/50">
    <div class="min-w-0"><div class="font-medium truncate">${main}</div>${sub ? `<div class="text-xs text-slate-400 truncate">${sub}</div>` : ''}</div>
    ${right ? `<div class="shrink-0">${right}</div>` : ''}
  </div>`;
const vTag = (text, tone = 'slate') => `<span class="badge ${{ rose: 'bg-rose-900/60 text-rose-300', amber: 'bg-amber-900/60 text-amber-300', green: 'bg-emerald-900/60 text-emerald-300', orange: 'bg-orange-900/60 text-orange-300', slate: 'bg-ink-700 text-slate-300' }[tone]} whitespace-nowrap">${text}</span>`;

// ---- Habillages par metier ----
// Meme village pour tous : seuls quelques dessins et quelques mots changent. Tout sort de cette table.
// Ajouter un metier = ajouter une entree (avant la derniere, qui sert de repli) :
//   mots     : debuts de mots qui font reconnaitre le metier (sans accent, en minuscules)
//   rue      : nom de la rue des chantiers livres          maison : ce qui distingue ses maisons (phrase de la fiche)
//   teinte   : [clair, fonce] : toit de l'atelier, bande de la camionnette, toit de l'horloge
//   toits    : toits des maisons livrees, a tour de role
//   fournitures, outils : ce qu'on range au depot et a l'atelier (fiches)      charge : couleurs de ce que la grue souleve
//   cour     : a cote du depot (boite 54 x 42)        etabli : a cote de l'atelier (48 x 42)
//   ouvrage  : le metier au travail sur le chantier (46 x 26, pose sur le dernier etage fini)
//   galerie  : sur le toit de la camionnette (34 x 8)  flanc : l'embleme sur son cote (zone 4..18 x 2..10)
//   embleme  : (cx, cy) => enseigne de l'atelier, dans un carre de 14
//   stock    : (x, y) => les materiaux poses sur le premier terrain, tant qu'aucun chantier n'est livre (24 de large environ)
//   mur, toit, detail : (h) => retouches d'une maison livree ; h = { x, w : facade, wy : haut du mur, ry : haut du toit, g : sol,
//                        dx : porte (6 x 11), wx, fy : fenetre (7 x 7), i : rang, a, d : couleurs du toit, flip : porte a gauche }
const vG = (cx, cy, inner) => `<g transform="translate(${cx} ${cy})">${inner}</g>`;
const vRects = (list, fill) => list.map(([x, y, w, h, r = 0]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`).join('');
const V_TRADES = (() => {
  const q = v => Math.round(v * 100) / 100;
  const f = k => k[0] === '.' ? ` class="${k.slice(1)}"` : ` fill="${k}"`;
  const r = (x, y, w, h, k, rx = 0, op = 0) => `<rect x="${q(x)}" y="${q(y)}" width="${q(w)}" height="${q(h)}"${rx ? ` rx="${rx}"` : ''}${f(k)}${op ? ` opacity="${op}"` : ''}/>`;
  const c = (x, y, rad, k, op = 0) => `<circle cx="${q(x)}" cy="${q(y)}" r="${rad}"${f(k)}${op ? ` opacity="${op}"` : ''}/>`;
  const o = (x, y, rad, k, w = 2) => `<circle cx="${q(x)}" cy="${q(y)}" r="${rad}" fill="none" stroke="${k}" stroke-width="${w}"/>`;
  const p = (d, k) => `<path d="${d}"${f(k)}/>`;
  const l = (d, k, w = 1.5) => `<path d="${d}" fill="none" stroke="${k}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const n = (k, fn) => Array.from({ length: k }, (_, i) => fn(i)).join('');
  // matieres
  const W1 = '#e3b377', W2 = '#c98a4b', W3 = '#8a5a2b', CU = '#e08a4a', T1 = '#e06a3a', T2 = '#d2552a', T3 = '#a33d1b';
  const M1 = '#cbd5e1', M2 = '#94a3b8', M3 = '#64748b', INK = '#1e293b', WH = '#f8fafc', CY = '#22d3ee';
  const HOT = '#ef4444', COLD = '#3b82f6';
  // objets qui reviennent
  const pallet = (x, y, w) => r(x, y, w, 2, W3) + r(x + 1, y + 2, 3, 2, W3) + r(x + w / 2 - 1.5, y + 2, 3, 2, W3) + r(x + w - 4, y + 2, 3, 2, W3);
  const bucket = (x, y, k) => r(x, y, 10, 10, WH, 2) + r(x, y + 3, 10, 3.2, k) + r(x - .6, y - 1, 11.2, 2, M1, 1);
  const bench = () => r(0, 22, 46, 3.5, W2, 1) + r(3, 25.5, 3.5, 16.5, W3) + r(39.5, 25.5, 3.5, 16.5, W3) + r(3, 34, 40, 2.2, W3);
  const trestles = (x, y, w) => l(`M${x + 4} ${y} L${x + 1} 42 M${x + 4} ${y} L${x + 8} 42 M${x + w - 4} ${y} L${x + w - 8} 42 M${x + w - 4} ${y} L${x + w - 1} 42`, W3, 1.6);
  const vise = x => r(x + 2, 15, 8, 7, '#475569', 1) + r(x, 13, 12, 3, M3, 1);
  const ladder = (k, len = 34) => r(0, 5.6, len, 1.3, k) + r(0, 2.2, len, 1.3, k) + n(Math.floor(len / 5), i => r(2.5 + i * 5, 2.2, 1.1, 4.7, k));
  const radiator = (x, y, k, h) => n(k, i => r(x + i * 3.7, y, 3.1, h, WH, 1.5)) + r(x, y + 2.5, k * 3.7 - .6, 1.4, M1) + r(x, y + h - 4, k * 3.7 - .6, 1.4, M1);
  const POTS = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#a855f7', '#ec4899', '#14b8a6', '#eab308', '#f97316'];
  return [
  { key: 'plaquiste', mots: ['plaqu', 'platr', 'placo', 'cloison'], rue: 'Rue des Plaquistes', maison: 'aux murs bien lisses',
    teinte: ['#a8b5c7', '#7c8ba1'], toits: [['#14b8a6', '#0d9488'], ['#94a3b8', '#64748b'], ['#38bdf8', '#0284c7']],
    embleme: (cx, cy) => vG(cx, cy, `<rect x="-6.5" y="-5.5" width="9" height="11" rx="1" fill="#e2e8f0"/>${[[-4.6, -3.4], [0.6, -3.4], [-4.6, 3.4], [0.6, 3.4]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".8" fill="#64748b"/>`).join('')}<path d="M2.2 2.6 l3 -6.4 l2.6 1.2 l-3 6.4 z" fill="#94a3b8"/><rect x="1.6" y="2.2" width="3.2" height="4" rx="1.2" transform="rotate(25 3.2 4.2)" fill="#f59e0b"/>`),
    stock: (x, y) => vRects([[x, y - 3, 24, 3, .5], [x + 1.5, y - 6.5, 24, 3, .5], [x, y - 10, 24, 3, .5]], '#e2e8f0') + vRects([[x, y - 0.8, 24, .8], [x + 1.5, y - 4.3, 24, .8], [x, y - 7.8, 24, .8]], '#94a3b8'),
    mur: h => `<rect x="${h.x + 2}" y="${h.wy}" width="${h.w - 4}" height="${h.g - h.wy - 3}" fill="#f8fafc" opacity=".42"/>`,
    detail: h => `<rect x="${h.x + 2}" y="${h.wy + 1}" width="${h.w - 4}" height="1.4" fill="#f8fafc" opacity=".8"/>`,
    fournitures: 'Plaques, rails, enduit', outils: 'Visseuses, lève-plaque, laser', charge: ['#eef2f6', '#aab4c2'],
    cour: pallet(0, 38, 30) + n(7, i => r(1, 34.6 - i * 3.5, 28, 3, i > 4 ? (i % 2 ? '#86c5a8' : '#a7d8c0') : i % 2 ? '#c3ccd8' : WH, .5))
      + n(4, i => r(35 + i * 4.4, 6 + (i % 2) * 3, 3, 36 - (i % 2) * 3, i % 2 ? M1 : M2, 1)) + r(34, 18, 17.6, 2, '#475569') + bucket(41, 31.5, '#38bdf8'),
    etabli: trestles(0, 24, 46) + r(1, 20, 44, 4, WH, .5) + r(1, 22.6, 44, 1.4, '#c3ccd8') + r(9, 15.5, 22, 3.6, '#facc15', 1) + c(20, 17.3, 1.2, '#166534')
      + bucket(18, 31.5, '#38bdf8') + r(36, 2, 4, 18, WH, .5) + r(40, 4, 3.2, 16, '#c3ccd8', .5),
    ouvrage: r(0, 0, 46, 2, M2) + r(0, 24, 46, 2, M2) + n(6, i => r(i * 8.8, 2, 2, 22, M2)) + r(0, 2, 27, 22, '#eef2f6') + r(13, 2, .8, 22, '#aab4c2')
      + n(4, i => c(5, 5 + i * 5.4, .6, M2) + c(21, 5 + i * 5.4, .6, M2)) + p('M30 24 L32.5 4 L39.5 5 L37 25 Z', WH),
    galerie: r(3, 6.2, 27, 1.8, '#c3ccd8') + r(3, 4.2, 27, 1.8, WH) + r(3, 2.2, 27, 1.8, '#a7d8c0') + r(8, 1.6, 1.2, 6.4, '#475569') + r(24, 1.6, 1.2, 6.4, '#475569'),
    flanc: r(6, 2.5, 8, 6, M1, .5) + r(9, 4, 8, 6, M2, .5) },
  { key: 'plombier', mots: ['plomb', 'sanitaire'], rue: 'Rue des Plombiers', maison: "avec sa descente d'eau toute neuve",
    teinte: ['#3b82f6', '#2563eb'], toits: [['#3b82f6', '#2563eb'], ['#64748b', '#475569'], ['#0ea5e9', '#0284c7']],
    embleme: (cx, cy) => vG(cx, cy, `<path d="M-6 -2.5 h5 a3.5 3.5 0 0 1 3.5 3.5 v5.5" fill="none" stroke="#38bdf8" stroke-width="3.4" stroke-linecap="round"/><path d="M5 -6.5 q2.6 3.4 0 4.8 q-2.6 -1.4 0 -4.8 z" fill="#38bdf8"/>`),
    stock: (x, y) => [0, 1, 2, 3].map(k => `<rect x="${x + (k % 2) * 1.5}" y="${y - 3 - k * 3}" width="23" height="2.4" rx="1.2" fill="${k % 2 ? '#94a3b8' : '#d97706'}"/>`).join('') + `<circle cx="${x + 23.5}" cy="${y - 1.8}" r="1.2" fill="#92400e"/><circle cx="${x + 23.5}" cy="${y - 7.8}" r="1.2" fill="#92400e"/>`,
    detail: h => `<rect x="${h.x - .5}" y="${h.wy - 1}" width="${h.w + 1}" height="2.2" rx="1.1" fill="#38bdf8"/><rect x="${h.x + (h.flip ? h.w - 4.6 : 2.4)}" y="${h.wy}" width="2.2" height="${h.g - h.wy - 1}" fill="#38bdf8"/>`,
    fournitures: 'Tubes, raccords, robinetterie', outils: 'Pinces, chalumeau, cintreuse', charge: [CU, '#9a5a24'],
    cour: r(0, 16, 2, 26, M3) + r(34, 16, 2, 26, M3) + n(9, i => { const row = i < 4 ? 0 : i < 7 ? 1 : 2, k = i - [0, 4, 7][row], cu = (i * 2) % 3 !== 0;
        return c(6 + row * 4 + k * 8, 37.5 - row * 7, 3.8, cu ? CU : '#9ca3af') + c(6 + row * 4 + k * 8, 37.5 - row * 7, 1.9, cu ? '#7c3f12' : '#4b5563'); })
      + r(39, 4, 3.6, 38, '#9ca3af', 1.8) + r(44, 9, 3.6, 33, CU, 1.8) + r(49, 2, 3.6, 40, '#9ca3af', 1.8) + o(46, 34, 6, HOT, 2.4) + o(46, 34, 3.2, COLD, 2),
    etabli: bench() + vise(5) + l('M11 13 V6 Q11 2.5 14.5 2.5 H29', CU, 3) + r(33, 12, 6, 10, '#2563eb', 2) + l('M36 12 V9 L31 8', M2, 1.5) + p('M31 8 l-6 -1.6 l6 -1.6 z', '#38bdf8')
      + r(11, 29, 18, 2.6, '#dc2626', 1) + r(27, 27, 5, 6.5, M2, 1),
    ouvrage: r(5, 3, 36, 3.4, CU, 1.7) + n(4, i => c(10 + i * 8.6, 4.7, 2.3, i % 2 ? COLD : HOT))
      + l('M10 7 V26', HOT, 2) + l('M27.2 7 V18 H33 V26', HOT, 2) + l('M18.6 7 V14 H14 V26', COLD, 2) + l('M35.8 7 V12 H40 V26', COLD, 2) + r(1, 0, 3, 26, CU),
    galerie: r(0, 5.8, 34, 2, CU, 1) + r(2, 3.4, 32, 2, '#9ca3af', 1) + r(4, 1, 28, 2, CU, 1) + r(8, .6, 1.2, 7.4, '#475569') + r(24, .6, 1.2, 7.4, '#475569'),
    flanc: p('M11 1.6 q4.4 5 0 8 q-4.4 -3 0 -8 z', '#0ea5e9') },
  { key: 'electricien', mots: ['elec', 'courant', 'domoti'], rue: 'Rue des Électriciens', maison: 'aux fenêtres bien éclairées',
    teinte: ['#eab308', '#ca8a04'], toits: [['#52617a', '#3d4a60'], ['#eab308', '#ca8a04'], ['#64748b', '#475569']],
    embleme: (cx, cy) => vG(cx, cy, `<path d="M1.4 -7 l-5.6 8 h3.8 l-1.6 6 l6.4 -8.6 h-4 z" fill="#facc15"/>`),
    stock: (x, y) => [0, 13].map((c, k) => `<rect x="${x + c + 1.5}" y="${y - 9.5}" width="8" height="8" fill="${k ? '#f97316' : '#facc15'}"/>${vRects([[x + c + 1.5, y - 7, 8, .8], [x + c + 1.5, y - 4.4, 8, .8]], k ? '#c2410c' : '#ca8a04')}${vRects([[x + c, y - 11, 2, 11, .8], [x + c + 9, y - 11, 2, 11, .8]], '#b98a44')}`).join(''),
    detail: h => `<rect class="v-glow" x="${h.wx - 3.5}" y="${h.fy - 3.5}" width="14" height="14" rx="3.5"/><rect x="${h.wx}" y="${h.fy}" width="7" height="7" rx="1" fill="#fde047"/><rect x="${h.dx + 1.8}" y="${h.g - 14.6}" width="2.4" height="2.4" rx="1.2" fill="#fde047"/>`,
    fournitures: 'Câbles, gaines, appareillage', outils: 'Testeurs, perforateur, échelles', charge: ['#f97316', W3],
    cour: r(28, 13, 3, 29, W2, 1) + r(49, 13, 3, 29, W2, 1) + r(31, 17, 18, 21, '#f97316', 2) + n(5, i => r(33 + i * 3.4, 17, .8, 21, '#c2410c')) + r(30, 26, 20, 2, W3)
      + o(40, 7, 5, M3, 3) + c(14, 28, 13.5, W2) + o(14, 28, 9.5, W3, 1.5) + n(4, i => c(14 + 6.6 * Math.cos(i * 1.57 + .8), 28 + 6.6 * Math.sin(i * 1.57 + .8), .9, W3)) + c(14, 28, 3, '#3f2d1c'),
    etabli: r(2, 4, 26, 37, '#e2e8f0', 2) + r(2, 4, 26, 5.5, M3, 2) + p('M15 5 l-2.6 3 h2 l-1 2.4 l3.2 -3.4 h-2 z', '#fde047')
      + n(15, i => r(5 + (i % 5) * 4.4, 13 + Math.floor(i / 5) * 9, 3.4, 6, [INK, INK, HOT, INK, '#22c55e'][(i + Math.floor(i / 5)) % 5], .6))
      + l('M39 41 V16', M3, 1.4) + c(39, 12, 8, '.v-glow') + c(39, 12, 3.6, '#fde047') + o(39, 35, 6, '#f97316', 2.8),
    ouvrage: r(0, 1, 46, 2.6, M3) + l('M12 3.6 Q17 24 22 3.6', '#facc15', 1.6) + l('M17 3.6 Q23.5 19 30 3.6', COLD, 1.6) + l('M20 3.6 Q25 28 30.5 14', HOT, 1.6)
      + l('M6 3.6 V11', M2, 1) + c(6, 14, 6.5, '.v-glow') + c(6, 14, 3, '#fde047')
      + r(32, 8, 13, 17, '#e2e8f0', 1.5) + n(6, i => r(34.2 + (i % 3) * 3.2, 10.5 + Math.floor(i / 3) * 7, 2.3, 4.6, i === 4 ? HOT : INK, .4)),
    galerie: ladder('#facc15') + r(9, .6, 1.2, 7.4, '#475569') + r(25, .6, 1.2, 7.4, '#475569'),
    flanc: p('M12.5 1.4 L7.5 6.6 h3.2 l-1.6 4 l5.4 -5.8 h-3.2 z', '#f59e0b') },
  { key: 'macon', mots: ['macon', 'gros oeuvre', 'gros-oeuvre', 'gros œuvre', 'beton', 'terrass'], rue: 'Rue des Maçons', maison: 'aux murs de briques',
    teinte: ['#c2410c', '#9a3412'], toits: [['#78716c', '#57534e'], ['#b45309', '#92400e'], ['#64748b', '#475569']],
    embleme: (cx, cy) => vG(cx, cy, vRects([[-6.5, -5.5, 6, 3, .4], [0.5, -5.5, 6, 3, .4], [-6.5, -1.5, 2.5, 3, .4], [-3, -1.5, 6, 3, .4], [4, -1.5, 2.5, 3, .4], [-6.5, 2.5, 6, 3, .4], [0.5, 2.5, 6, 3, .4]], '#ea580c')),
    stock: (x, y) => `<rect x="${x}" y="${y - 2}" width="24" height="2" fill="#92400e"/>` + [0, 1, 2].map(r => [0, 1, 2, 3].map(c => `<rect x="${x + 1 + c * 5.6 + (r % 2) * 1.2}" y="${y - 5.2 - r * 3.3}" width="4.8" height="2.7" rx=".3" fill="${(r + c) % 2 ? '#c2410c' : '#ea580c'}"/>`).join('')).join(''),
    mur: h => `<rect x="${h.x + 2}" y="${h.wy}" width="${h.w - 4}" height="${h.g - h.wy - 3}" fill="#c2410c" opacity=".7"/>` + [5, 9, 13, 17].filter(k => h.wy + k < h.g - 4).map(k => `<rect x="${h.x + 2}" y="${h.wy + k}" width="${h.w - 4}" height=".8" fill="#fed7aa" opacity=".55"/>`).join(''),
    fournitures: 'Parpaings, sable, ciment', outils: 'Bétonnière, niveaux, étais', charge: ['#aeb6c0', '#6b7480'],
    cour: pallet(0, 38, 29) + n(12, i => { const x = .5 + (i % 3) * 9.4, y = 31.6 - Math.floor(i / 3) * 6.5; return r(x, y, 8.8, 6, '#aeb6c0', 1) + r(x + 1.5, y + 1.6, 2.2, 2.8, '#6b7480') + r(x + 5, y + 1.6, 2.2, 2.8, '#6b7480'); })
      + p('M29 42 Q41 14 54 42 Z', '#e7c873') + p('M36 42 Q42 26 50 42 Z', '#d9b455') + l('M45 10 V27', W2, 1.8) + p('M42 26 h6 l-1 6 h-4 z', M2),
    etabli: l('M20 26 L13 41 M20 26 L29 41 M9 41 H32', M3, 1.8) + p('M9 11 L25 6 L30 21 Q22 29 12 24 Z', '#f97316') + p('M9 11 L25 6 L26 9 L10 14 Z', '#c2410c') + c(13, 38, 4, INK) + c(13, 38, 1.5, M2)
      + p('M29 27 H47 L44 35 H33 Z', '#16a34a') + p('M31 27 Q38 20 45 27 Z', '#e7c873') + c(35, 38.5, 3.5, INK) + c(35, 38.5, 1.3, M2) + l('M44 33 L47.5 41', M3, 1.5),
    ouvrage: n(5, i => r(i * 9.2, 19.4, 8.6, 6.6, '#aeb6c0', 1)) + n(4, i => r(4.6 + i * 9.2, 12.2, 8.6, 6.6, i % 2 ? '#9aa3ad' : '#aeb6c0', 1)) + n(2, i => r(i * 9.2, 5, 8.6, 6.6, '#aeb6c0', 1))
      + r(29, 7.2, 11, 5, INK, 1) + r(30, 7.2, 9, 2, M1) + l('M0 3.4 H46', '#f43f5e', .9),
    galerie: n(3, i => r(2 + i * 9.8, 3.6, 9.2, 4.4, i % 2 ? '#e2e8f0' : M1, 2)) + r(7, .2, 9.2, 4, '#e2e8f0', 2) + r(17, .2, 9.2, 4, M1, 2),
    flanc: r(5, 6.6, 5.2, 3.2, M2) + r(10.8, 6.6, 5.2, 3.2, M2) + r(7.9, 2.8, 5.2, 3.2, M2) },
  { key: 'menuisier', mots: ['menuis', 'ebenist', 'agenceu', 'bois'], rue: 'Rue des Menuisiers', maison: 'aux volets de bois',
    teinte: ['#a16207', '#854d0e'], toits: [['#a16207', '#854d0e'], ['#78716c', '#57534e'], ['#64748b', '#475569']],
    embleme: (cx, cy) => vG(cx, cy, `<path d="M-7 2.4 L3 -4.6 L3 .6 L-7 4.2 z" fill="#cbd5e1"/><path d="M-6 4 l1.4 1.4 l1.4 -1.8 l1.4 1.3 l1.4 -1.8 l1.4 1.3 l1.4 -1.8" fill="none" stroke="#94a3b8" stroke-width=".9"/><rect x="2.6" y="-6" width="4.6" height="8" rx="1.6" fill="#b45309"/>`),
    stock: (x, y) => [0, 1, 2, 3].map(k => `<rect x="${x + (k % 2) * 2}" y="${y - 3 - k * 3}" width="22" height="2.5" rx=".4" fill="${k % 2 ? '#b98a44' : '#d6a35c'}"/><rect x="${x + (k % 2) * 2 + 20}" y="${y - 3 - k * 3}" width="2" height="2.5" fill="#8a6428"/>`).join(''),
    detail: h => `<rect x="${h.wx - 2.8}" y="${h.fy - .5}" width="2.4" height="8" fill="#b45309"/><rect x="${h.wx + 7.4}" y="${h.fy - .5}" width="2.4" height="8" fill="#b45309"/><rect x="${h.dx}" y="${h.g - 11}" width="6" height="11" rx="1" fill="#92400e"/><circle cx="${h.dx + 4.6}" cy="${h.g - 5.5}" r=".8" fill="#fde68a"/>`,
    fournitures: 'Planches, panneaux, quincaillerie', outils: 'Scies, rabots, serre-joints', charge: [W1, W3],
    cour: n(7, i => r(i % 2, 37.6 - i * 4.6, 32 - (i % 3), 4, [W1, W2, '#d9a05b'][i % 3], .8) + r(i % 2 + 32 - (i % 3) - 3, 37.6 - i * 4.6 + 1, 1.6, 2, W3, .8))
      + r(36, 8, 5, 34, W1, 1) + r(42, 3, 5, 39, W2, 1) + r(48, 11, 4.5, 31, '#a86f35', 1),
    etabli: bench() + r(5, 18, 31, 4, W1, .5) + p('M13 17 L33 8.5 L34.4 11.6 L15 18.4 Z', M1) + r(31, 5, 7.5, 7.5, '#92400e', 2.4) + o(8, 15, 2.1, W1, 1.2) + o(41, 19.5, 1.8, W1, 1.2)
      + n(3, i => r(12, 38.6 - i * 3, 22, 2.6, i % 2 ? W2 : W1, .5)),
    ouvrage: r(0, 0, 46, 3, W2) + r(0, 23, 46, 3, W2) + r(0, 0, 3, 26, W2) + r(43, 0, 3, 26, W2) + r(20, 3, 3, 20, W2) + l('M3.5 22 L19.5 4', '#a86f35', 2.4)
      + r(26.5, 6.5, 13, 13, W1, 1) + r(28.5, 8.5, 9, 9, '#7dd3fc') + r(32.5, 8.5, 1, 9, W1) + r(28.5, 12.5, 9, 1, W1),
    galerie: r(0, 5.8, 34, 2, '#d9a05b') + r(1, 3.5, 33, 2, W2) + r(3, 1.2, 29, 2, W1) + r(8, .6, 1.2, 7.4, '#475569') + r(25, .6, 1.2, 7.4, '#475569'),
    flanc: r(5, 3.4, 12, 5.4, W2, 1) + r(7, 5.6, 8, .9, W3) },
  { key: 'couvreur', mots: ['couvr', 'couvert', 'toit', 'zingu', 'ardois', 'charpent'], rue: 'Rue des Couvreurs', maison: 'sous son toit de tuiles',
    teinte: ['#dc6b4a', '#b9502f'], toits: [['#dc6b4a', '#b9502f'], ['#52617a', '#3d4a60'], ['#c2410c', '#9a3412']],
    embleme: (cx, cy) => vG(cx, cy, `<path d="M-7 1.5 L0 -5.5 L7 1.5" fill="none" stroke="#f97316" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><rect x="-4.5" y="1.8" width="9" height="4.6" rx=".6" fill="#94a3b8"/>`),
    stock: (x, y) => [0, 1, 2].map(r => [0, 1, 2, 3].map(c => `<path d="M${x + 1 + c * 5.6 + (r % 2) * 1.4} ${y - 4 - r * 3.4} h4.8 v1.6 a2.4 2.4 0 0 1 -4.8 0 z" fill="${(r + c) % 2 ? '#b9502f' : '#dc6b4a'}"/>`).join('')).join(''),
    toit: h => { const m = h.x + h.w / 2, t = h.ry - 3, b = h.wy + 1.5, k = (h.w / 2 + 1.5) / (b - t);
      return `<path d="M${h.x - 1.5} ${b} L${m} ${t} L${h.x + h.w + 1.5} ${b} z" fill="${h.a}"/>` + [4.5, 9, 13.5].filter(u => t + u < b - 1).map(u => `<rect x="${m - u * k + 1.5}" y="${t + u}" width="${2 * u * k - 3}" height="1.3" fill="${h.d}"/>`).join('')
        + `<path d="M${h.x - 1.5} ${b} L${m} ${t} L${h.x + h.w + 1.5} ${b}" fill="none" stroke="${h.d}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>`; },
    fournitures: 'Tuiles, liteaux, zinc', outils: 'Échelles, plieuse, harnais', charge: [T1, T3],
    cour: pallet(0, 38, 31) + n(6, i => r(1, 32.6 - i * 5.4, 29, 5, i % 2 ? T2 : T1, 2) + n(6, k => r(5 + k * 4.4, 32.6 - i * 5.4, .8, 5, T3)))
      + r(36, 3, 3.2, 38, M1, 1.6) + r(41, 7, 3.2, 34, M2, 1.6) + pallet(35, 38, 18) + n(5, i => r(36, 34.6 - i * 3.4, 16, 2.8, i % 2 ? '#475569' : '#334155', .5)),
    etabli: l('M3 41 L13 2 M11 41 L21 2', W1, 1.8) + n(6, i => l(`M${q(4.5 + i * 1.54)} ${35 - i * 6} h8`, W1, 1.4))
      + trestles(22, 30, 25) + p('M22 23 h25 v3 a5 5 0 0 1 -5 5 h-15 a5 5 0 0 1 -5 -5 z', M1) + r(22, 23, 25, 1.6, M2) + n(3, i => r(29, 38.6 - i * 3, 11, 2.6, i % 2 ? T2 : T1, 1.2)),
    ouvrage: r(0, 23, 46, 3, W2) + l('M1.5 23.5 L23 3 L44.5 23.5', W2, 3) + r(21.8, 4, 2.4, 19, '#a86f35') + l('M23 21.5 L12.5 13.5 M23 21.5 L33.5 13.5', '#a86f35', 1.8)
      + l('M0 25 L12.6 13', T2, 5) + n(3, i => l(`M${q(2.6 + i * 4.2)} ${q(25.4 - i * 4)} l-3 -3`, T3, 1)) + n(4, i => l(`M${q(27.5 + i * 4.3)} ${q(7.3 + i * 4.1)} l2.6 -2.6`, W1, 1.5)),
    galerie: ladder(M1) + n(2, i => r(12 + i * 7.4, .2, 6.6, 2.2, i ? T2 : T1, 1)) + r(9, .6, 1.2, 7.4, '#475569') + r(25, .6, 1.2, 7.4, '#475569'),
    flanc: l('M5 9 L11 3 L17 9', T2, 2.2) },
  { key: 'carreleur', mots: ['carrel', 'faienc', 'mosai', 'chapiste'], rue: 'Rue des Carreleurs', maison: 'avec son seuil carrelé',
    teinte: ['#06b6d4', '#0891b2'], toits: [['#0891b2', '#0e7490'], ['#64748b', '#475569'], ['#14b8a6', '#0d9488']],
    embleme: (cx, cy) => vG(cx, cy, vRects([[-6.5, -6.5, 6, 6, 1], [0.5, 0.5, 6, 6, 1]], '#22d3ee') + vRects([[0.5, -6.5, 6, 6, 1], [-6.5, 0.5, 6, 6, 1]], '#e2e8f0')),
    stock: (x, y) => [0, 1, 2].map(k => `<rect x="${x + k * 8}" y="${y - 9 - (k % 2) * 2}" width="7.2" height="${9 + (k % 2) * 2}" rx=".6" fill="${k % 2 ? '#e2e8f0' : '#22d3ee'}"/><rect x="${x + k * 8}" y="${y - 5}" width="7.2" height="1" fill="#0e7490" opacity=".6"/>`).join(''),
    detail: h => [...Array(Math.floor((h.w - 4) / 3.3))].map((_, k) => `<rect x="${h.x + 2 + k * 3.3}" y="${h.g - 3}" width="3.3" height="3" fill="${k % 2 ? '#e2e8f0' : '#22d3ee'}"/>`).join(''),
    fournitures: 'Carreaux, colle, joints', outils: 'Coupe-carreaux, peignes, niveaux', charge: ['#e7d3b1', '#0891b2'],
    cour: r(-.6, 13.4, 26.4, 26.4, '#475569', 1.5) + n(16, i => r(.5 + (i % 4) * 6.1, 14.5 + Math.floor(i / 4) * 6.1, 5.4, 5.4, (i + Math.floor(i / 4)) % 2 ? CY : WH, .8)) + r(2, 39.8, 3, 2.2, '#475569') + r(20, 39.8, 3, 2.2, '#475569')
      + pallet(29, 38, 24) + n(4, i => r(30, 31 - i * 7, 22, 6.4, i % 2 ? '#e7d3b1' : '#d8bf94', 1) + r(38, 33 - i * 7, 6, 2.6, '#0891b2')),
    etabli: r(0, 24, 46, 3, W2, 1) + r(3, 27, 3.5, 15, W3) + r(39.5, 27, 3.5, 15, W3) + r(5, 20, 32, 4, INK, 1) + r(5, 17, 32, 1.6, M1) + r(9, 18.4, 15, 1.8, CY) + l('M25 17 L33 8', HOT, 2.6) + c(33, 8, 2.1, HOT)
      + bucket(9, 31.5, '#f97316') + n(5, i => r(24 + i * 3.4, 29.5, 2.5, 12.5, i % 2 ? CY : WH, .5)),
    ouvrage: n(12, i => r((i % 4) * 5.8, 1.6 + Math.floor(i / 4) * 5.8, 5.2, 5.2, (i % 4 + Math.floor(i / 4)) % 2 ? WH : '#67e8f9', .6)) + n(6, i => r(i * 5.8, 20.6, 5.2, 5.2, i % 2 ? CY : WH, .6))
      + r(34.8, 22.4, 11.2, 3.4, '#9ca3af') + n(4, i => r(36 + i * 2.6, 22.4, .7, 3.4, '#6b7280')) + bucket(33, 8, '#f97316'),
    galerie: n(3, i => r(2 + i * 10, 2.6, 9.4, 5.4, i % 2 ? '#d8bf94' : '#e7d3b1', 1) + r(4.6 + i * 10, 4.3, 4.2, 2, '#0891b2')) + r(9, .6, 1.2, 7.4, '#475569') + r(25, .6, 1.2, 7.4, '#475569'),
    flanc: r(6.4, 2, 4.2, 4.2, '#0891b2') + r(11, 6.6, 4.2, 4.2, '#0891b2') + r(11, 2, 4.2, 4.2, '#a5f3fc') + r(6.4, 6.6, 4.2, 4.2, '#a5f3fc') },
  { key: 'peintre', mots: ['peint', 'decorat', 'ravale', 'facadi'], rue: 'Rue des Peintres', maison: 'à la façade fraîchement peinte',
    teinte: ['#a855f7', '#9333ea'], toits: [['#64748b', '#475569'], ['#78716c', '#57534e'], ['#52617a', '#3d4a60']],
    embleme: (cx, cy) => vG(cx, cy, `<rect x="-6.5" y="-6.5" width="10.5" height="5.2" rx="1.6" fill="#c084fc"/><path d="M4 -3.9 h2.6 v4.2 h-5.6 v2.4" fill="none" stroke="#94a3b8" stroke-width="1.3"/><rect x="-.2" y="2.4" width="2.4" height="4.6" rx="1" fill="#b45309"/>`),
    stock: (x, y) => ['#f472b6', '#38bdf8', '#facc15'].map((c, k) => `<rect x="${x + 1 + k * 8}" y="${y - 8}" width="6.4" height="8" rx="1" fill="#cbd5e1"/><rect x="${x + 1 + k * 8}" y="${y - 6}" width="6.4" height="3" fill="${c}"/><path d="M${x + 1.8 + k * 8} ${y - 8} q2.4 -3.4 4.8 0" fill="none" stroke="#94a3b8" stroke-width=".8"/>`).join(''),
    mur: h => `<rect x="${h.x + 2}" y="${h.wy}" width="${h.w - 4}" height="${h.g - h.wy - 3}" fill="${['#f472b6', '#38bdf8', '#facc15', '#4ade80', '#c084fc'][h.i % 5]}" opacity=".62"/>`,
    fournitures: 'Peintures, enduits, rouleaux', outils: 'Escabeaux, ponceuse, pistolet', charge: [WH, '#ec4899'],
    cour: n(9, i => { const row = i < 4 ? 0 : i < 7 ? 1 : 2, k = i - [0, 4, 7][row]; return bucket(2 + row * 6.5 + k * 13, 32 - row * 11.5, POTS[i]); }),
    etabli: l('M6 41 L15.5 12 L25 41', M2, 2) + n(3, i => l(`M${q(8.6 + i * 2.3)} ${34 - i * 7} H${q(22.4 - i * 2.3)}`, M2, 1.5)) + r(11, 10.5, 9, 2.6, M3, 1) + r(11.5, 1.5, 8, 9, WH, 1.5) + r(11.5, 4, 8, 3, '#ec4899')
      + l('M45 41 L37 10', W1, 1.7) + l('M37 10 h4.4 v-2.6', M3, 1.3) + r(29, 3.4, 13, 5, COLD, 2.5) + p('M27 37 h17 l-2 4.6 h-13 z', '#475569') + r(30, 37, 10, 1.7, COLD),
    ouvrage: r(0, 0, 46, 26, '#e5e7eb', 1) + r(0, 0, 24, 26, '#38bdf8', 1) + r(22, 2, 7, 5, '#38bdf8', 2.5) + r(22, 10.5, 10, 5, '#38bdf8', 2.5) + r(22, 19, 6, 5, '#38bdf8', 2.5)
      + r(33.4, 9, 4.2, 8, WH, 1.6) + l('M37.6 13 H41.5 V22', M3, 1.4) + r(0, 24, 46, 2, '#fde047'),
    galerie: ladder(M2, 24) + r(25.5, 1.4, 7, 6.6, WH, 1.5) + r(25.5, 3.4, 7, 2.4, '#ec4899') + r(8, .6, 1.2, 7.4, '#475569'),
    flanc: r(5, 2.4, 9, 4, '#ec4899', 2) + l('M14 4.4 h3 v2.8 h-6 v2.6', M3, 1) },
  { key: 'chauffagiste', mots: ['chauff', 'clim', 'frigor', 'thermi', 'fumist', 'pompe a chaleur'], rue: 'Rue des Chauffagistes', maison: 'avec sa cheminée qui fume',
    teinte: ['#f97316', '#ea580c'], toits: [['#ea580c', '#c2410c'], ['#64748b', '#475569'], ['#b45309', '#92400e']],
    embleme: (cx, cy) => vG(cx, cy, `<path d="M.2 -7 c3.8 3.6 5.2 6 5.2 8.6 a5.4 5.4 0 0 1 -10.8 0 c0 -2 .9 -3.6 2.4 -5.2 c.3 1.6 .9 2.5 1.8 2.8 c-.6 -2.4 .2 -4.4 1.4 -6.2 z" fill="#fb923c"/><path d="M0 0 c1.8 1.6 2.4 2.6 2.4 3.8 a2.4 2.4 0 0 1 -4.8 0 c0 -1.4 1 -2.6 2.4 -3.8 z" fill="#fde68a"/>`),
    stock: (x, y) => `<rect x="${x + 1}" y="${y - 11}" width="22" height="2" rx="1" fill="#94a3b8"/>` + [0, 1, 2, 3, 4, 5].map(k => `<rect x="${x + 1.5 + k * 3.6}" y="${y - 10}" width="2.8" height="8.5" rx="1.2" fill="#e2e8f0"/>`).join('') + `<rect x="${x + 2.5}" y="${y - 1.5}" width="1.4" height="1.5" fill="#94a3b8"/><rect x="${x + 20}" y="${y - 1.5}" width="1.4" height="1.5" fill="#94a3b8"/>`,
    detail: h => { const cx = h.x + (h.flip ? 7.5 : h.w - 7.5); return `<rect x="${cx - 2.3}" y="${h.ry - 5}" width="4.6" height="8" fill="#78716c"/><rect x="${cx - 3}" y="${h.ry - 6}" width="6" height="2" rx=".6" fill="#57534e"/><circle class="v-smoke" cx="${cx + 1.5}" cy="${h.ry - 9.5}" r="2.2"/><circle class="v-smoke" cx="${cx + 4}" cy="${h.ry - 13.5}" r="2.9"/><rect x="${h.wx}" y="${h.fy}" width="7" height="7" rx="1" fill="#fdba74"/>`; },
    fournitures: 'Chaudières, radiateurs, tubes', outils: 'Analyseur, cintreuse, poste à souder', charge: [WH, HOT],
    cour: r(1, 40, 3, 2, M3) + r(12, 40, 3, 2, M3) + r(0, 5, 16, 35.5, '#f1f5f9', 7) + r(0, 24, 16, 2.6, M1) + c(8, 14, 2.6, HOT) + r(6.5, 2, 3, 3.4, M2)
      + radiator(19.5, 19, 6, 21) + r(20, 40, 2, 2, M3) + r(38.5, 40, 2, 2, M3) + r(45, 17, 8.4, 25, '#2563eb', 4) + r(47.6, 12.6, 3.2, 5, M2, 1) + r(45, 24, 8.4, 2.4, '#1d4ed8'),
    etabli: r(12, 0, 6, 4.4, M2) + r(4, 4, 22, 28, WH, 3) + r(7, 8, 16, 7.4, INK, 1.5) + r(9, 10, 6.4, 3.4, '#22c55e', .5) + c(19.4, 11.7, 1.7, M2) + c(15, 23.4, 4.4, INK) + p('M15 26.6 q-3.4 -2.4 0 -6.4 q3.4 4 0 6.4 z', '#fb923c')
      + r(8, 32, 2.6, 10, HOT) + r(13.7, 32, 2.6, 10, M2) + r(19.4, 32, 2.6, 10, COLD) + radiator(30, 20, 5, 19) + r(31, 39, 2, 3, M3) + r(44.5, 39, 2, 3, M3) + c(29.4, 36.4, 1.7, HOT),
    ouvrage: radiator(2, 7, 7, 15) + l('M1.6 20.5 V26', HOT, 2) + l('M28 20.5 V26', COLD, 2) + c(28.4, 10, 1.7, M2) + l('M33 4 h11 v4.4 h-11 v4.4 h11 v4.4 h-11 v4.4 h11 v4.4', HOT, 1.9),
    galerie: r(3, 1, 25, 7, '#f1f5f9', 3.5) + r(11, 1, 2, 7, M1) + c(22, 4.5, 1.5, HOT) + r(8, 7.2, 1.2, .8, '#475569') + r(24, 7.2, 1.2, .8, '#475569'),
    flanc: p('M11 1.4 q5.4 5.4 0 8.8 q-5.4 -3.4 0 -8.8 z', '#f97316') },
  // repli : « Autre », metier vide ou texte libre non reconnu
  { key: 'autre', mots: [], rue: 'Rue des Artisans', maison: 'toute neuve',
    teinte: ['#64748b', '#475569'], toits: [['#f59e0b', '#d97706'], ['#64748b', '#475569'], ['#0d9488', '#0f766e']],
    embleme: (cx, cy) => vG(cx, cy, `<rect x="-1.2" y="-2.5" width="2.6" height="9.5" rx="1.2" transform="rotate(-35)" fill="#b45309"/><rect x="-6" y="-6.4" width="10.5" height="4.8" rx="1.2" transform="rotate(-35)" fill="#94a3b8"/>`),
    stock: (x, y) => [[x, 11], [x + 12.5, 8]].map(([cx, s]) => `<rect x="${cx}" y="${y - s}" width="11" height="${s}" rx="1" fill="#b98a44"/><path d="M${cx + 1} ${y - s + 1} l9 ${s - 2} M${cx + 10} ${y - s + 1} l-9 ${s - 2}" stroke="#8a6428" stroke-width="1"/><rect x="${cx}" y="${y - s}" width="11" height="${s}" rx="1" fill="none" stroke="#8a6428" stroke-width="1"/>`).join(''),
    detail: h => h.i % 3 ? '' : `<rect x="${h.x + (h.flip ? 5 : h.w - 9.5)}" y="${h.ry - 4}" width="4.5" height="7" fill="#78716c"/>`,
    fournitures: 'Matériaux et fournitures', outils: 'Outils et machines', charge: ['#f59e0b', '#d97706'],
    cour: pallet(0, 38, 24) + r(1, 23, 22, 15, W2, 1.5) + l('M1.8 23.8 L22.2 37.2 M22.2 23.8 L1.8 37.2', W3, 1.2) + r(5, 10, 16, 13, W1, 1.5) + l('M5.8 10.8 L20.2 22.2', W3, 1.2)
      + r(28, 20, 11, 22, '#0ea5e9', 3) + r(28, 25, 11, 1.8, '#0369a1') + r(28, 35, 11, 1.8, '#0369a1') + r(42, 27, 11, 15, M2, 2) + r(42, 27, 11, 3, M3, 2),
    etabli: bench() + r(7, 14, 17, 8, '#dc2626', 1.5) + l('M11 14 q4.5 -5.4 9 0', '#7f1d1d', 1.5) + r(14.4, 17, 2.2, 2.2, '#fde68a') + vise(29)
      + r(6, 0, 34, 9, M3, 1.5) + l('M11 2.4 v4.4 M9.4 2.4 h3.2', M1, 1.4) + l('M19 2 l0 5', M1, 1.4) + o(19, 2.6, 1.3, M1, 1.1) + l('M26 6.6 l4 -4', M1, 1.4) + l('M34 2 v5', '#facc15', 1.6),
    ouvrage: r(2, 9, 2, 17, M3) + r(42, 9, 2, 17, M3) + n(6, i => r(4 + i * 6.34, 11, 6.34, 5.4, i % 2 ? WH : '#f97316')) + r(4, 19.6, 38, 1.6, M2) + p('M19.4 26 L22.6 15.6 L25.8 26 Z', '#f97316') + r(20.7, 20.4, 3.8, 2, WH),
    galerie: r(4, 2.4, 10, 5.6, W2, 1) + r(16, 4, 12, 4, M2, 1) + r(8, 7.2, 1.2, .8, '#475569') + r(24, 7.2, 1.2, .8, '#475569'),
    flanc: c(11, 6, 3.6, M2) + c(11, 6, 1.5, WH) },
  ];
})();
const vNorm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const vTrade = text => { const t = vNorm(text); return (t && V_TRADES.find(m => m.mots.some(w => t.includes(w)))) || V_TRADES[V_TRADES.length - 1]; };

// ---- La rue des chantiers livres : une maison par chantier termine ou archive ----
const V_DY = 64;                                           // hauteur de la rangée de plus du patron : la Comptabilité prend la place des Trophées, qui descendent là
const V_CAP = 8;                                            // maisons dessinees au plus ; au-dela, un « +N »
const V_HX = i => (i < 4 ? 10 : 50) + 33 * i;               // bord gauche de la maison n° i (la place est au milieu)
const V_STEPS = [                                           // les paliers : ce qui arrive dans la rue, et quand
  { n: 1,  nom: 'le nom de la rue',  quoi: 'la rue reçoit sa chaussée et son nom' },
  { n: 5,  nom: 'la fontaine',       quoi: 'la fontaine arrive sur la place' },
  { n: 10, nom: "l'horloge",         quoi: "la tour de l'horloge s'élève au bout de la rue" },
  { n: 25, nom: 'le second rang',    quoi: 'un second rang de toits pousse derrière la rue' },
];

// Le dessin. `b` decrit chaque batiment : { label, sub, n, tone, aria }. `T` = habillage du metier, `liv` = chantiers livres.
// Rend { svg, parts } : chaque morceau qui peut changer vit dans un <g data-part>, et `parts` garde son texte pour comparer ensuite.
function villageSvg(b, { sites, pawns, team, van, lit, at, trade: T = vTrade(''), crates = { ordered: 0, stock: 0 }, tag = '', liv = { count: 0, names: [], from: null } }) {
  const o = [], top = [], parts = new Map(), dy = b.accounting ? V_DY : 0, H = 590 + dy;   // dy : la rue des chantiers livrés descend d'une rangée
  const part = (key, html, to = o) => { parts.set(key, html); to.push(`<g data-part="${escapeHtml(key)}">${html}</g>`); };
  const shadow = (x, y, w) => `<ellipse class="v-shadow" cx="${x + w / 2}" cy="${y}" rx="${w / 2 + 4}" ry="6"/>`;
  const win = (x, y) => `<rect class="v-glow" x="${x - 3}" y="${y - 3}" width="17" height="17" rx="3"/><rect class="v-win" x="${x}" y="${y}" width="11" height="11" rx="1.5"/>`;
  const house = (x, y, w, c, { rh = 36, wh = 30, doorAt = .5, wins = 2, sign, mark } = {}) => {
    const [a, d] = V_ROOF[c] || c, dx = x + w * doorAt - 7, s = [shadow(x, y + rh + wh + 2, w)];
    s.push(`<rect class="v-wall" x="${x + 3}" y="${y + rh - 2}" width="${w - 6}" height="${wh + 2}"/><rect class="v-wall2" x="${x + 3}" y="${y + rh + wh - 5}" width="${w - 6}" height="5"/>`);
    s.push(`<rect x="${x}" y="${y}" width="${w}" height="${rh}" rx="3" fill="${a}"/><rect x="${x}" y="${y + rh / 2 - 2}" width="${w}" height="4" fill="${d}"/><rect x="${x}" y="${y + rh - 5}" width="${w}" height="5" rx="2" fill="${d}"/>`);
    for (let i = 1; i < 6; i++) s.push(`<rect x="${x + (w / 6) * i - .5}" y="${y + 3}" width="1" height="${rh - 8}" fill="${d}" opacity=".45"/>`);
    s.push(`<rect class="v-door" x="${dx}" y="${y + rh + wh - 20}" width="14" height="20" rx="2"/><circle class="v-win" cx="${dx + 10.5}" cy="${y + rh + wh - 9}" r="1.2"/>`);
    [...Array(wins)].map((_, i) => x + 12 + i * ((w - 35) / Math.max(1, wins - 1))).filter(wx => Math.abs(wx + 5.5 - (dx + 7)) > 15).forEach(wx => s.push(win(wx, y + rh + 6)));
    if (sign || mark) s.push(`<rect class="v-card" x="${x + w / 2 - 13}" y="${y - 15}" width="26" height="18" rx="4" stroke="${a}" stroke-width="1.5"/>` + (mark ? mark(x + w / 2, y - 6) : `<text x="${x + w / 2}" y="${y - 2}" text-anchor="middle" font-size="12">${sign}</text>`));
    return s.join('');
  };
  const tree = (x, y, s = 1) => `<ellipse class="v-shadow" cx="${x}" cy="${y + 13 * s}" rx="${9 * s}" ry="3.5"/><rect class="v-trunk" x="${x - 2}" y="${y + 2 * s}" width="4" height="${11 * s}"/><circle class="v-tree" cx="${x}" cy="${y - 4 * s}" r="${10 * s}"/><circle class="v-tree2" cx="${x - 3 * s}" cy="${y - 7 * s}" r="${5.5 * s}"/>`;
  // un lampadaire allume par jour de journal, jusqu'a cinq ; ils restent allumes
  const lamp = (x, y, on) => (on ? `<circle class="v-glow v-halo" cx="${x}" cy="${y}" r="20"/><circle class="v-glow" cx="${x}" cy="${y}" r="9"/>` : '') + `<rect class="v-sub" x="${x - 1}" y="${y}" width="2" height="16"/><circle class="${on ? 'v-lamp' : 'v-lamp-off'}" data-lamp="${on ? 'on' : 'off'}" cx="${x}" cy="${y}" r="3.2"/>`;
  const person = (x, y, c) => `<ellipse class="v-shadow" cx="${x}" cy="${y + 12}" rx="6.5" ry="2.6"/><rect x="${x - 5}" y="${y - 2}" width="10" height="13" rx="4" fill="${c}"/><circle cx="${x}" cy="${y - 6}" r="4.6" fill="#f1c9a5"/><path d="M${x - 5.4} ${y - 6.5} a5.4 5.4 0 0 1 10.8 0 z" fill="#fbbf24"/><rect x="${x - 6.4}" y="${y - 7.3}" width="12.8" height="1.8" rx=".9" fill="#f59e0b"/>`;
  const road = (x, y, w, h) => `<rect class="v-edge" x="${x - 2}" y="${y - 2}" width="${w + 4}" height="${h + 4}" rx="10"/><rect class="v-path" x="${x}" y="${y}" width="${w}" height="${h}" rx="8"/>`;
  // chantier : six etages, un etage plein par sixieme de taches faites
  // `done` : ce qui est deja pose de l'etage en cours (0 a 1)
  const site = (x, y, w, floor, crane, busy, done = 0) => {
    const fh = 13, h = FLOORS * (fh + 2), s = [shadow(x, y + h + 2, w)], wy = y + h - floor * (fh + 2);
    busy = busy && floor < FLOORS;   // immeuble fini : plus rien a poser
    for (let i = 0; i < FLOORS; i++) { const fy = y + h - (i + 1) * (fh + 2);
      s.push(i < floor ? `<rect x="${x}" y="${fy}" width="${w}" height="${fh}" rx="2" fill="#f59e0b"/><rect x="${x}" y="${fy + fh - 3}" width="${w}" height="3" rx="1.5" fill="#d97706"/>` + [0, 1, 2].map(k => `<rect x="${x + 7 + k * ((w - 22) / 2)}" y="${fy + 3}" width="8" height="6" rx="1" fill="#04060d" opacity=".45"/>`).join('')
                       : busy && i - floor < 2 ? '' : `<rect class="v-dash" x="${x + .5}" y="${fy + .5}" width="${w - 1}" height="${fh - 1}" rx="2"/>`); }
    s.push(`<rect class="v-sub" x="${x - 4}" y="${y - 2}" width="1.6" height="${h + 2}" opacity=".8"/><rect class="v-sub" x="${x + w + 2.4}" y="${y - 2}" width="1.6" height="${h + 2}" opacity=".8"/>`);
    if (crane) { const drop = floor >= FLOORS ? 4 : floor === FLOORS - 1 ? 7 : 16;   // le crochet remonte quand l'immeuble arrive en haut
      s.push(`<rect x="${x + w + 12}" y="${y - 34}" width="3" height="${h + 34}" fill="#f59e0b"/><rect x="${x - 8}" y="${y - 34}" width="${w + 32}" height="3" fill="#f59e0b"/><rect class="v-sub" x="${x + 6}" y="${y - 31}" width="1" height="${drop}"/>`
        + (floor >= FLOORS ? `<rect class="v-sub" x="${x + 4.5}" y="${y - 27}" width="4" height="2.4" rx="1"/>` : `<rect x="${x + 1}" y="${y - 31 + drop}" width="11" height="6.4" rx="1" fill="${T.charge[0]}"/><rect x="${x + 1}" y="${y - 31 + drop + 4.4}" width="11" height="2" rx="1" fill="${T.charge[1]}"/>`)
        + `<rect class="v-wall2" x="${x + w + 8}" y="${y + h - 4}" width="11" height="6"/>`); }
    if (busy) s.push(`<g data-work transform="translate(${x} ${wy - .5 - 26 * w / 46}) scale(${w / 46})">${T.ouvrage}</g>`);
    if (done > 0 && floor < FLOORS) s.push(`<g data-fill="${Math.round(done * 100)}"><rect class="v-card" x="${x}" y="${wy - 7}" width="${w}" height="5" rx="2.5"/><rect x="${x}" y="${wy - 7}" width="${Math.max(5, Math.round(w * done * 10) / 10)}" height="5" rx="2.5" fill="#fbbf24"/></g>`);
    return s.join('');
  };
  const lot = (x, y, w) => `<rect class="v-dash" x="${x}" y="${y + 52}" width="${w}" height="38" rx="4"/><rect class="v-trunk" x="${x + w / 2 - 1}" y="${y + 60}" width="2" height="22"/><rect class="v-card" x="${x + w / 2 - 15}" y="${y + 56}" width="30" height="13" rx="2" stroke="#f59e0b" stroke-width="1.2"/><rect x="${x + w / 2 - 10}" y="${y + 61}" width="20" height="3" rx="1.5" fill="#f59e0b"/>`;
  // un batiment = une zone qu'on peut toucher ou atteindre au clavier
  const zone = (key, [x, y, w, h], body) => { const i = b[key]; if (!i) return;
 part(`b:${key}`, `<g data-b="${escapeHtml(key)}" role="button" tabindex="0" aria-label="${escapeHtml(i.aria)}">${body}<rect class="v-focus" x="${x - 6}" y="${y - 6}" width="${w + 12}" height="${h + 12}" rx="14"/><rect class="v-hit" x="${x - 6}" y="${y - 6}" width="${w + 12}" height="${h + 12}"/></g>`); };
  // une etiquette tient dans sa place [lo, hi] : deux etiquettes voisines ne peuvent donc pas se chevaucher (voir fitVillagePills)
  const pill = (key, cx, y, an = 'mid', { lo = 4, hi = 386, leftOf = false } = {}) => { const i = b[key]; if (!i) return;
    const label = escapeHtml(i.label), bw = i.n != null ? Math.max(22, String(i.n).length * 6.5 + 12) : 0;
    const w = Math.min(hi - lo, Math.max(i.label.length * 6.7 + 20 + (bw ? bw + 6 : 0), i.sub ? i.sub.length * 5.1 + 20 : 0)), x = Math.max(lo, Math.min(hi - w, an === 'end' ? cx - w : an === 'start' ? cx : cx - w / 2));
 part(`p:${key}`, `<g data-b="${escapeHtml(i.to || key)}" data-pill data-cx="${cx}" data-an="${an}" data-lo="${lo}" data-hi="${hi}"${leftOf ? ' data-left-of' : ''} aria-hidden="true"><rect class="${i.plate ? 'v-plate' : 'v-pill'}" x="${x}" y="${y}" width="${w}" height="${i.sub ? 33 : 22}" rx="${i.plate ? 5 : 11}"/><text class="${i.plate ? 'v-plate-t' : 'v-ink'}" data-t x="${x + 10}" y="${y + 15.5}" font-size="${i.plate ? 11 : 12}" font-weight="700">${label}</text>`
      + (i.n != null ? `<rect data-br x="${x + w - bw - 4}" y="${y + 3.5}" width="${bw}" height="15" rx="7.5" fill="${V_BADGE[i.tone] || V_BADGE.amber}"/><text data-bt x="${x + w - bw / 2 - 4}" y="${y + 14.7}" text-anchor="middle" font-size="10.5" font-weight="800" fill="#04060d">${escapeHtml(i.n)}</text>` : '')
      + (i.sub ? `<text class="v-sub" data-s x="${x + 10}" y="${y + 27.5}" font-size="10">${escapeHtml(i.sub)}</text>` : '') + '</g>', top); };

  // ---- sol, chemins, verdure ----
  o.push(`<rect class="v-ground" width="390" height="${H}"/>`);
  [[262, 8, 122, 52], [4, 122, 66, 26], [112, 158, 52, 84], [324, 332, 62, 40], [120, 20, 24, 60], [4, 496 + dy, 382, 48], ...(dy ? [[4, 486, 140, 58], [278, 528, 108, 22]] : [])].forEach(([x, y, w, h], i) => o.push(`<rect class="${i % 2 ? 'v-grass2' : 'v-grass'}" x="${x}" y="${y}" width="${w}" height="${h}" rx="18" opacity=".7"/>`));
  o.push(road(150, 300, 18, 252 + dy), road(-10, 292, 410, 30), road(180, 140, 30, 164), road(64, 250, 30, 60), road(296, 250, 30, 60), road(44, 322, 28, 50), road(196, 322, 28, 50));
  if (team) o.push(road(331, 322, 28, 62));
  for (let x = 6; x < 390; x += 26) o.push(`<rect class="v-edge" x="${x}" y="306" width="12" height="2" rx="1"/>`);
  [[10, 132, .8], [150, 196, .8], [284, 50, .85], [298, 348, .7], [378, 338, .6], ...(team ? [] : [[328, 394, 1.1], [362, 410, .9]])].forEach(a => o.push(tree(...a)));
  [[170, 286], [262, 332], [128, 332], [300, 286], [236, 286]].forEach((a, i) => part(`lamp:${i}`, lamp(...a, i < lit)));

  // ---- batiments ----
  const flag = (x, y) => `<rect class="v-sub" x="${x}" y="${y}" width="1.6" height="30"/><path d="M${x + 1.6} ${y} h15 l-4 5 4 5 h-15 z" fill="#e11d48"/>`;
  if (dy) zone('accounting', [20, 19, 84, 71], house(20, 34, 84, 'emerald', { rh: 28, wh: 26, sign: '🧾' }));
  else zone('rewards', [20, 19, 112, 71], house(20, 34, 84, 'rose', { rh: 28, wh: 26, sign: '🏆' }) + flag(114, 44));
  zone('todos', [140, 19, 110, 81], house(140, 34, 110, 'amber', { wins: 3, sign: '📋' }));
  zone('planning', [26, 151, 100, 81], house(26, 166, 100, 'indigo', { doorAt: .55, sign: '📅' }));
  const S = [[248, 150, 56], [330, 150, 46]];
  sites.forEach((p, i) => zone(`site:${p.id}`, [S[i][0] - 4, S[i][1] - (i ? 0 : 34), S[i][2] + (i ? 8 : 24), 92 + (i ? 0 : 34)], site(...S[i], p.floor, !i, p.status === 'en_cours' || p.floor > 0, p.part)));
  if (sites.length < 2) zone('projects', sites.length ? [326, 198, 54, 46] : [244, 198, 136, 46], S.slice(sites.length).map(a => lot(...a)).join(''));
  zone('messages', [316, 26, 42, 36], `<rect class="v-trunk" x="322" y="36" width="2" height="26"/><rect class="v-trunk" x="350" y="36" width="2" height="26"/><rect class="v-card v-board" x="316" y="26" width="42" height="26" rx="3"/><rect x="321" y="31" width="14" height="7" fill="#fbbf24"/><rect class="v-sub" x="338" y="31" width="15" height="4"/><rect class="v-sub" x="321" y="41" width="20" height="3"/><rect x="344" y="39" width="9" height="8" fill="#38bdf8"/>`);
  // la camionnette des intervenants roule sur la grand-rue, aux couleurs du metier
  if (van) zone('contractors', [14, 282, 64, 44], `<g transform="translate(-4 -48.3) scale(1.15)"><ellipse class="v-shadow" cx="46" cy="320" rx="24" ry="3.5"/><g data-load transform="translate(23 288)">${T.galerie}</g><rect x="24" y="296" width="32" height="20" rx="3" fill="#f8fafc"/><rect x="24" y="307" width="32" height="3" fill="${T.teinte[0]}"/><g transform="translate(24 296)">${T.flanc}</g><rect x="54" y="301" width="14" height="15" rx="3" fill="#cbd5e1"/><rect x="58" y="303" width="8" height="6" rx="1" fill="#38bdf8"/><circle class="v-door" cx="33" cy="318" r="3.6"/><circle class="v-door" cx="60" cy="318" r="3.6"/></g>`);
  // depot et atelier : meme batiment pour tous ; la cour et l'etabli disent le metier
  // les caisses devant le depot : pleines = en stock, en pointille = commande en route (six au plus, le compte exact est dans la fiche)
  const way = Math.min(crates.ordered, crates.stock ? 4 : 6), full = Math.min(crates.stock, 6 - way);
  const crate = [...Array(full + way)].map((_, k) => { const x = 11 + 12 * k, y = 430.5;
    return k < full ? `<g data-crate="stock"><rect x="${x}" y="${y}" width="10" height="10" rx="1.5" fill="#c98a4b"/><path d="M${x + .8} ${y + 3.4} h8.4 M${x + .8} ${y + 6.8} h8.4" stroke="#8a5a2b" stroke-width="1"/></g>`
                    : `<rect data-crate="route" x="${x + .6}" y="${y + .6}" width="8.8" height="8.8" rx="1.5" fill="none" stroke="#f59e0b" stroke-width="1.3" stroke-dasharray="2.4 1.8"/>`; }).join('');
  zone('materials', [8, 353, 138, 87], house(8, 368, 76, 'teal', { rh: 34, doorAt: .5, sign: '📦' }) + crate
    + `<ellipse class="v-shadow" cx="117" cy="437" rx="30" ry="4"/><g data-yard="${escapeHtml(T.key)}" transform="translate(88 391) scale(1.08)">${T.cour}</g>`);
  zone('tools', [174, 353, 124, 87], house(174, 368, 72, T.teinte, { rh: 34, mark: T.embleme })
    + `<ellipse class="v-shadow" cx="273" cy="437" rx="27" ry="4"/><g data-bench transform="translate(249 391) scale(1.06)">${T.etabli}</g>`);
  if (team) zone('team', [308, 365, 76, 71], house(308, 380, 74, 'sky', { rh: 28, wh: 26, sign: '👷' }));
  // ---- la rangee de plus, chez le patron : les Trophees, pres des chantiers livres ----
  if (dy) { o.push(road(166, 522, 22, 12), tree(28, 508, .8), tree(66, 520, .65), tree(112, 506, .75), tree(368, 520, .6));
    zone('rewards', [184, 489, 108, 53], house(186, 502, 80, 'rose', { rh: 20, wh: 22, sign: '🏆' }) + flag(274, 512)); }

  // ---- la rue des chantiers livres ----
  const G = 541, n = liv.count, shown = Math.min(n, V_CAP), isNew = k => liv.from != null && liv.from < k ? ' class="v-new"' : '';
  const home = (x, i, name) => {
    const w = 28, [a, d] = T.toits[i % T.toits.length], wy = G - 19 - [0, 4, 2][i % 3], ry = wy - 14, flip = i % 2, dx = x + (flip ? 5 : w - 11), wx = x + (flip ? w - 12 : 5), h = { x, w, wy, ry, g: G, dx, wx, fy: wy + 4.5, i, a, d, flip };
    return `<g data-home${isNew(i + 1)}>${name ? `<title>${escapeHtml(name)}</title>` : ''}<ellipse class="v-shadow" cx="${x + w / 2}" cy="${G + 1}" rx="${w / 2 + 2}" ry="3"/>`
      + `<rect class="v-wall" x="${x + 2}" y="${wy}" width="${w - 4}" height="${G - wy}"/>${T.mur ? T.mur(h) : ''}<rect class="v-wall2" x="${x + 2}" y="${G - 3}" width="${w - 4}" height="3"/>`
      + (T.toit ? T.toit(h) : `<rect x="${x}" y="${ry}" width="${w}" height="15.5" rx="2.5" fill="${a}"/><rect x="${x}" y="${ry + 6}" width="${w}" height="2" fill="${d}" opacity=".55"/><rect x="${x}" y="${ry + 11}" width="${w}" height="4.5" rx="1.8" fill="${d}"/>`)
      + `<rect class="v-door" x="${dx}" y="${G - 11}" width="6" height="11" rx="1"/><rect class="v-win" x="${wx}" y="${h.fy}" width="7" height="7" rx="1.2"/>${T.detail ? T.detail(h) : ''}</g>`;
  };
  const plot = (x, next) => `<rect class="v-plot${next ? ' v-plot-next' : ''}" x="${x + 2.5}" y="${G - 20}" width="23" height="20" rx="2"/>`;
  const st = [];
  st.push(n ? road(-10, 546, 410, 14) : '<rect class="v-track" x="6" y="545" width="378" height="7" rx="3.5"/>');
  if (n >= 25) [0, 1, 2, 4, 5, 6].forEach(j => { const x = V_HX(j) + 19, c = T.toits[(j + 1) % T.toits.length];
    st.push(`<g data-back${isNew(25)}><rect class="v-wall2" x="${x + 2}" y="505" width="20" height="34"/><rect x="${x}" y="494" width="24" height="13" rx="2" fill="${c[1]}"/><rect x="${x}" y="503" width="24" height="3" fill="${c[0]}" opacity=".5"/></g>`); });
  // la place : un rond-point, puis la fontaine au 5e chantier livre
  if (n >= 5) st.push(`<g data-step="5"${isNew(5)}><circle class="v-edge" cx="159" cy="531" r="16.5"/><circle class="v-path" cx="159" cy="531" r="14.5"/><ellipse class="v-stone" cx="159" cy="533" rx="11.5" ry="5.8"/><ellipse class="v-water" cx="159" cy="532.4" rx="9" ry="3.9"/><rect class="v-stone" x="157.5" y="520" width="3" height="12.5"/><ellipse class="v-stone" cx="159" cy="521.5" rx="5.2" ry="2"/><path class="v-jet" d="M159 518 q-5 1 -6 11.5 M159 518 q5 1 6 11.5"/><circle class="v-water" cx="159" cy="517.6" r="1.5"/></g>`);
  else if (n >= 1) st.push('<ellipse class="v-plot" cx="159" cy="532" rx="10" ry="5"/>');
  for (let i = 0; i < shown; i++) st.push(home(V_HX(i), i, liv.names[shown - 1 - i]));
  // les terrains a batir jusqu'au bout du rang, puis la verdure qui attend son tour
  const plots = n >= V_CAP ? 0 : Math.max(1, (n < 4 ? 4 : V_CAP) - n);
  for (let i = n; i < n + plots; i++) st.push(plot(V_HX(i), i === n));
  for (let i = n + plots; i < V_CAP; i++) st.push(tree(V_HX(i) + 14 + (i % 2 ? 3 : -3), G - 12 - (i % 2) * 3, i % 2 ? .62 : .75));
  // aucun chantier livre : le premier terrain est pret, avec son panneau et les materiaux du metier
  if (!n) st.push(`<g data-empty>${T.stock(V_HX(0) + 2, G - 2)}<rect class="v-trunk" x="39.5" y="${G - 28}" width="2" height="28"/><rect class="v-card" x="29.5" y="${G - 39}" width="22" height="13" rx="2" stroke="#f59e0b" stroke-width="1.2"/><rect x="33" y="${G - 34}" width="15" height="3" rx="1.5" fill="#f59e0b"/></g>`);
  if (n >= 10) st.push(`<g data-step="10"${isNew(10)}><ellipse class="v-shadow" cx="363" cy="${G + 1}" rx="14" ry="3"/><rect class="v-wall" x="354" y="501" width="18" height="${G - 501}"/><rect class="v-wall2" x="354" y="${G - 3}" width="18" height="3"/><path d="M350.5 503 L363 486 L375.5 503 z" fill="${T.teinte[0]}"/><rect x="350.5" y="501" width="25" height="3.4" rx="1.4" fill="${T.teinte[1]}"/><circle cx="363" cy="514" r="5.8" fill="#f8fafc" stroke="${T.teinte[1]}" stroke-width="1.4"/><path d="M363 514.2 v-3.8 M363 514.2 h2.9" fill="none" stroke="#0f172a" stroke-width="1.2" stroke-linecap="round"/><rect class="v-win" x="360.8" y="523.5" width="4.4" height="4.4" rx="1"/><rect class="v-door" x="360" y="${G - 9.5}" width="6" height="9.5" rx="2.4"/></g>`);
  else if (n >= 5) st.push(`<rect class="v-plot" x="354" y="${G - 28}" width="18" height="28" rx="2"/>`);
  else st.push(tree(362, G - 14, .8));
  if (n > shown) st.push(`<rect class="v-trunk" x="329" y="526" width="2" height="15"/>`);   // le poteau du « +N »
  zone('delivered', [10, 494 + dy, 370, 62], `<g data-street="${n}" data-trade="${escapeHtml(T.key)}"${dy ? ` transform="translate(0 ${dy})"` : ''}>${st.join('')}</g>`);

  // ---- l'equipe, la ou le planning l'a placee aujourd'hui ----
  const SPOT = [[[230, 194], [230, 212], [230, 230]], [[340, 230], [353, 232], [366, 230]]];
  part('pawns', pawns.map((list, i) => list.slice(0, 3).map((c, k) => person(...SPOT[i][k], c)).join('')).join(''));

  // ---- etiquettes (au-dessus de tout) ----
  pill(dy ? 'accounting' : 'rewards', 70, 94, 'mid', { hi: 136 }); pill('todos', 195, 104, 'mid', { lo: 140, hi: 242 });
  pill('messages', 338, 64, 'mid', { lo: 262 }); pill('projects', 318, 99, 'mid', { lo: 248 });
  pill('planning', 8, 244, 'start', { hi: 136 });
  // les deux chantiers se partagent la largeur sous les immeubles : celui de droite d'abord, l'autre prend la place qui reste
  if (sites[1]) pill(`site:${sites[1].id}`, 386, 247, 'end', { lo: 262 });
  if (sites[0]) pill(`site:${sites[0].id}`, sites[1] ? 284 : 344, 247, 'end', { lo: 140, hi: sites[1] ? 386 : 344, leftOf: !!sites[1] });
  pill('contractors', 8, 326, 'start', { hi: 124 });
  pill('materials', 77, 446, 'mid', { hi: 146 }); pill('tools', 230, 446, 'mid', { lo: 172, hi: 286 }); pill('team', 345, 446, 'mid', { lo: 290 });
  if (dy) pill('rewards', 298, 504, 'start', { lo: 296 });
  pill('plate', 6, 566 + dy, 'start', { hi: 172 });
  pill('delivered', n ? 384 : 195, (n ? 566 : 554) + dy, n ? 'end' : 'mid', { lo: n ? 178 : 4 });
  if (n > shown) { const t = `+${n - shown}`, w = Math.min(40, t.length * 7.4 + 12);
    top.push(`<g data-b="delivered" data-pill data-fixed data-more aria-hidden="true"><rect class="v-pill" x="${330 - w / 2}" y="${511 + dy}" width="${w}" height="19" rx="9.5"/><text class="v-ink" x="330" y="${524.6 + dy}" text-anchor="middle" font-size="11.5" font-weight="800"${t.length > 4 ? ' textLength="30" lengthAdjust="spacingAndGlyphs"' : ''}>${escapeHtml(t)}</text></g>`); }

  // le jour montre par les pions, quand ce n'est pas aujourd'hui
  part('tag', tag ? `<g data-daytag aria-hidden="true"><rect x="${186 - tag.length * 3.9}" y="184" width="${tag.length * 7.8 + 20}" height="20" rx="10" fill="#f59e0b"/><text x="196" y="198.2" text-anchor="middle" font-size="12" font-weight="800" fill="#04060d">${escapeHtml(tag)}</text></g>` : '', top);

  const svg = `<svg viewBox="0 0 390 ${H}" xmlns="http://www.w3.org/2000/svg" role="group" aria-label="Le village de ton entreprise : chaque bâtiment ouvre une rubrique">${o.join('')}${top.join('')}
    <g class="v-me" style="transform:translate(${at[0]}px,${at[1]}px)" aria-hidden="true">${person(0, 0, '#f43f5e')}<path class="v-mark" d="M-5 -22 h10 l-5 6 z" fill="#fbbf24"/></g></svg>`;
  return { svg, parts };
}
// Ajuste chaque etiquette a la largeur reelle de son texte (les polices varient d'un telephone a l'autre).
// Une etiquette ne sort jamais de sa place [data-lo, data-hi] : on raccourcit le texte s'il le faut.
function fitVillagePills(svg) {
  let last = 0;   // bord gauche de l'etiquette precedente
  const len = e => { try { return e.getComputedTextLength(); } catch (err) { return 0; } };
  $$('[data-pill]:not([data-fixed])', svg).forEach(g => {
    const t = $('[data-t]', g), s = $('[data-s]', g), br = $('[data-br]', g), bt = $('[data-bt]', g), r = $('rect', g);
    let tw = len(t), sw = s ? len(s) : 0;
    if (!tw) return;
    const bw = br ? Number(br.getAttribute('width')) : 0, pad = 20 + (bw ? bw + 6 : 0), an = g.dataset.an, lo = Number(g.dataset.lo);
    let hi = Number(g.dataset.hi), cx = Number(g.dataset.cx);
    if (g.hasAttribute('data-left-of') && last) { hi = Math.min(hi, last - 4); cx = Math.min(cx, hi); }
    const room = hi - lo;
    const cut = (e, w, p) => { for (let txt = e.textContent; w + p > room && txt.length > 5;) { txt = txt.replace(/…$/, '').slice(0, -1).trimEnd() + '…'; e.textContent = txt; w = len(e); } return w; };
    tw = cut(t, tw, pad); if (s) sw = cut(s, sw, 20);
    const w = Math.max(tw + pad, sw + 20), x = Math.max(lo, Math.min(hi - w, an === 'end' ? cx - w : an === 'start' ? cx : cx - w / 2));
    r.setAttribute('x', x); r.setAttribute('width', w); t.setAttribute('x', x + 10);
    if (s) s.setAttribute('x', x + 10);
    if (br) { br.setAttribute('x', x + w - bw - 4); bt.setAttribute('x', x + w - bw / 2 - 4); }
    last = x;
  });
}

// ---- L'accueil ouvert : les donnees lues, le village, l'établi ----
let home = null;
const firstName = id => { const m = (cache.members || []).find(x => x.id === id), f = (m?.first_name || '').trim();
  return f && (cache.members || []).filter(x => (x.first_name || '').trim() === f).length === 1 ? f : memberName(id) || "quelqu'un"; };
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// Messages marques « J'ai lu » dans l'accueil : un par un, sur l'appareil
const msgKey = () => `gc.v.lus.${state.user.id}`;
const readMsgs = () => { try { const x = JSON.parse(lsGet(msgKey()) || '[]'); return Array.isArray(x) ? x : []; } catch (e) { return []; } };
const markRead = (id, on) => { const ids = [].concat(id), gc = (cache.notices || []).some(n => ids.includes(n.id)), was = gc ? readNotices() : readMsgs().filter(x => (cache.announcements || []).some(m => m.id === x));
  lsSet(gc ? noticeKey() : msgKey(), JSON.stringify([...was.filter(x => !ids.includes(x)), ...(on ? ids : [])].slice(-200))); refreshBell().catch(() => {}); };
// Annonces de GestChantier (ecrites dans l'espace super-admin) : au village, elles se lisent comme un message
const noticeKey = () => `gc.notices.${state.user.id}`;
const readNotices = () => { try { const x = JSON.parse(lsGet(noticeKey()) || '[]'); return Array.isArray(x) ? x : []; } catch (e) { return []; } };
async function loadNotices() {
  const who = state.user?.id, { data, error } = await answered(supa.from('platform_notices').select('*').gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(5));
  if (!error && who === state.user?.id) cache.notices = data || [];   // hors reseau : on garde celles deja lues
}
// Avant, ouvrir la cloche valait lecture, et un message n'etait nouveau que 7 jours : ce qui etait deja ecarte ainsi le reste
function adoptBell() {
  const flag = `gc.v.lus.ok.${state.user.id}`; if (lsGet(flag) || !cache.announcements || loadFailed.has('announcements')) return;
  const cut = Date.parse(lsGet(seenKey()) || '') || Date.now() - 7 * 86400e3, seen = readMsgs();
  const old = cache.announcements.filter(m => Date.parse(m.created_at) <= cut && m.author_id !== state.user.id && !seen.includes(m.id) && Date.now() - Date.parse(m.created_at) < BOARD_MS)
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).map(m => m.id);
  if (old.length) markRead(old, true);
  lsSet(flag, '1');
}
// Un message reste deux semaines au panneau du village ; epingle, il y reste tant qu'un plus recent ne le remplace pas
const BOARD_MS = 14 * 86400e3;
let justWrote = false;   // on vient d'ecrire un message : le village s'ouvre sur le panneau

// ---- Le planning : des passages (qui vient, ou, quels jours, pour quelles taches), equipe et intervenants confondus ----
const askPlanning = (from, to, project = null, who = null) => answered(supa.rpc('planning', { p_from: from, p_to: to, p_project: project, p_who: who }));
// Une lecture qui reste sans reponse est une lecture ratee : sinon l'ecran attendrait sans fin
const answered = query => withTimeout(query, 12000).catch(error => ({ data: null, error }));
const seenPassages = new Map();   // pour dire de qui est une tache, dans les listes
const keepPassages = rows => { rows.forEach(p => seenPassages.set(p.id, p)); return rows; };
const loadPlanning = async (from, to, held) => keepPassages(await readTable('assignments', () => askPlanning(from, to), held));
const overBy = (p, d, today) => p.state === 'verifie' && d > today;   // il a fini plus tot que prevu : ses jours d'apres ne comptent plus
const whoKey = x => x.user_id ? `u:${x.user_id}` : `c:${x.contractor_id}`;
const whoOf = key => key.startsWith('u:') ? { user_id: key.slice(2) } : { contractor_id: key.slice(2) };
const whoName = (p, short = false) => p.user_id ? ((cache.members || []).some(m => m.id === p.user_id) ? (short ? firstName(p.user_id) : memberName(p.user_id)) : "Quelqu'un qui n'est plus dans l'équipe")
  : p.name || (cache.contractors || []).find(c => c.id === p.contractor_id)?.name || 'Intervenant';
const ofContractor = t => !!t.passage_id && !t.assigned_to;   // la tache d'un passage de l'equipe est toujours confiee a la personne
const slotWord = s => E.SLOTS[s] ? ` ${E.SLOTS[s]}` : '';
const isShut = p => ['termine', 'archive'].includes(p?.status);

// Tout ce que l'accueil montre, calcule a partir des donnees en memoire. `day` : le jour montre par les pions (aujourd'hui, ou demain depuis le planning)
function homeModel(h) {
  const today = todayISO(), me = state.profile.id, manager = canManage(), r = rewards;
  const todos = cache.todos || [], materials = cache.materials || [], tools = cache.tools || [], members = cache.members || [], passages = h.passages || [], plan = h.plan, day = h.day || today;
  const msgs = [...(cache.announcements || []), ...(h.village ? cache.notices || [] : []).map(n => ({ id: n.id, title: n.title, content: n.body || '', created_at: n.created_at, gc: true }))];
  const bad = t => loadFailed.has(t);
  const active = state.projects.filter(p => ['en_cours', 'planifie'].includes(p.status))
    .map(p => ({ ...p, ...progressOf((r?.projects || []).find(x => x.id === p.id) || { id: p.id }), steps: projectSteps(p.id) }))
    .sort((a, b) => (a.status === 'en_cours' ? 0 : 1) - (b.status === 'en_cours' ? 0 : 1) || b.floor - a.floor);
  // les deux immeubles dessines gardent leur place tant que l'accueil est ouvert
  h.siteIds = (h.siteIds || []).filter(id => active.some(p => p.id === id));
  active.forEach(p => { if (h.siteIds.length < 2 && !h.siteIds.includes(p.id)) h.siteIds.push(p.id); });
  const sites = h.siteIds.map(id => active.find(p => p.id === id));
  const open = sortTodos(todos.filter(t => !t.done)), late = open.filter(t => t.due_date && t.due_date < today), dueToday = open.filter(t => E.todayTask(t, passages, today));
  const byNeed = (a, b) => (a.needed_by || '9').localeCompare(b.needed_by || '9');
  const toOrder = materials.filter(m => m.status === 'a_commander').sort(byNeed), ordered = materials.filter(m => m.status === 'commande').sort(byNeed), stock = materials.filter(m => m.status === 'en_stock');
  const broken = tools.filter(t => t.status !== 'ok');
  // nouveau = ecrit par quelqu'un d'autre, et pas encore marque « J'ai lu » (ouvrir la cloche ne vaut pas lecture)
  const since = Date.now() - BOARD_MS, recent = x => new Date(x.created_at).getTime() > since, seenMsgs = readMsgs(), seenNotices = readNotices();
  const fresh = msgs.filter(x => x.gc ? !seenNotices.includes(x.id) : recent(x) && x.author_id !== me && !seenMsgs.includes(x.id));
  const byDate = [...msgs].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))), board = byDate.find(x => fresh.includes(x) || (!x.gc && recent(x))) || byDate.find(x => x.pinned) || byDate.find(x => x.gc) || null;
  // une ligne par personne et par chantier : quelqu'un sur deux chantiers dans la journee en a deux
  const placed = d => E.onDay(passages, d).filter(({ p }) => !overBy(p, d, today) && (p.contractor_id || members.some(m => m.id === p.user_id))).map(({ p, s }) => ({ p, s, key: whoKey(p), user_id: p.user_id, project_id: p.project_id }));
  const crowd = d => new Set(placed(d).map(a => a.key)).size;
  const mine = d => E.onDay(passages, d).filter(({ p }) => p.user_id === me).map(({ p, s }) => ({ p, s, site: state.projects.find(x => x.id === p.project_id) })).filter(x => x.site);
  // ce qui est a faire pour moi : mes taches, et celles de mes chantiers du jour confiees a personne (pas celles d'un intervenant)
  const here = mine(today), own = open.filter(t => t.assigned_to === me || (!t.assigned_to && !t.passage_id && here.some(x => x.site.id === t.project_id)));
  // Chantiers livres : termines ET archives (meme regle que le compteur de la base), pour que la rue ne retrecisse jamais
  const stamp = p => String(p.updated_at || p.end_date || p.created_at || '');
  const done = state.projects.filter(p => ['termine', 'archive'].includes(p.status)).sort((x, y) => stamp(y).localeCompare(stamp(x)));
  const nDone = Math.max(Number(r?.counts?.delivered) || 0, done.length);
  return { today, me, manager, r, todos, materials, tools, msgs, members, passages, plan, day, bad, active, sites, open, late, dueToday, toOrder, ordered, stock, broken, fresh, board, placed, crowd, mine, own, done, nDone,
    people: members.filter(m => m.status === 'active'), nextStep: V_STEPS.find(x => x.n > nDone), lit: Math.min(5, Number(r?.counts?.journal_days) || 0),
    T: vTrade(state.company?.trade), van: manager && planCan('contractors'), books: isOwner() };
}

// Ce que disent les etiquettes et les lecteurs d'ecran
function villageLabels(m) {
  const { manager, today, open, late, toOrder, broken, fresh, board, active, tools, r, nDone, done, T, bad } = m, lost = 'pas lu';
  const team = m.crowd(today), sites = m.mine(today).map(x => x.site), site = sites[0];
  const b = {
    todos: { label: 'Bureau', sub: bad('todos') ? lost : open.length ? `${plural(open.length, 'tâche')} à faire` : 'rien en attente', n: late.length || null, tone: 'rose',
      aria: `Bureau, à prévoir : ${bad('todos') ? lost : `${plural(open.length, 'tâche')} à faire${late.length ? `, dont ${late.length} en retard` : ''}`}` },
    planning: { label: 'Planning', sub: bad('assignments') ? lost : manager ? (team ? `${team} placé${team > 1 ? 's' : ''} aujourd’hui` : 'personne aujourd’hui') : (site ? sites.length > 1 ? 'toi : 2 chantiers' : `toi : ${vShort(site.name, 14)}` : 'rien pour toi ce jour'),
      aria: `Planning : ${bad('assignments') ? lost : manager ? `${plural(team, 'personne')} prévue${team > 1 ? 's' : ''} sur les chantiers aujourd'hui` : site ? `aujourd'hui tu es sur ${E.list(sites.map(x => x.name))}` : "tu n'es placé sur aucun chantier aujourd'hui"}` },
    projects: { label: 'Chantiers', n: active.length || null, sub: active.length ? '' : 'aucun en cours', aria: `Chantiers : ${active.length} en cours ou planifiés` },
    messages: { label: 'Messages', n: fresh.length || null, sub: bad('announcements') ? lost : board ? vShort(board.title, 22) : 'rien au panneau', aria: `Messages : ${bad('announcements') ? lost : `${fresh.length ? `${fresh.length} ${fresh.length > 1 ? 'nouveaux messages' : 'nouveau message'}` : 'rien de nouveau'}${board ? `. Au panneau : ${board.title}` : ''}`}` },
    materials: { label: 'Dépôt', n: toOrder.length || null, tone: 'rose', sub: bad('materials') ? lost : toOrder.length ? 'à commander' : 'rien à commander', aria: `Dépôt, matériel : ${bad('materials') ? lost : toOrder.length ? `${toOrder.length} à commander` : 'rien à commander'}${m.ordered.length ? `, ${m.ordered.length} en commande` : ''}` },
    tools: { label: 'Atelier', n: broken.length || null, tone: 'orange', sub: bad('tools') ? lost : broken.length ? 'à réparer' : tools.length ? `${plural(tools.length, 'outil')} · tout est là` : 'aucun outil',
      aria: `Atelier, outillage : ${bad('tools') ? lost : broken.length ? `${broken.length} à réparer` : 'tout est en état'}` },
    rewards: { ...(m.books ? { label: 'Trophées', sub: `${r ? r.trophies.length : 0} sur ${TROPHIES.length}` } : { label: `Trophées · ${r ? r.trophies.length : 0} sur ${TROPHIES.length}` }), aria: `Trophées : ${r ? r.trophies.length : 0} sur ${TROPHIES.length}` },
    team: manager ? { label: 'Équipe', n: m.members.length, tone: 'green', aria: `Équipe : ${plural(m.members.length, 'personne')}` } : null,
    contractors: m.van ? { label: 'Intervenants', aria: 'Intervenants et sous-traitants' } : null,
    accounting: m.books ? { label: 'Comptabilité', sub: 'tickets et factures', aria: 'Comptabilité : tes tickets et factures en photo' } : null,
    delivered: { label: 'Chantiers livrés', n: nDone || null, tone: 'green', sub: nDone ? '' : 'Ton premier chantier livré aura sa maison ici',
      aria: nDone ? `Chantiers livrés : ${nDone}, ${T.rue}${done[0] ? `. Dernier livré : ${done[0].name}` : ''}` : 'Chantiers livrés : aucun pour l\'instant. Ton premier chantier livré aura sa maison ici' },
    plate: nDone ? { label: T.rue, plate: true, to: 'delivered' } : null,
  };
  m.sites.forEach((p, i) => { b[`site:${p.id}`] = { label: vShort(p.name, i ? 13 : 17), sub: p.status === 'planifie' && !begun(p) ? 'planifié' : floorWords(p), aria: `Chantier ${p.name} : ${floorWords(p)}${begun(p) ? `, ${E.percentWords(roughly(p)).replace(/%$/, '% fait')}` : ''}` }; });
  return b;
}

// Les passages de la periode montree ; h.site : tous ceux d'un chantier, h.who : tous ceux d'une personne, en plus
const spanOf = h => { const t = todayISO(); return [h.from && h.from < addDays(t, -14) ? h.from : addDays(t, -14), h.to && h.to > addDays(t, 45) ? h.to : addDays(t, 45)]; };
const putPassages = (h, rows) => { h.passages = keepPassages(rows); h.plan = E.planRows(rows); };
const uniq = rows => [...new Map(rows.map(x => [x.id, x])).values()];
async function readPassages(h) {
  const [from, to] = spanOf(h), site = h.site, who = h.who, extra = (a, b) => askPlanning(from, to, a, b).then(x => x.error ? null : x.data || [], () => null);
  for (let tries = 0; ; tries++) {
    const at = writes, [rows, bySite, byWho] = await Promise.all([loadPlanning(from, to, () => h.at ? h.passages : null), site ? extra(site, null) : [], who ? extra(null, who) : []]);
    if (at !== writes && tries < 3) continue;                 // un geste est passe pendant la lecture
    const lost = !bySite || !byWho, far = lost && h.at ? h.passages.filter(p => p.days.length && !p.days.some(x => x.d >= from && x.d <= to)) : [];   // ce qu'on savait deja, hors de la periode
    if (lost) { if (h.at) fellBack++; else loadFailed.add('assignments'); }
    putPassages(h, uniq([...far, ...rows, ...(bySite || []), ...(byWho || [])]));
    if (site && bySite) h.sited = site;                       // tous les passages de ce chantier sont la, meme lointains
    return;
  }
}

// Les recompenses ne sont pas relues ici apres un geste : une fete ne coupe jamais une serie (voir settle)
async function readHome(h, force, withRewards = true) {
  const today = todayISO();
  await Promise.all([
    withRewards ? loadRewards(force && !!rewards).catch(() => null) : null, needProjects(force) ? loadProjects() : null,
    loadTable('todos', force), loadTable('materials', force), loadTable('tools', force), loadTable('announcements', force), h.village ? loadNotices() : null, loadTable('project_steps', force), loadTable('project_progress', force), loadMembers(force),
    canManage() ? loadTable('contractors', force) : null, canManage() && planCan('contractors') ? loadTable('project_contractors', force) : null,
    readPassages(h),
  ]);
  if (!force && h.plan.some(a => !state.projects.some(p => p.id === a.project_id))) await loadProjects();   // un chantier cree entre-temps
  adoptBell();
  h.at = Date.now();
}

// Le village. Rend { refresh, mark } : `refresh` ne refait que les morceaux qui ont change, `mark` entoure un batiment et y mene le personnage.
function paintVillage(box, h, onTap) {
  let svg, parts, lit = null, tagged = '';
  // ce qui est nouveau depuis la derniere visite se pose avec un petit mouvement (une seule fois)
  const first = homeModel(h), livKey = `gc.v.liv.${state.company?.id || ''}`, seen = lsGet(livKey), from = seen != null && Number(seen) < first.nDone ? Number(seen) : null;
  lsSet(livKey, String(first.nDone));
  const color = (m, id) => V_PAWN[Math.max(0, m.members.findIndex(x => x.id === id)) % V_PAWN.length];
  const draw = m => {
    const mySite = m.mine(m.today)[0]?.site, at = mySite && h.siteIds.includes(mySite.id) ? spot(m, `site:${mySite.id}`) : [196, 310];
    return villageSvg(villageLabels(m), { sites: m.sites, team: m.manager, van: m.van, lit: m.lit, at, trade: m.T, crates: { ordered: m.ordered.length, stock: m.stock.length },
      pawns: m.sites.map(p => m.placed(m.day).filter(a => a.project_id === p.id && a.user_id !== m.me).map(a => a.user_id ? color(m, a.user_id) : '#94a3b8')), tag: m.day === m.today ? '' : E.cap(E.dayShort(m.day, m.today)),
      liv: { count: m.nDone, names: m.done.map(p => p.name), from } });
  };
  const spot = (m, key) => key.startsWith('site:') ? (h.siteIds.indexOf(key.slice(5)) === 1 ? [353, 236] : [276, 232])
    : { todos: [195, 154], planning: [81, 238], projects: [276, 232], messages: [372, 52], materials: [46, 440], tools: [210, 440], rewards: m.books ? [226, 553] : [124, 84], team: [345, 440], contractors: [92, 312], accounting: [116, 84],
        delivered: [V_HX(Math.max(0, Math.min(m.nDone, V_CAP) - 1)) + 13.5, 551 + (m.books ? V_DY : 0)] }[key];
  const build = m => { const d = draw(m); parts = d.parts; box.innerHTML = `<div class="village${m.books ? " tall" : ""} -mx-5 md:mx-auto">${d.svg}</div>`; svg = $('svg', box); requestAnimationFrame(() => svg.isConnected && fitVillagePills(svg)); };
  const group = key => $$('[data-b][role]', svg).find(g => g.dataset.b === key) || (key?.startsWith('site:') ? $$('[data-b][role]', svg).find(g => g.dataset.b === 'projects') : null);
  box.hidden = false;
  build(first);
  const api = {
    refresh() {
      const m = homeModel(h), d = draw(m), keys = [...d.parts.keys()];
      if (keys.length !== parts.size || keys.some(k => !parts.has(k))) { build(m); return api.mark(tagged, false); }   // un batiment de plus ou de moins : on redessine
      const focused = document.activeElement?.closest?.('.village [data-b][role]')?.dataset.b;
      keys.filter(k => d.parts.get(k) !== parts.get(k)).forEach(k => {
        const g = $$('[data-part]', svg).find(x => x.dataset.part === k);
        g.innerHTML = d.parts.get(k);
        g.classList.remove('v-pulse'); void g.getBoundingClientRect(); g.classList.add('v-pulse');
      });
      parts = d.parts;
      if (focused && document.activeElement === document.body) group(focused)?.focus({ preventScroll: true });
      fitVillagePills(svg);
      api.mark(tagged, false);
    },
    mark(key, walk = true) {
      tagged = key;
      $$('[data-b].on', svg).forEach(g => g.classList.remove('on'));
      lit = key ? group(key) : null;
      lit?.classList.add('on');
      if (!walk || !key) return;
      const to = spot(homeModel(h), lit ? lit.dataset.b : key);
      if (to) $('.v-me', svg).style.transform = `translate(${to[0]}px,${to[1]}px)`;
    },
    // le batiment dont on parle reste visible entre l'en-tete et l'établi : la page defile juste assez
    reveal(top, bottom) {
      if (!lit) return;
      const a = lit.getBoundingClientRect(), b = a.bottom + 26, by = b > bottom ? Math.min(b - bottom, a.top - top) : a.top < top ? a.top - top : 0;
      if (Math.abs(by) > 2) window.scrollBy({ top: by, behavior: reduced() ? 'auto' : 'smooth' });
    },
    focus: key => group(key)?.focus({ preventScroll: true }),
  };
  box.addEventListener('click', e => { const g = e.target.closest('[data-b]'); if (g) onTap(g.dataset.b); });
  box.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-b]')) { e.preventDefault(); onTap(e.target.dataset.b, true); } });
  return api;
}

// Ouvre l'accueil : lit les donnees, pose le village (ou non) et l'établi
async function openHome(node, { village, force }) {
  const h = { passages: [], plan: [], day: null, siteIds: null, at: 0, changed: null, village };
  await readHome(h, force);
  const host = $('[data-bind="etabli"]', node), hintBox = $('[data-bind="home-hint"]', node), manager = canManage();
  const hint = () => { if (!village) return;
    const m = homeModel(h), n = bench.count(), off = E.offName(m.today), mine = m.own.length, lost = ['projects', 'todos', 'materials', 'assignments', 'announcements', 'members', 'project_progress'].some(m.bad);
    const line = lost ? "Je n'ai pas tout pu lire" : manager ? (off ? `C'est ${off}` : n ? `${plural(n, 'chose')} à régler` : 'Rien à régler') : mine ? `${plural(mine, 'tâche')} pour toi` : 'Rien de noté pour toi';
    hintBox.innerHTML = `<div class="text-xs text-slate-400 leading-tight truncate">${E.cap(E.fullDay(m.today))}</div><div class="font-bold text-slate-200 leading-tight mt-0.5" data-bind="to-see">${line}</div>`; };
  const api = {
    get at() { return h.at; }, busy: () => bench.busy(),
    patch() { v?.refresh(); hint(); h.changed?.(); },
    get plan() { return h.plan; }, get passages() { return h.passages; },
    async refresh() { await readHome(h, true, false); if (home !== api) return; api.patch(); bench.repaint(); settle(); },
    onChange(fn) { h.changed = fn; },
    close() { bench.close(); },
  };
  const v = village ? paintVillage($('[data-bind="village"]', node), h, (key, keys) => bench.tap(key, keys)) : null;
  const bench = openBench(host, h, v, { patch: () => api.patch(), refresh: () => readHome(h, true, false).then(() => api.patch()) });
  hint();
  if (justWrote) { justWrote = false; if (village) bench.tap('messages'); }
  return api;
}
// Le pouls : un chiffre que la base augmente a chaque changement de l'entreprise. S'il a bouge, un collegue (ou nous) a change quelque chose : on relit.
// Le chiffre est lu AVANT les donnees, et retenu seulement si tout a pu etre lu : un changement n'est jamais manque.
let pulse = null, behind = false, beating = false;
async function beat() {
  if (beating || document.visibilityState !== 'visible' || !state.company || !state.profile || state.profile.role === 'super_admin' || !allCalm()) return;
  const who = state.user?.id; beating = true;
  try {
    const { data, error } = await withTimeout(supa.from('company_pulse').select('n').eq('company_id', state.company.id).maybeSingle(), 8000);
    if (error || who !== state.user?.id) return;
    const n = Number(data?.n || 0); if (n === pulse || !allCalm()) return;
    if (!home) { behind = true; pulse = n; return; }     // les autres pages relisent a la prochaine ouverture
    const kept = fellBack; await home.refresh(); behind = true;
    if (who === state.user?.id && !loadFailed.size && kept === fellBack) pulse = n;
  } catch (e) { /* pas de reseau : au prochain battement */ } finally { beating = false; }
}
setInterval(beat, 20000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !state.profile) return;
  if (state.profile.role === 'super_admin') { if (state.page === 'dashboard' && Date.now() - adminAt > 30000 && !$('[data-modal]')) rereadPilotage().catch(() => {}); return; }
  if (home && Date.now() - home.at > 60000 && allCalm()) home.refresh().catch(() => {}); else beat();
});

// ============================================================
// L'ÉTABLI : une vraie chose à régler, sous le pouce
// ============================================================
// Toucher = une ligne modifiee dans la base ; le village ne change qu'une fois l'enregistrement confirme ;
// « Annuler » reste jusqu'au geste suivant et n'ecrase jamais ce qu'un collegue a change entre-temps.
const NET_ERROR = /failed to fetch|networkerror|load failed|fetch failed|network request failed|connection was lost|délai dépassé/i;
const isNetError = e => NET_ERROR.test(String(e?.message ?? e));
const ask = async query => { const { data, error } = await withTimeout(query, 8000); if (error) throw error; return data; };
const readRow = (table, id) => ask(supa.from(table).select('*').eq('id', id).maybeSingle());
const todoState = done => ({ done, done_at: done ? new Date().toISOString() : null, done_by: done ? state.user.id : null });
const putLocal = (rows, id, values) => { const r = (rows || []).find(x => x.id === id); if (r) Object.assign(r, values); };
const holds = (row, values) => !!row && Object.keys(values).every(k => (row[k] ?? null) === (values[k] ?? null));
// Change une ligne seulement si elle est encore comme on l'a vue : 'ok', 'same' (deja a cette valeur) ou 'moved' (un collegue est passe)
async function swapRow(table, id, from, to, extra = {}) {
  let q = supa.from(table).update({ ...to, ...extra }).eq('id', id);
  for (const k in from) q = from[k] == null ? q.is(k, null) : q.eq(k, from[k]);
  if ((await ask(q.select('id')))?.length) return 'ok';
  const row = await readRow(table, id);
  if (holds(row, to)) return 'same';
  if (holds(row, from)) throw new Error('permission denied');   // rien n'a bouge et rien n'est ecrit : la base refuse
  return 'moved';
}
// Le texte en cours d'ajout survit a un changement de page ; chaque ligne garde son numero, donc un renvoi ne cree jamais de doublon
let draftKeep = { who: null, text: '', ids: new Map() };
const unitFor = (n, u) => n < 2 && MAT_UNITS.includes(u) && /s$/.test(u) ? u.slice(0, -1) : u || '';
// « Plus tard » : la carte revient le lendemain. Garde sur l'appareil, rien en base.
const laterKey = () => `gc.v.later.${state.user.id}`;
function laterCards() { let all = {}; try { all = JSON.parse(lsGet(laterKey()) || '{}') || {}; } catch (e) {} const today = todayISO(); return Object.fromEntries(Object.entries(all).filter(([, d]) => d === today)); }
function setLater(key, on) { const all = laterCards(); if (on) all[key] = todayISO(); else delete all[key]; lsSet(laterKey(), JSON.stringify(all)); }

// `start` : ouvert sur une fiche precise, dans un panneau (page Chantiers) ; sinon la file du jour
function openBench(host, h, village, app, start = null) {
  const manager = canManage(), me = state.user.id, calm = start || { name: manager ? 'queue' : 'day' };
  const ui = { view: calm, back: [], done: 0, later: 0, bar: null, note: null, busy: false, until: 0, split: new Set(), rows: {}, ids: {}, open: null, full: null, slides: new Map(), sending: null, drag: null, owed: false, anchor: '', step: undefined, stepOf: '',
    get draft() { return draftKeep.who === me ? draftKeep.text : ''; }, set draft(text) { draftKeep = { who: me, text, ids: draftKeep.who === me ? draftKeep.ids : new Map() }; }, get fold() { return barMin(); }, still: false };
  let acts = [], painted = '', frame = 0, shown = false, slideTimer = 0;
  const bars = new Map();   // les curseurs affiches
  host.hidden = !manager && !village && !start;   // en presentation classique, le compagnon a deja « Ma journée »
  host.classList.toggle('flat', !village);

  const clock = () => new Date().getHours(), esc = escapeHtml;
  const proj = id => state.projects.find(p => p.id === id);
  const where = id => projectName(id) || 'Général';
  const model = () => homeModel(h);
  const facts = m => [{ todos: m.todos, materials: m.materials, messages: m.fresh, members: m.members, projects: state.projects, passages: m.passages, assignments: m.plan, failed: loadFailed, later: laterCards(), split: ui.split }, { today: m.today, hour: clock() }, state.profile.role];
  const queue = (m = model()) => E.buildQueue(...facts(m));
  // une relecture lancee par un geste : l'écran suit quand elle arrive
  const reread = () => { app.refresh().then(() => repaint()).catch(() => {}); };

  // ---------- petits morceaux d'ecran ----------
  const on = fn => acts.push(fn) - 1;
  const btn = (label, fn, { cls = 'et-btn', k = label, aria = '', more = '' } = {}) => `<button type="button" class="${cls}" data-et="${on(fn)}" data-k="${esc(k)}"${aria ? ` aria-label="${esc(aria)}"` : ''}${more}>${esc(label)}</button>`;
  const link = (label, href, blank) => `<a class="et-btn" href="${esc(href)}" data-k="${esc(label)}"${blank ? ' target="_blank" rel="noopener"' : ''}>${esc(label)}</a>`;
  // un seul champ photo, hors de ce qui est repeint : la photo arrive meme si l'accueil s'est relu pendant la prise de vue
  const pick = document.createElement('input');
  Object.assign(pick, { type: 'file', accept: 'image/*', className: 'sr-only', tabIndex: -1 }); pick.setAttribute('capture', 'environment'); pick.setAttribute('aria-hidden', 'true'); pick.dataset.photo = '';
  host.after(pick);
  const photoBtn = (p, many = false) => btn('Photo', () => { pick.dataset.photo = p.id; pick.value = ''; pick.click(); }, { k: many ? 'photo:' + p.id : 'photo', aria: many ? `Photo : ${p.name}` : '' });
  const line = (main, sub = '', right = '', key = '') => `<div class="et-line"${key ? ` data-line="${esc(key)}"` : ''}><div class="et-line-t"><b>${main}</b>${sub ? `<span>${sub}</span>` : ''}</div>${right ? `<div class="et-line-r">${right}</div>` : ''}</div>`;
  const para = t => `<p class="et-p">${t}</p>`;
  const none = t => `<p class="et-none">${t}</p>`;
  const oops = (what, k = what) => `<div class="et-oops" role="alert"><span>Je n'ai pas pu lire ${esc(TABLE_WORDS[what])}.</span>${btn('Réessayer', b => reload(b), { k: 'again:' + k })}</div>`;
  const rest = (n, word) => n > 0 ? none(`Et ${plural(n, word)}, dans la page complète.`) : '';
  // une ligne de liste et son geste ; une fois le geste fait, la ligne reste a sa place avec « Annuler »
  const undoLine = key => { const u = ui.rows[key]; return u ? btn('Annuler', b => undo(u, b), { cls: 'et-btn sm', k: 'undo:' + key, aria: `Annuler. ${u.text}` }) : ''; };

  // ---------- naviguer dans l'établi ----------
  const go = (view, push = true) => { flush(); ui.anchor = ''; if (push) ui.back.push(ui.view); ui.view = view; ui.rows = {}; ui.ids = {}; ui.open = null; ui.still = false; ui.nav = true; paint(true); };
  const back = () => { flush(); ui.anchor = ''; const v = ui.view;
    if (v.ask && !v.fresh) { v.ask = null; return paint(true); }   // « Changer », puis finalement non
    const step = v.name === 'plan' && v.trail.pop(); if (step) { if (step === 'site') v.site = null; else { v.who = []; v.many = false; } v.fresh = step === 'who'; ui.note = null; return paint(true); }
    const from = ui.view; ui.view = ui.back.pop() || calm; ui.rows = {}; ui.ids = {}; ui.open = null; paint(true); if (ui.view === calm && from.key) village?.focus(from.key); };
  const setFold = v => { setBarMin(v); paint(); if (v) scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' }); else follow(); };   // replié : tout le village, depuis le haut
  const sheetOf = key => key.startsWith('site:') ? { name: 'site', id: key.slice(5), key } : { name: key, key };
  // le batiment dont parle l'ecran en cours
  const target = () => { const v = ui.view; if (v.name === 'queue') return ui.card?.b || null; if (v.name === 'day') { const p = model().mine(todayISO())[0]?.site; return p ? `site:${p.id}` : null; }
    return v.key || (['works', 'where', 'steps', 'drop', 'sort'].includes(v.name) ? `site:${v.id}` : v.name === 'add' ? (v.project ? `site:${v.project}` : 'todos') : v.name === 'plan' && v.site ? `site:${v.site}` : ['visits', 'shift', 'close'].includes(v.name) ? `site:${v.id}` : PLANS.includes(v.name) ? 'planning' : v.name === 'give' ? 'todos' : null); };

  // ---------- un geste : ecrire, verifier, montrer ----------
  // `soft` : un curseur part tout seul, la saisie en cours n'est pas bloquee
  const wait = (b, word, soft = false) => { ui.busy = true; ui.note = null; writes++; host.setAttribute('aria-busy', 'true'); if (!soft) $$('textarea, select', host).forEach(x => { if (x.matches('select')) x.disabled = true; else x.readOnly = true; }); if (b) { b.textContent = word; b.classList.add('wait'); } };
  const free = () => { ui.busy = false; writes++; ui.until = performance.now() + 600; host.removeAttribute('aria-busy'); $$('textarea, select', host).forEach(x => { x.disabled = x.readOnly = false; }); };
  const locked = () => ui.busy || performance.now() < ui.until;
  const tell = text => { ui.say = text; };
  // g = { run, probe, apply, undo, revert, row, name, blind } — `blind` : apres une coupure, rien ne prouve que l'ecriture est de nous, donc pas d'« Annuler » ; run rend 'same' ou 'moved' si rien n'a ete ecrit, sinon le resultat ; probe dit si l'ecriture etait passee malgre la coupure
  async function gesture(b, g) {
    if (!g.slide && (ui.sending || ui.slides.size) && !(await flush())) return;   // un curseur attendait : il part d'abord, et s'il echoue c'est lui qu'on montre
    if (ui.busy || (!g.slide && locked())) return;
    const inQueue = !g.slide && (ui.view.name === 'queue' || !!g.queued), card = ui.card;
    wait(b, 'On enregistre…', g.slide);
    let res = null, note = null, stale = false, blind = false;
    try {
      res = await g.run();
      if (res === 'same' || res === 'moved') { note = { text: res === 'same' ? "C'était déjà fait." : "Ça vient de changer. Voici où ça en est." }; res = null; stale = true; }
    } catch (e) {
      if (!isNetError(e)) { note = { text: g.says?.(e) || friendly(e.message) }; stale = !!g.site; }   // refuse : l'ecran montrait peut-etre un avancement depasse
      else {
        let through; try { through = await g.probe(); } catch (x) { through = undefined; }   // la reponse s'est peut-etre perdue, pas l'ecriture
        if (through === 'moved') { note = { text: "Ça vient de changer. Voici où ça en est." }; stale = true; }
        else if (through) { res = through; blind = !!g.blind; }
        else note = { text: through === undefined ? g.lost || 'Pas de réseau. Réessaie quand ça capte.' : /délai/i.test(e.message) ? "Le réseau est lent. Je ne sais pas si c'est enregistré." : "Pas de réseau. Ce n'est pas enregistré.", retry: x => gesture(x, g) };
      }
    }
    free(); g.done?.(!!res, note);
    if (state.user?.id !== me) return;                                     // quelqu'un d'autre s'est connecte
    if (!host.isConnected) {                                              // l'ecran a change pendant l'envoi : on garde le resultat, et un echec se dit quand meme
      if (res) { const said = g.apply(res); if (!g.slide && said) notify(said, 'success'); settle(); app.gone?.(); } else notify(g.name ? `${note.text.replace(/\.$/, '')} : ${g.name}.` : note.text, 'error');
      return;
    }
    if (res) {
      ui.wrote = (ui.wrote || 0) + 1;
      const text = g.apply(res), u = { text, queued: inQueue, row: g.row, undo: g.undo && !blind && (() => g.undo(res)), revert: () => g.revert(res), show: g.show };
      ui.bar = u; if (g.row) ui.rows[g.row] = u; if (inQueue) ui.done++;
      tell(text + (g.also?.() || '')); settle();
      app.patch();
      if (g.after) return g.after();
    } else {
      ui.note = note; tell(note.text);
      if (stale) await app.refresh().catch(() => {});
    }
    if (g.slide && typing()) return drawBar();
    paint(!!res && card !== ui.card);
  }
  const typing = () => host.contains(document.activeElement) && document.activeElement.matches('input:not([type="range"]), textarea');
  async function undo(u, b) {
    if (ui.sending) { const last = u === ui.bar; if (!(await ui.sending)) return; if (last) u = ui.bar; }   // « Annuler » pendant l'envoi : c'est ce dernier reglage qu'on annule
    if (ui.slides.size) { clearTimeout(slideTimer); ui.slides.clear(); ui.anchor = ''; tell('Annulé.'); return paint(); }   // pas encore envoye : il suffit de l'oublier
    if (!u || locked()) return;
    wait(b, 'On annule…');
    try {
      let r;
      try { r = await u.undo(); } catch (e) { if (!isNetError(e)) throw e; r = await u.undo(); }   // la reponse s'est perdue ? refaire la meme annulation ne change rien de plus
      if (r === 'moved') { ui.note = { text: "Ça a changé entre-temps, rien n'a été annulé." }; await app.refresh().catch(() => {}); }
      else { const part = r !== 'ok' && r !== 'same'; ui.wrote = (ui.wrote || 0) + 1; u.revert(); ui.note = { text: part ? r : 'Annulé.' }; if (part) await app.refresh().catch(() => {}); if (u.queued && ui.done) ui.done--; if (u.later && ui.later) ui.later--; settle(); app.patch(); }
      if (ui.bar === u) ui.bar = null;
      Object.keys(ui.rows).forEach(k => { if (ui.rows[k] === u) delete ui.rows[k]; });
    } catch (e) {
      if (!host.isConnected) notify("Pas de réseau. Je ne sais pas si l'annulation est passée.", 'error');
      ui.note = isNetError(e) ? { text: "Pas de réseau. Je ne sais pas si l'annulation est passée.", retry: x => undo(u, x) } : { text: friendly(e.message) };
    }
    free(); if (state.user?.id !== me) return; tell(ui.note.text);
    if (host.isConnected) paint();
  }
  async function reload(b) { if (ui.busy) return; wait(b, 'Je relis…'); await app.refresh().catch(() => {}); free(); ui.until = 0; ui.ids = {}; if (host.isConnected) paint(true); }
  // mettre de cote, marquer lu : sur l'appareil seulement, donc immediat
  function local(text, apply, revert, later = false) {
    if (locked()) return;
    const inQueue = ui.view.name === 'queue';
    apply(); ui.until = performance.now() + 600; ui.note = null;
    ui.bar = { text, queued: inQueue && !later, later, undo: async () => 'ok', revert };
    if (inQueue) { if (later) ui.later++; else ui.done++; }
    tell(text); app.patch(); paint(inQueue);
  }
  const later = c => local('Mis de côté jusqu\'à demain', () => E.laterKeys(c).forEach(k => setLater(k, true)), () => E.laterKeys(c).forEach(k => setLater(k, false)), true);

  // ---------- les gestes ----------
  // l'avancement d'un chantier apres une ecriture ; s'il ne se relit pas, le geste reste valable et la lecture suivante remet tout d'aplomb
  const reading = async id => { if (!id) return null; try { return await readProgress(id); } catch (e) { reread(); return null; } };
  const landed = (id, got) => { if (got) putProgress(id, got); };
  // l'ecriture est passee mais pas la relecture : on part de ce que la base vient de repondre
  const reckon = async (site, out, change) => (await reading(site)) || { steps: change((cache.project_steps || []).filter(x => x.project_id === site).map(x => ({ ...x }))), row: out.total == null ? null : { project_id: site, percent: out.total, floor: out.floor } };
  const G = {
    todo: t => { const old = { done: t.done, done_at: t.done_at, done_by: t.done_by }, site = hasSteps(t.project_id) ? t.project_id : null; let after = null; return { row: `todo:${t.id}`, name: t.title,
      run: async () => { const r = await readRow('todos', t.id); if (!r) return 'moved'; if (r.done) return 'same'; await ask(supa.rpc('set_todo_done', { p_todo_id: t.id, p_done: true })); return { got: await reading(site) }; },
      probe: async () => { const r = await readRow('todos', t.id); return !!r?.done && r.done_by === me && { got: await reading(site) }; },
      apply: ({ got }) => floorAfter(t.project_id, () => { putLocal(cache.todos, t.id, todoState(true)); landed(site, got); if (ofContractor(t)) reread(); }) || `Fait : ${t.title}`,
      also: () => { const x = manager && t.step_id && projectSteps(t.project_id).find(y => y.id === t.step_id); return x?.ready && !laterCards()[`fin:${x.id}`] ? ` Tout est coché en ${x.name}. C'est fini ?` : ''; },
      undo: async () => { const r = await readRow('todos', t.id); if (!r || (r.done && r.done_by !== me)) return 'moved'; if (r.done) await ask(supa.rpc('set_todo_done', { p_todo_id: t.id, p_done: false })); after = await reading(site); return 'ok'; },
      revert: () => { putLocal(cache.todos, t.id, { ...old, done: false, done_at: null, done_by: null }); landed(site, after); if (ofContractor(t)) reread(); } }; },
    // un curseur : la valeur qu'on avait sous les yeux (`seen`) part avec la nouvelle, donc rien n'est ecrase si quelqu'un est passe entre-temps
    step: (site, id, name, value, seen) => { let keep = 0, at = null, after = null;
      const row = () => (cache.project_steps || []).find(x => x.project_id === site && (id ? x.id === id : x.whole));
      const send = (to, from, floor = null, date = null) => ask(supa.rpc('set_progress', { p_project: site, p_step: id, p_percent: to, p_seen: from, p_keep: floor, p_at: date }));
      const is = (got, v) => { const x = got.steps.find(y => id ? y.id === id : y.whole); return v == null ? !x : !!x && Math.abs(x.percent - v) < .01; };
      const put = (out, v) => list => v == null ? list.filter(x => !x.whole) : list.some(x => x.id === out.step) ? list.map(x => x.id === out.step ? { ...x, percent: v } : x) : [...list, { id: out.step, project_id: site, name, whole: true, weight: 2, position: 0, percent: v }];
      return { site, row: `step:${id || site}`, name: `${name}, ${where(site)}`,
        run: async () => { keep = floorOf(proj(site)); at = row()?.set_at || null; const out = await send(value, seen);
          if (out.moved) { const got = await readProgress(site); return is(got, value) ? { got } : 'moved'; }   // un renvoi dont la premiere fois etait passee
          at = out.was_at; return { got: await reckon(site, out, put(out, value)) }; },
        probe: async () => { const got = await readProgress(site); return is(got, value) && { got }; },
        apply: ({ got }) => floorAfter(site, () => landed(site, got)) || `${name} : ${value >= 100 ? "c'est fini" : E.percentWords(value)}.`,
        undo: async () => { const out = await send(seen, value, seen == null ? null : keep, at); if (out.moved) { after = await readProgress(site); return is(after, seen) ? 'ok' : 'moved'; } after = await reckon(site, out, put(out, seen)); return 'ok'; },
        revert: () => landed(site, after) }; },
    works: (site, list) => { let after = null, keep = 0; const names = list.map(x => x.name), ids = got => got.steps.filter(x => names.some(n => E.sameName(n, x.name))).map(x => x.id);
      return { site, name: names.length > 1 ? plural(names.length, 'partie') : names[0], says: e => /duplicate key/i.test(e.message) && 'Un de ces travaux est déjà sur ce chantier.',
        run: async () => { keep = floorOf(proj(site)); const made = await ask(supa.rpc('add_steps', { p_project: site, p_steps: list })); return { made, got: await readProgress(site).catch(() => null) }; },
        probe: async () => { const got = await readProgress(site); return ids(got).length === names.length && { made: ids(got), got }; },
        apply: ({ got }) => { const more = projectSteps(site).length > 0; if (got) landed(site, got); else reread(); const p = progressOf(proj(site)); return `${names.length > 1 ? `${names.length} parties ajoutées` : `Ajouté : ${names[0]}`}.${more && p.floor ? ' Les étages déjà posés restent.' : ''}`; },
        undo: async ({ made }) => { const out = await ask(supa.rpc('drop_steps', { p_project: site, p_steps: made, p_keep: keep })); after = await reckon(site, out, l => l.filter(x => !made.includes(x.id))); return 'ok'; },
        revert: ({ made }) => { (cache.todos || []).forEach(t => { if (made.includes(t.step_id)) t.step_id = null; }); landed(site, after); } }; },
    weight: (site, x, to) => { let after = null, keep = 0;
      const put = async (from, v, floor = null) => { const out = await ask(supa.rpc('set_step_weight', { p_step: x.id, p_weight: v, p_seen: from, p_keep: floor })); if (!out.moved) return { got: await reckon(site, out, l => l.map(y => y.id === x.id ? { ...y, weight: v } : y)) };
        return holds(await readRow('project_steps', x.id), { weight: v }) ? 'same' : 'moved'; };
      return { site, row: `weight:${x.id}`, name: x.name, blind: true,
        run: () => { keep = floorOf(proj(site)); return put(x.weight, to); }, probe: async () => holds(await readRow('project_steps', x.id), { weight: to }) && { got: await reading(site) },
        apply: ({ got }) => { landed(site, got); return `${x.name} : ${WEIGHTS[to].toLowerCase()}.`; }, undo: async () => { const r = await put(to, x.weight, keep); if (r === 'moved') return r; after = r.got || await reading(site); return 'ok'; }, revert: () => landed(site, after) }; },
    drop: (site, x) => ({ site, name: x.name, run: async () => ({ got: await reckon(site, await ask(supa.rpc('drop_steps', { p_project: site, p_steps: [x.id] })), l => l.filter(y => y.id !== x.id)) }),
      probe: async () => !(await readRow('project_steps', x.id)) && { got: await reading(site) },
      apply: ({ got }) => { (cache.todos || []).forEach(t => { if (t.step_id === x.id) t.step_id = null; }); if (got) landed(site, got); else cache.project_steps = (cache.project_steps || []).filter(y => y.id !== x.id);
        return `Retiré : ${x.name}.${projectSteps(site).length ? '' : ' On revient à un seul curseur pour tout le chantier.'}`; }, after: () => { ui.view = ui.back.pop() || calm; if (ui.view.name === 'steps' && !projectSteps(site).length) ui.view = ui.back.pop() || calm; paint(true); } }),
    // ranger des taches dans une partie : seulement celles qui sont encore sans nature
    sortIn: (ids, x) => { const set = (from, to, list) => { const q = supa.from('todos').update({ step_id: to }).in('id', list); return ask((from ? q.eq('step_id', from) : q.is('step_id', null)).select('id')); }; return { name: x.name, blind: true,
      run: async () => { const got = (await set(null, x.id, ids)).map(r => r.id); return got.length ? got : 'moved'; }, probe: async () => { const got = (await ask(supa.from('todos').select('*').in('id', ids))).filter(r => r.step_id === x.id).map(r => r.id); return got.length ? got : null; },
      apply: got => { got.forEach(id => putLocal(cache.todos, id, { step_id: x.id })); if (got.length < ids.length) reread(); return `${plural(got.length, 'tâche')} rangée${got.length > 1 ? 's' : ''} : ${x.name}`; },
      undo: async got => (await set(x.id, null, got)).length ? 'ok' : 'moved', revert: got => got.forEach(id => putLocal(cache.todos, id, { step_id: null })) }; },
    // Le statut change d'abord : la base refuse alors tout nouveau jour. Ensuite seulement on lit les jours encore prevus et on les retire ; refuse, le statut revient.
    // was : le statut d'avant, retenu a l'ouverture de la question
    finish: (p, was = p.status) => { const key = E.newId(), undoKey = E.newId(), cut = addDays(todayISO(), 1), plan = (k, items) => ask(supa.rpc('write_passages', { p_key: k, p_items: items })); let fresh = null, r = null;
      const reopen = () => swapRow('projects', p.id, { status: 'termine' }, { status: was });
      const run = async () => { const got = await swapRow('projects', p.id, { status: was }, { status: 'termine' }); if (got === 'moved') return got; let res = null;
        try { r ||= E.clearSite({ passages: await ask(askPlanning(cut, cut, p.id)), todos: await ask(supa.from('todos').select('*').eq('project_id', p.id)), site: p.id, from: cut }); if (r.items.length) res = await plan(key, r.items); } catch (e) { if (!isNetError(e)) await reopen(); throw e; }
        if (res && !res.ok) { await reopen(); return 'moved'; } fresh = res ? await freshPlan([]) : null; return { res }; };
      const land = () => { if (fresh) landPlan(fresh); else if (r?.items.length) reread(); };
      return { name: p.name, run, probe: run, lost: 'Pas de réseau. Le chantier est peut-être terminé, avec des jours encore au planning. Réessaie quand ça capte.',
        apply: ({ res }) => { land(); putLocal(state.projects, p.id, { status: 'termine', updated_at: new Date().toISOString() }); return `${p.name} est terminé.${res ? ` ${r.count > 1 ? `${r.count} jours retirés` : 'Un jour retiré'} du planning.` : ''}`; },
        undo: async ({ res }) => { const got = await reopen(); if (got === 'moved' || !res) return got; const back = await plan(undoKey, r.undo(res)); fresh = await freshPlan([]); return back.ok ? 'ok' : `${p.name} est rouvert, mais le planning a changé entre-temps : remets ses jours.`; },
        revert: () => { putLocal(state.projects, p.id, { status: was }); land(); },
        after: () => { ui.back = []; ui.view = { name: 'delivered', key: 'delivered' }; paint(true); } }; },
    // echeance ou personne : une seule colonne change, et seulement si elle est encore comme affichee
    todoSet: (t, col, value, text) => { const from = { [col]: t[col] ?? null }, to = { [col]: value }; return { row: `set:${t.id}`, name: t.title, blind: true,
      run: () => swapRow('todos', t.id, { ...from, done: false }, to), probe: async () => holds(await readRow('todos', t.id), to), apply: () => { putLocal(cache.todos, t.id, to); return text; },
      undo: () => swapRow('todos', t.id, to, from), revert: () => putLocal(cache.todos, t.id, from) }; },
    // un ou plusieurs articles passent d'un statut a l'autre ; la base rend ceux qu'elle a vraiment changes
    stock: (items, from, to, text) => { const ids = items.map(m => m.id); return { row: `mat:${ids[0]}`, name: items.length > 1 ? plural(items.length, 'article') : items[0].name, blind: true,
      run: async () => { const got = (await ask(supa.from('materials').update({ status: to }).in('id', ids).eq('status', from).select('id'))).map(x => x.id);
        if (got.length) return got;
        const now = await ask(supa.from('materials').select('*').in('id', ids)); if (now.length && now.every(x => x.status === from)) throw new Error('permission denied'); return now.length === ids.length && now.every(x => x.status === to) ? 'same' : 'moved'; },
      probe: async () => (await ask(supa.from('materials').select('*').in('id', ids))).filter(x => x.status === to).length === ids.length ? ids : null,
      apply: got => { const miss = ids.length - got.length; got.forEach(id => { putLocal(cache.materials, id, { status: to }); if (to === 'commande') setLater(`hold:got:${id}`, true); });   // commande a l'instant : « c'est arrivé ? » attend demain
        if (miss) reread();
        return miss ? `${plural(got.length, 'article')} ${E.cap(MAT_STATUS[to][0]).toLowerCase()}${got.length > 1 ? 's' : ''}, ${miss > 1 ? `${miss} l'étaient` : "1 l'était"} déjà.` : text; },
      undo: async got => { const n = (await ask(supa.from('materials').update({ status: from }).in('id', got).eq('status', to).select('id'))).length; if (n === got.length) return 'ok';
        const now = await ask(supa.from('materials').select('*').in('id', got)); return now.every(x => x.status === from) ? 'ok' : n ? "Annulé, sauf ce qui a changé entre-temps." : 'moved'; },
      revert: got => got.forEach(id => { putLocal(cache.materials, id, { status: from }); setLater(`hold:got:${id}`, false); }) }; },
    tool: t => { const old = t.status; return { row: `tool:${t.id}`, name: t.name, blind: true,
      run: () => swapRow('tools', t.id, { status: old }, { status: 'ok' }), probe: async () => holds(await readRow('tools', t.id), { status: 'ok' }), apply: () => { putLocal(cache.tools, t.id, { status: 'ok' }); return `${old === 'hs' ? 'Remis en service' : 'Réparé'} : ${t.name}`; },
      undo: () => swapRow('tools', t.id, { status: 'ok' }, { status: old }), revert: () => putLocal(cache.tools, t.id, { status: old }) }; },
    // tout changement du planning : un seul envoi, tout ou rien, numerote. Renvoye apres une coupure, il ne compte qu'une fois.
    // r : ce que rend un calcul d'etabli.js ({ items, undo, after }) ; text : ce qu'on a fait
    passages: (r, text, more = {}) => { const key = E.newId(), undoKey = E.newId(), sites = [...new Set(r.items.map(x => x.project_id || m0(x.id)?.project_id).filter(Boolean))]; let left = null;
      const send = async (k, items) => { const res = await ask(supa.rpc('write_passages', { p_key: k, p_items: items }));
        if (res.busy) { const days = res.busy.map(x => x.day).sort(); reach(days[0], days[days.length - 1]); return 'moved'; }   // pris un jour qu'on ne voyait pas : on le relit
        if (res.moved && sites[0] && res.moved.some(id => !m0(id))) h.site = sites[0];   // un vieux passage qu'on n'avait pas lu : la relecture le prend
        return res.moved ? 'moved' : { res, fresh: await freshPlan(res.steps?.length || items.some(x => x.unstep?.length) ? sites : []) }; };
      return { name: 'le planning', ...more, run: () => send(key, r.items), probe: () => send(key, r.items),
        apply: ({ res, fresh }) => { if (fresh) landPlan(fresh); else { putPassages(h, r.after.map(p => ({ ...p, rev: res.items.find(x => x.id === p.id)?.rev ?? p.rev }))); reread(); } return typeof text === 'function' ? text() : text; },
        undo: async ({ res }) => { const got = await send(undoKey, r.undo(res)); if (got === 'moved') return got; left = got.fresh; return 'ok'; },
        revert: () => { if (left) landPlan(left); else reread(); } }; },
    // « C'est fini ? » : la reponse du patron ou d'un chef
    review: (p, action, { open = null, last = false, rev = p.rev } = {}, text = '', more = {}) => { const key = E.newId(), undoKey = E.newId(), sites = hasSteps(p.project_id) ? [p.project_id] : []; let left = null;
      const send = async (k, seen, act) => { const res = await ask(supa.rpc('review_passage', { p_key: k, p_id: p.id, p_seen: seen, p_action: act, p_open: act === 'reprendre' ? open : null, p_last: act === 'ok' && last })); return res.moved || !res.ok ? 'moved' : { res, fresh: await freshPlan(sites) }; };
      return { name: whoName(p), ...more, run: () => send(key, rev, action), probe: () => send(key, rev, action),
        apply: got => { const up = floorAfter(p.project_id, () => { if (got.fresh) landPlan(got.fresh); else reread(); }); ui.review = got.res; return [text, up].filter(Boolean).join(' '); },
        undo: async ({ res }) => { const got = await send(undoKey, res.rev, 'annuler'); if (got === 'moved') return got; left = got.fresh; return 'ok'; },
        revert: () => { if (left) landPlan(left); else reread(); } }; },
    // un nouveau nom dans le carnet
    contractor: (row, then) => ({ name: row.name, run: async () => { await ask(supa.from('contractors').upsert([row], { onConflict: 'id', ignoreDuplicates: true }).select('id')); return 'ok'; }, probe: async () => !!(await readRow('contractors', row.id)),
      apply: () => { cache.contractors = [...(cache.contractors || []), row].sort((a, b) => a.name.localeCompare(b.name)); return `${row.name} est dans ton carnet.`; },
      undo: async () => { if (h.passages.some(p => p.contractor_id === row.id) || (await ask(supa.from('project_contractors').select('id').eq('contractor_id', row.id))).length) return 'moved'; await ask(supa.from('contractors').delete().eq('id', row.id)); return 'ok'; }, revert: () => { cache.contractors = (cache.contractors || []).filter(x => x.id !== row.id); }, after: then }),
    add: (titles, projectId, rest = [], step = '') => { const at = new Date().toISOString(), nth = {}, keep = draftKeep.ids;
      const idOf = title => { const k = `${projectId || ''}|${title}|${nth[title] = (nth[title] || 0) + 1}`; if (!keep.has(k)) keep.set(k, E.newId()); return keep.get(k); };
      const rows = titles.map(title => ({ id: idOf(title), company_id: state.company.id, project_id: projectId || null, title, category: projectId ? 'Chantier' : null, priority: 'normale', ...(step ? { step_id: step } : {}) })), ids = rows.map(r => r.id);
      let last = '';
      const there = async () => { const got = await ask(supa.from('todos').select('*').in('id', ids)); last = got.map(r => r.updated_at || '').sort().pop() || ''; return got.length ? got.map(r => r.id) : null; };
      return { name: titles.length > 1 ? plural(titles.length, 'tâche') : titles[0],
        run: async () => { await ask(supa.from('todos').upsert(rows, { onConflict: 'id', ignoreDuplicates: true }).select('id')); return (await there()) || 'moved'; }, probe: there,
        apply: got => { draftKeep = { who: me, text: rest.join('\n'), ids: new Map() };
          cache.todos = [...rows.filter(r => got.includes(r.id)).map(r => ({ details: null, due_date: null, assigned_to: null, done: false, done_at: null, done_by: null, created_by: me, created_at: at, ...r })), ...(cache.todos || []).filter(t => !got.includes(t.id))];
          return `${plural(got.length, 'tâche')} ajoutée${got.length > 1 ? 's' : ''} : ${where(projectId)}`; },
        // ce qu'un collegue a complete ou coche depuis l'ajout n'est pas efface
        undo: async got => { const n = (await ask(supa.from('todos').delete().in('id', got).eq('done', false).lte('updated_at', last).select('id'))).length; if (n === got.length) return 'ok';
          const left = await ask(supa.from('todos').select('*').in('id', got)); if (left.length) reread(); return !left.length ? 'ok' : n ? 'Annulé, sauf ce qui a changé entre-temps.' : 'moved'; },
        revert: got => { cache.todos = (cache.todos || []).filter(t => !got.includes(t.id)); }, after: () => rest.length ? paint(true) : back() }; },
  };
  // relire ce qu'un changement du planning a pu toucher : les passages, les taches, les lignes de prix, l'avancement
  const m0 = id => h.passages.find(p => p.id === id);
  async function freshPlan(sites) { try {
    const site = h.site, [from, to] = spanOf(h), van = manager && planCan('contractors'), [rows, todos, lines, got, ...more] = await Promise.all([ask(askPlanning(from, to)), ask(supa.from('todos').select('*').order('created_at', { ascending: false })), van ? ask(supa.from('project_contractors').select('*').order('created_at', { ascending: true })) : null,
      Promise.all(sites.map(id => readProgress(id).then(x => [id, x]))), ...[h.site && [h.site, null], h.who && [null, h.who]].filter(Boolean).map(([a, b]) => ask(askPlanning(from, to, a, b)))]);
    return { rows: uniq([...rows, ...more.flat()]), todos, lines, got, site }; } catch (e) { return null; } }
  function landPlan(f) { putPassages(h, f.rows); if (f.site) h.sited = f.site; cache.todos = f.todos; if (f.lines) cache.project_contractors = f.lines; f.got.forEach(([id, x]) => putProgress(id, x)); }
  // La lecture d'office s'arrete a 45 jours. Avant de dire « personne », ou de terminer un chantier, on lit tous ses passages.
  const readSite = async id => { h.site = id; h.sited = null; h.missed = null; try { await readPassages(h); } catch (e) { /* dit plus bas */ } if (h.sited !== id) h.missed = id; return h.sited === id; };
  const siteRead = id => { if (!manager || h.sited === id) return true; if (h.missed !== id && h.asked !== id) { h.asked = id; readSite(id).then(() => { if (h.asked === id) h.asked = null; repaint(); }); } return false; };
  const siteWait = id => siteRead(id) ? '' : h.missed === id ? `<div class="et-oops" role="alert"><span>Je n'ai pas pu lire tout le planning de ce chantier.</span>${btn('Réessayer', () => { h.missed = null; paint(); }, { k: 'again:site' })}</div>` : none('Je lis la suite du planning…');
  // montrer des jours qu'on n'a pas encore lus
  function reach(from, to = from) { const [a, b] = spanOf(h); if (from >= a && to <= b) return false; if (from < a) h.from = addDays(from, -7); if (to > b) h.to = addDays(to, 21); return true; }
  const submitAdd = (b, v) => { const all = E.splitTasks(ui.draft); if (all.length) gesture(b, G.add(all.slice(0, E.BATCH), v.project, all.slice(E.BATCH), stepFor(v))); };

  // ---------- les curseurs ----------
  // Le chiffre change tout de suite ; l'envoi part une seconde apres le dernier appui, ou des qu'on quitte la fiche.
  const WEIGHTS = { 1: 'Petit', 2: 'Moyen', 4: 'Gros' };
  const lastStep = id => `gc.v.step.${id}`;
  // la nature proposee pour une nouvelle tache : la derniere utilisee ici, sinon la premiere partie pas finie
  function stepFor(v) { const list = v.project ? projectSteps(v.project) : []; if (v.step !== undefined && (!v.step || list.some(x => x.id === v.step))) return v.step; const last = lsGet(lastStep(v.project));
    return last === '-' ? '' : (list.find(x => x.id === last) || list.find(x => x.percent < 100) || { id: '' }).id; }
  // `seen` : le chiffre affiche au premier appui. Il ne change qu'apres un envoi reussi, meme si une relecture passe entre-temps.
  function slideTo(key, value) {
    const x = bars.get(key), now = ui.slides.get(key); if (!x) return;
    if (value === (now || x).value) return drawSlide(key);
    ui.slides.set(key, { ...x, seen: now ? now.seen : x.seen, value }); ui.anchor = key; drawSlide(key); arm();
  }
  const arm = (ms = 1000) => { clearTimeout(slideTimer); slideTimer = setTimeout(() => flush(), ms); };
  // rend faux si un reglage n'est pas passe
  function flush() {
    clearTimeout(slideTimer);
    if (ui.sending) return ui.sending;
    if (!ui.slides.size || state.user?.id !== me) { ui.slides.clear(); return Promise.resolve(true); }
    if (ui.busy || ui.drag) { arm(250); return Promise.resolve(true); }
    return ui.sending = (async () => {
      for (const [key, x] of [...ui.slides]) {
        if (x.value === x.seen) { ui.slides.delete(key); continue; }   // revenu a la valeur de depart : rien a envoyer
        const sent = x.value; let ok = false;
        await gesture(null, { ...G.step(x.site, x.id, x.name, sent, x.seen), slide: true, done: (good, note) => {
          const now = ui.slides.get(key); ui.until = 0; ok = good;
          if (good) { if (now && now.value !== sent) now.seen = sent; else ui.slides.delete(key); return; }
          const left = new Map(ui.slides); if (!now) left.set(key, x);
          if (note?.retry) { ui.slides.clear(); note.retry = () => { left.forEach((v, k) => ui.slides.set(k, v)); flush(); }; }   // « Réessayer » renvoie la derniere valeur choisie, et les curseurs qui attendaient
          else ui.slides.delete(key); } });
        if (!ok) return false;
      }
      return true;
    })().finally(() => { ui.sending = null; if (ui.slides.size) arm(400); else repaint(); });
  }
  const slideEl = key => $$('[data-sl]', host).find(x => x.dataset.sl === key);
  function drawSlide(key) {
    const el = slideEl(key), x = ui.slides.get(key) || bars.get(key); if (!el || !x) return;
    const words = E.percentWords(x.value), range = $('input', el); $('output', el).textContent = words; range.value = x.value;
    range.style.setProperty('--v', `${x.value}%`); range.setAttribute('aria-valuetext', words);
  }
  // id vide = « Tout le chantier »
  function slider(p, step) {
    const key = step?.id || `tout:${p.id}`, name = step?.name || 'Tout le chantier', own = step ? null : (cache.project_steps || []).find(x => x.project_id === p.id && x.whole), saved = step ? step.percent : own ? Number(own.percent) : roughly(p);
    bars.set(key, { site: p.id, id: step?.id || null, name, value: saved, seen: step || own ? saved : null });
    const v = (ui.slides.get(key) || bars.get(key)).value, pm = (dir, sign, word) => `<button type="button" class="et-btn et-pm" data-by="${dir}" data-k="sl${sign}:${esc(key)}" aria-label="${esc(name)} : 10 de ${word}">${sign}</button>`;
    return `<div class="et-sl" data-sl="${esc(key)}">${pm(-1, '−', 'moins')}<div class="et-sl-m"><output>${E.percentWords(v)}</output><input type="range" min="0" max="100" step="any" value="${v}" data-k="sl:${esc(key)}" aria-label="Avancement : ${esc(name)}" aria-valuetext="${E.percentWords(v)}" style="--v:${v}%"></div>${pm(1, '+', 'plus')}</div>`;
  }
  const meter = v => `<i class="et-meter" style="--v:${v <= 0 ? 0 : Math.max(4, Math.min(100, v))}%" aria-hidden="true"></i>`;
  const doneBtn = (p, step, label = "C'est fini", cls = 'et-btn go wide', k = 'fin:' + (step?.id || p.id)) => btn(label, b => { const key = step?.id || `tout:${p.id}`, x = bars.get(key), now = ui.slides.get(key); if (ui.sending) return slideTo(key, 100);   // un reglage part : celui-ci le suit
    ui.slides.delete(key); ui.anchor = ''; gesture(b, G.step(p.id, step?.id || null, step?.name || 'Tout le chantier', 100, now ? now.seen : x.seen)); }, { cls, k, aria: `${label} : ${step?.name || p.name}` });
  const seg = (label, options, now, pick, k) => `<div class="et-seg" role="group" aria-label="${esc(label)}">${options.map(([v, word]) => `<button type="button" aria-pressed="${v === now}" data-et="${on(b => pick(b, v))}" data-k="${esc(k)}:${v}">${esc(word)}</button>`).join('')}</div>`;
  // une partie : une ligne, qui s'ouvre sur place avec son curseur et ses taches
  function stepLine(p, x, m, own) {
    const opened = ui.step === x.id, mine = own.filter(t => t.step_id === x.id), ask = x.ready && !laterCards()[`fin:${x.id}`];
    return `<div class="et-line et-part${x.percent >= 100 ? ' full' : ''}" data-line="part:${esc(x.id)}"><button type="button" class="et-line-t" data-et="${on(() => { flush(); ui.anchor = ''; ui.step = opened ? null : x.id; paint(); })}" data-k="part:${esc(x.id)}" aria-expanded="${opened}"><b>${esc(x.name)}</b><span>${esc(opened && manager ? (x.left ? `${plural(x.left, 'tâche')} à faire` : x.count ? 'tout est coché' : 'aucune tâche notée') : E.stepWords(x))}</span>${opened && manager ? '' : meter(x.percent)}</button>
      ${opened ? `<div class="et-part-x">${manager ? slider(p, x) + (x.percent < 100 ? doneBtn(p, x) : '') : ''}
        ${todoLines('part:' + x.id, mine, m, 15, false)}${manager && ask ? `<div class="et-ask"><b>Tout est coché en ${esc(x.name)}. C'est fini\u00a0?</b><div class="et-pair">${doneBtn(p, x, "Oui, c'est fini", 'et-btn go', 'oui:' + x.id)}${btn('Pas encore', () => { setLater(`fin:${x.id}`, true); app.patch(); paint(); }, { k: 'pas:' + x.id })}</div></div>` : ''}${!mine.length && !manager ? none('Rien à cocher ici.') : ''}${manager ? btn('+ Ajouter des tâches', () => go({ name: 'add', project: p.id, step: x.id }), { k: 'add:' + x.id }) : ''}</div>` : ''}</div>`;
  }
  // l'avancement dans la fiche d'un chantier, puis les taches
  function siteWork(p, m, own) {
    if (m.bad('project_steps') || m.bad('project_progress')) return oops(m.bad('project_steps') ? 'project_steps' : 'project_progress') + (m.bad('todos') ? oops('todos') : todoLines('site', own, m, 15, false)) + addBtn(p.id);
    if (ui.stepOf !== p.id) { ui.stepOf = p.id; ui.step = (p.steps.find(x => x.ready) || p.steps.find(x => x.percent > 0 && x.percent < 100) || {}).id; }
    const loose = own.filter(t => !p.steps.some(x => x.id === t.step_id)), all = p.percent >= 100, tasks = m.bad('todos') ? oops('todos') : todoLines('site', loose, m, 15, false);
    const finish = all && manager ? btn('Passer le chantier en Terminé', b => finishSite(b, p), { cls: 'et-btn go wide', k: 'finish' }) : '';
    if (p.steps.length) return finish + p.steps.map(x => stepLine(p, x, m, own)).join('')
      + (loose.length || ui.ids.site?.length ? `<h3 class="et-h3">Sans nature</h3>${loose.length ? none('Ces tâches ne font pas monter la maison.') : ''}${tasks}` + (manager && loose.length ? btn(loose.length > 1 ? 'Les ranger' : 'La ranger', () => go({ name: 'sort', id: p.id, n: 0, pick: new Set() }), { k: 'sort' }) : '') : '')
      + (manager ? `<div class="et-tools">${addBtn(p.id)}${btn('Modifier les travaux', () => go({ name: 'steps', id: p.id }), { k: 'steps' })}</div>` : '') + para("<small>Estimation à l'œil. Ne sert pas pour une facture.</small>");
    return (manager ? `<div class="et-part-x solo"><h3 class="et-h3">Tout le chantier</h3>${slider(p, null)}${all ? finish : doneBtn(p, null)}</div>` : '') + tasks + addBtn(p.id)
      + (manager ? btn('Ranger par nature de travaux', () => go({ name: 'works', id: p.id, pick: new Map(), text: '' }), { k: 'works' }) + none('Démolition, cloisons, peinture… Tu sais où en est chaque partie.') + para("<small>Estimation à l'œil. Ne sert pas pour une facture.</small>") : '');
  }
  // revenir a la fiche du chantier, d'ou qu'on soit dans ses reglages
  const toSite = id => { while (ui.view.name !== 'site' && ui.back.length) ui.view = ui.back.pop(); if (ui.view.name !== 'site') ui.view = { name: 'site', id, key: `site:${id}` }; ui.ids = {}; ui.rows = {}; };
  const looseOf = (m, id) => m.open.filter(t => t.project_id === id && !projectSteps(id).some(x => x.id === t.step_id));
  const saveWorks = (b, v) => gesture(b, { ...G.works(v.id, [...v.pick].map(([name, weight]) => ({ name, weight, percent: v.at?.[name] || 0 }))), after: () => { toSite(v.id); ui.stepOf = ''; if (looseOf(model(), v.id).length) go({ name: 'sort', id: v.id, n: 0, pick: new Set(), fresh: true }); else paint(true); } });
  const full = () => { const text = `${E.MAX_STEPS} travaux au plus par chantier.`; ui.note = { text }; tell(text); };
  const pickWork = (v, name, weight) => { if (v.pick.has(name)) return true; if (v.pick.size + projectSteps(v.id).length >= E.MAX_STEPS) { full(); return false; } v.pick.set(name, weight); return true; };
  // le nom ecrit a la main ; rend faux s'il n'est pas pris, et dit pourquoi
  const typed = v => { const name = (v.text || '').trim().replace(/\s+/g, ' ').slice(0, 60); ui.note = null; if (!name) return true; const twin = projectSteps(v.id).find(x => E.sameName(x.name, name));
    if (twin) { ui.note = { text: `${twin.name} est déjà sur ce chantier.` }; tell(ui.note.text); return false; }
    if ([...v.pick.keys()].some(n => E.sameName(n, name)) || pickWork(v, E.cap(name), 2)) { v.text = ''; return true; } return false; };

  // ---------- les mots ----------
  const needs = (d, t) => d < t ? `Il le fallait le ${E.dayMonth(d, t)}.` : `Il le faut ${E.dayWord(d, t)}.`;
  const qty = x => Number(x.quantity) > 0 ? `\u00a0· ${Number(x.quantity).toLocaleString('fr-FR')}\u00a0${unitFor(Number(x.quantity), x.unit)}`.trimEnd() : '';
  const nextDay = t => E.nextWorkday(t), dayLabel = (d, t) => E.cap(E.dayShort(d, t));
  const whenDue = (t, today) => !t.due_date ? '' : t.due_date < today ? `en retard depuis le ${E.dayMonth(t.due_date, today)}` : t.due_date === today ? "pour aujourd'hui" : `pour ${E.dayWord(t.due_date, today)}`;
  const given = t => ofContractor(t) ? whoName(seenPassages.get(t.passage_id) || {}) : t.assigned_to && !(t.assigned_to === me && !manager) ? (t.assigned_to === me ? 'confiée à toi' : `confiée à ${firstName(t.assigned_to)}`) : '';
  const shiftTodo = t => { const d = nextDay(todayISO()); return G.todoSet(t, 'due_date', d, `Décalé à ${E.dayShort(d, todayISO())} : ${t.title}`); };
  const gotAt = (m, site) => G.stock([m], 'commande', site ? 'livre' : 'en_stock', site ? `Livré sur ${where(m.project_id)} : ${m.name}` : `Reçu au dépôt : ${m.name}`);
  // un fait, jamais un compliment
  function fact(m) {
    const d = nextDay(m.today), team = m.placed(d);
    if (team.length) return `${dayLabel(d, m.today)} : ${plural(team.length, 'personne')} sur ${plural(new Set(team.map(a => a.project_id)).size, 'chantier')}.`;
    const p = m.active.find(x => x.total && x.done < x.total); return p ? `${p.name} : ${goalOf(p).replace(/^./, c => c.toLowerCase())}` : '';
  }

  // ---------- les cartes de la file ----------
  const PLACES = { planning: 'Planning', materials: 'Dépôt', todos: 'Bureau', messages: 'Messages', projects: 'Chantiers' };
  function card(c, m) {
    const t = m.today, put = { label: 'Plus tard', run: () => later(c) };
    if (c.kind === 'start-project') return { title: 'On pose ton premier chantier ?', detail: 'Un nom suffit pour commencer.', main: ['Créer un chantier', () => openProjectModal()], more: [] };
    if (c.kind === 'start-tasks') return { title: `Qu'est-ce qu'il y a à faire sur ${where(c.project)} ?`, detail: 'Écris ou dicte plusieurs tâches d\'un coup.', main: ['Ajouter des tâches', () => go({ name: 'add', project: c.project })], more: [put] };
    if (c.kind === 'error') return { title: `Je n'ai pas pu lire ${TABLE_WORDS[c.table]}.`, detail: 'Vérifie ton réseau, puis réessaie.', main: ['Réessayer', b => reload(b)], more: [] };
    if (c.kind === 'team') {
      const p = c.plan, names = p.missing.map(firstName), word = E.dayWord(p.target, t), solo = p.missing.length === 1 && p.missing[0] === me, src = p.source && E.dayShort(p.source, t), one = new Set(p.rows.map(r => r.project_id)).size === 1;
      const why = x => ({ over: 'son chantier est fini', late: `son chantier devait finir le ${E.dayMonth(x.end || t, t)}`, early: "son chantier n'a pas commencé", nothing: 'rien à recopier' })[x.why], left = p.skipped.filter(x => p.rows.length || x.why !== 'nothing').map(x => `${firstName(x.id)} : ${why(x)}.`).join(' ');
      const choose = { label: 'Choisir', run: () => go({ name: 'planning', key: 'planning', day: p.target }) };
      const copied = new Set(p.rows.map(x => x.user_id)).size, copy = b => gesture(b, G.passages(E.place({ passages: m.passages, todos: m.todos, rows: p.rows.map(x => ({ ...x, d: p.target })), mode: 'keep' }), `${solo ? `Tu es sur ${E.list([...new Set(p.rows.map(x => where(x.project_id)))])}` : `${plural(copied, 'personne')} placée${copied > 1 ? 's' : ''}`} ${word}.${left ? ' ' + left : ''}`, { show: p.target }));
      return { title: solo ? `${E.cap(word)}, tu es où ?` : `${plural(names.length, 'personne')} sans chantier ${word}`, detail: solo ? (p.rows.length ? '' : 'Choisis ton chantier.') : `${E.list(names)}.${left ? ' ' + left : ''}`,
        main: p.rows.length ? [`Comme ${src}${solo || one ? ` : ${where(p.rows[0].project_id)}` : ''}`, copy] : ['Choisir', choose.run], more: p.rows.length ? [choose, put] : [put] };
    }
    if (c.kind === 'passage') return { ...askDone(m.passages.find(x => x.id === c.id), m), link: put };
    if (c.kind === 'order') {
      const items = c.items.map(id => m.materials.find(x => x.id === id)), a = items[0], see = { label: 'Voir le dépôt', run: () => go(sheetOf('materials')) };
      if (items.length > 1) return { title: `${items.length} articles à commander chez ${a.supplier.trim()}`, detail: `${E.list(items.map(x => x.name))}. ${needs(a.needed_by, t).replace('Il le', 'Le premier')}`.replace('Le premier faut', 'Il faut le premier').replace('Le premier fallait', 'Il fallait le premier'),
        main: ['Tout est commandé', b => gesture(b, G.stock(items, 'a_commander', 'commande', `${items.length} articles commandés`))], more: [{ label: 'Un par un', run: () => { ui.split.add(c.shop); paint(true); } }, put] };
      return { title: `À commander : ${a.name}${qty(a)}`, detail: [a.project_id ? `Pour ${where(a.project_id)}.` : '', needs(a.needed_by, t), a.supplier ? `Chez ${a.supplier.trim()}.` : ''].filter(Boolean).join(' '),
        main: ["C'est commandé", b => gesture(b, G.stock([a], 'a_commander', 'commande', `Commandé : ${a.name}`))], more: [put, see] };
    }
    if (c.kind === 'got') {
      const a = m.materials.find(x => x.id === c.items[0]), since = a.needed_by === t ? "Attendu aujourd'hui" : `Attendu depuis le ${E.dayMonth(a.needed_by, t)}`;
      return { title: `${a.name} : c'est arrivé ?`, detail: `${since}${a.project_id ? ` pour ${where(a.project_id)}` : ''}.`, main: ['Au dépôt', b => gesture(b, gotAt(a, false))],
        more: [...(a.project_id ? [{ label: 'Sur le chantier', run: b => gesture(b, gotAt(a, true)) }] : []), { ...put, label: 'Pas encore' }] };
    }
    if (c.kind === 'todo') {
      const x = m.todos.find(y => y.id === c.id), d = nextDay(t), old = x.due_date <= addDays(t, -7), move = { label: dayLabel(d, t), run: b => gesture(b, shiftTodo(x)), aria: `Décaler à ${E.dayShort(d, t)}` }, give = { label: "Qui s'en occupe\u00a0?", run: () => go({ name: 'give', id: x.id }) };
      return { title: x.title, detail: [where(x.project_id), whenDue(x, t), given(x)].filter(Boolean).join(' · '), main: ["C'est fait", b => gesture(b, G.todo(x))], more: x.passage_id ? [seeBtn(x)] : old ? [give, move] : [move, give], link: put };
    }
    const x = m.msgs.find(y => y.id === c.id), long = x.content.length > 130 || x.content.split('\n').length > 3;
    return { title: x.title, detail: [x.gc ? 'Message de GestChantier.' : x.author_id && x.author_id !== m.me ? `De ${firstName(x.author_id)}.` : '', x.content].filter(Boolean).join(' '), lines: ui.full === x.id ? 0 : 3, main: ["J'ai lu", () => local(`Lu : ${x.title}`, () => markRead(x.id, true), () => markRead(x.id, false))],
      more: [...(long && ui.full !== x.id ? [{ label: 'Lire en entier', run: () => { ui.full = x.id; paint(); } }] : []), put] };
  }

  // ---------- les fiches ----------
  // Les lignes affichees a l'ouverture ne bougent plus : une ligne faite reste a sa place jusqu'a la fermeture
  const keep = (name, rows) => { const ids = ui.ids[name] ||= []; rows.forEach(r => ids.includes(r.id) || ids.push(r.id)); return ids; };   // ce qui arrive ensuite se met au bout
  function todoLine(x, today, place = true) {
    const key = `todo:${x.id}`, set = `set:${x.id}`, opened = manager && !x.done && ui.open === x.id, d = nextDay(today), sub = [(typeof place === 'function' ? place(x) : place) ? where(x.project_id) : '', whenDue(x, today), given(x)].filter(Boolean).join(' · ');
    const text = `<b>${esc(x.title)}</b>${sub ? `<span${x.due_date && x.due_date < today && !x.done ? ' class="late"' : ''}>${esc(sub)}</span>` : ''}`;
    return `<div class="et-line${x.done ? ' off' : ''}" data-line="${esc(key)}">${manager && !x.done ? `<button type="button" class="et-line-t" data-et="${on(() => { ui.open = opened ? null : x.id; paint(); })}" data-k="open:${esc(x.id)}" aria-expanded="${opened}">${text}</button>` : `<div class="et-line-t">${text}</div>`}
      <div class="et-line-r">${x.done ? undoLine(key) || vTag('Fait', 'green') : btn("C'est fait", b => gesture(b, G.todo(x)), { cls: 'et-btn sm go', k: key, aria: `C'est fait : ${x.title}` })}</div>
      ${opened ? `<div class="et-line-x">${ui.view.name === 'passage' && x.passage_id === ui.view.id ? btn('Retirer du passage', b => gesture(b, { ...G.passages(E.change({ ...world(), p: m0(x.passage_id), want: { free: [x.id] } }), `Retirée du passage : ${x.title}`), row: null }), { k: 'free:' + x.id }) : x.passage_id ? btn('Voir le passage', () => see(x.passage_id, x.project_id), { k: 'see:' + x.id }) : btn(dayLabel(d, today), b => gesture(b, shiftTodo(x)), { k: 'shift:' + x.id, aria: `Décaler à ${E.dayShort(d, today)}` }) + btn("Qui s'en occupe\u00a0?", () => go({ name: 'give', id: x.id }), { k: 'give:' + x.id })}${undoLine(set)}</div>` : ''}</div>`;
  }
  // une ligne reste tant qu'elle est a faire ici, ou qu'on vient d'y toucher ; la limite compte ce qui reste a faire
  const todoLines = (name, rows, m, max, place) => { let n = 0;
    const list = keep(name, rows).map(id => m.todos.find(x => x.id === id)).filter(x => x && (rows.includes(x) || ui.rows[`todo:${x.id}`] || ui.rows[`set:${x.id}`])).filter(x => x.done || ++n <= max);
    return list.map(x => todoLine(x, m.today, place)).join('') + rest(n - max, 'autre'); };
  function matLine(a, m) {
    const key = `mat:${a.id}`, opened = ui.open === a.id, sub = [qty(a).slice(3), a.project_id ? where(a.project_id) : '', a.needed_by ? `pour le ${E.dayMonth(a.needed_by, m.today)}` : '', a.supplier || ''].filter(Boolean).join(' · '), tag = vTag(...[esc(MAT_STATUS[a.status][0]), { a_commander: 'rose', commande: 'amber', en_stock: 'green', livre: 'green' }[a.status]]);
    const right = !manager ? tag : ui.rows[key] && !opened ? undoLine(key) : a.status === 'a_commander' ? btn("C'est commandé", b => gesture(b, G.stock([a], 'a_commander', 'commande', `Commandé : ${a.name}`)), { cls: 'et-btn sm go', k: key, aria: `C'est commandé : ${a.name}` })
      : a.status === 'commande' ? btn("C'est arrivé", b => { if (!a.project_id) return gesture(b, gotAt(a, false)); ui.open = opened ? null : a.id; paint(); }, { cls: 'et-btn sm go', k: key, aria: `C'est arrivé : ${a.name}`, more: a.project_id ? ` aria-expanded="${opened}"` : '' }) : tag;
    return `<div class="et-line" data-line="${esc(key)}"><div class="et-line-t"><b>${esc(a.name)}</b><span>${esc([MAT_STATUS[a.status][0].toLowerCase(), sub].filter(Boolean).join(' · '))}</span></div><div class="et-line-r">${right}</div>
      ${opened && a.status === 'commande' ? `<div class="et-line-x">${btn('Au dépôt', b => gesture(b, gotAt(a, false)), { k: 'depot:' + a.id })}${btn('Sur le chantier', b => gesture(b, gotAt(a, true)), { k: 'site:' + a.id })}</div>` : ''}</div>`;
  }
  const msgLine = (x, m) => line(esc(x.title), `<small class="et-by">${esc(`${x.gc ? 'GestChantier' : x.author_id === m.me ? 'Toi' : memberName(x.author_id) || 'Équipe'} · ${fmtAgo(x.created_at)}`)}</small>${x.content ? `<span class="et-clamp">${esc(x.content)}</span>` : ''}`, m.fresh.includes(x) ? btn("J'ai lu", () => local(`Lu : ${x.title}`, () => markRead(x.id, true), () => markRead(x.id, false)), { cls: 'et-btn sm go', k: 'msg:' + x.id, aria: `J'ai lu : ${x.title}` }) : '');
  // la journee du compagnon : une annonce de GestChantier avant les taches, les messages de l'equipe apres
  const news = (m, first) => { const k = first ? 'press' : 'news', l = keep(k, m.fresh.filter(x => E.pressing(x) === first)).map(id => m.msgs.find(x => x.id === id)).filter(Boolean); return l.length ? `<h3 class="et-h3">${first ? 'À lire' : 'Messages'}</h3>${l.map(x => msgLine(x, m)).join('')}` : ''; };
  const siteTitle = p => `${p.name} · ${floorWords(p).replace(/ /g, '\u00a0')}`;
  const addBtn = (project = '') => manager ? btn('+ Ajouter des tâches', () => go({ name: 'add', project }), { k: 'add' }) : '';

  // ---------- le planning : qui vient, ou, quels jours, pour quoi ----------
  const PLANS = ['board', 'visits', 'crew', 'plan', 'passage', 'again', 'last', 'swap', 'slide', 'shift', 'close', 'link'];
  const names = new Map();   // un compagnon ne lit pas le carnet : le nom vient du passage
  const world = () => ({ passages: h.passages, todos: cache.todos || [] });
  const tasksOf = p => (cache.todos || []).filter(t => t.passage_id === p.id);
  const isMe = key => key === `u:${me}`, called = key => isMe(key) ? 'Toi' : names.get(key) || whoName(whoOf(key), true), fullName = p => esc(whoName(p)) + (p.user_id === me ? ' <small>(toi)</small>' : '');
  const span = days => E.daysWords(days, todayISO()), asDays = o => Object.entries(o).filter(x => x[1]).map(([d, s]) => ({ d, s })).sort((a, b) => a.d < b.d ? -1 : 1), asMap = days => Object.fromEntries(days.map(x => [x.d, x.s || 'jour']));
  const same = days => JSON.stringify(asDays(asMap(days)));
  const slotFor = days => days.length && days.every(x => (x.s || 'jour') === (days[0].s || 'jour')) ? days[0].s || 'jour' : 'jour';   // tous le matin : on ouvre sur « Matin »
  const there = d => E.onDay(h.passages, d).filter(({ p }) => !overBy(p, d, todayISO()));
  // ou il est deja pris, chantier par chantier : « à Villa Martin jeu. 11 et à Leroy ven. 12 mars »
  const clashText = busy => { const by = new Map(); busy.forEach(x => by.set(x.project_id, [...(by.get(x.project_id) || []), x])); const all = [...by].map(([id, l]) => `à ${where(id)} ${span(l.map(x => ({ d: x.d, s: x.s })))}`); return all.length === 1 ? all[0] : E.list(all.slice(0, 4).map(x => x.replace(/, (le |l')/, ' $1'))) + (all.length > 4 ? '…' : ''); };
  const canPlace = id => ['planifie', 'en_cours'].includes(proj(id)?.status);
  const upTo = (p, t = todayISO()) => p.days.filter(x => x.d >= t && !overBy(p, x.d, todayISO()));
  const firstDay = p => (upTo(p)[0] || p.days[0] || { d: '9' }).d;
  const live = (p, t = todayISO()) => upTo(p, t).length > 0 || (p.state !== 'verifie' && (!p.days.length || (!!p.contractor_id && !isShut(proj(p.project_id)))));
  const visitsOf = test => h.passages.filter(p => test(p) && live(p)).sort((a, b) => firstDay(a) < firstDay(b) ? -1 : 1);
  const phoneOf = p => (cache.contractors || []).find(c => c.id === p.contractor_id)?.phone || '';
  const callBtn = p => phoneOf(p) ? link('Appeler', `tel:${E.dial(phoneOf(p))}`) : '';
  const linkBtn = id => btn('Envoyer son lien', () => go({ name: 'link', id }), { k: 'link' });
  const wdShort = d => dateOf(d).toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '');
  // ouvrir un passage ; s'il est plus vieux que ce qu'on a lu, on va le chercher
  const see = async (id, site, day = null) => { if (!m0(id)) { if (locked()) return; h.site = site || h.site; wait(null); await app.refresh().catch(() => {}); free(); ui.until = 0; if (!host.isConnected) return; } go({ name: 'passage', id, day }); };
  const seeBtn = x => ({ label: 'Voir le passage', run: () => see(x.passage_id, x.project_id) });
  // un geste prepare une seule fois : toucher deux fois le meme bouton apres une coupure renvoie le meme envoi, jamais un deuxieme
  const once = (v, parts, make) => { const sig = JSON.stringify([parts, ui.wrote || 0, h.passages.map(p => p.rev)]); return (v.sent?.sig === sig ? v.sent : v.sent = { sig, g: make() }).g; };
  const leave = (n = 1) => () => { while (n-- > 0) ui.view = ui.back.pop() || calm; ui.rows = {}; ui.ids = {}; ui.open = null; paint(true); };
  const openPlan = (who = [], site = null, { days = [], take = [], only = '', week = '', wrap = null } = {}) => go({ name: 'plan', who, site, days: asMap(days), slot: slotFor(days), week: [mondayOf(days[0]?.d || week || todayISO()), mondayOf(todayISO())].sort()[1], nodate: false, take: new Set(take), add: [], only, wrap, trail: [], fresh: !who.length });
  const soon = d => d && d >= todayISO() && !E.isOff(d) ? [{ d, s: 'jour' }] : [];
  const turn = (v, k, n) => { v[k] = addDays(v[k], n); if (reach(v[k], addDays(v[k], 6))) reread(); paint(); };
  const arrows = (v, k) => `<span class="flex gap-1">${btn('‹', () => turn(v, k, -7), { cls: 'et-btn sm pl-arrow', k: k + '<', aria: "Semaine d'avant" })}${btn('›', () => turn(v, k, 7), { cls: 'et-btn sm pl-arrow', k: k + '>', aria: "Semaine d'après" })}</span>`;

  // choisir des jours : toucher un jour le prend ou l'enleve
  function dayStrip(v, { who = null, except = null, tap = null, site = null, on: lit = d => !!v.days[d] } = {}) {
    const t = todayISO();
    return `<div class="pl-strip">${[0, 1, 2, 3, 4, 5, 6].map(i => { const d = addDays(v.week, i), s = v.days?.[d], busy = who ? there(d).filter(x => whoKey(x.p) === who && x.p.id !== except) : [];
      const note = s && s !== 'jour' ? (s === 'matin' ? 'matin' : 'apr.-m.') : !s && busy.length ? busy.every(x => x.p.project_id === site) ? 'déjà là' : 'pris' : '';
      return `<button type="button" class="pl-day box${d === t ? ' today' : ''}${E.isOff(d) ? ' rest' : ''}" aria-pressed="${!!lit(d)}" data-et="${on(() => tap ? tap(d) : tapDay(v, d))}" data-k="d:${d}" aria-label="${esc(E.fullDay(d, t) + (s ? slotWord(s) : '') + (busy.length ? `, déjà à ${E.list(busy.map(x => where(x.p.project_id)))}` : ''))}"${d < t ? ' disabled' : ''}>${esc(wdShort(d))}<b>${dateOf(d).getDate()}</b>${note ? `<small>${note}</small>` : ''}</button>`; }).join('')}</div>`;
  }
  function tapDay(v, d) { v.nodate = false; ui.note = null; if (v.days[d] && v.days[d] === v.slot) delete v.days[d]; else v.days[d] = v.slot; paint(); }
  function daysPick(v, { who = null, except = null, unsure = false, site = null, title = 'Quels jours\u00a0?' } = {}) {
    const t = todayISO(), next = () => asDays(v.days).filter(x => x.d >= t), month = E.cap(dateOf(addDays(v.week, 3)).toLocaleDateString('fr-FR', { month: 'long' }));
    return `<div class="et-row"><h3 class="et-h3">${title} <small>${month}</small></h3>${arrows(v, 'week')}</div>${dayStrip(v, { who, except, site })}
      ${seg('À quel moment', [['jour', 'Journée'], ['matin', 'Matin'], ['aprem', 'Après-midi']], v.slot, (b, s) => { v.slot = s; const list = next(); if (v.name === 'plan' || list.length === 1) list.forEach(x => { v.days[x.d] = s; }); paint(); }, 'slot')}
      ${v.name !== 'plan' && v.slot !== 'jour' && next().length > 1 ? none('Touche les jours concernés.') : ''}
      <div class="et-tools">${btn('Lundi à vendredi', () => { v.nodate = false; for (let i = 0; i < 5; i++) { const d = addDays(v.week, i); if (d >= t && !E.isOff(d)) v.days[d] = v.slot; } paint(); }, { cls: 'et-btn sm', k: 'mon-fri' })}${unsure ? btn('Date à fixer', () => { v.nodate = !v.nodate; if (v.nodate) next().forEach(x => { delete v.days[x.d]; }); paint(); }, { cls: 'et-btn sm' + (v.nodate ? ' go' : ''), k: 'nodate', more: ` aria-pressed="${!!v.nodate}"` }) : ''}</div>`;
  }
  // une tache ecrite sans toucher « Ajouter » compte quand meme
  const written = v => { const names = E.splitTasks(v.text || ''); names.forEach(title => v.add.push({ id: E.newId(), title })); v.text = ''; return names.length; };
  // choisir des taches du chantier, ou en ecrire
  function taskPick(v, site, p = null) {
    const list = (cache.todos || []).filter(t => t.project_id === site && !t.done && !(p && t.passage_id === p.id)); if (list.some(t => t.passage_id && !m0(t.passage_id))) siteRead(site);   // restee d'un vieux passage : on le lit pour pouvoir la prendre
    const whose = t => { const q = t.passage_id && m0(t.passage_id); return q ? whoName(q, true) : t.assigned_to ? called(`u:${t.assigned_to}`) : ''; };
    const write = () => { if (!written(v)) return $('[data-f="text"]', host)?.focus(); paint(); };
    return `<h3 class="et-h3">Quelles tâches\u00a0?</h3><div class="et-pills col">${list.slice(0, 40).map(t => `<button type="button" class="et-pill" aria-pressed="${v.take.has(t.id)}" data-et="${on(() => { if (!v.take.delete(t.id)) v.take.add(t.id); paint(); })}" data-k="t:${esc(t.id)}">${esc(t.title)}${whose(t) ? ` <small>· ${esc(whose(t))}</small>` : ''}</button>`).join('')}${v.add.map((t, i) => `<button type="button" class="et-pill" aria-pressed="true" data-et="${on(() => { v.add.splice(i, 1); paint(); })}" data-k="n:${t.id}">${esc(t.title)} <small>· nouvelle</small></button>`).join('')}</div>${rest(list.length - 40, 'autre')}
      <div class="et-dict"><input type="text" maxlength="200" class="et-field" data-f="text" data-ok="task-ok" data-k="task-text" value="${esc(v.text || '')}" placeholder="Écris une tâche" aria-label="Écris une tâche" autocomplete="off">${btn('Ajouter', write, { k: 'task-ok' })}</div>`;
  }
  // les taches ecrites ici se rangent dans la partie du chantier qui va avec son metier
  const addRows = (v, site, p) => v.add.map(t => ({ ...t, ...(p.contractor_id ? { step_name: E.tradeWork(p.trade ?? (cache.contractors || []).find(c => c.id === p.contractor_id)?.trade) || undefined } : { step_id: stepFor({ project: site }) || null }) }));
  // ce que ca change ailleurs, ecrit avant de le faire
  const sideNotes = (r, site, days) => r.after ? E.effects({ before: h.passages, after: r.after, projects: state.projects, today: todayISO(), dest: site, days: days.map(x => x.d) }) : [];

  // « C'est fini ? » : la meme question sur l'accueil et dans le passage
  const stillHere = p => h.passages.some(q => q.id !== p.id && q.contractor_id === p.contractor_id && q.project_id === p.project_id && q.state !== 'verifie');
  const lineOf = p => (cache.project_contractors || []).find(l => l.contractor_id === p.contractor_id && l.project_id === p.project_id);
  const unpaid = p => { const l = lineOf(p); return !!l && !['termine', 'paye'].includes(l.status); };
  const sayOk = (b, p, v = ui.card || ui.view) => { const fromQueue = ui.view.name === 'queue'; gesture(b, { ...once(v, ['ok', p.id], () => G.review(p, 'ok', {}, `C'est noté : ${whoName(p)} a fini à ${where(p.project_id)}.`)), after: () => { const now = m0(p.id) || p; if (!stillHere(now) && unpaid(now)) return go({ name: 'last', id: p.id }); if (fromQueue) paint(true); else leave()(); } }); };
  const openAgain = (p, kind) => { const past = p.days.filter(x => x.d <= todayISO()), later = p.days.filter(x => x.d > todayISO()), done = kind === 'reste' && tasksOf(p).some(t => t.done);
    go({ name: 'again', id: p.id, kind, step: done ? 'tasks' : 'days', left: new Set(), came: new Set((kind === 'absent' ? past.slice(0, -1) : past).map(x => x.d)), had: new Set(p.days.map(x => x.d)), days: asMap(later), slot: slotFor(later), week: mondayOf(later[0]?.d || todayISO()) }); };
  function askDone(p, m) {
    const open = tasksOf(p).filter(t => !t.done), last = E.lastDay(p);
    return { title: `${whoName(p)} à ${where(p.project_id)} : c'est fini\u00a0?`, detail: [p.state !== 'fini' ? `Prévu ${span(p.days)}.` : tasksOf(p).length && !open.length ? 'Tout est coché.' : "Son « J'ai fini » est arrivé.", open.length ? `« C'est bon » coche ${open.length > 1 ? `ses ${open.length} tâches` : 'sa tâche'} : ${E.list(open.slice(0, 3).map(t => t.title))}${open.length > 3 ? '…' : ''}.` : ''].filter(Boolean).join(' '),
      main: ["C'est bon", b => sayOk(b, p)], more: [{ label: 'Il en reste', run: () => openAgain(p, 'reste') }, ...(last ? [{ label: 'Pas venu', run: () => openAgain(p, 'absent') }] : []), ...(p.state === 'fini' && p.contractor_id ? [{ label: 'Voir les photos', run: () => openNotesModal(proj(p.project_id)) }] : [])] };
  }

  // une ligne par passage
  function passLine(p, m, { day = null, site = false, name = true } = {}) {
    const t = m.today, all = tasksOf(p), open = all.filter(x => !x.done), slot = day && p.days.find(x => x.d === day)?.s, check = manager && E.toCheck(p, t, clock());
    const sub = [name ? p.trade : '', site ? where(p.project_id) : '', day ? E.SLOTS[slot] || '' : E.cap(span(live(p) && upTo(p).length ? upTo(p) : p.days)), p.state === 'verifie' ? 'fini' : all.length && !open.length ? 'tout est coché' : p.state === 'fini' ? "« J'ai fini » reçu" : open.slice(0, 2).map(x => x.title).join(', ') + (open.length > 2 ? ` +${open.length - 2}` : '')].filter(Boolean).join(' · ');
    const act = check ? 'Répondre' : manager && !p.days.length && p.state !== 'verifie' ? 'Fixer' : '';
    return `<div class="et-line" data-line="pass:${esc(p.id)}"><button type="button" class="et-line-t" data-et="${on(() => see(p.id, p.project_id, day))}" data-k="pass:${esc(p.id)}"><b>${name ? fullName(p) : esc(where(p.project_id))}</b><span>${esc(sub || 'pas de tâche notée')}</span></button>${act ? `<div class="et-line-r">${btn(act, () => see(p.id, p.project_id, day), { cls: 'et-btn sm go', k: 'act:' + p.id, aria: `${act} : ${whoName(p)}` })}</div>` : ''}</div>`;
  }
  const block = (title, body, right = '') => `<section class="pl-card glass"><header><h3>${title}</h3>${right}</header>${body}</section>`;
  const placeBtn = (label, fn, k, aria = '') => btn(label, fn, { cls: 'et-btn sm go', k, aria });

  // une journee : qui est ou, qui n'est nulle part, qui il faut rappeler
  function dayBody(m, d) {
    const t = m.today, off = E.isOff(d), there = m.placed(d), ids = [...new Set(there.map(a => a.project_id))], open = d >= t, todayMe = m.mine(d);
    const own = !manager ? (todayMe.length ? todayMe.map(({ p, s, site }) => block('Toi', `<div class="et-line-t"><b>${esc(site.name)}</b><span>${esc([E.SLOTS[s] ? E.cap(E.SLOTS[s]) : '', projectAddress(site)].filter(Boolean).join(' · '))}</span></div>${tasksOf(p).some(x => !x.done) ? todoLines('mine:' + p.id, tasksOf(p).filter(x => !x.done), m, 10, false) : ''}`, projectAddress(site) ? `<a class="et-btn sm" href="${esc(mapUrl(site))}" target="_blank" rel="noopener">Y aller</a>` : '')).join('') : block('Toi', none(off ? `C'est ${E.offName(d)}.` : 'Rien de prévu pour toi ce jour-là.'))) : '';
    const sites = ids.map(id => block(manager ? `<button type="button" data-et="${on(() => go({ name: 'visits', id }))}" data-k="site:${esc(id)}">${esc(where(id))}</button>` : esc(where(id)), there.filter(a => a.project_id === id && (manager || a.user_id !== me)).map(a => passLine(a.p, m, { day: d })).join('') || none('Toi'),
      manager && open && canPlace(id) ? placeBtn('+ Placer', () => openPlan([], id, { days: soon(d), week: d }), 'add:' + id, `Placer quelqu'un sur ${where(id)}`) : '')).join('') || (manager || !todayMe.length ? para(off ? `C'est ${esc(E.offName(d))}.` : "Personne n'est placé ce jour-là.") : '');
    if (!manager) return `<div class="pl-two"><div>${own}${sites}</div></div>`;
    const empty = off || !open ? [] : m.active.filter(p => p.status === 'en_cours' && inDates(p, d) && !ids.includes(p.id));
    const free = off || !open ? [] : m.people.map(x => { const a = there.filter(y => y.user_id === x.id); return !a.length ? { x, s: 'jour', sub: laterCards()[`off:${x.id}:${d}`] ? 'noté absent' : 'pas encore placé' } : a.length === 1 && a[0].s !== 'jour' ? { x, s: a[0].s === 'matin' ? 'aprem' : 'matin', sub: `libre ${a[0].s === 'matin' ? "l'après-midi" : 'le matin'}` } : null; }).filter(Boolean);
    const check = h.passages.filter(p => E.toCheck(p, t, clock()) && !isShut(proj(p.project_id))), dateless = h.passages.filter(p => !p.days.length && p.state !== 'verifie' && !isShut(proj(p.project_id)));
    const right = (check.length ? block('À vérifier', check.map(p => passLine(p, m, { site: true })).join('')) : '') + (m.bad('members') ? oops('members') : free.length ? block('Pas placés', free.map(({ x, s, sub }) => line(`${esc(memberName(x.id))}${x.id === me ? ' <small>(toi)</small>' : ''}`, esc(sub), placeBtn('Placer', () => openPlan([`u:${x.id}`], null, { days: soon(d).map(y => ({ ...y, s })) }), 'who:' + x.id, `Placer ${memberName(x.id)}`))).join('')) : '')
      + (empty.length ? block('Chantiers sans personne', empty.map(p => line(esc(p.name), p.end_date ? `doit finir le ${esc(E.dayMonth(p.end_date, t))}` : '', placeBtn('Placer', () => openPlan([], p.id, { days: soon(d) }), 'gap:' + p.id, `Placer quelqu'un sur ${p.name}`))).join('')) : '') + (dateless.length ? block('Date à fixer', dateless.map(p => passLine(p, m, { site: true })).join('')) : '');
    return right ? `<div class="pl-two"><div>${sites}</div><div${check.length || free.length ? ' class="first"' : ''}>${right}</div></div>` : `<div class="pl-two one"><div>${sites}</div></div>`;
  }
  // une semaine : une ligne par personne
  function weekBody(m, monday) {
    const t = m.today, all = [0, 1, 2, 3, 4, 5, 6].map(i => addDays(monday, i)), cols = all.filter((d, i) => i < 5 || there(d).length), at = (key, d) => there(d).filter(x => whoKey(x.p) === key);
    const cell = (key, d) => { const a = at(key, d), can = manager && d >= t, plus = s => can && (key[0] === 'c' || m.people.some(x => `u:${x.id}` === key)) ? `<button type="button" class="pl-hole" data-et="${on(() => openPlan([key], null, { days: [{ d, s }] }))}" data-k="+:${esc(key)}:${d}" aria-label="Placer ${esc(called(key))}, ${esc(E.fullDay(d, t) + slotWord(s))}">+</button>` : '<span class="pl-hole" aria-hidden="true"></span>';
      const bar = ({ p, s }) => `<button type="button" class="pl-bar${p.contractor_id ? ' ext' : ''}" data-et="${on(() => see(p.id, p.project_id, d))}" data-k="b:${esc(p.id)}:${d}" aria-label="${esc(`${called(key)}, ${E.fullDay(d, t)}${slotWord(s)} : ${where(p.project_id)}`)}"><span>${s === 'jour' ? '' : `<small>${s === 'matin' ? 'matin' : 'apr.-m.'}</small>`}${esc(where(p.project_id))}</span></button>`;
      return a.length ? `<div class="pl-cell">${a.map(bar).join('')}${a.length === 1 && a[0].s !== 'jour' && can ? plus(a[0].s === 'matin' ? 'aprem' : 'matin') : ''}</div>` : `<div class="pl-cell">${plus('jour')}</div>`; };
    const row = key => `<div class="pl-wk" role="row"><div class="pl-name" role="rowheader">${esc(called(key))}</div>${cols.map(d => cell(key, d)).join('')}</div>`;
    const inWeek = h.passages.filter(p => p.days.some(x => cols.includes(x.d) && !overBy(p, x.d, t))), team = [...new Set([...(manager ? [] : [`u:${me}`]), ...m.people.map(x => `u:${x.id}`), ...inWeek.filter(p => p.user_id).map(whoKey)])], ext = [...new Set(inWeek.filter(p => p.contractor_id).map(whoKey))];
    ext.forEach(k => { const p = inWeek.find(x => whoKey(x) === k); names.set(k, whoName(p)); });
    const gaps = manager ? m.active.filter(p => p.status === 'en_cours').map(p => ({ p, l: cols.filter(d => d >= t && !E.isOff(d) && inDates(p, d) && !m.placed(d).some(a => a.project_id === p.id)) })).filter(x => x.l.length) : [];
    return `<section class="glass pl-weekbox" style="--n:${cols.length}"><div class="pl-wk"><span></span>${cols.map(d => `<button type="button" class="pl-head${d === t ? ' today' : ''}" data-et="${on(() => { const v = ui.view; v.mode = 'jour'; v.day = d; paint(true); })}" data-k="h:${d}" aria-label="Voir ${esc(E.fullDay(d, t))}">${esc(wdShort(d))} <b>${dateOf(d).getDate()}</b></button>`).join('')}</div>
      ${none('Équipe')}${team.map(row).join('')}${ext.length ? none('Intervenants') + ext.map(row).join('') : ''}</section>
      ${gaps.length ? block('Jours sans personne', gaps.map(({ p, l }) => line(esc(p.name), esc(E.cap(span(l.map(d => ({ d }))))), placeBtn('Placer', () => openPlan([], p.id, { days: l.map(d => ({ d, s: 'jour' })) }), 'gap:' + p.id, `Placer quelqu'un sur ${p.name}`))).join('')) : ''}
      ${manager ? btn("Reprendre la semaine d'avant", b => copyLast(b, monday), { cls: 'et-btn wide', k: 'copy' }) : ''}`;
  }
  async function copyLast(b, monday) {
    if (locked()) return;
    if (reach(addDays(monday, -7), addDays(monday, 6))) { wait(b, 'Je relis…'); await app.refresh().catch(() => {}); free(); ui.until = 0; if (!host.isConnected) return; }
    const m = model(); if (m.bad('assignments') || m.bad('members')) return paint();
    const r = E.copyWeek({ ...world(), members: m.members, projects: state.projects, monday, today: m.today });
    if (!r.items.length) { ui.note = { text: "Rien à reprendre : la semaine d'avant est vide, ou celle-ci est déjà remplie." }; tell(ui.note.text); return paint(); }
    gesture(b, once(ui.view, ['copy', monday], () => G.passages(r, `${plural(r.people, 'personne')} replacée${r.people > 1 ? 's' : ''}. Les intervenants ne sont pas recopiés.`)));
  }

  const PLAN_SHEETS = {
    board: (m, v) => { const t = m.today, monday = mondayOf(v.day), strip = [0, 1, 2, 3, 4, 5, 6].map(i => addDays(monday, i)), lost = ['projects', 'assignments'].find(m.bad), set = d => { v.day = d; if (reach(mondayOf(d), addDays(mondayOf(d), 6))) reread(); ui.rows = {}; ui.ids = {}; paint(); };
      const top = `<div class="et-row">${seg('Affichage', [['jour', 'Jour'], ['semaine', 'Semaine']], v.mode, (b, x) => { v.mode = x; lsSet('gc.plan.mode', x === 'jour' ? null : x); paint(true); }, 'mode')}<span class="flex gap-1">${btn('‹', () => set(addDays(v.day, -7)), { cls: 'et-btn sm pl-arrow', k: 'w<', aria: "Semaine d'avant" })}${btn('›', () => set(addDays(v.day, 7)), { cls: 'et-btn sm pl-arrow', k: 'w>', aria: "Semaine d'après" })}</span></div>`;
      const acts = `<div class="et-tools">${manager ? btn("Placer quelqu'un", () => openPlan([], null, { days: v.mode === 'jour' ? soon(v.day) : [], week: v.day }), { cls: 'et-btn go', k: 'place' }) : ''}${v.day === t || v.mode === 'semaine' && monday === mondayOf(t) ? '' : btn("Revenir à aujourd'hui", () => set(t), { k: 'today' })}</div>`;
      const week = `<div class="pl-strip">${strip.map(d => `<button type="button" class="pl-day${d === t ? ' today' : ''}${E.isOff(d) ? ' rest' : ''}" aria-pressed="${d === v.day}" data-et="${on(() => set(d))}" data-k="day:${d}" aria-label="${esc(E.fullDay(d, t))}">${esc(wdShort(d))}<b>${dateOf(d).getDate()}</b></button>`).join('')}</div>`;
      return { title: v.mode === 'jour' ? [0, 1, -1].some(n => addDays(t, n) === v.day) ? `${E.cap(E.dayWord(v.day, t))}, ${E.fullDay(v.day, t)}` : E.cap(E.fullDay(v.day, t)) : `Semaine du ${E.dayMonth(monday, t)}`, body: top + (v.mode === 'jour' ? week : '') + acts + (lost ? oops(lost) : v.mode === 'jour' ? dayBody(m, v.day) : weekBody(m, monday)) }; },
    // tous les passages d'un chantier
    visits: (m, v) => { const p = proj(v.id); if (!p) return { title: "Ce chantier n'existe plus.", body: '' }; const list = visitsOf(x => x.project_id === v.id), old = h.passages.filter(x => x.project_id === v.id && !live(x));
      return { title: `Qui vient sur ${p.name}\u00a0?`, body: m.bad('assignments') ? oops('assignments') : (list.length ? list.map(x => passLine(x, m)).join('') : siteRead(v.id) ? none('Personne de prévu.') : '') + siteWait(v.id) + (manager && canPlace(v.id) ? `<div class="et-tools">${btn("Placer quelqu'un", () => openPlan([], v.id), { cls: 'et-btn go', k: 'place' })}${siteRead(v.id) && list.some(x => upTo(x, E.fromDay(m.today, clock())).length) ? btn('Tout décaler', () => openShift(v.id), { k: 'shift' }) : ''}</div>` : '')
        + (old.length ? `<h3 class="et-h3">Déjà passés</h3>` + old.slice(-10).reverse().map(x => passLine(x, m)).join('') : '') }; },
    // tous les passages d'un intervenant
    crew: (m, v) => { const c = (cache.contractors || []).find(x => x.id === v.id); if (!c) return { title: "Cet intervenant n'est plus dans ton carnet.", body: '' }; const list = visitsOf(x => x.contractor_id === v.id), old = h.passages.filter(x => x.contractor_id === v.id && !live(x));
      return { title: c.name, body: para(esc([c.trade, c.contact_name].filter(Boolean).join(' · ') || 'Métier à préciser')) + `<div class="et-tools">${callBtn({ contractor_id: c.id })}${linkBtn(c.id)}${btn('Modifier sa fiche', () => { host.closest('[data-modal]')?.remove(); MODULES.contractors.edit(c); }, { k: 'edit' })}</div><h3 class="et-h3">Ses passages</h3>` + (m.bad('assignments') ? oops('assignments') : (list.length ? list.map(x => passLine(x, m, { name: false })).join('') : none('Rien de prévu.')))
        + btn('Placer sur un chantier', () => openPlan([`c:${c.id}`]), { cls: 'et-btn go wide', k: 'place' }) + (old.length ? `<h3 class="et-h3">Déjà passés</h3>` + old.slice(-10).reverse().map(x => passLine(x, m, { name: false })).join('') : '') }; },
    // le lien prive d'un intervenant : il l'ouvre sans compte, envoie ses photos et touche « J'ai fini »
    link: (m, v) => { const c = (cache.contractors || []).find(x => x.id === v.id); if (!c) return { title: "Cet intervenant n'est plus dans ton carnet.", body: '' };
      const title = `Le lien de ${c.name}`, k = v.link, rpc = (fn, more = {}) => ask(supa.rpc(fn, { p_contractor: c.id, ...more }));
      const read = async () => { v.reading = true; v.bad = false; try { v.link = await rpc('contractor_link'); v.phone ??= v.link ? v.link.phone || '' : state.profile?.phone || ''; } catch (e) { v.bad = true; } v.reading = false; if (host.isConnected && ui.view === v) paint(); };
      if (k === undefined && !v.reading && !v.bad) read();
      if (k === undefined) return { title, body: v.bad ? `<div class="et-oops" role="alert"><span>Je n'ai pas pu lire son lien.</span>${btn('Réessayer', () => { read(); paint(); }, { k: 'reread' })}</div>` : '<div class="spinner mx-auto my-6"></div>' };
      const act = async (b, word, run, done = '') => { if (locked()) return; wait(b, word); let note = done, ko = false; try { await run(); } catch (e) { ko = true; note = isNetError(e) ? "Ça n'est pas passé : pas assez de réseau. Réessaie." : friendly(e.message); } free(); ui.until = 0;
        if (!host.isConnected || ui.view !== v) { if (note) notify(`${title} : ${note}`, ko ? 'error' : 'success'); if (host.isConnected) paint(); return; } if (note) { ui.note = { text: note }; tell(note); } paint(true); };
      const make = async () => { v.link = await rpc('contractor_link', { p_make: true, p_phone: (v.phone || '').trim() }); v.edit = false; };
      const field = `<label class="et-lab">Le numéro qu'il peut appeler (si tu veux)<input type="tel" maxlength="25" class="et-field pl-in" data-f="phone" data-ok="${k ? 'make' : 'main'}" data-k="phone" value="${esc(v.phone || '')}" autocomplete="tel"></label>`;
      const intro = para("Il l'ouvre sur son téléphone, sans créer de compte. Il voit ses chantiers, l'adresse, ses jours et ses tâches, <b>jamais les prix</b>. Il envoie ses photos et touche « J'ai fini » : toi, tu vérifies.");
      if (!k && !planCan('contractors')) return { title, body: para("Il n'a pas de lien. Les intervenants font partie des offres Pro et Équipe. Regarde « Mon offre ».") };
      if (!k) return { title, body: intro + field, main: ['Créer son lien', b => act(b, 'Je crée…', make)] };
      const url = `${location.origin}/intervention.html#${k.token}`, text = `Bonjour, voici le lien pour les chantiers avec ${state.company?.name || 'nous'} : ${url}\nJours, adresse, tâches, photos et « J'ai fini » : tout est dessus, sans compte à créer.`;
      const num = E.dial(c.phone), wa = num.startsWith('+') ? num.slice(1) : num.startsWith('00') ? num.slice(2) : /^0[1-9]\d{8}$/.test(num) ? '33' + num.slice(1) : '', body = encodeURIComponent(text);
      const copy = async () => { try { await navigator.clipboard.writeText(url); ui.note = { text: 'Lien copié.' }; tell('Lien copié.'); paint(); } catch (e) { prompt('Copie le lien :', url); } };
      const cut = async b => { if (await askSheet(`Couper le lien de ${c.name} ?`, "Il ne verra plus rien et ne pourra plus rien envoyer. Ce qu'il a déjà envoyé reste. Tu pourras lui en faire un autre.", 'Couper le lien')) act(b, 'Je coupe…', async () => { await rpc('cut_contractor_link'); v.link = null; }, 'Le lien est coupé.'); };
      return { title, body: (k.seen ? para(`Ouvert pour la dernière fois ${esc(E.dayWord(isoOf(k.seen), m.today))}.`) : para("Pas encore ouvert. Envoie-le-lui : c'est toujours le même lien, pour tous ses chantiers."))
        + `<div class="et-tools">${link('Par SMS', `sms:${num}?&body=${body}`)}${link('Par WhatsApp', `https://wa.me/${wa}?text=${body}`, true)}${btn('Copier le lien', copy, { k: 'copy-link' })}</div>`
        + (v.edit ? field + btn('Enregistrer', b => act(b, "J'enregistre…", make, "C'est enregistré."), { k: 'make' }) : para(k.phone ? `Il peut appeler le ${esc(k.phone)}.` : "Il n'a pas de numéro à appeler sur sa page.") + btn(k.phone ? 'Changer le numéro' : 'Ajouter un numéro', () => { v.edit = true; paint(); $('[data-f="phone"]', host)?.focus(); }, { k: 'edit-phone' }))
        + btn('Couper ce lien', cut, { cls: 'et-link mid pl-bad', k: 'cut' }) }; },
    // placer quelqu'un : qui, ou, quels jours, pour quoi
    plan: (m, v) => {
      const t = m.today, days = asDays(v.days), first = days[0]?.d || t, team = v.only === 'c' ? [] : m.people, ext = m.van ? cache.contractors || [] : [];
      v.who = v.who.filter(k => k[0] === 'u' ? m.people.some(x => `u:${x.id}` === k) : ext.some(c => `c:${c.id}` === k));
      const done = () => { if (v.fresh) v.trail.push('who'); v.fresh = false; v.ask = null; paint(true); };
      if (!v.who.length || v.ask === 'who') {
        const at = k => m.placed(first).filter(a => a.key === k), sub = (k, other) => at(k).length ? E.list(at(k).map(a => where(a.project_id) + (a.s === 'jour' ? '' : slotWord(a.s)))) : other;
        const pill = (k, name, other) => `<button type="button" class="et-pill pl-pill" aria-pressed="${v.who.includes(k)}" data-et="${on(() => { if (v.many) { v.who = v.who.includes(k) ? v.who.filter(x => x !== k) : [...v.who, k]; if (v.who.length > 1) { v.take.clear(); v.add = []; } return paint(); } v.who = [k]; done(); })}" data-k="p:${esc(k)}">${esc(name)}<span>${esc(sub(k, other))}</span></button>`;
        const busy = k => at(k).length ? 1 : 0, sorted = [...team].sort((a, b) => busy(`u:${a.id}`) - busy(`u:${b.id}`));
        const add = b => { const name = (v.neuName || '').trim(); if (!name) { $('[data-f="neuName"]', host)?.focus(); return; } const row = v.neuRow?.name === name ? v.neuRow : v.neuRow = { id: E.newId(), company_id: state.company.id, name, trade: (v.neuTrade || '').trim() || null, kind: 'sous_traitant' };
          gesture(b, G.contractor(row, () => { v.who = v.many ? [...v.who, `c:${row.id}`] : [`c:${row.id}`]; v.neu = false; v.neuName = v.neuTrade = ''; if (v.many) { v.ask = 'who'; paint(true); } else done(); })); };
        return { title: v.site ? `Qui vient sur ${where(v.site)}\u00a0?` : 'Qui veux-tu placer\u00a0?', body: (team.length ? `<h3 class="et-h3">Équipe</h3><div class="et-pills">${sorted.map(x => pill(`u:${x.id}`, memberName(x.id) + (x.id === me ? ' (toi)' : ''), E.isOff(first) ? '' : 'pas placé')).join('')}</div>` : m.bad('members') ? oops('members') : '')
          + (m.van ? `<h3 class="et-h3">Intervenants</h3>${m.bad('contractors') ? oops('contractors') : ext.length ? `<div class="et-pills">${ext.map(c => pill(`c:${c.id}`, c.name, c.trade || 'métier à préciser')).join('')}</div>` : none("Ton carnet est vide : ajoute ton premier intervenant.")}
            ${v.neu ? `<div class="et-ask"><label class="et-lab">Nom ou société<input type="text" maxlength="120" class="et-field pl-in" data-f="neuName" data-ok="neu-ok" data-k="neu-name" value="${esc(v.neuName || '')}" autocomplete="off"></label><label class="et-lab">Métier (si tu veux)<input type="text" maxlength="120" class="et-field pl-in" data-f="neuTrade" data-ok="neu-ok" data-k="neu-trade" value="${esc(v.neuTrade || '')}" placeholder="Ex : électricien" autocomplete="off"></label>${btn('Ajouter', add, { cls: 'et-btn go', k: 'neu-ok' })}</div>` : btn('+ Nouvel intervenant', () => { v.neu = true; paint(); $('[data-f="neuName"]', host)?.focus(); }, { k: 'neu' })}` : '')
          + (v.many || v.only ? '' : btn('Plusieurs personnes à la fois', () => { v.many = true; v.ask = 'who'; paint(); }, { cls: 'et-link mid', k: 'many' })), ...(v.many ? { main: [v.who.length ? `Continuer (${v.who.length})` : 'Touche les personnes', done, !v.who.length] } : {}) };
      }
      const one = v.who.length === 1 ? v.who[0] : null, out = v.who.every(k => k[0] === 'c'), who = one ? called(one) : plural(v.who.length, 'personne'), known = (label, value, ask) => `<button type="button" class="et-door" data-et="${on(() => { v.ask = ask; if (ask === 'who') v.many = v.who.length > 1; paint(true); })}" data-k="ask:${ask}"><b><small>${label}</small> ${esc(value)}</b><span class="pl-change">Changer</span></button>`;
      if (!v.site || !m.active.some(p => p.id === v.site) || v.ask === 'site') {
        const near = p => p.status === 'en_cours' && inDates(p, first) ? 0 : inDates(p, first) ? 1 : 2, sites = [...m.active].sort((x, y) => near(x) - near(y));
        return { title: `${who} : sur quel chantier\u00a0?`, ...(sites.length ? {} : { main: ['Créer un chantier', () => { host.closest('[data-modal]')?.remove(); openProjectModal(null); }] }), body: (sites.length ? '' : none('Aucun chantier en cours ou planifié.')) + sites.map(p => { const n = new Set(m.placed(first).filter(x => x.project_id === p.id).map(x => x.key)).size; return `<button type="button" class="et-door${v.site === p.id ? ' here' : ''}" data-et="${on(() => pickSite(v, p.id))}" data-k="to:${esc(p.id)}"><b>${esc(p.name)}</b><span>${n ? `${n} prévu${n > 1 ? 's' : ''} ${E.dayShort(first, t)}` : ''}</span></button>`; }).join('') };
      }
      if (!out) v.nodate = false;
      const people = v.who.map(k => ({ ...whoOf(k), ...(k[0] === 'c' ? (({ name, trade }) => ({ name, trade }))(ext.find(c => `c:${c.id}` === k) || {}) : {}) })), rows = days.length || v.nodate ? people.flatMap(x => (days.length ? days : [{}]).map(y => ({ ...x, project_id: v.site, d: y.d, s: y.s || 'jour' }))) : [];
      const args = () => ({ ...world(), rows, take: one ? [...v.take] : [], add: one ? addRows(v, v.site, people[0]) : [] }), text = `${E.list(v.who.map(called))} : ${where(v.site)}, ${span(days)}.`;
      // le calcul est garde tant que rien ne bouge : meme passage, meme numero, si on retouche apres une coupure
      const plan = mode => { const a = args(); return once(v[`r${mode}`] ||= {}, [rows, a.take, a.add, mode], () => { const r = E.place({ ...a, mode });
        // une personne : on dit les jours vraiment tenus ici apres le geste, pas ceux qu'on avait demandes
        const got = one && r.after ? E.planRows(r.after).filter(x => whoKey(x) === one && x.project_id === v.site && days.some(y => y.d === x.day)).map(x => ({ d: x.day, s: x.slot })) : [];
        return { r, ...(r.items?.length ? { g: G.passages(r, one ? `${called(one)} : ${where(v.site)}, ${span(got)}.` : mode === 'keep' ? `${E.list(v.who.map(called))} : ${where(v.site)}, seulement là où c'était libre.` : text, { show: days[0]?.d || null, after: () => { const u = ui.back[ui.back.length - 1]; if (u?.name === 'board' && days[0] && u.mode === 'jour' && !days.some(x => x.d === u.day)) u.day = days[0].d; leave()(); } }) } : {}) }; }); };
      const go2 = mode => b => { if (one && v.tasks) written(v); const x = plan(mode); if (x.g) gesture(b, v.wrap ? v.wrap(x.g, v.take) : x.g); else paint(); }, free = rows.length ? plan('') : null, busy = free?.r.busy || [], here = one && h.passages.filter(p => whoKey(p) === one && p.project_id === v.site && upTo(p).length), am = one && isMe(one), put = am ? 'Me placer' : `Placer ${who}`;
      const auto = out && !v.take.size && !v.add.length && (free ? free.r.items?.some(x => x.add?.length) : !here?.length);
      const s = { title: `${who} sur ${where(v.site)}`, body: known('Qui', E.list(v.who.map(called)), 'who') + known('Où', where(v.site), 'site') + (here?.length ? none(`Déjà prévu : ${esc(E.list(here.map(p => span(upTo(p)))))}. Les nouveaux jours s'ajoutent.`) : '') + daysPick(v, { who: one, unsure: out, site: v.site })
        + (one ? (v.tasks ? taskPick(v, v.site) : `<button type="button" class="et-door" data-et="${on(() => { v.tasks = true; paint(); })}" data-k="tasks"><b>Quelles tâches\u00a0?</b><span class="pl-change">${v.take.size + v.add.length ? plural(v.take.size + v.add.length, 'choisie') : 'Choisir'}</span></button>`) + (auto ? none(`Sans tâche choisie, on note : ${esc(E.tradeWork(people[0].trade) || 'Intervention')}.`) : '') : '') };
      if (!rows.length) return { ...s, main: ['Choisis un jour', () => {}, true] };
      if (!busy.length && !free.r.items.length) return { ...s, main: [v.nodate ? 'Déjà noté, sans date' : days.length === 1 ? 'Déjà prévu ce jour-là' : 'Déjà prévu ces jours-là', () => {}, true] };
      if (!busy.length) { const two = out && one ? days.flatMap(x => there(x.d).filter(y => whoKey(y.p) === one && y.p.project_id !== v.site).map(y => `${where(y.p.project_id)} ${E.dayWord(x.d, t)}`)) : [], notes = [...sideNotes(free.r, v.site, days), ...(two.length ? [`${who} est aussi à ${two[0]}.`] : [])];
        return { ...s, note: notes.join(' '), main: [v.nodate ? `Noter ${who}, date à fixer` : days.length === 1 ? `${put} ${E.dayWord(days[0].d, t)}${slotWord(days[0].s)}` : `${put}, ${days.length} jours`, go2('')] }; }
      // deja pris ailleurs : on dit ou, et on propose ce qui est possible
      const b0 = busy[0], nb = new Set(busy.map(x => x.user_id + x.d)).size, cancel = { label: 'Annuler', run: back }, keep = plan('keep'), move = plan('move'), side = x => (x.r.items?.length ? sideNotes(x.r, v.site, days).join(' ') : ''), n = keep.r.added?.length || 0;
      const taken = [...new Set(busy.map(x => x.user_id))].map(u => `${u === me ? 'Tu es' : `${called(`u:${u}`)} est`} déjà ${clashText(busy.filter(x => x.user_id === u))}.`), strong = taken.slice(0, 3).join(' ') + (taken.length > 3 ? ` Et ${taken.length - 3} de plus.` : '');
      if (rows.length === 1) { const all = b0.s === 'jour', moveTo = [`${am ? 'Me déplacer' : `Déplacer ${who}`} ici`, go2('move')], other = { matin: 'aprem', aprem: 'matin' }, half = x => E.cap(E.SLOTS[x]).replace(/^(Le |L')/, c => '').replace(/^./, c => c.toUpperCase());
        const share = all ? (b0.want === 'jour' ? ['Matin là-bas, après-midi ici', go2('share')] : [`${half(b0.want)} ici, ${half(other[b0.want]).toLowerCase()} là-bas`, go2('share')]) : b0.want === 'jour' && n ? [`${half(other[b0.s])} ici, ${half(b0.s).toLowerCase()} là-bas`, go2('keep')] : null;
        const main = all && b0.want === 'jour' || !share ? moveTo : share, second = main === moveTo ? share : all ? null : moveTo;
        return { ...s, strong, note: main === moveTo || second === moveTo ? side(move).replace(/^(.)/, (c) => `Si ${am ? 'tu te déplaces' : 'tu déplaces'} : ${c}`) : '', main, more: [...(second ? [{ label: second[0], run: second[1] }] : []), cancel] }; }
      const left = one ? nb : 0;
      return { ...s, strong, note: side(move).replace(/^(.)/, c => `Si ${am ? 'tu te déplaces' : 'tu déplaces'} : ${c}`),
        main: n ? [one ? n > 1 ? `Placer les ${n} jours libres` : 'Placer le jour libre' : 'Placer seulement là où c\'est libre', go2('keep')] : [am ? 'Me déplacer ici' : `Déplacer ${one ? who : 'tout le monde'} ici`, go2('move')], more: [...(n ? [{ label: one ? left > 1 ? `Déplacer aussi les ${left} autres` : "Déplacer aussi l'autre" : 'Déplacer aussi les autres', run: go2('move') }] : []), cancel] };
    },
    // un passage : ses jours, ses taches, et les imprevus
    passage: (m, v) => {
      const p = m0(v.id), t = m.today; if (!p) return { title: m.bad('assignments') ? "Je n'ai pas pu lire le planning." : "Ce passage n'existe plus.", body: m.bad('assignments') ? oops('assignments') : '' };
      const site = proj(p.project_id), mine = tasksOf(p), out = !!p.contractor_id, key = whoKey(p), who = called(key), title = `${p.user_id === me ? 'Toi' : whoName(p)} · ${where(p.project_id)}`, all = p.days, been = all.filter(x => x.d < t).length, facts = para(`${esc([p.trade, E.cap(span(p.state !== 'verifie' && upTo(p).length ? upTo(p) : all)), p.state !== 'verifie' && been && upTo(p).length ? `déjà venu ${plural(been, 'jour')}` : ''].filter(Boolean).join(' · '))}${p.state === 'verifie' ? ' · <b>fini</b>' : ''}`);
      const list = mine.length ? todoLines('pass', mine.filter(x => !x.done), m, 30, false) + mine.filter(x => x.done && !ui.ids.pass?.includes(x.id)).map(x => line(esc(x.title), '', vTag('Fait', 'green'))).join('') : none('Aucune tâche notée.');
      if (!manager) return { title, body: facts + (site && projectAddress(site) ? para(esc(projectAddress(site))) + `<div class="et-tools">${photoBtn(site)}${link('Y aller', mapUrl(site), true)}</div>` : '') + `<h3 class="et-h3">À faire</h3>` + list };
      const snap = same(all); if (v.base !== snap) {                          // un collegue a change ses jours pendant ce temps : on repart des siens, et on y remet seulement ce qu'on a touche
        const was = v.base ? asMap(JSON.parse(v.base)) : {}, my = v.base ? v.days : {}, now = asMap(all); Object.keys({ ...was, ...my }).forEach(d => { if ((my[d] || '') !== (was[d] || '')) { if (my[d]) now[d] = my[d]; else delete now[d]; } });
        v.days = now; v.base = snap; } v.slot ||= slotFor(upTo(p)); v.week ||= mondayOf(v.day && v.day >= t ? v.day : firstDay(p) === '9' ? t : firstDay(p) < t ? t : firstDay(p)); v.take ||= new Set(); v.add ||= [];
      const want = [...all.filter(x => x.d < t), ...asDays(v.days).filter(x => x.d >= t)], moved = same(want) !== snap, changed = moved || v.take.size || v.add.length, coming = upTo(p), from = E.fromDay(t, clock()), ahead = upTo(p, from), mineToo = p.user_id === me;   // a partir de 14 h, la journee d'aujourd'hui est faite : on ne l'enleve plus avec le reste
      const make = mode => once(v[`r${mode}`] ||= {}, [want, [...v.take], v.add, mode, v.nodate], () => { const r = E.change({ ...world(), p, want: { ...(moved ? { days: want } : {}), take: [...v.take], add: addRows(v, p.project_id, p), ...(out && p.state !== 'prevu' && (moved || v.take.size || v.add.length) ? { state: 'prevu' } : {}) }, mode }); return { r, g: r.busy ? null : G.passages(r, `${who} : ${where(p.project_id)}, ${span(want)}.`, { after: leave() }) }; });
      const edit = (r, text, more = {}) => gesture(null, G.passages(r, text, { after: leave(), ...more }));
      const check = E.toCheck(p, t, clock()) ? askDone(p, m) : null, over = out && p.state === 'verifie' && !stillHere(p) && unpaid(p), day = v.day && v.day >= t && E.isHere(p, v.day) ? v.day : coming[0]?.d === t ? t : null;
      const absent = () => { const word = E.dayWord(day, t), r = out ? E.removeDay({ ...world(), p, d: day }) : E.clearDay({ ...world(), user_id: p.user_id, d: day }), mark = `off:${p.user_id}:${day}`, g = G.passages(r, `${p.user_id === me ? "Tu n'es pas là" : `${who} n'est pas là`} ${word}.${mine.some(x => !x.done) ? ' ' + (mineToo ? 'Tes' : 'Ses') + ' tâches restent à faire.' : ''}`, { after: leave() });
        gesture(null, out ? g : { ...g, apply: x => { setLater(mark, true); return g.apply(x); }, revert: x => { setLater(mark, false); g.revert(x); } }); };
      const remove = () => { const past = all.some(x => x.d < from), r = E.dropFuture({ ...world(), p, from }), left = mine.filter(x => !x.done).length; edit(r, `${who} ${p.user_id === me ? "n'es" : "n'est"} plus prévu sur ${where(p.project_id)}.`.replace("Toi n'es plus prévu", "Tu n'es plus prévu") + (left && !past ? ` ${left > 1 ? `${mineToo ? 'Tes' : 'Ses'} tâches restent` : `${mineToo ? 'Ta' : 'Sa'} tâche reste`} sur le chantier.` : '')); };
      const body = (check ? `<div class="et-ask"><b>C'est fini\u00a0?</b>${check.detail ? `<span>${esc(check.detail)}</span>` : ''}<div class="et-pair">${btn(check.main[0], check.main[1], { cls: 'et-btn go', k: 'ok' })}${check.more.map(x => btn(x.label, x.run)).join('')}</div></div>` : '')
        + (over ? `<div class="et-ask"><b>Tout est fini pour ${esc(whoName(p))} ici\u00a0?</b><div class="et-pair">${btn('Oui, à payer', b => payNow(b, p), { cls: 'et-btn go', k: 'pay' })}${btn('Non, ça continue', () => openPlan([key], p.project_id), { k: 'more' })}</div></div>` : '') + facts
        + (out ? `<div class="et-tools">${callBtn(p)}${p.state === 'verifie' ? '' : linkBtn(p.contractor_id)}</div>` : '')
        + (p.state === 'verifie' ? '' : daysPick(v, { who: key, except: p.id, site: p.project_id, title: mineToo ? 'Tes jours' : 'Ses jours' })) + `<h3 class="et-h3">${mineToo ? 'Tes' : 'Ses'} tâches</h3>` + list + (p.state === 'verifie' ? btn('Le faire revenir', () => openPlan([key], p.project_id), { k: 'again' }) : v.tasks ? taskPick(v, p.project_id, p) : btn('+ Ajouter des tâches', () => { v.tasks = true; paint(); }, { k: 'tasks' }))
        + (day || coming.length ? `<h3 class="et-h3">Un imprévu\u00a0?</h3><div class="et-tools">${day ? btn(out ? `Ne vient pas ${E.dayShort(day, t)}` : `Pas là ${E.dayShort(day, t)}`, absent, { k: 'absent' }) : ''}${ahead.length ? btn('Décaler', () => go({ name: 'slide', id: p.id, week: mondayOf(ahead[0].d), to: null }), { k: 'slide' }) : ''}${!out && ahead.length ? btn(mineToo ? 'Me faire remplacer' : 'Remplacer par…', () => go({ name: 'swap', id: p.id, day: v.day && v.day > from && upTo(p, v.day).length ? v.day : from }), { k: 'swap' }) : ''}</div>` : '')
        + (ahead.length || !all.length ? btn(all.some(x => x.d < from) ? 'Retirer les jours à venir' : 'Retirer du planning', remove, { cls: 'et-link mid pl-bad', k: 'remove' }) : '');
      if (!changed) return { title, body };
      if (!want.length && !v.take.size && !v.add.length && !out) return { title, body, main: ['Choisis un jour', () => {}, true] };
      const x = make(''), no = { label: 'Annuler', run: () => { v.days = asMap(all); v.take.clear(); v.add = []; v.tasks = false; paint(); } };
      if (x.r.busy) { const y = make('move'); return { title, body, strong: `${mineToo ? 'Tu es' : `${who} est`} déjà ${clashText(x.r.busy)}.`, note: sideNotes(y.r, p.project_id, want).join(' '), main: [mineToo ? 'Me déplacer ici' : `Déplacer ${who} ici`, b => gesture(b, y.g)], more: [no] }; }
      return { title, body, note: moved ? sideNotes(x.r, p.project_id, want).join(' ') : '', main: ['Enregistrer', b => { if (written(v)) { const y = make(''); return y.g ? gesture(b, y.g) : paint(); } gesture(b, x.g); }], more: [no] };
    },
    // il en reste, ou il n'est pas venu : ce qui reste, et quand il revient
    again: (m, v) => { const p = m0(v.id); if (!p) return { title: "Ce passage n'existe plus.", body: '' }; const who = whoName(p), done = tasksOf(p).filter(t => t.done), t = m.today, past = p.days.filter(x => x.d <= t), van = planCan('contractors');
      // un collegue a ajoute ou retire un jour pendant ce temps : on le suit
      p.days.forEach(x => { if (v.had.has(x.d)) return; v.had.add(x.d); if (x.d > t) v.days[x.d] = x.s || 'jour'; else v.came.add(x.d); }); [...v.had].forEach(d => { if (!E.isHere(p, d)) { v.had.delete(d); delete v.days[d]; v.came.delete(d); } });
      if (v.step === 'tasks') return { title: "Qu'est-ce qui reste à faire\u00a0?", body: `<div class="et-pills col">${done.map(x => `<button type="button" class="et-pill" aria-pressed="${v.left.has(x.id)}" data-et="${on(() => { if (!v.left.delete(x.id)) v.left.add(x.id); paint(); })}" data-k="l:${esc(x.id)}">${esc(x.title)}</button>`).join('')}</div>${none('Ce que tu ne touches pas reste fait.')}`,
        main: ['Continuer', b => { const next = () => { v.step = 'days'; paint(true); }; if (!v.left.size) return next(); gesture(b, { ...once(v, ['left', [...v.left]], () => G.review(p, 'reprendre', { open: [...v.left] }, `${plural(v.left.size, 'tâche')} à reprendre.`)), after: next }); }] };
      const days = asDays(v.days).filter(x => x.d >= t), came = past.filter(x => v.came.has(x.d)), put = r => G.passages(r, r.note, { after: leave(ui.back[ui.back.length - 1]?.name === 'passage' ? 2 : 1) });
      const back2 = () => once(v.r1 ||= {}, ['back', days, [...v.came]], () => put({ ...E.change({ ...world(), p, want: { days: [...came.filter(x => !days.some(y => y.d === x.d)), ...days], state: 'prevu' } }), note: `${who} revient ${days.length === 1 ? E.dayWord(days[0].d, t) : `: ${span(days)}`}.` }));
      const later2 = () => once(v.r2 ||= {}, ['unsure', [...v.came]], () => put({ ...E.unsure({ ...world(), p, days: came }), note: `${who} : date à fixer.` }));
      return { title: v.kind === 'absent' ? `${who} n'est pas venu` : `${who} revient quand\u00a0?`, body: (v.kind === 'absent' && past.length > 1 ? `<h3 class="et-h3">Les jours où il est venu</h3><div class="et-pills">${past.map(x => `<button type="button" class="et-pill" aria-pressed="${v.came.has(x.d)}" data-et="${on(() => { if (!v.came.delete(x.d)) v.came.add(x.d); paint(); })}" data-k="c:${x.d}">${esc(E.cap(E.dayShort(x.d, t)))} ${dateOf(x.d).getDate()}</button>`).join('')}</div>` : '') + (van ? daysPick(v, { who: whoKey(p), except: p.id, title: 'Il revient quels jours\u00a0?' }) : para(days.length ? `Encore prévu ${esc(span(days))}.` : "Ton offre ne permet plus de fixer de nouveaux jours à un intervenant. Je note qu'il doit revenir, sans date.")),
        ...(!van && !days.length ? { main: ['Noter, date à fixer', b => gesture(b, later2())] } : { main: [days.length ? `Il revient ${days.length === 1 ? E.dayWord(days[0].d, t) : `${days.length} jours`}` : 'Choisis un jour', b => gesture(b, back2()), !days.length], more: van ? [{ label: days.length ? 'Retirer ces jours, date à fixer' : 'Je ne sais pas encore', run: b => gesture(b, later2()) }] : [] }) }; },
    last: (m, v) => { const p = m0(v.id); if (!p) return { title: "Ce passage n'existe plus.", body: '' }; return { title: `Tout est fini pour ${whoName(p)} à ${where(p.project_id)}\u00a0?`, body: para('Si oui, sa ligne passe dans « Terminé, à payer ».'), main: ['Oui, à payer', b => payNow(b, p)], more: [{ label: 'Non, il revient', run: () => { ui.view = ui.back.pop() || calm; openPlan([whoKey(p)], p.project_id); } }, { label: 'Plus tard', run: back }] }; },
    // quelqu'un de l'équipe prend la place
    swap: (m, v) => { const p = m0(v.id); if (!p) return { title: "Ce passage n'existe plus.", body: '' }; const days = upTo(p, v.day), who = called(whoKey(p));
      return { title: `Qui remplace ${p.user_id === me ? 'toi' : who}\u00a0?`.replace('remplace toi', 'te remplace'), body: para(`${esc(where(p.project_id))} · ${esc(span(days))}. La personne choisie reprend aussi les tâches qui restent.`) + `<div class="et-pills">${m.people.filter(x => x.id !== p.user_id).map(x => { const hit = days.filter(d => E.onDay(h.passages, d.d).some(y => y.p.user_id === x.id && y.p.project_id !== p.project_id && E.clash(y.s, d.s || 'jour')));
        return `<button type="button" class="et-pill pl-pill" data-et="${on(b => { const g = once(v, ['swap', x.id], () => { const r = E.replaceBy({ ...world(), p, user_id: x.id, from: v.day }); return r.busy ? null : G.passages(r, `${x.id === me ? `Tu remplaces ${who}` : p.user_id === me ? `${called(`u:${x.id}`)} te remplace` : `${called(`u:${x.id}`)} remplace ${who}`} : ${span(days)}.`, { after: leave(2) }); }); if (g) gesture(b, g); })}" data-k="s:${esc(x.id)}"${hit.length ? ' disabled' : ''}>${esc(memberName(x.id))}<span>${hit.length ? `déjà pris ${esc(E.dayShort(hit[0].d, m.today))}` : 'libre'}</span></button>`; }).join('')}</div>${none("Quelqu'un est déjà pris ? Déplace-le d'abord avec « Placer quelqu'un ».")}` }; },
    // decaler un passage : toucher son nouveau premier jour, la duree est gardee
    slide: (m, v) => { const p = m0(v.id), t = m.today; if (!p) return { title: "Ce passage n'existe plus.", body: '' }; const next = upTo(p, E.fromDay(t, clock())), from = next[0]?.d; if (!from) return { title: "Il n'y a plus de jour à décaler.", body: '' };
      const days = v.to && v.to !== from ? E.slide(p.days, from, E.gapBetween(from, v.to), t) : null, x = days && once(v, ['slide', v.to], () => { const r = E.change({ ...world(), p, want: { days } }); return { r, g: r.busy ? null : G.passages(r, `${called(whoKey(p))} : ${where(p.project_id)}, ${span(days.filter(y => y.d >= t))}.`, { after: leave(2) }) }; }), b0 = x?.r.busy?.[0];
      return { title: `${called(whoKey(p))} : quel est le nouveau premier jour\u00a0?`, body: para(`Prévu : ${esc(span(next))}. Le nombre de jours ne change pas.`) + `<div class="et-row"><h3 class="et-h3">${E.cap(dateOf(addDays(v.week, 3)).toLocaleDateString('fr-FR', { month: 'long' }))}</h3>${arrows(v, 'week')}</div>` + dayStrip(v, { who: whoKey(p), except: p.id, tap: d => { v.to = d; paint(); }, on: d => days ? days.some(y => y.d === d) : E.isHere(p, d) }) + (days ? para(`Devient : <b>${esc(span(days.filter(y => y.d >= t)))}</b>.`) : ''),
        strong: b0 ? `Impossible : déjà à ${where(b0.project_id)} ${E.dayWord(b0.d, t)}.` : '', note: x && !b0 ? sideNotes(x.r, p.project_id, days).join(' ') : '', main: [days ? 'Décaler' : 'Touche un jour', b => gesture(b, x.g), !days || !!b0] }; },
    // decaler tout un chantier
    shift: (m, v) => { const p = proj(v.id), t = m.today; if (!p) return { title: "Ce chantier n'existe plus.", body: '' }; v.from ||= E.fromDay(t, clock());
      v.pick ||= new Set(h.passages.filter(x => x.project_id === v.id && x.user_id && upTo(x, v.from).length).map(x => x.id)); v.was ||= shiftSig(v);
      if (m.bad('assignments')) return { title: `Décaler ${p.name}`, body: oops('assignments') };
      const r = once(v, ['calc', v.gap, [...v.pick]], () => E.shiftSite({ ...world(), site: v.id, from: v.from, gap: v.gap, pick: v.pick })), n = r.rows.filter(x => !x.hit && !x.still && v.pick.has(x.p.id)).length, g = () => once(v.r1 ||= {}, ['shift', v.gap, [...v.pick]], () => G.passages(r, `${plural(n, 'passage')} décalé${n > 1 ? 's' : ''} sur ${p.name}.`, { after: v.gone ? () => { leave()(); v.gone(); } : leave() })), by = v.gap.week ? v.gap.week * 7 : v.gap.work;
      return { title: v.asked ? 'Décaler aussi les passages\u00a0?' : `Décaler ${p.name}`, body: (v.asked ? para(`Tu as changé les dates de ${esc(p.name)}. Coche ceux qui suivent.`) : seg('De combien', [[1, '1 jour'], [2, '2 jours'], [7, '1 semaine'], [-1, '1 jour plus tôt']], by, (b, k) => { v.gap = Math.abs(k) === 7 ? { week: k / 7 } : { work: k }; paint(); }, 'by'))
        + (r.rows.length ? `<div class="et-pills col">${r.rows.map(({ p: x, days, hit, still }) => `<button type="button" class="et-pill pl-wide" aria-pressed="${!hit && !still && v.pick.has(x.id)}" data-et="${on(() => { if (!v.pick.delete(x.id)) v.pick.add(x.id); paint(); })}" data-k="x:${esc(x.id)}"${hit || still ? ' disabled' : ''}>${esc(whoName(x))}<span>${still ? `${esc(span(upTo(x, v.from)))} : ne peut pas commencer plus tôt` : hit ? `déjà à ${esc(where(hit.project_id))} ${esc(E.dayWord(hit.d, t))} : ses jours ne bougent pas` : `${esc(span(upTo(x, v.from)))} devient ${esc(span(days.filter(y => y.d >= v.from || !x.days.some(z => z.d === y.d))))}${x.contractor_id ? ". Appelle-le avant." : ''}`}</span></button>`).join('')}</div>` : none('Personne de prévu sur ce chantier.')),
        main: [n ? `Décaler ${plural(n, 'passage')}` : 'Touche qui décaler', b => gesture(b, g()), !n], more: v.asked ? [{ label: 'Ne rien décaler', run: () => host.closest('[data-modal]')?.remove() }] : [] }; },
    // terminer un chantier qui a encore des jours prevus
    close: (m, v) => { const p = proj(v.id), t = m.today; if (!p) return { title: "Ce chantier n'existe plus.", body: '' }; if (m.bad('assignments')) return { title: p.name, body: oops('assignments') }; const r = once(v.r1 ||= {}, ['clear'], () => E.clearSite({ ...world(), site: v.id, from: addDays(t, 1) }));
      // le meme envoi tant qu'on ne sait pas s'il est passe ; un nouveau sinon
      v.was ||= isShut(p) ? 'en_cours' : p.status; const end = b => gesture(b, v.g ||= { ...G.finish(p, v.was), done: (ok, note) => { if (ok || !note?.retry) v.g = null; } });
      if (!r.count) return { title: `Terminer ${p.name}\u00a0?`, body: para('Plus aucun jour prévu.'), main: ['Terminer le chantier', end], more: [{ label: 'Annuler', run: back }] };
      return { title: r.count > 1 ? `${r.count} jours encore prévus sur ${p.name}` : `Un jour encore prévu sur ${p.name}`, body: para(`${esc(E.list([...new Set(h.passages.filter(x => x.project_id === v.id && upTo(x, addDays(t, 1)).length).map(x => whoName(x, true)))]))}. Si le chantier est terminé, ces jours s'en vont du planning.`), main: ['Les retirer et terminer', end], more: [{ label: 'Annuler', run: back }] }; },
  };
  const payNow = (b, p) => gesture(b, { ...once(ui.view, ['pay', p.id], () => G.review(p, 'ok', { last: true }, `${whoName(p)} a fini à ${where(p.project_id)}. C'est à payer.`)), after: leave(ui.view.name === 'last' && ui.back[ui.back.length - 1]?.name === 'passage' ? 2 : 1) });
  const openShift = (id, more = {}) => go({ name: 'shift', id, gap: { work: 1 }, ...more });
  const shiftSig = v => JSON.stringify([v.gap, [...(v.pick || [])].sort()]);
  const finishSite = async (b, p) => {
    if ((ui.sending || ui.slides.size) && !(await flush())) return; if (locked()) return;
    wait(b, 'Je vérifie…'); const ok = await readSite(p.id) && !loadFailed.has('assignments'); free(); ui.until = 0; if (!host.isConnected) return;
    if (!ok) { ui.note = { text: "Je n'ai pas pu lire tout le planning de ce chantier. Réessaie quand ça capte." }; tell(ui.note.text); return paint(); }
    return h.passages.some(x => x.project_id === p.id && upTo(x, addDays(todayISO(), 1)).length) ? go({ name: 'close', id: p.id }) : gesture(b, G.finish(p)); };
  // le dernier chantier choisi donne aussi les taches proposees : en changer les oublie
  const pickSite = (v, id) => { if (v.site !== id) v.take.clear(); if (!v.site) v.trail.push('site'); v.site = id; v.ask = null; paint(true); };

  // tout le reste d'un chantier : photos, intervenants et prix, materiel, fiche
  const siteDoors = (p, m) => { const n = (cache.project_contractors || []).filter(l => l.project_id === p.id).length, buy = m.materials.filter(x => x.project_id === p.id && x.status === 'a_commander').length, door = (k, label, sub, fn) => `<button type="button" class="et-door" data-et="${on(fn)}" data-k="${k}"><b>${label}</b><span>${esc(sub)}</span></button>`, leaveTo = fn => () => { host.closest('[data-modal]')?.remove(); fn(); };
    return `<div class="et-doors">${m.active.some(x => x.id === p.id) ? '' : door('notes', 'Photos et journal', '', () => openNotesModal(p))}${m.van ? door('crew', 'Intervenants et prix', n ? plural(n, 'intervenant') : '', () => openProjectContractors(p, () => app.refresh().then(paint).catch(() => {}))) : ''}${door('stuff', 'Matériel', buy ? `${buy} à commander` : '', leaveTo(() => navigate('materials', p.id)))}${manager ? door('edit', 'Modifier le chantier', 'nom, dates, client, prix', leaveTo(() => openProjectModal(proj(p.id)))) : ''}</div>`; };
  const SHEETS = { ...PLAN_SHEETS,
    list: m => ({ title: 'Tous les bâtiments', body: [
        ['todos', 'Bureau', m.bad('todos') ? 'pas lu' : m.open.length ? `${plural(m.open.length, 'tâche')}${m.late.length ? `, ${m.late.length} en retard` : ''}` : 'rien en attente'],
        ['materials', 'Dépôt', m.bad('materials') ? 'pas lu' : m.toOrder.length ? `${m.toOrder.length} à commander` : m.ordered.length ? `${m.ordered.length} en commande` : 'rien à commander'],
        ['tools', 'Atelier', m.bad('tools') ? 'pas lu' : m.broken.length ? `${m.broken.length} à réparer` : 'tout est en état'],
        ['planning', 'Planning', m.bad('assignments') ? 'pas lu' : manager ? `${m.crowd(m.today) || 'personne'} ${m.crowd(m.today) > 1 ? 'placés ' : m.crowd(m.today) ? 'placé ' : ''}aujourd'hui` : E.list(m.mine(m.today).map(x => x.site.name)) || "rien pour toi aujourd'hui"],
        ...(m.books ? [['accounting', 'Comptabilité', 'tickets et factures']] : []),
        ...m.active.map(p => [`site:${p.id}`, p.name, floorWords(p)]),
        ...(m.active.length ? [] : [['projects', 'Chantiers', 'aucun en cours']]),
        ['messages', 'Messages', m.fresh.length ? `${m.fresh.length} ${m.fresh.length > 1 ? 'nouveaux' : 'nouveau'}` : m.board ? vShort(m.board.title, 26) : 'rien au panneau'], ['rewards', 'Trophées', m.r ? `${m.r.trophies.length} sur ${TROPHIES.length}` : ''],
        ...(manager ? [['team', 'Équipe', plural(m.members.length, 'personne')]] : []), ...(m.van ? [['contractors', 'Intervenants', 'sous-traitants et prix']] : []), ['delivered', 'Chantiers livrés', String(m.nDone || 'aucun')],
      ].map(([key, name, sub]) => `<button type="button" class="et-door" data-et="${on(() => go(sheetOf(key)))}" data-k="door:${esc(key)}"><b>${esc(name)}</b><span>${esc(sub)}</span></button>`).join('') }),
    todos: m => ({ title: 'Bureau · Les tâches', page: 'todos', body: m.bad('todos') ? oops('todos')
        : para(m.open.length ? `${plural(m.open.length, 'tâche')} à faire${m.late.length ? `, dont <b class="text-rose-300">${m.late.length} en retard</b>` : ''}${m.dueToday.length ? `, ${m.dueToday.length} pour aujourd'hui` : ''}.` : 'Aucune tâche en attente.') + todoLines('todos', m.open, m, 25) + addBtn(m.sites[0]?.id) }),
    materials: m => ({ title: 'Dépôt · Matériel', page: 'materials', body: m.bad('materials') ? oops('materials') : (() => { const ids = keep('mat', [...m.toOrder, ...m.ordered]);
        return para(m.toOrder.length ? `${plural(m.toOrder.length, 'commande')} à passer.${m.ordered.length ? ` ${m.ordered.length} en route.` : ''}` : m.materials.length ? `Rien à commander.${m.ordered.length ? ` ${plural(m.ordered.length, 'article')} en route.` : ''}` : `Le dépôt est vide. À ranger ici : ${esc(m.T.fournitures.toLowerCase())}.`)
          + ids.slice(0, 25).map(id => m.materials.find(x => x.id === id)).filter(Boolean).map(a => matLine(a, m)).join('') + rest(ids.length - 25, 'autre') + (m.stock.length ? none(`En stock : ${plural(m.stock.length, 'article')}.`) : ''); })() }),
    tools: m => ({ title: 'Atelier · Outillage', page: 'tools', body: m.bad('tools') ? oops('tools') : (() => { const ids = keep('tools', m.broken);
        return para(m.broken.length ? `${plural(m.broken.length, 'outil')} à réparer ou à remplacer.` : m.tools.length ? 'Tout est en état.' : `Aucun outil enregistré. À ranger ici : ${esc(m.T.outils.toLowerCase())}.`)
          + ids.map(id => m.tools.find(x => x.id === id)).filter(Boolean).map(t => { const key = `tool:${t.id}`; return line(esc(t.name), esc([t.status === 'ok' ? '' : TOOL_STATUS[t.status]?.[0], TOOL_LOCATIONS[t.location]].filter(Boolean).join(' · ')),
              t.status === 'ok' ? undoLine(key) || vTag('En état', 'green') : manager ? btn(t.status === 'hs' ? 'Remis en service' : 'Réparé', b => gesture(b, G.tool(t)), { cls: 'et-btn sm go', k: key, aria: `${t.status === 'hs' ? 'Remis en service' : 'Réparé'} : ${t.name}` }) : vTag(esc(TOOL_STATUS[t.status]?.[0] || 'À réparer'), t.status === 'hs' ? 'rose' : 'orange'), key); }).join(''); })() }),
    // le planning depuis le village : aujourd'hui et le jour travaille suivant
    planning: (m, v) => {
      const t = m.today, days = [t, nextDay(t)], day = days.includes(v.day) ? v.day : t, tabs = `<div class="et-tabs" role="tablist">${days.map(d => `<button type="button" role="tab" aria-selected="${d === day}" data-et="${on(() => { v.day = d; ui.rows = {}; ui.ids = {}; paint(); })}" data-k="day:${d}">${esc(d === t ? "Aujourd'hui" : d === addDays(t, 1) ? 'Demain' : fmtDay(d))}</button>`).join('')}</div>`;
      if (m.bad('assignments')) return { title: 'Planning', page: 'planning', cta: 'Ouvrir la semaine', body: oops('assignments') };
      return { title: 'Planning', page: 'planning', cta: 'Ouvrir la semaine', day, body: tabs + (manager ? btn("Placer quelqu'un", () => openPlan([], null, { days: soon(day) }), { cls: 'et-btn go', k: 'place' }) : '') + dayBody(m, day) };
    },
    give: (m, v) => { const x = m.todos.find(y => y.id === v.id); if (!x) return { title: 'Cette tâche n\'existe plus.', body: '' };
      // confiee depuis la file, c'est regle pour aujourd'hui : la carte ne revient que demain si la tache est toujours en retard
      const queued = v.queued ??= ui.back[ui.back.length - 1]?.name === 'queue', held = (g, n = 1) => { const key = `todo:${x.id}`; return { ...g, row: null, queued, apply: r => { if (queued) setLater(`hold:${key}`, true); return g.apply(r); }, revert: r => { if (queued) setLater(`hold:${key}`, false); g.revert(r); }, after: leave(n) }; };
      // la tache a ete retiree du lot en route : elle n'est confiee a personne, sa carte reste
      const wrap = (g, take) => take.has(x.id) ? held(g, 2) : { ...g, after: leave(2) }, mineIs = y => x.passage_id === y.id; if (x.passage_id && !m0(x.passage_id)) siteRead(x.project_id);
      const give = (b, id) => (x.assigned_to || null) === id ? back() : gesture(b, held(G.todoSet(x, 'assigned_to', id, id ? `Confié à ${id === me ? 'toi' : firstName(id)} : ${x.title}` : `Confié à personne en particulier : ${x.title}`)));
      const join = (b, p) => mineIs(p) ? back() : gesture(b, held(once(v, ['join', p.id], () => G.passages(E.change({ ...world(), p, want: { take: [x.id] } }), `${whoName(p, true)}, ${span(upTo(p).length ? upTo(p) : p.days)} : ${x.title}`))));
      const site = x.project_id && m.active.some(p => p.id === x.project_id), coming = test => site ? visitsOf(p => p.project_id === x.project_id && test(p) && p.state !== 'verifie') : [];
      const door = (k, name, sub, fn, here) => `<button type="button" class="et-door${here ? ' here' : ''}" data-et="${on(fn)}" data-k="${esc(k)}"><b>${name}</b><span>${esc(sub)}</span></button>`;
      return { title: `« ${x.title} » : qui s'en occupe\u00a0?`, body: m.people.map(p => door('to:' + p.id, esc(memberName(p.id)) + (p.id === me ? ' <small>(toi)</small>' : ''), x.assigned_to === p.id ? 'déjà confiée' : ROLE_LABELS[p.role] || '', b => give(b, p.id), x.assigned_to === p.id)
          + coming(y => y.user_id === p.id).slice(0, 1).map(y => door('with:' + y.id, `<small>Avec son passage</small> ${esc(span(upTo(y)))}`, mineIs(y) ? 'déjà confiée' : '', b => join(b, y), mineIs(y))).join('')).join('')
        + (m.van && site ? `<h3 class="et-h3">Intervenants</h3>${(cache.contractors || []).map(c => { const y = coming(q => q.contractor_id === c.id)[0]; return door('c:' + c.id, esc(c.name), y && mineIs(y) ? 'déjà confiée' : y ? E.cap(span(upTo(y).length ? upTo(y) : y.days)) : 'choisir ses jours', b => y ? join(b, y) : openPlan([`c:${c.id}`], x.project_id, { take: [x.id], wrap }), y && mineIs(y)); }).join('')}${btn('+ Nouvel intervenant', () => { openPlan([], x.project_id, { take: [x.id], only: 'c', wrap }); ui.view.neu = true; paint(); }, { k: 'neu' })}` : '')
        + btn('Personne en particulier', b => give(b, null), { k: 'nobody' }) }; },
    site: (m, v) => { const p = m.active.find(x => x.id === v.id), shut = !p && proj(v.id);
      // devis, termine ou archive : plus rien a faire avancer, mais ses photos, ses prix et sa fiche restent la
      if (shut) return { title: shut.name, page: 'projects', cta: 'Voir tous les chantiers', body: para(esc(E.cap([STATUS_LABELS[shut.status], shut.end_date && isShut(shut) ? `fin le ${E.dayMonth(shut.end_date, m.today)}` : ''].filter(Boolean).join(' · ')))) + (projectAddress(shut) ? `<div class="et-tools">${link('Y aller', mapUrl(shut), true)}${manager && shut.client_phone ? link('Appeler le client', `tel:${encodeURIComponent(shut.client_phone)}`) : ''}</div>` : '') + siteDoors(shut, m) };
      if (!p) return { title: "Ce chantier n'existe plus.", page: 'projects', cta: 'Voir tous les chantiers', body: '' };
      const own = m.open.filter(t => t.project_id === p.id), who = m.placed(m.today).filter(a => a.project_id === p.id).map(a => a.user_id === me ? 'toi' : whoName(a.p, true)), next = visitsOf(x => x.project_id === p.id), way = m.ordered.filter(x => x.project_id === p.id), got = m.materials.filter(x => x.project_id === p.id && x.status === 'livre');
      return { title: siteTitle(p), page: 'projects', cta: 'Voir tous les chantiers', body: para(`${roughly(p) > 0 ? `<b>${esc(E.cap(E.percentWords(roughly(p))))}${roughly(p) < 100 ? ' fait' : ''}.</b> ` : ''}${esc(goalOf(p))}`) + `<div class="et-tools">${photoBtn(p)}${btn('Journal', () => openNotesModal(proj(p.id)), { k: 'notes', aria: 'Photos et journal du chantier' })}${projectAddress(p) ? link('Y aller', mapUrl(p), true) : ''}${manager && p.client_phone ? link('Appeler le client', `tel:${E.dial(p.client_phone)}`) : ''}</div>`
        + siteWork(p, m, own)
        + (m.bad('assignments') ? line('Qui vient', 'planning pas lu') : manager ? `<div class="et-row"><h3 class="et-h3">Qui vient</h3>${btn("Placer quelqu'un", () => openPlan([], p.id), { cls: 'et-btn sm go', k: 'place' })}</div>${next.slice(0, 4).map(x => passLine(x, m)).join('') || (siteRead(p.id) ? none('Personne de prévu.') : '')}${siteWait(p.id)}${next.length > 4 ? btn(`Voir les ${next.length}`, () => go({ name: 'visits', id: p.id }), { k: 'visits' }) : ''}`
          : line("Prévus aujourd'hui", who.length ? esc(E.cap(E.list(who))) : 'Personne') + btn('Qui vient', () => go({ name: 'visits', id: p.id }), { k: 'visits', aria: `Qui vient sur ${p.name}` }))
        + siteDoors(p, m)
        + (way.length ? line('Attendu', esc(way.map(x => x.name + (x.needed_by ? `, ${E.dayWord(x.needed_by, m.today)}` : '')).join(' · '))) : '') + (got.length ? line('Livré', esc(got.slice(0, 6).map(x => x.name).join(' · '))) : '')
        + (projectAddress(p) ? line('Adresse', esc(projectAddress(p))) : '') }; },
    add: (m, v) => ({ title: v.project ? `À faire sur ${where(v.project)}` : 'Ajouter des tâches', body: `
        <div class="et-dict"><textarea data-add="text" data-k="add-text" rows="3" class="et-field" aria-label="Les tâches, une par ligne" placeholder="Une tâche par ligne. Ou dicte : rails du salon, plaques du couloir, bandes">${esc(ui.draft)}</textarea><div data-add="mic"></div></div><div data-add="seen"></div>
        ${v.fixed ? '' : `<label class="et-lab">Chantier<select data-add="project" data-k="add-project" class="et-field">${m.active.map(p => `<option value="${esc(p.id)}"${p.id === v.project ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}<option value=""${v.project ? '' : ' selected'}>Tâche générale</option></select></label>`}
        ${v.project && projectSteps(v.project).length ? `<label class="et-lab">Nature des travaux<select data-add="step" data-k="add-step" class="et-field">${projectSteps(v.project).map(x => `<option value="${esc(x.id)}"${x.id === stepFor(v) ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}<option value=""${stepFor(v) ? '' : ' selected'}>Aucune (administratif, commande…)</option></select></label>` : ''}`,
      main: [addLabel(), b => submitAdd(b, v)], more: [] }),
    // choisir les natures de travaux
    works: (m, v) => { const p = m.active.find(x => x.id === v.id); if (!p) return { title: 'Ce chantier n\'est plus en cours.', body: '' };
      const has = p.steps.map(x => x.name), c = E.stepChoices(p.trade || state.company?.trade, has), room = E.MAX_STEPS - has.length, known = [...c.trade, ...c.all].map(x => x[0]), extra = [...v.pick].filter(([n]) => !known.includes(n));
      const pill = ([n, w]) => `<button type="button" class="et-pill" aria-pressed="${v.pick.has(n)}" data-et="${on(() => { ui.note = null; if (!v.pick.delete(n)) pickWork(v, n, w); paint(); })}" data-k="w:${esc(n)}">${esc(n)}</button>`;
      const group = (title, list, k) => list.length ? `<div class="et-head"><h3 class="et-h3">${title}</h3>${btn('Prendre toute la liste', () => { ui.note = null; list.every(([n, w]) => pickWork(v, n, w)); paint(); }, { cls: 'et-link', k: 'all-' + k, aria: `Prendre toute la liste : ${title}` })}</div><div class="et-pills">${list.map(pill).join('')}</div>` : '';
      return { title: has.length ? `Quels travaux ajouter sur ${p.name}\u00a0?` : `Quels travaux sur ${p.name}\u00a0?`, body: (room <= 0 ? para('12 travaux au plus par chantier.') : group('Ton métier', c.trade, 'trade') + group('Tous travaux', c.all, 'every') + (extra.length ? `<h3 class="et-h3">Ajoutés</h3><div class="et-pills">${extra.map(pill).join('')}</div>` : '')
          + `<label class="et-lab">Autre : écris ou dicte<span class="et-dict"><input type="text" maxlength="60" class="et-field" data-works="text" data-k="works-text" value="${esc(v.text || '')}" autocomplete="off"><span data-works="mic"></span>${btn('Ajouter', () => { typed(v); paint(); }, { k: 'works-add' })}</span></label>`),
        main: [v.pick.size ? `C'est bon (${v.pick.size})` : "C'est bon", b => { if (locked()) return; if (!typed(v)) return paint(); if (!v.pick.size) return; if (!has.length && (p.status === 'en_cours' || begun(p))) { ui.until = performance.now() + 600; return go({ name: 'where', id: v.id, pick: v.pick, at: {} }); } saveWorks(b, v); }, !v.pick.size && !(v.text || '').trim()] }; },
    // un chantier deja commence : ou en est chaque partie
    where: (m, v) => ({ title: 'Où en est chaque partie\u00a0?', body: para(`Ce que tu ne touches pas reste «\u00a0Pas commencé\u00a0».${m.active.find(x => x.id === v.id)?.floor ? ' Les étages déjà posés restent.' : ''}`) + [...v.pick.keys()].map(n => `<div class="et-line col"><b>${esc(n)}</b>${seg(n, [[0, 'Pas commencé'], [50, 'En cours'], [100, 'Fini']], v.at[n], (b, x) => { v.at[n] = x; paint(); }, 'at:' + n)}</div>`).join(''),
      main: ['Enregistrer', b => saveWorks(b, v), !Object.keys(v.at).length] }),
    steps: (m, v) => { const p = m.active.find(x => x.id === v.id), list = p?.steps || [];
      return { title: 'Modifier les travaux', body: para("Un gros morceau compte deux fois plus qu'un moyen.") + list.map(x => `<div class="et-line col"><span class="et-row"><b>${esc(x.name)}</b>${btn('Retirer', () => go({ name: 'drop', id: v.id, user: x.id }), { cls: 'et-link', k: 'drop:' + x.id, aria: `Retirer ${x.name}` })}</span>${seg(`Taille : ${x.name}`, [[1, 'Petit'], [2, 'Moyen'], [4, 'Gros']], x.weight, (b, w) => { if (w !== x.weight) gesture(null, G.weight(v.id, x, w)); }, 'size:' + x.id)}</div>`).join('')
        + (p && list.length < E.MAX_STEPS ? btn('+ Ajouter des travaux', () => go({ name: 'works', id: v.id, pick: new Map(), text: '' }), { k: 'more' }) : '') }; },
    drop: (m, v) => { const x = projectSteps(v.id).find(y => y.id === v.user); if (!x) return { title: 'Cette partie n\'existe plus.', body: '' };
      return { title: `Retirer ${x.name}\u00a0?`, body: para(`${x.count ? `${x.count > 1 ? `Ses ${x.count} tâches restent` : 'Sa tâche reste'}, sans nature. ` : ''}${projectSteps(v.id).length === 1 ? 'On revient à un seul curseur pour tout le chantier.' : 'Son avancement ne compte plus.'}`), main: ['Retirer', b => gesture(b, G.drop(v.id, x))], more: [{ label: 'Garder', run: back }] }; },
    // ranger les taches sans nature, une partie apres l'autre
    sort: (m, v) => { const list = projectSteps(v.id), x = list[v.n], loose = looseOf(m, v.id); if (!x || !loose.length) return { title: loose.length ? `${loose.length > 1 ? `${loose.length} tâches restent` : 'Une tâche reste'} sans nature.` : 'Tout est rangé.', body: '', main: ['Revenir au chantier', () => { toSite(v.id); paint(true); }] };
      const next = () => { ui.until = performance.now() + 600; ui.view = { ...v, n: v.n + 1, pick: new Set() }; paint(true); };   // un double appui ne saute pas une nature
      return { title: `Touche les tâches de : ${x.name}`, detail: v.n ? '' : `${plural(loose.length, 'tâche')} à ranger.`, body: `<div class="et-pills col">${loose.slice(0, 60).map(t => `<button type="button" class="et-pill" aria-pressed="${v.pick.has(t.id)}" data-et="${on(() => { if (!v.pick.delete(t.id)) v.pick.add(t.id); paint(); })}" data-k="t:${esc(t.id)}">${esc(t.title)}</button>`).join('')}</div>${rest(loose.length - 60, 'autre')}${btn('Le reste plus tard', () => { toSite(v.id); paint(true); }, { cls: 'et-link mid', k: 'sort-later' })}`,
        main: [v.pick.size ? `Ranger ${v.pick.size > 1 ? `ces ${v.pick.size} tâches` : 'cette tâche'}` : 'Aucune, nature suivante', b => v.pick.size ? gesture(b, { ...G.sortIn([...v.pick], x), after: next }) : locked() || next()] }; },
    projects: m => ({ title: 'Chantiers', page: 'projects', cta: 'Ouvrir les chantiers', body: para(m.active.length ? `${plural(m.active.length, 'chantier')} en cours ou planifié${m.active.length > 1 ? 's' : ''}. Chaque tâche cochée et chaque avancée notée font monter l'immeuble.` : 'Aucun chantier en cours. Le terrain est libre.')
        + m.active.map(p => `<button type="button" class="et-door" data-et="${on(() => go(sheetOf(`site:${p.id}`)))}" data-k="door:${esc(p.id)}"><b>${esc(p.name)}</b><span>${floorWords(p)}</span></button>`).join('') + (manager ? btn('Créer un chantier', () => openProjectModal(), { k: 'new' }) : '') }),
    messages: m => ({ title: 'Messages', page: 'messages', cta: 'Lire les messages', body: m.bad('announcements') ? oops('announcements')
        : (m.fresh.length ? para(`${m.fresh.length} ${m.fresh.length > 1 ? 'nouveaux messages' : 'nouveau message'}.`) : m.board ? '' : para('Aucun message au panneau.'))
          + keep('msgs', m.msgs.filter(x => x === m.board || x.pinned || m.fresh.includes(x) || Date.now() - Date.parse(x.created_at) < BOARD_MS).sort((a, b) => (b === m.board) - (a === m.board) || m.fresh.includes(b) - m.fresh.includes(a) || String(b.created_at).localeCompare(String(a.created_at))).slice(0, Math.max(3, m.fresh.length + 1))).map(id => m.msgs.find(x => x.id === id)).filter(Boolean).map(x => msgLine(x, m)).join('')
          + (manager ? btn('Écrire un message', () => MODULES.messages.edit(), { k: 'write' }) : '') }),
    rewards: m => ({ title: 'Salle des trophées', page: 'rewards', cta: 'Voir les trophées', body: m.r ? para(`${esc(journalTitle(m.r))}.`) + line("Trophées de l'équipe", 'Gagnés ensemble, sans classement', vTag(`${m.r.trophies.length} sur ${TROPHIES.length}`, 'amber'))
        + line('Lampadaires du village', "Un par jour de journal, jusqu'à cinq. Ils restent allumés.", vTag(`${m.lit} sur 5`, m.lit ? 'amber' : 'slate')) : para("Les trophées de l'équipe.") }),
    team: m => ({ title: 'Équipe', page: 'team', cta: "Voir l'équipe", body: para(`${plural(m.members.length, 'personne')} dans l'équipe.`) + m.members.slice(0, 8).map(x => line(esc(memberName(x.id)), esc(ROLE_LABELS[x.role] || ''))).join('') + rest(m.members.length - 8, 'autre') }),
    contractors: () => ({ title: 'Intervenants', page: 'contractors', cta: 'Voir les intervenants', body: para("Ton carnet de sous-traitants et d'intervenants, avec leur rôle et leur prix par chantier.") }),
    accounting: () => ({ title: 'Comptabilité', page: 'accounting', cta: 'Ouvrir la comptabilité', body: para("Tes tickets et factures en photo, rangés par type et par mois, prêts à envoyer en PDF au comptable. Toi seul les vois.") + para("Pour en ajouter un : le bouton photo, en bas de l'écran, puis «\u00a0Comptabilité\u00a0».") }),
    delivered: m => { const { nDone, done, nextStep: next, T } = m, left = next ? next.n - nDone : 0, more = nDone - Math.min(done.length, 5), rue = esc(T.rue.replace(/^R/, 'r'));
      return { title: 'Chantiers livrés', page: 'projects', cta: 'Voir les chantiers', body: para(nDone ? `<b>${plural(nDone, 'chantier')} livré${nDone > 1 ? 's' : ''}</b>, ${nDone > 1 ? 'chacun ' : ''}avec sa maison ${esc(T.maison)}, ${rue}. ${next ? `Encore ${left} et ${esc(next.quoi)}.` : 'La rue a passé tous ses paliers, et elle continue de grandir.'}`
            : `Aucun chantier livré pour l'instant. Passe un chantier en « Terminé » : sa maison se posera ici, ${rue}.`)
          + (next ? line('Prochain palier', `${esc(next.nom)}, au ${next.n}${next.n === 1 ? 'er' : 'e'} chantier livré`, vTag(`${nDone} sur ${next.n}`, nDone ? 'amber' : 'slate')) : line('Paliers de la rue', 'Tous atteints', vTag(`${V_STEPS.length} sur ${V_STEPS.length}`, 'green')))
          + done.slice(0, 5).map(p => line(esc(p.name), esc([p.city, p.end_date ? `fin prévue le ${fmtDate(p.end_date)}` : ''].filter(Boolean).join(' · ')), vTag(esc(STATUS_LABELS[p.status] || 'Terminé'), p.status === 'termine' ? 'green' : 'slate'))).join('')
          + (more > 0 ? `<p class="et-none" data-more-done>${done.length ? `Et ${plural(more, 'autre')}, à retrouver dans Chantiers.` : 'À retrouver dans Chantiers.'}</p>` : '') }; },
    // la journee du compagnon : tout est la, a un toucher
    day: m => { const t = m.today, here = m.mine(t), p = here[0]?.site, d = nextDay(t), q = m.mine(d), own = m.own, lost = m.bad('projects') ? 'projects' : m.bad('assignments') ? 'assignments' : '', key = t + here.map(x => x.site.id).join();
      if (ui.dayKey !== key) { ui.ids = {}; ui.rows = {}; ui.dayKey = key; }   // autre jour ou autre chantier : on repart d'une liste propre
      const spot = ({ site, s }) => (here.length > 1 || s !== 'jour' ? `<h3 class="et-h3">${esc([E.SLOTS[s] ? E.cap(E.SLOTS[s]) : '', here.length > 1 ? site.name : ''].filter(Boolean).join(' : '))}</h3>` : '') + (projectAddress(site) ? para(esc(projectAddress(site))) : '') + `<div class="et-tools">${photoBtn(site, here.length > 1)}${projectAddress(site) ? link('Y aller', mapUrl(site), true) : ''}</div>`;
      return { page: own.length > 15 ? 'todos' : '', cta: 'Voir toutes les tâches', short: m.bad('todos') ? 'Ma journée' : own.length ? `${plural(own.length, 'tâche')} pour toi` : 'Rien de noté pour toi', title: lost ? `Je n'ai pas pu lire ${TABLE_WORDS[lost]}.` : here.length > 1 ? `Aujourd'hui, tu es sur ${E.list([...new Set(here.map(x => x.site.name))])}.` : p ? `Aujourd'hui, tu es sur ${p.name}.` : E.offName(t) ? `C'est ${E.offName(t)}.` : "Rien de prévu pour toi aujourd'hui.", body: (lost ? oops(lost) : p ? here.map(spot).join('') : E.offName(t) ? '' : para('Vois avec ton chef.'))
        + (clock() >= E.EVENING && q.length ? para(`<b>${esc(E.cap(E.dayWord(d, t)))}</b> : ${esc(q.map(x => [x.site.name + slotWord(x.s).replace(/^ /, ', '), projectAddress(x.site)].filter(Boolean).join(', ')).join(' ; '))}.`) : '')
        + news(m, true)
        + `<h3 class="et-h3">À faire</h3>` + (m.bad('todos') ? oops('todos') : keep('day', own).length ? todoLines('day', own, m, 15, x => here.length !== 1 || x.project_id !== p.id) : none('Rien de noté pour toi.'))
        + (m.bad('announcements') ? oops('announcements') : news(m, false)) }; },
  };
  const addLabel = () => { const n = Math.min(E.BATCH, E.splitTasks(ui.draft).length); return n > 1 ? `Ajouter les ${n} tâches` : n ? 'Ajouter la tâche' : 'Ajouter des tâches'; };
  // ---------- peindre ----------
  function screen(m) {
    const v = ui.view;
    if (v.name !== 'queue') { ui.card = null; return { ...SHEETS[v.name](m, v), sheet: true }; }
    const all = queue(m), off = E.offName(m.today), handled = ui.done + ui.later;
    ui.card = null;
    const broken = all.find(c => c.kind === 'error');
    if (off && !ui.still && !handled && broken) { ui.card = broken; return { ...card(broken, m), step: E.cap(off), short: 'Pas tout lu' }; }
    if (off && !ui.still && !handled) return { title: `C'est ${off}.`, detail: all.length ? `${plural(all.length, 'chose')} ${all.length > 1 ? "t'attendent" : "t'attend"} ${E.dayShort(nextDay(m.today), m.today)}.` : `Rien ne t'attend. ${fact(m)}`, more: all.length ? [{ label: 'Voir quand même', run: () => { ui.still = true; paint(true); } }] : [], end: true, short: `C'est ${off}` };
    const counts = [ui.done ? `${ui.done} réglée${ui.done > 1 ? 's' : ''}` : '', ui.later ? `${ui.later} pour plus tard` : ''].filter(Boolean).join(', ');
    if (!all.length) { const put = E.setAside(...facts(m));
      return { title: handled ? (ui.later || !ui.done ? `${E.cap(counts)}.` : 'Tout est réglé.') : 'Rien à régler.', detail: [!handled && put ? `${plural(put, 'chose')} de côté jusqu'à demain.` : '', fact(m)].filter(Boolean).join(' '), more: [], end: true, short: 'Rien à régler' }; }
    if (handled >= E.PASS) return { title: `${E.cap(counts)}. Il en reste ${all.length}.`, detail: 'Tu peux t\'arrêter là.', more: [{ label: 'Continuer', run: () => { ui.done = ui.later = 0; paint(true); } }], end: true, short: `${plural(all.length, 'chose')} à régler` };
    const c = all[0]; ui.card = c;
    return { ...card(c, m), step: `${handled + 1} sur ${Math.min(E.PASS, handled + all.length)} · ${c.b.startsWith('site:') ? where(c.b.slice(5)) : PLACES[c.b]}`, short: `${plural(all.length, 'chose')} à régler` };
  }
  const barHtml = () => ui.note ? `<div class="et-bar note"><span>${esc(ui.note.text)}</span>${ui.note.retry ? btn('Réessayer', b => ui.note.retry(b), { cls: 'et-link', k: 'retry' }) : ''}</div>`
    : ui.bar ? `<div class="et-bar"><span>${esc(ui.bar.text)}</span>${ui.bar.undo ? btn('Annuler', b => undo(ui.bar, b), { cls: 'et-link', k: 'undo', aria: `Annuler. ${ui.bar.text}` }) : ''}</div>` : '';
  const speak = () => { if (!ui.say) return; const live = $('#say'); if (live) live.textContent = live.textContent === ui.say ? ui.say + ' ' : ui.say; ui.say = null; };
  // pendant une saisie, seule la barre change : le champ et le clavier restent en place
  function drawBar() { const head = $('.et-head', host); if (!head) return; $('.et-bar', host)?.remove(); head.insertAdjacentHTML('beforebegin', barHtml()); speak(); measure(); }
  function paint(fresh = false) {
    if (host.hidden || state.user?.id !== me) return;
    if (ui.drag) { ui.owed = true; return; }   // un doigt tient le curseur : on repeindra quand il le lache
    const now = todayISO(), held = ui.anchor && slideEl(ui.anchor)?.getBoundingClientRect().top;
    if (ui.today && ui.today !== now) { Object.assign(ui, { done: 0, later: 0, still: false, split: new Set(), bar: null, note: null, rows: {}, ids: {}, full: null}); if (PLANS.includes(ui.view.name) && ui.view !== calm) { ui.view = calm; ui.back = []; } if (calm.name === 'board') calm.day = now; }   // un nouveau jour : on repart de zero
    ui.today = now; ui.fixed = fixed();
    acts = []; bars.clear();
    const m = model(), v = ui.view, was = host.contains(document.activeElement), k = document.activeElement?.dataset?.k, top = $('.et-body', host)?.scrollTop || 0;
    const s = screen(m), id = v.name + (v.key || '') + (v.id || '') + (v.user || '') + (v.day || '') + (v.n ?? '') + (v.ask || '') + (v.step || '') + (ui.card?.key || ''), moved = fresh || id !== painted;
    if (v.name === 'add') v.fixed ??= false;
    // le planning montre le jour choisi jusque dans le village
    const day = s.day || (ui.bar?.show ?? null); if ((h.day || null) !== (day === m.today ? null : day)) { h.day = day === m.today ? null : day; village?.refresh(); }
    const more = s.more || [], bar = barHtml();
    const all = village && v.name !== 'list' ? btn('Tous les bâtiments', () => go({ name: 'list' }), { cls: 'et-link', k: 'all' }) : '', sheet = s.sheet && v !== calm, folded = ui.fold && fixed() && !sheet;   // la journée du compagnon, son écran de départ, se replie aussi
    const grip = village ? `<button type="button" class="et-grip" data-et="${on(() => setFold(!ui.fold))}" data-k="fold" aria-expanded="${!folded}" aria-label="${folded ? `Ouvrir le menu : ${esc(s.short || s.title)}` : 'Réduire le menu'}"><svg width="22" height="12" viewBox="0 0 22 12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 2.5l8 6.5 8-6.5"/></svg>${folded ? `<b>${esc(s.short || s.title)}</b>` : '<span>Réduire</span>'}</button>` : '';
    host.dataset.view = v.name; host.classList.toggle('folded', folded); host.classList.toggle('sheet-mode', !!s.sheet);
    host.innerHTML = folded ? grip : `${sheet ? '' : grip}${bar}
      <div class="et-head"${start && v === calm ? ' hidden' : ''}>${s.sheet && v !== calm ? btn('‹ Retour', back, { cls: 'et-link', k: 'back', aria: 'Retour' }) : `<span class="et-step">${esc(s.step || (v.name === 'day' ? E.cap(E.fullDay(m.today)) : ''))}</span>`}${all}</div>
      <div class="et-body"${s.sheet ? ` data-village-sheet="${esc(v.key || v.name)}"` : ''}><h2 class="et-title" tabindex="-1">${esc(s.title)}</h2>${s.detail ? `<p class="et-detail${s.lines ? ' et-3' : ''}">${esc(s.detail)}</p>` : ''}${s.body || ''}
        ${s.sheet && s.page && !start ? `<button type="button" class="et-btn wide" data-enter data-et="${on(() => navigate(s.page))}" data-k="enter">${esc(s.cta || 'Ouvrir la page complète')}</button>` : ''}</div>
      ${s.main || more.length || s.link ? `<div class="et-foot">${s.strong ? `<p class="et-p" role="alert"><b>${esc(s.strong)}</b></p>` : ''}${s.note ? `<p class="et-none">${esc(s.note)}</p>` : ''}${s.main ? btn(s.main[0], s.main[1], { cls: 'et-main', k: 'main', more: s.main[2] ? ' disabled' : '' }) : ''}${more.length ? `<div class="et-pair">${more.map(x => btn(x.label, x.run, { aria: x.aria || '' })).join('')}</div>` : ''}${s.link ? btn(s.link.label, s.link.run, { cls: 'et-link mid' }) : ''}</div>` : ''}`;
    const body = $('.et-body', host), extra = ui.open && ui.open !== ui.opened && $('.et-line-x', host);
    if (!moved && body) body.scrollTop = top;
    if (moved) host.closest('.sheet')?.scrollTo(0, 0);
    if (!moved && held) nudge(slideEl(ui.anchor)?.getBoundingClientRect().top - held);   // le message arrive au-dessus : « + » reste sous le doigt
    if (extra) { const low = extra.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom; if (ui.fixed && low > 0) body.scrollTop += low + 8; else if (!ui.fixed) extra.scrollIntoView({ block: 'nearest' }); }   // les choix deplies se voient en entier
    ui.opened = ui.open;
    if (v.name === 'add' && !folded) wireAdd(v);
    if (v.name === 'works' && !folded) wireWorks(v);
    if (was && document.activeElement !== host && !host.contains(document.activeElement)) ((!moved && k && [k, `undo:${k}`, k.replace(/^undo:/, '')].map(key => $$('[data-k]', host).find(x => x.dataset.k === key)).find(Boolean)) || $('.et-title', host) || $('[data-k="fold"]', host))?.focus({ preventScroll: true });
    speak();
    measure();
    if (moved && shown) follow(ui.nav); else if (shown) village?.mark(target(), false);
    ui.nav = false; painted = id;
  }
  // apres une relecture : jamais pendant un geste ou une saisie, et un doigt deja en route ne tombe pas sur une autre carte
  function nudge(d) { if (!d) return; const box = [$('.et-body', host), host.closest('.sheet')].find(x => x && x.scrollHeight > x.clientHeight + 1 && getComputedStyle(x).overflowY === 'auto'); if (box) box.scrollTop += d; else if (!fixed()) scrollBy(0, d); }
  function wireWorks(v) {
    const input = $('[data-works="text"]', host); if (!input) return;
    const mic = micButton(input); if (mic) $('[data-works="mic"]', host).appendChild(mic);
    input.addEventListener('input', () => { v.text = input.value; $('.et-main', host).disabled = !v.pick.size && !v.text.trim(); });
    input.addEventListener('keydown', e => { if (e.key !== 'Enter') return; e.preventDefault(); typed(v); paint(); $('[data-works="text"]', host)?.focus(); });
  }
  function repaint() { if (!host.isConnected || ui.busy || ui.slides.size || ui.view.name === 'add' || host.contains(document.activeElement) && document.activeElement.matches('input:not([type="range"]), textarea, select')) return;
    const was = ui.card?.key; paint(); if (ui.card?.key !== was) ui.until = performance.now() + 600; }
  const fixed = () => getComputedStyle(host).position === 'fixed';
  function follow(nav) { village?.mark(target()); cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { if (!village || !host.isConnected) return;
    const head = $('#page')?.previousElementSibling?.getBoundingClientRect().bottom || 0, top = host.getBoundingClientRect().top;
    if (fixed()) { if (!host.classList.contains('folded')) village.reveal(head + 6, top - 6); }   // replié, le village ne bouge pas tout seul
    else if (nav && (top > innerHeight * .6 || top < head)) scrollBy({ top: top - head - 8, behavior: reduced() ? 'auto' : 'smooth' }); }); }   // ecran bas ou couche : l'établi est sous le village, on y descend
  function wireAdd(v) {
    const area = $('[data-add="text"]', host), seen = $('[data-add="seen"]', host), mic = micButton(area, '\n');
    if (mic) $('[data-add="mic"]', host).appendChild(mic);
    const preview = () => { const all = E.splitTasks(ui.draft), main = $('.et-main', host);
      main.textContent = addLabel(); main.disabled = !all.length;
      seen.innerHTML = all.length ? `<div class="et-lab">${plural(all.length, 'tâche')}${all.length > E.BATCH ? `. ${E.BATCH} à la fois, le reste attend ici.` : ''}</div>` + all.map((t, i) => `<div class="et-chip"><span>${esc(t)}</span><button type="button" data-drop="${i}" aria-label="Retirer : ${esc(t)}">×</button></div>`).join('') : ''; };
    const clean = () => { if (ui.note) { ui.note = null; $('.et-bar.note', host)?.remove(); } };   // le texte a change : « Réessayer » enverrait l'ancien
    area.addEventListener('input', () => { ui.draft = area.value; clean(); preview(); });
    seen.addEventListener('click', e => { const b = e.target.closest('[data-drop]'); if (!b || ui.busy) return; ui.draft = E.splitTasks(ui.draft).filter((_, i) => i !== Number(b.dataset.drop)).join('\n'); area.value = ui.draft; clean(); preview(); area.focus(); });
    $('[data-add="project"]', host)?.addEventListener('change', e => { v.project = e.target.value; v.step = undefined; ui.note = null; paint(); });
    $('[data-add="step"]', host)?.addEventListener('change', e => { v.step = e.target.value; lsSet(lastStep(v.project), v.step || '-'); ui.note = null; });
    preview();
  }

  // ---------- place a l'ecran ----------
  const rootCss = document.documentElement.style;
  // un clavier : un champ de l'établi est actif et la page n'est pas agrandie a deux doigts
  function measure() { if (!shown && !start) return;
    rootCss.setProperty('--head-h', `${Math.max(0, Math.round($('#page')?.previousElementSibling?.getBoundingClientRect().bottom || 0))}px`); if (!shown) return; const tab = drawTabbar(village && !host.hidden && fixed() ? host.classList.contains('folded') ? 'folded' : 'open' : null), vv = window.visualViewport, a = document.activeElement,
      typing = vv && vv.scale < 1.05 && host.contains(a) && a.matches('textarea, input, select'), kb = typing ? Math.max(0, innerHeight - vv.height - vv.offsetTop) : 0;
    if (kb > 120) rootCss.setProperty('--tab-h', `${kb}px`); if (kb > 120) rootCss.setProperty('--et-max', `${vv.height - 8}px`); else rootCss.removeProperty('--et-max');
    rootCss.setProperty('--et-h', village && fixed() ? `${host.offsetHeight}px` : '0px'); }
  const sizes = new ResizeObserver(() => measure()); sizes.observe(host);
  const onSize = () => { if (shown && ui.fold && fixed() !== ui.fixed) paint(); else measure(); };   // telephone tourne : l'établi reduit se rouvre
  const views = ['resize', 'scroll']; views.forEach(t => window.visualViewport?.addEventListener(t, measure)); addEventListener('resize', onSize);

  host.addEventListener('click', e => { const b = e.target.closest('[data-et]'); if (b && (!ui.busy || ui.sending) && !b.disabled) acts[Number(b.dataset.et)]?.(b); });
  // les curseurs : « - » et « + » ne sont jamais bloques par l'anti double-appui
  const slideKey = e => e.target.closest?.('[data-sl]')?.dataset.sl;
  host.addEventListener('click', e => { const b = e.target.closest('[data-by]'), key = b && slideKey(e); if (key) slideTo(key, E.stepBy((ui.slides.get(key) || bars.get(key)).value, Number(b.dataset.by))); });
  host.addEventListener('input', e => { if (e.target.type === 'range') slideTo(slideKey(e), Math.round(Number(e.target.value) / 10) * 10); });
  const KEYS = { ArrowRight: 1, ArrowUp: 1, PageUp: 1, ArrowLeft: -1, ArrowDown: -1, PageDown: -1 };   // au clavier, comme « + » et « - »
  host.addEventListener('keydown', e => { if (e.target.type !== 'range' || !(KEYS[e.key] || e.key === 'Home' || e.key === 'End')) return; e.preventDefault(); const key = slideKey(e); slideTo(key, e.key === 'Home' ? 0 : e.key === 'End' ? 100 : E.stepBy((ui.slides.get(key) || bars.get(key)).value, KEYS[e.key])); });
  // les champs des feuilles du planning : gardes dans la vue, « Entrée » vaut le bouton d'a cote
  host.addEventListener('input', e => { if (e.target.dataset.f) ui.view[e.target.dataset.f] = e.target.value; });
  host.addEventListener('keydown', e => { if (e.key !== 'Enter' || !e.target.dataset.ok) return; e.preventDefault(); const f = e.target.dataset.f; $$('[data-k]', host).find(x => x.dataset.k === e.target.dataset.ok)?.click(); if (f === 'text') $(`[data-f="${f}"]`, host)?.focus(); });
  host.addEventListener('pointerdown', e => { if (e.target.type === 'range') { const key = slideKey(e); ui.drag = { key, was: ui.slides.get(key) }; } });
  // le doigt voulait faire defiler la page, pas bouger le curseur : on remet la valeur d'avant
  const drop = e => { const d = ui.drag; if (!d) return; ui.drag = null; if (e.type === 'pointercancel') { if (d.was) ui.slides.set(d.key, d.was); else ui.slides.delete(d.key); drawSlide(d.key); } if (ui.owed) { ui.owed = false; paint(); } if (ui.slides.size) arm(); };
  const away = () => { if (document.visibilityState === 'hidden') { ui.drag = null; flush(); } };
  ['pointerup', 'pointercancel'].forEach(t => addEventListener(t, drop)); document.addEventListener('visibilitychange', away);
  host.addEventListener('keydown', e => { if (e.key === 'Escape' && ui.view !== calm && !ui.busy) { e.preventDefault(); back(); } });
  pick.addEventListener('change', () => { const f = pick.files[0], id = pick.dataset.photo; if (!f) return; pick.value = '';
    openQuickPhoto(f, { projectId: id, stay: p => { ui.note = null; ui.bar = { text: `Photo ajoutée au journal : ${p.name}.` }; tell(ui.bar.text); app.patch(); if (host.isConnected) paint(); } }); });
  if (village) pullable(host, '.et-grip', () => ui.fold, v => { if (!ui.busy || ui.sending) setFold(v); });
  host.addEventListener('shown', () => { shown = true; if (ui.fold) paint(); measure(); follow(); });
  paint(true);
  return {
    paint, repaint, count: () => queue().length, busy: () => ui.busy, dirty: () => { const v = ui.view, sure = same(asDays(v.days || {})); return v.name === 'plan' ? !!(v.who.length && v.site || (v.neuName || '').trim()) : v.name === 'again' ? v.left.size > 0 || sure !== same((m0(v.id)?.days || []).filter(x => x.d > todayISO())) : v.name === 'slide' ? !!v.to : v.name === 'shift' ? !!v.was && v.was !== shiftSig(v) : !!(v.take?.size || v.add?.length || (v.text || '').trim() || v.base && v.days && v.base !== sure); }, place: (site, only = '') => openPlan([], site, { only }), shift: (id, more) => openShift(id, more), see,
    tap(key, keys) { if (ui.busy && !ui.sending) return;
      if (ui.view.name === 'plan' && ui.view.who.length && key.startsWith('site:')) return pickSite(ui.view, key.slice(5));   // on peut aussi toucher l'immeuble
      ui.back = []; go(sheetOf(key), false); if (keys) $('.et-title', host)?.focus({ preventScroll: true }); },
    close() { ui.drag = null; if (village) drawTabbar(null); flush(); ['pointerup', 'pointercancel'].forEach(t => removeEventListener(t, drop)); document.removeEventListener('visibilitychange', away); sizes.disconnect(); views.forEach(t => window.visualViewport?.removeEventListener(t, measure)); removeEventListener('resize', onSize); rootCss.removeProperty('--et-max'); cancelAnimationFrame(frame); rootCss.removeProperty('--et-h'); },
  };
}
// ============================================================
// NAVIGATION
// ============================================================
const PAGE_TITLES = { dashboard:'Accueil', projects:'Chantiers', planning:'Planning', todos:'Toutes les tâches', materials:'Matériel', tools:'Outillage',
                      messages:'Messages', contractors:'Intervenants', accounting:'Comptabilité', team:'Équipe', rewards:'Trophées', companies:'Entreprises', users:'Utilisateurs', offers:'Offres', notices:'Annonces', log:'Journal' };
// Pages rangees dans « Plus » sur telephone
const MORE_PAGES = ['team', 'contractors', 'accounting', 'tools', 'rewards', 'todos', 'materials', 'messages'], LIST_PAGES = ['todos', 'materials', 'messages'];   // les listes completes : le quotidien se fait depuis l'accueil et le chantier
const ADMIN_PAGES = ['dashboard', 'companies', 'users', 'offers', 'notices', 'log'];
// Chaque role a son propre menu : le super-admin ne voit pas les ecrans d'artisan, et inversement
function pagesFor(role) {
  if (role === 'super_admin') return ADMIN_PAGES;
  return ['dashboard', 'projects', 'planning', 'todos', 'materials', 'tools', 'messages', ...(role === 'ouvrier' ? [] : ['contractors', 'team']), ...(role === 'admin' ? ['accounting'] : []), 'rewards'];   // la comptabilité : le patron seul
}

let siteFilter = '';   // le materiel ouvert depuis un chantier est filtre ; la fois d'apres, par le menu, on revoit tout
function navigate(page, site = '') {
  if (page === 'materials' && (site || siteFilter)) { moduleFilters.materials = { ...MODULES.materials.defaultFilters, project: site }; siteFilter = site; }
  if (!pagesFor(state.profile.role).includes(page)) page = 'dashboard';
  const changed = state.page !== page;
  state.page = page;
  $$('.nav-btn').forEach(b => {
    const active = b.dataset.page === page;
    b.classList.toggle('bg-brand-500/15', active);
    b.classList.toggle('text-brand-400',  active);
    b.classList.toggle('text-slate-400',  !active);
    b.classList.toggle('hover:bg-ink-700/50', !active);
  });
  $$('.tab-btn').forEach(b => {
    const active = b.dataset.page ? b.dataset.page === page : MORE_PAGES.includes(page);
    b.classList.toggle('on', active);
    if (active) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  bind(document, 'page-title', page === 'dashboard' && state.profile.role === 'super_admin' ? 'Pilotage' : PAGE_TITLES[page] || '');
  if (changed) window.scrollTo(0, 0);
  renderPage();
}

async function renderPage(force=false) {
  const host = $('#page');
  if (!host) return;
  home?.close(); home = null; renderTurn++;
  if (behind) { force = true; behind = false; allStale(); }   // quelque chose a change depuis la derniere lecture
  host.innerHTML = '';
  if (state.profile.role === 'super_admin') await renderAdminPage(host, force);
  else if (state.page === 'dashboard') await renderDashboard(host, force);
  else if (state.page === 'projects')  await renderProjects(host, force);
  else if (state.page === 'planning')  await renderPlanning(host, force);
  else if (state.page === 'contractors' && !planCan('contractors'))
    host.innerHTML = lockedHtml(`Les intervenants font partie de l'offre ${escapeHtml(planWith('contractors'))}`,
      "Carnet d'intervenants et de sous-traitants, avec leur rôle, leur prix et le reste à payer sur chaque chantier. Ce que tu as déjà saisi est gardé.");
  else if (MODULES[state.page])        await renderModule(host, MODULES[state.page], force);
  else if (state.page === 'team')      await renderTeam(host, force);
  else if (state.page === 'accounting') await renderAccounting(host);
  else if (state.page === 'rewards')   await renderRewards(host);
  if (force) refreshBell();
  if (force && state.profile.role !== 'super_admin') loadPlan().catch(() => {});   // l'offre a pu changer entre-temps
}

// ============================================================
// DASHBOARD
// ============================================================
// ---------- Pilotage (super-admin) ----------
function fmtAgo(d) {
  if (!d) return 'jamais';
  const min = Math.floor((Date.now() - new Date(d).getTime()) / 60000);
  if (min < 2) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  if (min < 1440) return `il y a ${Math.floor(min / 60)} h`;
  if (min < 2880) return 'hier';
  return fmtDate(d);
}
const COMPANY_STATUS = {
  pending:   ['En attente', 'bg-amber-900/60 text-amber-300'],
  active:    ['Active',     'bg-emerald-900/60 text-emerald-300'],
  suspended: ['Suspendue',  'bg-orange-900/60 text-orange-300'],
  rejected:  ['Rejetée',    'bg-rose-900/60 text-rose-300'],
};
function userStatus(u) {
  if (u.role === 'super_admin') return ['Super-admin', 'bg-sky-900/60 text-sky-300'];
  if (!u.company_id)            return ['Inscription non terminée', 'bg-amber-900/60 text-amber-300'];
  if (u.status === 'pending')   return ['En attente de validation', 'bg-amber-900/60 text-amber-300'];
  if (u.status === 'suspended') return ['Suspendu', 'bg-orange-900/60 text-orange-300'];
  return ['Actif', 'bg-emerald-900/60 text-emerald-300'];
}
// ---------- Espace super-admin : Pilotage, Entreprises, Utilisateurs, Annonces, Journal ----------
let adminCache = null, adminAt = 0;
// Filtres et recherches : gardes d'un ecran a l'autre
const adminUI = { companies: 'all', users: 'all', q: { companies: '', users: '', log: '' }, noticeTarget: '', offersTab: 'plans', sponsorEdit: null };
const B_MAIN = 'bg-brand-500 hover:bg-brand-400 text-onbrand', B_SOFT = 'bg-ink-700 hover:bg-ink-600',
      B_OK = 'bg-emerald-600 hover:bg-emerald-500 text-white', B_DANGER = 'bg-rose-700/80 hover:bg-rose-600 text-white';
const A_BTN = 'text-sm font-bold px-3.5 py-2 rounded-lg whitespace-nowrap transition';
const aBtn = (cls, action, id, label) => `<button type="button" class="${cls} ${A_BTN}" data-do="${action}" data-id="${escapeHtml(id)}">${label}</button>`;
const aMail = email => email ? `<a href="mailto:${encodeURIComponent(email)}" class="${B_SOFT} ${A_BTN}">Écrire</a>` : '';
const aTel = phone => phone ? `<a href="tel:${E.dial(phone)}" class="${B_SOFT} ${A_BTN}">Appeler</a>` : '';
const daysSince = d => d ? Math.floor((Date.now() - new Date(d).getTime()) / 86400e3) : null;
// Une entreprise active qu'on n'a pas vue depuis 2 semaines merite un coup de fil
const isQuiet = c => c.status === 'active' && (daysSince(c.last_activity) === null || daysSince(c.last_activity) >= 14);
const letters = name => String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0)).join('').toUpperCase();
const aCard = (title, hint, body) => `
  <div class="glass rounded-2xl p-5 md:p-6">
    <h2 class="text-lg font-semibold ${hint ? 'mb-1' : 'mb-4'}">${title}</h2>
    ${hint ? `<p class="text-sm text-slate-400 mb-4">${hint}</p>` : ''}
    ${body}
  </div>`;
const aEmpty = t => `<p class="text-sm text-slate-500">${t}</p>`;
const aAvatar = text => `<div class="w-11 h-11 rounded-xl bg-brand-500/15 text-brand-400 font-black flex items-center justify-center shrink-0">${escapeHtml(text)}</div>`;

async function adminAction(fn, args, okMsg) {
  const { error } = await supa.rpc(fn, args);
  if (error) { notify(error.message, 'error'); return; }
  notify(okMsg, 'success'); renderPage(true);
}

// Les mots de passe ne sont jamais lisibles (ils sont chiffres de facon irreversible) :
// on en cree un nouveau, provisoire, affiche une seule fois.
async function resetUserPassword(id, email) {
  const { data: temp, error } = await supa.rpc('admin_reset_password', { p_user_id: id });
  if (error) { notify(error.message, 'error'); return; }
  const el = openPanel('Mot de passe provisoire', `
    <p class="text-sm text-slate-400 mb-4">Nouveau mot de passe de <b class="text-slate-200">${escapeHtml(email)}</b>. Il ne sera plus affiché : note-le maintenant.</p>
    <div class="flex gap-2">
      <input readonly value="${escapeHtml(temp)}" class="flex-1 min-w-0 bg-ink-900 border border-ink-700 rounded-lg px-3 py-2.5 font-mono text-lg tracking-wider">
      <button type="button" data-action="copy" class="bg-brand-500 hover:bg-brand-400 text-onbrand font-bold px-4 rounded-lg">Copier</button>
    </div>
    <p class="text-sm text-slate-400 mt-4">Transmets-le par téléphone ou par SMS, puis demande-lui de le changer dans <b class="text-slate-200">Mon compte</b>.</p>`);
  $('[data-action="copy"]', el).addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(temp); notify('Copié', 'success'); } catch (e) { $('input', el).select(); }
  });
  renderPage(true);
}

async function openCompanyDetail(id) {
  const { data: d, error } = await supa.rpc('admin_company_detail', { p_company_id: id });
  if (error) { notify(error.message, 'error'); return; }
  const link = (href, label) => label ? `<a href="${href}${encodeURIComponent(label)}" class="underline">${escapeHtml(label)}</a>` : '';
  const chip = (label, value) => `<div class="bg-ink-900/50 rounded-lg px-3 py-2"><div class="text-[11px] uppercase tracking-wide text-slate-500">${label}</div><div class="font-bold">${escapeHtml(value)}</div></div>`;
  const c = d.company, n = d.counts;
  openPanel(c.name, `
    <p class="text-sm text-slate-400 mb-4">${escapeHtml(c.trade || 'Métier non précisé')} · ${escapeHtml((COMPANY_STATUS[c.status] || [c.status])[0])} · inscrite le ${fmtDate(c.created_at)}</p>
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-6">
      ${chip('Chantiers', d.projects.length)}${chip('Tâches à faire', n.todos_open)}${chip('Tâches faites', n.todos_done)}${chip('Notes de journal', n.notes)}
      ${chip('Matériel', n.materials)}${chip('Outils', n.tools)}${chip('Messages', n.messages)}${chip('Invitations en cours', n.invitations)}
    </div>
    <h3 class="font-semibold mb-2">Équipe (${d.members.length})</h3>
    <div class="space-y-2 mb-6">${d.members.map(m => `
      <div class="p-3 rounded-lg bg-ink-900/50">
        <div class="flex items-center justify-between gap-2">
          <div class="font-medium min-w-0 truncate">${escapeHtml(`${m.first_name || ''} ${m.last_name || ''}`.trim() || '-')}</div>
          <span class="badge ${userStatus({ ...m, company_id: id })[1]} whitespace-nowrap">${userStatus({ ...m, company_id: id })[0]}</span>
        </div>
        <div class="text-xs text-slate-400 mt-0.5">${escapeHtml(ROLE_LABELS[m.role] || '-')} · vu ${fmtAgo(m.last_seen_at || m.last_sign_in_at)}</div>
        <div class="text-xs text-slate-400 mt-0.5 break-all">${[link('mailto:', m.email), link('tel:', m.phone)].filter(Boolean).join(' · ')}</div>
      </div>`).join('')}</div>
    <h3 class="font-semibold mb-2">Chantiers (${d.projects.length})</h3>
    ${d.projects.length ? `<div class="space-y-2">${d.projects.map(p => `
      <div class="p-3 rounded-lg bg-ink-900/50">
        <div class="flex items-center justify-between gap-2">
          <div class="font-medium min-w-0 truncate">${escapeHtml(p.name)}</div>
          <span class="badge ${STATUS_COLORS[p.status] || ''} whitespace-nowrap">${escapeHtml(STATUS_LABELS[p.status] || p.status)}</span>
        </div>
        <div class="text-xs text-slate-400 mt-0.5">${escapeHtml([p.reference, p.client_name, [p.address, p.zip_code, p.city].filter(Boolean).join(' ')].filter(Boolean).join(' · ') || '-')}</div>
        <div class="text-xs text-slate-400 mt-0.5">${p.start_date ? `${fmtDate(p.start_date)} → ${p.end_date ? fmtDate(p.end_date) : '…'}` : 'Dates non fixées'}${p.budget_ht != null ? ` · ${fmtMoney(p.budget_ht)} HT` : ''}</div>
      </div>`).join('')}</div>` : aEmpty('Aucun chantier.')}`, true);
}

// De retour sur l'appli : Pilotage se relit en silence. Sans reseau, l'ecran reste tel quel ; sinon il se repeint a la meme hauteur.
async function rereadPilotage() {
  const who = state.user?.id, [main, offers] = await Promise.all([answered(supa.rpc('admin_overview')), answered(supa.rpc('admin_offers'))]);
  if (main.error || !main.data || who !== state.user?.id || state.page !== 'dashboard' || $('[data-modal]')) return;
  adminCache = { ...main.data, offers: offers.error ? adminCache?.offers ?? null : offers.data }; adminAt = Date.now();
  const y = window.scrollY; await renderPage(); window.scrollTo(0, y);
}
async function renderAdminPage(host, force) {
  const page = state.page;
  host.innerHTML = '<div class="spinner mx-auto my-10"></div>';
  if (force || !adminCache) {
    const [{ data, error }, offers] = await Promise.all([supa.rpc('admin_overview'), supa.rpc('admin_offers')]);
    if (error) { notify(error.message, 'error'); host.innerHTML = aEmpty("Les données n'ont pas pu être chargées. Appuie sur Rafraîchir."); return; }
    adminCache = { ...data, offers: offers.error ? null : offers.data }; adminAt = Date.now();
  }
  const wrap = document.createElement('div');
  wrap.className = 'anim-in space-y-5';
  await ({ dashboard: adminPilotage, companies: adminCompanies, users: adminUsers, offers: adminOffers, notices: adminNotices, log: adminLog })[page](wrap, adminCache);
  if (state.page !== page || !host.isConnected) return;   // on a change d'ecran pendant le chargement
  wrap.addEventListener('click', e => adminClick(e, adminCache));
  host.innerHTML = '';
  host.appendChild(wrap);
  const alertBox = $('[data-bind="signup-alert"]', wrap); if (alertBox) paintSignupAlert(alertBox).catch(() => {});
}

function adminClick(e, { companies, users }) {
  const b = e.target.closest('[data-do]'); if (!b) return;
  const id = b.dataset.id;
  const name = (companies.find(c => c.id === id) || {}).name || (users.find(u => u.id === id) || {}).email || '';
  ({
    'approve':          () => adminAction('approve_company', { p_company_id: id }, 'Entreprise validée'),
    'reject':           () => confirm(`Refuser « ${name} » ?`) && adminAction('reject_company', { p_company_id: id }, 'Entreprise refusée'),
    'suspend-company':  () => confirm(`Suspendre « ${name} » ? Tous ses membres perdent l'accès.`) && adminAction('admin_set_company_status', { p_company_id: id, p_status: 'suspended' }, 'Entreprise suspendue'),
    'activate-company': () => adminAction('admin_set_company_status', { p_company_id: id, p_status: 'active' }, 'Entreprise réactivée'),
    'suspend-user':     () => confirm(`Suspendre le compte ${name} ?`) && adminAction('admin_set_user_status', { p_user_id: id, p_status: 'suspended' }, 'Compte suspendu'),
    'activate-user':    () => adminAction('admin_set_user_status', { p_user_id: id, p_status: 'active' }, 'Compte réactivé'),
    'view-company':     () => openCompanyDetail(id),
    'plan':             () => openCompanyPlan(id),
    'plan-accept':      () => { const r = (adminCache.offers?.requests || []).find(x => x.id === id); if (r) adminAction('admin_set_company_plan', { p_company_id: r.company_id, p_plan: r.plan, p_until: null }, `${r.company_name} : offre ${offerPlan(r.plan).name} activée`); },
    'plan-refuse':      () => confirm('Refuser cette demande ? L\'entreprise garde son offre actuelle.') && adminAction('admin_refuse_plan_request', { p_request_id: id }, 'Demande refusée'),
    'reset-password':   () => confirm(`Créer un nouveau mot de passe pour ${name} ? L'ancien ne fonctionnera plus et ses appareils seront déconnectés.`) && resetUserPassword(id, name),
    'notice-to':        () => { adminUI.noticeTarget = id; navigate('notices'); },
    'delete-notice':    () => confirm('Retirer cette annonce ? Elle disparaît tout de suite chez les artisans.') && adminAction('admin_delete_notice', { p_notice_id: id }, 'Annonce retirée'),
    'goto':             () => { if (b.dataset.filter) adminUI[b.dataset.page] = b.dataset.filter; navigate(b.dataset.page); },
  })[b.dataset.do]?.();
}

// ---- Pilotage : les chiffres, ce qui attend une decision, qui relancer ----
function adminPilotage(wrap, { visits, users, companies, offers }) {
  const sum = (days, key) => visits.slice(-days).reduce((n, v) => n + (key ? v[key] : v.visitor + v.member), 0);
  const since = h => users.filter(u => u.last_seen_at && Date.now() - new Date(u.last_seen_at) < h * 3600e3).length;
  const pending = companies.filter(c => c.status === 'pending');
  const quiet = companies.filter(isQuiet);
  const unfinished = users.filter(u => !u.company_id && u.role !== 'super_admin');
  const newUsers7 = users.filter(u => Date.now() - new Date(u.created_at) < 7 * 86400e3).length;

  const kpi = (label, value, color, hint, page, filter) => `
    <${page ? `button type="button" data-do="goto" data-page="${page}" ${filter ? `data-filter="${filter}"` : ''}` : 'div'} class="glass rounded-2xl p-4 md:p-5 text-left">
      <div class="text-[11px] md:text-xs uppercase tracking-wider text-slate-500 mb-1.5">${escapeHtml(label)}</div>
      <div class="text-2xl md:text-3xl font-bold ${color}">${escapeHtml(value)}</div>
      <div class="text-xs text-slate-500 mt-1">${escapeHtml(hint)}</div>
    </${page ? 'button' : 'div'}>`;

  // Graphique : visites par jour sur 30 jours (barres empilees)
  const max = Math.max(1, ...visits.map(v => v.visitor + v.member));
  const dayLabel = d => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { day:'2-digit', month:'short' });
  const chart = sum(30) === 0
    ? '<p class="text-sm text-slate-500 py-8 text-center">Le comptage vient de démarrer : les visites apparaîtront ici.</p>'
    : `<div class="flex items-end gap-[3px] h-36" role="img" aria-label="Visites par jour sur 30 jours">
        ${visits.map(v => `
          <div class="flex-1 h-full flex flex-col justify-end" title="${dayLabel(v.day)} : ${escapeHtml(v.member)} connecté(s), ${escapeHtml(v.visitor)} visiteur(s)">
            <div class="bg-sky-500 rounded-t-sm" style="height:${v.visitor / max * 100}%"></div>
            <div class="bg-brand-500 ${v.visitor ? '' : 'rounded-t-sm'}" style="height:${v.member / max * 100}%"></div>
          </div>`).join('')}
      </div>
      <div class="flex justify-between text-[11px] text-slate-500 mt-2"><span>${dayLabel(visits[0].day)}</span><span>${dayLabel(visits[14].day)}</span><span>Aujourd'hui</span></div>
      <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400 mt-3">
        <span class="flex items-center gap-1.5"><i class="w-3 h-3 rounded-sm bg-brand-500 inline-block"></i>Utilisateurs connectés</span>
        <span class="flex items-center gap-1.5"><i class="w-3 h-3 rounded-sm bg-sky-500 inline-block"></i>Visiteurs non connectés</span>
        <span class="text-slate-500">Jour le plus fort : ${max} visite(s)</span>
      </div>`;

  const row = (main, sub, actions) => `
    <div class="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-ink-900/50">
      <div class="min-w-0"><div class="font-medium break-words">${main}</div><div class="text-xs text-slate-500 break-words">${sub}</div></div>
      <div class="flex flex-wrap gap-2">${actions}</div>
    </div>`;

  wrap.innerHTML = `
    <div data-bind="signup-alert"></div>
    ${offers?.requests.length ? aCard(`Demandes d'offre <span class="text-amber-400">(${offers.requests.length})</span>`, "Ces patrons ont demandé à changer d'offre. Aucun paiement n'est pris : tu actives à la main.",
      `<div class="space-y-2">${requestRows(offers)}</div>`) : ''}
    ${pending.length ? aCard(`À valider <span class="text-amber-400">(${pending.length})</span>`, "Ces entreprises viennent de s'inscrire. Elles n'ont accès à rien tant que tu ne les as pas validées.",
      `<div class="space-y-2">${pending.map(c => row(escapeHtml(c.name),
        `${escapeHtml(c.trade || 'Métier non précisé')} · ${escapeHtml(c.owner_email || '')} · demande ${fmtAgo(c.created_at)}`,
        aBtn(B_OK, 'approve', c.id, 'Valider') + aBtn(B_DANGER, 'reject', c.id, 'Refuser') + aBtn(B_SOFT, 'view-company', c.id, 'Voir'))).join('')}</div>`) : ''}

    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
      ${kpi('À valider', pending.length, pending.length ? 'text-amber-400' : 'text-slate-400', pending.length ? 'Entreprises en attente' : 'Rien à valider', 'companies', 'pending')}
      ${kpi('Entreprises actives', companies.filter(c => c.status === 'active').length, 'text-emerald-400', `${companies.length} au total`, 'companies', 'active')}
      ${kpi('Comptes', users.length, 'text-brand-400', `${newUsers7} créé(s) sur 7 jours`, 'users', 'all')}
      ${kpi('Utilisateurs actifs', since(24 * 7), 'text-emerald-400', `sur 7 jours · ${since(24)} aujourd'hui`, 'users', 'active')}
      ${kpi("Visites aujourd'hui", sum(1), 'text-sky-400', `dont ${sum(1, 'member')} connecté(s)`)}
      ${kpi('Visites sur 7 jours', sum(7), 'text-sky-400', `dont ${sum(7, 'member')} connecté(s)`)}
      ${kpi('Visites sur 30 jours', sum(30), 'text-sky-400', `dont ${sum(30, 'member')} connecté(s)`)}
      ${kpi('Inscriptions non finies', unfinished.length, unfinished.length ? 'text-orange-400' : 'text-slate-400', 'Compte créé, sans entreprise', 'users', 'nocompany')}
    </div>

    ${aCard('Fréquentation', "Nombre d'ouvertures du site par jour, sur 30 jours.", chart)}

    ${aCard(`À relancer <span class="text-slate-500 font-normal">(${quiet.length})</span>`, 'Entreprises actives qui ne sont pas venues depuis 2 semaines ou plus.',
      quiet.length ? `<div class="space-y-2">${quiet.map(c => row(escapeHtml(c.name),
        `${escapeHtml(c.owner_name || c.owner_email || 'Patron inconnu')} · ${c.last_activity ? `pas vue depuis ${daysSince(c.last_activity)} jours` : 'jamais venue'}`,
        aMail(c.owner_email) + aTel(c.owner_phone) + aBtn(B_SOFT, 'view-company', c.id, 'Voir'))).join('')}</div>` : aEmpty('Personne à relancer : toutes les entreprises actives sont venues récemment.'))}

    ${aCard(`Inscriptions non terminées <span class="text-slate-500 font-normal">(${unfinished.length})</span>`, "Ils ont créé un compte mais n'ont pas encore créé leur entreprise.",
      unfinished.length ? `<div class="space-y-2">${unfinished.map(u => row(escapeHtml(`${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email),
        `${escapeHtml(u.email)} · compte créé ${fmtAgo(u.created_at)}${u.confirmed === false ? ' · email non confirmé' : ''}`,
        aMail(u.email))).join('')}</div>` : aEmpty('Aucune inscription en suspens.'))}
    <button type="button" data-do="goto" data-page="log" class="md:hidden w-full ${B_SOFT} font-bold py-3 rounded-xl transition">Journal des actions</button>`;
}

// Recherche + filtres en pastilles, sans recharger les donnees
function adminList(wrap, { key, placeholder, filters, items, text, card, empty }) {
  wrap.innerHTML = `
    <div class="space-y-3">
      <input type="search" placeholder="${placeholder}" value="${escapeHtml(adminUI.q[key])}" aria-label="${placeholder}"
             class="w-full bg-ink-900 border border-ink-700 rounded-xl px-4 py-3 focus:outline-none focus:border-brand-500">
      <div class="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" data-bind="chips"></div>
    </div>
    <div data-bind="list" class="grid grid-cols-1 gap-3 lg:grid-cols-2"></div>`;
  const chips = $('[data-bind="chips"]', wrap), list = $('[data-bind="list"]', wrap), input = $('input', wrap);
  if (filters && !filters.some(f => f[0] === adminUI[key])) adminUI[key] = filters[0][0];
  const paint = () => {
    const q = adminUI.q[key];
    const byText = items.filter(x => textMatch(q, text(x)));
    if (filters) chips.innerHTML = filters.map(([id, label, test]) =>
      `<button type="button" data-filter="${id}" class="chip-btn ${adminUI[key] === id ? 'on' : ''}" aria-pressed="${adminUI[key] === id}">${label} <span class="opacity-70">${byText.filter(test).length}</span></button>`).join('');
    else chips.remove();
    const shown = filters ? byText.filter(filters.find(f => f[0] === adminUI[key])[2]) : byText;
    list.innerHTML = shown.length ? shown.map(card).join('') : `<div class="lg:col-span-2">${aEmpty(empty)}</div>`;
  };
  input.addEventListener('input', () => { adminUI.q[key] = input.value; paint(); });
  chips.addEventListener('click', e => { const b = e.target.closest('[data-filter]'); if (b) { adminUI[key] = b.dataset.filter; paint(); } });
  paint();
}

function adminCompanies(wrap, { companies }) {
  const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
  adminList(wrap, {
    key: 'companies', placeholder: 'Rechercher une entreprise, un patron…', items: companies,
    filters: [['all', 'Toutes', () => true], ['pending', 'À valider', c => c.status === 'pending'], ['active', 'Actives', c => c.status === 'active'],
              ['quiet', 'À relancer', isQuiet], ['suspended', 'Suspendues', c => c.status === 'suspended'], ['rejected', 'Refusées', c => c.status === 'rejected']],
    text: c => [c.name, c.trade, c.owner_email, c.owner_name],
    empty: 'Aucune entreprise ne correspond.',
    card: c => `
      <div class="glass rounded-2xl p-4">
        <div class="flex items-start gap-3">
          ${aAvatar(letters(c.name))}
          <div class="min-w-0 flex-1">
            <div class="flex items-start justify-between gap-2">
              <div class="font-bold truncate">${escapeHtml(c.name)}</div>
              <span class="badge ${(COMPANY_STATUS[c.status] || ['', 'bg-slate-700'])[1]} whitespace-nowrap shrink-0">${escapeHtml((COMPANY_STATUS[c.status] || [c.status])[0])}</span>
            </div>
            <div class="text-xs text-slate-400">${escapeHtml(c.trade || 'Métier non précisé')} · ${plural(Number(c.members) || 0, 'membre')} · ${plural(Number(c.projects) || 0, 'chantier')}</div>
            <div class="text-xs text-slate-500 break-words">${escapeHtml(c.owner_name || c.owner_email || 'Patron inconnu')} · ${c.status === 'pending' ? `demande ${fmtAgo(c.created_at)}` : c.last_activity ? `vue ${fmtAgo(c.last_activity)}` : 'jamais venue'}</div>
            <div class="flex flex-wrap gap-1.5 mt-1.5 empty:hidden">${offerOf(c.id) && c.status !== 'pending' && c.status !== 'rejected' ? planBadge(offerPlan(offerOf(c.id).effective), offerOf(c.id).effective !== offerOf(c.id).plan ? ' · essai terminé' : offerOf(c.id).plan_until ? ` · jusqu'au ${fmtDate(offerOf(c.id).plan_until)}` : '') : ''}${isQuiet(c) ? '<span class="badge bg-orange-900/60 text-orange-300 whitespace-nowrap">À relancer</span>' : ''}</div>
          </div>
        </div>
        <div class="flex flex-wrap gap-2 mt-3">
          ${c.status === 'pending' ? aBtn(B_OK, 'approve', c.id, 'Valider') + aBtn(B_DANGER, 'reject', c.id, 'Refuser') : ''}
          ${aBtn(c.status === 'pending' ? B_SOFT : B_MAIN, 'view-company', c.id, 'Voir la fiche')}
          ${aMail(c.owner_email)}${aTel(c.owner_phone)}
          ${c.status === 'active' && offerOf(c.id) ? aBtn(B_SOFT, 'plan', c.id, 'Offre') : ''}
          ${c.status === 'active' ? aBtn(B_SOFT, 'notice-to', c.id, 'Annonce') + aBtn(B_SOFT, 'suspend-company', c.id, 'Suspendre') : ''}
          ${c.status === 'suspended' ? aBtn(B_OK, 'activate-company', c.id, 'Réactiver') : ''}
        </div>
      </div>`,
  });
}

function adminUsers(wrap, { users }) {
  const others = u => u.role !== 'super_admin';
  adminList(wrap, {
    key: 'users', placeholder: 'Rechercher un nom, un email, une entreprise…', items: users,
    filters: [['all', 'Tous', () => true], ['active', 'Actifs', u => others(u) && u.company_id && u.status === 'active'],
              ['pending', 'En attente', u => others(u) && u.company_id && u.status === 'pending'],
              ['suspended', 'Suspendus', u => u.status === 'suspended'], ['nocompany', 'Sans entreprise', u => others(u) && !u.company_id]],
    text: u => [u.first_name, u.last_name, u.email, u.company_name, ROLE_LABELS[u.role]],
    empty: 'Aucun utilisateur ne correspond.',
    card: u => {
      const [label, cls] = userStatus(u);
      const me = u.id === state.user.id;
      return `
      <div class="glass rounded-2xl p-4">
        <div class="flex items-start gap-3">
          ${aAvatar(initials(u.first_name, u.last_name) || letters(u.email))}
          <div class="min-w-0 flex-1">
            <div class="font-bold truncate">${escapeHtml(`${u.first_name || ''} ${u.last_name || ''}`.trim() || '-')}${me ? ' <span class="text-slate-500 font-normal">(toi)</span>' : ''}</div>
            <div class="text-xs text-slate-400 break-all">${escapeHtml(u.email)}</div>
            <div class="text-xs text-slate-500">${escapeHtml([u.company_name, ROLE_LABELS[u.role]].filter(Boolean).join(' · ') || 'Sans entreprise')} · vu ${fmtAgo(u.last_seen_at || u.last_sign_in_at)}</div>
            <div class="flex flex-wrap gap-1.5 mt-1.5">
              <span class="badge ${cls} whitespace-nowrap">${label}</span>
              ${u.confirmed === false ? '<span class="badge bg-rose-900/60 text-rose-300 whitespace-nowrap">Email non confirmé</span>' : ''}
            </div>
          </div>
        </div>
        ${u.role === 'super_admin' ? '' : `<div class="flex flex-wrap gap-2 mt-3">
          ${aMail(u.email)}${aTel(u.phone)}
          ${aBtn(B_SOFT, 'reset-password', u.id, 'Nouveau mot de passe')}
          ${!u.company_id ? '' : u.status === 'active' ? aBtn(B_SOFT, 'suspend-user', u.id, 'Suspendre') : u.status === 'suspended' ? aBtn(B_OK, 'activate-user', u.id, 'Réactiver') : ''}
        </div>`}
      </div>`;
    },
  });
}

// ---- Annonces : un message affiche chez les artisans (accueil + cloche) ----
async function adminNotices(wrap, { companies }) {
  const { data, error } = await supa.from('platform_notices').select('*').order('created_at', { ascending: false }).limit(100);
  if (error) notify(error.message, 'error');
  const notices = data || [];
  const active = companies.filter(c => c.status === 'active');
  const target = active.some(c => c.id === adminUI.noticeTarget) ? adminUI.noticeTarget : '';
  const nameOf = id => id ? (companies.find(c => c.id === id) || {}).name || 'Entreprise supprimée' : 'Toutes les entreprises';
  const live = notices.filter(n => new Date(n.expires_at) > new Date()), old = notices.filter(n => !live.includes(n));
  const input = 'w-full bg-ink-900 border border-ink-700 rounded-lg px-3 py-2.5 focus:outline-none focus:border-brand-500';
  const item = (n, on) => `
    <div class="p-3 rounded-lg bg-ink-900/50">
      <div class="font-medium break-words">${escapeHtml(n.title)}</div>
      ${n.body ? `<div class="text-sm text-slate-300 whitespace-pre-line break-words mt-0.5">${escapeHtml(n.body)}</div>` : ''}
      <div class="text-xs text-slate-500 mt-1.5">Pour ${escapeHtml(nameOf(n.company_id))} · envoyée ${fmtAgo(n.created_at)} · ${on ? `visible jusqu'au ${fmtDate(n.expires_at)}` : `terminée le ${fmtDate(n.expires_at)}`}</div>
      <div class="mt-2.5">${aBtn(B_SOFT, 'delete-notice', n.id, on ? 'Retirer' : 'Effacer')}</div>
    </div>`;
  wrap.innerHTML = `
    ${aCard('Nouvelle annonce', "Elle s'affiche en haut de l'accueil des artisans et dans leur cloche. Elle n'envoie pas d'email.", `
      <form data-form="notice" class="space-y-3">
        <label class="block text-sm font-medium">Pour qui ?
          <select name="company" class="${input} mt-1">
            <option value="">Toutes les entreprises</option>
            ${active.map(c => `<option value="${escapeHtml(c.id)}" ${c.id === target ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
          </select>
        </label>
        <label class="block text-sm font-medium">Titre
          <input name="title" required maxlength="120" placeholder="Ex : Nouveau, le planning se copie d'une semaine à l'autre" class="${input} mt-1">
        </label>
        <label class="block text-sm font-medium">Message (facultatif)
          <textarea name="body" rows="4" maxlength="2000" placeholder="Quelques lignes simples." class="${input} mt-1"></textarea>
        </label>
        <label class="block text-sm font-medium">Visible pendant
          <select name="days" class="${input} mt-1"><option value="7">7 jours</option><option value="30" selected>30 jours</option><option value="90">90 jours</option></select>
        </label>
        <button type="submit" class="w-full ${B_MAIN} font-bold py-3 rounded-lg transition">Envoyer l'annonce</button>
      </form>`)}
    ${aCard(`En cours <span class="text-slate-500 font-normal">(${live.length})</span>`, '', live.length ? `<div class="space-y-2">${live.map(n => item(n, true)).join('')}</div>` : aEmpty("Aucune annonce affichée en ce moment."))}
    ${old.length ? aCard(`Terminées <span class="text-slate-500 font-normal">(${old.length})</span>`, '', `<div class="space-y-2">${old.map(n => item(n, false)).join('')}</div>`) : ''}`;
  const form = $('form', wrap);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const f = form.elements, company = f.company.value || null;
    if (!confirm(`Envoyer cette annonce à ${company ? `« ${nameOf(company)} »` : 'toutes les entreprises'} ?`)) return;
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    const { error } = await supa.rpc('admin_send_notice', { p_title: f.title.value.trim(), p_body: f.body.value.trim(), p_company_id: company, p_days: Number(f.days.value) });
    btn.disabled = false;
    if (error) { notify(error.message, 'error'); return; }
    adminUI.noticeTarget = '';
    notify('Annonce envoyée', 'success'); renderPage(true);
  });
}

// ---- Journal : tout ce qui a ete fait depuis l'espace super-admin ----
async function adminLog(wrap) {
  const { data, error } = await supa.rpc('admin_recent_log');
  if (error) notify(error.message, 'error');
  const log = data || [];
  wrap.innerHTML = `<p class="text-sm text-slate-400">Chaque action faite depuis cet espace est notée ici, avec la date et l'auteur. Les 200 dernières sont affichées.</p>`;
  const box = document.createElement('div'); box.className = 'space-y-5';
  adminList(box, {
    key: 'log', placeholder: 'Rechercher une action, une entreprise, un email…', items: log, filters: null,
    text: l => [l.action, l.target, l.actor_email],
    empty: log.length ? 'Aucune action ne correspond.' : "Aucune action pour l'instant.",
    card: l => `
      <div class="glass rounded-xl px-4 py-3">
        <div class="flex justify-between gap-3 text-sm"><b class="font-semibold">${escapeHtml(l.action)}</b><span class="text-xs text-slate-500 whitespace-nowrap">${fmtDateTime(l.at)}</span></div>
        <div class="text-sm text-slate-400 break-words">${escapeHtml(l.target || '')}</div>
        ${l.actor_email ? `<div class="text-xs text-slate-500 mt-0.5">par ${escapeHtml(l.actor_email)}</div>` : ''}
      </div>`,
  });
  wrap.appendChild(box);
}

let renderTurn = 0;
async function renderDashboard(host, force) {
  const node = tpl('tpl-page-dashboard'), turn = ++renderTurn;
  if (needProjects(force)) await loadProjects();
  const projects = state.projects;

  const isSuper = false;   // le super-admin a son propre espace (renderAdminPage)
  // Deux presentations de l'accueil, au choix de chacun (retenu sur l'appareil) : classique ou village
  const village = homeMode() === 'village';
  const switchEl = $('[data-bind="home-switch"]', node);
  switchEl.innerHTML = (village || lsGet('gc.home.tried') ? '' : '<span class="badge bg-amber-900/60 text-amber-300 mr-2" data-bind="home-new">Nouveau</span>') + homeSwitch();
  switchEl.addEventListener('click', e => {
    const b = e.target.closest('[data-home]'); if (!b || b.dataset.home === homeMode()) return;
    lsSet('gc.home', b.dataset.home); lsSet('gc.home.tried', '1');
    renderPage();
  });
  const showFinance = ['admin','chef'].includes(state.profile.role);

  const kpis = [
    { label:'Chantiers actifs', value: projects.filter(p => p.status === 'en_cours').length, color:'text-amber-400' },
    { label:'Planifiés',        value: projects.filter(p => p.status === 'planifie').length, color:'text-sky-400' },
    { label:'Terminés',         value: projects.filter(p => p.status === 'termine').length,  color:'text-emerald-400' },
    { label:'Total',            value: projects.length, color:'text-brand-400' },
  ];
  if (showFinance) {
    const ca = projects.filter(p => ['en_cours','termine'].includes(p.status)).reduce((s,p) => s + Number(p.budget_ht || 0), 0);
    kpis[3] = { label:'CA en cours', value: fmtMoney(ca), color:'text-brand-400' };
  }

  // Annonces de GestChantier : en haut, jusqu'a « J'ai lu ». Au village, elles sont au panneau et dans l'établi.
  const noticesEl = $('[data-bind="notices"]', node);
  const paintNotices = () => {
    const list = village ? [] : (cache.notices || []).filter(n => !readNotices().includes(n.id));
    noticesEl.hidden = !list.length;
    noticesEl.innerHTML = list.map(n => `
      <div class="glass rounded-2xl p-4 md:p-5 border-l-4 border-l-brand-500">
        <div class="text-[11px] uppercase tracking-wider text-brand-400 font-bold mb-1">Message de GestChantier</div>
        <div class="font-semibold">${escapeHtml(n.title)}</div>
        ${n.body ? `<div class="text-sm text-slate-300 whitespace-pre-line mt-1">${escapeHtml(n.body)}</div>` : ''}
        <button type="button" data-read="${escapeHtml(n.id)}" class="mt-3 bg-ink-700 hover:bg-ink-600 text-sm font-bold px-3.5 py-2 rounded-lg transition">J'ai lu</button>
      </div>`).join('');
  };
  noticesEl.addEventListener('click', e => {
    const b = e.target.closest('[data-read]'); if (!b) return;
    markRead(b.dataset.read, true); paintNotices();
  });
  if (!village) loadNotices().then(paintNotices).catch(() => {});
  // Recompenses et rappels : remplis a part, sans retarder l'affichage de l'accueil
  paintPushCard($('[data-bind="push-card"]', node)).catch(() => {});
  paintSponsorCard($('[data-bind="sponsor-card"]', node)).catch(() => {});
  const now = await openHome(node, { village, force });
  if (turn !== renderTurn) { now.close(); return; }   // on est deja parti ailleurs
  home = now;
  if (village) {
    $$('[data-classic]', node).forEach(el => el.remove());
    host.appendChild(node);
    $('[data-bind="etabli"]', host).dispatchEvent(new Event('shown'));
    return;
  }
  force = false;   // tout vient d'etre relu
  paintRewardsCard($('[data-bind="rewards-card"]', node)).catch(() => {});

  const kpisEl = $('[data-bind="kpis"]', node);
  kpisEl.innerHTML = kpis.map(k => `
    <div class="glass rounded-2xl p-5">
      <div class="text-xs uppercase tracking-wider text-slate-500 mb-2">${escapeHtml(k.label)}</div>
      <div class="text-2xl md:text-3xl font-bold ${k.color}">${escapeHtml(k.value)}</div>
    </div>
  `).join('');

  const recent = [...projects].sort((a,b) => new Date(b.updated_at) - new Date(a.updated_at)).slice(0, 6);
  const recentEl = $('[data-bind="recent"]', node);
  if (!recent.length) {
    recentEl.innerHTML = `<p class="text-sm text-slate-500">Aucun chantier pour l'instant. ${isSuper ? '' : "Crée ton premier chantier dans l'onglet Chantiers."}</p>`;
  } else {
    recentEl.innerHTML = recent.map(p => `
      <div class="flex items-center justify-between p-3 rounded-lg hover:bg-ink-800/50 transition">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-2 h-10 rounded-full ${{'devis':'bg-slate-500','planifie':'bg-sky-500','en_cours':'bg-amber-500','termine':'bg-emerald-500','archive':'bg-slate-700'}[p.status]}"></div>
          <div class="min-w-0">
            <div class="font-medium truncate">${escapeHtml(p.name)}</div>
            <div class="text-xs text-slate-500">${escapeHtml(p.client_name || '-')} ${p.city ? '&middot; ' + escapeHtml(p.city) : ''}</div>
          </div>
        </div>
        <span class="badge ${STATUS_COLORS[p.status]}">${STATUS_LABELS[p.status]}</span>
      </div>
    `).join('');
  }

  // ---- Alertes des modules métier (pas pour le super-admin) ----
  const urgentEl = $('[data-bind="urgent-todos"]', node);
  const msgEl    = $('[data-bind="last-messages"]', node);
  if (isSuper) {
    urgentEl.closest('.space-y-6').remove();
  } else {
    let [tools, materials, todos, msgs] = await Promise.all([
      loadTable('tools', force), loadTable('materials', force),
      loadTable('todos', force), loadTable('announcements', force),
    ]);
    const today = todayISO();
    const alertsEl = $('[data-bind="alerts"]', node);
    let open = [], paintWidgets = () => {};
    const paintLists = () => {
    open = todos.filter(t => !t.done);
    const alerts = [
      { label:'Tâches en retard',     value: open.filter(t => t.due_date && t.due_date < today).length, page:'todos',     color:'text-rose-400' },
      { label:"À faire aujourd'hui",  value: open.filter(t => E.todayTask(t, now.passages, today)).length, page:'todos',     color:'text-amber-400' },
      { label:'Matériel à commander', value: materials.filter(m => m.status === 'a_commander').length, page:'materials', color:'text-sky-400' },
      { label:'Outils à réparer',     value: tools.filter(t => t.status !== 'ok').length,              page:'tools',     color:'text-orange-400' },
    ];
    alertsEl.innerHTML = alerts.map(a => `
      <button data-goto="${a.page}" class="glass rounded-2xl p-5 text-left hover:border-brand-500/40 transition">
        <div class="text-xs uppercase tracking-wider text-slate-500 mb-2">${escapeHtml(a.label)}</div>
        <div class="text-2xl md:text-3xl font-bold ${a.value ? a.color : 'text-slate-600'}">${a.value}</div>
      </button>
    `).join('');
    $$('[data-goto]', alertsEl).forEach(b => b.addEventListener('click', () => navigate(b.dataset.goto)));

    const top = sortTodos(open).slice(0, 5);
    urgentEl.innerHTML = top.length
      ? top.map(t => `
          <div class="flex items-center justify-between gap-3 p-3 rounded-lg bg-ink-900/40">
            <div class="min-w-0">
              <div class="font-medium truncate">${escapeHtml(t.title)}</div>
              <div class="text-xs text-slate-500 truncate">${escapeHtml(projectName(t.project_id) || 'Général')}</div>
            </div>
            <div class="flex items-center gap-2 shrink-0">${dueBadge(t)}${badge(TODO_PRIO[t.priority])}</div>
          </div>`).join('')
      : `<p class="text-sm text-slate-500">${loadFailed.has('todos') ? "Je n'ai pas pu lire les tâches." : 'Aucune tâche en attente.'}</p>`;
    };
    paintLists();
    now.onChange(async () => { [tools, materials, todos] = await Promise.all([loadTable('tools'), loadTable('materials'), loadTable('todos')]); paintLists(); paintWidgets(); });   // un geste de l'établi change aussi ces chiffres

    // ---- Widgets : ma journee, livraisons, journal, devis a relancer ----
    const widgetsEl = $('[data-bind="widgets"]', node);
    const [members, lastNotes] = await Promise.all([
      loadMembers(force),
      supa.from('project_notes').select('*').order('created_at', { ascending: false }).limit(5).then(r => r.data || []),
    ]);
    const card = (title, body, hint = '') => `
      <div class="glass rounded-2xl p-6">
        <h2 class="text-lg font-semibold ${hint ? 'mb-1' : 'mb-4'}">${title}</h2>
        ${hint ? `<p class="text-sm text-slate-400 mb-4">${hint}</p>` : ''}
        <div class="space-y-2">${body}</div>
      </div>`;
    const empty = t => `<p class="text-sm text-slate-500">${t}</p>`;
    const row = (main, sub, right = '') => `
      <div class="flex items-center justify-between gap-3 p-3 rounded-lg bg-ink-900/40">
        <div class="min-w-0"><div class="font-medium truncate">${main}</div><div class="text-xs text-slate-500 truncate">${sub}</div></div>
        <div class="flex items-center gap-2 shrink-0">${right}</div>
      </div>`;
    const projectOf = id => state.projects.find(p => p.id === id);

    paintWidgets = () => {
    const todayTeam = now.plan.filter(a => a.day === today), sitesOf = id => todayTeam.filter(a => a.user_id === id).map(a => ({ a, p: projectOf(a.project_id) })).filter(x => x.p);
    const mine = sortTodos(open.filter(t => t.assigned_to === state.profile.id));
    const mySites = sitesOf(state.profile.id);
    const deliveries = materials.filter(m => m.needed_by && ['a_commander', 'commande'].includes(m.status))
      .sort((a, b) => a.needed_by.localeCompare(b.needed_by)).slice(0, 5);
    const staleQuotes = projects.filter(p => p.status === 'devis' && Date.now() - new Date(p.created_at) > 15 * 86400e3);
    const widgets = [
      card('Ma journée', mySites.map(({ a, p: myProject }) => `
          <div class="flex items-center justify-between gap-3 p-3 rounded-lg bg-brand-500/15 border border-brand-500/30">
            <div class="min-w-0"><div class="text-xs text-slate-400">${{ matin: 'Ce matin', aprem: 'Cet après-midi' }[a.slot] || "Aujourd'hui"}, tu es sur</div><div class="font-bold truncate">${escapeHtml(myProject.name)}</div>
              <div class="text-xs text-slate-500 truncate">${escapeHtml(projectAddress(myProject))}</div></div>
            <div class="shrink-0">${mapLink(myProject)}</div>
          </div>`).join('') + (mine.length
        ? mine.slice(0, 5).map(t => row(escapeHtml(t.title), escapeHtml(projectName(t.project_id) || 'Général'), dueBadge(t) + mapLink(projectOf(t.project_id)))).join('')
        : empty("Aucune tâche ne t'est confiée pour l'instant.")), 'Ton chantier du jour et tes prochaines tâches.'),
      ...(showFinance ? [card("L'équipe aujourd'hui", members.length
        ? members.map(m => { const on = sitesOf(m.id);
            return row(escapeHtml(memberName(m.id)), escapeHtml(ROLE_LABELS[m.role] || ''), on.length ? on.map(x => `<span class="badge bg-emerald-900/60 text-emerald-300 max-w-[11rem] truncate">${escapeHtml(x.p.name)}</span>`).join('') : '<span class="badge bg-ink-700 text-slate-400">Pas placé</span>'); }).join('')
        : empty('Aucun membre dans l\'équipe.'), 'Qui est sur quel chantier. Pour changer, ouvre le Planning.')] : []),
      card('Livraisons et commandes', deliveries.length
        ? deliveries.map(m => row(escapeHtml(m.name), `${escapeHtml(projectName(m.project_id) || 'Sans chantier')} · pour le ${fmtDate(m.needed_by)}`,
            (m.needed_by < today ? '<span class="badge bg-rose-900/70 text-rose-300">En retard</span>' : '') + badge(MAT_STATUS[m.status]))).join('')
        : empty('Aucune commande avec une date à surveiller.'), 'Le matériel à commander ou attendu, par date de besoin.'),
      card('Dernières notes du journal', lastNotes.length
        ? lastNotes.map(n => row((n.photo_path ? '<span class="badge bg-sky-900/60 text-sky-300 mr-1">Photo</span>' : '') + escapeHtml(n.content), `${escapeHtml(n.author_label || memberName(n.author_id) || 'Équipe')} · ${escapeHtml(projectName(n.project_id) || '')} · ${fmtDateTime(n.created_at)}`)).join('')
        : empty("Aucune note pour l'instant. Ouvre un chantier puis « Journal »."), 'Les nouvelles du terrain, tous chantiers confondus.'),
    ];
    if (showFinance) widgets.push(card('Devis à relancer', staleQuotes.length
      ? staleQuotes.map(p => row(escapeHtml(p.name), `${escapeHtml(p.client_name || 'Client non renseigné')} · devis depuis ${Math.floor((Date.now() - new Date(p.created_at)) / 86400e3)} jours`,
          p.client_phone ? `<a href="tel:${E.dial(p.client_phone)}" class="badge bg-emerald-900/60 text-emerald-300">Appeler</a>` : '')).join('')
      : empty('Aucun devis en attente depuis plus de 15 jours.'), 'Les chantiers restés au stade « devis » depuis plus de 15 jours.'));
    widgetsEl.innerHTML = widgets.join('');
    };
    paintWidgets();

    const lastMsgs = sortMessages(msgs).slice(0, 3);
    msgEl.innerHTML = lastMsgs.length
      ? lastMsgs.map(m => `
          <div class="p-3 rounded-lg bg-ink-900/40 border-l-4 ${MSG_PRIO[m.priority][2]}">
            <div class="flex items-center justify-between gap-2">
              <div class="font-medium truncate">${m.pinned ? '&#128204; ' : ''}${escapeHtml(m.title)}</div>
              ${badge(MSG_PRIO[m.priority])}
            </div>
            <div class="text-xs text-slate-400 mt-1 line-clamp-2">${escapeHtml(m.content)}</div>
          </div>`).join('')
      : '<p class="text-sm text-slate-500">Aucun message.</p>';
  }
  host.appendChild(node);
}

// ============================================================
// PROJECTS
// ============================================================
async function loadProjects() {
  // Ouvriers : on lit la VIEW (sans budget)
  const target = state.profile.role === 'ouvrier' ? 'projects_safe' : 'projects';
  const who = state.user?.id, rows = await readTable('projects', () => supa.from(target).select('*').order('created_at', { ascending: false }), () => state.projects.length ? state.projects : null);
  if (who === state.user?.id) state.projects = rows;
}

async function renderProjects(host, force) {
  const node = tpl('tpl-page-projects');
  // Avec les chantiers : qui est au planning cette semaine, et (patron, chefs) les intervenants
  const thisWeek = mondayOf(todayISO());
  const readNext = () => loadPlanning(thisWeek, addDays(thisWeek, 60), () => null);
  let [, , coming] = await Promise.all([
    needProjects(force) ? loadProjects() : null,
    loadMembers(force),
    readNext(),
    canManage() ? loadTable('project_contractors', force) : null,
    loadTable('todos', force), loadTable('project_steps', force), loadTable('project_progress', force),
  ]);

  // Hide create button for ouvrier
  $$('[data-role]', node).forEach(el => {
    const allowed = el.dataset.role.split(',').map(s => s.trim());
    if (!allowed.includes(state.profile.role)) el.remove();
  });

  const search = $('[data-bind="search"]', node);
  const filter = $('[data-bind="filter-status"]', node);
  search.value = state.search;
  filter.value = state.filterStatus;
  search.addEventListener('input',  e => { state.search = e.target.value; renderList(); });
  filter.addEventListener('change', e => { state.filterStatus = e.target.value; renderList(); });

  const newBtn = $('[data-action="new-project"]', node);
  if (newBtn) newBtn.addEventListener('click', () => openProjectModal(null));

  // Capturer les elements AVANT host.appendChild(node) : après, le fragment est vide
  const list  = $('[data-bind="list"]', node);
  const empty = $('[data-bind="empty"]', node);
  function renderList() {
    const q = state.search.toLowerCase().trim();
    const filtered = state.projects.filter(p => {
      if (state.filterStatus && p.status !== state.filterStatus) return false;
      if (!q) return true;
      return [p.name, p.client_name, p.city, p.address, p.reference].some(v => v && String(v).toLowerCase().includes(q));
    });
    const lineCount = p => canManage() ? (cache.project_contractors || []).filter(l => l.project_id === p.id).length : 0;
    const today = todayISO(), planLine = p => {
      if (isShut(p)) return '';
      if (loadFailed.has('assignments')) return '<div class="mt-2 text-xs text-slate-500">Je n\'ai pas pu lire le planning.</div>';
      const next = coming.filter(x => x.project_id === p.id).map(x => ({ x, days: x.days.filter(d => d.d >= today && !overBy(x, d.d, today)) })).filter(({ x, days }) => days.length || (!x.days.length && x.state !== 'verifie')).sort((a, b) => (a.days[0]?.d || '9') < (b.days[0]?.d || '9') ? -1 : 1);
      if (next.length) return `<div class="mt-2 text-xs text-slate-500">Prochains passages : <span class="text-slate-300">${escapeHtml(next.slice(0, 3).map(({ x, days }) => `${whoName(x, true)} (${E.daysWords(days, today)})`).join(', '))}${next.length > 3 ? ` et ${next.length - 3} de plus` : ''}</span></div>`;
      return canManage() && p.status === 'en_cours' ? '<div class="mt-2 text-xs text-amber-400">Personne de prévu</div>' : '';
    };
    // l'avancement des chantiers ouverts ; rien si on n'a pas pu le lire
    const workLine = p => { if (!['planifie', 'en_cours'].includes(p.status) || loadFailed.has('project_progress') || loadFailed.has('todos')) return ''; const g = progressOf(p), v = roughly(g);
      return `<div class="mt-3 text-xs text-slate-400">${E.cap(floorWords(g))}${begun(g) ? ` · ${E.percentWords(v)}` : ''}<i class="et-meter" style="--v:${v <= 0 ? 0 : Math.max(4, v)}%" aria-hidden="true"></i></div>`; };
    list.innerHTML = '';
    empty.classList.toggle('hidden', filtered.length > 0);
    const showFinance = ['admin','chef','super_admin'].includes(state.profile.role);
    filtered.forEach(p => {
      const card = document.createElement('div');
      card.className = 'glass rounded-2xl p-5 hover:border-brand-500/40 transition cursor-pointer';
      card.innerHTML = `
        <div class="flex items-start justify-between gap-3 mb-3">
          <div class="min-w-0">
            <button type="button" data-site="${escapeHtml(p.id)}" class="site-open block max-w-full text-left font-bold truncate min-h-[44px] -my-2">${escapeHtml(p.name)}</button>
            <div class="text-xs text-slate-500 mt-0.5">${escapeHtml(p.reference || '')}</div>
          </div>
          <span class="badge ${STATUS_COLORS[p.status]}">${STATUS_LABELS[p.status]}</span>
        </div>
        ${p.client_name ? `<div class="text-sm text-slate-300 mb-1">${escapeHtml(p.client_name)}</div>` : ''}
        ${(p.city || p.address) ? `<div class="text-xs text-slate-500 mb-3">${escapeHtml([p.address, p.zip_code, p.city].filter(Boolean).join(' '))}</div>` : ''}
        <div class="flex items-center justify-between gap-2 pt-3 border-t border-ink-700/50">
          <div class="flex items-center gap-2 text-xs text-slate-400">
            ${p.start_date ? `<span>${fmtDate(p.start_date)}${p.end_date ? ' &rarr; ' + fmtDate(p.end_date) : ''}</span>` : '<span class="text-slate-600">Dates non définies</span>'}
          </div>
          <span class="badge ${PRIO_COLORS[p.priority]}">${escapeHtml(p.priority)}</span>
        </div>
        ${planLine(p)}
        ${workLine(p)}
        ${showFinance && p.budget_ht ? `<div class="mt-3 text-sm"><span class="text-slate-500">Budget HT :</span> <b class="text-brand-400">${fmtMoney(p.budget_ht)}</b></div>` : ''}
        <div class="mt-3 flex items-center justify-between gap-3 min-h-[44px]"><span class="text-sm font-semibold text-slate-300" aria-hidden="true">Ouvrir le chantier ›</span>${canManage() && ['planifie', 'en_cours'].includes(p.status) ? '<button type="button" class="to-planning text-sm min-h-[44px] bg-brand-500/15 hover:bg-brand-500/25 text-brand-400 font-semibold px-4 rounded-lg">Placer quelqu\'un</button>' : ''}</div>
      `;
      const again = async touched => { if (touched) { const got = await readNext(); if (got) coming = got; } if (list.isConnected) renderList(); else if (touched && state.page === 'projects') await renderPage(); };   // la page a ete refaite pendant ce temps
      card.querySelector('.to-planning')?.addEventListener('click', e => { e.stopPropagation(); openVisits(p, { then: b => b.place(p.id), closed: again }); });
      card.addEventListener('click', () => openSite(p, again));
      list.appendChild(card);
    });
  }

  host.appendChild(node);
  renderList();
}

// Une fiche de l'établi dans un panneau, sans passer par le village. `start` : la fiche ; `then` : ce qu'on y ouvre tout de suite ; `closed(vrai si quelque chose a change)`
async function openBenchSheet(title, start, { site = null, who = null, changed = () => {}, closed = () => {}, then = null } = {}) {
  const el = openSheet(title, '<div class="etabli flat in-sheet"><div class="spinner mx-auto my-10"></div></div>'), host = $('.etabli', el), h = { passages: [], plan: [], at: 0, site, who }, gone = el.remove.bind(el), born = Date.now(); let bench = null, touched = false;
  const moved = () => { touched = true; changed(); };
  el.remove = () => { if (!el.isConnected) return; bench?.close(); gone(); closed(touched); };
  // toucher a cote ne jette pas un choix en cours : il faut la croix
  el.addEventListener('click', e => { if (e.target === el && Date.now() - born < 400) return e.stopImmediatePropagation();   // toucher deux fois la carte ne referme pas ce qu'on vient d'ouvrir
    if (e.target === el && bench && (bench.busy() || bench.dirty())) { e.stopImmediatePropagation(); notify("Ton choix n'est pas encore enregistré. Pour le laisser tomber, touche la croix.", 'info'); } }, true);
  el.addEventListener('keydown', e => { if (e.key !== 'Escape' || e.defaultPrevented) return; const last = $$('[data-modal]').pop(); if (last === el) el.remove(); else last.querySelector('[data-action="close"]')?.click(); });
  el.querySelector('[data-action="close"]').focus({ preventScroll: true });
  const van = canManage() && planCan('contractors');
  await Promise.all([loadTable('todos', true), canManage() ? loadTable('contractors', true) : null, van ? loadTable('project_contractors', true) : null, readHome(h, false, false)]);   // des passages d'aujourd'hui avec des taches d'hier : on ne melange pas
  if (!el.isConnected) return;
  bench = openBench(host, h, null, { patch: moved, gone: () => { moved(); closed(true); }, refresh: () => readHome(h, true, false).then(changed) }, start);
  then?.(bench);
  $('.et-title', host)?.focus({ preventScroll: true });
}
const openSite = (p, closed = () => {}) => openBenchSheet('Chantier', { name: 'site', id: p.id }, { site: p.id,
  closed: async touched => { await closed(touched); if (document.activeElement === document.body && !document.querySelector('[data-modal]')) document.querySelector(`.site-open[data-site="${CSS.escape(p.id)}"]`)?.focus({ preventScroll: true }); } });   // la liste vient d'etre redessinee : on retrouve le meme chantier, sans rien prendre a un champ deja ouvert
const openVisits = (p, opts = {}) => openBenchSheet('Planning', { name: 'visits', id: p.id }, { site: p.id, ...opts });
// Les jours d'un chantier (ou d'un intervenant) ; null si la base n'a pas repondu
const passagesOf = async (site, who = null, from = todayISO()) => { const { data, error } = await askPlanning(from, addDays(todayISO(), 400), site, who); return error ? null : data || []; };
const dayCount = list => new Set(list.flatMap(p => p.days.map(x => `${p.id}${x.d}`))).size;
// Un envoi du planning hors de l'établi, renvoye une fois si la reponse se perd
async function sendPassages(items, key = E.newId()) { const go = () => ask(supa.rpc('write_passages', { p_key: key, p_items: items })); try { return await go(); } catch (e) { if (!isNetError(e)) throw e; return go(); } }
// Une question, un bouton qui dit ce qu'il fait : rend vrai si on l'a touche
const askSheet = (title, text, yes, no = 'Annuler') => new Promise(done => { const el = openSheet(title, `<div class="px-2 space-y-4 pb-2"><p class="text-sm text-slate-300">${escapeHtml(text)}</p><button type="button" data-yes class="w-full bg-brand-500 hover:bg-brand-400 text-onbrand font-bold py-3 rounded-xl transition">${escapeHtml(yes)}</button><button type="button" data-action="close" class="w-full bg-ink-700 hover:bg-ink-600 font-bold py-3 rounded-xl transition">${escapeHtml(no)}</button></div>`), gone = el.remove.bind(el); let said = false;
  el.remove = () => { gone(); done(said); }; $('[data-yes]', el).addEventListener('click', () => { said = true; el.remove(); }); });

function openProjectModal(p) {
  const node = tpl('tpl-modal-project');
  state.editing = p;
  bind(node, 'title', p ? 'Modifier le chantier' : 'Nouveau chantier');

  // Hide finance for non-admin/chef (shouldn't reach here but safety)
  if (!['admin','chef','super_admin'].includes(state.profile.role)) {
    $('[data-finance]', node)?.remove();
  }

  const form = $('form[data-form="project"]', node);
  // L'essentiel est toujours visible ; le reste s'ouvre seulement s'il y a deja quelque chose dedans
  const more = $('[data-more]', node);
  if (p) {
    more.open = p.priority !== 'normale' || ['reference', 'trade', 'client_email', 'estimated_hours', 'budget_ht', 'budget_ttc', 'notes'].some(k => p[k] != null && p[k] !== '');
    $('[data-bind="quick-hint"]', node)?.remove();
  } else {
    form.elements.status.value = 'en_cours';
  }
  let statusTouched = !!p;
  form.elements.status.addEventListener('change', () => { statusTouched = true; });
  if (p) {
    Object.entries(p).forEach(([k, v]) => {
      const input = form.elements.namedItem(k);
      if (input && v != null) input.value = v;
    });
  }

  function close() { document.body.removeChild(modalEl); }
  $$('[data-action="close"]', node).forEach(b => b.addEventListener('click', close));

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(form);
    const payload = {};
    for (const [k, v] of fd.entries()) {
      const trimmed = typeof v === 'string' ? v.trim() : v;
      payload[k] = trimmed === '' ? null : trimmed;
    }
    // Coerce numerics
    ['estimated_hours','budget_ht','budget_ttc'].forEach(k => {
      if (payload[k] != null) payload[k] = Number(payload[k]);
    });
    if (payload.start_date && payload.end_date && payload.end_date < payload.start_date) { notify('La date de fin est avant la date de début.', 'error'); return; }
    // Un chantier qui commence plus tard est « Planifié » tout seul, sauf si le statut a ete choisi a la main
    if (!statusTouched && payload.start_date && payload.start_date > todayISO()) payload.status = 'planifie';
    payload.company_id = state.company?.id;

    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = '...';
    const stop = msg => { btn.disabled = false; btn.textContent = 'Enregistrer'; if (msg) notify(msg, 'error'); };

    let res;
    // un chantier qu'on termine : ses jours encore prevus s'en vont aussi, sinon ils resteraient au planning
    let left = null, sent = null;
    const today = todayISO(), shutting = p && !isShut(p) && isShut(payload), dated = p && !shutting && ((payload.start_date || null) !== (p.start_date || null) || (payload.end_date || null) !== (p.end_date || null));
    const rows = shutting || dated ? await passagesOf(p.id) : []; if (!rows) return stop("Je n'ai pas pu lire le planning de ce chantier. Réessaie quand ça capte.");
    if (shutting && rows.some(x => x.days.some(d => d.d > today))) {
      left = E.clearSite({ passages: rows, todos: await loadTable('todos', true), site: p.id, from: addDays(today, 1) });
      if (loadFailed.has('todos')) return stop();
      if (!(await askSheet('Encore des jours prévus', `${left.count > 1 ? `${left.count} jours sont encore prévus` : 'Un jour est encore prévu'} sur ${p.name}. Un chantier terminé ne garde pas de jours à venir.`, 'Les retirer et terminer'))) return stop();
    }
    if (p) {
      res = await supa.from('projects').update(payload).eq('id', p.id).select().single();
    } else {
      payload.created_by = state.user.id;
      res = await supa.from('projects').insert(payload).select().single();
    }
    btn.disabled = false; btn.textContent = 'Enregistrer';
    if (res.error) { notify(res.error.message, 'error'); return; }
    const was = p?.status, reopen = () => swapRow('projects', p.id, { status: payload.status }, { status: was });
    if (shutting) {
      // le statut est enregistre : plus personne ne peut ajouter de jour. On relit, pour retirer aussi ce qu'un collegue a place pendant la question.
      // Si les jours ne peuvent pas partir, le statut revient : jamais un planning vide sur un chantier ouvert
      const key = E.newId(), clear = async () => { if (!left) { const now = await passagesOf(p.id), todos = await loadTable('todos', true); if (!now || loadFailed.has('todos')) throw new Error('Failed to fetch'); left = E.clearSite({ passages: now, todos, site: p.id, from: addDays(today, 1) }); } return left.items.length ? sendPassages(left.items, key) : { ok: true }; };
      const lost = `${p.name} est terminé, mais le réseau a coupé : ses jours sont peut-être encore au planning.`, again = async () => { try { const r = await clear(); cache.todos = null; notify(r.ok ? `${p.name} est terminé, plus aucun jour prévu.` : `Le planning a changé entre-temps : vérifie les jours de ${p.name}.`, r.ok ? 'success' : 'error'); renderPage(true); } catch (e) { isNetError(e) ? notify(lost, 'error', { label: 'Réessayer', run: again }) : notify(friendly(e.message), 'error'); } };
      let why = null; left = null; try { sent = await clear(); } catch (e) { why = e; }
      cache.todos = null;
      if (!sent?.ok) { await loadProjects(); if (why && isNetError(why)) { notify(lost, 'error', { label: 'Réessayer', run: again }); close(); return renderPage(true); }
        const back = await reopen().catch(() => 'moved'); return stop(back === 'moved' ? `${p.name} est terminé, mais ses jours sont encore au planning.` : 'Le planning vient de changer, le chantier reste ouvert. Recommence.'); }
      const undoKey = E.newId(), undo = async () => {
        try { if (await reopen() === 'moved') return notify("Ça a changé entre-temps, rien n'a été annulé.", 'info');
          const back = left.items.length ? await sendPassages(left.undo(sent), undoKey) : { ok: true }; notify(!back.ok ? `${p.name} est rouvert, mais le planning a changé entre-temps : remets ses jours.` : left.items.length ? `${p.name} est rouvert, avec ses jours.` : `${p.name} est rouvert.`, back.ok ? 'success' : 'error');
        } catch (e) { if (isNetError(e)) return notify("Pas de réseau. L'annulation n'est peut-être pas passée.", 'error', { label: 'Réessayer', run: undo }); notify(friendly(e.message), 'error'); }
        cache.todos = null; renderPage(true); };
      notify(`${p.name} est ${payload.status === 'archive' ? 'archivé' : 'terminé'}.${left.items.length ? ` ${left.count > 1 ? `${left.count} jours retirés` : 'Un jour retiré'} du planning.` : ''}`, 'success', { label: 'Annuler', run: undo });
    } else notify(p ? 'Chantier mis à jour' : (payload.start_date
      ? `Chantier créé, à partir du ${fmtShort(payload.start_date)}. Place maintenant quelqu'un dessus.`
      : 'Chantier créé. Place maintenant quelqu\'un dessus.'), 'success');
    close();
    state.projects = [];
    await renderPage(true);
    // les dates ont change : on propose de decaler ceux qui etaient prevus
    const a = p?.start_date, b = payload.start_date, c = p?.end_date, d = payload.end_date, pair = dated && (a && b && a !== b && a >= today ? [a, b] : c && d && c !== d ? [c, d] : null);
    if (pair && rows.some(x => x.days.some(y => y.d >= E.fromDay(today, new Date().getHours())))) openVisits({ ...p, ...payload }, { then: bench => bench.shift(p.id, { gap: E.gapBetween(...pair), asked: true }), closed: touched => { if (touched) renderPage(); } });
  });

  // Bouton supprimer (uniquement edition + role admin)
  if (p && state.profile.role === 'admin') {
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'mr-auto text-sm font-medium text-rose-400 hover:text-rose-300 px-2 py-2';
    delBtn.textContent = 'Supprimer';
    delBtn.addEventListener('click', async () => {
      const gone = await passagesOf(p.id), days = gone ? dayCount(gone) : 0, tasks = (await loadTable('todos')).filter(t => t.project_id === p.id).length, lost = [days ? plural(days, 'jour') + ' de planning' : '', tasks ? plural(tasks, 'tâche') : ''].filter(Boolean);
      if (!gone) { notify("Je n'ai pas pu lire ce qu'il y a sur ce chantier. Réessaie quand ça capte.", 'error'); return; }
      if (!(await askSheet(`Supprimer ${p.name} ?`, `${lost.length ? `${E.cap(E.list(lost))} ${lost.length > 1 || days > 1 || tasks > 1 ? 'partent' : 'part'} avec lui. ` : ''}On ne peut pas revenir en arrière. S'il est fini, passe-le plutôt en « Terminé ».`, 'Supprimer ce chantier'))) return;
      const { data: pics, error: unread } = await supa.from('project_notes').select('photo_path').eq('project_id', p.id);
      if (unread) { notify(unread.message, 'error'); return; }
      const { error } = await supa.from('projects').delete().eq('id', p.id);
      if (error) { notify(error.message, 'error'); return; }
      const files = pics.map(n => n.photo_path).filter(Boolean), wipe = async () => {          // ses photos partent avec lui, par lots
        while (files.length) { const { error: kept } = await supa.storage.from(PHOTO_BUCKET).remove(files.slice(0, 100)).catch(e => ({ error: e })); if (kept) return notify('Chantier supprimé, mais ses photos ne sont pas encore effacées.', 'error', { label: 'Réessayer', run: wipe }); files.splice(0, 100); }
        notify('Chantier supprimé', 'success'); };
      await wipe();
      close();
      state.projects = [];
      renderPage(true);
    });
    form.querySelector('.flex.items-center.justify-end').prepend(delBtn);
  }

  document.body.appendChild(node);
  const modalEl = document.body.lastElementChild;
}

// ============================================================
// MODULES METIER (Phase 7) : outillage, matériel, a prevoir, messages
// ============================================================
// `writes` avance a chaque ecriture : une lecture partie avant est refaite, elle n'ecrase jamais ce qui vient d'etre enregistre
let writes = 0;
const cache = new Proxy({ tools:null, materials:null, todos:null, announcements:null, members:null, contractors:null, project_contractors:null },
  { set(o, k, v) { o[k] = v; if (v === null) writes++; return true; } });
const moduleFilters = {};
// liste filtree sur un chantier : ce qu'on y ajoute est pour lui
const forSite = key => { const id = moduleFilters[key]?.project; return state.projects.some(p => p.id === id) ? { project_id: id } : {}; };

const canManage = () => ['admin','chef'].includes(state.profile?.role);

function todayISO() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}
function fmtDateTime(d) {
  if (!d) return '';
  return new Date(d).toLocaleString('fr-FR', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' });
}
function textMatch(q, values) {
  q = (q || '').toLowerCase().trim();
  if (!q) return true;
  return values.some(v => v && String(v).toLowerCase().includes(q));
}
const badge = ([label, cls]) => `<span class="badge ${cls}">${escapeHtml(label)}</span>`;
const chip  = (label, n, cls='bg-ink-700 text-slate-300') => `<span class="badge ${cls}" style="font-size:12px;padding:4px 10px">${escapeHtml(label)} : <b>${n}</b></span>`;

const TABLE_ORDER = {
  tools:         ['name', true],
  materials:     ['created_at', false],
  todos:         ['created_at', false],
  announcements: ['created_at', false],
  contractors:   ['name', true],
  project_contractors: ['created_at', true],
  project_steps:    ['created_at', false],
  project_progress: ['updated_at', false],
};
// Une lecture ratee rend une liste vide, mais on s'en souvient : « je n'ai pas pu lire » n'est jamais montre comme « rien a faire »,
// et la lecture suivante reessaie.
const loadFailed = new Set();
const loadingNow = {};
// Ce qu'un collegue a change depuis : chaque table reste a relire jusqu'a ce qu'une lecture reussisse, meme si on passe d'abord par une autre page
const stale = new Map(); let staleTurn = 0;
const allStale = () => { staleTurn++; ['projects', ...Object.keys(TABLE_ORDER), 'members'].forEach(k => stale.set(k, staleTurn)); };
const needProjects = force => force || !state.projects.length || loadFailed.has('projects') || stale.has('projects');
const TABLE_WORDS = { tools: 'les outils', materials: 'le matériel', todos: 'les tâches', announcements: 'les messages', contractors: 'les intervenants', project_contractors: 'les intervenants', projects: 'les chantiers', assignments: 'le planning', members: "l'équipe", project_steps: "l'avancement", project_progress: "l'avancement" };
// `query` : une fonction qui lance la lecture. `held` : rend ce qu'on a deja, au moment de l'echec (un geste a pu passer pendant la lecture) ; sans reseau, on le garde plutot que de vider l'ecran.
let staleAt = 0, fellBack = 0;   // fellBack : combien de lectures ont du garder l'ancien
async function readTable(key, query, held = () => null) {
  const who = state.user?.id;
  for (let tries = 0; ; tries++) {
    const at = writes, mark = stale.get(key), { data, error } = await answered(query());
    if (who !== state.user?.id) return [];          // quelqu'un d'autre s'est connecte entre-temps
    const old = error && held();
    if (old && !loadFailed.has(key)) { fellBack++;
      if (Date.now() - staleAt > 10000) { staleAt = Date.now(); notify("Je n'ai pas pu tout relire. Tu vois ce que j'avais déjà.", 'info'); }
      return old;
    }
    if (error) { loadFailed.add(key); notify(`Je n'ai pas pu lire ${TABLE_WORDS[key]}. ${friendly(error.message)}`, 'error'); return []; }
    if (at !== writes && tries < 3) continue;
    loadFailed.delete(key); if (stale.get(key) === mark) stale.delete(key);
    return data || [];
  }
}
async function loadTable(table, force=false) {
  force ||= stale.has(table);
  if (!force && cache[table] && !loadFailed.has(table)) return cache[table];
  if (!force && loadingNow[table]) return loadingNow[table];
  const [col, asc] = TABLE_ORDER[table];
  const who = state.user?.id, job = (async () => { const rows = await readTable(table, () => supa.from(table).select('*').order(col, { ascending: asc }), () => cache[table]); return who === state.user?.id ? (cache[table] = rows) : rows; })();
  loadingNow[table] = job;
  try { return await job; } finally { if (loadingNow[table] === job) delete loadingNow[table]; }
}
async function loadMembers(force=false) {
  if (!force && cache.members && !loadFailed.has('members') && !stale.has('members')) return cache.members;
  if (!state.company) { cache.members = []; return []; }
  const who = state.user?.id, co = state.company.id, rows = await readTable('members', () => supa.from('profiles')
    .select('id, first_name, last_name, email, role, status')
    .eq('company_id', co).not('role', 'is', null), () => cache.members);
  return who === state.user?.id ? (cache.members = rows) : rows;
}
function memberName(id) {
  const m = (cache.members || []).find(x => x.id === id);
  return m ? (`${m.first_name || ''} ${m.last_name || ''}`.trim() || m.email) : '';
}
const projectName = id => state.projects.find(p => p.id === id)?.name || '';
const projectOptions = (emptyLabel) => () => [['', emptyLabel], ...state.projects.map(p => [p.id, p.name])];
const memberOptions  = () => [['', 'Personne en particulier'], ...(cache.members || []).map(m => [m.id, memberName(m.id)])];

// ---- Libelles / couleurs ----
const TOOL_STATUS = {
  ok:         ['OK',            'bg-emerald-900/60 text-emerald-300'],
  reparation: ['En réparation', 'bg-amber-900/60 text-amber-300'],
  hs:         ['HS',            'bg-rose-900/70 text-rose-300'],
};
const TOOL_LOCATIONS  = { camion:'Camion', depot:'Dépôt', atelier:'Atelier', chantier:'Sur chantier' };
const TOOL_CATEGORIES = ['Électroportatif', 'Outillage à main', 'Mesure / laser', 'Échafaudage / échelle', 'Sécurité / EPI', 'Véhicule', 'Autre'];

const MAT_STATUS = {
  a_commander: ['À commander', 'bg-rose-900/60 text-rose-300'],
  commande:    ['Commandé',    'bg-sky-900/60 text-sky-300'],
  en_stock:    ['En stock',    'bg-slate-700 text-slate-200'],
  livre:       ['Livré',       'bg-emerald-900/60 text-emerald-300'],
};
const MAT_FLOW  = ['a_commander', 'commande', 'en_stock', 'livre'];
const MAT_UNITS = ['unités', 'plaques', 'mètres', 'm2', 'sacs', 'rouleaux', 'kg', 'litres', 'boîtes'];

const TODO_PRIO = {
  urgente: ['Urgent', 'bg-rose-900/70 text-rose-300'],
  normale: ['Normal', 'bg-slate-700 text-slate-300'],
  basse:   ['Faible', 'bg-slate-800 text-slate-400'],
};
const TODO_CATEGORIES = ['Chantier', 'Commande', 'Administratif', 'Devis / client', 'Véhicule', 'Autre'];

const MSG_PRIO = {
  info:      ['Information', 'bg-sky-900/60 text-sky-300',     'border-sky-500/40'],
  important: ['Important',   'bg-amber-900/60 text-amber-300', 'border-amber-500/50'],
  urgent:    ['Urgent',      'bg-rose-900/70 text-rose-300',   'border-rose-500/60'],
};

const sortTodos = E.sortTodos;
const NO_STEP = 'Aucune (administratif, commande…)';
const stepName = t => t.step_id ? (cache.project_steps || []).find(x => x.id === t.step_id)?.name || '' : '';
function sortMessages(list) {
  return [...list].sort((a, b) => (b.pinned - a.pinned) || (new Date(b.created_at) - new Date(a.created_at)));
}
function dueBadge(t) {
  if (!t.due_date) return '';
  const today = todayISO();
  if (!t.done && t.due_date < today)   return `<span class="badge bg-rose-900/70 text-rose-300">En retard &middot; ${fmtDate(t.due_date)}</span>`;
  if (!t.done && t.due_date === today) return `<span class="badge bg-amber-900/60 text-amber-300">Aujourd'hui</span>`;
  return `<span class="badge bg-ink-700 text-slate-400">${fmtDate(t.due_date)}</span>`;
}

// ---- Dictée vocale (pratique sur chantier, gants aux mains) ----
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
function micButton(target, sep = ' ') {
  if (!SpeechRec || !target) return null;
  const b = document.createElement('button');
  b.type = 'button';
  b.title = 'Dicter';
  b.className = 'p-2 rounded-lg bg-ink-700 hover:bg-ink-600 text-slate-200 transition';
  b.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8"/></svg>';
  let rec = null;
  b.addEventListener('click', () => {
    if (rec) { rec.stop(); return; }
    rec = new SpeechRec();
    rec.lang = 'fr-FR';
    rec.interimResults = false;
    rec.onresult = ev => {
      const t = ev.results[0][0].transcript;
      target.value = target.value ? target.value + sep + t : t;
      target.dispatchEvent(new Event('input', { bubbles: true }));
    };
    rec.onerror = () => notify('Dictée indisponible', 'error');
    rec.onend = () => { rec = null; b.classList.remove('bg-rose-600'); };
    b.classList.add('bg-rose-600');
    rec.start();
  });
  return b;
}

// ---- Formulaire generique ----
function fieldHtml(f, value) {
  const base = 'w-full bg-ink-900 border border-ink-700 rounded-lg px-3 py-2 focus:outline-none focus:border-brand-500';
  const v = value ?? f.default ?? '';
  const req = f.required ? 'required' : '';
  let input;
  if (f.type === 'select') {
    input = `<select name="${f.name}" ${req} class="${base}">${f.options.map(([val, lab]) =>
      `<option value="${escapeHtml(val)}" ${String(val) === String(v) ? 'selected' : ''}>${escapeHtml(lab)}</option>`).join('')}</select>`;
  } else if (f.type === 'textarea') {
    input = `<div class="flex gap-2"><textarea name="${f.name}" rows="${f.rows || 3}" ${req} placeholder="${escapeHtml(f.placeholder || '')}" class="${base} flex-1">${escapeHtml(v)}</textarea><span data-mic="${f.name}" class="self-start"></span></div>`;
  } else if (f.type === 'checkbox') {
    input = `<label class="flex items-center gap-2 text-sm py-2"><input type="checkbox" name="${f.name}" ${v ? 'checked' : ''} class="rounded bg-ink-900 border-ink-700 text-brand-500"> ${escapeHtml(f.checkLabel || '')}</label>`;
  } else {
    input = `<div class="flex gap-2"><input name="${f.name}" type="${f.type || 'text'}" ${req} ${f.step ? `step="${f.step}"` : ''} ${f.min != null ? `min="${f.min}"` : ''} value="${escapeHtml(v)}" placeholder="${escapeHtml(f.placeholder || '')}" class="${base} flex-1">${f.mic ? `<span data-mic="${f.name}"></span>` : ''}</div>`;
  }
  return `<div class="${f.span === 2 ? 'md:col-span-2' : ''}"><label class="block text-xs uppercase tracking-wide text-slate-400 mb-1">${escapeHtml(f.label)}${f.required ? ' *' : ''}</label>${input}</div>`;
}

function openFormModal({ title, fields, values = {}, onSubmit, onDelete, onOpen }) {
  const node = tpl('tpl-modal-form');
  bind(node, 'title', title);
  const resolved = fields.map(f => ({ ...f, options: typeof f.options === 'function' ? f.options() : f.options }));
  $('[data-bind="fields"]', node).innerHTML = resolved.map(f => fieldHtml(f, values[f.name])).join('');
  const form = $('form', node);
  $$('[data-mic]', node).forEach(el => {
    const b = micButton(form.elements.namedItem(el.dataset.mic));
    if (b) el.appendChild(b);
  });

  document.body.appendChild(node);
  const modalEl = document.body.lastElementChild;
  const close = () => modalEl.remove();
  $$('[data-action="close"]', modalEl).forEach(b => b.addEventListener('click', close));
  onOpen?.(form);

  if (onDelete) {
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'mr-auto text-sm font-medium text-rose-400 hover:text-rose-300 px-2 py-2';
    del.textContent = 'Supprimer';
    del.addEventListener('click', async () => { if (await onDelete()) close(); });
    $('[data-bind="actions"]', modalEl).prepend(del);
  }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const payload = {};
    resolved.forEach(f => {
      const el = form.elements.namedItem(f.name);
      if (f.type === 'checkbox') { payload[f.name] = el.checked; return; }
      const v = el.value.trim();
      if (v === '') { payload[f.name] = f.default ?? null; return; }
      payload[f.name] = f.type === 'number' ? Number(v) : v;
    });
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = '...';
    const ok = await onSubmit(payload);
    btn.disabled = false; btn.textContent = 'Enregistrer';
    if (ok) close();
  });
}

async function saveRow(table, payload, existing) {
  const res = existing
    ? await supa.from(table).update(payload).eq('id', existing.id)
    : await supa.from(table).insert({ ...payload, company_id: state.company?.id });
  if (res.error) { notify(friendly(res.error.message), 'error'); if (existing && !isNetError(res.error)) { cache[table] = null; renderPage(); } return false; }   // refuse : un collegue l'a peut-etre changee, la prochaine ouverture montre la vraie
  notify(existing ? 'Modifications enregistrées' : 'Ajouté', 'success');
  cache[table] = null;
  renderPage();
  return true;
}
async function deleteRow(table, row, label) {
  if (!confirm(`Supprimer "${label}" ? Cette action est irréversible.`)) return false;
  const { error } = await supa.from(table).delete().eq('id', row.id);
  if (error) { notify(error.message, 'error'); return false; }
  notify('Supprimé', 'success');
  cache[table] = null;
  renderPage();
  return true;
}

// ---- Page generique ----
async function renderModule(host, mod, force) {
  const node = tpl('tpl-page-module');
  await Promise.all([
    needProjects(force) ? loadProjects() : null,
    loadMembers(force),
    loadTable(mod.table, force),
    ...(mod.extra || []).map(t => loadTable(t, force)), mod.before?.(),
  ]);
  const f = moduleFilters[mod.key] ||= { ...mod.defaultFilters };

  const filtersEl = $('[data-bind="filters"]', node);
  const ctl = 'bg-ink-900 border border-ink-700 rounded-lg pl-3 pr-9 py-2 text-sm focus:outline-none focus:border-brand-500';
  filtersEl.innerHTML = mod.filters.map(fl => fl.type === 'search'
    ? `<input data-filter="${fl.key}" placeholder="${escapeHtml(fl.placeholder)}" class="${ctl} w-60 max-w-full">`
    : `<select data-filter="${fl.key}" class="${ctl}">${(typeof fl.options === 'function' ? fl.options() : fl.options)
        .map(([v, l]) => `<option value="${escapeHtml(v)}">${escapeHtml(l)}</option>`).join('')}</select>`
  ).join('');
  $$('[data-filter]', filtersEl).forEach(el => {
    el.value = f[el.dataset.filter] ?? '';
    el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', () => { f[el.dataset.filter] = el.value; draw(); });
  });

  const newBtn = $('[data-action="new"]', node);
  if (canManage()) {
    newBtn.classList.remove('hidden');
    bind(node, 'new-label', mod.newLabel);
    newBtn.addEventListener('click', () => mod.edit(null));
  } else {
    newBtn.remove();
  }

  const listEl    = $('[data-bind="list"]', node);
  const summaryEl = $('[data-bind="summary"]', node);
  function draw() {
    const rows = cache[mod.table] || [];
    summaryEl.innerHTML = mod.summary ? mod.summary(f.project ? rows.filter(r => mod.match(r, { ...mod.defaultFilters, view: 'all', project: f.project })) : rows) : '';
    const visible = rows.filter(r => mod.match(r, f));
    listEl.innerHTML = '';
    if (!visible.length) {
      listEl.innerHTML = `<div class="text-center py-16 text-slate-500">${escapeHtml(rows.length ? 'Aucun résultat avec ces filtres.' : mod.empty)}</div>`;
      return;
    }
    mod.render(listEl, visible, draw);
  }
  host.appendChild(node);
  draw();
}

// ---- Intervenants et sous-traitants (prix confidentiels : patron et chefs) ----
const CONTRACTOR_KINDS = {
  sous_traitant: ['Sous-traitant', 'bg-sky-900/60 text-sky-300'],
  intervenant:   ['Intervenant',   'bg-slate-700 text-slate-200'],
};
const RATE_UNITS = { jour: 'par jour', heure: "de l'heure", forfait: 'au forfait', m2: 'le m²' };
const LINE_STATUS = {
  prevu:    ['Prévu',            'bg-slate-700 text-slate-200'],
  en_cours: ['En cours',         'bg-amber-900/60 text-amber-300'],
  termine:  ['Terminé, à payer', 'bg-sky-900/60 text-sky-300'],
  paye:     ['Payé',             'bg-emerald-900/60 text-emerald-300'],
};
const fmtPrice = n => Number(n).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: Number.isInteger(Number(n)) ? 0 : 2, maximumFractionDigits: 2 });
const fmtRate = c => c.rate != null ? `${fmtPrice(c.rate)} HT ${RATE_UNITS[c.rate_unit] || ''}`.trim() : '';
const sumHT = lines => lines.reduce((t, l) => t + (Number(l.price_ht) || 0), 0);

// Intervenants d'un chantier : qui, pour faire quoi, a quel prix
async function openProjectContractors(p, done = () => {}) {
  const el = openSheet('Intervenants', '<div class="spinner mx-auto my-8"></div>');
  const body = $('[data-bind="body"]', el);
  const ctl = 'w-full min-w-0 bg-ink-900 border border-ink-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-brand-500';
  const fail = error => { notify(error.message, 'error'); return false; };
  const changed = async () => { cache.project_contractors = null; await draw(); done(); if (['projects', 'contractors'].includes(state.page)) renderPage(); };

  async function draw() {
    const [list, lines] = await Promise.all([loadTable('contractors'), loadTable('project_contractors')]);
    if (!el.isConnected) return;
    const mine = lines.filter(l => l.project_id === p.id);
    const byId = id => list.find(c => c.id === id);
    const total = sumHT(mine), paid = sumHT(mine.filter(l => l.status === 'paye'));
    const share = p.budget_ht > 0 && total ? Math.round(total / p.budget_ht * 100) : null;
    const box = (label, value, sub) => `<div class="bg-ink-900/50 rounded-lg px-3 py-2"><div class="text-[11px] uppercase tracking-wide text-slate-500">${label}</div><div class="font-bold">${value}</div>${sub ? `<div class="text-[11px] text-slate-500">${sub}</div>` : ''}</div>`;
    body.innerHTML = `
      <p class="text-sm text-slate-400 px-2 mb-3"><b class="text-slate-200">${escapeHtml(p.name)}</b> · les prix ne sont visibles que par le patron et les chefs.</p>
      <div class="grid grid-cols-2 gap-2 px-2 mb-3">
        ${box('Convenu HT', fmtMoney(total), share != null ? `${share} % du budget du chantier` : '')}
        ${box('Reste à payer HT', fmtMoney(total - paid), paid ? `${fmtMoney(paid)} déjà payés` : '')}
      </div>
      <div class="space-y-2 px-2">${mine.length ? mine.map(l => { const c = byId(l.contractor_id) || {}; return `
        <button type="button" data-line="${escapeHtml(l.id)}" class="w-full text-left bg-ink-900/40 hover:bg-ink-900/70 rounded-xl p-3 flex items-start justify-between gap-3 transition">
          <span class="min-w-0 block"><span class="font-semibold truncate block">${escapeHtml(c.name || 'Intervenant')}</span><span class="text-xs text-slate-400 truncate block">${escapeHtml(l.role || c.trade || 'Rôle à préciser')}</span></span>
          <span class="text-right shrink-0 block"><span class="font-bold block">${l.price_ht != null ? fmtPrice(l.price_ht) : '<span class="text-slate-500 font-normal text-sm">Prix à fixer</span>'}</span>${badge(LINE_STATUS[l.status] || LINE_STATUS.prevu)}</span>
        </button>`; }).join('') : `<p class="text-sm text-slate-500 py-2">Personne pour l'instant sur ce chantier.</p>`}</div>
      <button type="button" data-do="place" class="mt-4 mx-2 bg-brand-500 hover:bg-brand-400 text-onbrand font-bold py-3 rounded-xl transition" style="width:calc(100% - 1rem)">Placer un intervenant</button>
      <p class="text-xs text-slate-500 px-2 mt-2">Il arrive ici tout seul dès qu'il est placé. Touche sa ligne pour noter son prix.</p>`;
    $('[data-do="place"]', body).addEventListener('click', () => openVisits(p, { then: b => b.place(p.id, 'c'), closed: touched => { if (touched) changed(); } }));

    $$('[data-line]', body).forEach(b => b.addEventListener('click', () => {
      const l = mine.find(x => x.id === b.dataset.line), c = byId(l.contractor_id) || {};
      openFormModal({
        title: c.name || 'Intervenant', values: l,
        fields: [
          { name: 'role', label: 'Rôle sur ce chantier', span: 2, placeholder: c.trade || 'Ex : électricité' },
          { name: 'price_ht', label: 'Prix convenu HT (€)', type: 'number', min: 0, step: '0.01' },
          { name: 'status', label: 'Où on en est', type: 'select', options: Object.entries(LINE_STATUS).map(([k, v]) => [k, v[0]]) },
          { name: 'notes', label: 'Notes', type: 'textarea', span: 2, rows: 2, placeholder: 'Devis reçu, acompte versé...' },
        ],
        onSubmit: async payload => {
          const { error } = await supa.from('project_contractors').update(payload).eq('id', l.id);
          if (error) return fail(error);
          notify('Modifications enregistrées', 'success');
          await changed();
          return true;
        },
        onDelete: async () => {
          const gone = (await passagesOf(p.id))?.filter(x => x.line_id === l.id), days = gone ? dayCount(gone) : 0; if (!gone) return fail({ message: "Je n'ai pas pu lire son planning. Réessaie quand ça capte." });
          if (!(await askSheet(`Retirer ${c.name || 'cet intervenant'} ?`, `Il quitte ${p.name}, avec son prix${days ? ` et ${days > 1 ? `ses ${days} jours` : 'son jour'} de planning, passés compris` : ''}. Ses tâches restent sur le chantier, et il reste dans ton carnet.`, 'Le retirer du chantier'))) return false;
          const { error } = await supa.from('project_contractors').delete().eq('id', l.id);
          if (error) return fail(error);
          notify('Retiré du chantier', 'success');
          await changed();
          return true;
        },
      });
    }));
  }
  await draw();
}

const MODULES = {
  // ---------------- OUTILLAGE ----------------
  tools: {
    key: 'tools', table: 'tools', newLabel: 'Nouvel outil',
    empty: "Aucun outil enregistre. Ajoute ton parc d'outils pour savoir ou il se trouve et dans quel etat.",
    defaultFilters: { q: '', status: '', location: '' },
    filters: [
      { key: 'q', type: 'search', placeholder: 'Rechercher un outil...' },
      { key: 'status',   type: 'select', options: [['', 'Tous états'], ...Object.entries(TOOL_STATUS).map(([k, v]) => [k, v[0]])] },
      { key: 'location', type: 'select', options: [['', 'Tous emplacements'], ...Object.entries(TOOL_LOCATIONS)] },
    ],
    match: (r, f) => (!f.status || r.status === f.status) && (!f.location || r.location === f.location)
      && textMatch(f.q, [r.name, r.category, r.notes]),
    summary: rows => chip('Outils', rows.reduce((s, r) => s + (r.quantity || 0), 0))
      + chip('OK', rows.filter(r => r.status === 'ok').length, TOOL_STATUS.ok[1])
      + chip('En réparation', rows.filter(r => r.status === 'reparation').length, TOOL_STATUS.reparation[1])
      + chip('HS', rows.filter(r => r.status === 'hs').length, TOOL_STATUS.hs[1]),
    render(listEl, rows) {
      const grid = document.createElement('div');
      grid.className = 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4';
      rows.forEach(t => {
        const card = document.createElement('div');
        card.className = `glass rounded-2xl p-5 transition ${canManage() ? 'cursor-pointer hover:border-brand-500/40' : ''}`;
        const where = t.location === 'chantier' && t.project_id ? `Chantier : ${projectName(t.project_id)}` : TOOL_LOCATIONS[t.location];
        card.innerHTML = `
          <div class="flex items-start justify-between gap-3 mb-2">
            <div class="min-w-0">
              <div class="font-bold truncate">${escapeHtml(t.name)}</div>
              <div class="text-xs text-slate-500">${escapeHtml(t.category || 'Sans catégorie')}</div>
            </div>
            ${badge(TOOL_STATUS[t.status])}
          </div>
          <div class="flex items-center justify-between text-sm text-slate-300 pt-3 border-t border-ink-700/50">
            <span>&#128205; ${escapeHtml(where || '-')}</span>
            <span class="text-slate-400">x${escapeHtml(t.quantity)}</span>
          </div>
          ${t.notes ? `<div class="text-xs text-slate-500 mt-2 line-clamp-2">${escapeHtml(t.notes)}</div>` : ''}
        `;
        if (canManage()) card.addEventListener('click', () => MODULES.tools.edit(t));
        grid.appendChild(card);
      });
      listEl.appendChild(grid);
    },
    edit(row) {
      openFormModal({
        title: row ? "Modifier l'outil" : 'Nouvel outil',
        values: row || {},
        fields: [
          { name: 'name', label: 'Nom', required: true, span: 2, mic: true, placeholder: 'Ex : Visseuse Makita 18V' },
          { name: 'category', label: 'Catégorie', type: 'select', options: [['', '-- Choisir --'], ...TOOL_CATEGORIES.map(c => [c, c])] },
          { name: 'quantity', label: 'Quantité', type: 'number', min: 0, default: 1 },
          { name: 'status',   label: 'État',        type: 'select', options: Object.entries(TOOL_STATUS).map(([k, v]) => [k, v[0]]) },
          { name: 'location', label: 'Emplacement', type: 'select', options: Object.entries(TOOL_LOCATIONS) },
          { name: 'project_id', label: 'Chantier (si sur chantier)', type: 'select', span: 2, options: projectOptions('-- Aucun --') },
          { name: 'notes', label: 'Notes', type: 'textarea', span: 2, rows: 2, placeholder: 'Numéro de serie, panne, pret...' },
        ],
        onSubmit: p => {
          if (p.location !== 'chantier') p.project_id = null;
          return saveRow('tools', p, row);
        },
        onDelete: row && (() => deleteRow('tools', row, row.name)),
      });
    },
  },

  // ---------------- MATERIEL ----------------
  materials: {
    key: 'materials', table: 'materials', newLabel: 'Ajouter du matériel',
    empty: 'Aucun matériel. Note ici ce qu\'il faut commander pour tes chantiers.',
    defaultFilters: { q: '', project: '' },
    filters: [
      { key: 'q', type: 'search', placeholder: 'Rechercher (designation, fournisseur)...' },
      { key: 'project', type: 'select', options: () => [['', 'Tous les chantiers'], ['none', 'Stock general'], ...state.projects.map(p => [p.id, p.name])] },
    ],
    match: (r, f) => (!f.project || (f.project === 'none' ? !r.project_id : r.project_id === f.project))
      && textMatch(f.q, [r.name, r.supplier, r.notes]),
    summary: rows => MAT_FLOW.map(s => chip(MAT_STATUS[s][0], rows.filter(r => r.status === s).length, MAT_STATUS[s][1])).join(''),
    render(listEl, rows) {
      const today = todayISO();
      const board = document.createElement('div');
      board.className = 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4';
      MAT_FLOW.forEach((status, i) => {
        const col = document.createElement('div');
        col.className = 'glass rounded-2xl p-4 space-y-3';
        const items = rows.filter(r => r.status === status);
        col.innerHTML = `<div class="flex items-center justify-between">${badge(MAT_STATUS[status])}<span class="text-xs text-slate-500">${items.length}</span></div>`;
        if (!items.length) col.insertAdjacentHTML('beforeend', '<p class="text-xs text-slate-600 text-center py-4">Vide</p>');
        items.forEach(m => {
          const late = m.needed_by && m.needed_by < today && ['a_commander', 'commande'].includes(m.status);
          const card = document.createElement('div');
          card.className = `rounded-xl p-3 bg-ink-900/60 border ${late ? 'border-rose-500/50' : 'border-ink-700/50'} ${canManage() ? 'cursor-pointer hover:border-brand-500/40' : ''}`;
          card.innerHTML = `
            <div class="font-medium">${escapeHtml(m.name)}</div>
            <div class="text-sm text-brand-400">${Number(m.quantity).toLocaleString('fr-FR')} ${escapeHtml(m.unit)}</div>
            <div class="text-xs text-slate-500 mt-1">${escapeHtml(projectName(m.project_id) || 'Stock general')}${m.supplier ? ' &middot; ' + escapeHtml(m.supplier) : ''}</div>
            ${m.needed_by ? `<div class="text-xs mt-1 ${late ? 'text-rose-300 font-semibold' : 'text-slate-400'}">Pour le ${fmtDate(m.needed_by)}${late ? ' (en retard)' : ''}</div>` : ''}
            ${canManage() && i < MAT_FLOW.length - 1 ? `<button type="button" class="advance mt-2 w-full text-xs bg-ink-700 hover:bg-ink-600 text-slate-200 px-2 py-1.5 rounded-lg">Passer à &laquo; ${escapeHtml(MAT_STATUS[MAT_FLOW[i + 1]][0])} &raquo;</button>` : ''}
          `;
          card.querySelector('.advance')?.addEventListener('click', async e => {
            e.stopPropagation();
            const { error } = await supa.from('materials').update({ status: MAT_FLOW[i + 1] }).eq('id', m.id);
            if (error) { notify(error.message, 'error'); return; }
            cache.materials = null;
            renderPage();
          });
          if (canManage()) card.addEventListener('click', () => MODULES.materials.edit(m));
          col.appendChild(card);
        });
        board.appendChild(col);
      });
      listEl.appendChild(board);
    },
    edit(row) {
      openFormModal({
        title: row ? 'Modifier le matériel' : 'Ajouter du matériel',
        values: row || forSite('materials'),
        fields: [
          { name: 'name', label: 'Désignation', required: true, span: 2, mic: true, placeholder: 'Ex : Plaques BA13' },
          { name: 'quantity', label: 'Quantité', type: 'number', step: '0.01', min: 0, default: 0 },
          { name: 'unit',     label: 'Unité',    type: 'select', options: MAT_UNITS.map(u => [u, u]) },
          { name: 'status',   label: 'Statut',   type: 'select', options: MAT_FLOW.map(s => [s, MAT_STATUS[s][0]]) },
          { name: 'supplier', label: 'Fournisseur', placeholder: 'Ex : Point P' },
          { name: 'project_id', label: 'Chantier', type: 'select', options: projectOptions('Stock general') },
          { name: 'needed_by',  label: 'À avoir pour le', type: 'date' },
          { name: 'notes', label: 'Notes', type: 'textarea', span: 2, rows: 2 },
        ],
        onSubmit: p => saveRow('materials', p, row),
        onDelete: row && (() => deleteRow('materials', row, row.name)),
      });
    },
  },

  // ---------------- INTERVENANTS ----------------
  contractors: {
    key: 'contractors', table: 'contractors', extra: ['project_contractors'], newLabel: 'Nouvel intervenant',
    empty: "Aucun intervenant pour l'instant. Ajoute tes sous-traitants et intervenants (électricien, plaquiste, architecte…) avec leur tarif, puis rattache-les à tes chantiers.",
    defaultFilters: { q: '', kind: '' },
    filters: [
      { key: 'q', type: 'search', placeholder: 'Rechercher un intervenant...' },
      { key: 'kind', type: 'select', options: [['', 'Tous'], ...Object.entries(CONTRACTOR_KINDS).map(([k, v]) => [k, v[0] + 's'])] },
    ],
    match: (r, f) => (!f.kind || r.kind === f.kind) && textMatch(f.q, [r.name, r.trade, r.contact_name, r.notes]),
    summary: rows => {
      const lines = cache.project_contractors || [], due = lines.filter(l => l.status !== 'paye');
      return chip('Intervenants', rows.length) + chip('Convenu HT', fmtMoney(sumHT(lines)))
        + chip('Reste à payer HT', fmtMoney(sumHT(due)), sumHT(due) ? LINE_STATUS.en_cours[1] : undefined);
    },
    render(listEl, rows) {
      const lines = cache.project_contractors || [];
      const grid = document.createElement('div');
      grid.className = 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4';
      rows.forEach(c => {
        const mine = lines.filter(l => l.contractor_id === c.id);
        const sites = [...new Set(mine.map(l => projectName(l.project_id)).filter(Boolean))];
        const tel = E.dial(c.phone);
        const card = document.createElement('div');
        card.className = 'glass rounded-2xl p-5 transition cursor-pointer hover:border-brand-500/40';
        card.innerHTML = `
          <div class="flex items-start justify-between gap-3 mb-2">
            <div class="min-w-0">
              <div class="font-bold truncate">${escapeHtml(c.name)}</div>
              <div class="text-xs text-slate-500 truncate">${escapeHtml([c.trade, c.contact_name].filter(Boolean).join(' · ') || 'Métier à préciser')}</div>
            </div>
            ${badge(CONTRACTOR_KINDS[c.kind] || CONTRACTOR_KINDS.intervenant)}
          </div>
          <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm pt-3 border-t border-ink-700/50">
            ${tel ? `<a href="tel:${tel}" data-stop class="text-brand-400 font-medium underline">${escapeHtml(c.phone)}</a>` : '<span class="text-slate-600">Pas de téléphone</span>'}
            ${fmtRate(c) ? `<span class="text-slate-300">${escapeHtml(fmtRate(c))}</span>` : '<span class="text-slate-600">Tarif à préciser</span>'}
          </div>
          <div class="text-xs text-slate-500 mt-2 line-clamp-2">${sites.length
            ? `${escapeHtml(sites.join(', '))} · <b class="text-slate-300">${fmtMoney(sumHT(mine))} HT</b> convenus` : 'Pas encore sur un chantier'}</div>`;
        card.addEventListener('click', e => { if (!e.target.closest('[data-stop]')) openBenchSheet('Intervenant', { name: 'crew', id: c.id }, { who: c.id, closed: touched => { if (touched && state.page === 'contractors') renderPage(); } }); });
        grid.appendChild(card);
      });
      listEl.appendChild(grid);
    },
    edit(row) {
      openFormModal({
        title: row ? "Modifier l'intervenant" : 'Nouvel intervenant',
        values: row || {},
        fields: [
          { name: 'name', label: 'Nom ou société', required: true, span: 2, placeholder: 'Ex : Martin Électricité' },
          { name: 'kind', label: 'Type', type: 'select', options: Object.entries(CONTRACTOR_KINDS).map(([k, v]) => [k, v[0]]) },
          { name: 'trade', label: 'Métier / rôle', placeholder: 'Ex : Électricien' },
          { name: 'contact_name', label: 'Personne à contacter' },
          { name: 'phone', label: 'Téléphone', type: 'tel' },
          { name: 'email', label: 'Email', type: 'email', span: 2 },
          { name: 'rate', label: 'Tarif habituel HT (€)', type: 'number', min: 0, step: '0.01' },
          { name: 'rate_unit', label: 'Tarif compté', type: 'select', options: Object.entries(RATE_UNITS).map(([k, v]) => [k, v[0].toUpperCase() + v.slice(1)]) },
          { name: 'notes', label: 'Notes', type: 'textarea', span: 2, rows: 2, placeholder: 'Assurance décennale, SIRET, délais habituels...' },
        ],
        onSubmit: p => saveRow('contractors', p, row),
        onDelete: row && (async () => {
          const n = (cache.project_contractors || []).filter(l => l.contractor_id === row.id).length;
          const gone = await passagesOf(null, row.id), days = gone ? dayCount(gone) : 0; if (!gone) { notify("Je n'ai pas pu lire son planning. Réessaie quand ça capte.", 'error'); return false; }
          if (!(await askSheet(`Supprimer ${row.name} ?`, `${n ? `Il sera aussi retiré de ${plural(n, 'chantier')}, avec les prix notés${days ? ` et ${days > 1 ? `ses ${days} jours` : 'son jour'} de planning, passés compris` : ''}. ` : ''}On ne peut pas revenir en arrière.`, 'Le supprimer du carnet'))) return false;
          const { error } = await supa.from('contractors').delete().eq('id', row.id);
          if (error) { notify(error.message, 'error'); return false; }
          notify('Supprimé', 'success');
          cache.contractors = cache.project_contractors = null;
          renderPage();
          return true;
        }),
      });
    },
  },

  // ---------------- A PREVOIR ----------------
  todos: {
    key: 'todos', table: 'todos', extra: ['project_steps', 'project_progress'], before: () => loadPlanning(addDays(todayISO(), -14), addDays(todayISO(), 45), () => []), newLabel: 'Nouvelle tâche',
    empty: 'Aucune tâche. Note ici tout ce qu\'il ne faut pas oublier.',
    defaultFilters: { view: 'open', who: '', project: '' },
    filters: [
      { key: 'view', type: 'select', options: [['open', 'À faire'], ['done', 'Faites'], ['all', 'Toutes']] },
      { key: 'who',  type: 'select', options: [['', 'Tout le monde'], ['me', 'Mes tâches']] },
      { key: 'project', type: 'select', options: () => [['', 'Tous les chantiers'], ['none', 'Tâches générales'], ...state.projects.map(p => [p.id, p.name])] },
    ],
    match: (r, f) => (f.view === 'all' || (f.view === 'done' ? r.done : !r.done))
      && (!f.who || r.assigned_to === state.user.id)
      && (!f.project || (f.project === 'none' ? !r.project_id : r.project_id === f.project)),
    summary: rows => {
      const open = rows.filter(r => !r.done);
      const today = todayISO();
      return chip('À faire', open.length)
        + chip('En retard', open.filter(r => r.due_date && r.due_date < today).length, 'bg-rose-900/60 text-rose-300')
        + chip('Urgentes', open.filter(r => r.priority === 'urgente').length, TODO_PRIO.urgente[1])
        + chip('Faites', rows.length - open.length, 'bg-emerald-900/60 text-emerald-300');
    },
    render(listEl, rows, redraw) {
      const box = document.createElement('div');
      box.className = 'glass rounded-2xl p-2 md:p-3 space-y-1';
      sortTodos(rows).forEach(t => {
        const row = document.createElement('div');
        row.className = `flex items-start gap-3 p-3 rounded-lg hover:bg-ink-800/50 transition ${canManage() ? 'cursor-pointer' : ''}`;
        row.innerHTML = `
          <button type="button" class="check mt-0.5 w-6 h-6 shrink-0 rounded-full border-2 flex items-center justify-center transition ${t.done ? 'bg-emerald-500 border-emerald-500 text-onbrand' : 'border-slate-500 hover:border-brand-400'}" title="${t.done ? 'Marquer à faire' : 'Marquer comme fait'}">
            ${t.done ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M20 6L9 17l-5-5"/></svg>' : ''}
          </button>
          <div class="flex-1 min-w-0">
            <div class="font-medium ${t.done ? 'line-through text-slate-500' : ''}">${escapeHtml(t.title)}</div>
            ${t.details ? `<div class="text-xs text-slate-400 mt-0.5">${escapeHtml(t.details)}</div>` : ''}
            <div class="flex flex-wrap items-center gap-1.5 mt-1.5">
              ${badge(TODO_PRIO[t.priority])}
              ${dueBadge(t)}
              ${t.category ? `<span class="badge bg-ink-700 text-slate-400">${escapeHtml(t.category)}</span>` : ''}
              ${t.project_id ? `<span class="badge bg-ink-700 text-slate-300">&#127959; ${escapeHtml(projectName(t.project_id))}</span>` : ''}
              ${stepName(t) ? `<span class="badge bg-ink-700 text-slate-300">${escapeHtml(stepName(t))}</span>` : ''}
              ${t.assigned_to || ofContractor(t) ? `<span class="badge bg-ink-700 text-slate-300">&#128100; ${escapeHtml(t.assigned_to ? memberName(t.assigned_to) : whoName(seenPassages.get(t.passage_id) || {}))}</span>` : ''}
              ${t.passage_id && t.own_due && !t.done ? `<span class="badge bg-ink-700 text-slate-300">À finir pour le ${escapeHtml(E.dayMonth(t.own_due, todayISO()))}</span>` : ''}
              ${t.done && t.done_by ? `<span class="text-[11px] text-slate-500">fait par ${escapeHtml(memberName(t.done_by) || '?')} le ${fmtDate(t.done_at)}</span>` : ''}
            </div>
          </div>
        `;
        row.querySelector('.check').addEventListener('click', async e => {
          e.stopPropagation();
          const b = e.currentTarget, done = !t.done; if (b.disabled) return; b.disabled = true;
          const { error } = await supa.rpc('set_todo_done', { p_todo_id: t.id, p_done: done });
          if (error) { b.disabled = false; notify(error.message, 'error'); return; }
          // La coche se voit tout de suite ; l'avancement du chantier est relu juste apres, c'est la base qui le calcule
          const p = state.projects.find(x => x.id === t.project_id), was = p ? floorOf(p) : 0;
          Object.assign(t, todoState(done)); redraw();
          const got = hasSteps(t.project_id) ? await readProgress(t.project_id).catch(() => null) : null; if (got) putProgress(t.project_id, got);
          const now = p ? floorOf(p) : 0;
          if (done) notify(now > was ? `Étage ${now} posé : ${p.name}.` : 'Tâche terminée', 'success');
          settle();   // un trophee ? on regarde quand c'est calme
        });
        if (canManage()) row.addEventListener('click', () => MODULES.todos.edit(t));
        box.appendChild(row);
      });
      listEl.appendChild(box);
    },
    edit(row) {
      openFormModal({
        title: row ? 'Modifier la tâche' : 'Nouvelle tâche',   // une tache de passage suit son passage : chantier, jour et personne se changent la-bas
        values: row || forSite('todos'),
        fields: [
          { name: 'title', label: 'Titre', required: true, span: 2, mic: true, placeholder: 'Ex : Commander les rails R48' },
          { name: 'details', label: 'Détails', type: 'textarea', span: 2, rows: 2 },
          { name: 'priority', label: 'Priorité', type: 'select', default: 'normale', options: [['normale', 'Normal'], ['urgente', 'Urgent'], ['basse', 'Faible']] },
          ...(row?.passage_id ? [] : [{ name: 'due_date', label: 'Échéance', type: 'date' }]),
          { name: 'category', label: 'Catégorie', type: 'select', options: [['', '-- Aucune --'], ...TODO_CATEGORIES.map(c => [c, c])] },
          ...(row?.passage_id ? [] : [{ name: 'project_id', label: 'Chantier', type: 'select', options: projectOptions('Tâche générale') }]),
          { name: 'step_id', label: 'Nature des travaux', type: 'select', span: 2, options: [['', NO_STEP]] },
          ...(row?.passage_id ? [] : [{ name: 'assigned_to', label: 'Confiée à', type: 'select', span: 2, options: memberOptions }]),
        ],
        // les natures sont celles du chantier choisi ; sans travaux sur ce chantier, le champ disparait
        onOpen: form => { const site = form.elements.project_id || { value: row.project_id, addEventListener() {} };
          if (row?.passage_id) { const q = seenPassages.get(row.passage_id), box = document.createElement('div'); box.className = 'sm:col-span-2 md:col-span-2 rounded-xl bg-ink-900/50 p-3 flex flex-wrap items-center justify-between gap-3';
            box.innerHTML = `<div class="min-w-0 text-sm"><b>${escapeHtml(q ? whoName(q) : 'Dans un passage')}</b><div class="text-slate-400">${escapeHtml([projectName(row.project_id), q ? E.daysWords(q.days, todayISO()) : ''].filter(Boolean).join(' · '))}</div></div><button type="button" class="min-h-[44px] px-4 rounded-lg bg-ink-700 hover:bg-ink-600 text-sm font-semibold">Voir le passage</button>`;
            $('button', box).addEventListener('click', () => { form.closest('.fixed')?.remove(); openVisits({ id: row.project_id }, { then: b => b.see(row.passage_id, row.project_id), closed: touched => { if (touched && state.page === 'todos') renderPage(); } }); });
            $('[data-bind="fields"]', form)?.prepend(box); }
          const step = form.elements.step_id, fill = now => { const list = site.value ? projectSteps(site.value) : [];
            step.innerHTML = [...list.map(x => [x.id, x.name]), ['', NO_STEP]].map(([v, l]) => `<option value="${escapeHtml(v)}">${escapeHtml(l)}</option>`).join(''); step.value = list.some(x => x.id === now) ? now : ''; step.closest('div').hidden = !list.length; };
          const usual = () => lsGet(`gc.v.step.${site.value}`) || projectSteps(site.value).find(x => x.percent < 100)?.id;
          fill(row ? row.step_id : usual()); site.addEventListener('change', () => fill(row?.project_id === site.value ? row.step_id : usual())); },
        onSubmit: p => { if (row && loadFailed.has('project_steps') && (!('project_id' in p) || (p.project_id || null) === (row.project_id || null))) delete p.step_id;   // pas lue, donc pas choisie
          if (!projectSteps(row?.passage_id ? row.project_id : p.project_id).length && !row?.step_id) delete p.step_id; else if (p.project_id && !row) lsSet(`gc.v.step.${p.project_id}`, p.step_id || '-');
          if (row) { const moved = 'project_id' in p && (p.project_id || null) !== (row.project_id || null); Object.keys(p).forEach(k => { if ((p[k] || null) === (row[k] || null) && !(k === 'step_id' && moved)) delete p[k]; }); if (!Object.keys(p).length) return true; }   // un collegue a pu la donner a quelqu'un entre-temps
          return saveRow('todos', p, row); },
        onDelete: row && (() => deleteRow('todos', row, row.title)),
      });
    },
  },

  // ---------------- MESSAGES ----------------
  messages: {
    key: 'messages', table: 'announcements', newLabel: 'Nouveau message',
    empty: "Aucun message. Le patron et les chefs peuvent publier des annonces visibles par toute l'équipe.",
    defaultFilters: { priority: '' },
    filters: [
      { key: 'priority', type: 'select', options: [['', 'Tous les messages'], ...Object.entries(MSG_PRIO).map(([k, v]) => [k, v[0]])] },
    ],
    match: (r, f) => !f.priority || r.priority === f.priority,
    render(listEl, rows) {
      const box = document.createElement('div');
      box.className = 'space-y-4 max-w-3xl';
      const seen = readMsgs(), unread = rows.filter(m => m.author_id !== state.user.id && !seen.includes(m.id) && Date.now() - Date.parse(m.created_at) < BOARD_MS)
        .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).map(m => m.id);
      if (unread.length) markRead(unread, true);   // affiche en entier ici : c'est lu
      sortMessages(rows).forEach(m => {
        const card = document.createElement('div');
        card.className = `glass rounded-2xl p-5 border-l-4 ${MSG_PRIO[m.priority][2]}`;
        card.innerHTML = `
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="font-bold text-lg">${m.pinned ? '<span title="Épinglé">&#128204;</span> ' : ''}${escapeHtml(m.title)}</div>
              <div class="text-xs text-slate-500 mt-0.5">${escapeHtml(memberName(m.author_id) || 'Équipe')} &middot; ${fmtDateTime(m.created_at)}</div>
            </div>
            ${badge(MSG_PRIO[m.priority])}
          </div>
          <div class="text-sm text-slate-200 mt-3 whitespace-pre-line">${escapeHtml(m.content)}</div>
          ${canManage() ? `
            <div class="flex gap-2 justify-end mt-4 pt-3 border-t border-ink-700/50">
              <button type="button" class="pin text-xs bg-ink-700 hover:bg-ink-600 text-slate-200 px-3 py-1.5 rounded-lg">${m.pinned ? 'Désépingler' : 'Épingler'}</button>
              <button type="button" class="edit text-xs bg-ink-700 hover:bg-ink-600 text-slate-200 px-3 py-1.5 rounded-lg">Modifier</button>
            </div>` : ''}
        `;
        card.querySelector('.pin')?.addEventListener('click', async () => {
          const { error } = await supa.from('announcements').update({ pinned: !m.pinned }).eq('id', m.id);
          if (error) { notify(error.message, 'error'); return; }
          cache.announcements = null;
          renderPage();
        });
        card.querySelector('.edit')?.addEventListener('click', () => MODULES.messages.edit(m));
        box.appendChild(card);
      });
      listEl.appendChild(box);
    },
    edit(row) {
      openFormModal({
        title: row ? 'Modifier le message' : 'Nouveau message',
        values: row || {},
        fields: [
          { name: 'title', label: 'Titre', required: true, span: 2, mic: true, placeholder: "Ex : Réunion d'équipe lundi 7h30" },
          { name: 'content', label: 'Message', type: 'textarea', required: true, span: 2, rows: 5 },
          { name: 'priority', label: 'Importance', type: 'select', options: Object.entries(MSG_PRIO).map(([k, v]) => [k, v[0]]) },
          { name: 'pinned', label: 'Épinglé', type: 'checkbox', checkLabel: 'Garder en haut de la liste' },
        ],
        onSubmit: p => { justWrote = !row && state.page === 'dashboard'; return saveRow('announcements', p, row).then(ok => { if (!ok) justWrote = false; return ok; }); },
        onDelete: row && (() => deleteRow('announcements', row, row.title)),
      });
    },
  },
};

// ============================================================
// JOURNAL DE CHANTIER (notes datees, ouvert a toute l'équipe)
// ============================================================
const PHOTO_BUCKET = 'chantier-photos';
// Ajoute une note (et sa photo) au journal d'un chantier. Renvoie l'erreur, ou null si tout s'est bien passe.
async function addJournalEntry(project, content, file) {
  let photo_path = null, error = null;
  if (file) {
    try {
      const blob = await E.shrinkPhoto(file);
      photo_path = `${project.company_id}/${project.id}/${E.newId()}.jpg`;
      ({ error } = await supa.storage.from(PHOTO_BUCKET).upload(photo_path, blob, { contentType: 'image/jpeg' }));
    } catch (e) { error = { message: "Cette image n'a pas pu être lue. Essaie avec une autre photo." }; }
  }
  if (!error) {
    ({ error } = await supa.from('project_notes').insert({ company_id: project.company_id, project_id: project.id, content, photo_path }));
    if (error && photo_path) await supa.storage.from(PHOTO_BUCKET).remove([photo_path]);
  }
  if (!error) {
    // le journal du jour compte tout de suite ; la base confirme quand c'est calme
    if (rewards) {
      if (photo_path) rewards.counts.photos++;
      const d = rewards.week.find(x => String(x.day).slice(0, 10) === todayISO());
      if (d && !d.filled) { d.filled = true; rewards.counts.journal_days++; }
    }
    settle();
  }
  return error || null;
}

// Bouton photo de la barre du bas : on prend la photo d'abord, on choisit le chantier ensuite
// projectId : chantier deja choisi ; stay : rester ou l'on est au lieu d'ouvrir le journal (renvoie le chantier une fois la photo partie)
async function openQuickPhoto(file, { projectId = null, stay = null } = {}) {
  if (needProjects()) await loadProjects();
  // Les chantiers ouverts d'abord ; celui ou je suis place aujourd'hui est propose d'office
  const open = state.projects.filter(p => !['termine', 'archive'].includes(p.status));
  const list = [...(open.length ? open : state.projects)];
  const books = isOwner() && !projectId && !stay;   // le patron, depuis le bouton du bas : chantier ou comptabilité
  if (!list.length) { if (books) return openReceipt({ file }); notify("Aucun chantier pour l'instant : crée-en un pour y ranger tes photos.", 'info'); return; }
  // deux chantiers dans la journee : celui du matin avant 13 h, celui de l'apres-midi ensuite
  const { data: plan } = await askPlanning(todayISO(), todayISO()), mine = E.onDay((plan || []).filter(x => x.user_id === state.user.id), todayISO()), noon = new Date().getHours() < 13 ? 'aprem' : 'matin';
  const todayId = (mine.find(x => x.s !== noon) || mine[0])?.p.project_id, chosen = projectId || todayId;
  if (projectId && !list.some(p => p.id === projectId)) list.unshift(state.projects.find(p => p.id === projectId));
  const input = 'w-full bg-ink-900 border border-ink-700 rounded-lg px-3 py-2.5 focus:outline-none focus:border-brand-500';
  const url = URL.createObjectURL(file);
  const el = openSheet('Nouvelle photo', `${books ? `<div role="group" aria-label="Où ranger cette photo" class="grid grid-cols-2 gap-2 px-2 mb-3"><button type="button" class="rc-kind" data-dest="site" aria-pressed="true">Chantier</button><button type="button" class="rc-kind" data-dest="compta" aria-pressed="false">Comptabilité</button></div>` : ''}
    <form data-form="quick-photo" class="space-y-3 px-2">
      <img alt="Photo à ajouter" class="w-full max-h-56 object-cover rounded-xl bg-ink-900">
      <label class="block text-sm font-medium">Chantier
        <select name="project" class="${input} mt-1">${list.map(p => `<option value="${escapeHtml(p.id)}" ${p.id === chosen ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}</select>
        ${!projectId && todayId && list.some(p => p.id === todayId) ? '<span class="block text-xs text-slate-500 font-normal mt-1">Ton chantier du jour est déjà choisi.</span>' : ''}
      </label>
      <div class="flex gap-2">
        <textarea name="content" rows="2" maxlength="5000" placeholder="Un mot sur la photo (facultatif)" class="${input} flex-1 text-sm"></textarea>
        <div data-bind="mic" class="self-start"></div>
      </div>
      <p data-bind="photo-error" class="text-sm text-rose-300" role="alert" hidden></p>
      <button type="submit" class="w-full bg-brand-500 hover:bg-brand-400 text-onbrand font-bold py-3 rounded-lg transition">Ajouter au journal</button>
    </form>
    ${books ? `<form data-form="receipt" class="space-y-3 px-2 pb-2" novalidate hidden><img alt="Photo du justificatif" class="w-full max-h-40 object-contain rounded-xl bg-ink-900">${receiptFields({ kind: '', day: todayISO(), note: '', amount: null }, true)}</form>` : ''}`);
  $$('img', el).forEach(i => { i.src = url; });
  const form = $('form[data-form="quick-photo"]', el);
  let drop = () => {};   // ce qu'il reste à vérifier côté comptabilité quand la fiche se ferme
  if (books) { const rf = $('form[data-form="receipt"]', el); drop = wireReceipt(rf, { file, done: r => { URL.revokeObjectURL(url); el.remove(); receiptDone(r); } });
    $$('[data-dest]', el).forEach(b => b.addEventListener('click', () => { const c = b.dataset.dest === 'compta'; $$('[data-dest]', el).forEach(x => x.setAttribute('aria-pressed', String(x === b))); rf.hidden = !c; form.hidden = c; }));
    el.addEventListener('click', () => { if (!el.isConnected) drop(); }); }
  const mic = micButton(form.elements.content);
  if (mic) $('[data-bind="mic"]', el).appendChild(mic);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const project = state.projects.find(p => p.id === form.elements.project.value);
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'Envoi de la photo…';
    const error = await addJournalEntry(project, form.elements.content.value.trim(), file);
    if (error) { const box = $('[data-bind="photo-error"]', el);   // la photo et le texte restent a l'ecran
      btn.disabled = false; btn.textContent = 'Réessayer'; box.hidden = false; box.textContent = `La photo n'est pas partie. ${friendly(error.message)}`; return; }
    URL.revokeObjectURL(url); el.remove(); drop();
    if (stay) return stay(project);
    notify(`Photo ajoutée au journal de ${project.name}`, 'success');
    openNotesModal(project);
  });
}

// ============================================================
// COMPTABILITÉ (les justificatifs du patron : tickets et factures en photo)
// ============================================================
// ---------- Comptabilité ----------
// Le patron seul : la base le garantit (028), l'appli ne demande rien pour les autres rôles.
const RECEIPT_BUCKET = 'justificatifs', RECEIPT_COLS = 'id, kind, day, note, amount, photo_path, created_at', PDF_MAX = 120;
const isOwner = () => state.profile?.role === 'admin';
const compta = { month: '', kind: '' };   // le mois et le type regardés : on y revient
const receiptOrder = (a, b) => String(b.day).localeCompare(String(a.day)) || String(b.created_at || '').localeCompare(String(a.created_at || ''));
const amountText = n => n == null || n === '' ? '' : E.euros(n).replace(/\s€$/, '').replace(/\s/g, '');   // « 84,30 » dans la case à remplir
const INPUT = 'w-full bg-ink-900 border border-ink-700 rounded-lg px-3 py-2.5 focus:outline-none focus:border-brand-500';
// Tous les justificatifs entre deux dates, par paquets de 1000 (la base n'en rend pas plus à la fois)
async function readReceipts(from, to) {
  const out = [];
  for (let i = 0; i < 6; i++) {
    const { data, error } = await supa.from('receipts').select(RECEIPT_COLS).gte('day', from).lte('day', to).order('day', { ascending: false }).order('id').range(i * 1000, i * 1000 + 999);
    if (error) return { error };
    out.push(...(data || []));
    if ((data || []).length < 1000) break;
  }
  return { data: out.sort(receiptOrder) };
}

async function renderAccounting(host) {
  if (!isOwner()) return;
  const turn = ++renderTurn, now = todayISO().slice(0, 7);
  if (!E.period(compta.month) || compta.month > now) compta.month = now;
  const per = E.period(compta.month), title = E.cap(per.label);
  const box = document.createElement('div');   // les gestes vivent sur cette boîte : en changeant de page, ils partent avec elle
  box.innerHTML = '<div class="spinner mx-auto my-10"></div>'; host.replaceChildren(box);
  const { data, error } = await readReceipts(per.from, per.to);
  if (turn !== renderTurn) return;
  const all = data || [], urls = {};
  if (all.length) {
    const { data: signed } = await supa.storage.from(RECEIPT_BUCKET).createSignedUrls(all.map(r => r.photo_path), 3600).catch(() => ({}));
    if (turn !== renderTurn) return;
    (signed || []).forEach(s => { if (s.signedUrl) urls[s.path] = s.signedUrl; });
  }
  const arrow = d => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  const nav = 'rc-nav', chip = (k, label, n) => `<button type="button" class="rc-chip" data-filter="${k}" aria-pressed="${compta.kind === k}">${escapeHtml(label)}${n != null ? ` <span>${n}</span>` : ''}</button>`;
  const paint = () => {
    const kinds = E.receiptTotals(all).byKind;
    if (compta.kind && !kinds.some(k => k.kind === compta.kind)) compta.kind = '';
    const rows = compta.kind ? all.filter(r => r.kind === compta.kind) : all, tot = E.receiptTotals(rows);
    box.innerHTML = `<div data-bind="compta" class="max-w-2xl mx-auto">
      <div class="flex items-center justify-between gap-2 mb-1">
        <button type="button" class="${nav}" data-do="prev" aria-label="Mois précédent">${arrow('M15 18l-6-6 6-6')}</button>
        <h2 class="text-lg font-bold text-center min-w-0" data-bind="month">${escapeHtml(title)}</h2>
        <button type="button" class="${nav}" data-do="next" aria-label="Mois suivant" ${compta.month >= now ? 'disabled' : ''}>${arrow('M9 18l6-6-6-6')}</button>
      </div>
      <p class="text-sm text-slate-400 text-center mb-4" data-bind="compta-total">${error ? '' : tot.n ? `${plural(tot.n, 'justificatif')}${tot.n > tot.missing ? ` · <b class="text-slate-200">${E.euros(tot.sum)}</b>` : ''}${tot.missing ? ` · ${tot.missing} sans montant` : ''}` : ''}</p>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-4">
        <label class="rc-add bg-brand-500 hover:bg-brand-400 text-onbrand">Ajouter un justificatif<input type="file" accept="image/*" data-bind="receipt-file" class="sr-only"></label>
        <button type="button" data-do="send" class="rc-add bg-ink-700 hover:bg-ink-600">Envoyer au comptable</button>
      </div>
      ${error ? `<div class="glass rounded-xl p-4 text-center" role="alert"><p class="mb-3">Je n'ai pas pu lire tes justificatifs. ${escapeHtml(friendly(error.message))}</p><button type="button" data-do="reload" class="bg-ink-700 hover:bg-ink-600 font-bold px-4 py-2.5 rounded-lg">Réessayer</button></div>`
        : !all.length ? `<div class="glass rounded-xl p-5 text-center"><p class="font-semibold mb-1">Aucun justificatif en ${escapeHtml(per.label)}.</p><p class="text-sm text-slate-400">Prends en photo un ticket ou une facture : il est rangé ici, daté, avec son type.</p></div>`
        : `${kinds.length > 1 ? `<div class="flex flex-wrap gap-2 mb-3" role="group" aria-label="Filtrer par type">${chip('', 'Tous', all.length)}${kinds.map(k => chip(k.kind, k.label, k.n)).join('')}</div>` : ''}
           <div data-bind="receipts">${rows.map(r => `<button type="button" class="rc-line glass" data-id="${escapeHtml(r.id)}">
             ${urls[r.photo_path] ? `<img src="${escapeHtml(urls[r.photo_path])}" alt="" loading="lazy" decoding="async">` : '<span class="rc-nophoto" aria-hidden="true"></span>'}
             <span class="min-w-0 flex-1"><b class="block truncate">${escapeHtml(E.receiptKind(r.kind))}</b><span class="block text-sm text-slate-400 truncate">${escapeHtml(fmtDate(r.day))}${r.note ? ` · ${escapeHtml(r.note)}` : ''}</span></span>
             ${r.amount != null ? `<b class="shrink-0 text-sm">${E.euros(r.amount)}</b>` : ''}</button>`).join('')}</div>`}
      <p class="text-xs text-slate-500 text-center mt-5">Toi seul vois cette page. Garde aussi les originaux papier.</p>
    </div>`;
  };
  paint();
  const move = n => { compta.month = E.monthShift(compta.month, n); compta.kind = ''; renderAccounting(host); };
  box.onclick = e => {
    const b = e.target.closest('[data-do], [data-filter], [data-id]'); if (!b) return;
    if (b.dataset.do === 'prev') return move(-1);
    if (b.dataset.do === 'next') return move(1);
    if (b.dataset.do === 'reload') return renderAccounting(host);
    if (b.dataset.do === 'send') return openSendReceipts();
    if (b.dataset.filter != null) { compta.kind = b.dataset.filter; return paint(); }
    const row = all.find(r => r.id === b.dataset.id);
    if (row) openReceipt({ row, url: urls[row.photo_path] || '' });
  };
  box.onchange = e => { const i = e.target.closest('[data-bind="receipt-file"]'); if (!i) return; const f = i.files[0]; i.value = ''; if (f) openReceipt({ file: f }); };
}

// Ce qui suit un justificatif rangé, corrigé ou supprimé : le dire, et montrer son mois si la page est ouverte
function receiptDone(r, what = 'rangé') {
  if (r) { compta.month = String(r.day).slice(0, 7); compta.kind = ''; }
  if (state.page === 'accounting') { notify(`Justificatif ${what}.`, 'success'); renderPage(); }
  else notify('Justificatif rangé dans la comptabilité.', 'success', { label: 'Voir', run: () => navigate('accounting') });
}

// Les cases d'un justificatif : type, date, montant, description (écrite ou dictée)
const receiptFields = (v, isNew) => `
  <div role="group" aria-label="Type de justificatif" class="grid grid-cols-2 gap-2">${E.RECEIPT_KINDS.map(([k, l]) => `<button type="button" class="rc-kind" data-kind="${k}" aria-pressed="${v.kind === k}">${escapeHtml(l)}</button>`).join('')}</div>
  <div class="grid grid-cols-2 gap-2">
    <label class="block text-sm font-medium min-w-0">Date<input type="date" name="day" required value="${escapeHtml(v.day)}" max="${todayISO()}" class="${INPUT} mt-1 min-w-0"></label>
    <label class="block text-sm font-medium min-w-0">Montant TTC<input name="amount" inputmode="decimal" autocomplete="off" maxlength="12" placeholder="Facultatif" value="${escapeHtml(amountText(v.amount))}" class="${INPUT} mt-1 min-w-0"></label>
  </div>
  <div class="flex gap-2">
    <textarea name="note" rows="2" maxlength="500" placeholder="Description (facultatif)" aria-label="Description" class="${INPUT} flex-1 text-sm min-w-0">${escapeHtml(v.note || '')}</textarea>
    <div data-bind="mic" class="self-start"></div>
  </div>
  <p data-bind="receipt-error" class="text-sm text-rose-300" role="alert" hidden></p>
  <button type="submit" class="w-full bg-brand-500 hover:bg-brand-400 text-onbrand font-bold py-3 rounded-lg transition">${isNew ? 'Ranger dans la comptabilité' : 'Enregistrer'}</button>`;

// Branche une fiche de justificatif. file : une nouvelle photo ; row : un justificatif à corriger.
// Réessayer n'écrit jamais deux fois : le même numéro et le même nom de photo servent à chaque essai.
// Rend `left`, à appeler quand la fiche se ferme : il attend l'envoi en cours, puis regarde ce qu'il y a vraiment dans la base.
function wireReceipt(form, { file = null, row = null, done }) {
  const id = row?.id || E.newId(), path = row?.photo_path || `${state.company.id}/${id}.jpg`, sent = { file: !file, row: !!row, blob: null, busy: null, last: null };
  let kind = row?.kind || '', gone = false;
  const err = $('[data-bind="receipt-error"]', form), say = t => { err.hidden = !t; err.textContent = t || ''; };
  $$('[data-kind]', form).forEach(b => b.addEventListener('click', () => { kind = b.dataset.kind; $$('[data-kind]', form).forEach(x => x.setAttribute('aria-pressed', String(x === b))); say(''); }));
  const mic = micButton(form.elements.note); if (mic) $('[data-bind="mic"]', form).appendChild(mic);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]'), day = form.elements.day.value, amount = E.parseAmount(form.elements.amount.value), note = form.elements.note.value.trim();
    if (sent.busy) return;
    if (!kind) return say('Choisis le type de justificatif.');
    if (!/^\d{4}-\d\d-\d\d$/.test(day) || day < '2000-01-01') return say('Vérifie la date.');
    if (day > todayISO()) return say('Cette date est dans le futur. Vérifie-la.');
    if (Number.isNaN(amount)) return say('Écris le montant en chiffres, par exemple 84,30. Ou laisse la case vide.');
    if (note.length > 500) return say('La description est trop longue (500 caractères au plus). Raccourcis-la.');   // la dictée n'a pas de limite
    const label = row ? 'Enregistrer' : 'Ranger dans la comptabilité', values = { kind, day, note, amount };
    btn.disabled = true; btn.textContent = sent.file ? 'Enregistrement…' : 'Envoi de la photo…'; say('');
    sent.last = { id, ...values, photo_path: path };
    sent.busy = saveReceipt({ id, path, file, sent, isNew: !row, values });
    const error = await sent.busy; sent.busy = null;
    btn.disabled = false;
    if (error) { btn.textContent = 'Réessayer'; return say(`${row ? "Ce n'est pas enregistré" : "Le justificatif n'est pas rangé"}. ${friendly(error.message)}`); }
    btn.textContent = label; sent.row = true;
    done(sent.last);
  });
  return async () => {
    if (gone || row || !file || !sent.last) return;   // rien n'a été envoyé : rien à vérifier
    gone = true;
    const late = !!sent.busy; if (late) await sent.busy;
    if (sent.row) return;                              // l'envoi a abouti : c'est déjà dit
    const { data, error } = await supa.from('receipts').select('id').eq('id', id).maybeSingle();
    if (error) return notify("Je n'ai pas pu vérifier si ce justificatif est rangé. Regarde dans la Comptabilité avant de le reprendre en photo.", 'info');
    if (data) { sent.row = true; return receiptDone(sent.last); }   // il était rangé : la réponse s'était perdue
    if (sent.file) await supa.storage.from(RECEIPT_BUCKET).remove([path]).catch(() => {});
    if (late) notify("Le justificatif n'a pas été rangé : l'envoi n'est pas passé. Reprends-le en photo.", 'error');
  };
}
// Corriger : si la ligne n'existe plus (supprimée ailleurs), on le dit au lieu de faire croire que c'est corrigé
async function updateReceipt(id, values) {
  const { data, error } = await supa.from('receipts').update(values).eq('id', id).select('id');
  return error || ((data || []).length ? null : { message: "Ce justificatif n'existe plus : il a été supprimé entre-temps." });
}
async function saveReceipt({ id, path, file, sent, isNew, values }) {
  if (!isNew) return updateReceipt(id, values);
  if (!sent.file) {
    try { sent.blob ||= await E.shrinkPhoto(file); } catch (e) { return { message: "Cette image n'a pas pu être lue. Essaie avec une autre photo." }; }
    const { error } = await supa.storage.from(RECEIPT_BUCKET).upload(path, sent.blob, { contentType: 'image/jpeg' });
    if (error && !/already exists|duplicate/i.test(error.message) && String(error.statusCode) !== '409') return error;   // « existe déjà » : l'envoi d'avant était passé
    sent.file = true;
  }
  const { error } = await supa.from('receipts').insert({ id, company_id: state.company.id, ...values, photo_path: path });
  if (!error) return null;
  if (error.code !== '23505') return error;
  return updateReceipt(id, values);   // déjà écrit à l'essai d'avant : on y met ce qui est à l'écran
}

// La fiche d'un justificatif, seule (depuis la page Comptabilité)
function openReceipt({ file = null, row = null, url = '' } = {}) {
  const src = file ? URL.createObjectURL(file) : url;
  const el = openSheet(row ? 'Justificatif' : 'Nouveau justificatif', `
    <form data-form="receipt" class="space-y-3 px-2 pb-2" novalidate>
      ${src ? (row ? `<a href="${escapeHtml(src)}" target="_blank" rel="noopener" aria-label="Voir la photo en grand">` : '') + '<img alt="Photo du justificatif" class="w-full max-h-40 object-contain rounded-xl bg-ink-900">' + (row ? '</a>' : '') : ''}
      ${receiptFields(row || { kind: '', day: todayISO(), note: '', amount: null }, !row)}
      ${row ? '<div data-bind="receipt-del"></div>' : ''}
    </form>`);
  const form = $('form', el), img = $('img', el); if (img) img.src = src;
  const close = () => { if (file) URL.revokeObjectURL(src); el.remove(); };
  const left = wireReceipt(form, { file, row, done: r => { close(); receiptDone(r, row ? 'corrigé' : 'rangé'); } });
  // supprimer : une confirmation dans la fiche, puis la ligne, puis sa photo
  const cut = { busy: null, tried: false, done: false };
  const wipe = async () => {   // la photo suit la ligne ; si elle reste, on le dit et on peut réessayer
    const { error } = await supa.storage.from(RECEIPT_BUCKET).remove([row.photo_path]).catch(e => ({ error: e }));
    if (error) return notify("Justificatif supprimé, mais sa photo n'est pas encore effacée.", 'error', { label: 'Réessayer', run: wipe });
    notify('Justificatif supprimé.', 'success'); };
  const removed = () => { cut.done = true; if (state.page === 'accounting') renderPage(); return wipe(); };
  el.addEventListener('click', async () => {
    if (el.isConnected) return;
    if (file) URL.revokeObjectURL(src);
    left();
    if (!cut.tried || cut.done) return;               // fermée sans savoir si la suppression est passée : on regarde
    if (cut.busy) { await cut.busy; if (cut.done) return; }
    const { data, error } = await supa.from('receipts').select('id').eq('id', row.id).maybeSingle();
    if (!error && !data) removed();
  });
  if (!row) return;
  const del = $('[data-bind="receipt-del"]', el), ask = () => { del.innerHTML = '<button type="button" data-do="delete" class="w-full text-rose-300 font-semibold py-2.5 text-sm">Supprimer ce justificatif</button>'; };
  ask();
  del.addEventListener('click', async e => {
    const b = e.target.closest('[data-do]'); if (!b || cut.busy) return;
    if (b.dataset.do === 'keep') return ask();
    if (b.dataset.do === 'delete') { del.innerHTML = `<p class="text-sm text-center mb-2" role="alert">Supprimer ce justificatif\u00a0? Sa photo sera effacée.</p><div class="grid grid-cols-2 gap-2"><button type="button" data-do="keep" class="bg-ink-700 hover:bg-ink-600 font-bold py-2.5 rounded-lg">Garder</button><button type="button" data-do="delete-yes" class="bg-rose-600 hover:bg-rose-500 text-white font-bold py-2.5 rounded-lg">Oui, supprimer</button></div>`; return; }
    b.disabled = true; b.textContent = 'Suppression…'; cut.tried = true;
    cut.busy = supa.from('receipts').delete().eq('id', row.id).then(x => x, e => ({ error: e }));
    const { error } = await cut.busy; cut.busy = null;
    if (cut.done) return;
    if (error) { b.disabled = false; b.textContent = 'Réessayer'; $('p', del).textContent = `Ce n'est pas supprimé. ${friendly(error.message)}`; return; }
    close(); removed();
  });
}

// « Envoyer au comptable » : on choisit la période, l'appli fabrique le PDF (résumé par type, puis une page par justificatif).
// Plus de PDF_MAX justificatifs : plusieurs PDF de taille égale, numérotés à la suite, pour qu'ils restent envoyables.
async function openSendReceipts() {
  const today = todayISO(), choices = E.periodChoices(today), from = choices.map(p => p.from).sort()[0];
  const el = openSheet('Envoyer au comptable', '<div data-bind="send" class="px-2 pb-3"></div>'), box = $('[data-bind="send"]', el);
  let all = null, made = null, per = null, parts = [], cur = 0;
  const free = () => { if (made) URL.revokeObjectURL(made.url); made = null; };
  const inPer = p => all.filter(r => r.day >= p.from && r.day <= p.to);
  const other = '<button type="button" data-do="again" class="w-full text-slate-400 font-semibold py-2.5 text-sm">Autre période</button>';
  const pick = () => { free();
    box.innerHTML = `<p class="text-sm text-slate-400 mb-3">Choisis la période. Je prépare un PDF : le résumé par type, puis une page par justificatif avec sa photo.</p>`
      + choices.map(p => { const n = inPer(p).length; return `<button type="button" class="rc-period" data-period="${p.key}" ${n ? '' : 'disabled'}><b>${escapeHtml(E.cap(p.label.replace(/ \(.*/, '')))}</b><span>${n ? plural(n, 'justificatif') : 'aucun'}</span></button>`; }).join(''); };
  const split = () => {   // du plus ancien au plus récent, en parts égales
    const rows = inPer(per).sort((a, b) => receiptOrder(b, a)), n = Math.max(1, Math.ceil(rows.length / PDF_MAX)), size = Math.ceil(rows.length / n);
    parts = Array.from({ length: n }, (_, i) => rows.slice(i * size, (i + 1) * size));
    return n > 1 ? menu() : build(0); };
  const menu = () => { free();
    box.innerHTML = `<p class="mb-3">${parts.reduce((s, p) => s + p.length, 0)} justificatifs sur cette période : je les range en ${parts.length} PDF, pour qu'ils restent faciles à envoyer.</p>`
      + parts.map((p, i) => `<button type="button" class="rc-period" data-part="${i}"><b>PDF ${i + 1} sur ${parts.length}</b><span>${escapeHtml(fmtDate(p[0].day))} au ${escapeHtml(fmtDate(p[p.length - 1].day))}</span></button>`).join('') + other; };
  const build = async i => {
    const rows = parts[i], n = parts.length, first = parts.slice(0, i).reduce((s, p) => s + p.length, 0); cur = i; free();
    box.innerHTML = `<div class="text-center py-6" role="status"><div class="spinner mx-auto mb-3"></div><p>Je prépare le PDF… <span data-bind="pdf-n">0</span> sur ${rows.length}</p></div>`;
    const out = new Array(rows.length); let next = 0, doneN = 0;
    const one = async () => { for (let k = next++; k < rows.length; k = next++) {
      try { const { data, error } = await supa.storage.from(RECEIPT_BUCKET).download(rows[k].photo_path); if (error || !data) throw new Error('photo');
        out[k] = new Uint8Array(await (await E.shrinkPhoto(data, 1200, .62)).arrayBuffer()); } catch (e) { out[k] = null; }
      const c = $('[data-bind="pdf-n"]', box); if (c) c.textContent = ++doneN; } };
    await Promise.all([one(), one(), one()]);
    if (!el.isConnected || cur !== i) return;
    const label = n > 1 ? `${per.label}, partie ${i + 1} sur ${n}` : per.label;
    const pdf = E.receiptsPdf({ company: state.company?.name || '', label, made: today, first, rows: rows.map((r, k) => ({ ...r, jpeg: out[k] })) });
    const name = `justificatifs-${per.key}${n > 1 ? `-${i + 1}sur${n}` : ''}.pdf`, file = new File([pdf], name, { type: 'application/pdf' }), lost = out.filter(x => !x).length;
    made = { file, url: URL.createObjectURL(file), title: `Justificatifs ${label}` };
    const size = pdf.length < 1e6 ? `${Math.max(1, Math.round(pdf.length / 1024))} Ko` : `${(pdf.length / 1048576).toFixed(1).replace('.', ',')} Mo`;
    let can = false; try { can = !!navigator.canShare?.({ files: [file] }) && !!navigator.share; } catch (e) {}
    box.innerHTML = `<p class="mb-1"><b>PDF prêt</b> : ${escapeHtml(label)}, ${plural(rows.length, 'justificatif')}, ${size}.</p>`
      + (lost ? `<p class="text-sm text-amber-300 mb-2" role="alert">${lost > 1 ? `${lost} photos n'ont pas pu être jointes` : "Une photo n'a pas pu être jointe"}. Vérifie ta connexion.</p><button type="button" data-do="retry" class="rc-add bg-ink-700 hover:bg-ink-600 w-full mb-2">Réessayer</button>` : '<p class="text-sm text-slate-400 mb-3">Le résumé par type, puis une page par justificatif.</p>')
      + (can ? '<button type="button" data-do="share" class="rc-add bg-brand-500 hover:bg-brand-400 text-onbrand w-full mb-2">Envoyer (e-mail, message…)</button>' : '')
      + `<a download="${escapeHtml(name)}" href="${made.url}" class="rc-add ${can ? 'bg-ink-700 hover:bg-ink-600' : 'bg-brand-500 hover:bg-brand-400 text-onbrand'} w-full mb-2">Télécharger le PDF</a>`
      + (n > 1 ? '<button type="button" data-do="parts" class="rc-add bg-ink-700 hover:bg-ink-600 w-full mb-2">Les autres PDF</button>' : '') + other;
  };
  el.addEventListener('click', async e => {
    if (!el.isConnected) return free();
    const b = e.target.closest('[data-period], [data-part], [data-do]'); if (!b || !all) return;
    if (b.dataset.period) { per = E.period(b.dataset.period); return split(); }
    if (b.dataset.part) return build(Number(b.dataset.part));
    if (b.dataset.do === 'again') return pick();
    if (b.dataset.do === 'parts') return menu();
    if (b.dataset.do === 'retry') return build(cur);
    if (b.dataset.do === 'share' && made) { try { await navigator.share({ files: [made.file], title: made.title }); } catch (x) { if (x?.name !== 'AbortError') notify("Le partage n'a pas marché. Télécharge le PDF, puis envoie-le.", 'error'); } }
  });
  const load = async () => {
    box.innerHTML = '<div class="spinner mx-auto my-8"></div>';
    const { data, error } = await readReceipts(from, today);
    if (!el.isConnected) return;
    if (error) { box.innerHTML = `<p class="mb-3" role="alert">Je n'ai pas pu lire tes justificatifs. ${escapeHtml(friendly(error.message))}</p><button type="button" data-do="load" class="rc-add bg-ink-700 hover:bg-ink-600 w-full">Réessayer</button>`; $('[data-do="load"]', box).addEventListener('click', load); return; }
    all = data; pick();
  };
  load();
}

// ============================================================
// PLANNING (qui est sur quel chantier, semaine par semaine)
// ============================================================
// Le planning suit les dates des chantiers : un chantier est « prevu » un jour donne d'apres son debut et sa fin
const inDates = E.inDates;
const fmtShort = iso => dateOf(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

// La page entiere est un établi ouvert sur le planning : memes gestes, meme « Annuler » que sur l'accueil
async function renderPlanning(host, force) {
  const turn = ++renderTurn, today = todayISO(), day = state.planDay || today, monday = mondayOf(day);
  state.planDay = null;
  host.innerHTML = '<div class="etabli flat in-page"><div class="spinner mx-auto my-10"></div></div>';
  const h = { passages: [], plan: [], at: 0, from: addDays(monday, -7), to: addDays(monday, 28) };
  await readHome(h, force, false);
  if (state.page !== 'planning' || turn !== renderTurn) return;
  let bench = null;
  const api = { get at() { return h.at; }, busy: () => bench.busy(), patch() {}, async refresh() { await readHome(h, true, false); if (home === api) bench.repaint(); }, close() { bench.close(); } };
  bench = openBench($('.etabli', host), h, null, { patch() {}, gone: () => {}, refresh: () => readHome(h, true, false) }, { name: 'board', day, mode: lsGet('gc.plan.mode') === 'semaine' ? 'semaine' : 'jour' });
  home = api;
}

async function openNotesModal(project) {
  const node = tpl('tpl-modal-notes');
  bind(node, 'title', project.name);
  const form   = $('form[data-form="note"]', node);
  const listEl = $('[data-bind="list"]', node);
  const mic = micButton(form.elements.content);
  if (mic) $('[data-bind="mic"]', node).appendChild(mic);
  const fileInput = form.elements.photo, photoLabel = $('[data-bind="photo-label"]', node);
  $('[data-action="photo"]', node).addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => { photoLabel.textContent = fileInput.files[0] ? 'Photo prête à envoyer' : 'Ajouter une photo'; });

  document.body.appendChild(node);
  const modalEl = document.body.lastElementChild;
  $$('[data-action="close"]', modalEl).forEach(b => b.addEventListener('click', () => modalEl.remove()));

  async function load() {
    listEl.innerHTML = '<div class="spinner mx-auto my-6"></div>';
    await loadMembers();
    const { data, error } = await supa.from('project_notes').select('*')
      .eq('project_id', project.id).order('created_at', { ascending: false });
    if (error) { listEl.innerHTML = `<p class="text-sm text-rose-300">${escapeHtml(error.message)}</p>`; return; }
    if (!data.length) { listEl.innerHTML = '<p class="text-sm text-slate-500 text-center py-6">Aucune note ni photo pour ce chantier.</p>'; return; }
    // Les photos sont privees : on demande des liens temporaires (1 heure)
    const paths = data.map(n => n.photo_path).filter(Boolean);
    const urls = {};
    if (paths.length) {
      const { data: signed } = await supa.storage.from(PHOTO_BUCKET).createSignedUrls(paths, 3600);
      (signed || []).forEach(s => { if (s.signedUrl) urls[s.path] = s.signedUrl; });
    }
    listEl.innerHTML = '';
    data.forEach(n => {
      const row = document.createElement('div');
      row.className = 'p-3 rounded-lg bg-ink-900/50';
      const canDelete = canManage() || n.author_id === state.user.id;
      row.innerHTML = `
        <div class="flex items-center justify-between gap-2 mb-1">
          <div class="text-xs text-slate-500"><b class="text-slate-300">${escapeHtml(n.author_label || memberName(n.author_id) || 'Membre')}</b> &middot; ${fmtDateTime(n.created_at)}</div>
          ${canDelete ? '<button type="button" class="del text-[11px] text-rose-400 hover:text-rose-300">Supprimer</button>' : ''}
        </div>
        ${n.content ? `<div class="text-sm whitespace-pre-line">${escapeHtml(n.content)}</div>` : ''}
        ${n.photo_path ? (urls[n.photo_path] ? '<img class="photo mt-2 rounded-lg max-h-64 w-full object-cover cursor-zoom-in" loading="lazy" alt="Photo du chantier">' : '<p class="text-xs text-slate-500 mt-2">Photo indisponible.</p>') : ''}
      `;
      const img = row.querySelector('.photo');
      if (img) {
        img.src = urls[n.photo_path];
        img.addEventListener('click', () => { $('img', openPanel(project.name, '<img class="w-full rounded-lg" alt="Photo du chantier">', true)).src = urls[n.photo_path]; });
      }
      row.querySelector('.del')?.addEventListener('click', async () => {
        if (!confirm('Supprimer cette note ?')) return;
        const { error } = await supa.from('project_notes').delete().eq('id', n.id);
        if (error) { notify(error.message, 'error'); return; }
        if (n.photo_path) await supa.storage.from(PHOTO_BUCKET).remove([n.photo_path]);
        load();
      });
      listEl.appendChild(row);
    });
  }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const content = form.elements.content.value.trim();
    const file = fileInput.files[0];
    if (!content && !file) { notify('Écris une note ou ajoute une photo.', 'info'); return; }
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    const error = await addJournalEntry(project, content, file);
    btn.disabled = false;
    if (error) { notify(error.message, 'error'); return; }
    form.reset(); photoLabel.textContent = 'Ajouter une photo';
    load();
  });

  load();
}

// ============================================================
// TEAM (équipe : membres + invitations)
// ============================================================
async function renderTeam(host) {
  const node = tpl('tpl-page-team');

  // Bouton "Inviter" reserve admin/super_admin
  $$('[data-role]', node).forEach(el => {
    const allowed = el.dataset.role.split(',').map(s => s.trim());
    if (!allowed.includes(state.profile.role)) el.remove();
  });
  const inviteBtn = $('[data-action="invite"]', node);
  if (inviteBtn) inviteBtn.addEventListener('click', () => openInviteModal());

  // Charger les membres
  const companyId = state.profile.role === 'super_admin' ? null : state.company?.id;
  let qProfiles = supa.from('profiles').select('id, email, first_name, last_name, role, status, created_at').not('role', 'is', null);
  if (companyId) qProfiles = qProfiles.eq('company_id', companyId);
  const { data: members, error: e1 } = await qProfiles.order('created_at', { ascending: true });
  if (e1) { notify(e1.message, 'error'); host.appendChild(node); return; }

  const membersEl = $('[data-bind="members"]', node);
  if (state.profile.role === 'admin') {
    const d = await loadPlan(), pl = d?.plan;
    if (pl) {
      const used = Number(d.usage.members) + Number(d.usage.invitations), full = pl.max_members != null && used >= pl.max_members;
      membersEl.insertAdjacentHTML('beforebegin', `<p class="text-sm ${full ? 'text-amber-300' : 'text-slate-400'} mb-4" data-bind="plan-usage">Offre ${escapeHtml(pl.name)} : ${used}${pl.max_members == null ? '' : ` / ${pl.max_members}`} personne${used > 1 ? 's' : ''}${Number(d.usage.invitations) ? ', invitations comprises' : ''}.${full ? ' Pour agrandir l\'équipe, change d\'offre.' : ''} <button type="button" data-action="offer" class="underline">Mon offre</button></p>`);
    }
  }
  if (!members?.length) {
    membersEl.innerHTML = '<p class="text-sm text-slate-500">Aucun membre.</p>';
  } else {
    members.forEach(m => {
      const row = document.createElement('div');
      row.className = 'flex items-center gap-3 p-3 rounded-lg hover:bg-ink-800/50';
      row.innerHTML = `
        <div class="w-9 h-9 rounded-full bg-gradient-to-br from-brand-500 to-pink-500 flex items-center justify-center font-bold text-onbrand text-sm">${escapeHtml(initials(m.first_name, m.last_name))}</div>
        <div class="flex-1 min-w-0">
          <div class="font-medium truncate">${escapeHtml((m.first_name || '') + ' ' + (m.last_name || '')).trim() || escapeHtml(m.email)}</div>
          <div class="text-xs text-slate-500 truncate">${escapeHtml(m.email)}</div>
        </div>
        <span class="badge bg-ink-700 text-slate-300">${escapeHtml(ROLE_LABELS[m.role] || m.role)}</span>
        <span class="badge ${m.status === 'active' ? 'bg-emerald-900/60 text-emerald-300' : 'bg-amber-900/60 text-amber-300'}">${escapeHtml(m.status)}</span>
      `;
      membersEl.appendChild(row);
    });
  }

  // Charger les invitations en cours
  if (['admin','super_admin'].includes(state.profile.role)) {
    let qInv = supa.from('invitations').select('*').is('accepted_at', null).order('created_at', { ascending: false });
    if (companyId) qInv = qInv.eq('company_id', companyId);
    const { data: invitations } = await qInv;
    const pendingEl = $('[data-bind="pending"]', node);
    const pendingWrap = $('[data-bind="pending-wrap"]', node);
    if (!invitations?.length) {
      pendingWrap.classList.add('hidden');
    } else {
      invitations.forEach(inv => {
        const row = document.createElement('div');
        row.className = 'flex items-center gap-3 p-3 rounded-lg bg-ink-900/40';
        const link = `${location.origin}${location.pathname}?invite=${inv.token}`;
        const isExpired = new Date(inv.expires_at) < new Date();
        row.innerHTML = `
          <div class="flex-1 min-w-0">
            <div class="font-medium truncate">${escapeHtml(inv.email)}</div>
            <div class="text-xs text-slate-500">${escapeHtml(ROLE_LABELS[inv.role] || inv.role)} &middot; expire ${fmtDate(inv.expires_at)}</div>
          </div>
          ${isExpired ? '<span class="badge bg-rose-900/60 text-rose-300">expirée</span>' : ''}
          <button class="copy text-xs bg-ink-700 hover:bg-ink-600 text-slate-200 px-3 py-1.5 rounded-lg" title="Copier le lien">Copier</button>
          <button class="revoke text-xs bg-rose-700/70 hover:bg-rose-600 text-white px-3 py-1.5 rounded-lg">Révoquer</button>
        `;
        row.querySelector('.copy').addEventListener('click', async () => {
          try { await navigator.clipboard.writeText(link); notify('Lien copié', 'success'); }
          catch { prompt('Copie le lien :', link); }
        });
        row.querySelector('.revoke').addEventListener('click', async () => {
          if (!confirm(`Révoquer l'invitation pour ${inv.email} ?`)) return;
          const { error } = await supa.rpc('revoke_invitation', { p_invitation_id: inv.id });
          if (error) { notify(error.message, 'error'); return; }
          notify('Invitation révoquée', 'success'); renderPage(true);
        });
        pendingEl.appendChild(row);
      });
    }
  } else {
    $('[data-bind="pending-wrap"]', node).classList.add('hidden');
  }

  host.appendChild(node);
}

function openInviteModal() {
  const node = tpl('tpl-modal-invite');
  function close() { modalEl.remove(); }
  $$('[data-action="close"]', node).forEach(b => b.addEventListener('click', close));

  const form = $('form[data-form="invite"]', node);
  const resultEl = $('[data-bind="result"]', node);
  const linkEl = $('[data-bind="link"]', node);

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(form);
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = '...';
    const { data, error } = await supa.rpc('invite_member', {
      p_email: fd.get('email').trim(),
      p_role:  fd.get('role'),
    });
    btn.disabled = false; btn.textContent = 'Générer le lien';
    if (error) { notify(error.message, 'error'); return; }
    const link = `${location.origin}${location.pathname}?invite=${data}`;
    linkEl.value = link;
    resultEl.classList.remove('hidden');
    notify('Invitation créée', 'success');
  });

  $('[data-action="copy"]', node).addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(linkEl.value); notify('Lien copié', 'success'); }
    catch { linkEl.select(); document.execCommand('copy'); notify('Lien copié', 'success'); }
  });

  document.body.appendChild(node);
  const modalEl = document.body.lastElementChild;
}

// ============================================================
// RÉCOMPENSES : le chantier qui monte, la série du journal, les trophées de l'équipe
// ============================================================
// Tout est calcule par la base a partir du vrai travail (team_rewards) : rien ne se triche depuis l'appli.
// Pas de classement : les recompenses sont celles de toute l'equipe.
const FLOORS = E.FLOORS;
const TROPHIES = [
  { code:'premiere_photo',   icon:'📸', name:'1re photo',         how:"Ajoute une photo au journal d'un chantier.",                    prog: r => [r.counts.photos, 1] },
  { code:'semaine_pleine',   icon:'🔥', name:'Semaine pleine',    how:"Le journal rempli 5 jours d'affilée.",                          prog: r => [r.streak, 5] },
  { code:'zero_retard',      icon:'⏱️', name:'Zéro retard',       how:'Au moins 5 tâches faites, et plus aucune en retard.',           prog: r => [Math.min(r.counts.todos_done, 5), 5],
    note: r => r.counts.todos_late ? `${r.counts.todos_late} tâche${r.counts.todos_late > 1 ? 's' : ''} en retard à rattraper.` : '' },
  { code:'chantier_livre',   icon:'🏠', name:'Chantier livré',    how:'Passe un premier chantier en « Terminé ».',                      prog: r => [r.counts.delivered, 1] },
  { code:'cinquante_photos', icon:'🖼️', name:'50 photos',         how:'50 photos dans les journaux de chantier.',                      prog: r => [r.counts.photos, 50] },
  { code:'un_mois',          icon:'🗓️', name:'1 mois de journal', how:'20 jours avec au moins une note dans le journal.',              prog: r => [r.counts.journal_days, 20] },
  { code:'dix_chantiers',    icon:'🏘️', name:'10 chantiers',      how:'10 chantiers terminés.',                                        prog: r => [r.counts.delivered, 10] },
  { code:'outils_a_jour',    icon:'🧰', name:'Outils à jour',     how:'Au moins 3 outils enregistrés, tous en état de marche.',        prog: r => [r.counts.tools - r.counts.tools_ko, Math.max(r.counts.tools, 3)],
    note: r => r.counts.tools_ko ? `${r.counts.tools_ko} outil${r.counts.tools_ko > 1 ? 's' : ''} à réparer.` : '' },
  { code:'cent_taches',      icon:'✅', name:'100 tâches',        how:'100 tâches cochées par l\'équipe.',                             prog: r => [r.counts.todos_done, 100] },
  { code:'planning_rempli',  icon:'📋', name:'Planning rempli',   how:'Une semaine entière planifiée, du lundi au vendredi.',          prog: () => null },
  { code:'equipe_reunie',    icon:'🤝', name:'Équipe réunie',     how:"3 personnes actives dans l'équipe.",                            prog: r => [r.counts.members, 3] },
  { code:'chantier_complet', icon:'🏗️', name:'Chantier complet',  how:"Toutes les tâches d'un chantier cochées (6 tâches au moins).",
    prog: r => { const best = r.projects.filter(p => p.total >= 6).sort((a, b) => b.done / b.total - a.done / a.total)[0]; return best ? [best.done, best.total] : null; } },
];
let rewards = null;              // derniere reponse de la base
let rewardsLoading = null;
// Avancement d'un chantier { done, total, floor, part }. Avec la liste des taches, l'etage le plus haut atteint est garde :
// ajouter du travail ne fait jamais redescendre l'immeuble. Sans elle (pas lue, ou 1000 lignes : liste coupee), calcul direct.
// Des que quelqu'un a touche a un curseur, c'est la base qui donne le pourcentage et l'etage (project_progress) : un seul calcul pour toute l'appli.
const progressRow = p => cache.project_progress && !loadFailed.has('project_progress') ? cache.project_progress.find(x => x.project_id === p.id) || null : p.percent != null ? p : null;
const projectSteps = id => E.stepList((cache.project_steps || []).filter(x => x.project_id === id && !x.whole), (cache.todos || []).filter(t => t.project_id === id));
const progressOf = p => { const row = progressRow(p), put = row && laterCards();
  return { ...E.progress({ done: p.done || 0, total: p.total || 0 },
    cache.todos && !loadFailed.has('todos') && cache.todos.length < 1000 ? cache.todos.filter(t => t.project_id === p.id) : null, row),
    ready: row ? projectSteps(p.id).find(x => x.ready && !put[`fin:${x.id}`])?.name || '' : '' }; };
const goalOf = p => canManage() ? E.goal(p) : E.goal(p).replace(/ Tu peux passer.*$| C'est fini.\?$/, '');
const begun = p => p.floor > 0 || p.part > 0 || p.percent > 0;
const floorWords = p => p.floor || !begun(p) ? `étage ${p.floor} sur ${FLOORS}` : 'étage 1 en cours';
const roughly = p => p.percent ?? (p.floor + p.part) * 100 / FLOORS;      // sans curseur : ce que disent les taches
// Apres une coche ou un reglage : relire l'avancement d'un seul chantier
const hasSteps = id => !!id && (cache.project_steps || []).some(x => x.project_id === id);
const readProgress = async id => { const [steps, row] = await Promise.all([ask(supa.from('project_steps').select('*').eq('project_id', id)), ask(supa.from('project_progress').select('*').eq('project_id', id).maybeSingle())]); return { steps: steps || [], row }; };
function putProgress(id, { steps, row }) {
  cache.project_steps = [...(cache.project_steps || []).filter(x => x.project_id !== id), ...steps];
  cache.project_progress = [...(cache.project_progress || []).filter(x => x.project_id !== id), ...(row ? [row] : [])];
}
const floorOf = p => progressOf(p).floor;
// « Étage 4 posé : Villa Martin. » si ce que fait `change` vient de finir un etage ; sinon ''
function floorAfter(projectId, change) {
  const p = state.projects.find(x => x.id === projectId), before = p ? floorOf(p) : 0;
  change();
  const now = p ? floorOf(p) : 0;
  return now > before ? `Étage ${now} posé : ${p.name}.` : '';
}
// Les recompenses sont relues quand tout est calme, 12 s apres le dernier geste : une serie de coches n'est jamais coupee par une fete
let settleTimer = 0;
function settle(ms = 12000) {
  clearTimeout(settleTimer);
  settleTimer = setTimeout(async () => {
    if (!state.profile) return;
    if (!allCalm()) return settle(5000);
    await loadRewards(true).catch(() => {});
    home?.patch();
  }, ms);
}
// Rien en cours : pas de fenetre ouverte, pas de saisie, pas d'enregistrement
const allCalm = () => !$('[data-modal]') && !document.activeElement?.matches?.('input:not([type="range"]), textarea, select') && !home?.busy();
const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;

async function loadRewards(force = false) {
  if (!state.profile?.company_id) return null;
  if (rewards && !force) return rewards;
  if (rewardsLoading) return rewardsLoading;
  const who = state.user?.id;
  rewardsLoading = (async () => {
    const { data, error } = await supa.rpc('team_rewards');
    if (error || !data || who !== state.user?.id) return rewards;
    rewards = data;
    const events = (data.fresh || []).map(code => TROPHIES.find(x => x.code === code)).filter(Boolean);
    if (events.length) celebrate(events);
    return rewards;
  })();
  try { return await rewardsLoading; } finally { rewardsLoading = null; }
}

// Petite fete a l'ecran : un nouveau trophee (un etage pose est seulement ecrit, sans rien interrompre)
function celebrate(trophies) {
  $$('[data-celebrate]').forEach(m => m.remove());
  const lines = trophies.slice(0, 4).map(t => ({ icon: t.icon, title: `Nouveau trophée : ${t.name}`, text: t.how }));
  const colors = ['#fbbf24', '#f59e0b', '#fb7185', '#38bdf8', '#34d399', '#f8fafc'];
  const confetti = [...Array(28)].map((_, i) =>
    `<i style="left:${(i * 37) % 100}%;background:${colors[i % colors.length]};animation-delay:${(i % 7) * 0.12}s;animation-duration:${2.2 + (i % 5) * 0.35}s"></i>`).join('');
  const el = document.createElement('div');
  el.className = 'fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-5';
  el.dataset.modal = ''; el.dataset.celebrate = '';
  el.innerHTML = `
    <div class="confetti" aria-hidden="true">${confetti}</div>
    <div class="celebrate glass rounded-3xl p-6 w-full max-w-sm text-center relative" role="dialog" aria-label="Bravo l'équipe">
      <div class="text-5xl mb-2" aria-hidden="true">${lines[0].icon}</div>
      <div class="text-[11px] uppercase tracking-wider text-brand-400 font-bold">Bravo l'équipe !</div>
      ${lines.map((l, i) => `
        <div class="${i ? 'mt-4 pt-4 border-t border-ink-700/50' : 'mt-1'}">
          <div class="${i ? 'font-bold' : 'text-2xl font-bold'}">${i ? l.icon + ' ' : ''}${escapeHtml(l.title)}</div>
          <p class="text-sm text-slate-400 mt-1">${escapeHtml(l.text)}</p>
        </div>`).join('')}
      <div class="flex gap-2 mt-6">
        ${state.page === 'rewards' ? '' : '<button type="button" data-do="see" class="flex-1 bg-ink-700 hover:bg-ink-600 font-bold py-2.5 rounded-lg transition">Voir les trophées</button>'}
        <button type="button" data-do="ok" class="flex-1 bg-brand-500 hover:bg-brand-400 text-onbrand font-bold py-2.5 rounded-lg transition">Continuer</button>
      </div>
    </div>`;
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-do]');
    if (!b && e.target !== el) return;
    el.remove();
    if (b?.dataset.do === 'see') { $$('[data-modal]').forEach(m => m.remove()); navigate('rewards'); }
  });
  document.body.appendChild(el);
}

const WEEK_LABELS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
function weekDots(r, small = false) {
  return `<div class="flex ${small ? 'gap-1' : 'gap-2 sm:gap-3'}" role="img" aria-label="Journal de la semaine : ${r.week.filter(d => d.filled).length} jours remplis">
    ${r.week.map((d, i) => { const day = String(d.day).slice(0, 10);
      return `<div class="day-dot ${d.filled ? 'on' : ''} ${day === r.today ? 'today' : ''} ${small ? 'sm' : ''}">${small ? '' : `<b>${d.filled ? '✓' : ''}</b><span>${WEEK_LABELS[i]}</span>`}</div>`; }).join('')}
  </div>`;
}
function journalTitle(r) {
  const n = Number(r.counts?.journal_days) || 0;   // un total : il ne baisse jamais, meme apres une absence
  return n ? `${plural(n, 'jour')} de journal` : 'Le journal est encore vide';
}
function building(p) {
  const g = progressOf(p), f = p.status === 'termine' ? FLOORS : g.floor, part = p.status === 'termine' ? 0 : Math.round(g.part * 100);
  return `<div class="bld" role="img" aria-label="Étage ${f} sur ${FLOORS}">
    <div class="bld-roof ${f === FLOORS ? 'on' : ''}"></div>
    ${[...Array(FLOORS)].map((_, i) => { const n = FLOORS - i;
      return `<div class="bld-floor ${n <= f ? 'on' : ''} ${n === f + 1 && part > 0 ? 'part' : ''}" ${n === f + 1 && part > 0 ? `style="--part:${part}%"` : ''}><i></i><i></i><i></i></div>`; }).join('')}
    <div class="bld-ground"></div>
  </div>`;
}

async function renderRewards(host) {
  host.innerHTML = '<div class="spinner mx-auto my-10"></div>';
  const [r] = await Promise.all([loadRewards(true), loadTable('todos', true), loadTable('project_steps', true), loadTable('project_progress', true)]);
  if (state.page !== 'rewards') return;
  if (!r) { host.innerHTML = '<p class="text-sm text-slate-500">Les trophées ne sont pas disponibles pour l\'instant. Réessaie dans un instant.</p>'; return; }

  const today = r.week.find(d => String(d.day).slice(0, 10) === r.today);
  const dayHint = !today ? 'Dimanche : repos.' : today.filled ? "C'est noté pour aujourd'hui." : "Une photo ou deux mots gardent la trace du jour.";

  const active = r.projects.filter(p => p.status !== 'termine');
  const shown = [...active, ...r.projects.filter(p => p.status === 'termine').slice(0, 2)];
  const projectCard = p => {
    if (p.status === 'termine') return `
      <div class="glass rounded-2xl p-4 md:p-5 flex items-center gap-4">
        ${building(p)}
        <div class="min-w-0 flex-1">
          <div class="font-semibold truncate">${escapeHtml(p.name)}</div>
          <div class="text-2xl font-bold mt-1">Chantier livré</div>
          <div class="text-sm text-slate-400">Monté jusqu'au toit. Bravo l'équipe !</div>
        </div>
      </div>`;
    const g = progressOf(p), f = g.floor;
    return `
      <div class="glass rounded-2xl p-4 md:p-5 flex items-center gap-4">
        ${building(p)}
        <div class="min-w-0 flex-1">
          <div class="font-semibold truncate">${escapeHtml(p.name)}</div>
          <div class="text-2xl font-bold mt-1">Étage ${f} <span class="text-base font-semibold text-slate-500">sur ${FLOORS}</span></div>
          <div class="text-sm text-slate-400">${g.percent != null ? `${E.cap(E.percentWords(g.percent))}${g.percent > 0 && g.percent < 100 ? ' fait' : ''}${g.total ? ` · ${plural(g.done, 'tâche')} ${g.done > 1 ? 'faites' : 'faite'} sur ${g.total}` : ''}` : g.total ? `${plural(g.done, 'tâche')} ${g.done > 1 ? 'faites' : 'faite'} sur ${g.total} · ${Math.round(g.done / g.total * 100)} %` : 'Aucune tâche'}</div>
          <div class="text-xs text-slate-500 mt-1.5">${escapeHtml(goalOf(g))}</div>
        </div>
      </div>`;
  };

  const earned = new Map(r.trophies.map(t => [t.code, t.earned_at]));
  const tile = t => {
    const at = earned.get(t.code), pr = at ? null : t.prog(r);
    const isNew = at && Date.now() - new Date(at) < 3 * 86400e3;
    return `
      <button type="button" data-trophy="${t.code}" class="trophy ${at ? 'on' : ''}" aria-label="${escapeHtml(t.name)} : ${at ? 'gagné' : 'pas encore gagné'}">
        <span class="trophy-ico" aria-hidden="true">${t.icon}</span>
        <span class="trophy-name">${escapeHtml(t.name)}</span>
        ${isNew ? '<span class="badge bg-brand-500 text-onbrand">Nouveau</span>'
          : at ? '<span class="text-[11px] text-slate-500">Gagné</span>'
          : pr ? `<span class="trophy-bar"><i style="width:${Math.min(t.note && t.note(r) ? 85 : 100, Math.round(pr[0] / pr[1] * 100))}%"></i></span>`
          : '<span class="text-[11px] text-slate-500">À gagner</span>'}
      </button>`;
  };

  host.innerHTML = `
    <div class="anim-in space-y-6">
      <div class="glass rounded-2xl p-5 md:p-6">
        <div class="flex items-start justify-between gap-4 flex-wrap">
          <div class="min-w-0">
            <div class="text-xs uppercase tracking-wider text-slate-500 mb-1">Journal de l'équipe</div>
            <div class="text-2xl md:text-3xl font-bold"><span aria-hidden="true">📔</span> ${escapeHtml(journalTitle(r))}</div>
            <p class="text-sm text-slate-400 mt-2">${dayHint}</p>
          </div>
          ${weekDots(r)}
        </div>
      </div>

      <div>
        <h2 class="text-lg font-semibold">Le chantier qui monte</h2>
        <p class="text-sm text-slate-400 mb-3">Chaque tâche cochée et chaque avancée notée font monter le chantier. Ajouter du travail ne fait jamais redescendre.</p>
        ${shown.length ? `<div class="grid grid-cols-1 lg:grid-cols-2 gap-3">${shown.map(projectCard).join('')}</div>`
          : '<div class="glass rounded-2xl p-5 text-sm text-slate-500">Aucun chantier en cours. Dès qu\'un chantier est planifié, son immeuble apparaît ici.</div>'}
      </div>

      <div>
        <h2 class="text-lg font-semibold">Trophées de l'équipe · ${earned.size} sur ${TROPHIES.length}</h2>
        <p class="text-sm text-slate-400 mb-3">Gagnés par toute l'équipe, jamais contre un collègue. Aucun classement. Appuie sur un trophée pour voir comment le gagner.</p>
        <div class="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-3" data-bind="trophies">${TROPHIES.map(tile).join('')}</div>
      </div>
    </div>`;

  $('[data-bind="trophies"]', host).addEventListener('click', e => {
    const b = e.target.closest('[data-trophy]'); if (!b) return;
    const t = TROPHIES.find(x => x.code === b.dataset.trophy), at = earned.get(t.code), pr = at ? null : t.prog(r), note = !at && t.note ? t.note(r) : '';
    (innerWidth < 768 ? openSheet : openPanel)(t.name, `
      <div class="text-center px-2 pb-2">
        <div class="trophy-big ${at ? 'on' : ''}" aria-hidden="true">${t.icon}</div>
        <p class="mt-3">${escapeHtml(t.how)}</p>
        ${at ? `<p class="text-sm text-emerald-300 font-semibold mt-3">Gagné par l'équipe le ${fmtDate(at)}</p>`
          : pr ? `<div class="trophy-bar lg mt-4"><i style="width:${Math.min(100, Math.round(pr[0] / pr[1] * 100))}%"></i></div>
                  <p class="text-sm text-slate-400 mt-2">${Math.min(pr[0], pr[1])} sur ${pr[1]}</p>` : '<p class="text-sm text-slate-400 mt-3">Pas encore gagné.</p>'}
        ${note ? `<p class="text-sm text-amber-300 mt-2">${escapeHtml(note)}</p>` : ''}
      </div>`);
  });
}

// Carte compacte sur l'accueil : la serie, les trophees, le chantier le plus avance
async function paintRewardsCard(box) {
  const r = await loadRewards();
  if (!r) return;   // la carte peut etre remplie avant d'etre affichee : l'accueil se construit en parallele
  const top = r.projects.filter(p => p.status !== 'termine' && (p.total || p.percent != null)).map(p => ({ ...p, ...progressOf(p) })).sort((a, b) => b.floor + b.part - a.floor - a.part)[0];
  box.hidden = false;
  box.innerHTML = `
    <button type="button" class="glass rounded-2xl p-4 md:p-5 w-full text-left flex items-center gap-3 md:gap-4 hover:border-brand-500/40 transition">
      <span class="text-3xl" aria-hidden="true">📔</span>
      <span class="flex-1 min-w-0">
        <span class="block font-bold truncate">${escapeHtml(journalTitle(r))}</span>
        <span class="block text-sm text-slate-400 truncate">${plural(r.trophies.length, 'trophée')} sur ${TROPHIES.length}${top ? ` · ${escapeHtml(top.name)} : ${floorWords(top)}` : ''}</span>
      </span>
      <span class="hidden sm:block">${weekDots(r, true)}</span>
      <svg class="shrink-0 text-slate-500" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>
    </button>`;
  box.firstElementChild.addEventListener('click', () => navigate('rewards'));
}

// ============================================================
// RAPPELS : notifications sur le telephone
// ============================================================
// Les rappels sont prepares par la base (heure de Paris, reglages de chacun) et remis au telephone
// par la fonction « rappels ». Ici : autoriser l'appareil, regler ses rappels, demander un essai.
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const pushFlag = () => `gc.push.${state.user?.id}`;
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} };
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('Délai dépassé')), ms))]);
const b64uBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const bytesB64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const pushRegistration = () => withTimeout(navigator.serviceWorker.ready, 6000);
async function currentSubscription() {
  if (!pushSupported()) return null;
  try { return await (await pushRegistration()).pushManager.getSubscription(); } catch (e) { return null; }
}
// Juste le type d'appareil (pour la liste « mes appareils »), pas l'empreinte complete du navigateur
function deviceLabel() {
  const ua = navigator.userAgent;
  return isIOS ? (/iPhone|iPod/.test(ua) ? 'iPhone' : 'iPad') : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'Autre';
}
function registerSubscription(sub) {
  const j = sub.toJSON();
  return supa.rpc('push_subscribe', { p_endpoint: j.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth, p_user_agent: deviceLabel() });
}
// A appeler directement depuis un appui sur un bouton (exige par l'iPhone)
async function enablePush(key) {
  if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications refusées sur cet appareil.');
  const reg = await pushRegistration();
  let sub = await reg.pushManager.getSubscription();
  const subKey = sub?.options?.applicationServerKey;
  if (sub && subKey && bytesB64u(subKey) !== key) { await sub.unsubscribe(); sub = null; }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uBytes(key) });
  const { error } = await registerSubscription(sub);
  if (error) throw error;
  lsSet(pushFlag(), '1');
}
// keepDevice : a la deconnexion, on arrete les envois mais l'appareil reste pret pour la prochaine connexion
async function disablePush(keepDevice = false) {
  const sub = await currentSubscription();
  if (sub) {
    await supa.rpc('push_unsubscribe', { p_endpoint: sub.endpoint });
    if (!keepDevice) await sub.unsubscribe().catch(() => {});
  }
  if (!keepDevice) lsSet(pushFlag(), null);
}
// Au demarrage : si cette personne avait active les rappels ici, on confirme l'appareil aupres de la base
async function syncPush() {
  if (!pushSupported() || Notification.permission !== 'granted' || lsGet(pushFlag()) !== '1') return;
  const sub = await currentSubscription();
  if (sub) { await registerSubscription(sub); return; }
  const { data } = await supa.rpc('my_reminders', { p_endpoint: null });
  if (data?.key) await enablePush(data.key).catch(() => {});
}

// Les mots changent selon ce que l'appareil recevra : les rappels de chantier, ou les alertes d'inscription du super-admin
const PUSH_WORDS = {
  reminders: { on: 'Rappels activés sur cet appareil', off: 'Rappels désactivés sur cet appareil', ask: 'Reçois tes rappels sur cet appareil', go: 'Activer les rappels ici', back: 'reviens dans <b>Plus → Rappels</b>',
    soon: 'Les rappels ne sont pas encore prêts. Réessaie dans un instant.', again: 'Active de nouveau les rappels.', also: 'Tu reçois aussi les rappels' },
  signups: { on: "Alertes d'inscription activées sur cet appareil", off: 'Alertes désactivées sur cet appareil', ask: "Sois prévenu dès qu'une entreprise s'inscrit", go: 'Activer les alertes ici', back: 'reviens sur <b>Pilotage</b>',
    soon: 'Les alertes ne sont pas encore prêtes. Réessaie dans un instant.', again: 'Active de nouveau les alertes.', also: 'Tu es aussi prévenu' },
};
const iosSteps = back => `
  <ol class="text-sm text-slate-300 space-y-2 mt-3 list-decimal pl-5">
    <li>Ouvre GestChantier dans <b>Safari</b>.</li>
    <li>Appuie sur le bouton <b>Partager</b> (le carré avec une flèche vers le haut).</li>
    <li>Choisis <b>« Sur l'écran d'accueil »</b>, puis <b>Ajouter</b>.</li>
    <li>Ouvre GestChantier depuis sa nouvelle icône, et ${back}.</li>
  </ol>`;
// Ou en est cet appareil, et ce qu'on peut y faire. `data` : la reponse de my_reminders ; `sub` : l'abonnement de l'appareil
function pushDeviceHtml(data, sub, w) {
  const on = !!sub && data.this_device, others = data.devices - (on ? 1 : 0);
  let device;
  if (on) device = `
      <div class="flex items-center gap-2 font-semibold text-emerald-300"><span aria-hidden="true">✓</span> ${w.on}</div>
      <div class="flex gap-2 mt-3">
        <button type="button" data-do="test" class="flex-1 bg-brand-500 hover:bg-brand-400 text-onbrand text-sm font-bold py-2.5 rounded-lg transition">Recevoir un essai</button>
        <button type="button" data-do="off" class="flex-1 bg-ink-700 hover:bg-ink-600 text-sm font-bold py-2.5 rounded-lg transition">Désactiver ici</button>
      </div>`;
  else if (!pushSupported() && isIOS && !isStandalone()) device = `
      <div class="font-semibold">Sur iPhone, installe d'abord l'appli</div>
      <p class="text-sm text-slate-400 mt-1">Les notifications n'arrivent que si GestChantier est sur ton écran d'accueil. C'est gratuit et ça prend 20 secondes :</p>${iosSteps(w.back)}`;
  else if (!pushSupported()) device = `
      <div class="font-semibold">Cet appareil ne reçoit pas les notifications</div>
      <p class="text-sm text-slate-400 mt-1">${isIOS ? "Il faut un iPhone à jour (iOS 16.4 ou plus récent). Mets à jour ton iPhone, puis reviens ici." : 'Essaie avec Chrome, Edge, Firefox ou Safari, à jour.'}</p>`;
  else if (Notification.permission === 'denied') device = `
      <div class="font-semibold">Les notifications sont bloquées</div>
      <p class="text-sm text-slate-400 mt-1">Autorise les notifications de GestChantier dans les réglages de ton ${isIOS ? 'iPhone' : 'téléphone ou de ton navigateur'}, puis reviens ici.</p>`;
  else if (!data.key) device = `<p class="text-sm text-slate-400">${w.soon}</p>`;
  else device = `
      <div class="font-semibold">${w.ask}</div>
      <p class="text-sm text-slate-400 mt-1">Ton ${isIOS ? 'iPhone' : 'appareil'} va te demander l'autorisation d'afficher les notifications.</p>
      <button type="button" data-do="on" class="w-full mt-3 bg-brand-500 hover:bg-brand-400 text-onbrand font-bold py-2.5 rounded-lg transition">${w.go}</button>`;
  return device + (others > 0 ? `<p class="text-xs text-slate-500 mt-3">${w.also} sur ${others} autre${others > 1 ? 's' : ''} appareil${others > 1 ? 's' : ''}.</p>` : '');
}
// Un appui sur un de ses boutons. Dit toujours si ca n'est pas passe ; `repaint` relit l'etat de l'appareil.
async function pushDeviceClick(b, key, w, repaint) {
  const label = b.textContent; b.disabled = true;
  try {
    if (b.dataset.do === 'on') {
      await enablePush(key);
      notify(w.on, 'success');
      $$('[data-bind="push-card"]').forEach(c => { c.hidden = true; });
      await repaint();
    } else if (b.dataset.do === 'off') {
      await disablePush();
      notify(w.off, 'info');
      await repaint();
    } else if (b.dataset.do === 'test') {
      b.textContent = 'Envoi…';
      const { data, error } = await supa.functions.invoke('rappels', { body: { action: 'test' } });
      let problem = '';
      if (error) { try { problem = (await error.context.json()).error; } catch (err) {} problem = problem || "L'essai n'a pas pu partir. Réessaie dans un instant."; }
      else if (!data?.sent && data?.removed) { await disablePush(); problem = `Cet appareil n'était plus reconnu. ${w.again}`; await repaint(); }
      else if (!data?.sent) problem = "L'essai n'a pas pu partir. Réessaie dans un instant.";
      notify(problem || 'Essai envoyé : regarde tes notifications.', problem ? 'error' : 'success');
    }
  } catch (err) {
    notify(err?.message === 'Délai dépassé' ? "L'appareil n'a pas répondu. Ferme l'appli, rouvre-la et réessaie." : (err?.message || 'Action impossible pour le moment.'), 'error');
  } finally { if (b.isConnected) { b.disabled = false; b.textContent = label; } }
}
// Pilotage (super-admin) : une notification sur son telephone des qu'une entreprise s'inscrit
async function paintSignupAlert(box) {
  const w = PUSH_WORDS.signups; let key = null;
  const paint = async () => {
    const sub = await currentSubscription();
    const { data, error } = await supa.rpc('my_reminders', { p_endpoint: sub?.endpoint ?? null });
    if (!box.isConnected) return;
    key = data?.key || null;
    const on = !!sub && !!data?.this_device;
    box.innerHTML = `<div class="glass rounded-2xl p-4 md:p-5${on ? '' : ' border-l-4 border-l-brand-500'}">
      ${error || !data ? `<div class="font-semibold">Alertes d'inscription</div><p class="text-sm text-rose-300 mt-1">${escapeHtml(friendly(error?.message || 'Indisponibles pour le moment.'))}</p>` : pushDeviceHtml(data, sub, w)}</div>`;
    // pas encore branche : tout en haut ; branche : en bas, ca ne demande plus rien
    const wrap = box.parentElement; if (wrap) { if (on) wrap.append(box); else wrap.prepend(box); }
  };
  box.addEventListener('click', e => { const b = e.target.closest('[data-do="on"], [data-do="off"], [data-do="test"]'); if (b && !b.disabled) pushDeviceClick(b, key, w, paint); });
  await paint();
}

async function openReminders() {
  if (!planCan('reminders')) {
    (innerWidth < 768 ? openSheet : openPanel)('Rappels', `<div class="pb-4">${lockedHtml(`Les rappels font partie de l'offre ${escapeHtml(planWith('reminders'))}`,
      "Ta journée le matin, le journal le soir, le bilan du vendredi : ils arrivent sur le téléphone, aux heures que tu choisis.")}</div>`);
    return;
  }
  const el = (innerWidth < 768 ? openSheet : openPanel)('Rappels', '<div class="spinner mx-auto my-8"></div>');
  const body = $('[data-bind="body"]', el);
  let pushKey = null;
  const paint = async () => {
    const sub = await currentSubscription();
    const { data, error } = await supa.rpc('my_reminders', { p_endpoint: sub?.endpoint ?? null });
    if (!el.isConnected) return;
    pushKey = data?.key || null;
    if (error || !data) { body.innerHTML = `<p class="text-sm text-rose-300 px-2 pb-4">${escapeHtml(friendly(error?.message || 'Rappels indisponibles pour le moment.'))}</p>`; return; }
    const s = data.settings, manager = ['admin', 'chef'].includes(data.role);

    const hhmm = t => String(t || '').slice(0, 5);
    const row = (name, title, sub2, checked, at) => `
      <div class="flex items-center gap-3 p-3 rounded-xl bg-ink-900/40">
        <div class="flex-1 min-w-0"><div class="font-medium">${title}</div><div class="text-xs text-slate-500">${sub2}</div></div>
        ${at !== null ? `<input type="time" name="${name}_at" value="${hhmm(at)}" min="05:00" max="21:30" required aria-label="Heure : ${title}"
          class="bg-ink-900 border border-ink-700 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:border-brand-500">` : ''}
        <label class="switch"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}><span></span><span class="sr-only">${title}</span></label>
      </div>`;

    body.innerHTML = `
      <div class="px-2 pb-2">
        <div class="rounded-xl border border-ink-700/60 p-4">${pushDeviceHtml(data, sub, PUSH_WORDS.reminders)}</div>
        <form data-form="prefs" class="space-y-2 mt-5">
          <h3 class="font-semibold mb-1">Mes rappels</h3>
          ${row('morning', 'Le matin', 'Ton chantier du jour et tes tâches', s.morning, s.morning_at)}
          ${row('evening', 'Le soir', 'Un mot ou une photo pour le journal du jour', s.evening, s.evening_at)}
          ${manager ? row('weekly', 'Le vendredi', 'Ta semaine en bref : tâches, livraisons, planning', s.weekly, s.weekly_at) : ''}
          ${manager ? row('alerts', 'Matériel à commander', 'Seulement quand une commande presse, vers 11 h 30', s.alerts, null) : ''}
        </form>
        <p class="text-xs text-slate-500 mt-3">3 messages au plus par jour, rien le dimanche. Un rappel ne part que s'il a quelque chose d'utile à te dire, et il ouvre directement le bon écran.</p>
        ${data.recent.length ? `
          <h3 class="font-semibold mt-5 mb-2">Derniers rappels</h3>
          <div class="space-y-2">${data.recent.map(n => `
            <div class="p-3 rounded-xl bg-ink-900/40">
              <div class="flex items-center justify-between gap-2"><div class="font-medium text-sm truncate">${escapeHtml(n.title)}</div><div class="text-[11px] text-slate-500 shrink-0">${escapeHtml(fmtAgo(n.created_at))}</div></div>
              <div class="text-sm text-slate-400 mt-0.5">${escapeHtml(n.body)}</div>
            </div>`).join('')}</div>` : ''}
      </div>`;

    const form = $('form[data-form="prefs"]', body), f = form.elements;
    form.addEventListener('submit', e => e.preventDefault());
    form.addEventListener('change', async () => {
      if (!form.reportValidity()) return;
      const { error: err } = await supa.rpc('save_reminder_prefs', {
        p_morning: f.morning.checked, p_morning_at: f.morning_at.value,
        p_evening: f.evening.checked, p_evening_at: f.evening_at.value,
        p_weekly: manager ? f.weekly.checked : false, p_weekly_at: manager ? f.weekly_at.value : '16:00',
        p_alerts: manager ? f.alerts.checked : false });
      notify(err ? err.message : 'Réglage enregistré', err ? 'error' : 'success');
    });
  };

  body.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b && !b.disabled) pushDeviceClick(b, pushKey, PUSH_WORDS.reminders, paint); });
  await paint();
}

// Carte d'invitation sur l'accueil, tant que les rappels ne sont pas actives sur cet appareil
async function paintPushCard(box) {
  if (!planCan('reminders')) return;
  if (Number(lsGet('gc.push.later') || 0) > Date.now()) return;
  const needInstall = !pushSupported() && isIOS && !isStandalone();
  if (!needInstall && (!pushSupported() || Notification.permission === 'denied')) return;
  if (!needInstall && await currentSubscription() && lsGet(pushFlag()) === '1') return;
  box.hidden = false;
  box.innerHTML = `
    <div class="glass rounded-2xl p-4 md:p-5 flex items-center gap-3 flex-wrap">
      <span class="text-3xl" aria-hidden="true">🔔</span>
      <div class="flex-1 min-w-[12rem]">
        <div class="font-bold">${needInstall ? "Installe GestChantier sur ton écran d'accueil" : 'Reçois ta journée chaque matin'}</div>
        <div class="text-sm text-slate-400">${needInstall ? 'Tu pourras alors recevoir tes rappels, comme avec une vraie appli.' : 'Ton chantier, son adresse et tes tâches, directement sur ton téléphone.'}</div>
      </div>
      <div class="flex gap-2 w-full sm:w-auto">
        <button type="button" data-do="later" class="flex-1 sm:flex-none bg-ink-700 hover:bg-ink-600 text-sm font-bold px-3.5 py-2 rounded-lg transition">Plus tard</button>
        <button type="button" data-do="open" class="flex-1 sm:flex-none bg-brand-500 hover:bg-brand-400 text-onbrand text-sm font-bold px-3.5 py-2 rounded-lg transition">${needInstall ? 'Comment faire' : 'Activer les rappels'}</button>
      </div>
    </div>`;
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-do]'); if (!b) return;
    if (b.dataset.do === 'later') { lsSet('gc.push.later', String(Date.now() + 14 * 86400e3)); box.hidden = true; }
    else openReminders();
  });
}

// ============================================================
// AUTH FLOW
// ============================================================
async function logout() {
  // Plus de rappels sur cet appareil une fois deconnecte (ils reprennent a la prochaine connexion)
  if (lsGet(pushFlag()) === '1') await withTimeout(disablePush(true), 3000).catch(() => {});
  await supa.auth.signOut();
  wipe();
  showAuth();
}
// Plus rien de la personne precedente en memoire
function wipe() {
  home?.close(); home = null; renderTurn++;
  rewards = null; rewardsLoading = null; clearTimeout(settleTimer); notifs = []; pulse = null; behind = false; stale.clear(); seenPassages.clear();
  state.user = state.profile = state.company = null; state.plan = null; state.sponsor = null;
  state.projects = [];
  Object.keys(cache).forEach(k => cache[k] = null);
  Object.keys(loadingNow).forEach(k => delete loadingNow[k]);
  loadFailed.clear(); draftKeep = { who: null, text: '', ids: new Map() };
}

async function loadProfile() {
  const { data: profile, error } = await supa.from('profiles').select('*').eq('id', state.user.id).maybeSingle();
  if (error) throw error;
  state.profile = profile;
  if (profile?.company_id) {
    const { data: company } = await supa.from('companies').select('*').eq('id', profile.company_id).maybeSingle();
    state.company = company;
  } else {
    state.company = null;
  }
  state.plan = null; state.sponsor = null;
  if (state.company && profile.role !== 'super_admin') await loadPlan().catch(() => {});
}

async function tryAcceptInvite() {
  const params = new URLSearchParams(location.search);
  const token = params.get('invite');
  if (!token) return false;
  // On a un token : tenter l'acceptation
  const { error } = await supa.rpc('accept_invitation', { p_token: token });
  // Nettoyer l'URL dans tous les cas (pour ne pas reboucler)
  const cleanUrl = location.pathname;
  history.replaceState({}, '', cleanUrl);
  if (error) {
    notify('Invitation : ' + error.message, 'error');
    return false;
  }
  notify('Invitation acceptée, bienvenue !', 'success');
  await loadProfile();
  return true;
}

async function boot() {
  if (!supa) { showSetup(); return; }
  if (!boot.stopChecked) { boot.stopChecked = true; handleUnsubscribeLink().catch(() => {}); }
  render(tpl('tpl-loading'));
  const { data: { session }, error } = await supa.auth.getSession();
  if (error) { notify(error.message, 'error'); showAuth(); return; }

  // Pas connecte mais token d'invitation present : montrer signup pre-rempli
  const inviteToken = new URLSearchParams(location.search).get('invite');

  if (!session) {
    if (inviteToken) {
      // Memoriser le token pour l'utiliser après signup/login
      sessionStorage.setItem('gc.pending_invite', inviteToken);
      notify('Crée ton compte ou connecte-toi pour accepter l\'invitation', 'info');
    }
    logVisit(false);
    if (linkError && !boot.warned) { boot.warned = true; notify("Ce lien n'est plus valable. Demande un nouveau lien avec « Mot de passe oublié ? ».", 'error'); }
    showAuth();
    return;
  }
  state.user = session.user;
  // Ecran « nouveau mot de passe » seulement si la session vient bien du lien recu par email
  // (verifie une seule fois : le jeton change ensuite, par exemple apres le code de double authentification)
  if (recoveryPending && !recoveryVerified) {
    if (session.access_token === recoveryToken) recoveryVerified = true; else recoveryPending = false;
  }
  logVisit(true);
  // Double authentification activee : le code est demande avant tout le reste
  const { data: aal } = await supa.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') { showMfaChallenge(); return; }
  if (recoveryPending) { showNewPassword(); return; }
  try { await loadProfile(); }
  catch (e) { notify(e.message, 'error'); showAuth(); return; }

  // Si token d'invitation present (URL ou pending), tenter acceptation
  const pending = sessionStorage.getItem('gc.pending_invite');
  if (inviteToken || pending) {
    if (!inviteToken && pending) {
      // Restaurer le token dans l'URL pour le handler unifie
      history.replaceState({}, '', location.pathname + '?invite=' + encodeURIComponent(pending));
    }
    sessionStorage.removeItem('gc.pending_invite');
    await tryAcceptInvite();
  }

  // Routing par etat
  if (!state.profile) { showAuth(); return; }
  if (state.profile.role === 'super_admin') { showApp(); return; }
  if (!state.profile.company_id || !state.profile.role) { showOnboarding(); return; }
  if (state.profile.status === 'pending') { showPending(); return; }
  if (state.company?.status === 'rejected') { showPending('Inscription refusée', "L'inscription de ton entreprise n'a pas été acceptée. Contacte-nous pour en savoir plus."); return; }
  if (state.profile.status === 'suspended' || state.company?.status === 'suspended') {
    showPending('Accès suspendu', "Ton accès est suspendu pour le moment. Contacte ton responsable ou notre équipe."); return;
  }
  showApp();
}

// Compteur de visites (une fois par onglet) et derniere activite. Aucun cookie, aucune adresse IP.
function logVisit(signedIn) {
  let first = true;
  try { first = !sessionStorage.getItem('gc.visit'); sessionStorage.setItem('gc.visit', '1'); } catch (e) {}
  if (!first && !signedIn) return;
  supa.rpc('log_visit', { p_count: first }).then(() => {}, () => {});
}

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
    if (state.profile.role === 'super_admin') adminCache = null;   // l'inscription annoncee doit etre a l'ecran
    navigate(String(e.data.page));
  });
}

// Go!
boot();
