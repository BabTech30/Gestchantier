// Captures d'ecran de l'application (donnees de demo) pour la video promo.
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path');
const OUT = path.join(__dirname, 'out'); const fake = fs.readFileSync(path.join(__dirname, 'fake-supabase.js'), 'utf8');
const URL = 'http://localhost:8766/app.html';
(async () => {
  const b = await chromium.launch();
  const session = async (role, viewport, dsf) => {
    const ctx = await b.newContext({ viewport, deviceScaleFactor: dsf, locale: 'fr-FR' });
    await ctx.addInitScript(r => localStorage.setItem('fake.role', r), role);
    await ctx.route(/esm\.sh/, r => r.fulfill({ contentType: 'application/javascript', body: fake }));
    const p = await ctx.newPage(); await p.goto(URL); await p.waitForSelector('#page > *'); await p.waitForTimeout(900);
    return p;
  };
  const go = async (p, page, mobile) => { await p.click(`${mobile ? '[data-nav-mobile]' : 'aside'} [data-page="${page}"]`); await p.waitForTimeout(600); };
  const shot = (p, name) => p.screenshot({ path: path.join(OUT, name + '.png') });
  const desk = { width: 1100, height: 707 };
  const clip = { x: 256, y: 96, width: 844, height: 505 };   // zone des fiches chantier (scene "roles")
  await Promise.all([
    (async () => { const p = await session('admin', desk, 2);
      await shot(p, 'dashboard');
      for (const x of ['projects', 'todos', 'materials', 'tools', 'messages']) { await go(p, x); await shot(p, x); }
      await go(p, 'projects'); await p.screenshot({ path: path.join(OUT, 'crop-patron.png'), clip });
      const bb = await p.locator('#page >> text=Budget HT').first().boundingBox();
      console.log('budget', JSON.stringify({ x: Math.round(bb.x - clip.x), y: Math.round(bb.y - clip.y), w: Math.round(bb.width), h: Math.round(bb.height) }));
      await p.click('#page .journal'); await p.waitForTimeout(700); await shot(p, 'journal');
      await p.click('[data-modal] [data-action="close"]'); await p.click('[data-action="new-project"]');
      await p.fill('[data-form="project"] [name=name]', 'Test accents'); await p.click('[data-form="project"] button[type=submit]'); await p.waitForTimeout(800);
      console.log('creation chantier:', (await p.textContent('#page')).includes('Test accents') ? 'OK' : 'ECHEC');
    })(),
    (async () => { const p = await session('ouvrier', desk, 2); await go(p, 'projects'); await p.screenshot({ path: path.join(OUT, 'crop-compagnon.png'), clip }); })(),
    (async () => { const p = await session('ouvrier', { width: 390, height: 800 }, 3);
      await shot(p, 'm-dashboard'); await go(p, 'todos', true);
      await p.selectOption('[data-filter="who"]', 'me'); await p.waitForTimeout(300); await shot(p, 'm-todos');
      await p.click('#page .check'); await p.waitForTimeout(500); await shot(p, 'm-todos-done');
      await p.waitForTimeout(3600); await go(p, 'projects', true); await p.click('#page .journal'); await p.waitForTimeout(700); await shot(p, 'm-journal');
    })(),
  ]);
  await b.close(); console.log(fs.readdirSync(OUT).join(' '));
})();
