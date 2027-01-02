// La Comptabilité : les justificatifs du patron.
import * as E from '../etabli.js';
import { supa, state, $, $$, friendly, notify, escapeHtml, fmtDate, openSheet } from './socle.js';
import { navigate, renderPage } from './navigation.js';
import { home, loadTickets } from './village.js';
import { setRenderTurn, renderTurn } from './accueil.js';
import { todayISO, micButton } from './donnees.js';
import { plural } from './recompenses.js';

// ============================================================
// COMPTABILITÉ (les justificatifs du patron : tickets et factures en photo)
// ============================================================
// ---------- Comptabilité ----------
// Le patron seul : la base le garantit (028), l'appli ne demande rien pour les autres rôles.
const RECEIPT_BUCKET = 'justificatifs', RECEIPT_COLS = 'id, kind, day, note, amount, photo_path, created_at', PDF_MAX = 120;
export const isOwner = () => state.profile?.role === 'admin';
const compta = { month: '', kind: '' };   // le mois et le type regardés : on y revient
const receiptOrder = (a, b) => String(b.day).localeCompare(String(a.day)) || String(b.created_at || '').localeCompare(String(a.created_at || ''));
const amountText = n => n == null || n === '' ? '' : E.euros(n).replace(/\s€$/, '').replace(/\s/g, '');   // « 84,30 » dans la case à remplir
const INPUT = 'w-full bg-ink-900 border border-ink-700 rounded-lg px-3 py-2.5 focus:outline-none focus:border-brand-500';
// Tous les justificatifs entre deux dates, par paquets de 1000 (la base n'en rend pas plus à la fois)
async function readReceipts(from, to) {
  const out = [];
  for (let i = 0; i < 6; i++) {
    const { data, error } = await supa.from('receipts').select(RECEIPT_COLS).gte('day', from).lte('day', to).order('day', { ascending: false }).order('id').range(i * 1000, i * 1000 + 999);
    if (error) return { error };
    out.push(...(data || []));
    if ((data || []).length < 1000) break;
  }
  return { data: out.sort(receiptOrder) };
}

export async function renderAccounting(host) {
  if (!isOwner()) return;
  const turn = setRenderTurn(renderTurn + 1), now = todayISO().slice(0, 7);
  if (!E.period(compta.month) || compta.month > now) compta.month = now;
  const per = E.period(compta.month), title = E.cap(per.label);
  const box = document.createElement('div');   // les gestes vivent sur cette boîte : en changeant de page, ils partent avec elle
  box.innerHTML = '<div class="spinner mx-auto my-10"></div>'; host.replaceChildren(box);
  const { data, error } = await readReceipts(per.from, per.to);
  if (turn !== renderTurn) return;
  const all = data || [], urls = {};
  if (all.length) {
    const { data: signed } = await supa.storage.from(RECEIPT_BUCKET).createSignedUrls(all.map(r => r.photo_path), 3600).catch(() => ({}));
    if (turn !== renderTurn) return;
    (signed || []).forEach(s => { if (s.signedUrl) urls[s.path] = s.signedUrl; });
  }
  const arrow = d => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  const nav = 'rc-nav', chip = (k, label, n) => `<button type="button" class="rc-chip" data-filter="${k}" aria-pressed="${compta.kind === k}">${escapeHtml(label)}${n != null ? ` <span>${n}</span>` : ''}</button>`;
  const paint = () => {
    const kinds = E.receiptTotals(all).byKind;
    if (compta.kind && !kinds.some(k => k.kind === compta.kind)) compta.kind = '';
    const rows = compta.kind ? all.filter(r => r.kind === compta.kind) : all, tot = E.receiptTotals(rows);
    box.innerHTML = `<div data-bind="compta" class="max-w-2xl mx-auto">
      <div class="flex items-center justify-between gap-2 mb-1">
        <button type="button" class="${nav}" data-do="prev" aria-label="Mois précédent">${arrow('M15 18l-6-6 6-6')}</button>
        <h2 class="text-lg font-bold text-center min-w-0" data-bind="month">${escapeHtml(title)}</h2>
        <button type="button" class="${nav}" data-do="next" aria-label="Mois suivant" ${compta.month >= now ? 'disabled' : ''}>${arrow('M9 18l6-6-6-6')}</button>
      </div>
      <p class="text-sm text-slate-400 text-center mb-4" data-bind="compta-total">${error ? '' : tot.n ? `${plural(tot.n, 'justificatif')}${tot.n > tot.missing ? ` · <b class="text-slate-200">${E.euros(tot.sum)}</b>` : ''}${tot.missing ? ` · ${tot.missing} sans montant` : ''}` : ''}</p>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-4">
        <label class="rc-add bg-brand-500 hover:bg-brand-400 text-onbrand">Ajouter un justificatif<input type="file" accept="image/*" data-bind="receipt-file" class="sr-only"></label>
        <button type="button" data-do="send" class="rc-add bg-ink-700 hover:bg-ink-600">Envoyer au comptable</button>
      </div>
      ${error ? `<div class="glass rounded-xl p-4 text-center" role="alert"><p class="mb-3">Je n'ai pas pu lire tes justificatifs. ${escapeHtml(friendly(error.message))}</p><button type="button" data-do="reload" class="bg-ink-700 hover:bg-ink-600 font-bold px-4 py-2.5 rounded-lg">Réessayer</button></div>`
        : !all.length ? `<div class="glass rounded-xl p-5 text-center"><p class="font-semibold mb-1">Aucun justificatif en ${escapeHtml(per.label)}.</p><p class="text-sm text-slate-400">Prends en photo un ticket ou une facture : il est rangé ici, daté, avec son type.</p></div>`
        : `${kinds.length > 1 ? `<div class="flex flex-wrap gap-2 mb-3" role="group" aria-label="Filtrer par type">${chip('', 'Tous', all.length)}${kinds.map(k => chip(k.kind, k.label, k.n)).join('')}</div>` : ''}
           <div data-bind="receipts">${rows.map(r => `<button type="button" class="rc-line glass" data-id="${escapeHtml(r.id)}">
             ${urls[r.photo_path] ? `<img src="${escapeHtml(urls[r.photo_path])}" alt="" loading="lazy" decoding="async">` : '<span class="rc-nophoto" aria-hidden="true"></span>'}
             <span class="min-w-0 flex-1"><b class="block truncate">${escapeHtml(E.receiptKind(r.kind))}</b><span class="block text-sm text-slate-400 truncate">${escapeHtml(fmtDate(r.day))}${r.note ? ` · ${escapeHtml(r.note)}` : ''}</span></span>
             ${r.amount != null ? `<b class="shrink-0 text-sm">${E.euros(r.amount)}</b>` : ''}</button>`).join('')}</div>`}
      <p class="text-xs text-slate-500 text-center mt-5">Toi seul vois cette page. Garde aussi les originaux papier.</p>
    </div>`;
  };
  paint();
  const move = n => { compta.month = E.monthShift(compta.month, n); compta.kind = ''; renderAccounting(host); };
  box.onclick = e => {
    const b = e.target.closest('[data-do], [data-filter], [data-id]'); if (!b) return;
    if (b.dataset.do === 'prev') return move(-1);
    if (b.dataset.do === 'next') return move(1);
    if (b.dataset.do === 'reload') return renderAccounting(host);
    if (b.dataset.do === 'send') return openSendReceipts();
    if (b.dataset.filter != null) { compta.kind = b.dataset.filter; return paint(); }
    const row = all.find(r => r.id === b.dataset.id);
    if (row) openReceipt({ row, url: urls[row.photo_path] || '' });
  };
  box.onchange = e => { const i = e.target.closest('[data-bind="receipt-file"]'); if (!i) return; const f = i.files[0]; i.value = ''; if (f) openReceipt({ file: f }); };
}

// Ce qui suit un justificatif rangé, corrigé ou supprimé : le dire, et montrer son mois si la page est ouverte
export function receiptDone(r, what = 'rangé') {
  if (r) { compta.month = String(r.day).slice(0, 7); compta.kind = ''; }
  if (state.page === 'accounting') { notify(`Justificatif ${what}.`, 'success'); renderPage(); }
  else { loadTickets().then(() => home?.patch()); notify('Justificatif rangé dans la comptabilité.', 'success', { label: 'Voir', run: () => navigate('accounting') }); }
}

// Les cases d'un justificatif : type, date, montant, description (écrite ou dictée)
export const receiptFields = (v, isNew) => `
  <div role="group" aria-label="Type de justificatif" class="grid grid-cols-2 gap-2">${E.RECEIPT_KINDS.map(([k, l]) => `<button type="button" class="rc-kind" data-kind="${k}" aria-pressed="${v.kind === k}">${escapeHtml(l)}</button>`).join('')}</div>
  <div class="grid grid-cols-2 gap-2">
    <label class="block text-sm font-medium min-w-0">Date<input type="date" name="day" required value="${escapeHtml(v.day)}" max="${todayISO()}" class="${INPUT} mt-1 min-w-0"></label>
    <label class="block text-sm font-medium min-w-0">Montant TTC<input name="amount" inputmode="decimal" autocomplete="off" maxlength="12" placeholder="Facultatif" value="${escapeHtml(amountText(v.amount))}" class="${INPUT} mt-1 min-w-0"></label>
  </div>
  <div class="flex gap-2">
    <textarea name="note" rows="2" maxlength="500" placeholder="Description (facultatif)" aria-label="Description" class="${INPUT} flex-1 text-sm min-w-0">${escapeHtml(v.note || '')}</textarea>
    <div data-bind="mic" class="self-start"></div>
  </div>
  <p data-bind="receipt-error" class="text-sm text-rose-300" role="alert" hidden></p>
  <button type="submit" class="w-full bg-brand-500 hover:bg-brand-400 text-onbrand font-bold py-3 rounded-lg transition">${isNew ? 'Ranger dans la comptabilité' : 'Enregistrer'}</button>`;

// Branche une fiche de justificatif. file : une nouvelle photo ; row : un justificatif à corriger.
// Réessayer n'écrit jamais deux fois : le même numéro et le même nom de photo servent à chaque essai.
// Rend `left`, à appeler quand la fiche se ferme : il attend l'envoi en cours, puis regarde ce qu'il y a vraiment dans la base.
export function wireReceipt(form, { file = null, row = null, done }) {
  const id = row?.id || E.newId(), path = row?.photo_path || `${state.company.id}/${id}.jpg`, sent = { file: !file, row: !!row, blob: null, busy: null, last: null };
  let kind = row?.kind || '', gone = false;
  const err = $('[data-bind="receipt-error"]', form), say = t => { err.hidden = !t; err.textContent = t || ''; };
  $$('[data-kind]', form).forEach(b => b.addEventListener('click', () => { kind = b.dataset.kind; $$('[data-kind]', form).forEach(x => x.setAttribute('aria-pressed', String(x === b))); say(''); }));
  const mic = micButton(form.elements.note); if (mic) $('[data-bind="mic"]', form).appendChild(mic);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]'), day = form.elements.day.value, amount = E.parseAmount(form.elements.amount.value), note = form.elements.note.value.trim();
    if (sent.busy) return;
    if (!kind) return say('Choisis le type de justificatif.');
    if (!/^\d{4}-\d\d-\d\d$/.test(day) || day < '2000-01-01') return say('Vérifie la date.');
    if (day > todayISO()) return say('Cette date est dans le futur. Vérifie-la.');
    if (Number.isNaN(amount)) return say('Écris le montant en chiffres, par exemple 84,30. Ou laisse la case vide.');
    if (note.length > 500) return say('La description est trop longue (500 caractères au plus). Raccourcis-la.');   // la dictée n'a pas de limite
    const label = row ? 'Enregistrer' : 'Ranger dans la comptabilité', values = { kind, day, note, amount };
    btn.disabled = true; btn.textContent = sent.file ? 'Enregistrement…' : 'Envoi de la photo…'; say('');
    sent.last = { id, ...values, photo_path: path };
    sent.busy = saveReceipt({ id, path, file, sent, isNew: !row, values });
    const error = await sent.busy; sent.busy = null;
    btn.disabled = false;
    if (error) { btn.textContent = 'Réessayer'; return say(`${row ? "Ce n'est pas enregistré" : "Le justificatif n'est pas rangé"}. ${friendly(error.message)}`); }
    btn.textContent = label; sent.row = true;
    done(sent.last);
  });
  return async () => {
    if (gone || row || !file || !sent.last) return;   // rien n'a été envoyé : rien à vérifier
    gone = true;
    const late = !!sent.busy; if (late) await sent.busy;
    if (sent.row) return;                              // l'envoi a abouti : c'est déjà dit
    const { data, error } = await supa.from('receipts').select('id').eq('id', id).maybeSingle();
    if (error) return notify("Je n'ai pas pu vérifier si ce justificatif est rangé. Regarde dans la Comptabilité avant de le reprendre en photo.", 'info');
    if (data) { sent.row = true; return receiptDone(sent.last); }   // il était rangé : la réponse s'était perdue
    if (sent.file) await supa.storage.from(RECEIPT_BUCKET).remove([path]).catch(() => {});
    if (late) notify("Le justificatif n'a pas été rangé : l'envoi n'est pas passé. Reprends-le en photo.", 'error');
  };
}
// Corriger : si la ligne n'existe plus (supprimée ailleurs), on le dit au lieu de faire croire que c'est corrigé
async function updateReceipt(id, values) {
  const { data, error } = await supa.from('receipts').update(values).eq('id', id).select('id');
  return error || ((data || []).length ? null : { message: "Ce justificatif n'existe plus : il a été supprimé entre-temps." });
}
async function saveReceipt({ id, path, file, sent, isNew, values }) {
  if (!isNew) return updateReceipt(id, values);
  if (!sent.file) {
    try { sent.blob ||= await E.shrinkPhoto(file); } catch (e) { return { message: "Cette image n'a pas pu être lue. Essaie avec une autre photo." }; }
    const { error } = await supa.storage.from(RECEIPT_BUCKET).upload(path, sent.blob, { contentType: 'image/jpeg' });
    if (error && !/already exists|duplicate/i.test(error.message) && String(error.statusCode) !== '409') return error;   // « existe déjà » : l'envoi d'avant était passé
    sent.file = true;
  }
  const { error } = await supa.from('receipts').insert({ id, company_id: state.company.id, ...values, photo_path: path });
  if (!error) return null;
  if (error.code !== '23505') return error;
  return updateReceipt(id, values);   // déjà écrit à l'essai d'avant : on y met ce qui est à l'écran
}

// La fiche d'un justificatif, seule (depuis la page Comptabilité)
export function openReceipt({ file = null, row = null, url = '' } = {}) {
  const src = file ? URL.createObjectURL(file) : url;
  const el = openSheet(row ? 'Justificatif' : 'Nouveau justificatif', `
    <form data-form="receipt" class="space-y-3 px-2 pb-2" novalidate>
      ${src ? (row ? `<a href="${escapeHtml(src)}" target="_blank" rel="noopener" aria-label="Voir la photo en grand">` : '') + '<img alt="Photo du justificatif" class="w-full max-h-40 object-contain rounded-xl bg-ink-900">' + (row ? '</a>' : '') : ''}
      ${receiptFields(row || { kind: '', day: todayISO(), note: '', amount: null }, !row)}
      ${row ? '<div data-bind="receipt-del"></div>' : ''}
    </form>`);
  const form = $('form', el), img = $('img', el); if (img) img.src = src;
  const close = () => { if (file) URL.revokeObjectURL(src); el.remove(); };
  const left = wireReceipt(form, { file, row, done: r => { close(); receiptDone(r, row ? 'corrigé' : 'rangé'); } });
  // supprimer : une confirmation dans la fiche, puis la ligne, puis sa photo
  const cut = { busy: null, tried: false, done: false };
  const wipe = async () => {   // la photo suit la ligne ; si elle reste, on le dit et on peut réessayer
    const { error } = await supa.storage.from(RECEIPT_BUCKET).remove([row.photo_path]).catch(e => ({ error: e }));
    if (error) return notify("Justificatif supprimé, mais sa photo n'est pas encore effacée.", 'error', { label: 'Réessayer', run: wipe });
    notify('Justificatif supprimé.', 'success'); };
  const removed = () => { cut.done = true; if (state.page === 'accounting') renderPage(); return wipe(); };
  el.addEventListener('click', async () => {
    if (el.isConnected) return;
    if (file) URL.revokeObjectURL(src);
    left();
    if (!cut.tried || cut.done) return;               // fermée sans savoir si la suppression est passée : on regarde
    if (cut.busy) { await cut.busy; if (cut.done) return; }
    const { data, error } = await supa.from('receipts').select('id').eq('id', row.id).maybeSingle();
    if (!error && !data) removed();
  });
  if (!row) return;
  const del = $('[data-bind="receipt-del"]', el), ask = () => { del.innerHTML = '<button type="button" data-do="delete" class="w-full text-rose-300 font-semibold py-2.5 text-sm">Supprimer ce justificatif</button>'; };
  ask();
  del.addEventListener('click', async e => {
    const b = e.target.closest('[data-do]'); if (!b || cut.busy) return;
    if (b.dataset.do === 'keep') return ask();
    if (b.dataset.do === 'delete') { del.innerHTML = `<p class="text-sm text-center mb-2" role="alert">Supprimer ce justificatif\u00a0? Sa photo sera effacée.</p><div class="grid grid-cols-2 gap-2"><button type="button" data-do="keep" class="bg-ink-700 hover:bg-ink-600 font-bold py-2.5 rounded-lg">Garder</button><button type="button" data-do="delete-yes" class="bg-rose-600 hover:bg-rose-500 text-white font-bold py-2.5 rounded-lg">Oui, supprimer</button></div>`; return; }
    b.disabled = true; b.textContent = 'Suppression…'; cut.tried = true;
    cut.busy = supa.from('receipts').delete().eq('id', row.id).then(x => x, e => ({ error: e }));
    const { error } = await cut.busy; cut.busy = null;
    if (cut.done) return;
    if (error) { b.disabled = false; b.textContent = 'Réessayer'; $('p', del).textContent = `Ce n'est pas supprimé. ${friendly(error.message)}`; return; }
    close(); removed();
  });
}

// « Envoyer au comptable » : on choisit la période, l'appli fabrique le PDF (résumé par type, puis une page par justificatif).
// Plus de PDF_MAX justificatifs : plusieurs PDF de taille égale, numérotés à la suite, pour qu'ils restent envoyables.
async function openSendReceipts() {
  const today = todayISO(), choices = E.periodChoices(today), from = choices.map(p => p.from).sort()[0];
  const el = openSheet('Envoyer au comptable', '<div data-bind="send" class="px-2 pb-3"></div>'), box = $('[data-bind="send"]', el);
  let all = null, made = null, per = null, parts = [], cur = 0;
  const free = () => { if (made) URL.revokeObjectURL(made.url); made = null; };
  const inPer = p => all.filter(r => r.day >= p.from && r.day <= p.to);
  const other = '<button type="button" data-do="again" class="w-full text-slate-400 font-semibold py-2.5 text-sm">Autre période</button>';
  const pick = () => { free();
    box.innerHTML = `<p class="text-sm text-slate-400 mb-3">Choisis la période. Je prépare un PDF : le résumé par type, puis une page par justificatif avec sa photo.</p>`
      + choices.map(p => { const n = inPer(p).length; return `<button type="button" class="rc-period" data-period="${p.key}" ${n ? '' : 'disabled'}><b>${escapeHtml(E.cap(p.label.replace(/ \(.*/, '')))}</b><span>${n ? plural(n, 'justificatif') : 'aucun'}</span></button>`; }).join(''); };
  const split = () => {   // du plus ancien au plus récent, en parts égales
    const rows = inPer(per).sort((a, b) => receiptOrder(b, a)), n = Math.max(1, Math.ceil(rows.length / PDF_MAX)), size = Math.ceil(rows.length / n);
    parts = Array.from({ length: n }, (_, i) => rows.slice(i * size, (i + 1) * size));
    return n > 1 ? menu() : build(0); };
  const menu = () => { free();
    box.innerHTML = `<p class="mb-3">${parts.reduce((s, p) => s + p.length, 0)} justificatifs sur cette période : je les range en ${parts.length} PDF, pour qu'ils restent faciles à envoyer.</p>`
      + parts.map((p, i) => `<button type="button" class="rc-period" data-part="${i}"><b>PDF ${i + 1} sur ${parts.length}</b><span>${escapeHtml(fmtDate(p[0].day))} au ${escapeHtml(fmtDate(p[p.length - 1].day))}</span></button>`).join('') + other; };
  const build = async i => {
    const rows = parts[i], n = parts.length, first = parts.slice(0, i).reduce((s, p) => s + p.length, 0); cur = i; free();
    box.innerHTML = `<div class="text-center py-6" role="status"><div class="spinner mx-auto mb-3"></div><p>Je prépare le PDF… <span data-bind="pdf-n">0</span> sur ${rows.length}</p></div>`;
    const out = new Array(rows.length); let next = 0, doneN = 0;
    const one = async () => { for (let k = next++; k < rows.length; k = next++) {
      try { const { data, error } = await supa.storage.from(RECEIPT_BUCKET).download(rows[k].photo_path); if (error || !data) throw new Error('photo');
        out[k] = new Uint8Array(await (await E.shrinkPhoto(data, 1200, .62)).arrayBuffer()); } catch (e) { out[k] = null; }
      const c = $('[data-bind="pdf-n"]', box); if (c) c.textContent = ++doneN; } };
    await Promise.all([one(), one(), one()]);
    if (!el.isConnected || cur !== i) return;
    const label = n > 1 ? `${per.label}, partie ${i + 1} sur ${n}` : per.label;
    const pdf = E.receiptsPdf({ company: state.company?.name || '', label, made: today, first, rows: rows.map((r, k) => ({ ...r, jpeg: out[k] })) });
    const name = `justificatifs-${per.key}${n > 1 ? `-${i + 1}sur${n}` : ''}.pdf`, file = new File([pdf], name, { type: 'application/pdf' }), lost = out.filter(x => !x).length;
    made = { file, url: URL.createObjectURL(file), title: `Justificatifs ${label}` };
    const size = pdf.length < 1e6 ? `${Math.max(1, Math.round(pdf.length / 1024))} Ko` : `${(pdf.length / 1048576).toFixed(1).replace('.', ',')} Mo`;
    let can = false; try { can = !!navigator.canShare?.({ files: [file] }) && !!navigator.share; } catch (e) {}
    box.innerHTML = `<p class="mb-1"><b>PDF prêt</b> : ${escapeHtml(label)}, ${plural(rows.length, 'justificatif')}, ${size}.</p>`
      + (lost ? `<p class="text-sm text-amber-300 mb-2" role="alert">${lost > 1 ? `${lost} photos n'ont pas pu être jointes` : "Une photo n'a pas pu être jointe"}. Vérifie ta connexion.</p><button type="button" data-do="retry" class="rc-add bg-ink-700 hover:bg-ink-600 w-full mb-2">Réessayer</button>` : '<p class="text-sm text-slate-400 mb-3">Le résumé par type, puis une page par justificatif.</p>')
      + (can ? '<button type="button" data-do="share" class="rc-add bg-brand-500 hover:bg-brand-400 text-onbrand w-full mb-2">Envoyer (e-mail, message…)</button>' : '')
      + `<a download="${escapeHtml(name)}" href="${made.url}" class="rc-add ${can ? 'bg-ink-700 hover:bg-ink-600' : 'bg-brand-500 hover:bg-brand-400 text-onbrand'} w-full mb-2">Télécharger le PDF</a>`
      + (n > 1 ? '<button type="button" data-do="parts" class="rc-add bg-ink-700 hover:bg-ink-600 w-full mb-2">Les autres PDF</button>' : '') + other;
  };
  el.addEventListener('click', async e => {
    if (!el.isConnected) return free();
    const b = e.target.closest('[data-period], [data-part], [data-do]'); if (!b || !all) return;
    if (b.dataset.period) { per = E.period(b.dataset.period); return split(); }
    if (b.dataset.part) return build(Number(b.dataset.part));
    if (b.dataset.do === 'again') return pick();
    if (b.dataset.do === 'parts') return menu();
    if (b.dataset.do === 'retry') return build(cur);
    if (b.dataset.do === 'share' && made) { try { await navigator.share({ files: [made.file], title: made.title }); } catch (x) { if (x?.name !== 'AbortError') notify("Le partage n'a pas marché. Télécharge le PDF, puis envoie-le.", 'error'); } }
  });
  const load = async () => {
    box.innerHTML = '<div class="spinner mx-auto my-8"></div>';
    const { data, error } = await readReceipts(from, today);
    if (!el.isConnected) return;
    if (error) { box.innerHTML = `<p class="mb-3" role="alert">Je n'ai pas pu lire tes justificatifs. ${escapeHtml(friendly(error.message))}</p><button type="button" data-do="load" class="rc-add bg-ink-700 hover:bg-ink-600 w-full">Réessayer</button>`; $('[data-do="load"]', box).addEventListener('click', load); return; }
    all = data; pick();
  };
  load();
}
