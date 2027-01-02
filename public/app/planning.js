// Le planning : qui est sur quel chantier.
import * as E from '../etabli.js';
import { supa, state, $, $$, tpl, bind, notify, escapeHtml, openPanel, dateOf, addDays, mondayOf } from './socle.js';
import { home, setHome, readHome } from './village.js';
import { openBench } from './etabli-ecran.js';
import { setRenderTurn, renderTurn } from './accueil.js';
import { canManage, todayISO, fmtDateTime, loadMembers, memberName, micButton } from './donnees.js';
import { PHOTO_BUCKET, addJournalEntry } from './journal.js';
import { lsGet } from './rappels.js';

// ============================================================
// PLANNING (qui est sur quel chantier, semaine par semaine)
// ============================================================
// Le planning suit les dates des chantiers : un chantier est « prevu » un jour donne d'apres son debut et sa fin
export const inDates = E.inDates;
export const fmtShort = iso => dateOf(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

// La page entiere est un établi ouvert sur le planning : memes gestes, meme « Annuler » que sur l'accueil
export async function renderPlanning(host, force) {
  const turn = setRenderTurn(renderTurn + 1), today = todayISO(), day = state.planDay || today, monday = mondayOf(day);
  state.planDay = null;
  host.innerHTML = '<div class="etabli flat in-page"><div class="spinner mx-auto my-10"></div></div>';
  const h = { passages: [], plan: [], at: 0, from: addDays(monday, -7), to: addDays(monday, 28) };
  await readHome(h, force, false);
  if (state.page !== 'planning' || turn !== renderTurn) return;
  let bench = null;
  const api = { get at() { return h.at; }, busy: () => bench.busy(), patch() {}, async refresh() { await readHome(h, true, false); if (home === api) bench.repaint(); }, close() { bench.close(); } };
  bench = openBench($('.etabli', host), h, null, { patch() {}, gone: () => {}, refresh: () => readHome(h, true, false) }, { name: 'board', day, mode: lsGet('gc.plan.mode') === 'semaine' ? 'semaine' : 'jour' });
  setHome(api);
}

export async function openNotesModal(project) {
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
