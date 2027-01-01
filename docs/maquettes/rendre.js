// Transforme maquettes.html en images (une par maquette). Usage : node rendre.js
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 2400 }, deviceScaleFactor: 2 });
  await p.goto('file://' + path.join(__dirname, 'maquettes.html'));
  const noms = { m1: '1-navigation', m2: '2-recompenses', m3: '3-super-admin', m4: '4-rappels' };
  for (const [id, nom] of Object.entries(noms)) await p.locator('#' + id).screenshot({ path: path.join(__dirname, nom + '.png') });
  await b.close(); console.log('ok');
})();
