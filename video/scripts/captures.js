// Captures de l'application (donnees de demo) pour les videos verticales.
// Prerequis : python3 -m http.server 8766 lance depuis ../public
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const OUT = path.join(__dirname, '..', 'public', 'ecrans');
const fake = fs.readFileSync(path.join(__dirname, '..', '..', 'promo', 'fake-supabase.js'), 'utf8');
(async () => {
  const b = await chromium.launch();
  const session = async role => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, locale: 'fr-FR', colorScheme: 'light' });
    await ctx.addInitScript(r => { localStorage.setItem('fake.role', r); localStorage.setItem('gc.theme', 'light'); }, role);
    await ctx.route(/vendor\/supabase\.js/, r => r.fulfill({ contentType: 'application/javascript', body: fake }));
    const p = await ctx.newPage(); await p.clock.setFixedTime(new Date('2027-03-10T10:30:00')); /* un mercredi : la semaine affichee est pleine */ await p.goto('http://localhost:8766/app.html'); await p.waitForSelector('#page > *'); await p.waitForTimeout(900); return p;
  };
  const go = async (p, page) => { await p.click(`[data-nav-mobile] [data-page="${page}"]`); await p.waitForTimeout(800); };
  const shot = (p, name) => p.screenshot({ path: path.join(OUT, name + '.png') });
  const zones = {};
  // zone(page, nom, fonction qui renvoie les elements a entourer) : boite englobante en fraction de l'ecran
  const zone = async (p, name, pick, pad = 6) => {
    const b = await p.evaluate(({ src, pad }) => {
      const els = [].concat(new Function('return (' + src + ')()')()).filter(Boolean);
      const r = els.map(e => e.getBoundingClientRect());
      const x0 = Math.min(...r.map(a => a.left)) - pad, y0 = Math.min(...r.map(a => a.top)) - pad;
      const x1 = Math.max(...r.map(a => a.right)) + pad, y1 = Math.max(...r.map(a => a.bottom)) + pad;
      return { x: x0 / innerWidth, y: y0 / innerHeight, w: (x1 - x0) / innerWidth, h: (y1 - y0) / innerHeight };
    }, { src: pick.toString(), pad });
    zones[name] = Object.fromEntries(Object.entries(b).map(([k, v]) => [k, Math.round(v * 10000) / 10000]));
  };
  const scrollTo = async (p, text) => { await p.locator(`#page >> text=${text}`).first().evaluate(el => el.scrollIntoView({ block: 'start' })); await p.evaluate(() => window.scrollBy(0, -150)); await p.waitForTimeout(400); };
  const a = await session('admin');
  await shot(a, 'patron-accueil');
  await scrollTo(a, "L'équipe aujourd'hui"); await shot(a, 'patron-equipe');
  await go(a, 'planning'); await shot(a, 'patron-planning');
  await zone(a, 'planning-lundi', () => { const s = [...document.querySelectorAll('#page select')]; const x = Math.min(...s.map(e => e.getBoundingClientRect().left)); return s.filter(e => Math.abs(e.getBoundingClientRect().left - x) < 4); }, 10);
  // trois etats du planning (2 cases vides, 1 case vide, complet) pour montrer le geste « placer quelqu'un »
  const col = `(() => { const s = [...document.querySelectorAll('#page select')]; const x = Math.min(...s.map(e => e.getBoundingClientRect().left)); return s.filter(e => Math.abs(e.getBoundingClientRect().left - x) < 4); })()`;
  await zone(a, 'planning-karim', new Function(`return ${col}[2]`), 0);
  await zone(a, 'planning-theo', new Function(`return ${col}[3]`), 0);
  const empty = idx => a.evaluate(({ col, idx }) => { const c = eval(col); idx.forEach(i => { c[i].dataset.v = c[i].value; c[i].selectedIndex = 0; }); }, { col, idx });
  await empty([3]); await shot(a, 'patron-planning-b');
  await empty([2]); await shot(a, 'patron-planning-a');
  await a.evaluate(col => eval(col).forEach(e => { if (e.dataset.v) e.value = e.dataset.v; }), col);
  await go(a, 'projects'); await shot(a, 'patron-chantiers');
  await a.locator('#page .journal').first().click(); await a.waitForTimeout(1200); await shot(a, 'patron-journal');
  await zone(a, 'journal-photo', () => document.querySelector('[data-modal] img'), 8);
  await zone(a, 'journal-note', () => [...document.querySelectorAll('[data-modal] *')].filter(e => e.children.length === 0 && e.textContent.includes('Placo posé'))[0], 10);
  await zone(a, 'journal-auteur', () => [...document.querySelectorAll('[data-modal] *')].filter(e => e.textContent.trim().startsWith('Karim Benali') && e.textContent.includes('16:15')).pop(), 8);
  await a.keyboard.press('Escape'); await a.evaluate(() => document.querySelectorAll('[data-modal]').forEach(m => m.remove()));
  await go(a, 'todos'); await shot(a, 'patron-taches');
  await go(a, 'materials'); await shot(a, 'patron-materiel');
  await go(a, 'tools'); await shot(a, 'patron-outillage');
  const o = await session('ouvrier');
  await shot(o, 'compagnon-accueil');
  await scrollTo(o, 'Ma journée'); await shot(o, 'compagnon-jour');
  await zone(o, 'jour-chantier', () => [...document.querySelectorAll('#page *')].filter(e => e.children.length === 0 && e.textContent.includes("Aujourd'hui, tu es sur"))[0].parentElement.parentElement, 4); await o.evaluate(() => window.scrollTo(0, 0));
  await go(o, 'planning'); await shot(o, 'compagnon-semaine');
  const todayRow = `[...document.querySelectorAll('#page h2')].find(h => h.textContent.includes('Ma semaine')).parentElement.querySelector('[class*="border-brand-500"]')`;
  await zone(o, 'semaine-aujourdhui', new Function('return ' + todayRow), 2);
  await zone(o, 'semaine-demain', new Function('return ' + todayRow + '.nextElementSibling'), 2);
  await go(o, 'todos'); await shot(o, 'compagnon-taches');
  fs.writeFileSync(path.join(__dirname, '..', 'src', 'zones.json'), JSON.stringify(zones, null, 1));
  await b.close(); console.log(JSON.stringify(zones));
})();
