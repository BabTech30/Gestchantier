// Avant d'entrer : connexion, inscription, création de l'entreprise, mot de passe, attente de validation.
import { CFG_KEY, TAB_KEY, setRecoveryPending, customCfg, supa, state, $, $$, tpl, render, bind, notify, authError, passwordProblem } from './socle.js';
import { lsGet, lsSet } from './rappels.js';
import { logout, boot } from './session.js';

// ============================================================
// SETUP SCREEN
// ============================================================
export function showSetup() {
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
export function showAuth() {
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
export function showOnboarding() {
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
export function wirePasswordForm(form, done) {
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
export function showNewPassword() {
  const node = tpl('tpl-newpass');
  wirePasswordForm($('form[data-form="newpass"]', node), () => { setRecoveryPending(false); boot(); });
  $('button[data-action="logout"]', node).addEventListener('click', () => { setRecoveryPending(false); logout(); });
  render(node);
}

// ============================================================
// PENDING
// ============================================================
export function showPending(title, message) {
  const node = tpl('tpl-pending');
  bind(node, 'company-name', state.company?.name || '');
  if (title) { $('h1', node).textContent = title; $('p', node).textContent = message; }
  $('button[data-action="refresh"]', node).addEventListener('click', boot);
  $('button[data-action="logout"]',  node).addEventListener('click', logout);
  render(node);
}
