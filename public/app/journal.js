// Le journal de chantier et la photo rapide.
import * as E from '../etabli.js';
import { supa, state, $, $$, friendly, notify, escapeHtml, openSheet } from './socle.js';
import { askPlanning } from './village.js';
import { loadProjects } from './chantiers.js';
import { todayISO, needProjects, micButton } from './donnees.js';
import { isOwner, receiptDone, receiptFields, wireReceipt, openReceipt } from './compta.js';
import { openNotesModal } from './planning.js';
import { rewards, settle } from './recompenses.js';

// ============================================================
// JOURNAL DE CHANTIER (notes datees, ouvert a toute l'équipe)
// ============================================================
export const PHOTO_BUCKET = 'chantier-photos';
// Ajoute une note (et sa photo) au journal d'un chantier. Renvoie l'erreur, ou null si tout s'est bien passe.
export async function addJournalEntry(project, content, file) {
  let photo_path = null, error = null;
  if (file) {
    try {
      const blob = await E.shrinkPhoto(file);
      photo_path = `${project.company_id}/${project.id}/${E.newId()}.jpg`;
      ({ error } = await supa.storage.from(PHOTO_BUCKET).upload(photo_path, blob, { contentType: 'image/jpeg' }));
    } catch (e) { error = { message: "Cette image n'a pas pu être lue. Essaie avec une autre photo." }; }
  }
  if (!error) {
    ({ error } = await supa.from('project_notes').insert({ company_id: project.company_id, project_id: project.id, content, photo_path }));
    if (error && photo_path) await supa.storage.from(PHOTO_BUCKET).remove([photo_path]);
  }
  if (!error) {
    // le journal du jour compte tout de suite ; la base confirme quand c'est calme
    if (rewards) {
      if (photo_path) rewards.counts.photos++;
      const d = rewards.week.find(x => String(x.day).slice(0, 10) === todayISO());
      if (d && !d.filled) { d.filled = true; rewards.counts.journal_days++; }
    }
    settle();
  }
  return error || null;
}

// Bouton photo de la barre du bas : on prend la photo d'abord, on choisit le chantier ensuite
// projectId : chantier deja choisi ; stay : rester ou l'on est au lieu d'ouvrir le journal (renvoie le chantier une fois la photo partie)
export async function openQuickPhoto(file, { projectId = null, stay = null } = {}) {
  if (needProjects()) await loadProjects();
  // Les chantiers ouverts d'abord ; celui ou je suis place aujourd'hui est propose d'office
  const open = state.projects.filter(p => !['termine', 'archive'].includes(p.status));
  const list = [...(open.length ? open : state.projects)];
  const books = isOwner() && !projectId && !stay;   // le patron, depuis le bouton du bas : chantier ou comptabilité
  if (!list.length) { if (books) return openReceipt({ file }); notify("Aucun chantier pour l'instant : crée-en un pour y ranger tes photos.", 'info'); return; }
  // deux chantiers dans la journee : celui du matin avant 13 h, celui de l'apres-midi ensuite
  const { data: plan } = await askPlanning(todayISO(), todayISO()), mine = E.onDay((plan || []).filter(x => x.user_id === state.user.id), todayISO()), noon = new Date().getHours() < 13 ? 'aprem' : 'matin';
  const todayId = (mine.find(x => x.s !== noon) || mine[0])?.p.project_id, chosen = projectId || todayId;
  if (projectId && !list.some(p => p.id === projectId)) list.unshift(state.projects.find(p => p.id === projectId));
  const input = 'w-full bg-ink-900 border border-ink-700 rounded-lg px-3 py-2.5 focus:outline-none focus:border-brand-500';
  const url = URL.createObjectURL(file);
  const el = openSheet('Nouvelle photo', `${books ? `<div role="group" aria-label="Où ranger cette photo" class="grid grid-cols-2 gap-2 px-2 mb-3"><button type="button" class="rc-kind" data-dest="site" aria-pressed="true">Chantier</button><button type="button" class="rc-kind" data-dest="compta" aria-pressed="false">Comptabilité</button></div>` : ''}
    <form data-form="quick-photo" class="space-y-3 px-2">
      <img alt="Photo à ajouter" class="w-full max-h-56 object-cover rounded-xl bg-ink-900">
      <label class="block text-sm font-medium">Chantier
        <select name="project" class="${input} mt-1">${list.map(p => `<option value="${escapeHtml(p.id)}" ${p.id === chosen ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}</select>
        ${!projectId && todayId && list.some(p => p.id === todayId) ? '<span class="block text-xs text-slate-500 font-normal mt-1">Ton chantier du jour est déjà choisi.</span>' : ''}
      </label>
      <div class="flex gap-2">
        <textarea name="content" rows="2" maxlength="5000" placeholder="Un mot sur la photo (facultatif)" class="${input} flex-1 text-sm"></textarea>
        <div data-bind="mic" class="self-start"></div>
      </div>
      <p data-bind="photo-error" class="text-sm text-rose-300" role="alert" hidden></p>
      <button type="submit" class="w-full bg-brand-500 hover:bg-brand-400 text-onbrand font-bold py-3 rounded-lg transition">Ajouter au journal</button>
    </form>
    ${books ? `<form data-form="receipt" class="space-y-3 px-2 pb-2" novalidate hidden><img alt="Photo du justificatif" class="w-full max-h-40 object-contain rounded-xl bg-ink-900">${receiptFields({ kind: '', day: todayISO(), note: '', amount: null }, true)}</form>` : ''}`);
  $$('img', el).forEach(i => { i.src = url; });
  const form = $('form[data-form="quick-photo"]', el);
  let drop = () => {};   // ce qu'il reste à vérifier côté comptabilité quand la fiche se ferme
  if (books) { const rf = $('form[data-form="receipt"]', el); drop = wireReceipt(rf, { file, done: r => { URL.revokeObjectURL(url); el.remove(); receiptDone(r); } });
    $$('[data-dest]', el).forEach(b => b.addEventListener('click', () => { const c = b.dataset.dest === 'compta'; $$('[data-dest]', el).forEach(x => x.setAttribute('aria-pressed', String(x === b))); rf.hidden = !c; form.hidden = c; }));
    el.addEventListener('click', () => { if (!el.isConnected) drop(); }); }
  const mic = micButton(form.elements.content);
  if (mic) $('[data-bind="mic"]', el).appendChild(mic);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const project = state.projects.find(p => p.id === form.elements.project.value);
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'Envoi de la photo…';
    const error = await addJournalEntry(project, form.elements.content.value.trim(), file);
    if (error) { const box = $('[data-bind="photo-error"]', el);   // la photo et le texte restent a l'ecran
      btn.disabled = false; btn.textContent = 'Réessayer'; box.hidden = false; box.textContent = `La photo n'est pas partie. ${friendly(error.message)}`; return; }
    URL.revokeObjectURL(url); el.remove(); drop();
    if (stay) return stay(project);
    notify(`Photo ajoutée au journal de ${project.name}`, 'success');
    openNotesModal(project);
  });
}
