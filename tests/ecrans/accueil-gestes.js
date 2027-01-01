// Chaque geste : ce qui est écrit, ce qui s'affiche, ce que rend « Annuler », et le collègue qui passe avant
const L = require('./outils.js');
const row = (p, t, id) => p.evaluate(([t, id]) => { const r = window.__db[t].find(x => x.id === id); return r ? { ...r } : null; }, [t, id]);
const same = (a, b) => JSON.stringify(Object.entries(a).filter(([k, v]) => v != null && !['author_id','updated_at'].includes(k)).sort()) === JSON.stringify(Object.entries(b).filter(([k, v]) => v != null && !['author_id','updated_at'].includes(k)).sort());
const pill = (p, k) => p.evaluate(k => document.querySelector(`.village [data-part="p:${k}"]`).textContent.replace(/\s+/g, ' ').trim(), k);
const only = (todos, mats, more = '') => `(db,{day,ts}) => { ${more}; db.assignments = db.assignments.filter(a => a.user_id !== 'u-admin' || a.day <= day(0)); db.announcements = []; db.todos = db.todos.filter(t => ${JSON.stringify(todos)}.includes(t.id)); db.materials = db.materials.filter(m => ${JSON.stringify(mats)}.includes(m.id)); }`;
L.run(async ({ open, ok }) => {
  // 2. C'est fait + annuler
  if (L.S()) { const p = await open({ seed: only(['d-1', 'd-3', 'd-6'], []) }); const was = await row(p, 'todos', 'd-1');
    ok((await p.txt('.et-step')) === '1 sur 1 · Bureau', 'une seule carte : ' + await p.txt('.et-step'));
    ok(/en retard depuis le 9 mars · confiée à Claire/.test(await p.txt('.et-detail')), 'la raison est écrite : ' + await p.txt('.et-detail'));
    const svg = await p.evaluateHandle(() => document.querySelector('.village svg'));
    await p.go('main'); const t = await row(p, 'todos', 'd-1');
    ok(t.done && t.done_by === 'u-admin', 'la tâche est cochée en base'); ok(/Étage 2 posé : Rénovation Villa Martin/.test(await p.txt('.et-bar')), 'étage annoncé : ' + await p.txt('.et-bar'));
    ok(/étage 2 sur 6/.test(await pill(p, 'site:p-1')), "l'étiquette du chantier suit"); ok(await p.evaluate(s => s === document.querySelector('.village svg'), svg), "le dessin n'est pas reconstruit");
    ok((await p.txt('.et-title')) === 'Tout est réglé.', 'fin : ' + await p.txt('.et-title')); ok(/Demain : 3 personnes sur 2 chantiers\./.test(await p.txt('.et-detail')), 'un fait : ' + await p.txt('.et-detail'));
    ok(await p.locator('[data-bind="to-see"]').innerText() === 'Rien à régler', 'le haut de page suit'); ok(await p.locator('[data-modal]').count() === 0, 'aucune fenêtre');
    await p.go('undo'); ok(same(await row(p, 'todos', 'd-1'), was), 'annuler remet la ligne à l\'identique'); ok(/étage 1 sur 6/.test(await pill(p, 'site:p-1')), 'et l\'étage redescend'); ok(/Annulé\./.test(await p.txt('.et-bar')) && await p.txt('.et-step') === '1 sur 1 · Bureau', 'la carte revient');
    // collegue avant le geste, puis avant l'annulation
    await p.db(() => { Object.assign(window.__db.todos.find(t => t.id === 'd-1'), { done: true, done_by: 'u-chef', done_at: new Date().toISOString() }); });
    await p.go('main'); ok(/C'était déjà fait\./.test(await p.txt('.et-bar')) && (await row(p, 'todos', 'd-1')).done_by === 'u-chef', 'déjà coché par un collègue : rien d\'écrasé'); }
  if (L.S()) { const p = await open({ seed: only(['d-1', 'd-3', 'd-6'], []) }); await p.go('main');
    await p.db(() => { const t = window.__db.todos.find(t => t.id === 'd-1'); t.done_by = 'u-chef'; }); await p.go('undo');
    ok(/Ça a changé entre-temps, rien n'a été annulé\./.test(await p.txt('.et-bar')) && (await row(p, 'todos', 'd-1')).done, 'annulation : le choix du collègue reste'); }
  // 3. Décaler, donner
  if (L.S()) { const p = await open({ at: '2027-03-12T10:00:00', seed: only(['d-1'], [], 'db.assignments = []') }); const was = await row(p, 'todos', 'd-1');
    ok(await p.locator(p.et + ' .et-pair button').allInnerTexts().then(x => x.join('|')) === "Lundi|Qui s'en occupe ?", 'vendredi : on décale à « Lundi »'); await p.go('Lundi');
    ok((await row(p, 'todos', 'd-1')).due_date === '2027-03-15', 'échéance au lundi'); ok(/Décalé à lundi/.test(await p.txt('.et-bar')), await p.txt('.et-bar')); await p.go('undo'); ok(same(await row(p, 'todos', 'd-1'), was), 'annuler le décalage');
    await p.go("Qui s'en occupe ?"); const names = await p.txt('.et-body'); ok(/Karim Benali/.test(names) && /Personne en particulier/.test(names), 'liste des personnes'); await p.go('to:u-ouv');
    ok((await row(p, 'todos', 'd-1')).assigned_to === 'u-ouv' && /Confié à Karim/.test(await p.txt('.et-bar')), 'confié à Karim'); ok((await p.txt('.et-title')) !== was.title, 'la carte confiée ne revient pas aussitôt'); await p.go('undo'); ok(same(await row(p, 'todos', 'd-1'), was) && await p.txt('.et-title') === was.title, 'annuler la remise');
    await p.db(() => { window.__db.todos[0].due_date = '2027-04-01'; }); await p.go('Lundi'); ok(/Ça vient de changer\. Voici où ça en est\./.test(await p.txt('.et-bar')) && (await row(p, 'todos', 'd-1')).due_date === '2027-04-01', 'échéance changée par un collègue : respectée'); }
  if (L.S()) { const p = await open({ seed: only(['d-1'], [], "db.todos.find(t => t.id === 'd-1').due_date = day(-7)") }); ok((await p.locator(p.et + ' .et-pair button').first().innerText()) === "Qui s'en occupe ?", '7 jours de retard : « Qui » en premier'); }
  // 4. Commander, groupé et seul
  if (L.S()) { const p = await open({ seed: only(['d-3'], ['m-2', 'm-9'], "db.materials.push({ id:'m-9', company_id:'c-1', name:'Vis 25 mm', supplier:' point p', quantity:0, status:'a_commander', needed_by:day(2), created_at:ts(-1) })") });
    ok(/^2 articles à commander chez Point P$/i.test(await p.txt('.et-title')), 'groupe : ' + await p.txt('.et-title')); ok(/Il fallait le premier le 9 mars\./.test(await p.txt('.et-detail')), await p.txt('.et-detail'));
    await p.go('main'); ok((await row(p, 'materials', 'm-2')).status === 'commande' && (await row(p, 'materials', 'm-9')).status === 'commande', 'les deux sont commandés'); ok(/2 articles commandés/.test(await p.txt('.et-bar')), await p.txt('.et-bar'));
    ok(await p.locator('.village [data-crate="route"]').count() === 2, 'deux caisses en pointillé au dépôt'); ok(/rien à commander/.test(await pill(p, 'materials')), 'étiquette du dépôt'); ok(/Tout est réglé/.test(await p.txt('.et-title')), "on ne demande pas aussitôt « c'est arrivé ? »");
    await p.go('undo'); ok((await row(p, 'materials', 'm-2')).status === 'a_commander' && await p.locator('.village [data-crate="route"]').count() === 0, 'annuler le groupe');
    await p.db(() => { window.__db.materials.find(m => m.id === 'm-9').status = 'commande'; }); await p.go('main'); ok(/1 article commandé, 1 l'était déjà\./.test(await p.txt('.et-bar')), 'groupe partiel : ' + await p.txt('.et-bar'));
    await p.go('undo'); ok((await row(p, 'materials', 'm-2')).status === 'a_commander' && (await row(p, 'materials', 'm-9')).status === 'commande', "l'annulation ne touche que la mienne"); }
  if (L.S()) { const p = await open({ seed: only(['d-3'], ['m-2', 'm-9'], "db.materials.push({ id:'m-9', company_id:'c-1', name:'Vis 25 mm', supplier:'Point P', status:'a_commander', needed_by:day(1), created_at:ts(-1) })") }); await p.go('Un par un');
    ok(/^À commander : Plaques hydro BA13 · 24 plaques$/.test(await p.txt('.et-title')), 'un par un : ' + await p.txt('.et-title')); await p.go('main'); ok(/À commander : Vis 25 mm$/.test(await p.txt('.et-title')) && /Il le faut demain\. Chez Point P\./.test(await p.txt('.et-detail')), 'le suivant, sans quantité inventée'); }
  // 5. Arrivé
  if (L.S()) { const p = await open({ seed: only(['d-3'], ['m-3'], "db.materials.find(m => m.id === 'm-3').needed_by = day(0)") }); const nm = (await row(p, 'materials', 'm-3')).name;
    ok(await p.txt('.et-title') === `${nm} : c'est arrivé ?` && /^Attendu aujourd'hui pour/.test(await p.txt('.et-detail')), await p.txt('.et-title') + ' / ' + await p.txt('.et-detail')); await p.go('main');
    ok((await row(p, 'materials', 'm-3')).status === 'en_stock' && await p.locator('.village [data-crate="stock"]').count() === 1, 'reçu au dépôt, caisse pleine'); await p.go('undo'); await p.go('Sur le chantier'); ok((await row(p, 'materials', 'm-3')).status === 'livre' && /^Livré sur/.test(await p.txt('.et-bar')), 'livré sur le chantier'); await p.go('undo');
    await p.go('Pas encore'); ok(/1 pour plus tard\./.test(await p.txt('.et-title')), 'pas encore : ' + await p.txt('.et-title')); await p.go('undo'); ok(/c'est arrivé/.test(await p.txt('.et-title')), 'annuler « Pas encore »'); }
  // 6. Atelier
  if (L.S()) { const p = await open({}); await p.hit('tools'); const b = p.locator(p.et + ' .et-line .go'); const n = await b.count(); ok(n === 2, 'deux outils à réparer'); const id = (await b.first().getAttribute('data-k')).slice(5), was = await row(p, 'tools', id);
    await b.first().click(); await p.t(); ok((await row(p, 'tools', id)).status === 'ok' && await p.locator(p.et + ' .et-line').count() === 2, 'réparé, la ligne reste à sa place'); ok(/1/.test(await pill(p, 'tools')), "le chiffre de l'atelier baisse : " + await pill(p, 'tools'));
    await p.go('undo:tool:' + id); ok(same(await row(p, 'tools', id), was), 'annuler depuis la ligne'); }
  // 7. Comme aujourd'hui
  if (L.S()) { const p = await open({ at: '2027-03-10T15:00:00', seed: `(db,{day}) => { db.announcements = []; db.todos = [db.todos[2]]; db.materials = []; db.assignments = db.assignments.filter(a => a.day <= day(0) && a.user_id !== 'u-admin'); db.profiles.push({ id:'u-sus', first_name:'Marc', last_name:'X', role:'ouvrier', status:'suspended', company_id:'c-1' }); db.assignments.push({ id:'as-s', company_id:'c-1', project_id:'p-1', user_id:'u-sus', day:day(0) }); }` });
    ok(/^3 personnes sans chantier demain$/.test(await p.txt('.et-title')) && !/Marc/.test(await p.txt('.et-detail')), await p.txt('.et-title') + ' / ' + await p.txt('.et-detail')); ok(await p.locator('[data-daytag]').count() === 0, 'les pions montrent aujourd\'hui');
    await p.db(() => { window.__before = n => { if (n === 'rpc:write_passages') { window.__db.assignments.push({ id: 'as-col', company_id: 'c-1', project_id: 'p-2', user_id: 'u-chef', slot: 'jour', day: '2027-03-11' }); window.__before = null; } }; });
    await p.go('main'); ok(/Ça vient de changer/.test(await p.txt('.et-bar')), 'un collègue vient de placer Claire : rien écrit, relu'); await p.go('main'); const a = await p.db(() => window.__db.assignments.filter(a => a.day === '2027-03-11').map(a => a.user_id + ':' + a.project_id).sort().join()); ok(/u-chef:p-2/.test(a) && a.split(',').length === 3, 'Claire, placée par un collègue, n\'est pas touchée : ' + a); ok(/^2 personnes placées demain/.test(await p.txt('.et-bar')), await p.txt('.et-bar'));
    ok(await p.locator('[data-daytag]').count() === 1, 'le village montre « Demain »'); await p.go('undo'); ok(await p.db(() => window.__db.assignments.filter(a => a.day === '2027-03-11').map(a => a.id).join()) === 'as-col', 'annuler ne retire que mes lignes'); }
  S8: if (L.S()) {}
  // 11. Ajouter des tâches
  if (L.S()) { const p = await open({}); await p.hit('site:p-1'); await p.go('add'); ok(await p.locator(p.et + ' .et-main').isDisabled(), 'rien à ajouter : bouton éteint'); await p.locator('[data-add=text]').fill('rails du salon, cloison de 2,5 m\nbandes'); ok(await p.txt('.et-main') === 'Ajouter les 3 tâches', await p.txt('.et-main'));
    await p.locator('[data-drop="2"]').click(); ok(await p.txt('.et-main') === 'Ajouter les 2 tâches', 'une ligne retirée'); const n = await p.db(() => window.__db.todos.length); await p.go('main');
    ok(await p.db(() => window.__db.todos.length) === n + 2 && await p.db(() => window.__db.todos.at(-1).category === 'Chantier' && window.__db.todos.at(-1).title) === 'Cloison de 2,5 m', 'deux tâches créées'); ok(/2 tâches ajoutées : Rénovation Villa Martin/.test(await p.txt('.et-bar')) && /étage 1 sur 6/.test(await pill(p, 'site:p-1')), "ajouter ne fait pas redescendre l'immeuble"); ok(/Rails du salon/.test(await p.txt()), 'visibles dans la fiche');
    await p.db(() => { window.__db.todos.at(-1).done = true; }); await p.go('undo'); ok(await p.db(() => window.__db.todos.length) === n + 1 && /sauf ce qui a changé entre-temps/.test(await p.txt('.et-bar')), 'annuler garde ce qui est déjà coché : ' + await p.txt('.et-bar') + await p.db(() => window.__db.todos.length) + ' ' + n); }
  if (L.S()) { const p = await open({ seed: `db => { db.projects = []; db.todos = []; db.materials = []; db.announcements = []; db.assignments = []; }` }); ok(await p.txt('.et-title') === 'On pose ton premier chantier ?', 'bienvenue'); await p.go('main'); ok(await p.locator('[data-modal]').count() === 1, 'ouvre la fiche courte'); }
  if (L.S()) { const p = await open({ seed: `db => { db.todos = []; db.materials = []; db.announcements = []; db.assignments = []; }` }); ok(/^Qu'est-ce qu'il y a à faire sur .+ \?$/.test(await p.txt('.et-title')), await p.txt('.et-title')); await p.go('main'); await p.locator('[data-add=text]').fill('un; deux'); await p.go('main'); ok(/Rien à régler|Tout est réglé/.test(await p.txt('.et-title')), 'première liste posée'); }
});
