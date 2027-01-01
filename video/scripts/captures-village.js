// Captures du village et des écrans d'aujourd'hui (données de démo) pour les vidéos.
// Prérequis : python3 -m http.server 8766 -d ../public      Puis : node scripts/captures-village.js
// Écrit public/ecrans/v-*.png (écrans de téléphone) et src/monde.json (le village en dessin, état par état).
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const OUT = path.join(__dirname, '..', 'public', 'ecrans'), ROOT = path.join(__dirname, '..', '..');
const fake = fs.readFileSync(path.join(ROOT, 'promo', 'fake-supabase.js'), 'utf8'), AT = '2027-01-04T10:00:00';   // lundi 4 janvier : la première semaine de l'année
const R = (id, kind, day, note, amount) => ({ id, company_id: 'c-1', kind, day, note, amount, photo_path: `c-1/${id}.jpg`, created_at: day + 'T12:00:00Z' });
const TICKETS = [R('r1', 'repas', '2027-01-04', 'Déjeuner chantier Villa Martin', 23.5), R('r2', 'achat', '2027-01-03', 'Vis et chevilles, Point P', 12.9), R('r3', 'entretien', '2027-01-02', 'Pneus du Trafic', 318), R('r4', 'administratif', '2027-01-02', 'Timbres et recommandé', 18.4)];
// l'immeuble de la Villa Martin : six étapes, k finies ; `fini` : chantier livré
const site = (k, fini = false, nt = 4) => `(db, { ts }) => { db.todos = db.todos.filter(t => t.project_id !== 'p-1'); ['Cloisons du séjour', 'Plafond de la cuisine', 'Isolation des chambres', 'Bandes et enduits', 'Salle de bain hydro', 'Finitions'].forEach((title, i) => db.todos.push({ id: 'e-' + i, company_id: 'c-1', project_id: 'p-1', title, priority: 'normale', done: i < ${k}, done_at: i < ${k} ? ts(-6 + i) : null, assigned_to: 'u-chef', created_at: ts(-20) }));
  ${fini ? "const p = db.projects.find(x => x.id === 'p-1'); p.status = 'termine'; p.updated_at = ts(0);" : ''} db.receipts = ${JSON.stringify(TICKETS)}.slice(0, ${nt}); }`;
// LANGUAGE=fr_FR au lancement : les champs de date s'écrivent jour/mois/année
(async () => {
  const b = await chromium.launch({ args: ['--lang=fr-FR'], env: { ...process.env, LANGUAGE: 'fr_FR' } }), monde = {}, zones = {}, lieux = {};
  // zone(page, nom, sélecteur) : la boîte d'un élément, en fraction de l'écran, pour l'entourer ou y poser le doigt
  const zone = async (p, name, sel, pad = 4) => { const r = await p.locator(sel).first().boundingBox(), v = p.viewportSize(); zones[name] = { x: (r.x - pad) / v.width, y: (r.y - pad) / v.height, w: (r.width + 2 * pad) / v.width, h: (r.height + 2 * pad) / v.height }; };
  const open = async ({ role = 'admin', ls = {}, seed = site(1), vp = { width: 390, height: 844 } } = {}) => {
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 3, locale: 'fr-FR', timezoneId: 'Europe/Paris', colorScheme: 'light', hasTouch: true, isMobile: true, serviceWorkers: 'block' });
    await ctx.addInitScript(([e]) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); Object.entries(e).forEach(([k, v]) => localStorage.setItem(k, v)); } },
      [{ 'gc.theme': 'light', 'fake.role': role, 'gc.home': 'village', 'fake.delivered': '3', ...Object.fromEntries(['u-admin', 'u-chef', 'u-ouv'].map(u => ['gc.notices.' + u, '["pn-1"]'])), ...ls }]);
    await ctx.addInitScript(`window.__seed = ${seed}`);
    await ctx.route(/vendor\/supabase\.js/, r => r.fulfill({ contentType: 'application/javascript', body: fake }));
    const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => console.log('ERREUR', e.message));
    await p.clock.install({ time: new Date(AT + '+01:00') }); await p.goto('http://localhost:8766/app.html'); await p.clock.runFor(1500);
    p.t = (ms = 800) => p.clock.runFor(ms);
    p.hit = async k => { await p.evaluate(k => (document.querySelector(`.village [data-b="${k}"][role]`) || document.querySelector(`.village [data-b="${k}"]`)).dispatchEvent(new MouseEvent('click', { bubbles: true })), k); await p.t(); };
    p.go = async k => { await p.locator(`[data-bind="etabli"] [data-k="${k}"]`).first().click(); await p.t(); };
    p.shot = async n => { await p.t(600); await p.waitForTimeout(500); await p.screenshot({ path: path.join(OUT, `v-${n}.png`) }); };
    p.monde = async n => { await p.t(600); await p.waitForTimeout(300); monde[n] = await p.evaluate(() => document.querySelector('.village svg').outerHTML);
      // où est chaque bâtiment, dans les unités du dessin : pour y amener la caméra
      if (n === 'e1' || n === 'livre') lieux[n] = await p.evaluate(() => { const s = document.querySelector('.village svg'), r = s.getBoundingClientRect(), k = 390 / r.width, out = {};
        s.querySelectorAll('[data-b]').forEach(g => { const b = (g.querySelector('.v-hit') || g).getBoundingClientRect(); if (b.width && !out[g.dataset.b]) out[g.dataset.b] = [(b.x - r.x) * k, (b.y - r.y) * k, b.width * k, b.height * k].map(v => Math.round(v * 10) / 10); }); return out; }); };
    p.texte = () => p.evaluate(() => document.querySelector('[data-bind="etabli"]')?.innerText.replace(/\s+/g, ' ').slice(0, 160));
    p.page = async n => { await p.evaluate(x => [...document.querySelectorAll(`[data-page="${x}"]`)][0].click(), n); await p.t(1500); };
    return p; };
  const jobs = [
    // le village, étage par étage, puis livré
    ...[0, 1, 2, 3, 4, 5, 6].map(k => async () => { const p = await open({ seed: site(k) }); await p.monde('e' + k); if (k === 1) { await p.shot('accueil'); console.log('carte :', await p.texte()); await p.go('fold'); await p.shot('village'); await p.evaluate(() => scrollTo(0, 400)); await p.shot('village-bas'); } }),
    async () => { const p = await open({ seed: site(6, true) }); await p.monde('livre'); await p.go('fold'); await p.evaluate(() => scrollTo(0, 400)); await p.shot('livre'); },
    // la banque, ticket après ticket
    ...[1, 2, 3].map(n => async () => { const p = await open({ seed: site(1, false, n) }); await p.monde('t' + n); }),
    // les fiches des bâtiments
    ...[['planning', 'planning'], ['site:p-1', 'chantier'], ['materials', 'depot'], ['tools', 'atelier'], ['team', 'equipe'], ['rewards', 'trophees'], ['delivered', 'rue']].map(([k, n]) => async () => { const p = await open(); await p.hit(k); await p.shot(n); }),
    // la carte du matin : un geste, et la suivante
    async () => { const p = await open(); const bt = p.locator('[data-bind="etabli"] .et-main').first(); await zone(p, 'geste', '[data-bind="etabli"] .et-main', 0); await bt.click(); await p.t(1200); await p.shot('accueil-apres'); console.log('après :', await p.texte()); },
    // la comptabilité : la photo d'un ticket, la page, le PDF
    async () => { const p = await open(); await p.locator('[data-bind="quick-photo"]').setInputFiles(path.join(__dirname, 'ticket.jpg')); await p.t(900); const s = p.locator('[data-modal]').last(); await s.locator('[data-dest]:not([data-dest="site"])').first().click(); await p.t(400); await s.locator('[data-kind="carburant"]').click(); await s.locator('[name="note"]').fill('Plein du Trafic'); await s.locator('[name="amount"]').fill('84,30'); await zone(p, 'ticket-types', '[data-modal] [role="group"][aria-label="Type de justificatif"]'); await zone(p, 'ticket-ranger', '[data-modal] form[data-form="receipt"] button[type=submit]', 0); await zone(p, 'ticket-dest', '[data-modal] [data-dest]:not([data-dest="site"])'); await p.shot('ticket');
      await s.locator('form[data-form="receipt"] button[type=submit]').click(); await p.t(1500); await p.waitForTimeout(600); await p.t(900); await p.monde('ticket'); await p.shot('ticket-range'); await p.t(8000);
      await p.locator('[data-action="more"]:visible').first().click(); await p.t(400); await p.locator('[data-go="accounting"]').click(); await p.t(1500); await p.shot('compta');
      await zone(p, 'compta-envoyer', '[data-do="send"]'); await p.locator('[data-do="send"]').click(); await p.t(1200); await p.locator('[data-modal]').last().getByText('Janvier 2027').first().click(); await p.t(1500); await p.waitForTimeout(1200); await p.t(1500); await p.shot('compta-pdf'); await zone(p, 'pdf-pret', '[data-modal] .glass, [data-modal] > div', 0).catch(() => {}); console.log('pdf :', (await p.locator('[data-modal]').last().innerText()).replace(/\s+/g, ' ').slice(0, 140)); },
    // le lien de l'intervenant, côté patron, puis ce qu'il a fini et qu'on vérifie
    async () => { const p = await open({ ls: { 'fake.passages': '1' } }); await p.page('contractors'); await p.locator('#page .glass', { hasText: 'Martin Électricité' }).first().click(); await p.t(1200); await p.shot('intervenant'); const e = p.locator('.etabli').last(); await e.locator('[data-k="link"]').first().click(); await p.t(900); await p.locator('[data-f="phone"]').fill('06 22 33 44 55'); await e.locator('.et-main').click(); await p.t(1500); await p.shot('lien'); await zone(p, 'lien-envoi', '.etabli >> nth=-1 >> a[href^="sms:"]').catch(() => {}); },
    async () => { const p = await open({ ls: { 'fake.passages': '1' }, seed: "db => { db.passages = db.passages.filter(x => x.id !== 'pa-e2'); db.passages.find(x => x.id === 'pa-e1').state = 'fini'; db.materials = db.materials.filter(m => m.status !== 'a_commander'); }" }); await p.shot('verifier'); await zone(p, 'verifier-bon', '[data-bind="etabli"] .et-main', 0); console.log('vérifier :', await p.texte()); },
    // le compagnon
    async () => { const p = await open({ role: 'ouvrier' }); await p.shot('compagnon'); },
  ];
  let k = 0; await Promise.all([0, 1, 2, 3, 4].map(async () => { while (k < jobs.length) { const j = jobs[k++]; try { await j(); } catch (e) { console.log('RATÉ', e.message.split('\n')[0]); } } }));
  // le style du village (thème clair), pour le redessiner tel quel dans les vidéos
  const src = fs.readFileSync(path.join(ROOT, 'src', 'app.css'), 'utf8');
  const css = [src.match(/html\.light \.village \{[^}]*\}/)[0].replace('html.light ', ''), ...src.match(/^\.village [.\[][^\n]*$/gm)].join('\n') + '\n.village * { animation:none !important; transition:none !important; } .village .v-focus, .village .v-me { display:none; }';
  fs.writeFileSync(path.join(__dirname, '..', 'src', 'monde.json'), JSON.stringify({ css, ...monde })); fs.writeFileSync(path.join(__dirname, '..', 'src', 'lieux.json'), JSON.stringify(lieux)); fs.writeFileSync(path.join(__dirname, '..', 'src', 'zones-village.json'), JSON.stringify(zones, null, 1)); console.log(Object.keys(monde).sort().join(' '), Math.round(JSON.stringify(monde).length / 1024) + ' Ko');
  await b.close();
})();
