// L'espace du super-admin : Pilotage, Entreprises, Utilisateurs, Annonces, Journal.
import * as E from '../etabli.js';
import { supa, state, $, notify, escapeHtml, fmtMoney, fmtDate, initials, openPanel, ROLE_LABELS, STATUS_LABELS, STATUS_COLORS } from './socle.js';
import { navigate, renderPage } from './navigation.js';
import { planBadge, offerPlan, offerOf, requestRows, openCompanyPlan, adminOffers } from './offres.js';
import { answered } from './village.js';
import { fmtDateTime, textMatch } from './donnees.js';
import { paintSignupAlert } from './rappels.js';

// ---------- Pilotage (super-admin) ----------
export function fmtAgo(d) {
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
export let adminCache = null, adminAt = 0;
export const setAdminCache = v => (adminCache = v);   // adminCache se réécrit aussi depuis un autre fichier
// Filtres et recherches : gardes d'un ecran a l'autre
export const adminUI = { companies: 'all', users: 'all', q: { companies: '', users: '', log: '' }, noticeTarget: '', offersTab: 'plans', sponsorEdit: null };
export const B_MAIN = 'bg-brand-500 hover:bg-brand-400 text-onbrand', B_SOFT = 'bg-ink-700 hover:bg-ink-600',
      B_OK = 'bg-emerald-600 hover:bg-emerald-500 text-white', B_DANGER = 'bg-rose-700/80 hover:bg-rose-600 text-white';
export const A_BTN = 'text-sm font-bold px-3.5 py-2 rounded-lg whitespace-nowrap transition';
export const aBtn = (cls, action, id, label) => `<button type="button" class="${cls} ${A_BTN}" data-do="${action}" data-id="${escapeHtml(id)}">${label}</button>`;
const aMail = email => email ? `<a href="mailto:${encodeURIComponent(email)}" class="${B_SOFT} ${A_BTN}">Écrire</a>` : '';
const aTel = phone => phone ? `<a href="tel:${E.dial(phone)}" class="${B_SOFT} ${A_BTN}">Appeler</a>` : '';
const daysSince = d => d ? Math.floor((Date.now() - new Date(d).getTime()) / 86400e3) : null;
// Une entreprise active qu'on n'a pas vue depuis 2 semaines merite un coup de fil
const isQuiet = c => c.status === 'active' && (daysSince(c.last_activity) === null || daysSince(c.last_activity) >= 14);
const letters = name => String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0)).join('').toUpperCase();
export const aCard = (title, hint, body) => `
  <div class="glass rounded-2xl p-5 md:p-6">
    <h2 class="text-lg font-semibold ${hint ? 'mb-1' : 'mb-4'}">${title}</h2>
    ${hint ? `<p class="text-sm text-slate-400 mb-4">${hint}</p>` : ''}
    ${body}
  </div>`;
export const aEmpty = t => `<p class="text-sm text-slate-500">${t}</p>`;
const aAvatar = text => `<div class="w-11 h-11 rounded-xl bg-brand-500/15 text-brand-400 font-black flex items-center justify-center shrink-0">${escapeHtml(text)}</div>`;

export async function adminAction(fn, args, okMsg) {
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
export async function rereadPilotage() {
  const who = state.user?.id, [main, offers] = await Promise.all([answered(supa.rpc('admin_overview')), answered(supa.rpc('admin_offers'))]);
  if (main.error || !main.data || who !== state.user?.id || state.page !== 'dashboard' || $('[data-modal]')) return;
  adminCache = { ...main.data, offers: offers.error ? adminCache?.offers ?? null : offers.data }; adminAt = Date.now();
  const y = window.scrollY; await renderPage(); window.scrollTo(0, y);
}
export async function renderAdminPage(host, force) {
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
