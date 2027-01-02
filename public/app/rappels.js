// Les rappels : notifications sur le téléphone.
import { supa, state, $, $$, friendly, notify, escapeHtml, openPanel, openSheet } from './socle.js';
import { planCan, planWith, lockedHtml } from './offres.js';
import { fmtAgo } from './admin.js';

// ============================================================
// RAPPELS : notifications sur le telephone
// ============================================================
// Les rappels sont prepares par la base (heure de Paris, reglages de chacun) et remis au telephone
// par la fonction « rappels ». Ici : autoriser l'appareil, regler ses rappels, demander un essai.
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const pushFlag = () => `gc.push.${state.user?.id}`;
export const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
export const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} };
export const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('Délai dépassé')), ms))]);
const b64uBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const bytesB64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const pushRegistration = () => withTimeout(navigator.serviceWorker.ready, 6000);
async function currentSubscription() {
  if (!pushSupported()) return null;
  try { return await (await pushRegistration()).pushManager.getSubscription(); } catch (e) { return null; }
}
// Juste le type d'appareil (pour la liste « mes appareils »), pas l'empreinte complete du navigateur
function deviceLabel() {
  const ua = navigator.userAgent;
  return isIOS ? (/iPhone|iPod/.test(ua) ? 'iPhone' : 'iPad') : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'Autre';
}
function registerSubscription(sub) {
  const j = sub.toJSON();
  return supa.rpc('push_subscribe', { p_endpoint: j.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth, p_user_agent: deviceLabel() });
}
// A appeler directement depuis un appui sur un bouton (exige par l'iPhone)
async function enablePush(key) {
  if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications refusées sur cet appareil.');
  const reg = await pushRegistration();
  let sub = await reg.pushManager.getSubscription();
  const subKey = sub?.options?.applicationServerKey;
  if (sub && subKey && bytesB64u(subKey) !== key) { await sub.unsubscribe(); sub = null; }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uBytes(key) });
  const { error } = await registerSubscription(sub);
  if (error) throw error;
  lsSet(pushFlag(), '1');
}
// keepDevice : a la deconnexion, on arrete les envois mais l'appareil reste pret pour la prochaine connexion
export async function disablePush(keepDevice = false) {
  const sub = await currentSubscription();
  if (sub) {
    await supa.rpc('push_unsubscribe', { p_endpoint: sub.endpoint });
    if (!keepDevice) await sub.unsubscribe().catch(() => {});
  }
  if (!keepDevice) lsSet(pushFlag(), null);
}
// Au demarrage : si cette personne avait active les rappels ici, on confirme l'appareil aupres de la base
export async function syncPush() {
  if (!pushSupported() || Notification.permission !== 'granted' || lsGet(pushFlag()) !== '1') return;
  const sub = await currentSubscription();
  if (sub) { await registerSubscription(sub); return; }
  const { data } = await supa.rpc('my_reminders', { p_endpoint: null });
  if (data?.key) await enablePush(data.key).catch(() => {});
}

// Les mots changent selon ce que l'appareil recevra : les rappels de chantier, ou les alertes d'inscription du super-admin
const PUSH_WORDS = {
  reminders: { on: 'Rappels activés sur cet appareil', off: 'Rappels désactivés sur cet appareil', ask: 'Reçois tes rappels sur cet appareil', go: 'Activer les rappels ici', back: 'reviens dans <b>Plus → Rappels</b>',
    soon: 'Les rappels ne sont pas encore prêts. Réessaie dans un instant.', again: 'Active de nouveau les rappels.', also: 'Tu reçois aussi les rappels' },
  signups: { on: "Alertes d'inscription activées sur cet appareil", off: 'Alertes désactivées sur cet appareil', ask: "Sois prévenu dès qu'une entreprise s'inscrit", go: 'Activer les alertes ici', back: 'reviens sur <b>Pilotage</b>',
    soon: 'Les alertes ne sont pas encore prêtes. Réessaie dans un instant.', again: 'Active de nouveau les alertes.', also: 'Tu es aussi prévenu' },
};
const iosSteps = back => `
  <ol class="text-sm text-slate-300 space-y-2 mt-3 list-decimal pl-5">
    <li>Ouvre GestChantier dans <b>Safari</b>.</li>
    <li>Appuie sur le bouton <b>Partager</b> (le carré avec une flèche vers le haut).</li>
    <li>Choisis <b>« Sur l'écran d'accueil »</b>, puis <b>Ajouter</b>.</li>
    <li>Ouvre GestChantier depuis sa nouvelle icône, et ${back}.</li>
  </ol>`;
// Ou en est cet appareil, et ce qu'on peut y faire. `data` : la reponse de my_reminders ; `sub` : l'abonnement de l'appareil
function pushDeviceHtml(data, sub, w) {
  const on = !!sub && data.this_device, others = data.devices - (on ? 1 : 0);
  let device;
  if (on) device = `
      <div class="flex items-center gap-2 font-semibold text-emerald-300"><span aria-hidden="true">✓</span> ${w.on}</div>
      <div class="flex gap-2 mt-3">
        <button type="button" data-do="test" class="flex-1 bg-brand-500 hover:bg-brand-400 text-onbrand text-sm font-bold py-2.5 rounded-lg transition">Recevoir un essai</button>
        <button type="button" data-do="off" class="flex-1 bg-ink-700 hover:bg-ink-600 text-sm font-bold py-2.5 rounded-lg transition">Désactiver ici</button>
      </div>`;
  else if (!pushSupported() && isIOS && !isStandalone()) device = `
      <div class="font-semibold">Sur iPhone, installe d'abord l'appli</div>
      <p class="text-sm text-slate-400 mt-1">Les notifications n'arrivent que si GestChantier est sur ton écran d'accueil. C'est gratuit et ça prend 20 secondes :</p>${iosSteps(w.back)}`;
  else if (!pushSupported()) device = `
      <div class="font-semibold">Cet appareil ne reçoit pas les notifications</div>
      <p class="text-sm text-slate-400 mt-1">${isIOS ? "Il faut un iPhone à jour (iOS 16.4 ou plus récent). Mets à jour ton iPhone, puis reviens ici." : 'Essaie avec Chrome, Edge, Firefox ou Safari, à jour.'}</p>`;
  else if (Notification.permission === 'denied') device = `
      <div class="font-semibold">Les notifications sont bloquées</div>
      <p class="text-sm text-slate-400 mt-1">Autorise les notifications de GestChantier dans les réglages de ton ${isIOS ? 'iPhone' : 'téléphone ou de ton navigateur'}, puis reviens ici.</p>`;
  else if (!data.key) device = `<p class="text-sm text-slate-400">${w.soon}</p>`;
  else device = `
      <div class="font-semibold">${w.ask}</div>
      <p class="text-sm text-slate-400 mt-1">Ton ${isIOS ? 'iPhone' : 'appareil'} va te demander l'autorisation d'afficher les notifications.</p>
      <button type="button" data-do="on" class="w-full mt-3 bg-brand-500 hover:bg-brand-400 text-onbrand font-bold py-2.5 rounded-lg transition">${w.go}</button>`;
  return device + (others > 0 ? `<p class="text-xs text-slate-500 mt-3">${w.also} sur ${others} autre${others > 1 ? 's' : ''} appareil${others > 1 ? 's' : ''}.</p>` : '');
}
// Un appui sur un de ses boutons. Dit toujours si ca n'est pas passe ; `repaint` relit l'etat de l'appareil.
async function pushDeviceClick(b, key, w, repaint) {
  const label = b.textContent; b.disabled = true;
  try {
    if (b.dataset.do === 'on') {
      await enablePush(key);
      notify(w.on, 'success');
      $$('[data-bind="push-card"]').forEach(c => { c.hidden = true; });
      await repaint();
    } else if (b.dataset.do === 'off') {
      await disablePush();
      notify(w.off, 'info');
      await repaint();
    } else if (b.dataset.do === 'test') {
      b.textContent = 'Envoi…';
      const { data, error } = await supa.functions.invoke('rappels', { body: { action: 'test' } });
      let problem = '';
      if (error) { try { problem = (await error.context.json()).error; } catch (err) {} problem = problem || "L'essai n'a pas pu partir. Réessaie dans un instant."; }
      else if (!data?.sent && data?.removed) { await disablePush(); problem = `Cet appareil n'était plus reconnu. ${w.again}`; await repaint(); }
      else if (!data?.sent) problem = "L'essai n'a pas pu partir. Réessaie dans un instant.";
      notify(problem || 'Essai envoyé : regarde tes notifications.', problem ? 'error' : 'success');
    }
  } catch (err) {
    notify(err?.message === 'Délai dépassé' ? "L'appareil n'a pas répondu. Ferme l'appli, rouvre-la et réessaie." : (err?.message || 'Action impossible pour le moment.'), 'error');
  } finally { if (b.isConnected) { b.disabled = false; b.textContent = label; } }
}
// Pilotage (super-admin) : une notification sur son telephone des qu'une entreprise s'inscrit
export async function paintSignupAlert(box) {
  const w = PUSH_WORDS.signups; let key = null;
  const paint = async () => {
    const sub = await currentSubscription();
    const { data, error } = await supa.rpc('my_reminders', { p_endpoint: sub?.endpoint ?? null });
    if (!box.isConnected) return;
    key = data?.key || null;
    const on = !!sub && !!data?.this_device;
    box.innerHTML = `<div class="glass rounded-2xl p-4 md:p-5${on ? '' : ' border-l-4 border-l-brand-500'}">
      ${error || !data ? `<div class="font-semibold">Alertes d'inscription</div><p class="text-sm text-rose-300 mt-1">${escapeHtml(friendly(error?.message || 'Indisponibles pour le moment.'))}</p>` : pushDeviceHtml(data, sub, w)}</div>`;
    // pas encore branche : tout en haut ; branche : en bas, ca ne demande plus rien
    const wrap = box.parentElement; if (wrap) { if (on) wrap.append(box); else wrap.prepend(box); }
  };
  box.addEventListener('click', e => { const b = e.target.closest('[data-do="on"], [data-do="off"], [data-do="test"]'); if (b && !b.disabled) pushDeviceClick(b, key, w, paint); });
  await paint();
}

export async function openReminders() {
  if (!planCan('reminders')) {
    (innerWidth < 768 ? openSheet : openPanel)('Rappels', `<div class="pb-4">${lockedHtml(`Les rappels font partie de l'offre ${escapeHtml(planWith('reminders'))}`,
      "Ta journée le matin, le journal le soir, le bilan du vendredi : ils arrivent sur le téléphone, aux heures que tu choisis.")}</div>`);
    return;
  }
  const el = (innerWidth < 768 ? openSheet : openPanel)('Rappels', '<div class="spinner mx-auto my-8"></div>');
  const body = $('[data-bind="body"]', el);
  let pushKey = null;
  const paint = async () => {
    const sub = await currentSubscription();
    const { data, error } = await supa.rpc('my_reminders', { p_endpoint: sub?.endpoint ?? null });
    if (!el.isConnected) return;
    pushKey = data?.key || null;
    if (error || !data) { body.innerHTML = `<p class="text-sm text-rose-300 px-2 pb-4">${escapeHtml(friendly(error?.message || 'Rappels indisponibles pour le moment.'))}</p>`; return; }
    const s = data.settings, manager = ['admin', 'chef'].includes(data.role);

    const hhmm = t => String(t || '').slice(0, 5);
    const row = (name, title, sub2, checked, at) => `
      <div class="flex items-center gap-3 p-3 rounded-xl bg-ink-900/40">
        <div class="flex-1 min-w-0"><div class="font-medium">${title}</div><div class="text-xs text-slate-500">${sub2}</div></div>
        ${at !== null ? `<input type="time" name="${name}_at" value="${hhmm(at)}" min="05:00" max="21:30" required aria-label="Heure : ${title}"
          class="bg-ink-900 border border-ink-700 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:border-brand-500">` : ''}
        <label class="switch"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}><span></span><span class="sr-only">${title}</span></label>
      </div>`;

    body.innerHTML = `
      <div class="px-2 pb-2">
        <div class="rounded-xl border border-ink-700/60 p-4">${pushDeviceHtml(data, sub, PUSH_WORDS.reminders)}</div>
        <form data-form="prefs" class="space-y-2 mt-5">
          <h3 class="font-semibold mb-1">Mes rappels</h3>
          ${row('morning', 'Le matin', 'Ton chantier du jour et tes tâches', s.morning, s.morning_at)}
          ${row('evening', 'Le soir', 'Un mot ou une photo pour le journal du jour', s.evening, s.evening_at)}
          ${manager ? row('weekly', 'Le vendredi', 'Ta semaine en bref : tâches, livraisons, planning', s.weekly, s.weekly_at) : ''}
          ${manager ? row('alerts', 'Matériel à commander', 'Seulement quand une commande presse, vers 11 h 30', s.alerts, null) : ''}
        </form>
        <p class="text-xs text-slate-500 mt-3">3 messages au plus par jour, rien le dimanche. Un rappel ne part que s'il a quelque chose d'utile à te dire, et il ouvre directement le bon écran.</p>
        ${data.recent.length ? `
          <h3 class="font-semibold mt-5 mb-2">Derniers rappels</h3>
          <div class="space-y-2">${data.recent.map(n => `
            <div class="p-3 rounded-xl bg-ink-900/40">
              <div class="flex items-center justify-between gap-2"><div class="font-medium text-sm truncate">${escapeHtml(n.title)}</div><div class="text-[11px] text-slate-500 shrink-0">${escapeHtml(fmtAgo(n.created_at))}</div></div>
              <div class="text-sm text-slate-400 mt-0.5">${escapeHtml(n.body)}</div>
            </div>`).join('')}</div>` : ''}
      </div>`;

    const form = $('form[data-form="prefs"]', body), f = form.elements;
    form.addEventListener('submit', e => e.preventDefault());
    form.addEventListener('change', async () => {
      if (!form.reportValidity()) return;
      const { error: err } = await supa.rpc('save_reminder_prefs', {
        p_morning: f.morning.checked, p_morning_at: f.morning_at.value,
        p_evening: f.evening.checked, p_evening_at: f.evening_at.value,
        p_weekly: manager ? f.weekly.checked : false, p_weekly_at: manager ? f.weekly_at.value : '16:00',
        p_alerts: manager ? f.alerts.checked : false });
      notify(err ? err.message : 'Réglage enregistré', err ? 'error' : 'success');
    });
  };

  body.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b && !b.disabled) pushDeviceClick(b, pushKey, PUSH_WORDS.reminders, paint); });
  await paint();
}

// Carte d'invitation sur l'accueil, tant que les rappels ne sont pas actives sur cet appareil
export async function paintPushCard(box) {
  if (!planCan('reminders')) return;
  if (Number(lsGet('gc.push.later') || 0) > Date.now()) return;
  const needInstall = !pushSupported() && isIOS && !isStandalone();
  if (!needInstall && (!pushSupported() || Notification.permission === 'denied')) return;
  if (!needInstall && await currentSubscription() && lsGet(pushFlag()) === '1') return;
  box.hidden = false;
  box.innerHTML = `
    <div class="glass rounded-2xl p-4 md:p-5 flex items-center gap-3 flex-wrap">
      <span class="text-3xl" aria-hidden="true">🔔</span>
      <div class="flex-1 min-w-[12rem]">
        <div class="font-bold">${needInstall ? "Installe GestChantier sur ton écran d'accueil" : 'Reçois ta journée chaque matin'}</div>
        <div class="text-sm text-slate-400">${needInstall ? 'Tu pourras alors recevoir tes rappels, comme avec une vraie appli.' : 'Ton chantier, son adresse et tes tâches, directement sur ton téléphone.'}</div>
      </div>
      <div class="flex gap-2 w-full sm:w-auto">
        <button type="button" data-do="later" class="flex-1 sm:flex-none bg-ink-700 hover:bg-ink-600 text-sm font-bold px-3.5 py-2 rounded-lg transition">Plus tard</button>
        <button type="button" data-do="open" class="flex-1 sm:flex-none bg-brand-500 hover:bg-brand-400 text-onbrand text-sm font-bold px-3.5 py-2 rounded-lg transition">${needInstall ? 'Comment faire' : 'Activer les rappels'}</button>
      </div>
    </div>`;
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-do]'); if (!b) return;
    if (b.dataset.do === 'later') { lsSet('gc.push.later', String(Date.now() + 14 * 86400e3)); box.hidden = true; }
    else openReminders();
  });
}
