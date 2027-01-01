import { createClient } from './vendor/supabase.js';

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
const state = {
  user: null,
  profile: null,
  company: null,
  page: 'dashboard',
  projects: [],
  search: '',
  filterStatus: '',
  editing: null,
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
  if (/duplicate key/i.test(m))                          return 'Cet élément existe déjà.';
  if (/violates (check|foreign key|not-null) constraint/i.test(m)) return 'Information manquante ou incorrecte. Vérifie le formulaire.';
  if (/failed to fetch|networkerror|load failed/i.test(m)) return 'Pas de connexion internet. Réessaie dans un instant.';
  return m;
}
function notify(msg, type='info') {
  msg = friendly(msg);
  const colors = {
    info:    'bg-slate-800 border-slate-600',
    success: 'bg-emerald-900/80 border-emerald-600',
    error:   'bg-rose-900/80 border-rose-600',
  };
  const div = document.createElement('div');
  div.className = `${colors[type]} border text-sm px-4 py-2.5 rounded-lg shadow-lg backdrop-blur-md anim-in max-w-sm`;
  div.textContent = msg;
  toast.appendChild(div);
  setTimeout(() => { div.style.transition = 'opacity .4s'; div.style.opacity = '0'; }, 3500);
  setTimeout(() => div.remove(), 4000);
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
    <h3 class="font-semibold mt-7 mb-1">Mes appareils</h3>
    <p class="text-sm text-slate-400 mb-3">Téléphone perdu ou ordinateur prêté ? Ferme ta session partout ailleurs, tu restes connecté ici.</p>
    <button type="button" data-action="signout-others" class="w-full bg-ink-700 hover:bg-ink-600 font-bold py-2.5 rounded-lg transition">Déconnecter mes autres appareils</button>
    ${isAdmin ? `
      <h3 class="font-semibold mt-7 mb-1">Mes données</h3>
      <p class="text-sm text-slate-400 mb-3">Télécharge une copie de toutes les données de ton entreprise : chantiers, tâches, matériel, outillage, messages, journal.</p>
      <button type="button" data-action="export" class="w-full bg-ink-700 hover:bg-ink-600 font-bold py-2.5 rounded-lg transition">Exporter mes données</button>` : ''}`);
  wirePasswordForm($('form[data-form="password"]', el), () => el.remove());
  $('[data-action="export"]', el)?.addEventListener('click', exportCompanyData);
  $('[data-action="signout-others"]', el).addEventListener('click', async () => {
    const { error } = await supa.auth.signOut({ scope: 'others' });
    notify(error ? authError(error) : 'Tes autres appareils sont déconnectés', error ? 'error' : 'success');
  });
  paintMfa($('[data-bind="mfa"]', el));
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
  const [todos, msgs, assigns, notes] = await Promise.all([
    q('todos', x => x.eq('assigned_to', me).eq('done', false)),
    q('announcements'),
    q('assignments', x => x.eq('user_id', me).gte('day', todayISO())),
    canManage() ? q('project_notes') : [],
  ]);
  notifs = [
    ...todos.filter(t => t.created_by !== me).map(t => ({ at: t.created_at, page: 'todos', title: 'Nouvelle tâche pour toi', text: t.title, project: t.project_id })),
    ...msgs.filter(m => m.author_id !== me).map(m => ({ at: m.created_at, page: 'messages', title: 'Nouveau message', text: m.title })),
    ...assigns.filter(a => a.created_by !== me).map(a => ({ at: a.created_at, page: 'planning', title: `Planning du ${fmtDay(a.day)}`, text: '', project: a.project_id })),
    ...notes.filter(n => n.author_id !== me).map(n => ({ at: n.created_at, page: 'projects', title: n.photo_path ? 'Nouvelle photo de chantier' : 'Nouvelle note de chantier', text: n.content, project: n.project_id })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  badge.textContent = notifs.length > 9 ? '9+' : notifs.length;
  badge.classList.toggle('hidden', !notifs.length);
  badge.classList.toggle('flex', !!notifs.length);
}
async function openBell() {
  if (!state.projects.length) await loadProjects();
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
const mapLink = p => projectAddress(p)
  ? `<a href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(projectAddress(p))}" target="_blank" rel="noopener" class="badge bg-sky-900/60 text-sky-300">Itinéraire</a>` : '';

async function exportCompanyData() {
  const [tools, materials, todos, messages, members, notes] = await Promise.all([
    loadTable('tools', true), loadTable('materials', true), loadTable('todos', true), loadTable('announcements', true), loadMembers(true),
    supa.from('project_notes').select('*').order('created_at', { ascending: false }).then(r => r.data || []),
  ]);
  await loadProjects();
  const data = { export_du: new Date().toISOString(), entreprise: state.company, equipe: members, chantiers: state.projects,
                 journal: notes, taches: todos, materiel: materials, outillage: tools, messages,
                 planning: await supa.from('assignments').select('*').order('day', { ascending: false }).then(r => r.data || []) };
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
  bind(node, 'company-name', state.company?.name || (state.profile.role === 'super_admin' ? 'Super-admin' : ''));
  bind(node, 'full-name',    `${state.profile.first_name || ''} ${state.profile.last_name || ''}`.trim() || state.profile.email);
  bind(node, 'role-label',   ROLE_LABELS[state.profile.role] || '-');
  bind(node, 'avatar',       initials(state.profile.first_name, state.profile.last_name));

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

  render(node);
  navigate(state.page);
  refreshBell();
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
// NAVIGATION
// ============================================================
function navigate(page) {
  state.page = page;
  $$('.nav-btn').forEach(b => {
    const active = b.dataset.page === page;
    b.classList.toggle('bg-brand-500/15', active);
    b.classList.toggle('text-brand-400',  active);
    b.classList.toggle('text-slate-400',  !active);
    b.classList.toggle('hover:bg-ink-700/50', !active);
  });
  bind(document, 'page-title', { dashboard:'Tableau de bord', projects:'Chantiers', planning:'Planning', todos:'À prévoir', materials:'Matériel', tools:'Outillage', messages:'Messages', team:'Équipe', companies:'Entreprises' }[page] || '');
  if (page === 'dashboard' && state.profile.role === 'super_admin') bind(document, 'page-title', 'Pilotage');
  renderPage();
}

async function renderPage(force=false) {
  const host = $('#page');
  if (!host) return;
  host.innerHTML = '';
  if (state.page === 'dashboard') await renderDashboard(host, force);
  else if (state.page === 'projects')  await renderProjects(host, force);
  else if (state.page === 'planning')  await renderPlanning(host, force);
  else if (MODULES[state.page])        await renderModule(host, MODULES[state.page], force);
  else if (state.page === 'team')      await renderTeam(host, force);
  else if (state.page === 'companies') await renderCompanies(host, force);
  if (force) refreshBell();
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
      <input readonly value="${escapeHtml(temp)}" class="flex-1 bg-ink-900 border border-ink-700 rounded-lg px-3 py-2.5 font-mono text-lg tracking-wider">
      <button type="button" data-action="copy" class="bg-brand-500 hover:bg-brand-400 text-onbrand font-bold px-4 rounded-lg">Copier</button>
    </div>
    <p class="text-sm text-slate-400 mt-4">Transmets-le par téléphone ou par SMS, puis demande-lui de le changer dans <b class="text-slate-200">Mon compte</b> (icône en haut à droite).</p>`);
  $('[data-action="copy"]', el).addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(temp); notify('Copié', 'success'); } catch (e) { $('input', el).select(); }
  });
  renderPage(true);
}

async function openCompanyDetail(id) {
  const { data: d, error } = await supa.rpc('admin_company_detail', { p_company_id: id });
  if (error) { notify(error.message, 'error'); return; }
  const th = t => `<th class="text-left font-medium px-3 py-2 whitespace-nowrap">${t}</th>`;
  const td = (t, cls = '') => `<td class="px-3 py-2 align-top ${cls}">${t}</td>`;
  const link = (href, label) => label ? `<a href="${href}${encodeURIComponent(label)}" class="underline">${escapeHtml(label)}</a>` : '';
  const chip = (label, value) => `<div class="bg-ink-900/50 rounded-lg px-3 py-2"><div class="text-[11px] uppercase tracking-wide text-slate-500">${label}</div><div class="font-bold">${value}</div></div>`;
  const c = d.company, n = d.counts;
  openPanel(c.name, `
    <p class="text-sm text-slate-400 mb-4">${escapeHtml(c.trade || 'Métier non précisé')} · ${escapeHtml((COMPANY_STATUS[c.status] || [c.status])[0])} · inscrite le ${fmtDate(c.created_at)}</p>
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-6">
      ${chip('Chantiers', d.projects.length)}${chip('Tâches à faire', n.todos_open)}${chip('Tâches faites', n.todos_done)}${chip('Notes de journal', n.notes)}
      ${chip('Matériel', n.materials)}${chip('Outils', n.tools)}${chip('Messages', n.messages)}${chip('Invitations en cours', n.invitations)}
    </div>
    <h3 class="font-semibold mb-2">Équipe (${d.members.length})</h3>
    <div class="overflow-x-auto -mx-3 mb-6"><table class="w-full text-sm">
      <thead class="text-xs uppercase tracking-wide text-slate-500"><tr>${['Nom', 'Email', 'Téléphone', 'Rôle', 'État', 'Dernière activité'].map(th).join('')}</tr></thead>
      <tbody class="divide-y divide-ink-700/50">${d.members.map(m => `<tr>
        ${td(escapeHtml(`${m.first_name || ''} ${m.last_name || ''}`.trim() || '-'), 'font-medium whitespace-nowrap')}
        ${td(link('mailto:', m.email))}${td(link('tel:', m.phone) || '-', 'whitespace-nowrap')}
        ${td(escapeHtml(ROLE_LABELS[m.role] || '-'), 'whitespace-nowrap')}
        ${td(`<span class="badge ${userStatus({ ...m, company_id: id })[1]} whitespace-nowrap">${userStatus({ ...m, company_id: id })[0]}</span>`)}
        ${td(fmtAgo(m.last_seen_at || m.last_sign_in_at), 'whitespace-nowrap text-slate-400')}
      </tr>`).join('')}</tbody></table></div>
    <h3 class="font-semibold mb-2">Chantiers (${d.projects.length})</h3>
    ${d.projects.length ? `<div class="overflow-x-auto -mx-3"><table class="w-full text-sm">
      <thead class="text-xs uppercase tracking-wide text-slate-500"><tr>${['Chantier', 'Statut', 'Client', 'Adresse', 'Dates', 'Budget HT'].map(th).join('')}</tr></thead>
      <tbody class="divide-y divide-ink-700/50">${d.projects.map(p => `<tr>
        ${td(`<div class="font-medium">${escapeHtml(p.name)}</div><div class="text-xs text-slate-500">${escapeHtml(p.reference || '')}</div>`)}
        ${td(`<span class="badge ${STATUS_COLORS[p.status]} whitespace-nowrap">${escapeHtml(STATUS_LABELS[p.status] || p.status)}</span>`)}
        ${td(`${escapeHtml(p.client_name || '-')}<div class="text-xs text-slate-500">${link('tel:', p.client_phone)} ${link('mailto:', p.client_email)}</div>`)}
        ${td(escapeHtml([p.address, p.zip_code, p.city].filter(Boolean).join(' ') || '-'), 'text-slate-400')}
        ${td(p.start_date ? `${fmtDate(p.start_date)} → ${p.end_date ? fmtDate(p.end_date) : '…'}` : '-', 'whitespace-nowrap text-slate-400')}
        ${td(p.budget_ht != null ? fmtMoney(p.budget_ht) : '-', 'whitespace-nowrap')}
      </tr>`).join('')}</tbody></table></div>` : '<p class="text-sm text-slate-500">Aucun chantier.</p>'}`, true);
}

async function renderAdminDashboard(host) {
  const [{ data, error }, { data: log }] = await Promise.all([supa.rpc('admin_overview'), supa.rpc('admin_recent_log')]);
  if (error) { notify(error.message, 'error'); return; }
  const { visits, users, companies } = data;
  const sum = (days, key) => visits.slice(-days).reduce((n, v) => n + (key ? v[key] : v.visitor + v.member), 0);
  const since = h => users.filter(u => u.last_seen_at && Date.now() - new Date(u.last_seen_at) < h * 3600e3).length;
  const pending = companies.filter(c => c.status === 'pending');
  const unfinished = users.filter(u => !u.company_id && u.role !== 'super_admin');
  const newUsers7 = users.filter(u => Date.now() - new Date(u.created_at) < 7 * 86400e3).length;

  const kpi = (label, value, color, hint = '') => `
    <div class="glass rounded-2xl p-5">
      <div class="text-xs uppercase tracking-wider text-slate-500 mb-2">${escapeHtml(label)}</div>
      <div class="text-2xl md:text-3xl font-bold ${color}">${escapeHtml(value)}</div>
      ${hint ? `<div class="text-xs text-slate-500 mt-1">${escapeHtml(hint)}</div>` : ''}
    </div>`;

  // Graphique : visites par jour sur 30 jours (barres empilees)
  const max = Math.max(1, ...visits.map(v => v.visitor + v.member));
  const dayLabel = d => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { day:'2-digit', month:'short' });
  const chart = sum(30) === 0
    ? '<p class="text-sm text-slate-500 py-8 text-center">Le comptage vient de démarrer : les visites apparaîtront ici.</p>'
    : `<div class="flex items-end gap-[3px] h-40" role="img" aria-label="Visites par jour sur 30 jours">
        ${visits.map(v => `
          <div class="flex-1 h-full flex flex-col justify-end" title="${dayLabel(v.day)} : ${escapeHtml(v.member)} connecté(s), ${escapeHtml(v.visitor)} visiteur(s)">
            <div class="bg-sky-500 rounded-t-sm" style="height:${v.visitor / max * 100}%"></div>
            <div class="bg-brand-500 ${v.visitor ? '' : 'rounded-t-sm'}" style="height:${v.member / max * 100}%"></div>
          </div>`).join('')}
      </div>
      <div class="flex justify-between text-[11px] text-slate-500 mt-2"><span>${dayLabel(visits[0].day)}</span><span>${dayLabel(visits[14].day)}</span><span>Aujourd'hui</span></div>
      <div class="flex flex-wrap gap-4 text-xs text-slate-400 mt-3">
        <span class="flex items-center gap-1.5"><i class="w-3 h-3 rounded-sm bg-brand-500 inline-block"></i>Utilisateurs connectés</span>
        <span class="flex items-center gap-1.5"><i class="w-3 h-3 rounded-sm bg-sky-500 inline-block"></i>Visiteurs non connectés</span>
        <span class="text-slate-500">Jour le plus fort : ${max} visite(s)</span>
      </div>`;

  const btn = (cls, action, id, label) => `<button class="${cls} text-xs font-bold px-3 py-1.5 rounded-lg whitespace-nowrap" data-do="${action}" data-id="${id}">${label}</button>`;
  const th = t => `<th class="text-left font-medium px-3 py-2 whitespace-nowrap">${t}</th>`;
  const td = (t, cls = '') => `<td class="px-3 py-2.5 align-top ${cls}">${t}</td>`;
  const badge = ([label, cls]) => `<span class="badge ${cls} whitespace-nowrap">${label}</span>`;

  const wrap = document.createElement('div');
  wrap.className = 'anim-in space-y-5';
  wrap.innerHTML = `
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
      ${kpi('Demandes en attente', pending.length, pending.length ? 'text-amber-400' : 'text-slate-400', pending.length ? 'À valider ci-dessous' : 'Rien à valider')}
      ${kpi('Entreprises actives', companies.filter(c => c.status === 'active').length, 'text-emerald-400', `${companies.length} au total`)}
      ${kpi('Comptes', users.length, 'text-brand-400', `${newUsers7} créé(s) sur 7 jours`)}
      ${kpi('Inscriptions non terminées', unfinished.length, unfinished.length ? 'text-orange-400' : 'text-slate-400', 'Compte créé, sans entreprise')}
      ${kpi("Visites aujourd'hui", sum(1), 'text-sky-400', `dont ${sum(1, 'member')} connecté(s)`)}
      ${kpi('Visites sur 7 jours', sum(7), 'text-sky-400', `dont ${sum(7, 'member')} connecté(s)`)}
      ${kpi('Visites sur 30 jours', sum(30), 'text-sky-400', `dont ${sum(30, 'member')} connecté(s)`)}
      ${kpi('Utilisateurs actifs', since(24 * 7), 'text-emerald-400', `sur 7 jours · ${since(24)} aujourd'hui`)}
    </div>

    <div class="glass rounded-2xl p-6">
      <h2 class="text-lg font-semibold mb-1">Demandes en attente</h2>
      <p class="text-sm text-slate-400 mb-4">Les entreprises qui viennent de s'inscrire. Elles n'ont accès à rien tant que tu ne les as pas approuvées.</p>
      <div class="space-y-2">
        ${pending.length ? pending.map(c => `
          <div class="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-ink-900/50">
            <div class="min-w-0">
              <div class="font-medium">${escapeHtml(c.name)}</div>
              <div class="text-xs text-slate-500">${escapeHtml(c.trade || 'Métier non précisé')} · ${escapeHtml(c.owner_email || '')} · demande ${fmtAgo(c.created_at)}</div>
            </div>
            <div class="flex gap-2">
              ${btn('bg-emerald-600 hover:bg-emerald-500 text-white', 'approve', c.id, 'Approuver')}
              ${btn('bg-rose-700/80 hover:bg-rose-600 text-white', 'reject', c.id, 'Rejeter')}
            </div>
          </div>`).join('') : '<p class="text-sm text-slate-500">Aucune demande en attente.</p>'}
      </div>
    </div>

    <div class="glass rounded-2xl p-6">
      <h2 class="text-lg font-semibold mb-1">Fréquentation</h2>
      <p class="text-sm text-slate-400 mb-5">Nombre d'ouvertures du site par jour, sur 30 jours.</p>
      ${chart}
    </div>

    <div class="glass rounded-2xl p-6">
      <h2 class="text-lg font-semibold mb-4">Entreprises <span class="text-slate-500 font-normal">(${companies.length})</span></h2>
      ${companies.length ? `<div class="overflow-x-auto -mx-3"><table class="w-full text-sm">
        <thead class="text-xs uppercase tracking-wide text-slate-500"><tr>${['Entreprise', 'Statut', 'Membres', 'Chantiers', 'Créée le', 'Dernière activité', ''].map(th).join('')}</tr></thead>
        <tbody class="divide-y divide-ink-700/50">
          ${companies.map(c => `<tr>
            ${td(`<div class="font-medium">${escapeHtml(c.name)}</div><div class="text-xs text-slate-500">${escapeHtml(c.trade || '-')}</div>`)}
            ${td(badge(COMPANY_STATUS[c.status] || [escapeHtml(c.status), 'bg-slate-700']))}
            ${td(escapeHtml(c.members))}${td(escapeHtml(c.projects))}
            ${td(fmtDate(c.created_at), 'whitespace-nowrap text-slate-400')}
            ${td(fmtAgo(c.last_activity), 'whitespace-nowrap text-slate-400')}
            ${td(`<div class="flex gap-2 justify-end">${btn('bg-brand-500 hover:bg-brand-400 text-onbrand', 'view-company', c.id, 'Voir la fiche')}${
                 c.status === 'active' ? btn('bg-ink-700 hover:bg-ink-600', 'suspend-company', c.id, 'Suspendre')
               : c.status === 'suspended' ? btn('bg-emerald-600 hover:bg-emerald-500 text-white', 'activate-company', c.id, 'Réactiver') : ''}</div>`)}
          </tr>`).join('')}
        </tbody></table></div>` : '<p class="text-sm text-slate-500">Aucune entreprise pour l\'instant.</p>'}
    </div>

    <div class="glass rounded-2xl p-6">
      <h2 class="text-lg font-semibold mb-4">Utilisateurs <span class="text-slate-500 font-normal">(${users.length})</span></h2>
      <div class="overflow-x-auto -mx-3"><table class="w-full text-sm">
        <thead class="text-xs uppercase tracking-wide text-slate-500"><tr>${['Utilisateur', 'Entreprise', 'Rôle', 'État', 'Inscrit le', 'Dernière activité', ''].map(th).join('')}</tr></thead>
        <tbody class="divide-y divide-ink-700/50">
          ${users.map(u => `<tr>
            ${td(`<div class="font-medium">${escapeHtml(`${u.first_name || ''} ${u.last_name || ''}`.trim() || '-')}</div><div class="text-xs text-slate-500">${escapeHtml(u.email)}</div>`)}
            ${td(escapeHtml(u.company_name || '-'))}
            ${td(escapeHtml(ROLE_LABELS[u.role] || '-'), 'whitespace-nowrap')}
            ${td(badge(userStatus(u)))}
            ${td(fmtDate(u.created_at), 'whitespace-nowrap text-slate-400')}
            ${td(fmtAgo(u.last_seen_at || u.last_sign_in_at), 'whitespace-nowrap text-slate-400')}
            ${td(u.role === 'super_admin' ? '' : `<div class="flex gap-2 justify-end">${btn('bg-ink-700 hover:bg-ink-600', 'reset-password', u.id, 'Nouveau mot de passe')}${
                 !u.company_id ? ''
               : u.status === 'active' ? btn('bg-ink-700 hover:bg-ink-600', 'suspend-user', u.id, 'Suspendre')
               : u.status === 'suspended' ? btn('bg-emerald-600 hover:bg-emerald-500 text-white', 'activate-user', u.id, 'Réactiver') : ''}</div>`)}
          </tr>`).join('')}
        </tbody></table></div>
    </div>

    <div class="glass rounded-2xl p-6">
      <h2 class="text-lg font-semibold mb-1">Journal de mes actions</h2>
      <p class="text-sm text-slate-400 mb-4">Les 30 dernières actions faites depuis ce compte.</p>
      ${(log || []).length ? `<div class="space-y-1">${log.map(l => `
        <div class="flex flex-wrap justify-between gap-x-4 text-sm p-2 rounded-lg hover:bg-ink-800/50">
          <span><b class="font-medium">${escapeHtml(l.action)}</b> <span class="text-slate-400">· ${escapeHtml(l.target || '')}</span></span>
          <span class="text-slate-500 whitespace-nowrap">${fmtDateTime(l.at)}</span>
        </div>`).join('')}</div>` : '<p class="text-sm text-slate-500">Aucune action pour l\'instant.</p>'}
    </div>`;

  wrap.addEventListener('click', e => {
    const b = e.target.closest('[data-do]'); if (!b) return;
    const id = b.dataset.id;
    const name = (companies.find(c => c.id === id) || {}).name || (users.find(u => u.id === id) || {}).email || '';
    const actions = {
      'approve':          () => adminAction('approve_company', { p_company_id: id }, 'Entreprise approuvée'),
      'reject':           () => confirm(`Rejeter « ${name} » ?`) && adminAction('reject_company', { p_company_id: id }, 'Entreprise rejetée'),
      'suspend-company':  () => confirm(`Suspendre « ${name} » ? Tous ses membres perdent l'accès.`) && adminAction('admin_set_company_status', { p_company_id: id, p_status: 'suspended' }, 'Entreprise suspendue'),
      'activate-company': () => adminAction('admin_set_company_status', { p_company_id: id, p_status: 'active' }, 'Entreprise réactivée'),
      'suspend-user':     () => confirm(`Suspendre le compte ${name} ?`) && adminAction('admin_set_user_status', { p_user_id: id, p_status: 'suspended' }, 'Compte suspendu'),
      'activate-user':    () => adminAction('admin_set_user_status', { p_user_id: id, p_status: 'active' }, 'Compte réactivé'),
      'view-company':     () => openCompanyDetail(id),
      'reset-password':   () => confirm(`Créer un nouveau mot de passe pour ${name} ? L'ancien ne fonctionnera plus et ses appareils seront déconnectés.`) && resetUserPassword(id, name),
    };
    actions[b.dataset.do]?.();
  });
  host.appendChild(wrap);
}

async function renderDashboard(host, force) {
  const node = tpl('tpl-page-dashboard');
  if (force || !state.projects.length) await loadProjects();
  const projects = state.projects;

  const isSuper = state.profile.role === 'super_admin';
  if (isSuper) return renderAdminDashboard(host);
  const showFinance = ['admin','chef','super_admin'].includes(state.profile.role);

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
    const [tools, materials, todos, msgs] = await Promise.all([
      loadTable('tools', force), loadTable('materials', force),
      loadTable('todos', force), loadTable('announcements', force),
    ]);
    const today = todayISO();
    const open  = todos.filter(t => !t.done);
    const alerts = [
      { label:'Tâches en retard',     value: open.filter(t => t.due_date && t.due_date < today).length, page:'todos',     color:'text-rose-400' },
      { label:"À faire aujourd'hui",  value: open.filter(t => t.due_date === today).length,             page:'todos',     color:'text-amber-400' },
      { label:'Matériel à commander', value: materials.filter(m => m.status === 'a_commander').length, page:'materials', color:'text-sky-400' },
      { label:'Outils à réparer',     value: tools.filter(t => t.status !== 'ok').length,              page:'tools',     color:'text-orange-400' },
    ];
    const alertsEl = $('[data-bind="alerts"]', node);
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
      : '<p class="text-sm text-slate-500">Rien à signaler, tout est sous contrôle.</p>';

    // ---- Widgets : ma journee, livraisons, journal, devis a relancer ----
    const [members, lastNotes, todayTeam] = await Promise.all([
      loadMembers(force),
      supa.from('project_notes').select('*').order('created_at', { ascending: false }).limit(5).then(r => r.data || []),
      supa.from('assignments').select('*').eq('day', today).then(r => r.data || []),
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
    const projectOf = id => projects.find(p => p.id === id);

    const mine = sortTodos(open.filter(t => t.assigned_to === state.profile.id));
    const myProject = projectOf(todayTeam.find(a => a.user_id === state.profile.id)?.project_id);
    const deliveries = materials.filter(m => m.needed_by && ['a_commander', 'commande'].includes(m.status))
      .sort((a, b) => a.needed_by.localeCompare(b.needed_by)).slice(0, 5);
    const staleQuotes = projects.filter(p => p.status === 'devis' && Date.now() - new Date(p.created_at) > 15 * 86400e3);
    const widgets = [
      card('Ma journée', (myProject ? `
          <div class="flex items-center justify-between gap-3 p-3 rounded-lg bg-brand-500/15 border border-brand-500/30">
            <div class="min-w-0"><div class="text-xs text-slate-400">Aujourd'hui, tu es sur</div><div class="font-bold truncate">${escapeHtml(myProject.name)}</div>
              <div class="text-xs text-slate-500 truncate">${escapeHtml(projectAddress(myProject))}</div></div>
            <div class="shrink-0">${mapLink(myProject)}</div>
          </div>` : '') + (mine.length
        ? mine.slice(0, 5).map(t => row(escapeHtml(t.title), escapeHtml(projectName(t.project_id) || 'Général'), dueBadge(t) + mapLink(projectOf(t.project_id)))).join('')
        : empty("Aucune tâche ne t'est confiée pour l'instant.")), 'Ton chantier du jour et tes prochaines tâches.'),
      ...(showFinance ? [card("L'équipe aujourd'hui", members.length
        ? members.map(m => { const p = projectOf(todayTeam.find(a => a.user_id === m.id)?.project_id);
            return row(escapeHtml(memberName(m.id)), escapeHtml(ROLE_LABELS[m.role] || ''), p ? `<span class="badge bg-emerald-900/60 text-emerald-300 max-w-[11rem] truncate">${escapeHtml(p.name)}</span>` : '<span class="badge bg-ink-700 text-slate-400">Non affecté</span>'); }).join('')
        : empty('Aucun membre dans l\'équipe.'), 'Qui est sur quel chantier. Pour changer, ouvre le Planning.')] : []),
      card('Livraisons et commandes', deliveries.length
        ? deliveries.map(m => row(escapeHtml(m.name), `${escapeHtml(projectName(m.project_id) || 'Sans chantier')} · pour le ${fmtDate(m.needed_by)}`,
            (m.needed_by < today ? '<span class="badge bg-rose-900/70 text-rose-300">En retard</span>' : '') + badge(MAT_STATUS[m.status]))).join('')
        : empty('Aucune commande avec une date à surveiller.'), 'Le matériel à commander ou attendu, par date de besoin.'),
      card('Dernières notes du journal', lastNotes.length
        ? lastNotes.map(n => row((n.photo_path ? '<span class="badge bg-sky-900/60 text-sky-300 mr-1">Photo</span>' : '') + escapeHtml(n.content), `${escapeHtml(memberName(n.author_id) || 'Équipe')} · ${escapeHtml(projectName(n.project_id) || '')} · ${fmtDateTime(n.created_at)}`)).join('')
        : empty("Aucune note pour l'instant. Ouvre un chantier puis « Journal »."), 'Les nouvelles du terrain, tous chantiers confondus.'),
    ];
    if (showFinance) widgets.push(card('Devis à relancer', staleQuotes.length
      ? staleQuotes.map(p => row(escapeHtml(p.name), `${escapeHtml(p.client_name || 'Client non renseigné')} · devis depuis ${Math.floor((Date.now() - new Date(p.created_at)) / 86400e3)} jours`,
          p.client_phone ? `<a href="tel:${encodeURIComponent(p.client_phone)}" class="badge bg-emerald-900/60 text-emerald-300">Appeler</a>` : '')).join('')
      : empty('Aucun devis en attente depuis plus de 15 jours.'), 'Les chantiers restés au stade « devis » depuis plus de 15 jours.'));
    $('[data-bind="widgets"]', node).innerHTML = widgets.join('');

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
  const { data, error } = await supa.from(target).select('*').order('created_at', { ascending: false });
  if (error) { notify(error.message, 'error'); state.projects = []; return; }
  state.projects = data || [];
}

async function renderProjects(host, force) {
  const node = tpl('tpl-page-projects');
  if (force || !state.projects.length) await loadProjects();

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
    list.innerHTML = '';
    empty.classList.toggle('hidden', filtered.length > 0);
    const showFinance = ['admin','chef','super_admin'].includes(state.profile.role);
    const canEdit     = ['admin','chef','super_admin'].includes(state.profile.role);
    filtered.forEach(p => {
      const card = document.createElement('div');
      card.className = 'glass rounded-2xl p-5 hover:border-brand-500/40 transition cursor-pointer';
      card.innerHTML = `
        <div class="flex items-start justify-between gap-3 mb-3">
          <div class="min-w-0">
            <div class="font-bold truncate">${escapeHtml(p.name)}</div>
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
        ${showFinance && p.budget_ht ? `<div class="mt-3 text-sm"><span class="text-slate-500">Budget HT :</span> <b class="text-brand-400">${fmtMoney(p.budget_ht)}</b></div>` : ''}
        <div class="mt-3 flex justify-end">
          <button type="button" class="journal text-xs bg-ink-700 hover:bg-ink-600 text-slate-200 px-3 py-1.5 rounded-lg flex items-center gap-1.5">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5v15z"/><path d="M6.5 17A2.5 2.5 0 0 0 4 19.5 2.5 2.5 0 0 0 6.5 22H20v-5"/></svg>
            Journal
          </button>
        </div>
      `;
      card.querySelector('.journal').addEventListener('click', e => {
        e.stopPropagation();
        openNotesModal(p);
      });
      if (canEdit) {
        card.addEventListener('click', () => openProjectModal(p));
      }
      list.appendChild(card);
    });
  }

  host.appendChild(node);
  renderList();
}

function openProjectModal(p) {
  const node = tpl('tpl-modal-project');
  state.editing = p;
  bind(node, 'title', p ? 'Modifier le chantier' : 'Nouveau chantier');

  // Hide finance for non-admin/chef (shouldn't reach here but safety)
  if (!['admin','chef','super_admin'].includes(state.profile.role)) {
    $('[data-finance]', node)?.remove();
  }

  const form = $('form[data-form="project"]', node);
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
    payload.company_id = state.company?.id;

    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = '...';

    let res;
    if (p) {
      res = await supa.from('projects').update(payload).eq('id', p.id).select().single();
    } else {
      payload.created_by = state.user.id;
      res = await supa.from('projects').insert(payload).select().single();
    }
    btn.disabled = false; btn.textContent = 'Enregistrer';
    if (res.error) { notify(res.error.message, 'error'); return; }
    notify(p ? 'Chantier mis à jour' : 'Chantier créé', 'success');
    close();
    state.projects = [];
    renderPage(true);
  });

  // Bouton supprimer (uniquement edition + role admin)
  if (p && state.profile.role === 'admin') {
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'mr-auto text-sm font-medium text-rose-400 hover:text-rose-300 px-2 py-2';
    delBtn.textContent = 'Supprimer';
    delBtn.addEventListener('click', async () => {
      if (!confirm(`Supprimer le chantier "${p.name}" ? Cette action est irréversible.`)) return;
      const { error } = await supa.from('projects').delete().eq('id', p.id);
      if (error) { notify(error.message, 'error'); return; }
      notify('Chantier supprimé', 'success');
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
const cache = { tools:null, materials:null, todos:null, announcements:null, members:null };
const moduleFilters = {};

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
};
async function loadTable(table, force=false) {
  if (!force && cache[table]) return cache[table];
  const [col, asc] = TABLE_ORDER[table];
  const { data, error } = await supa.from(table).select('*').order(col, { ascending: asc });
  if (error) { notify(`${table} : ${error.message}`, 'error'); cache[table] = []; return []; }
  cache[table] = data || [];
  return cache[table];
}
async function loadMembers(force=false) {
  if (!force && cache.members) return cache.members;
  if (!state.company) { cache.members = []; return []; }
  const { data } = await supa.from('profiles')
    .select('id, first_name, last_name, email, role')
    .eq('company_id', state.company.id).not('role', 'is', null);
  cache.members = data || [];
  return cache.members;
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

function sortTodos(list) {
  const prio = { urgente:0, normale:1, basse:2 };
  return [...list].sort((a, b) =>
    (a.done - b.done)
    || ((a.due_date || '9999') < (b.due_date || '9999') ? -1 : (a.due_date || '9999') > (b.due_date || '9999') ? 1 : 0)
    || (prio[a.priority] - prio[b.priority])
  );
}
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
function micButton(target) {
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
      target.value = target.value ? target.value + ' ' + t : t;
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

function openFormModal({ title, fields, values = {}, onSubmit, onDelete }) {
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
  if (res.error) { notify(res.error.message, 'error'); return false; }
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
    (force || !state.projects.length) ? loadProjects() : null,
    loadMembers(force),
    loadTable(mod.table, force),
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
    summaryEl.innerHTML = mod.summary ? mod.summary(rows) : '';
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
        values: row || {},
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

  // ---------------- A PREVOIR ----------------
  todos: {
    key: 'todos', table: 'todos', newLabel: 'Nouvelle tâche',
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
              ${t.assigned_to ? `<span class="badge bg-ink-700 text-slate-300">&#128100; ${escapeHtml(memberName(t.assigned_to))}</span>` : ''}
              ${t.done && t.done_by ? `<span class="text-[11px] text-slate-500">fait par ${escapeHtml(memberName(t.done_by) || '?')} le ${fmtDate(t.done_at)}</span>` : ''}
            </div>
          </div>
        `;
        row.querySelector('.check').addEventListener('click', async e => {
          e.stopPropagation();
          const { error } = await supa.rpc('set_todo_done', { p_todo_id: t.id, p_done: !t.done });
          if (error) { notify(error.message, 'error'); return; }
          // Mise a jour locale, sans recharger toute la liste
          t.done = !t.done;
          t.done_at = t.done ? new Date().toISOString() : null;
          t.done_by = t.done ? state.user.id : null;
          if (t.done) notify('Tâche terminée', 'success');
          redraw();
        });
        if (canManage()) row.addEventListener('click', () => MODULES.todos.edit(t));
        box.appendChild(row);
      });
      listEl.appendChild(box);
    },
    edit(row) {
      openFormModal({
        title: row ? 'Modifier la tâche' : 'Nouvelle tâche',
        values: row || {},
        fields: [
          { name: 'title', label: 'Titre', required: true, span: 2, mic: true, placeholder: 'Ex : Commander les rails R48' },
          { name: 'details', label: 'Détails', type: 'textarea', span: 2, rows: 2 },
          { name: 'priority', label: 'Priorité', type: 'select', default: 'normale', options: [['normale', 'Normal'], ['urgente', 'Urgent'], ['basse', 'Faible']] },
          { name: 'due_date', label: 'Échéance', type: 'date' },
          { name: 'category', label: 'Catégorie', type: 'select', options: [['', '-- Aucune --'], ...TODO_CATEGORIES.map(c => [c, c])] },
          { name: 'project_id', label: 'Chantier', type: 'select', options: projectOptions('Tâche générale') },
          { name: 'assigned_to', label: 'Confiée à', type: 'select', span: 2, options: memberOptions },
        ],
        onSubmit: p => saveRow('todos', p, row),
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
        onSubmit: p => saveRow('announcements', p, row),
        onDelete: row && (() => deleteRow('announcements', row, row.title)),
      });
    },
  },
};

// ============================================================
// JOURNAL DE CHANTIER (notes datees, ouvert a toute l'équipe)
// ============================================================
const PHOTO_BUCKET = 'chantier-photos';
// Reduit la photo avant l'envoi (1600 px maxi, JPEG) : rapide meme avec peu de reseau
async function compressImage(file, max = 1600) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * k); canvas.height = Math.round(bmp.height * k);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((ok, ko) => canvas.toBlob(b => b ? ok(b) : ko(new Error('image')), 'image/jpeg', 0.82));
}

// ============================================================
// PLANNING (qui est sur quel chantier, semaine par semaine)
// ============================================================
async function renderPlanning(host, force) {
  state.week = state.week || mondayOf(todayISO());
  const week = state.week, days = [...Array(7).keys()].map(i => addDays(week, i)), today = todayISO();
  host.innerHTML = '<div class="spinner mx-auto my-10"></div>';
  const [members, , res] = await Promise.all([
    loadMembers(force), loadProjects(),
    supa.from('assignments').select('*').gte('day', days[0]).lte('day', days[6]),
  ]);
  if (state.page !== 'planning' || state.week !== week) return;
  if (res.error) { host.innerHTML = `<p class="text-sm text-rose-300">${escapeHtml(res.error.message)}</p>`; return; }
  const rows = res.data || [], me = state.profile.id, manage = canManage();
  const at = (u, d) => rows.find(a => a.user_id === u && a.day === d);
  const open = state.projects.filter(p => !['termine', 'archive'].includes(p.status));
  const people = [...members].sort((a, b) => (b.id === me) - (a.id === me) || memberName(a.id).localeCompare(memberName(b.id)));
  const dayHead = d => { const x = dateOf(d); return `<div class="${d === today ? 'text-brand-400' : ''}"><div class="uppercase text-[10px] tracking-wide">${x.toLocaleDateString('fr-FR', { weekday: 'short' })}</div><div class="text-sm font-bold">${x.getDate()}</div></div>`; };
  const cell = (m, d) => {
    const a = at(m.id, d), p = a && state.projects.find(x => x.id === a.project_id);
    if (!manage) return p ? `<span class="badge bg-emerald-900/60 text-emerald-300 max-w-[9rem] truncate">${escapeHtml(p.name)}</span>` : '<span class="text-slate-600">-</span>';
    const opts = [...open, ...(p && !open.includes(p) ? [p] : [])];
    return `<select data-user="${m.id}" data-day="${d}" aria-label="${escapeHtml(memberName(m.id))}, ${fmtDay(d)}" class="w-full min-w-[6.75rem] bg-ink-900 border ${p ? 'border-brand-500/50' : 'border-ink-700'} rounded-lg text-xs py-1.5 pl-2 pr-7 focus:outline-none focus:border-brand-500">
      <option value="">-</option>${opts.map(o => `<option value="${o.id}" ${a?.project_id === o.id ? 'selected' : ''}>${escapeHtml(o.name)}</option>`).join('')}</select>`;
  };
  const navBtn = 'bg-ink-700 hover:bg-ink-600 text-sm font-medium px-3 py-2 rounded-lg transition';
  const wrap = document.createElement('div');
  wrap.className = 'space-y-6 anim-in';
  wrap.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold">Semaine du ${dateOf(days[0]).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} au ${dateOf(days[6]).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</h2>
        <p class="text-sm text-slate-400">${manage ? 'Choisis un chantier par personne et par jour. C\'est enregistré tout de suite.' : 'Ton chantier de chaque jour, et celui de tes collègues.'}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <button data-do="prev" class="${navBtn}" aria-label="Semaine précédente">←</button>
        <button data-do="now" class="${navBtn}">Cette semaine</button>
        <button data-do="next" class="${navBtn}" aria-label="Semaine suivante">→</button>
        ${manage ? `<button data-do="copy" class="bg-brand-500 hover:bg-brand-400 text-onbrand text-sm font-bold px-3 py-2 rounded-lg transition">Reprendre la semaine d'avant</button>` : ''}
      </div>
    </div>
    ${!manage ? `<div class="glass rounded-2xl p-6"><h2 class="text-lg font-semibold mb-4">Ma semaine</h2><div class="space-y-2">${days.map(d => { const p = state.projects.find(x => x.id === at(me, d)?.project_id); return `
      <div class="flex items-center justify-between gap-3 p-3 rounded-lg ${d === today ? 'bg-brand-500/15 border border-brand-500/30' : 'bg-ink-900/40'}">
        <div class="min-w-0"><div class="text-xs text-slate-500 capitalize">${fmtDay(d)}</div><div class="font-medium truncate">${p ? escapeHtml(p.name) : '<span class="text-slate-500 font-normal">Rien de prévu</span>'}</div>
          ${p ? `<div class="text-xs text-slate-500 truncate">${escapeHtml(projectAddress(p))}</div>` : ''}</div>
        <div class="shrink-0">${mapLink(p)}</div>
      </div>`; }).join('')}</div></div>` : ''}
    <div class="glass rounded-2xl p-4 md:p-6">
      ${!manage ? '<h2 class="text-lg font-semibold mb-4">Toute l\'équipe</h2>' : ''}
      <div class="overflow-x-auto"><table class="w-full text-sm">
        <thead class="text-slate-500"><tr><th class="text-left font-medium px-2 py-2 sticky left-0 bg-ink-900 z-10">Équipe</th>${days.map(d => `<th class="px-2 py-2 font-medium text-center">${dayHead(d)}</th>`).join('')}</tr></thead>
        <tbody class="divide-y divide-ink-700/50">${people.map(m => `<tr>
          <td class="px-2 py-2 sticky left-0 bg-ink-900 z-10 whitespace-nowrap"><div class="font-medium">${escapeHtml(memberName(m.id))}${m.id === me ? ' <span class="text-xs text-slate-500">(toi)</span>' : ''}</div><div class="text-[11px] text-slate-500">${escapeHtml(ROLE_LABELS[m.role] || '')}</div></td>
          ${days.map(d => `<td class="px-2 py-2 text-center ${d === today ? 'bg-brand-500/5' : ''}">${cell(m, d)}</td>`).join('')}
        </tr>`).join('')}</tbody>
      </table></div>
      ${manage && !open.length ? '<p class="text-sm text-slate-500 mt-4">Crée d\'abord un chantier pour pouvoir y affecter quelqu\'un.</p>' : ''}
    </div>`;

  wrap.addEventListener('change', async e => {
    const sel = e.target.closest('select[data-user]'); if (!sel) return;
    const { user, day } = sel.dataset;
    const { error } = sel.value
      ? await supa.from('assignments').upsert({ company_id: state.company.id, project_id: sel.value, user_id: user, day }, { onConflict: 'user_id,day' })
      : await supa.from('assignments').delete().eq('user_id', user).eq('day', day);
    if (error) { notify(error.message, 'error'); renderPage(); return; }
    sel.classList.toggle('border-brand-500/50', !!sel.value); sel.classList.toggle('border-ink-700', !sel.value);
  });
  wrap.addEventListener('click', async e => {
    const b = e.target.closest('[data-do]'); if (!b) return;
    const go = w => { state.week = w; renderPage(); };
    if (b.dataset.do === 'prev') return go(addDays(week, -7));
    if (b.dataset.do === 'next') return go(addDays(week, 7));
    if (b.dataset.do === 'now')  return go(mondayOf(todayISO()));
    if (b.dataset.do === 'copy') {
      b.disabled = true;
      const { data: prev, error } = await supa.from('assignments').select('*').gte('day', addDays(week, -7)).lte('day', addDays(week, -1));
      if (error) { notify(error.message, 'error'); b.disabled = false; return; }
      const add = (prev || []).filter(a => open.some(p => p.id === a.project_id) && members.some(m => m.id === a.user_id) && !at(a.user_id, addDays(a.day, 7)))
        .map(a => ({ company_id: a.company_id, project_id: a.project_id, user_id: a.user_id, day: addDays(a.day, 7) }));
      if (!add.length) { notify("Rien à reprendre : la semaine d'avant est vide, ou celle-ci est déjà remplie.", 'info'); b.disabled = false; return; }
      const ins = await supa.from('assignments').insert(add);
      if (ins.error) { notify(ins.error.message, 'error'); b.disabled = false; return; }
      notify(`${add.length} affectation${add.length > 1 ? 's' : ''} reprise${add.length > 1 ? 's' : ''}`, 'success');
      renderPage();
    }
  });
  host.innerHTML = '';
  host.appendChild(wrap);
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
          <div class="text-xs text-slate-500"><b class="text-slate-300">${escapeHtml(memberName(n.author_id) || 'Membre')}</b> &middot; ${fmtDateTime(n.created_at)}</div>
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
    let photo_path = null, error = null;
    if (file) {
      try {
        const blob = await compressImage(file);
        photo_path = `${project.company_id}/${project.id}/${crypto.randomUUID()}.jpg`;
        ({ error } = await supa.storage.from(PHOTO_BUCKET).upload(photo_path, blob, { contentType: 'image/jpeg' }));
      } catch (e) { error = { message: "Cette image n'a pas pu être lue. Essaie avec une autre photo." }; }
    }
    if (!error) {
      ({ error } = await supa.from('project_notes').insert({ company_id: project.company_id, project_id: project.id, content, photo_path }));
      if (error && photo_path) await supa.storage.from(PHOTO_BUCKET).remove([photo_path]);
    }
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
// COMPANIES (super-admin)
// ============================================================
async function renderCompanies(host) {
  const node = tpl('tpl-page-companies');
  const { data, error } = await supa.from('companies').select('*').order('created_at', { ascending: false });
  if (error) { notify(error.message, 'error'); host.appendChild(node); return; }

  const pending = data.filter(c => c.status === 'pending');
  const all = data;

  const pendingEl = $('[data-bind="pending"]', node);
  if (!pending.length) {
    pendingEl.innerHTML = '<p class="text-sm text-slate-500">Aucune entreprise en attente.</p>';
  } else {
    pending.forEach(c => {
      const row = document.createElement('div');
      row.className = 'flex items-center justify-between p-3 rounded-lg bg-ink-900/50';
      row.innerHTML = `
        <div>
          <div class="font-medium">${escapeHtml(c.name)}</div>
          <div class="text-xs text-slate-500">${escapeHtml(c.trade || '-')} &middot; créé le ${fmtDate(c.created_at)}</div>
        </div>
        <div class="flex gap-2">
          <button class="approve text-xs bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3 py-1.5 rounded-lg">Approuver</button>
          <button class="reject  text-xs bg-rose-700/80 hover:bg-rose-600 text-white font-bold px-3 py-1.5 rounded-lg">Rejeter</button>
        </div>
      `;
      row.querySelector('.approve').addEventListener('click', async () => {
        const { error } = await supa.rpc('approve_company', { p_company_id: c.id });
        if (error) { notify(error.message, 'error'); return; }
        notify('Entreprise approuvée', 'success'); renderPage(true);
      });
      row.querySelector('.reject').addEventListener('click', async () => {
        if (!confirm(`Rejeter "${c.name}" ?`)) return;
        const { error } = await supa.rpc('reject_company', { p_company_id: c.id });
        if (error) { notify(error.message, 'error'); return; }
        notify('Entreprise rejetée', 'success'); renderPage(true);
      });
      pendingEl.appendChild(row);
    });
  }

  const allEl = $('[data-bind="all"]', node);
  all.forEach(c => {
    const row = document.createElement('div');
    row.className = 'flex items-center justify-between p-3 rounded-lg hover:bg-ink-800/50';
    const colors = { pending:'bg-amber-900/60 text-amber-300', active:'bg-emerald-900/60 text-emerald-300', suspended:'bg-orange-900/60 text-orange-300', rejected:'bg-rose-900/60 text-rose-300' };
    row.innerHTML = `
      <div>
        <div class="font-medium">${escapeHtml(c.name)}</div>
        <div class="text-xs text-slate-500">${escapeHtml(c.trade || '-')}</div>
      </div>
      <span class="badge ${colors[c.status] || 'bg-slate-700'}">${escapeHtml((COMPANY_STATUS[c.status] || [c.status])[0])}</span>
    `;
    allEl.appendChild(row);
  });

  host.appendChild(node);
}

// ============================================================
// AUTH FLOW
// ============================================================
async function logout() {
  await supa.auth.signOut();
  state.user = state.profile = state.company = null;
  state.projects = [];
  Object.keys(cache).forEach(k => cache[k] = null);
  showAuth();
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
    if (event === 'SIGNED_OUT') showAuth();
  });
}

// PWA : enregistrement du service worker (silencieux en cas d'echec)
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}

// Go!
boot();
