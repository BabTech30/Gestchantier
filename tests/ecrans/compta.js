// La Comptabilité : les tickets et factures du patron, en photo. Lui seul les voit ; il les range, les corrige, les envoie en PDF au comptable.
const L = require('./outils.js');
const JPG = { name: 'ticket.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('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', 'base64') };
const R = (id, kind, day, note, amount) => ({ id, company_id: 'c-1', kind, day, note, amount, photo_path: `c-1/${id}.jpg`, created_at: day + 'T12:00:00Z' });
const ROWS = [R('r1', 'carburant', '2027-03-09', 'Plein du Trafic', 84.3), R('r2', 'repas', '2027-03-02', '<img src=x onerror="window.__xss=1">Déjeuner client', null), R('r3', 'entretien', '2027-02-15', 'Révision du fourgon', 1240)];
const seed = (more = '') => `db => { db.receipts = ${JSON.stringify(ROWS)}; ${more} }`;
const page = p => p.locator('[data-bind="compta"]'), text = async p => (await page(p).innerText()).replace(/\s+/g, ' ').trim();
const sheet = p => p.locator('[data-modal]').last(), stext = async p => (await sheet(p).innerText()).replace(/\s+/g, ' ').trim();
const toast = p => p.evaluate(() => document.querySelector('#toast')?.innerText || '');
const fits = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('[data-modal] *, [data-bind="compta"] *')].every(e => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= -1 && r.right <= innerWidth + 1); }));
const toCompta = async p => { await p.locator('[data-action="more"]:visible').first().click(); await p.t(400); await p.locator('[data-go="accounting"]').click(); await p.t(1200); };
const rows = p => p.db(() => window.__db.receipts.map(r => ({ ...r })));
const fill = async (p, { kind, note, amount, day }) => { const f = sheet(p).locator('form[data-form="receipt"]');
  if (kind) await f.locator(`[data-kind="${kind}"]`).click(); if (note != null) await f.locator('[name="note"]').fill(note); if (amount != null) await f.locator('[name="amount"]').fill(amount); if (day) await f.locator('[name="day"]').fill(day); return f; };
const send = async (p, ms = 1500) => { await sheet(p).locator('form[data-form="receipt"] button[type=submit]').click(); await p.t(ms); if (ms > 600) { await p.waitForTimeout(450); await p.t(500); } };   // réduire la photo prend du vrai temps, que l'horloge de l'essai ne fait pas passer
L.run(async ({ open, ok }) => {
  // ---- la page : le mois, le total, la liste, le filtre ----
  if (L.S()) { const p = await open({ seed: seed() }); await toCompta(p); let t = await text(p); await p.shot('compta-page');
    ok(await p.locator('[data-bind="page-title"]:visible').first().innerText() === 'Comptabilité', 'la page s\'appelle Comptabilité');
    ok(/Mars 2027/.test(t) && /2 justificatifs/.test(t) && /84,30 €/.test(t) && /1 sans montant/.test(t), 'le mois en cours, le nombre et le total : ' + t.slice(0, 120));
    ok(t.indexOf('Plein du Trafic') > 0 && t.indexOf('Plein du Trafic') < t.indexOf('Déjeuner client') && !/Révision/.test(t), 'les justificatifs du mois, le plus récent d\'abord');
    ok(await p.evaluate(() => window.__xss === undefined) && /<img src=x/.test(t), 'une description piégée est affichée comme du texte');
    ok(await page(p).locator('[data-id] img').count() === 2, 'chaque ligne montre sa photo');
    ok(await page(p).locator('[data-do="next"]').isDisabled(), 'pas de mois dans le futur');
    await page(p).locator('[data-do="prev"]').click(); await p.t(900); t = await text(p);
    ok(/Février 2027/.test(t) && /Révision du fourgon/.test(t) && /1 240,00 €/.test(t) && !/Plein/.test(t), 'mois précédent : ' + t.slice(0, 90));
    await page(p).locator('[data-do="next"]').click(); await p.t(900);
    await page(p).locator('[data-filter="repas"]').click(); await p.t(500); t = await text(p);
    ok(/Déjeuner client/.test(t) && !/Plein du Trafic/.test(t) && /1 justificatif\b/.test(t) && await page(p).locator('[data-filter="repas"]').getAttribute('aria-pressed') === 'true', 'le filtre par type : ' + t.slice(0, 90));
    ok(await page(p).locator('[data-filter="perso"]').count() === 0, 'seuls les types présents ce mois sont proposés');
    ok(await fits(p), 'rien ne déborde à 390 px'); }
  // ---- ajouter depuis la page ----
  if (L.S()) { const p = await open({ seed: seed() }); await toCompta(p);
    await page(p).locator('[data-bind="receipt-file"]').setInputFiles(JPG); await p.t(600);
    ok(/Nouveau justificatif/.test(await stext(p)) && await sheet(p).locator('form[data-form="receipt"] img').count() === 1, 'la photo choisie s\'ouvre avec sa fiche');
    ok(await sheet(p).locator('[data-kind]').count() === 6 && await sheet(p).locator('[name="day"]').inputValue() === '2027-03-10', 'six types, la date d\'aujourd\'hui');
    await send(p, 500); ok(/Choisis le type/.test(await stext(p)) && (await rows(p)).length === 3, 'sans type : on le demande, rien n\'est écrit');
    await fill(p, { kind: 'carburant', note: 'Gazole', amount: 'abc' }); await send(p, 500);
    ok(/montant en chiffres/.test(await stext(p)) && (await rows(p)).length === 3, 'montant illisible : dit, rien n\'est écrit');
    await fill(p, { day: '2027-03-12' }); await fill(p, { amount: '56,40' }); await send(p, 500); ok(/futur/.test(await stext(p)) && (await rows(p)).length === 3, 'date dans le futur : refusée');
    await fill(p, { day: '2027-03-10' }); await send(p);
    const all = await rows(p), r = all.find(x => x.note === 'Gazole');
    ok(all.length === 4 && r && r.kind === 'carburant' && r.amount === 56.4 && r.day === '2027-03-10' && /^c-1\/[0-9a-f-]{36}\.jpg$/.test(r.photo_path) && r.company_id === 'c-1', 'rangé : type, date, montant, photo dans le dossier de l\'entreprise');
    ok((await p.evaluate(() => window.__sent || [])).join() === 'justificatifs/' + r.photo_path, 'la photo est partie dans le coffre des justificatifs, pas dans celui des chantiers');
    const t = await text(p); ok(await p.locator('[data-modal]').count() === 0 && /rangé/i.test(await toast(p)) && /3 justificatifs/.test(t) && /140,70 €/.test(t) && t.indexOf('Gazole') < t.indexOf('Plein du Trafic'), 'la page se met à jour : ' + t.slice(0, 100)); }
  // ---- ça ne passe pas : c'est dit, et réessayer ne fait pas de doublon ----
  if (L.S()) { const p = await open({ seed: seed() }); await toCompta(p);
    await page(p).locator('[data-bind="receipt-file"]').setInputFiles(JPG); await p.t(600); await fill(p, { kind: 'repas', note: 'Sandwichs' });
    await p.evaluate(() => { window.__net = 'avant'; }); await send(p);
    ok(/n'est pas rangé/.test(await stext(p)) && /connexion/.test(await stext(p)) && /Réessayer/.test(await stext(p)) && (await rows(p)).length === 3, 'pas de réseau : dit, la fiche reste ouverte');
    // la photo part, la réponse se perd ; puis la ligne s'écrit, la réponse se perd encore
    await p.evaluate(() => { window.__net = 'apres'; }); await send(p); ok(/n'est pas rangé/.test(await stext(p)), 'réponse perdue : dit aussi');
    await p.evaluate(() => { window.__net = ''; window.__fail = n => n === 'receipts:insert' ? 'apres' : null; }); await send(p);
    ok(/n'est pas rangé/.test(await stext(p)) && (await rows(p)).filter(x => x.note === 'Sandwichs').length === 1, 'la ligne est écrite mais on ne le sait pas');
    await fill(p, { note: 'Sandwichs du midi' }); await p.evaluate(() => { window.__fail = null; }); await send(p);
    const all = await rows(p); ok(all.length === 4 && all.filter(x => /Sandwichs/.test(x.note)).length === 1 && all.find(x => /Sandwichs/.test(x.note)).note === 'Sandwichs du midi', 'réessayer : un seul justificatif, avec la dernière description');
    ok((await p.evaluate(() => window.__sent || [])).length === 1 && await p.locator('[data-modal]').count() === 0, 'une seule photo envoyée, la fiche se ferme'); }
  // fermer une fiche dont la photo est partie sans que la ligne soit écrite : la photo ne reste pas dans le coffre
  if (L.S()) { const p = await open({ seed: seed() }); await toCompta(p);
    await page(p).locator('[data-bind="receipt-file"]').setInputFiles(JPG); await p.t(600); await fill(p, { kind: 'perso' });
    await p.evaluate(() => { window.__fail = n => n === 'receipts:insert' ? 'avant' : null; }); await send(p);
    ok((await p.evaluate(() => window.__sent || [])).length === 1 && (await rows(p)).length === 3, 'la photo est partie, la ligne non');
    await p.evaluate(() => { window.__fail = null; }); await sheet(p).locator('[data-action="close"]').click(); await p.t(900);
    ok((await p.evaluate(() => window.__removed || [])).length === 1, 'fiche fermée : la photo orpheline est retirée'); }
  // ---- corriger, supprimer ----
  if (L.S()) { const p = await open({ seed: seed() }); await toCompta(p);
    await page(p).locator('[data-id="r1"]').click(); await p.t(600); const f = sheet(p).locator('form[data-form="receipt"]');
    ok(/^Justificatif/.test(await stext(p)) && await f.locator('[data-kind="carburant"]').getAttribute('aria-pressed') === 'true' && await f.locator('[name="amount"]').inputValue() === '84,30' && await f.locator('[name="note"]').inputValue() === 'Plein du Trafic' && await f.locator('[name="day"]').inputValue() === '2027-03-09', 'la fiche reprend ce qui est noté');
    await fill(p, { kind: 'achat', amount: '90', note: 'Bidon AdBlue' }); await send(p);
    let r = (await rows(p)).find(x => x.id === 'r1'); ok(r.kind === 'achat' && r.amount === 90 && r.note === 'Bidon AdBlue' && r.photo_path === 'c-1/r1.jpg' && /Bidon AdBlue/.test(await text(p)) && /Achat ponctuel/.test(await text(p)), 'corrigé, et la liste le montre');
    await page(p).locator('[data-id="r1"]').click(); await p.t(600); await sheet(p).locator('[data-do="delete"]').click(); await p.t(300);
    ok(/Supprimer ce justificatif/.test(await stext(p)) && (await rows(p)).length === 3, 'supprimer demande confirmation');
    await sheet(p).locator('[data-do="keep"]').click(); await p.t(300); ok((await rows(p)).length === 3 && await sheet(p).locator('[data-do="delete"]').count() === 1, '« Garder » : rien ne bouge');
    await sheet(p).locator('[data-do="delete"]').click(); await p.t(300); await sheet(p).locator('[data-do="delete-yes"]').click(); await p.t(1500);
    ok((await rows(p)).length === 2 && !(await rows(p)).some(x => x.id === 'r1') && (await p.evaluate(() => window.__removed || [])).join() === 'justificatifs/c-1/r1.jpg' && !/Bidon/.test(await text(p)), 'supprimé : la ligne et sa photo'); }
  // ---- le bouton photo du bas : chantier ou comptabilité ----
  if (L.S()) { const p = await open({ seed: seed() }); const notes = await p.db(() => window.__db.project_notes.length);
    await p.locator('[data-bind="quick-photo"]').setInputFiles(JPG); await p.t(900);
    ok(await sheet(p).locator('[data-dest]').count() === 2 && await sheet(p).locator('[data-dest="site"]').getAttribute('aria-pressed') === 'true' && await sheet(p).locator('form[data-form="quick-photo"]').isVisible() && !(await sheet(p).locator('form[data-form="receipt"]').isVisible()), 'patron : « Chantier » ou « Comptabilité », chantier d\'office');
    await sheet(p).locator('[data-dest="compta"]').click(); await p.t(300); await p.shot('compta-photo');
    ok(await sheet(p).locator('form[data-form="receipt"]').isVisible() && !(await sheet(p).locator('form[data-form="quick-photo"]').isVisible()), 'comptabilité : la fiche du justificatif remplace celle du chantier');
    ok(await fits(p), 'la fiche tient dans l\'écran');
    await fill(p, { kind: 'repas', note: 'Café client', amount: '4,20' }); await send(p);
    const all = await rows(p); ok(all.length === 4 && all.some(x => x.note === 'Café client' && x.kind === 'repas' && x.amount === 4.2) && await p.db(() => window.__db.project_notes.length) === notes, 'rangé en comptabilité, rien dans le journal du chantier');
    ok(/comptabilité/i.test(await toast(p)) && await p.locator('[data-modal]').count() === 0, 'c\'est dit : ' + await toast(p));
    await p.locator('[data-bind="quick-photo"]').setInputFiles(JPG); await p.t(900); await sheet(p).locator('form[data-form="quick-photo"] button[type=submit]').click();
    for (let i = 0; i < 30 && await p.db(() => window.__db.project_notes.length) === notes; i++) { await p.t(300); await p.waitForTimeout(150); }   // la photo est réduite en temps réel : plus long sur une machine chargée
    ok(await p.db(() => window.__db.project_notes.length) === notes + 1 && (await rows(p)).length === 4, 'et côté chantier, la photo va toujours au journal'); }
  if (L.S()) { const p = await open({ seed: seed('db.projects.length = 0;') }); await p.locator('[data-bind="quick-photo"]').setInputFiles(JPG); await p.t(900);
    ok(await sheet(p).locator('form[data-form="receipt"]').isVisible() && await sheet(p).locator('[data-dest]').count() === 0, 'patron sans chantier : la photo va droit à la comptabilité'); }
  // ---- personne d'autre que le patron ----
  for (const role of ['chef', 'ouvrier']) if (L.S()) { const p = await open({ role, seed: seed() });
    ok(await p.locator('.village [data-b="accounting"]').count() === 0 && /0 0 390 590/.test(await p.locator('.village svg').getAttribute('viewBox')), role + ' : pas de bâtiment, le village ne change pas');
    await p.locator('[data-action="more"]:visible').first().click(); await p.t(400); ok(await p.locator('[data-go="accounting"]').count() === 0 && !/Comptabilité/.test(await stext(p)), role + ' : rien dans le menu');
    await sheet(p).locator('[data-action="close"]').click(); await p.t(300);
    await p.locator('[data-bind="quick-photo"]').setInputFiles(JPG); await p.t(900); ok(await sheet(p).locator('[data-dest]').count() === 0 && await sheet(p).locator('form[data-form="receipt"]').count() === 0 && await sheet(p).locator('form[data-form="quick-photo"]').isVisible(), role + ' : la photo ne va qu\'au chantier');
    ok(!(await p.evaluate(() => window.__calls || [])).some(c => /receipts|storage:envoi/.test(c)) && !(await p.evaluate(() => window.__refus)), role + ' : l\'appli ne demande jamais les justificatifs'); }
  if (L.S()) { const p = await open({ role: 'chef', vp: { width: 1280, height: 800 }, seed: seed() }); ok(await p.locator('.nav-btn[data-page="accounting"]').count() === 0, 'chef, ordinateur : pas dans le menu');
    const q = await open({ vp: { width: 1280, height: 800 }, seed: seed() }); await q.locator('.nav-btn[data-page="accounting"]').click(); await q.t(1200);
    ok(/Mars 2027/.test(await text(q)) && /Plein du Trafic/.test(await text(q)), 'patron, ordinateur : le menu ouvre la Comptabilité'); await q.shot('compta-ordi'); }
  // ---- le bâtiment du village ----
  if (L.S()) { const p = await open({ seed: seed() }); await p.shot('compta-village');
    ok(await p.locator('.village [data-b="accounting"][role="button"]').count() === 1 && /0 0 390 654/.test(await p.locator('.village svg').getAttribute('viewBox')), 'patron : le bâtiment est là, et le village a une rangée de plus');
    ok(await p.evaluate(() => { const box = k => [...document.querySelectorAll('.village [data-pill]')].filter(g => g.dataset.b === k).map(g => g.getBoundingClientRect()); const all = ['accounting', 'rewards', 'todos', 'planning', 'messages', 'projects', 'materials', 'tools', 'team', 'delivered']; return box('accounting').length && ['accounting', 'rewards'].every(x => box(x).every(a => all.filter(k => k !== x).every(k => box(k).every(b => a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1)))); }), 'son étiquette et celle des Trophées ne touchent aucune autre');
    ok(await p.evaluate(() => { const r = k => document.querySelector(`.village [data-b="${k}"][role]`).getBoundingClientRect(); return r('accounting').bottom < r('planning').top + 12 && r('rewards').top > r('tools').bottom; }) && /^Trophées$/.test(await p.locator('.village [data-pill][data-b="rewards"] [data-t]').textContent()), 'la Comptabilité est tout en haut, les Trophées près des chantiers livrés, nom entier');
    ok(await p.evaluate(() => { const v = document.querySelector('.village svg').getBoundingClientRect(), s = document.querySelector('.village [data-street]').getBoundingClientRect(), a = document.querySelector('.village [data-b="rewards"] .v-hit').getBoundingClientRect(); return s.bottom <= v.bottom + 1 && a.bottom <= s.top + 12; }), 'la rue des chantiers livrés reste entière, sous le bâtiment');
    await p.hit('accounting'); const t = await p.txt(); ok(/Comptabilité/.test(t) && /Toi seul/.test(t), 'toucher le bâtiment : ' + t.slice(0, 110));
    await p.go('enter'); await p.t(900); ok(/Mars 2027/.test(await text(p)), 'puis la page s\'ouvre'); }
  // ---- envoyer au comptable ----
  const share = `Object.defineProperty(navigator, 'canShare', { value: d => !!(d && d.files && d.files.length), configurable: true }); Object.defineProperty(navigator, 'share', { value: async d => { window.__shared = { name: d.files[0].name, type: d.files[0].type, size: d.files[0].size, title: d.title }; }, configurable: true });`;
  const pdf = p => p.evaluate(async () => { const a = document.querySelector('[data-modal] a[download]'); if (!a) return null; const b = new Uint8Array(await (await fetch(a.href)).arrayBuffer()), s = new TextDecoder('latin1').decode(b);
    return { name: a.download, head: s.slice(0, 8), pages: (s.match(/\/Type \/Page\b/g) || []).length, imgs: (s.match(/\/Subtype \/Image/g) || []).length, lost: (s.match(/Photo illisible/g) || []).length, n1: Number((s.match(/\(N\xb0 (\d+) /) || [])[1]), part: (s.match(/partie \d+ sur \d+/) || [''])[0], who: /Dupont|Martin|SARL|Entreprise|B.timent|[A-Z]/.test(s), size: b.length, end: s.trimEnd().endsWith('%%EOF') }; });
  if (L.S()) { const p = await open({ seed: seed(), init: share }); await toCompta(p); await page(p).locator('[data-do="send"]').click(); await p.t(900); let t = await stext(p); await p.shot('compta-periodes');
    ok(/Envoyer au comptable/.test(t) && /Mars 2027\s*2 justificatifs/.test(t) && /Février 2027\s*1 justificatif\b/.test(t) && /1er trimestre 2027.*?3 justificatifs/.test(t) && /Année 2027\s*3 justificatifs/.test(t), 'les périodes, avec leur nombre : ' + t.slice(0, 200));
    ok(await sheet(p).locator('[data-period="2026"]').isDisabled() && /Année 2026\s*aucun/.test(t), 'une période vide ne se choisit pas');
    await sheet(p).locator('[data-period="2027-03"]').click(); await p.t(2500); await p.waitForTimeout(600); await p.t(500); t = await stext(p); await p.shot('compta-pdf');
    const d = await pdf(p); ok(/PDF prêt/.test(t) && /2 justificatifs/.test(t) && d && d.name === 'justificatifs-2027-03.pdf' && d.head === '%PDF-1.4' && d.end, 'le PDF est prêt, à télécharger : ' + t.slice(0, 110));
    ok(d && d.pages === 3 && d.imgs === 2 && d.lost === 0, 'un résumé puis une page par justificatif, photos comprises : ' + JSON.stringify(d));
    await sheet(p).locator('[data-do="share"]').click(); await p.t(500); const s = await p.evaluate(() => window.__shared);
    ok(s && s.name === 'justificatifs-2027-03.pdf' && s.type === 'application/pdf' && s.size === d.size, 'partager : le PDF est remis au téléphone (e-mail, messagerie) : ' + JSON.stringify(s));
    ok(await fits(p), 'la fiche tient dans l\'écran');
    await sheet(p).locator('[data-do="again"]').click(); await p.t(400); await sheet(p).locator('[data-period="2027-T1"]').click(); await p.t(2500); await p.waitForTimeout(600); await p.t(500);
    const q = await pdf(p); ok(q && q.name === 'justificatifs-2027-T1.pdf' && q.pages === 4 && q.imgs === 3, 'autre période : le trimestre, trois justificatifs'); }
  // sans partage (ordinateur) : le téléchargement seul ; une photo illisible est dite
  if (L.S()) { const p = await open({ seed: seed() }); await toCompta(p); await page(p).locator('[data-do="send"]').click(); await p.t(900);
    await p.evaluate(() => { window.__ko = ['storage:lire']; }); await sheet(p).locator('[data-period="2027-03"]').click(); await p.t(2500); await p.waitForTimeout(400); await p.t(500);
    const t = await stext(p), d = await pdf(p); ok(/2 photos n'ont pas pu être jointes/.test(t) && await sheet(p).locator('[data-do="retry"]').count() === 1 && d && d.lost === 2 && d.imgs === 0, 'photos illisibles : dit, avec « Réessayer » : ' + t.slice(0, 120));
    ok(await sheet(p).locator('[data-do="share"]').count() === 0 && await sheet(p).locator('a[download]').count() === 1, 'sans partage possible : le téléchargement seul');
    await p.evaluate(() => { window.__ko = []; }); await sheet(p).locator('[data-do="retry"]').click(); await p.t(2500); await p.waitForTimeout(400); await p.t(500);
    const e = await pdf(p); ok(e && e.imgs === 2 && e.lost === 0 && !/pas pu être jointes/.test(await stext(p)), 'réessayer : les photos y sont'); }
  // ---- la base ne répond pas ----
  if (L.S()) { const p = await open({ seed: seed('window.__ko = ["receipts"];') }); await toCompta(p); let t = await text(p);
    ok(/pas pu lire tes justificatifs/.test(t) && !/Aucun justificatif/.test(t), 'lecture impossible : dit, sans faire croire que c\'est vide : ' + t.slice(0, 90));
    await p.evaluate(() => { window.__ko = []; }); await page(p).locator('[data-do="reload"]').click(); await p.t(1200); ok(/Plein du Trafic/.test(await text(p)), '« Réessayer » relit');
    await p.evaluate(() => { window.__ko = ['receipts']; }); await page(p).locator('[data-do="send"]').click(); await p.t(900); ok(/pas pu lire tes justificatifs/.test(await stext(p)), 'envoyer au comptable sans lecture : dit'); }
  // ---- rien encore, petit écran, thème clair ----
  if (L.S()) { const p = await open({ vp: { width: 320, height: 640 }, theme: 'light' }); await toCompta(p); const t = await text(p); await p.shot('compta-vide-320');
    ok(/Aucun justificatif en mars 2027/.test(t) && /Ajouter un justificatif/.test(t) && await fits(p), 'rien encore : on explique quoi faire, à 320 px : ' + t.slice(0, 100));
    await page(p).locator('[data-bind="receipt-file"]').setInputFiles(JPG); await p.t(600); ok(await fits(p), 'la fiche tient à 320 px'); }
  // ---- pannes plus rares, vues à la relecture ----
  const wait = async p => { await p.t(900); await p.waitForTimeout(450); await p.t(900); };
  // fermer la fiche pendant que la ligne s'écrit : la photo n'est pas retirée, et le justificatif est bien là
  if (L.S()) { const p = await open({ seed: seed() }); await toCompta(p);
    await page(p).locator('[data-bind="receipt-file"]').setInputFiles(JPG); await p.t(600); await fill(p, { kind: 'perso', note: 'Fermé trop tôt' });
    await p.evaluate(() => { window.__before = async n => { if (n === 'receipts:insert') await new Promise(r => { window.__go = r; }); }; });
    await sheet(p).locator('form[data-form="receipt"] button[type=submit]').click(); await wait(p);
    await sheet(p).locator('[data-action="close"]').click(); await wait(p);
    await p.evaluate(() => { window.__before = null; window.__go(); }); await wait(p);
    const all = await rows(p); ok(all.some(x => x.note === 'Fermé trop tôt') && !(await p.evaluate(() => window.__removed || [])).length, 'fiche fermée pendant l\'écriture : la ligne garde sa photo');
    ok(/rangé/i.test(await toast(p)) && /Fermé trop tôt/.test(await text(p)), 'et c\'est dit, la liste le montre : ' + await toast(p)); }
  // fermer la fiche pendant l'envoi, et l'envoi échoue : c'est dit, rien ne traîne
  if (L.S()) { const p = await open({ seed: seed() }); await toCompta(p);
    await page(p).locator('[data-bind="receipt-file"]').setInputFiles(JPG); await p.t(600); await fill(p, { kind: 'perso', note: 'Perdu' });
    await p.evaluate(() => { window.__before = async n => { if (n === 'receipts:insert') await new Promise(r => { window.__go = r; }); }; window.__fail = n => n === 'receipts:insert' ? 'avant' : null; });
    await sheet(p).locator('form[data-form="receipt"] button[type=submit]').click(); await wait(p);
    await sheet(p).locator('[data-action="close"]').click(); await wait(p);
    await p.evaluate(() => { window.__before = null; window.__go(); }); await wait(p);
    ok((await rows(p)).length === 3 && (await p.evaluate(() => window.__removed || [])).length === 1 && /n'a pas été rangé/.test(await toast(p)), 'fiche fermée, envoi raté : dit, et la photo est retirée : ' + await toast(p)); }
  // la ligne est écrite, la réponse se perd, on ferme : l'appli le découvre et le dit (sinon on reprend le ticket en photo : doublon)
  if (L.S()) { const p = await open({ seed: seed() }); await toCompta(p);
    await page(p).locator('[data-bind="receipt-file"]').setInputFiles(JPG); await p.t(600); await fill(p, { kind: 'repas', note: 'Déjà rangé' });
    await p.evaluate(() => { window.__fail = n => n === 'receipts:insert' ? 'apres' : null; }); await send(p);
    ok(/n'est pas rangé/.test(await stext(p)), 'réponse perdue : la fiche dit que ce n\'est pas rangé');
    await p.evaluate(() => { window.__fail = null; }); await sheet(p).locator('[data-action="close"]').click(); await wait(p);
    ok(/rangé/i.test(await toast(p)) && !/pas/.test(await toast(p)) && /Déjà rangé/.test(await text(p)) && !(await p.evaluate(() => window.__removed || [])).length, 'à la fermeture : « il était rangé », la liste le montre, la photo reste : ' + await toast(p)); }
  // bouton photo : un essai raté en comptabilité, puis la photo part au chantier : rien ne reste dans le coffre
  if (L.S()) { const p = await open({ seed: seed() }); await p.locator('[data-bind="quick-photo"]').setInputFiles(JPG); await p.t(900);
    await sheet(p).locator('[data-dest="compta"]').click(); await p.t(300); await fill(p, { kind: 'achat' });
    await p.evaluate(() => { window.__fail = n => n === 'receipts:insert' ? 'avant' : null; }); await send(p);
    ok((await p.evaluate(() => window.__sent || [])).length === 1 && /n'est pas rangé/.test(await stext(p)), 'la photo est dans le coffre, la ligne non');
    await p.evaluate(() => { window.__fail = null; }); await sheet(p).locator('[data-dest="site"]').click(); await p.t(300);
    await sheet(p).locator('form[data-form="quick-photo"] button[type=submit]').click(); await wait(p); await wait(p);
    ok((await p.evaluate(() => window.__removed || [])).length === 1 && (await rows(p)).length === 3, 'partie au chantier : la photo du coffre est retirée'); }
  // supprimer : la photo ne s'efface pas, ou la réponse se perd
  if (L.S()) { const p = await open({ seed: seed() }); await toCompta(p);
    await page(p).locator('[data-id="r1"]').click(); await p.t(600); await sheet(p).locator('[data-do="delete"]').click(); await p.t(300);
    await p.evaluate(() => { window.__ko = ['storage:effacer']; }); await sheet(p).locator('[data-do="delete-yes"]').click(); await wait(p);
    ok(!(await rows(p)).some(x => x.id === 'r1') && /photo n'est pas encore effacée/.test(await toast(p)) && !/Plein du Trafic/.test(await text(p)), 'photo pas effacée : dit, avec de quoi réessayer : ' + await toast(p));
    await p.evaluate(() => { window.__ko = []; }); await p.locator('#toast button').click(); await wait(p);
    ok((await p.evaluate(() => window.__removed || [])).join() === 'justificatifs/c-1/r1.jpg' && /supprimé/i.test(await toast(p)), '« Réessayer » : la photo part');
    await page(p).locator('[data-id="r2"]').click(); await p.t(600); await sheet(p).locator('[data-do="delete"]').click(); await p.t(300);
    await p.evaluate(() => { window.__fail = n => n === 'receipts:delete' ? 'apres' : null; }); await sheet(p).locator('[data-do="delete-yes"]').click(); await wait(p);
    ok(/pas supprimé/.test(await stext(p)) && !(await rows(p)).some(x => x.id === 'r2'), 'réponse perdue : la fiche croit que ce n\'est pas supprimé');
    await p.evaluate(() => { window.__fail = null; }); await sheet(p).locator('[data-action="close"]').click(); await wait(p);
    ok(!/Déjeuner client/.test(await text(p)) && (await p.evaluate(() => window.__removed || [])).includes('justificatifs/c-1/r2.jpg'), 'à la fermeture : la liste est à jour et la photo est effacée'); }
  // corriger un justificatif supprimé entre-temps ; une description dictée trop longue
  if (L.S()) { const p = await open({ seed: seed() }); await toCompta(p);
    await page(p).locator('[data-id="r1"]').click(); await p.t(600); await p.evaluate(() => { document.querySelector('[data-modal] [name="note"]').value = 'x'.repeat(501); }); await send(p, 500);   // comme la dictée : écrit sans passer par la limite de la case
    ok(/trop longue/.test(await stext(p)) && (await rows(p)).find(x => x.id === 'r1').note === 'Plein du Trafic', 'description de plus de 500 caractères : dit clairement, rien n\'est écrit');
    await fill(p, { note: 'Corrigé' }); await p.db(() => { const t = window.__db.receipts; t.splice(t.findIndex(x => x.id === 'r1'), 1); }); await send(p);
    ok(/n'existe plus/.test(await stext(p)) && !/corrigé/i.test(await toast(p)), 'supprimé entre-temps : on ne dit pas « corrigé » : ' + (await stext(p)).slice(-90)); }
  // un mois très chargé : plusieurs PDF plutôt qu'une impasse
  if (L.S()) { const many = [...Array(130)].map((_, i) => R('m' + i, i % 2 ? 'repas' : 'carburant', '2027-03-' + String(1 + (i % 9)).padStart(2, '0'), 'Ticket ' + i, 10));
    const p = await open({ seed: `db => { db.receipts = ${JSON.stringify(many)}; }` }); await toCompta(p); await page(p).locator('[data-do="send"]').click(); await p.t(900);
    await sheet(p).locator('[data-period="2027-03"]').click(); await p.t(600); const t = await stext(p);
    ok(/130 justificatifs/.test(t) && /2 PDF/.test(t) && await sheet(p).locator('[data-part]').count() === 2, 'plus de 120 justificatifs dans le mois : deux PDF proposés : ' + t.slice(0, 140));
    await sheet(p).locator('[data-part="1"]').click(); await p.t(500); await sheet(p).locator('a[download]').waitFor({ timeout: 30000 });
    const d = await pdf(p); ok(d && d.name === 'justificatifs-2027-03-2sur2.pdf' && d.imgs === 65 && d.n1 === 66 && d.part === 'partie 2 sur 2', 'le second PDF : 65 justificatifs, numérotés à la suite : ' + JSON.stringify(d));
    await sheet(p).locator('[data-do="parts"]').click(); await p.t(400); ok(await sheet(p).locator('[data-part]').count() === 2, 'retour aux autres PDF'); }
});
