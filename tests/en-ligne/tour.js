// Le tour du vrai site, avec le compte d'essai (voir outils/compte-essai.mjs) : on se connecte, on ouvre chaque page du menu du patron,
// et rien ne doit casser : ni erreur de script, ni lecture refusée par la base. Ce tour ne fait que lire.
//   node tests/en-ligne/tour.js            après chaque mise en ligne du site
//   node tests/en-ligne/tour.js --creer    la toute première fois : crée l'entreprise d'essai (elle attend ensuite d'être validée)
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const SITE = process.env.SITE || 'https://gestchantier.babtech.fr', creer = process.argv.includes('--creer');
let n = 0, bad = 0; const ok = (c, what) => { n++; if (!c) bad++; console.log(`${c ? 'PASS' : 'FAIL'} ${what}`); };
(async () => {
  const { ESSAI_EMAIL, ESSAI_ENTREPRISE, fichierMdp } = await import('../../outils/compte-essai.mjs');
  if (!fs.existsSync(fichierMdp())) { console.log('ARRÊT : pas de mot de passe. Lancer d\'abord node outils/compte-essai.mjs, puis sa requête.'); process.exit(1); }
  const mdp = fs.readFileSync(fichierMdp(), 'utf8'), proxy = process.env.HTTPS_PROXY && !/localhost|127\.0\.0\.1/.test(SITE) ? { server: process.env.HTTPS_PROXY } : undefined;
  const b = await chromium.launch({ proxy }), p = await (await b.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: 'block' })).newPage();
  const errs = [], refus = []; p.on('pageerror', e => errs.push(String(e).slice(0, 200)));
  p.on('response', r => { if (r.status() >= 400 && /supabase\.co\/(rest|storage|functions)/.test(r.url())) refus.push(`${r.status()} ${r.url().split('?')[0].split('/').slice(-2).join('/')}`); });
  await p.goto(SITE, { waitUntil: 'domcontentloaded' }); await p.waitForSelector('form[data-form="login"]', { timeout: 30000 });
  const ligne = await (await p.request.get(SITE + '/sw.js')).text(), depot = fs.readFileSync(path.join(__dirname, '../../public/sw.js'), 'utf8'), v = s => (s.match(/CACHE = '([^']+)'/) || [])[1];
  console.log(`version en ligne : ${v(ligne)} ; version du dépôt : ${v(depot)}`);
  await p.fill('form[data-form="login"] [name=email]', ESSAI_EMAIL); await p.fill('form[data-form="login"] [name=password]', mdp); await p.click('form[data-form="login"] button[type=submit]');
  await p.waitForSelector('#page, form[data-form="create-company"], [data-action="refresh"]', { timeout: 30000 }).catch(() => {});
  if (await p.locator('form[data-form="create-company"]').count()) {
    if (!creer) { console.log('ARRÊT : le compte n\'a pas encore d\'entreprise (relancer avec --creer).'); await b.close(); process.exit(1); }
    await p.fill('form[data-form="create-company"] [name=name]', ESSAI_ENTREPRISE); await p.selectOption('form[data-form="create-company"] [name=trade]', { index: 1 });
    await p.click('form[data-form="create-company"] button[type=submit]'); await p.waitForSelector('#page, [data-action="refresh"]', { timeout: 30000 });
    ok(true, 'entreprise d\'essai créée');
  }
  if (!await p.locator('#page').count()) { ok(await p.locator('[data-action="refresh"]').count() > 0, 'connecté : l\'entreprise attend d\'être validée par le super-admin'); console.log(`\n${n} contrôles, ${bad} raté (tour arrêté à l'attente)`); await b.close(); process.exit(bad ? 1 : 2); }
  ok(true, 'connexion du compte d\'essai');
  await p.waitForSelector('#page svg, #page [data-home]', { timeout: 30000 }).catch(() => {}); await p.waitForLoadState('networkidle').catch(() => {});
  ok(await p.locator('#page svg').count() > 0, 'accueil : le village est dessiné');
  const pages = await p.$$eval('[data-nav] button[data-page]', bs => bs.filter(x => x.offsetParent).map(x => x.dataset.page));
  ok(pages.length >= 8 && pages.includes('accounting'), `menu du patron : ${pages.length} pages, dont la Comptabilité`);
  // une page est prête quand elle a fini de se dessiner : son contenu ne bouge plus pendant une demi-seconde, et la roue d'attente a disparu
  const pose = async () => { let last = -1, calme = 0; for (let i = 0; i < 60 && calme < 3; i++) { await p.waitForTimeout(200); const nb = await p.evaluate(() => document.querySelector('#page .spinner') ? 0 : document.querySelectorAll('#page *').length); calme = nb === last && nb > 0 ? calme + 1 : 0; last = nb; } return last; };
  for (const pg of pages) { const e0 = errs.length, r0 = refus.length; await p.click(`[data-nav] button[data-page="${pg}"]`); const nb = await pose();
    const actif = await p.evaluate(pg => document.querySelector(`[data-nav] button[data-page="${pg}"]`)?.classList.contains('text-brand-400'), pg);
    const mots = (await p.locator('#page').innerText()).trim().length;
    ok(nb >= 3 && mots > 0 && actif && errs.length === e0 && refus.length === r0, `page « ${pg} » (${nb} éléments, ${mots} caractères)` + (errs.length > e0 ? ` — erreur : ${errs.slice(e0).join(' | ')}` : '') + (refus.length > r0 ? ` — refus : ${refus.slice(r0).join(', ')}` : '')); }
  ok(!errs.length, 'aucune erreur de script pendant le tour' + (errs.length ? ' : ' + errs.join(' | ') : ''));
  console.log(`\n${n} contrôles, ${bad} raté`); await b.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERREUR', e.message.split('\n')[0]); process.exit(1); });
