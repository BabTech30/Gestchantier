// Raccourcis pour les fiches de l'établi : q.page('planning'), q.go('act:…'), q.has(ok, 'texte attendu', 'nom du contrôle')
const L = require('./outils.js'); exports.run = L.run; exports.S = L.S; exports.MOB = L.MOB;
exports.kit = (p, et = '.etabli') => { const q = {
  T: async () => (await p.locator(et).last().innerText()).replace(/\s+/g, ' '),
  K: () => p.evaluate(e => [...[...document.querySelectorAll(e)].pop().querySelectorAll('[data-k]')].map(x => x.dataset.k).join(' '), et),
  go: async k => { await p.locator(et).last().locator(`[data-k="${k}"]`).first().click(); await p.t(900); },
  main: async () => { await p.locator(et).last().locator('.et-main').click(); await p.t(1500); },
  btn: async t => { await p.locator(et).last().getByRole('button', { name: t, exact: true }).first().click(); await p.t(1200); },
  page: async n => { await p.evaluate(x => [...document.querySelectorAll(`[data-page="${x}"]`)].find(y => y.offsetParent || true).click(), n); await p.t(1500); },
  days: id => p.evaluate(i => window.__db ? window.__db.assignments.filter(a => a.passage_id === i).map(a => a.day.slice(5) + a.slot[0]).sort().join(' ') : 'nodb', id),
  has: async (ok, s, m) => { const t = await q.T(); ok(t.includes(s), m + (t.includes(s) ? '' : ` << ${s} >> dans : ${t.slice(0, 700)}`)); },
  not: async (ok, s, m) => { const t = await q.T(); ok(!t.includes(s), m + (t.includes(s) ? ` (trouvé ${s})` : '')); } }; return q; };
