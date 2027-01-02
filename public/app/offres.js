// Les offres : ce que comprend celle de l'entreprise, l'encart partenaire, les conseils par e-mail, et leur réglage par le super-admin.
import { supa, state, $, $$, friendly, notify, escapeHtml, fmtDate, openPanel, openSheet, ROLE_LABELS } from './socle.js';
import { renderPage } from './navigation.js';
import { fmtAgo, adminCache, adminUI, B_MAIN, B_SOFT, B_OK, B_DANGER, A_BTN, aBtn, aCard, aEmpty, adminAction } from './admin.js';
import { todayISO } from './donnees.js';
import { fmtPrice } from './listes.js';

// ============================================================
// OFFRES : ce que comprend l'offre de l'entreprise, l'encart partenaire, les conseils par e-mail
// ============================================================
// La base verifie toutes les limites (sql/023) : ici on explique, et on cache ce qui n'est pas compris.
// Tant que l'offre n'a pas pu etre lue, rien n'est verrouille a l'ecran (et aucune pub n'est affichee).
export const planCan = f => state.plan?.plan ? !!state.plan.plan[f] : f !== 'ads';
export async function loadPlan() {
  const { data, error } = await supa.rpc('my_plan');
  state.plan = error ? null : data;
  return state.plan;
}
const PLAN_BADGE = { gratuit: 'bg-slate-700 text-slate-200', pro: 'bg-brand-500/20 text-brand-400', equipe: 'bg-sky-900/60 text-sky-300' };
const PLAN_ORDER = ['gratuit', 'pro', 'equipe'];
const planPrice = pl => Number(pl.price_month) > 0 ? `${fmtPrice(pl.price_month)} HT / mois` : '0 €';
export const planBadge = (pl, extra = '') => `<span class="badge ${PLAN_BADGE[pl.key] || 'bg-slate-700'} whitespace-nowrap">${escapeHtml(pl.name)}${extra}</span>`;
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
export const planWith = f => (state.plan?.plans || []).find(p => p[f])?.name || 'supérieure';

// Ecran affiche a la place d'une fonction que l'offre ne comprend pas
export function lockedHtml(title, text) {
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
export async function openOffer() {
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
export async function paintSponsorCard(box) {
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
export async function wireMailPref(box) {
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
export async function handleUnsubscribeLink() {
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
export const offerPlan = key => (adminCache?.offers?.plans || []).find(p => p.key === key) || { key, name: key, price_month: 0 };
export const offerOf = id => (adminCache?.offers?.companies || []).find(x => x.id === id);
export const requestRows = offers => offers.requests.map(r => aRow(escapeHtml(r.company_name),
  `demande l'offre ${escapeHtml(offerPlan(r.plan).name)} · aujourd'hui en ${escapeHtml(offerPlan(r.current_plan).name)} · ${fmtAgo(r.created_at)}${r.requester_email ? ` · ${escapeHtml(r.requester_email)}` : ''}`,
  aBtn(B_OK, 'plan-accept', r.id, 'Activer') + aBtn(B_DANGER, 'plan-refuse', r.id, 'Refuser') + aBtn(B_SOFT, 'view-company', r.company_id, 'Voir'))).join('');

export function openCompanyPlan(id) {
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
export const TRADES = ['Plaquiste', 'Plombier', 'Électricien', 'Maçon', 'Menuisier', 'Couvreur', 'Carreleur', 'Peintre', 'Chauffagiste', 'Autre'];
const csvCell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
export function adminOffers(wrap, { companies, offers }) {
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
