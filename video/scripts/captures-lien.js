// La page sans compte de l'intervenant, avec la vraie fonction serveur et une vraie base d'essai.
// Lancé par scripts/captures-lien.sh (qui prépare la base et le serveur). Écrit public/ecrans/i-*.png et src/zones-lien.json
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const BASE = +process.env.BASE, API = `http://localhost:${BASE}`, SITE = `http://localhost:${BASE + 1}`, OUT = path.join(__dirname, '..', 'public', 'ecrans');
const sql = q => fetch(API + '/_sql', { method: 'POST', body: q }).then(r => r.text());
// LANGUAGE=fr_FR au lancement : les champs de date s'écrivent jour/mois/année
(async () => {
  await sql("update public.todos set title = 'Tirer les lignes de la cuisine' where title like 'Tirer les lignes%'"); await sql("update public.companies set name = 'Dupont Plâtrerie' where name = 'Dupont & Fils'"); await sql("update public.contractors set name = 'Martin Électricité' where name like 'Martin%'"); await sql("update public.projects set name = 'Rénovation Villa Martin' where name = 'Villa Martin'"); await sql("update public.projects set name = 'Cabinet médical Pasteur' where name = 'Cabinet Leroy'");
  const T = (await sql('select token from private.contractor_links')).trim().split('\n').pop().trim(), zones = {};
  const b = await chromium.launch({ args: ['--lang=fr-FR'], env: { ...process.env, LANGUAGE: 'fr_FR' } }), ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, locale: 'fr-FR', timezoneId: 'Europe/Paris', colorScheme: 'light' });
  await ctx.route(/supabase\.co\//, async r => { const q = r.request(), res = await fetch(API + new URL(q.url()).pathname, { method: q.method(), headers: { ...q.headers(), origin: SITE }, body: q.postDataBuffer() || undefined }); await r.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) }); });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); await p.goto(SITE + '/intervention.html#' + T); await p.waitForTimeout(1200);
  const shot = n => p.screenshot({ path: path.join(OUT, `i-${n}.png`) }), tap = async t => { await p.getByRole('button', { name: t, exact: true }).first().click(); await p.waitForTimeout(900); };
  const zone = async (name, loc, pad = 4) => { const r = await loc.first().boundingBox(); zones[name] = { x: (r.x - pad) / 390, y: (r.y - pad) / 844, w: (r.width + 2 * pad) / 390, h: (r.height + 2 * pad) / 844 }; };
  console.log((await p.locator('#page').innerText()).replace(/\s+/g, ' ').slice(0, 200));
  await zone('i-fini', p.getByRole('button', { name: "J'ai fini", exact: true }), 0); await zone('i-passage', p.locator('#page section, #page article, #page .iv-card').first(), 0).catch(() => {}); await shot('page');
  await tap("J'ai fini"); await zone('i-oui', p.getByRole('button', { name: "Oui, c'est fini", exact: true }), 0); await shot('demande');
  await tap("Oui, c'est fini"); await p.waitForTimeout(600); await shot('envoye');
  fs.writeFileSync(path.join(__dirname, '..', 'src', 'zones-lien.json'), JSON.stringify(zones, null, 1)); console.log(JSON.stringify(zones)); await b.close();
})();
