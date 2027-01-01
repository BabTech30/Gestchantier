// ============================================================
// LA PAGE DE L'INTERVENANT : un lien privé, pas de compte
// ============================================================
// Le lien secret est après le # de l'adresse : il n'est jamais envoyé au serveur qui sert la page.
// Tout passe par la fonction serveur « intervention », qui vérifie chaque demande.
import * as E from './etabli.js';
document.documentElement.dataset.parti = '1';   // voir intervention-secours.js

const API = 'https://btxottwdtqfqtievrwwd.supabase.co/functions/v1/intervention';
const AT_ONCE = 10, page = document.getElementById('page'), say = document.getElementById('say');
const token = () => (location.hash.match(/[0-9a-f]{40}/) || [''])[0];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const s = n => n > 1 ? 's' : '';
const WHY = {
  passage: 'Cette intervention a changé entre-temps.', plein: 'Le maximum de photos est atteint pour cette intervention (60).',
  limite: "Il y a eu trop d'envois aujourd'hui. Réessayez demain.", image: "Cette image n'a pas pu être lue.",
};
// Sans réponse, on ne sait pas : c'est peut-être arrivé quand même. Renvoyer est sans risque, rien n'est jamais en double.
const SILENCE = 'Pas de réponse : pas assez de réseau.';

let data = null, readAt = 0, reads = 0, busy = false, top = '', aim = '', picking = null;
const draft = new Map();                       // par passage : { site, photos: [{ id, blob, url, tried }], text, ask, word, note, again }
const sites = new Map();                       // le nom des chantiers, même partis entre-temps
const live = id => data?.passages.find(p => p.id === id && p.state !== 'verifie');
const mine = id => { if (!draft.has(id)) draft.set(id, { site: sites.get(id) || 'Chantier', photos: [], text: '', ask: false, word: '', note: '' }); return draft.get(id); };
const forget = x => URL.revokeObjectURL(x.url);

// null = pas de réponse (réseau, serveur) : on peut renvoyer la même chose sans risque
async function call(body, wait = 25000) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), wait), form = body instanceof FormData;
  try { const r = await fetch(API, { method: 'POST', signal: stop.signal, credentials: 'omit', ...(form ? {} : { headers: { 'Content-Type': 'application/json' } }), body: form ? body : JSON.stringify(body) }); return r.ok ? await r.json() : null; }
  catch (e) { return null; } finally { clearTimeout(t); }
}

// ---------- Écrans ----------
const whole = (title, text, more = '') => { page.innerHTML = `<section class="glass iv-card text-center"><h1 class="iv-h1">${title}</h1><p class="iv-p">${text}</p>${more}</section>`; };
const btn = (label, what, id = '', cls = 'et-btn', off = busy) => `<button type="button" class="${cls}" data-do="${what}" data-id="${esc(id)}" data-key="${what}:${esc(id)}"${off ? ' disabled' : ''}>${label}</button>`;

function card(p) {
  const d = mine(p.id), n = d.photos.length, fini = p.state === 'fini', open = p.tasks.filter(t => !t.done).length;
  return `<section class="glass iv-card" aria-label="${esc(p.site)}">
    <h2 class="iv-h2">${esc(p.site)}</h2><p class="iv-days">${esc(E.cap(E.daysWords(p.days, data.today)))}</p>
    ${p.address ? `<p class="iv-p">${esc(p.address)}</p><div class="et-tools"><a class="et-btn" href="https://www.google.com/maps/dir/?api=1&amp;destination=${esc(encodeURIComponent(p.address))}" target="_blank" rel="noopener noreferrer">Y aller</a></div>` : ''}
    ${p.tasks.length ? `<h3 class="et-h3">À faire</h3><ul class="iv-tasks">${p.tasks.map(t => `<li class="${t.done ? 'ok' : ''}"><span aria-hidden="true">${t.done ? '✓' : '•'}</span><span>${esc(t.title)}${t.done ? '<span class="sr-only"> (fait)</span>' : ''}</span></li>`).join('')}</ul>` : ''}
    ${n ? `<div class="et-ask"><div class="iv-pics">${d.photos.map((x, i) => `<span><img src="${x.url}" alt="Photo ${i + 1} à envoyer"><button type="button" data-do="drop" data-id="${esc(p.id)}" data-photo="${x.id}" aria-label="Retirer la photo ${i + 1}"${busy ? ' disabled' : ''}>×</button></span>`).join('')}</div>
      <label class="et-lab">Un mot avec ${n > 1 ? 'ces photos' : 'cette photo'} (facultatif)<textarea class="et-field" rows="2" maxlength="500" data-text="text" data-id="${esc(p.id)}" data-key="text:${esc(p.id)}"${busy ? ' disabled' : ''}>${esc(d.text)}</textarea></label>
      ${btn(busy === p.id ? 'Envoi…' : d.again ? 'Renvoyer' : `Envoyer ${n > 1 ? `les ${n} photos` : 'la photo'}`, 'send', p.id, 'et-main')}</div>` : ''}
    ${d.note ? `<p class="iv-note" role="alert">${esc(d.note)}</p>` : ''}
    ${p.photos ? `<p class="iv-small">${p.photos} photo${s(p.photos)} envoyée${s(p.photos)}</p>` : ''}
    <label class="et-btn wide iv-file${busy ? ' off' : ''}">${n ? "Ajouter d'autres photos" : 'Ajouter des photos'}<input type="file" accept="image/*" multiple data-id="${esc(p.id)}" data-key="file:${esc(p.id)}"${busy ? ' disabled' : ''}></label>
    ${fini ? `<div class="iv-done" tabindex="-1" data-key="done:${esc(p.id)}"><b>${p.mine ? "C'est envoyé." : 'Noté comme fini.'}</b> ${esc(data.company)} va vérifier.${p.mine ? btn('Je me suis trompé', 'undo', p.id, 'et-link mid') : ''}</div>`
    : d.ask ? `<div class="et-ask"><b tabindex="-1" data-key="sure:${esc(p.id)}">Tout est fini à ${esc(p.site)}&nbsp;?</b>${open ? `<ul class="iv-tasks">${p.tasks.filter(t => !t.done).map(t => `<li><span aria-hidden="true">•</span><span>${esc(t.title)}</span></li>`).join('')}</ul>` : ''}
      <label class="et-lab">Un mot pour ${esc(data.company)} (facultatif)<textarea class="et-field" rows="2" maxlength="500" data-text="word" data-id="${esc(p.id)}" data-key="word:${esc(p.id)}"${busy ? ' disabled' : ''}>${esc(d.word)}</textarea></label>
      ${btn(busy === p.id ? 'Envoi…' : "Oui, c'est fini", 'yes', p.id, 'et-main')}${btn('Pas encore', 'no', p.id, 'et-link mid')}</div>`
    : btn("J'ai fini", 'ask', p.id, n || (p.days[0]?.d || '') > data.today ? 'et-btn wide' : 'et-main')}
  </section>`;
}

// Un passage vérifié, retiré, ou d'un chantier fermé pendant qu'il préparait quelque chose : on le dit, on ne l'efface pas en silence
function prune() {
  for (const [id, d] of draft) {
    if (live(id)) continue;
    // sans réponse du réseau, on ne sait pas si c'est arrivé : on ne l'affirme pas
    const n = d.photos.length, unsure = d.photos.some(x => x.tried && !d.no) || (d.ask && d.again) || d.sure, lost = unsure ? ` ${n ? 'Vos dernières photos sont' : 'Votre réponse est'} peut-être déjà ${n ? 'arrivées' : 'arrivée'} : en cas de doute, appelez l'entreprise.`
      : n ? (n > 1 ? ` ${n} photos ne sont pas parties.` : " Une photo n'est pas partie.") : d.ask || d.no ? " Votre réponse n'est pas partie." : '';
    d.photos.forEach(forget); draft.delete(id);
    if (lost) top += `${top ? ' ' : ''}${d.site} : ${data.passages.some(p => p.id === id) ? "l'entreprise a déjà vérifié." : "cette intervention n'est plus prévue."}${lost}`;
  }
}
function paint() {
  if (!data) return;
  if (!busy) { const before = top; prune(); if (top !== before) aim = 'top'; }      // un message en haut de page : on l'y amène
  const keep = aim || document.activeElement?.dataset?.key, at = document.activeElement?.selectionStart, y = scrollY, list = data.passages.filter(p => p.state !== 'verifie'), old = data.passages.filter(p => p.state === 'verifie'), phone = E.dial(data.phone);
  page.innerHTML = `<header class="iv-top"><div><p class="iv-small">${esc(data.company)}</p><h1 class="iv-h1">Bonjour ${esc(data.name)}</h1></div>${phone ? `<a class="et-btn go" href="tel:${esc(phone)}">Appeler</a>` : ''}</header>
    ${top ? `<p class="iv-note" role="alert" tabindex="-1" data-key="top">${esc(top)}</p>` : ''}
    ${list.length ? list.map(card).join('') : `<section class="glass iv-card"><p class="iv-p">Rien de prévu pour l'instant. Gardez ce lien&nbsp;: vos prochaines interventions apparaîtront ici.</p></section>`}
    ${old.length ? `<section class="glass iv-card"><h2 class="et-h3">Vérifié</h2>${old.map(p => `<div class="et-line"><div class="et-line-t"><b>${esc(p.site)}</b><span>${esc(E.cap(E.daysWords(p.days, data.today)))}</span></div><span aria-hidden="true">✓</span></div>`).join('')}</section>` : ''}
    <footer class="iv-foot"><p>Ce lien est privé, ne le transmettez pas.</p><p><a href="mentions-legales.html#intervenants" target="_blank" rel="noopener">Vos données</a> · Fait avec GestChantier</p></footer>`;
  // l'écouteur est sur le champ lui-même : si la page se redessine pendant que la galerie est ouverte, les photos arrivent quand même
  page.querySelectorAll('input[type="file"]').forEach(f => { f.onclick = () => { picking = f; }; f.onchange = () => picked(f.dataset.id, [...f.files]); });
  scrollTo(0, y);
  const el = keep && page.querySelector(`[data-key="${CSS.escape(keep)}"]`);
  if (el && !el.disabled) { el.focus({ preventScroll: true }); if (at != null && el.matches('textarea')) el.setSelectionRange(at, at); if (aim) el.scrollIntoView({ block: 'nearest' }); aim = ''; } else aim = busy ? keep || '' : '';
}

const dead = () => { const n = [...draft.values()].reduce((a, d) => a + d.photos.length, 0); draft.forEach(d => d.photos.forEach(forget)); draft.clear(); data = null; reads++;
  whole("Ce lien n'est plus actif", `${n ? (n > 1 ? `${n} photos ne sont pas parties. ` : "Une photo n'est pas partie. ") : ''}Demandez-en un nouveau à l'entreprise qui vous l'a envoyé.`); };
// Relire : au chargement, après chaque envoi, et quand on revient sur la page. Une réponse en retard sur ce qu'il a fait depuis ne compte pas.
async function read(first = false) {
  if (!token()) return whole('Lien incomplet', 'Ouvrez cette page en touchant le lien dans le message que vous avez reçu.');
  const n = ++reads, r = await call({ action: 'ouvrir', lien: token() });
  if (n !== reads) return;
  if (r && !r.ok) return dead();
  if (!r) { if (first) whole('Pas de réseau', "Je n'ai pas pu charger vos interventions.", btn('Réessayer', 'retry', '', 'et-main', false)); return; }
  data = r; readAt = Date.now(); r.passages.forEach(p => sites.set(p.id, p.site));
  if (!document.activeElement?.matches?.('#page textarea')) paint();      // il écrit : on ne lui retire pas le clavier, le prochain geste redessine
}
// Une réponse « non » : on dit pourquoi tout de suite, et on relit
async function refused(r, d, sure = false) { if (r.why === 'lien') return dead(); d.sure = sure; d.note = WHY[r.why] || "Ça n'a pas marché."; d.ask = false; d.no = r.why === 'passage'; paint(); await read(); d.no = d.sure = false; }

async function report(id, action) {
  const d = mine(id), unsure = d.again; d.note = ''; busy = id; reads++; paint();
  const r = await call({ action, lien: token(), passage: id, mot: action === 'fini' ? d.word : null }); busy = false;
  if (!r) { d.note = `${SILENCE} Réessayez.`; d.again = action === 'fini'; aim = action === 'fini' ? `yes:${id}` : `undo:${id}`; return paint(); }
  if (!r.ok) return refused(r, d, unsure);
  const p = live(id); if (p) { p.state = action === 'fini' ? 'fini' : 'prevu'; p.mine = action === 'fini'; }
  d.ask = d.again = false; if (action === 'fini') d.word = ''; say.textContent = action === 'fini' ? `C'est envoyé. ${data.company} va vérifier.` : "C'est annulé."; aim = `${action === 'fini' ? 'done' : 'ask'}:${id}`; paint(); await read();
}
async function send(id) {
  const d = mine(id); d.note = ''; busy = id; reads++; paint(); let sent = 0, no = null;
  while (d.photos.length) {
    const x = d.photos[0], f = new FormData(); Object.entries({ lien: token(), passage: id, photo: x.id, mot: d.text }).forEach(([k, v]) => f.append(k, v)); f.append('fichier', x.blob, 'photo.jpg');
    x.tried = true; const r = await call(f, 90000); if (!r || !r.ok) { no = r || {}; break; }
    d.photos.shift(); forget(x); d.text = ''; sent++; const p = live(id); if (p) p.photos++; paint();      // le mot part avec la première photo seulement
  }
  busy = false; d.again = !!no && !no.why;
  say.textContent = sent ? `${sent} photo${s(sent)} envoyée${s(sent)}` : '';
  if (!no) { aim = `ask:${id}`; paint(); return read(); }
  const n = d.photos.length;
  if (!no.why) { d.note = `${SILENCE} ${n > 1 ? `${n} photos restent` : 'Une photo reste'} à envoyer.`; aim = `send:${id}`; return paint(); }
  if (no.why === 'image') forget(d.photos.shift());
  return refused(no, d);
}
async function picked(id, files) {
  picking = null; if (!files.length) return;
  while (busy) await new Promise(ok => setTimeout(ok, 200));
  if (!data) return;
  top = ''; const d = mine(id), room = AT_ONCE - d.photos.length; d.note = ''; busy = 'lecture'; paint(); let bad = 0;
  for (const f of files.slice(0, Math.max(0, room))) { try { const blob = await E.shrinkPhoto(f); d.photos.push({ id: E.newId(), blob, url: URL.createObjectURL(blob) }); } catch (err) { bad++; } }
  busy = false; d.ask = false; d.again = false;
  d.note = [bad ? (bad > 1 ? `${bad} images n'ont pas pu être lues.` : WHY.image) : '', files.length > room ? `${AT_ONCE} photos à la fois : envoyez celles-ci, puis ajoutez les autres.` : ''].filter(Boolean).join(' '); aim = `send:${id}`; paint();
}

page.addEventListener('click', e => {
  const b = e.target.closest('[data-do]'); if (!b || b.disabled) return; const id = b.dataset.id, what = b.dataset.do;
  if (what === 'retry') { page.innerHTML = '<div class="spinner mx-auto my-16"></div>'; return read(true); }
  if (busy || !data) return; top = ''; if (!live(id)) return paint(); const d = mine(id);
  if (what === 'drop') { const i = d.photos.findIndex(x => x.id === b.dataset.photo), x = d.photos[i]; if (x) { d.photos.splice(i, 1); forget(x); if (!d.photos.length) d.text = ''; } d.note = x?.tried ? "Cette photo était peut-être déjà partie. Si c'est une erreur, prévenez l'entreprise." : ''; d.again = d.photos.some(y => y.tried); aim = d.photos.length ? `send:${id}` : `file:${id}`; return paint(); }
  if (what === 'send') return send(id);
  if (what === 'ask') { d.note = d.photos.length ? "Envoyez d'abord vos photos." : ''; d.ask = !d.photos.length; aim = d.ask ? `sure:${id}` : `send:${id}`; return paint(); }
  if (what === 'no') { const unsure = d.again; d.ask = d.again = false; d.note = ''; aim = `ask:${id}`; paint(); return unsure ? read() : undefined; }      // c'est peut-être arrivé : on va voir
  if (what === 'yes') return report(id, 'fini');
  if (what === 'undo') return report(id, 'annuler');
});
page.addEventListener('input', e => { const k = e.target.dataset.text; if (k) mine(e.target.dataset.id)[k] = e.target.value; });
// Revenu sur la page : on relit, sauf si quelque chose est en cours d'écriture
const idle = () => !busy && data && ![...draft.values()].some(d => d.photos.length || d.ask);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && idle() && Date.now() - readAt > 20000) read(); });
addEventListener('beforeunload', e => { if (busy || [...draft.values()].some(d => d.photos.length)) { e.preventDefault(); e.returnValue = ''; } });
addEventListener('hashchange', () => { draft.clear(); data = null; read(true); });
read(true);
