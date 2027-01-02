// La barre du bas et sa languette, le menu « Plus », « Mon compte », la double authentification, la cloche, l'export des données.
import * as E from '../etabli.js';
import { supa, state, $, tpl, render, isLight, paintThemeButtons, friendly, notify, authError, escapeHtml, openPanel, openSheet, ROLE_LABELS } from './socle.js';
import { wirePasswordForm } from './connexion.js';
import { PAGE_TITLES, MORE_PAGES, LIST_PAGES, pagesFor, navigate, renderPage } from './navigation.js';
import { openOffer, wireMailPref, TRADES } from './offres.js';
import { readMsgs, readNotices } from './village.js';
import { fmtAgo } from './admin.js';
import { loadProjects } from './chantiers.js';
import { canManage, todayISO, loadFailed, needProjects, fellBack, loadMembers, projectName } from './donnees.js';
import { isOwner } from './compta.js';
import { lsGet, lsSet, openReminders } from './rappels.js';
import { logout, boot } from './session.js';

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
export const barMin = () => lsGet('gc.v.fold') === '1';
export const setBarMin = v => lsSet('gc.v.fold', v ? '1' : null);
let barPanel = null;   // le panneau du village est posé sur la barre : 'open' ou 'folded' (sa poignée commande alors les deux) ; sinon null
export function drawTabbar(panel = barPanel) {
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
export function pullable(box, sel, folded, set) {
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

export function openMore() {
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
export function openAccount() {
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
export function showMfaChallenge() {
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
export const seenKey = () => `gc.seen.${state.user.id}`;
let notifs = [];
export const setNotifs = v => (notifs = v);   // notifs se réécrit aussi depuis un autre fichier
export async function refreshBell() {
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
export async function openBell() {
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
