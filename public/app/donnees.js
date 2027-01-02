// Les données : ce qui est lu de la base et gardé en mémoire, la dictée, le formulaire générique, enregistrer et supprimer.
import { supa, state, $, $$, tpl, bind, friendly, notify, escapeHtml } from './socle.js';
import { renderPage } from './navigation.js';
import { answered } from './village.js';
import { isNetError } from './etabli-ecran.js';

// ============================================================
// MODULES METIER (Phase 7) : outillage, matériel, a prevoir, messages
// ============================================================
// `writes` avance a chaque ecriture : une lecture partie avant est refaite, elle n'ecrase jamais ce qui vient d'etre enregistre
export let writes = 0;
export const setWrites = v => (writes = v);   // writes se réécrit aussi depuis un autre fichier
export const cache = new Proxy({ tools:null, materials:null, todos:null, announcements:null, members:null, contractors:null, project_contractors:null },
  { set(o, k, v) { o[k] = v; if (v === null) writes++; return true; } });
export const moduleFilters = {};
// liste filtree sur un chantier : ce qu'on y ajoute est pour lui
export const forSite = key => { const id = moduleFilters[key]?.project; return state.projects.some(p => p.id === id) ? { project_id: id } : {}; };

export const canManage = () => ['admin','chef'].includes(state.profile?.role);

export function todayISO() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}
export function fmtDateTime(d) {
  if (!d) return '';
  return new Date(d).toLocaleString('fr-FR', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' });
}
export function textMatch(q, values) {
  q = (q || '').toLowerCase().trim();
  if (!q) return true;
  return values.some(v => v && String(v).toLowerCase().includes(q));
}
export const badge = ([label, cls]) => `<span class="badge ${cls}">${escapeHtml(label)}</span>`;
export const chip  = (label, n, cls='bg-ink-700 text-slate-300') => `<span class="badge ${cls}" style="font-size:12px;padding:4px 10px">${escapeHtml(label)} : <b>${n}</b></span>`;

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
export const loadFailed = new Set();
export const loadingNow = {};
// Ce qu'un collegue a change depuis : chaque table reste a relire jusqu'a ce qu'une lecture reussisse, meme si on passe d'abord par une autre page
export const stale = new Map(); let staleTurn = 0;
export const allStale = () => { staleTurn++; ['projects', ...Object.keys(TABLE_ORDER), 'members'].forEach(k => stale.set(k, staleTurn)); };
export const needProjects = force => force || !state.projects.length || loadFailed.has('projects') || stale.has('projects');
export const TABLE_WORDS = { tools: 'les outils', materials: 'le matériel', todos: 'les tâches', announcements: 'les messages', contractors: 'les intervenants', project_contractors: 'les intervenants', projects: 'les chantiers', assignments: 'le planning', members: "l'équipe", project_steps: "l'avancement", project_progress: "l'avancement" };
// `query` : une fonction qui lance la lecture. `held` : rend ce qu'on a deja, au moment de l'echec (un geste a pu passer pendant la lecture) ; sans reseau, on le garde plutot que de vider l'ecran.
export let staleAt = 0, fellBack = 0;   // fellBack : combien de lectures ont du garder l'ancien
export const setFellBack = v => (fellBack = v);   // fellBack se réécrit aussi depuis un autre fichier
export async function readTable(key, query, held = () => null) {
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
export async function loadTable(table, force=false) {
  force ||= stale.has(table);
  if (!force && cache[table] && !loadFailed.has(table)) return cache[table];
  if (!force && loadingNow[table]) return loadingNow[table];
  const [col, asc] = TABLE_ORDER[table];
  const who = state.user?.id, job = (async () => { const rows = await readTable(table, () => supa.from(table).select('*').order(col, { ascending: asc }), () => cache[table]); return who === state.user?.id ? (cache[table] = rows) : rows; })();
  loadingNow[table] = job;
  try { return await job; } finally { if (loadingNow[table] === job) delete loadingNow[table]; }
}
export async function loadMembers(force=false) {
  if (!force && cache.members && !loadFailed.has('members') && !stale.has('members')) return cache.members;
  if (!state.company) { cache.members = []; return []; }
  const who = state.user?.id, co = state.company.id, rows = await readTable('members', () => supa.from('profiles')
    .select('id, first_name, last_name, email, role, status')
    .eq('company_id', co).not('role', 'is', null), () => cache.members);
  return who === state.user?.id ? (cache.members = rows) : rows;
}
export function memberName(id) {
  const m = (cache.members || []).find(x => x.id === id);
  return m ? (`${m.first_name || ''} ${m.last_name || ''}`.trim() || m.email) : '';
}
export const projectName = id => state.projects.find(p => p.id === id)?.name || '';
export const projectOptions = (emptyLabel) => () => [['', emptyLabel], ...state.projects.map(p => [p.id, p.name])];
export const memberOptions  = () => [['', 'Personne en particulier'], ...(cache.members || []).map(m => [m.id, memberName(m.id)])];

// ---- Dictée vocale (pratique sur chantier, gants aux mains) ----
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
export function micButton(target, sep = ' ') {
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

export function openFormModal({ title, fields, values = {}, onSubmit, onDelete, onOpen }) {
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

export async function saveRow(table, payload, existing) {
  const res = existing
    ? await supa.from(table).update(payload).eq('id', existing.id)
    : await supa.from(table).insert({ ...payload, company_id: state.company?.id });
  if (res.error) { notify(friendly(res.error.message), 'error'); if (existing && !isNetError(res.error)) { cache[table] = null; renderPage(); } return false; }   // refuse : un collegue l'a peut-etre changee, la prochaine ouverture montre la vraie
  notify(existing ? 'Modifications enregistrées' : 'Ajouté', 'success');
  cache[table] = null;
  renderPage();
  return true;
}
export async function deleteRow(table, row, label) {
  if (!confirm(`Supprimer "${label}" ? Cette action est irréversible.`)) return false;
  const { error } = await supa.from(table).delete().eq('id', row.id);
  if (error) { notify(error.message, 'error'); return false; }
  notify('Supprimé', 'success');
  cache[table] = null;
  renderPage();
  return true;
}
