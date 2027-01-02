// Les chantiers : la liste, la fiche, la création.
import * as E from '../etabli.js';
import {
  supa, state, $, $$, tpl, bind, friendly, notify, escapeHtml, fmtMoney, fmtDate, openSheet, addDays, mondayOf, STATUS_LABELS, STATUS_COLORS,
  PRIO_COLORS
} from './socle.js';
import { renderPage } from './navigation.js';
import { planCan } from './offres.js';
import { askPlanning, loadPlanning, overBy, whoName, isShut, readHome } from './village.js';
import { isNetError, ask, swapRow, openBench } from './etabli-ecran.js';
import { cache, canManage, todayISO, loadFailed, needProjects, readTable, loadTable, loadMembers } from './donnees.js';
import { PHOTO_BUCKET } from './journal.js';
import { fmtShort } from './planning.js';
import { progressOf, begun, floorWords, roughly, plural } from './recompenses.js';

// ============================================================
// PROJECTS
// ============================================================
export async function loadProjects() {
  // Ouvriers : on lit la VIEW (sans budget)
  const target = state.profile.role === 'ouvrier' ? 'projects_safe' : 'projects';
  const who = state.user?.id, rows = await readTable('projects', () => supa.from(target).select('*').order('created_at', { ascending: false }), () => state.projects.length ? state.projects : null);
  if (who === state.user?.id) state.projects = rows;
}

export async function renderProjects(host, force) {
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
export async function openBenchSheet(title, start, { site = null, who = null, changed = () => {}, closed = () => {}, then = null } = {}) {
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
export const openVisits = (p, opts = {}) => openBenchSheet('Planning', { name: 'visits', id: p.id }, { site: p.id, ...opts });
// Les jours d'un chantier (ou d'un intervenant) ; null si la base n'a pas repondu
export const passagesOf = async (site, who = null, from = todayISO()) => { const { data, error } = await askPlanning(from, addDays(todayISO(), 400), site, who); return error ? null : data || []; };
export const dayCount = list => new Set(list.flatMap(p => p.days.map(x => `${p.id}${x.d}`))).size;
// Un envoi du planning hors de l'établi, renvoye une fois si la reponse se perd
async function sendPassages(items, key = E.newId()) { const go = () => ask(supa.rpc('write_passages', { p_key: key, p_items: items })); try { return await go(); } catch (e) { if (!isNetError(e)) throw e; return go(); } }
// Une question, un bouton qui dit ce qu'il fait : rend vrai si on l'a touche
export const askSheet = (title, text, yes, no = 'Annuler') => new Promise(done => { const el = openSheet(title, `<div class="px-2 space-y-4 pb-2"><p class="text-sm text-slate-300">${escapeHtml(text)}</p><button type="button" data-yes class="w-full bg-brand-500 hover:bg-brand-400 text-onbrand font-bold py-3 rounded-xl transition">${escapeHtml(yes)}</button><button type="button" data-action="close" class="w-full bg-ink-700 hover:bg-ink-600 font-bold py-3 rounded-xl transition">${escapeHtml(no)}</button></div>`), gone = el.remove.bind(el); let said = false;
  el.remove = () => { gone(); done(said); }; $('[data-yes]', el).addEventListener('click', () => { said = true; el.remove(); }); });

export function openProjectModal(p) {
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
