// Ouvre l'appli dans un vrai navigateur, avec la fausse base de démonstration. « node suite.js 0/4 » : part 0 sur 4. V=1 : tout afficher.
const { chromium } = require('playwright'); const fs = require('fs'); const { ROOT, SITE, SHOTS } = require('./lieux.js');
const fake = fs.readFileSync(ROOT + '/promo/fake-supabase.js', 'utf8');
let k = -1; const [I, N] = (process.argv[2] || '0/1').split('/').map(Number); exports.S = () => ++k % N === I;   // part I sur N
exports.URL = SITE + '/app.html'; exports.MOB = { width: 390, height: 844 };
exports.run = async fn => { const b = await chromium.launch(), errs = []; let fails = 0, n = 0;
  const ok = (c, m) => { n++; if (!c) fails++; if (!c || process.env.V) console.log((c ? 'PASS ' : 'FAIL ') + m); };
  const open = async ({ vp = exports.MOB, theme = 'dark', role = 'admin', home = 'village', at = '2027-03-10T10:00:00', ls = {}, seed = null, ctx: extra = {}, dpr = 1, notice = false, init = null } = {}) => {   // notice : l'annonce de GestChantier de la fausse base n'a pas encore été lue
    const ctx = await b.newContext({ viewport: vp, locale: 'fr-FR', timezoneId: 'Europe/Paris', colorScheme: theme, hasTouch: vp.width < 900, isMobile: vp.width < 500, serviceWorkers: 'block', deviceScaleFactor: dpr, ...extra });
    await ctx.addInitScript(([e]) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); Object.entries(e).forEach(([k, v]) => localStorage.setItem(k, v)); } }, [{ 'gc.theme': theme, 'fake.role': role, 'gc.home': home, ...(notice ? {} : Object.fromEntries(['u-admin', 'u-chef', 'u-ouv'].map(u => ['gc.notices.' + u, '["pn-1"]']))), ...ls }]);
    if (seed) await ctx.addInitScript(`window.__seed = ${seed}`);
    if (init) await ctx.addInitScript(init);   // ex. : un téléphone qui sait recevoir des notifications
    await ctx.route(/vendor\/supabase\.js/, r => r.fulfill({ contentType: 'application/javascript', body: fake }));
    const p = await ctx.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/serviceWorker/i.test(m.text())) errs.push('console: ' + m.text()); });
    await p.clock.install({ time: new Date(at + '+01:00') }); await p.goto(exports.URL); await p.clock.runFor(1500);
    p.t = (ms = 700) => p.clock.runFor(ms); p.et = '[data-bind="etabli"]';
    p.txt = async (s = '') => (await p.locator(p.et + ' ' + s).first().innerText()).replace(/\s+/g, ' ').trim();
    p.go = async (k, ms = 800) => { await p.locator(`${p.et} [data-k="${k}"]`).first().click(); await p.t(ms); };
    p.hit = async key => { await p.evaluate(k => (document.querySelector(`.village [data-b="${k}"][role]`) || document.querySelector(`.village [data-b="${k}"]`)).dispatchEvent(new MouseEvent('click', { bubbles: true })), key); await p.t(); };
    p.shot = async n => { await p.waitForTimeout(900); await p.screenshot({ path: SHOTS + '/' + n + '.png' }); };
    p.db = f => p.evaluate(f); return p; };
  try { await fn({ b, open, ok, errs }); } catch (e) { fails++; console.log('ARRÊT ' + e.stack.split('\n').slice(0, 6).join('\n')); }
  errs.forEach(e => { fails++; console.log('ERREUR ' + e); }); console.log(`${n} contrôles, ${fails} raté(s)`); await b.close(); process.exit(fails ? 1 : 0); };
