// Le super-admin est prévenu des inscriptions : il branche son téléphone depuis Pilotage, essaie, débranche. Le patron garde ses rappels.
const L = require('./outils.js');
// un téléphone qui sait recevoir des notifications (dans l'essai, le vrai service est remplacé)
const phone = state => `(() => { let sub = null; const make = () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/essai', options: {}, toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/essai', keys: { p256dh: 'A'.repeat(87), auth: 'B'.repeat(22) } }), unsubscribe: async () => { sub = null; return true; } });
  const reg = { pushManager: { getSubscription: async () => sub, subscribe: async () => (sub = make()) } };
  Object.defineProperty(navigator, 'serviceWorker', { value: { ready: Promise.resolve(reg), register: async () => reg, addEventListener() {} } });
  let perm = '${state}'; window.Notification = { get permission() { return perm; }, requestPermission: async () => (perm = perm === 'default' ? 'granted' : perm) }; })()`;
const card = p => p.locator('[data-bind="signup-alert"]'), text = async p => (await card(p).innerText()).replace(/\s+/g, ' ').trim(), toast = p => p.evaluate(() => document.querySelector('#toast')?.innerText || '');
const open = async (o, state, more = {}) => { const ctx = { role: 'super', ...more }; const p = await o({ ...ctx, ls: { 'gc.push.later': '0' }, init: phone(state) }); await p.t(1500); return p; };
L.run(async ({ open: o, ok }) => {
  if (L.S()) { const p = await open(o, 'default'); const t = await text(p); await p.shot('alerte-a-brancher');
    ok(/prévenu dès qu'une entreprise s'inscrit/.test(t) && /Activer les alertes ici/.test(t), 'Pilotage : la carte propose de brancher le téléphone : ' + t.slice(0, 110));
    ok(await p.evaluate(() => { const w = document.querySelector('#page > div'); return w.firstElementChild === document.querySelector('[data-bind="signup-alert"]'); }), 'tout en haut tant que ce n\'est pas fait');
    ok(!/attend ta validation/.test(t), 'la carte ne répète pas ce que « À valider » dit déjà');
    await card(p).locator('[data-do="on"]').click(); await p.t(1200);
    const calls = await p.evaluate(() => window.__pushCalls || []);
    ok(calls.length === 1 && calls[0][0] === 'subscribe' && /fcm\.googleapis/.test(calls[0][1].p_endpoint), 'un appui : l\'appareil est enregistré');
    ok(/Alertes d'inscription activées sur cet appareil/.test(await text(p)) && /Recevoir un essai/.test(await text(p)), 'la carte le confirme : ' + (await text(p)).slice(0, 80));
    ok(await p.evaluate(() => { const w = document.querySelector('#page > div'); return w.lastElementChild === document.querySelector('[data-bind="signup-alert"]'); }), 'une fois branchée, elle descend en bas de page');
    await card(p).locator('[data-do="test"]').click(); await p.t(800); ok(/Essai envoyé/.test(await toast(p)), 'essai : ' + await toast(p));
    await p.shot('alerte-branchee');
    await card(p).locator('[data-do="off"]').click(); await p.t(1200); ok(/Activer les alertes ici/.test(await text(p)) && (await p.evaluate(() => window.__pushCalls)).some(c => c[0] === 'unsubscribe'), 'désactiver : l\'appareil est retiré');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'rien ne déborde'); }
  if (L.S()) { const p = await open(o, 'denied'); ok(/notifications sont bloquées/.test(await text(p)) && await card(p).locator('[data-do="on"]').count() === 0, 'notifications bloquées : expliqué, pas de bouton mort'); }
  // iPhone sans l'appli sur l'écran d'accueil : on explique comment l'installer, avec le bon retour
  if (L.S()) { const p = await o({ role: 'super', ls: { 'gc.push.later': '0' }, ctx: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1' }, init: `delete window.PushManager; Object.defineProperty(window, 'PushManager', { value: undefined, configurable: true }); delete window.PushManager;` }); await p.t(1500);
    const t = await text(p); ok(/installe d'abord l'appli/.test(t) && /écran d'accueil/.test(t) && /reviens sur Pilotage/.test(t) && !/Rappels/.test(t), 'iPhone : les étapes, et « reviens sur Pilotage » : ' + t.slice(0, 90)); await p.shot('alerte-iphone'); }
  // la base refuse (migration absente, session expirée) : dit, sans casser Pilotage
  if (L.S()) { const p = await open(o, 'default', { seed: `db => { window.__ko = ['my_reminders']; }` }); const t = await text(p); ok(/Alertes d'inscription/.test(t) && await p.locator('#page').innerText().then(x => /Fréquentation/.test(x)), 'alertes indisponibles : dit, le reste de Pilotage est là : ' + t.slice(0, 80)); }
  // revenir sur l'appli : Pilotage se relit tout seul, la nouvelle inscription est là
  if (L.S()) { const p = await open(o, 'default'); const n = () => p.locator('#page [data-do="approve"]').count(), was = await n();
    await p.db(() => { window.__signup = { id: 'c-neuf', name: 'Élec Martin', trade: 'Électricien', status: 'pending', created_at: new Date().toISOString(), members: 1, projects: 0, last_activity: null, owner_email: 'm@elec.example', owner_name: 'M', owner_phone: '' }; });
    await p.t(40000); await p.db(() => document.dispatchEvent(new Event('visibilitychange'))); await p.t(1500);
    ok(await n() === was + 1 && /Élec Martin/.test(await p.locator('#page').innerText()), `de retour sur l'appli : l'inscription apparaît (${was} → ${await n()})`); }
  // ... à la même hauteur ; et sans réseau, l'écran reste tel quel
  if (L.S()) { const p = await open(o, 'default'); await p.evaluate(() => window.scrollTo(0, 900)); const y = await p.evaluate(() => scrollY), txt = () => p.locator('#page').innerText();
    await p.t(40000); await p.db(() => document.dispatchEvent(new Event('visibilitychange'))); await p.t(1500); ok(y > 300 && Math.abs(await p.evaluate(() => scrollY) - y) < 40, `on garde sa place (${y} → ${await p.evaluate(() => scrollY)})`);
    const was = await txt(); await p.db(() => { window.__ko = ['admin_overview']; }); await p.t(40000); await p.db(() => document.dispatchEvent(new Event('visibilitychange'))); await p.t(1500);
    ok(/Fréquentation/.test(await txt()) && !/pas pu être chargées/.test(await txt()) && !/error|erreur/i.test(await toast(p)), 'sans réseau : Pilotage reste affiché, sans message d\'erreur'); }
  // le patron : ses rappels marchent comme avant, avec ses mots à lui
  if (L.S()) { const p = await open(o, 'default', { role: 'admin', home: 'classic' }); await p.locator('.tabbar [data-action="more"]').click(); await p.t(400); await p.locator('.sheet [data-do="reminders"]').click(); await p.t(1500);
    const m = p.locator('[data-modal]').last(), t = (await m.innerText()).replace(/\s+/g, ' ');
    ok(/Reçois tes rappels sur cet appareil/.test(t) && /Le matin/.test(t) && !/inscri/.test(t), 'patron : ses rappels, sans rien du super-admin : ' + t.slice(0, 90));
    await m.locator('[data-do="on"]').click(); await p.t(1200); ok(/Rappels activés sur cet appareil/.test((await m.innerText())), 'il les active comme avant'); }
});
