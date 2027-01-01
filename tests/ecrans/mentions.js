// Verifications de la page « Mentions legales et confidentialite » et de ses liens dans l'appli.
const { chromium } = require('playwright'); const fs = require('fs'); const { ROOT, SITE, SHOTS } = require('./lieux.js');
const S = SHOTS, fake = fs.readFileSync(ROOT + '/promo/fake-supabase.js', 'utf8');
const MOB = { width: 390, height: 844 }, DESK = { width: 1280, height: 900 };
(async () => {
  const b = await chromium.launch(); const errs = []; let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
  const ctxFor = async (vp, theme, extra = {}) => {
    const ctx = await b.newContext({ viewport: vp, locale: 'fr-FR', colorScheme: theme, hasTouch: vp.width < 500, isMobile: vp.width < 500, serviceWorkers: 'block' });
    await ctx.addInitScript(([t, e]) => { localStorage.setItem('gc.theme', t); Object.entries(e).forEach(([k, v]) => localStorage.setItem(k, v)); }, [theme, extra]);
    await ctx.route(/vendor\/supabase\.js/, r => r.fulfill({ contentType: 'application/javascript', body: fake }));
    return ctx; };
  const page = async (ctx, label) => { const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(label + ': ' + e.message));
    p.on('console', m => { if (m.type() === 'error' && !/serviceWorker|ServiceWorker/.test(m.text())) errs.push(label + ' console: ' + m.text()); }); p.on('requestfailed', r => errs.push(label + ' requete: ' + r.url())); return p; };

  // ---- la page elle-meme, telephone sombre ----
  { const p = await page(await ctxFor(MOB, 'dark'), 'page mobile'); const ext = [];
    p.on('request', r => { if (!r.url().startsWith(SITE + '/')) ext.push(r.url()); });
    const res = await p.goto(SITE + '/mentions-legales.html'); await p.waitForTimeout(400);
    ok(res.status() === 200 && /Mentions légales et confidentialité/.test(await p.title()), 'la page s\'ouvre sans être connecté : ' + await p.title());
    ok(ext.length === 0, 'elle ne contacte aucun site extérieur' + (ext.length ? ' : ' + ext.join(', ') : ''));
    ok(await p.locator('script').count() === 1, 'un seul script (le thème), rien d\'autre');
    const anchors = await p.evaluate(() => [...document.querySelectorAll('nav a[href^="#"]')].map(a => [a.getAttribute('href'), !!document.querySelector(a.getAttribute('href'))]));
    ok(anchors.length === 21 && anchors.every(a => a[1]), 'sommaire : ' + anchors.length + ' liens, tous mènent à une rubrique' + (anchors.filter(a => !a[1]).map(a => a[0]).join(' ')));
    const ids = await p.evaluate(() => [...document.querySelectorAll('[id]')].map(e => e.id)); ok(new Set(ids).size === ids.length, 'aucun repère en double');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'pas de débordement sur téléphone');
    const t = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
    for (const [re, m] of [[/SIRET 801 478 306 00054/, 'SIRET'], [/27 avenue du Professeur Grasset, 34090 Montpellier/, 'adresse'], [/Directeur de la publication Bastien Ferrer/, 'directeur de la publication'],
      [/Hostinger International Ltd\. — 61 Lordou Vironos/, 'hébergeur des écrans'], [/Supabase Pte\. Ltd\. — 65 Chulia Street/, 'hébergeur des données'], [/Publicité · Partenaire/, 'publicité'], [/jamais cochée d'avance/, 'conseils par e-mail'],
      [/effacé au bout de 60 jours/, 'durées'], [/saisir la CNIL/, 'CNIL'], [/Si tu es patron/, 'rubrique patron'], [/Justificatifs de comptabilité.*seul le patron de l'entreprise les voit/, 'justificatifs']]) ok(re.test(t), 'présent : ' + m);
    ok(!/À COMPLÉTER|\[|TODO|lorem/i.test(t), 'aucun passage laissé à compléter');
    const mine = await p.evaluate(() => { const d = document.body.cloneNode(true); d.querySelectorAll('#intervenants, a[href="#intervenants"]').forEach(x => x.remove()); return d.textContent; });   // l'intervenant, lui, est vouvoyé
    ok(!/\bvous\b|\bvotre\b|\bvos\b/i.test(mine), 'tutoiement partout, comme dans l\'appli');
    await p.click('nav a[href="#droits"]'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => { const r = document.querySelector('#droits').getBoundingClientRect(); return r.top >= 0 && r.top < 120; }), 'un lien du sommaire amène bien à la rubrique');
    await p.evaluate(() => scrollTo(0, 0)); await p.screenshot({ path: S + '/legal-1.png' });
    await p.locator('#editeur').scrollIntoViewIfNeeded(); await p.evaluate(() => scrollBy(0, -12)); await p.screenshot({ path: S + '/legal-2.png' });
    await p.locator('#donnees').scrollIntoViewIfNeeded(); await p.evaluate(() => scrollBy(0, -12)); await p.screenshot({ path: S + '/legal-3.png' });
    await p.click('header a:has-text("Retour")'); await p.waitForURL(/app\.html/); ok(true, '« Retour à l\'appli » ramène à l\'appli'); }

  // ---- telephone clair, ordinateur ----
  { const p = await page(await ctxFor(MOB, 'light'), 'page claire'); await p.goto(SITE + '/mentions-legales.html#publicite'); await p.waitForTimeout(400);
    ok(await p.evaluate(() => document.documentElement.classList.contains('light')), 'le thème clair choisi dans l\'appli est respecté');
    const c = await p.evaluate(() => { const lum = s => { const [r, g, bl] = s.match(/\d+/g).map(Number).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * bl; };
      const el = document.querySelector('#publicite li'), a = document.querySelector('#droits a'); const bg = lum('rgb(255,255,255)');
      return [el, a].map(e => { const l = lum(getComputedStyle(e).color); return (Math.max(l, bg) + .05) / (Math.min(l, bg) + .05); }); });
    ok(c[0] >= 4.5 && c[1] >= 4.5, 'thème clair : texte et liens lisibles (contraste ' + c.map(x => x.toFixed(1)).join(' et ') + ')');
    await p.screenshot({ path: S + '/legal-4.png' });
    const d = await page(await ctxFor(DESK, 'dark'), 'page ordinateur'); await d.goto(SITE + '/mentions-legales.html'); await d.waitForTimeout(400);
    ok(await d.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'ordinateur : pas de débordement'); await d.screenshot({ path: S + '/legal-bureau.png' }); }

  // ---- les liens dans l'appli ----
  { const p = await page(await ctxFor(MOB, 'dark', { 'fake.role': 'admin', 'fake.out': '1' }), 'connexion');
    await p.clock.setFixedTime(new Date('2027-03-10T10:00:00')); await p.goto(SITE + '/app.html'); await p.waitForSelector('form[data-form="login"]'); await p.waitForTimeout(500);
    ok(await p.locator('a[data-legal]').isVisible() && /Mentions légales et confidentialité/.test(await p.locator('a[data-legal]').innerText()), 'écran de connexion : lien vers la page');
    ok(await p.locator('form[data-form="signup"] a[href="mentions-legales.html"]').count() === 1, 'inscription : « Tes données servent à… En savoir plus »');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'écran de connexion : pas de débordement'); await p.screenshot({ path: S + '/legal-connexion.png' });
    await p.click('a[data-legal]'); await p.waitForURL(/mentions-legales\.html/); ok(/Mentions légales/.test(await p.locator('h1').innerText()), 'le lien ouvre la page'); }
  { const p = await page(await ctxFor(MOB, 'dark', { 'fake.role': 'ouvrier', 'gc.push.later': String(Date.now() + 9e9) }), 'compte');
    await p.clock.setFixedTime(new Date('2027-03-10T10:00:00')); await p.goto(SITE + '/app.html'); await p.waitForSelector('#page > *'); await p.waitForTimeout(800);
    await p.click('.tabbar [data-action="more"]'); await p.waitForSelector('.sheet'); await p.waitForTimeout(300); await p.click('.sheet [data-do="account"]'); await p.waitForTimeout(700);
    ok(await p.locator('[data-modal] a[data-legal]').count() === 1 && await p.locator('[data-modal] a[href="mentions-legales.html#conseils"]').count() === 1, 'mon compte : lien en bas, et « En savoir plus » à côté des conseils par e-mail');
    await p.locator('[data-modal] a[data-legal]').scrollIntoViewIfNeeded(); await p.locator('[data-modal] a[data-legal]').click(); await p.waitForURL(/mentions-legales\.html/);
    await p.click('header a:has-text("Retour")'); await p.waitForSelector('#page > *'); ok(/Accueil/.test(await p.textContent('[data-bind="page-title"]')), 'retour à l\'appli : toujours connecté'); }

  console.log(errs.length ? 'ERREURS:\n' + [...new Set(errs)].join('\n') : 'aucune erreur');
  console.log(fails ? `${fails} ECHEC(S)` : 'TOUT PASSE'); await b.close(); process.exit(fails || errs.length ? 1 : 0);
})();
