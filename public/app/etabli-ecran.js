// L'établi : le panneau sous le village, où l'on règle une chose à la fois. (Ses calculs sont dans ../etabli.js.)
import * as E from '../etabli.js';
import {
  supa, state, $, $$, friendly, notify, escapeHtml, fmtDate, isoOf, dateOf, addDays, mondayOf, fmtDay, projectAddress, mapUrl, ROLE_LABELS,
  STATUS_LABELS
} from './socle.js';
import { barMin, setBarMin, drawTabbar, pullable } from './compte.js';
import { navigate } from './navigation.js';
import { planCan } from './offres.js';
import {
  vShort, vTag, V_STEPS, firstName, reduced, markRead, BOARD_MS, askPlanning, seenPassages, overBy, whoKey, whoOf, whoName, ofContractor, slotWord,
  isShut, homeModel, spanOf, putPassages, uniq, readPassages
} from './village.js';
import { fmtAgo } from './admin.js';
import { askSheet, openProjectModal } from './chantiers.js';
import { setWrites, writes, cache, canManage, todayISO, loadFailed, TABLE_WORDS, memberName, projectName, micButton } from './donnees.js';
import { TOOL_STATUS, TOOL_LOCATIONS, MAT_STATUS, MAT_UNITS, openProjectContractors, MODULES } from './listes.js';
import { openQuickPhoto } from './journal.js';
import { inDates, openNotesModal } from './planning.js';
import {
  TROPHIES, projectSteps, progressOf, goalOf, begun, floorWords, roughly, hasSteps, readProgress, putProgress, floorOf, floorAfter, settle, plural,
  journalTitle
} from './recompenses.js';
import { lsGet, lsSet, withTimeout } from './rappels.js';

// ============================================================
// L'ÉTABLI : une vraie chose à régler, sous le pouce
// ============================================================
// Toucher = une ligne modifiee dans la base ; le village ne change qu'une fois l'enregistrement confirme ;
// « Annuler » reste jusqu'au geste suivant et n'ecrase jamais ce qu'un collegue a change entre-temps.
const NET_ERROR = /failed to fetch|networkerror|load failed|fetch failed|network request failed|connection was lost|délai dépassé/i;
export const isNetError = e => NET_ERROR.test(String(e?.message ?? e));
export const ask = async query => { const { data, error } = await withTimeout(query, 8000); if (error) throw error; return data; };
const readRow = (table, id) => ask(supa.from(table).select('*').eq('id', id).maybeSingle());
export const todoState = done => ({ done, done_at: done ? new Date().toISOString() : null, done_by: done ? state.user.id : null });
const putLocal = (rows, id, values) => { const r = (rows || []).find(x => x.id === id); if (r) Object.assign(r, values); };
const holds = (row, values) => !!row && Object.keys(values).every(k => (row[k] ?? null) === (values[k] ?? null));
// Change une ligne seulement si elle est encore comme on l'a vue : 'ok', 'same' (deja a cette valeur) ou 'moved' (un collegue est passe)
export async function swapRow(table, id, from, to, extra = {}) {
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
export const setDraftKeep = v => (draftKeep = v);   // draftKeep se réécrit aussi depuis un autre fichier
const unitFor = (n, u) => n < 2 && MAT_UNITS.includes(u) && /s$/.test(u) ? u.slice(0, -1) : u || '';
// « Plus tard » : la carte revient le lendemain. Garde sur l'appareil, rien en base.
const laterKey = () => `gc.v.later.${state.user.id}`;
export function laterCards() { let all = {}; try { all = JSON.parse(lsGet(laterKey()) || '{}') || {}; } catch (e) {} const today = todayISO(); return Object.fromEntries(Object.entries(all).filter(([, d]) => d === today)); }
function setLater(key, on) { const all = laterCards(); if (on) all[key] = todayISO(); else delete all[key]; lsSet(laterKey(), JSON.stringify(all)); }

// `start` : ouvert sur une fiche precise, dans un panneau (page Chantiers) ; sinon la file du jour
export function openBench(host, h, village, app, start = null) {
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
  const wait = (b, word, soft = false) => { ui.busy = true; ui.note = null; setWrites(writes + 1); host.setAttribute('aria-busy', 'true'); if (!soft) $$('textarea, select', host).forEach(x => { if (x.matches('select')) x.disabled = true; else x.readOnly = true; }); if (b) { b.textContent = word; b.classList.add('wait'); } };
  const free = () => { ui.busy = false; setWrites(writes + 1); ui.until = performance.now() + 600; host.removeAttribute('aria-busy'); $$('textarea, select', host).forEach(x => { x.disabled = x.readOnly = false; }); };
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
