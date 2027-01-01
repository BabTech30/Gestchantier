const { run, S, kit } = require('./kit.js');
run(async ({ open, ok }) => { const ls = { 'fake.passages': '1' }, start = async (o = {}) => { const p = await open({ ls, ...o }); const q = kit(p); await q.page('planning'); return [p, q]; };
  const all = (p, test) => p.evaluate(t => window.__db.assignments.filter(new Function('a', 'return ' + t)).map(a => a.day.slice(5) + a.slot[0] + ':' + a.project_id).sort().join(' '), test);
  if (S()) { const [p, q] = await start(); // conflit journee/journee : une personne un jour
    await q.go('place'); await q.go('p:u:u-ouv2'); await q.go('to:p-1');
    await q.has(ok, 'Théo est déjà à Bureaux Agence Sud aujourd\'hui', '1 conflit dit'); await q.has(ok, 'Déplacer Théo ici', '1 bouton déplacer'); await q.has(ok, 'Matin là-bas, après-midi ici', '1 bouton partager');
    const before = await all(p, "a.user_id==='u-ouv2'"); await q.btn('Matin là-bas, après-midi ici');
    ok((await all(p, "a.user_id==='u-ouv2' && a.day==='2027-03-10'")) === '03-10a:p-1 03-10m:p-2', '1 partagé : ' + await all(p, "a.user_id==='u-ouv2' && a.day==='2027-03-10'"));
    await q.go('undo'); ok((await all(p, "a.user_id==='u-ouv2'")) === before, '1 annuler rend tout : ' + before + ' / ' + await all(p, "a.user_id==='u-ouv2'")); }
  if (S()) { const [p, q] = await start(); // deplacer
    await q.go('place'); await q.go('p:u:u-ouv2'); await q.go('to:p-1'); const before = await all(p, "a.user_id==='u-ouv2'"); await q.main();
    ok((await all(p, "a.user_id==='u-ouv2' && a.day==='2027-03-10'")) === '03-10j:p-1', '2 déplacé'); await q.has(ok, 'Théo : Rénovation Villa Martin, aujourd\'hui.', '2 barre'); await q.go('undo'); ok((await all(p, "a.user_id==='u-ouv2'")) === before, '2 annulé'); }
  if (S()) { const [p, q] = await start(); // plusieurs jours, plusieurs personnes
    await q.go('place'); await q.go('many'); await q.go('p:u:u-ouv2'); await q.go('p:u:u-chef'); await q.main(); await q.go('to:p-3'); await q.go('mon-fri');
    console.log('3', (await q.T()).slice(0, 900)); const n0 = await all(p, "1"); await q.main(); console.log('3b', (await q.T()).slice(0, 160)); await q.go('undo'); ok((await all(p, '1')) === n0, '3 annulé'); }
  if (S()) { const [p, q] = await start(); // intervenant avec taches, nouvelle tache, plusieurs jours
    await q.go('place'); await q.go('p:c:ct-3'); await q.go('to:p-1'); await q.go('d:2027-03-10'); await q.go('d:2027-03-11'); await q.go('d:2027-03-12'); await q.go('tasks'); console.log('4', await q.K());
    await p.locator('[data-f="text"]').fill('Poser le lavabo'); await p.keyboard.press('Enter'); await p.t(500); await q.has(ok, 'Poser le lavabo', '4 tâche écrite');
    await q.main(); const t = await p.db(() => window.__db.todos.filter(x => x.title === 'Poser le lavabo').map(x => [x.project_id, x.step_id, x.due_date, x.passage_id && window.__db.passages.find(y => y.id === x.passage_id).contractor_id])); console.log('4', JSON.stringify(t));
    ok(t.length === 1 && t[0][3] === 'ct-3' && t[0][2] === '2027-03-12', '4 tâche liée, date = dernier jour'); ok(await p.db(() => window.__db.project_contractors.some(l => l.project_id === 'p-1' && l.contractor_id === 'ct-3')), '4 ligne de prix créée');
    await q.go('undo'); ok(!await p.db(() => window.__db.todos.some(x => x.title === 'Poser le lavabo')), '4 annulé'); }
  if (S()) { const [p, q] = await start(); // c'est fini -> a payer
    await q.go('act:pa-e2'); await q.has(ok, "C'est fini ?", '5 question'); await q.go('ok'); await q.has(ok, 'Tout est fini pour Sanchez Plomberie', '5 dernière question'); await q.main();
    ok(await p.db(() => window.__db.project_contractors.find(l => l.id === 'pc-3').status) === 'termine', '5 à payer'); ok(await p.db(() => window.__db.passages.find(l => l.id === 'pa-e2').state) === 'verifie', '5 vérifié'); console.log('5', (await q.T()).slice(0, 200));
    await q.go('undo'); ok(await p.db(() => window.__db.project_contractors.find(l => l.id === 'pc-3').status + window.__db.passages.find(l => l.id === 'pa-e2').state) === 'prevufini', '5 tout annulé : ' + await p.db(() => window.__db.project_contractors.find(l => l.id === 'pc-3').status + window.__db.passages.find(l => l.id === 'pa-e2').state)); }
  if (S()) { const [p, q] = await start(); // il en reste
    await q.go('act:pa-e2'); await q.btn('Il en reste'); await q.has(ok, "Qu'est-ce qui reste", '6 étape 1'); await q.go('l:tp-3'); await q.main(); await q.has(ok, 'revient', '6 étape 2'); ok(!await p.db(() => window.__db.todos.find(x => x.id === 'tp-3').done), '6 tâche rouverte');
    await q.go('d:2027-03-12'); await q.main(); ok((await q.days('pa-e2')) === '03-08j 03-09j 03-12j', '6 jour ajouté ' + await q.days('pa-e2')); ok(await p.db(() => window.__db.passages.find(l => l.id === 'pa-e2').state) === 'prevu', '6 prévu'); console.log('6', (await q.T()).slice(0, 250)); }
  if (S()) { const [p, q] = await start(); // pas venu, ne sait pas
    await q.go('act:pa-e2'); await q.btn('Pas venu'); console.log('7', (await q.T()).slice(0, 500)); await q.btn('Je ne sais pas encore'); ok((await q.days('pa-e2')) === '03-08j', '7 jour non venu retiré ' + await q.days('pa-e2')); console.log('7', (await q.T()).slice(0, 1200)); }
  if (S()) { const [p, q] = await start(); // passage : changer les jours, decaler, remplacer, absent
    await q.go('pass:pa-k1'); const d0 = await q.days('pa-k1'); await q.go('d:2027-03-12'); await q.has(ok, 'Enregistrer', '8 bouton'); await q.main(); ok((await q.days('pa-k1')) === d0 + ' 03-12j', '8 jour ajouté ' + await q.days('pa-k1')); await q.go('undo'); ok((await q.days('pa-k1')) === d0, '8 annulé');
    await q.go('pass:pa-k1'); await q.go('slide'); await q.go('d:2027-03-11'); console.log('8', (await q.T()).slice(0, 500)); await q.main(); console.log('8', await q.days('pa-k1')); await q.go('undo'); ok((await q.days('pa-k1')) === d0, '8 décalage annulé'); }
  if (S()) { const [p, q] = await start(); await q.go('pass:pa-k1'); await q.go('swap'); console.log('9', (await q.T()).slice(0, 400), await q.K()); await q.go('back'); await q.go('absent'); ok((await all(p, "a.user_id==='u-ouv' && a.day==='2027-03-10'")) === '', '9 absent des deux chantiers'); console.log('9', (await q.T())); await q.go('undo'); ok((await all(p, "a.user_id==='u-ouv' && a.day==='2027-03-10'")) === '03-10a:p-2 03-10m:p-1', '9 annulé'); }
  if (S()) { const [p, q] = await start(); await q.go('mode:semaine'); console.log('10', await q.T()); const n0 = await all(p, '1'); await q.go('w>'); await q.go('copy'); console.log('10', (await q.T()).slice(0, 300)); ok((await all(p, '1')) !== n0, '10 semaine copiée'); await q.go('undo'); ok((await all(p, '1')) === n0, '10 annulé'); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '10 pas de débordement'); await p.shot('w1'); }
});
