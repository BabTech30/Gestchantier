// Les listes : outillage, matériel, tâches, messages, intervenants (libellés, page générique, définition de chaque liste).
import * as E from '../etabli.js';
import { supa, state, $, $$, tpl, bind, notify, escapeHtml, fmtMoney, fmtDate, openSheet, addDays } from './socle.js';
import { renderPage } from './navigation.js';
import { readMsgs, markRead, BOARD_MS, setJustWrote, seenPassages, loadPlanning, whoName, ofContractor } from './village.js';
import { todoState } from './etabli-ecran.js';
import { loadProjects, openBenchSheet, openVisits, passagesOf, dayCount, askSheet } from './chantiers.js';
import {
  cache, moduleFilters, forSite, canManage, todayISO, fmtDateTime, textMatch, badge, chip, loadFailed, needProjects, loadTable, loadMembers, memberName,
  projectName, projectOptions, memberOptions, openFormModal, saveRow, deleteRow
} from './donnees.js';
import { projectSteps, hasSteps, readProgress, putProgress, floorOf, settle, plural } from './recompenses.js';
import { lsGet, lsSet } from './rappels.js';

// ---- Libelles / couleurs ----
export const TOOL_STATUS = {
  ok:         ['OK',            'bg-emerald-900/60 text-emerald-300'],
  reparation: ['En réparation', 'bg-amber-900/60 text-amber-300'],
  hs:         ['HS',            'bg-rose-900/70 text-rose-300'],
};
export const TOOL_LOCATIONS  = { camion:'Camion', depot:'Dépôt', atelier:'Atelier', chantier:'Sur chantier' };
const TOOL_CATEGORIES = ['Électroportatif', 'Outillage à main', 'Mesure / laser', 'Échafaudage / échelle', 'Sécurité / EPI', 'Véhicule', 'Autre'];

export const MAT_STATUS = {
  a_commander: ['À commander', 'bg-rose-900/60 text-rose-300'],
  commande:    ['Commandé',    'bg-sky-900/60 text-sky-300'],
  en_stock:    ['En stock',    'bg-slate-700 text-slate-200'],
  livre:       ['Livré',       'bg-emerald-900/60 text-emerald-300'],
};
const MAT_FLOW  = ['a_commander', 'commande', 'en_stock', 'livre'];
export const MAT_UNITS = ['unités', 'plaques', 'mètres', 'm2', 'sacs', 'rouleaux', 'kg', 'litres', 'boîtes'];

export const TODO_PRIO = {
  urgente: ['Urgent', 'bg-rose-900/70 text-rose-300'],
  normale: ['Normal', 'bg-slate-700 text-slate-300'],
  basse:   ['Faible', 'bg-slate-800 text-slate-400'],
};
const TODO_CATEGORIES = ['Chantier', 'Commande', 'Administratif', 'Devis / client', 'Véhicule', 'Autre'];

export const MSG_PRIO = {
  info:      ['Information', 'bg-sky-900/60 text-sky-300',     'border-sky-500/40'],
  important: ['Important',   'bg-amber-900/60 text-amber-300', 'border-amber-500/50'],
  urgent:    ['Urgent',      'bg-rose-900/70 text-rose-300',   'border-rose-500/60'],
};

export const sortTodos = E.sortTodos;
const NO_STEP = 'Aucune (administratif, commande…)';
const stepName = t => t.step_id ? (cache.project_steps || []).find(x => x.id === t.step_id)?.name || '' : '';
export function sortMessages(list) {
  return [...list].sort((a, b) => (b.pinned - a.pinned) || (new Date(b.created_at) - new Date(a.created_at)));
}
export function dueBadge(t) {
  if (!t.due_date) return '';
  const today = todayISO();
  if (!t.done && t.due_date < today)   return `<span class="badge bg-rose-900/70 text-rose-300">En retard &middot; ${fmtDate(t.due_date)}</span>`;
  if (!t.done && t.due_date === today) return `<span class="badge bg-amber-900/60 text-amber-300">Aujourd'hui</span>`;
  return `<span class="badge bg-ink-700 text-slate-400">${fmtDate(t.due_date)}</span>`;
}

// ---- Page generique ----
export async function renderModule(host, mod, force) {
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
export const fmtPrice = n => Number(n).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: Number.isInteger(Number(n)) ? 0 : 2, maximumFractionDigits: 2 });
const fmtRate = c => c.rate != null ? `${fmtPrice(c.rate)} HT ${RATE_UNITS[c.rate_unit] || ''}`.trim() : '';
const sumHT = lines => lines.reduce((t, l) => t + (Number(l.price_ht) || 0), 0);

// Intervenants d'un chantier : qui, pour faire quoi, a quel prix
export async function openProjectContractors(p, done = () => {}) {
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

export const MODULES = {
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
        onSubmit: p => { setJustWrote(!row && state.page === 'dashboard'); return saveRow('announcements', p, row).then(ok => { if (!ok) setJustWrote(false); return ok; }); },
        onDelete: row && (() => deleteRow('announcements', row, row.title)),
      });
    },
  },
};
