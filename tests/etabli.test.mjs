// Les calculs de l'établi, vérifiés sans navigateur :  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// Le fichier est servi tel quel au navigateur (module) : on le charge ici sans changer package.json
const src = readFileSync(new URL('../public/etabli.js', import.meta.url), 'utf8');
const E = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));

const day = '2027-03-10';                                    // mercredi
const at = n => `${E.shift(day, n)}T08:00:00Z`;
const P = (id, more = {}) => ({ id, name: id, status: 'en_cours', ...more });
const M = (id, more = {}) => ({ id, status: 'active', role: 'ouvrier', ...more });
const A = (u, p, d) => ({ id: `${u}-${d}`, user_id: u, project_id: p, day: E.shift(day, d) });
const base = () => ({ todos: [{ id: 'x', done: true, created_at: at(-3), done_at: at(-2) }], materials: [], messages: [], members: [], projects: [P('martin')], assignments: [] });
const keys = (d, hour = 10, today = day, role = 'admin') => E.buildQueue({ ...base(), ...d }, { today, hour }, role).map(c => c.key);

test('jours travaillés et jours fériés', () => {
  assert.equal(E.nextWorkday('2027-01-15'), '2027-01-18');
  assert.equal(E.easter(2027), '2027-03-28');
  assert.ok(E.isOff('2027-03-29'), 'lundi de Pâques');
  assert.equal(E.nextWorkday('2027-03-26'), '2027-03-30');
  assert.deepEqual([...E.holidays(2027)].sort(), ['2027-01-01', '2027-03-29', '2027-05-01', '2027-05-06', '2027-05-08', '2027-05-17', '2027-07-14', '2027-08-15', '2027-11-01', '2027-11-11', '2027-12-25']);
  assert.deepEqual([2024, 2025, 2026, 2028].map(E.easter), ['2024-03-31', '2025-04-20', '2026-04-05', '2028-04-16']);
  assert.equal(E.offName('2027-03-13'), 'samedi'); assert.equal(E.offName('2027-03-14'), 'dimanche'); assert.equal(E.offName('2027-07-14'), 'férié'); assert.equal(E.offName(day), '');
  assert.equal(E.shift('2027-03-28', 1), '2027-03-29', "changement d'heure"); assert.equal(E.shift('2027-12-31', 1), '2028-01-01');
});
test('les mots des dates', () => {
  assert.equal(E.dayWord(day, day), "aujourd'hui"); assert.equal(E.dayWord('2027-03-11', day), 'demain'); assert.equal(E.dayWord('2027-01-18', '2027-01-15'), 'lundi 18 janvier');
  assert.equal(E.dayMonth('2027-02-01'), '1er février'); assert.equal(E.dayMonth('2027-02-11'), '11 février'); assert.equal(E.fullDay('2027-02-01'), 'lundi 1er février');
  assert.equal(E.dayShort('2027-03-09', day), 'hier'); assert.equal(E.dayShort('2027-03-05', day), 'vendredi');
});
test('étages : le plus haut atteint est gardé', () => {
  const t = (born, done) => ({ created_at: at(born), done: done != null, done_at: done != null ? at(done) : null });
  assert.equal(E.peakFloor([]), 0);
  assert.equal(E.peakFloor([t(-9, -8)]), 1, '1 sur 1 = étage 1, pas 6');
  const six = [t(-9, -8), t(-9, -7), t(-9, -6), t(-9), t(-9), t(-9)];
  assert.equal(E.peakFloor(six), 3);
  const more = [...six, ...Array.from({ length: 6 }, () => t(-1))];
  assert.equal(E.peakFloor(more), 3, 'six tâches de plus : toujours 3');
  assert.equal(E.progress({}, more).part, 0); assert.equal(E.goal(E.progress({}, more)), "Encore 5 tâches et l'étage 4 est posé.");
  assert.equal(E.peakFloor([...six.slice(0, 2), t(-9), t(-9), t(-9), t(-9)]), 2, 'décocher fait redescendre');
  assert.equal(E.peakFloor(Array.from({ length: 12 }, (_, i) => t(-9, i - 9))), 6);
  const half = E.progress({}, [t(-9, -8), ...Array.from({ length: 11 }, () => t(-9))]); assert.equal(half.floor, 0); assert.equal(half.part, .5);
  assert.deepEqual(E.progress({ done: 3, total: 6 }), { done: 3, total: 6, floor: 3, part: 0 }, 'sans la liste : calcul direct');
});
test('le but proche', () => {
  const g = (done, total, floor) => E.goal({ done, total, floor });
  assert.equal(g(0, 0, 0), 'Pas encore de tâche sur ce chantier.'); assert.equal(g(4, 4, 4), 'Tout ce qui est noté est fait.');
  assert.equal(g(1, 3, 1), 'Encore 2 tâches à faire.'); assert.equal(g(2, 3, 2), 'Encore 1 tâche à faire.');
  assert.equal(g(4, 12, 2), "Encore 2 tâches et l'étage 3 est posé."); assert.equal(g(5, 12, 2), "Encore 1 tâche et l'étage 3 est posé.");
  assert.equal(g(9, 12, 6), 'Encore 3 tâches à faire.');
});
test('tâches dictées', () => {
  assert.deepEqual(E.splitTasks('rails du salon, plaques du couloir, bandes'), ['Rails du salon', 'Plaques du couloir', 'Bandes']);
  assert.deepEqual(E.splitTasks('cloison de 2,5 m'), ['Cloison de 2,5 m']);
  assert.deepEqual(E.splitTasks(' - un\n\n• deux ;trois. '), ['Un', 'Deux', 'Trois']);
  assert.deepEqual(E.splitTasks('  ,; \n'), []); assert.equal(E.splitTasks(Array(50).fill('a').join('\n')).length, 50, 'rien n\'est jeté : la limite par envoi est à l\'écran');
});
test("la file : l'ordre des six familles", () => {
  const d = { members: [M('karim')], assignments: [A('karim', 'martin', -1)],
    materials: [{ id: 'm1', status: 'commande', needed_by: day }, { id: 'm2', status: 'a_commander', needed_by: E.shift(day, 3) }, { id: 'm3', status: 'a_commander', needed_by: E.shift(day, 4) }, { id: 'm4', status: 'a_commander' }, { id: 'm5', status: 'commande', needed_by: E.shift(day, 1) }],
    todos: [{ id: 't1', done: false, due_date: day, priority: 'urgente' }, { id: 't2', done: false, due_date: E.shift(day, -1), priority: 'basse' }, { id: 't3', done: false, due_date: E.shift(day, -1), priority: 'urgente' }, { id: 't4', done: false }, { id: 't5', done: true, due_date: E.shift(day, -4) }],
    messages: [{ id: 'b', created_at: at(-1) }, { id: 'a', created_at: at(-2) }] };
  assert.deepEqual(keys(d, 10), [`team:${day}`, 'order:m2', 'got:m1', 'todo:t3', 'todo:t2', 'msg:a', 'msg:b']);
  assert.ok(!keys(d, 13).includes('todo:t1')); assert.ok(keys(d, 14).includes('todo:t1'), 'tâches du jour à partir de 14 h');
  assert.equal(keys(d, 14)[0], 'team:2027-03-11', "après 14 h, l'équipe du lendemain");
  assert.deepEqual(keys({ ...d, later: { 'order:m2': day, 'todo:t3': E.shift(day, -1) } }, 10).slice(0, 3), [`team:${day}`, 'got:m1', 'todo:t3'], '« Plus tard » cache jusqu\'au lendemain');
  assert.deepEqual(keys(d, 10, day, 'ouvrier'), []);
  const press = { ...d, messages: [...d.messages, { id: 'g', created_at: at(0), gc: true }] };
  assert.deepEqual(keys(press, 10).slice(0, 2), ['msg:g', `team:${day}`], "une annonce de GestChantier passe devant");
  assert.deepEqual(keys(press, 10).slice(-2), ['msg:a', 'msg:b'], "les messages de l'équipe restent à la fin");
});
test('commandes groupées par fournisseur', () => {
  const m = (id, supplier) => ({ id, supplier, status: 'a_commander', needed_by: day });
  const d = { materials: [m('1', 'Point P'), m('2', 'Isover'), m('3', ' point  p '), m('4', ''), m('5', null)] };
  assert.deepEqual(keys(d), ['order:1,3', 'order:2', 'order:4', 'order:5']);
  assert.deepEqual(keys({ ...d, split: new Set(['point p']) }), ['order:1', 'order:2', 'order:3', 'order:4', 'order:5']);
});
test("l'équipe d'un coup", () => {
  const plan = (d, hour = 15, today = day) => E.teamPlan({ members: [], projects: [P('martin')], assignments: [], today, hour, ...d });
  const two = { members: [M('karim'), M('julie'), M('patron', { role: 'admin' }), M('marc', { status: 'suspended' })], assignments: [A('karim', 'martin', 0), A('julie', 'martin', 0), A('marc', 'martin', 0)] };
  const p = plan(two); assert.equal(p.target, '2027-03-11'); assert.equal(p.source, day); assert.deepEqual(p.missing, ['karim', 'julie'], 'ni le patron jamais placé, ni le compte suspendu'); assert.equal(p.rows.length, 2);
  assert.equal(plan({ ...two, assignments: [...two.assignments, A('karim', 'martin', 1), A('julie', 'martin', 1)] }), null);
  assert.equal(plan(two, 15, '2027-03-13'), null, 'samedi'); assert.equal(plan({ members: two.members }), null, "planning jamais utilisé");
  assert.equal(plan({ ...two, assignments: [A('karim', 'martin', -15)] }), null, 'plus placé depuis 14 jours');
  const over = plan({ ...two, projects: [P('martin', { end_date: day })] }); assert.equal(over.rows.length, 0); assert.ok(over.skipped.every(x => x.why === 'late' && x.end === day));
  assert.ok(plan({ ...two, projects: [P('martin', { status: 'termine' })] }).skipped.every(x => x.why === 'over'));
  assert.equal(plan({ ...two, projects: [P('martin', { end_date: E.shift(day, -3) })] }).rows.length, 2, 'déjà en retard, et on y travaille encore : on recopie');
  const fri = E.teamPlan({ members: [M('karim')], projects: [P('martin')], assignments: [{ user_id: 'karim', project_id: 'martin', day: '2027-03-12' }], today: '2027-03-15', hour: 7 });
  assert.equal(fri.source, '2027-03-12'); assert.equal(fri.target, '2027-03-15');
  const old = plan({ members: [M('karim')], assignments: [A('karim', 'martin', -10)] }); assert.equal(old.source, null); assert.equal(old.skipped[0].why, 'nothing');
});
// ---------- les passages ----------
const D = (...ns) => ns.map(x => Array.isArray(x) ? { d: E.shift(day, x[0]), s: x[1] } : { d: E.shift(day, x), s: 'jour' });
const X = (id, who, project_id, days, more = {}) => ({ id, rev: 5, project_id, user_id: null, contractor_id: null, state: 'prevu', ...who, days, ...more });
const K = { user_id: 'karim' }, J = { user_id: 'julie' }, Elec = { contractor_id: 'elec', name: 'Martin Élec', trade: 'Électricien' };
const T = (id, more = {}) => ({ id, title: id, project_id: 'Martin', done: false, assigned_to: null, due_date: null, passage_id: null, step_id: null, updated_at: 'v1', ...more });
const short = it => `${it.gone ? 'x' : ''}${it.project_id || ''}:${(it.days || []).map(x => Math.round((Date.parse(x.d) - Date.parse(day)) / 864e5) + ({ matin: 'm', aprem: 'a' })[x.s] ?? '').join()}`.replace(/NaN/g, '');
const ds = l => l.map(x => `${Math.round((Date.parse(x.d) - Date.parse(day)) / 864e5)}${{ matin: 'm', aprem: 'a' }[x.s] || ''}`).join();
const by = (r, id) => r.items.find(x => x.id === id);
const answer = r => ({ ok: true, at: 'AT', steps: [], lines: [], items: r.items.filter(x => !x.gone).map(x => ({ id: x.id, rev: 99 })) });
const row = (who, project_id, n, s) => ({ ...who, project_id, d: n == null ? undefined : E.shift(day, n), s });

test('passages : lire une journée', () => {
  const p = [X('a', K, 'Petit', D([0, 'aprem'])), X('b', K, 'Martin', D([0, 'matin'], 1)), X('c', J, 'Martin', D(0))];
  assert.deepEqual(E.onDay(p, day).map(x => x.p.id), ['b', 'c', 'a']);
  assert.ok(E.clash('jour', 'matin')); assert.ok(!E.clash('matin', 'aprem')); assert.equal(E.lastDay(p[1]), E.shift(day, 1));
  assert.ok(E.todayTask(T('t', { passage_id: 'b', due_date: E.shift(day, 1) }), p, day)); assert.ok(!E.todayTask(T('t', { due_date: E.shift(day, 1) }), p, day));
  assert.equal(E.daysWords(D(0), day), "aujourd'hui"); assert.equal(E.daysWords([], day), 'date à fixer'); assert.equal(E.daysWords(D([1, 'matin']), day), 'demain, le matin');
  assert.equal(E.daysWords(D(5, 6, 7), day), 'lun. 15 au mer. 17 mars'); assert.equal(E.daysWords(D(2, 5, 9), day), 'ven. 12 au lun. 15, ven. 19 mars', 'le week-end ne coupe pas'); assert.equal(E.daysWords(D(5, [6, 'matin']), day), 'lun. 15, mar. 16 mars le matin');
});
test('placer : rejoindre ou créer, et annuler', () => {
  const p = [X('a', K, 'Martin', D(0, 1))];
  let r = E.place({ passages: p, rows: [row(K, 'Martin', 5)] }); assert.equal(r.items.length, 1); assert.equal(ds(by(r, 'a').days), '0,1,5', '4 jours : on prolonge'); assert.equal(by(r, 'a').seen, 5);
  const u = r.undo(answer(r)); assert.equal(ds(u[0].days), '0,1'); assert.equal(u[0].seen, 99);
  r = E.place({ passages: p, rows: [row(K, 'Martin', 6)] }); assert.notEqual(r.items[0].id, 'a', '5 jours : un nouveau passage'); assert.equal(r.items[0].seen, null);
  r = E.place({ passages: [X('a', K, 'Martin', D([0, 'matin']))], rows: [row(K, 'Martin', 0, 'aprem')] }); assert.equal(ds(r.items[0].days), '0', 'matin + après-midi = journée');
  r = E.place({ passages: [X('a', K, 'Martin', D([0, 'matin']))], rows: [row(K, 'Petit', 0, 'aprem')] }); assert.equal(r.items.length, 1); assert.equal(ds(r.items[0].days), '0a', 'deux chantiers le même jour');
  r = E.place({ passages: [], todos: [T('t', { assigned_to: 'julie' })], rows: [row(K, 'Martin', 2), row(K, 'Martin', 1)], take: ['t'], add: [{ title: 'Poser', step_id: 's' }] });
  assert.deepEqual(r.items[0].take, ['t']); assert.equal(ds(r.items[0].days), '1,2');
  const back = r.undo({ ...answer(r), steps: ['st'] })[0]; assert.ok(back.gone); assert.deepEqual(back.free, [{ id: 't', assigned_to: 'julie' }]); assert.deepEqual(back.unstep, ['st']); assert.equal(back.drop[0].at, 'AT'); assert.equal(back.drop[0].id, r.items[0].add[0].id);
});
test('placer un intervenant : sa tâche, et jamais un passage déjà vérifié', () => {
  let r = E.place({ passages: [], who: Elec, rows: [row({ contractor_id: 'elec' }, 'Martin', 1)] }); assert.equal(r.items[0].add[0].title, 'Électricité'); assert.equal(r.items[0].add[0].step_name, 'Électricité');
  r = E.place({ passages: [X('v', Elec, 'Martin', D(-1), { state: 'verifie' })], who: Elec, rows: [row({ contractor_id: 'elec' }, 'Martin', 1)] }); assert.equal(r.items.length, 1); assert.notEqual(r.items[0].id, 'v'); assert.equal(r.items[0].add[0].title, 'Électricité, 2e passage');
  r = E.place({ passages: [X('v', Elec, 'Martin', [])], who: Elec, rows: [row({ contractor_id: 'elec' }, 'Martin', 30)] }); assert.equal(r.items[0].id, 'v', 'date à fixer : on la fixe'); assert.equal(r.items[0].add.length, 0);
  r = E.place({ passages: [], who: { name: 'X' }, rows: [row({ contractor_id: 'x' }, 'Martin')] }); assert.equal(r.items[0].add[0].title, 'Intervention'); assert.equal(r.items[0].add[0].step_name, undefined); assert.deepEqual(r.items[0].days, []);
  r = E.place({ passages: [X('o', Elec, 'Petit', D(1))], who: Elec, rows: [row({ contractor_id: 'elec' }, 'Martin', 1)] }); assert.ok(!r.busy, 'un intervenant déjà ailleurs ne bloque pas');
  assert.equal(E.tradeWork('Plombier chauffagiste'), 'Plomberie'); assert.equal(E.tradeWork('grutier'), 'Grutier'); assert.equal(E.tradeWork(null), '');
});
test('déjà pris ailleurs', () => {
  const p = [X('a', K, 'Petit', D(0, 1))], rows = [row(K, 'Martin', 0), row(K, 'Martin', 2)];
  let r = E.place({ passages: p, rows }); assert.equal(r.items, undefined); assert.deepEqual(r.busy.map(x => [x.project_id, x.s]), [['Petit', 'jour']]);
  r = E.place({ passages: p, rows, mode: 'move' }); assert.equal(ds(by(r, 'a').days), '1'); assert.equal(ds(r.items.find(x => x.id !== 'a').days), '0,2');
  r = E.place({ passages: p, rows, mode: 'keep' }); assert.equal(r.items.length, 1); assert.equal(ds(r.items[0].days), '2');
  r = E.place({ passages: p, rows: [row(K, 'Martin', 0)], mode: 'share' }); assert.equal(ds(by(r, 'a').days), '0m,1'); assert.equal(ds(r.items.find(x => x.id !== 'a').days), '0a');
  r = E.place({ passages: p, rows: [row(K, 'Martin', 0, 'matin')], mode: 'move' }); assert.equal(ds(by(r, 'a').days), '0a,1', "on n'enlève que le matin");
  r = E.place({ passages: [X('a', K, 'Petit', D(0))], rows: [row(K, 'Martin', 0)], mode: 'move' }); assert.ok(by(r, 'a').gone, 'plus de jour ni de tâche : il disparaît');
  const back = r.undo(answer(r)).find(x => x.id === 'a'); assert.equal(back.seen, null); assert.equal(ds(back.days), '0');
  r = E.place({ passages: [X('a', K, 'Petit', D(0))], todos: [T('t', { project_id: 'Petit', passage_id: 'a' })], rows: [row(K, 'Martin', 0)], mode: 'move' }); assert.ok(!by(r, 'a').gone, 'une tâche à faire : date à fixer'); assert.equal(by(r, 'a').days.length, 0);
  assert.equal(E.place({ passages: p, rows: [row(K, 'Martin', 0)], mode: 'keep' }).items.length, 0);
});
test('retirer, remplacer, changer de passage', () => {
  const p = X('a', K, 'Martin', D(-1, 0, 1)), t = T('t', { passage_id: 'a', assigned_to: 'karim' }), done = T('f', { passage_id: 'a', done: true });
  let r = E.removeDay({ passages: [p], todos: [t], p, d: day }); assert.equal(ds(r.items[0].days), '-1,1');
  r = E.dropFuture({ passages: [p], todos: [t, done], p, from: day }); assert.equal(ds(r.items[0].days), '-1'); assert.deepEqual(r.items[0].free, [{ id: 't' }]); assert.deepEqual(r.undo(answer(r))[0].take, ['t']);
  const e = X('e', Elec, 'Martin', D(1, 2)), auto = T('z', { title: 'Électricité', passage_id: 'e' });
  r = E.dropFuture({ passages: [e], todos: [auto, T('w', { passage_id: 'e' })], p: e, from: day }); assert.ok(r.items[0].gone); assert.deepEqual(r.items[0].drop, [{ id: 'z', at: 'v1' }], 'la tâche créée toute seule part aussi');
  const back = r.undo(answer(r))[0]; assert.deepEqual(back.add, [{ id: 'z', title: 'Électricité', step_id: null }]); assert.deepEqual(back.take, ['w']); assert.equal(back.state, 'prevu');
  r = E.replaceBy({ passages: [p], todos: [t], p, user_id: 'julie', from: day }); assert.equal(ds(by(r, 'a').days), '-1'); const n = r.items.find(x => x.id !== 'a'); assert.equal(n.user_id, 'julie'); assert.equal(ds(n.days), '0,1'); assert.deepEqual(n.take, ['t']);
  r = E.change({ passages: [p, X('b', J, 'Martin', D(3))], todos: [t], p: X('b', J, 'Martin', D(3)), want: { take: ['t'] } }); assert.deepEqual(by(r, 'a').free, [{ id: 't' }]); assert.deepEqual(by(r, 'b').take, ['t']);
  r = E.change({ passages: [p, X('b', K, 'Petit', D(3))], p, want: { days: D(1, 3) } }); assert.equal(r.busy[0].project_id, 'Petit');
  r = E.change({ passages: [p, X('b', K, 'Petit', D(3, 4))], p, want: { days: D(1, 3) }, mode: 'move' }); assert.equal(ds(by(r, 'b').days), '4'); assert.equal(ds(by(r, 'a').days), '1,3');
});
test('date inconnue, chantier terminé, journée vidée', () => {
  const e = X('e', Elec, 'Martin', D(-1, 0), { state: 'fini' }), t = T('t', { passage_id: 'e' });
  let r = E.unsure({ passages: [e], todos: [t], p: e, days: D(-1) }); const n = r.items.find(x => x.id !== 'e'); assert.equal(by(r, 'e').state, 'verifie'); assert.equal(ds(by(r, 'e').days), '-1'); assert.deepEqual(n.take, ['t']); assert.deepEqual(n.days, []); assert.equal(n.contractor_id, 'elec');
  r = E.unsure({ passages: [e], todos: [], p: e, days: D(-1) }); assert.equal(r.items.find(x => x.id !== 'e').add[0].title, 'Électricité, 2e passage');
  r = E.unsure({ passages: [e], todos: [t], p: e, days: [] }); assert.equal(r.items.length, 1); assert.equal(r.items[0].state, 'prevu');
  r = E.clearSite({ passages: [e, X('a', K, 'Martin', D(0, 1)), X('b', K, 'Petit', D(2))], todos: [t], site: 'Martin', from: day }); assert.equal(r.count, 2); assert.ok(by(r, 'a').gone); assert.equal(ds(by(r, 'e').days), '-1'); assert.equal(by(r, 'b'), undefined);
  r = E.clearDay({ passages: [X('a', K, 'Martin', D([0, 'matin'])), X('b', K, 'Petit', D([0, 'aprem'], 1))], user_id: 'karim', d: day }); assert.ok(by(r, 'a').gone); assert.equal(ds(by(r, 'b').days), '1');
  assert.equal(E.fromDay(day, 9), day); assert.equal(E.fromDay(day, 15), E.shift(day, 1));
});
test('décaler', () => {
  const g = (a, b) => E.gapBetween(E.shift(day, a), E.shift(day, b));
  assert.deepEqual(g(0, 7), { week: 1 }); assert.deepEqual(g(0, 5), { work: 3 }); assert.deepEqual(g(5, 0), { work: -3 });
  assert.equal(ds(E.slide(D(-1, 0, 1, 2), day, g(0, 1))), '-1,1,2,5', 'le passé ne bouge pas, le week-end est sauté');
  assert.equal(ds(E.slide(D(3), day, { week: 1 })), '10', 'un samedi reste un samedi');
  assert.equal(ds(E.slide(D(12), day, { week: 1 })), '20', 'le lundi de Pâques est sauté');
  assert.equal(ds(E.slide(D(1, 2), day, { work: -3 })), '0,1', 'jamais avant aujourd\'hui');
  const p = [X('a', K, 'Martin', D(0, 1)), X('b', J, 'Martin', D(1)), X('c', K, 'Petit', D(2)), X('e', Elec, 'Martin', D(2))];
  let r = E.shiftSite({ passages: p, site: 'Martin', from: day, gap: { work: 1 } });
  assert.deepEqual(r.rows.map(x => [x.p.id, x.hit?.project_id || '']), [['a', 'Petit'], ['b', ''], ['e', '']]); assert.deepEqual(r.items.map(x => x.id), ['b', 'e'], 'celui qui est gêné ne bouge pas');
  r = E.shiftSite({ passages: p, site: 'Martin', from: day, gap: { work: 1 }, pick: new Set(['b']) }); assert.deepEqual(r.items.map(x => x.id), ['b']);
});
test("reprendre la semaine d'avant", () => {
  const mon = E.shift(day, 5), p = [X('a', K, 'Martin', D(-2, -1, [0, 'matin'])), X('b', J, 'Fini', D(0)), X('e', Elec, 'Martin', D(0)), X('c', K, 'Petit', D(6))];
  const r = E.copyWeek({ passages: p, members: [M('karim'), M('julie')], projects: [P('Martin'), P('Petit'), P('Fini', { status: 'termine' })], monday: mon, today: day });
  assert.equal(r.people, 1); assert.equal(r.items.length, 1); assert.equal(r.items[0].project_id, 'Martin'); assert.equal(ds(r.items[0].days.filter(x => x.d >= mon)), '5,7m', 'mardi déjà pris ; ni intervenant ni chantier fini');
});
test('la conséquence avant de changer', () => {
  const projects = [P('Martin', { start_date: E.shift(day, 5), end_date: E.shift(day, 9) }), P('Petit')], before = [X('a', K, 'Petit', D(1))];
  const r = E.place({ passages: before, rows: [row(K, 'Martin', 1)], mode: 'move' });
  assert.deepEqual(E.effects({ before, after: r.after, projects, today: day, dest: 'Martin', days: [E.shift(day, 1)] }), ["Petit n'aura plus personne demain.", 'Martin commence le 15 mars.']);
  const two = [...before, X('e', Elec, 'Petit', D(1))], q = E.place({ passages: two, rows: [row(K, 'Martin', 1)], mode: 'move' });
  assert.deepEqual(E.effects({ before: two, after: q.after, projects, today: day }), [], "un intervenant reste : ce n'est pas « personne »");
  assert.deepEqual(E.effects({ before: [], after: [], projects, today: day, dest: 'Martin', days: [E.shift(day, 12)] }), ['Martin doit finir le 19 mars.']);
});
test('« C\'est fini ? » : la carte d\'un intervenant', () => {
  const data = { projects: [P('martin')], passages: [X('e', Elec, 'martin', D(0))], todos: [{ id: 'x', done: false, created_at: at(-3), due_date: day, passage_id: 'e', project_id: 'martin' }] };
  assert.deepEqual(keys(data), []); assert.deepEqual(keys(data, 15), ['passage:e'], 'le soir du dernier jour, une seule carte');
  assert.deepEqual(keys({ ...data, passages: [X('e', Elec, 'martin', D(3), { state: 'fini' })] }), ['passage:e']); assert.deepEqual(keys({ ...data, passages: [X('e', Elec, 'martin', D(-1), { state: 'verifie' })], todos: base().todos }), []);
  assert.deepEqual(keys({ ...data, later: { 'passage:e': day } }, 15), [], 'mise de côté, sa tâche ne revient pas par derrière');
});
test('deux chantiers hier : les deux sont recopiés ; absent : plus demandé', () => {
  const w = { members: [M('k')], projects: [P('m'), P('p')], today: day, hour: 10, assignments: [{ user_id: 'k', project_id: 'm', day: E.shift(day, -1), slot: 'matin' }, { user_id: 'k', project_id: 'p', day: E.shift(day, -1), slot: 'aprem' }, { contractor_id: 'e', user_id: null, project_id: 'm', day: E.shift(day, -1), slot: 'jour' }] };
  assert.deepEqual(E.teamPlan(w).rows.map(r => [r.project_id, r.s]), [['m', 'matin'], ['p', 'aprem']]); assert.equal(E.teamPlan({ ...w, off: id => id === 'k' }), null);
});
test('une lecture ratée ne dit jamais que tout va bien', () => {
  assert.deepEqual(keys({ failed: new Set(['materials', 'assignments', 'todos', 'announcements']) }), ['err:assignments', 'err:materials', 'err:todos', 'err:announcements']);
  assert.deepEqual(keys({ todos: [], failed: new Set(['todos']) }), ['err:todos'], "pas de « première tâche » si la liste n'a pas été lue");
  assert.deepEqual(keys({ projects: [], failed: new Set(['projects']) }), ['err:projects'], 'jamais « On pose ton premier chantier ? » sans avoir lu la liste');
});
test('une entreprise qui démarre', () => {
  assert.deepEqual(keys({ projects: [], todos: [] }), ['start:project']); assert.deepEqual(keys({ todos: [] }), ['start:tasks']);
  assert.deepEqual(keys({ todos: [], projects: [P('vieux', { status: 'archive' })] }), []);
});
test('mis de côté : article par article, et seules les choses cachées sont comptées', () => {
  const m = id => ({ id, supplier: 'Point P', status: 'a_commander', needed_by: day }), d = { materials: [m('1'), m('2')] }, when = { today: day, hour: 10 };
  const card = E.buildQueue({ todos: [{ id: 'x', done: true }], messages: [], members: [], projects: [P('martin')], assignments: [], failed: new Set(), ...d }, when, 'admin')[0]; assert.deepEqual(E.laterKeys(card), ['order:1', 'order:2']);
  assert.deepEqual(keys({ ...d, later: { 'order:1': day } }).slice(0, 1), ['order:2'], "l'article mis de côté ne revient pas dans le groupe");
  const full = { todos: [{ id: 'x', done: true }], messages: [], members: [], projects: [P('martin')], assignments: [], failed: new Set(), ...d };
  assert.equal(E.setAside({ ...full, later: { 'order:1': day, 'hold:got:9': day, 'todo:vieux': day } }, when, 'admin'), 1);
});
test("l'année seulement quand elle évite une confusion", () => {
  assert.equal(E.dayMonth('2026-03-08', day), '8 mars 2026'); assert.equal(E.dayMonth('2026-12-28', '2027-01-04'), '28 décembre'); assert.equal(E.dayMonth('2027-03-08', day), '8 mars');
});
test('avancement par travaux', () => {
  assert.deepEqual([0, 1, 33, 67.5, 97.6, 99, 100].map(E.shownPercent), [0, 5, 35, 70, 95, 95, 100]);
  assert.deepEqual([[67, 1], [67, -1], [70, 1], [70, -1], [100, 1], [0, -1], [66.667, 1]].map(([v, d]) => E.stepBy(v, d)), [70, 60, 80, 60, 100, 0, 70]);
  assert.equal(E.percentWords(0), 'pas commencé'); assert.equal(E.percentWords(100), 'fini'); assert.equal(E.percentWords(43), 'environ\u00a045\u00a0%');
  // la base décide : l'étage gardé peut dépasser le pourcentage
  const kept = E.progress({ done: 1, total: 2 }, null, { percent: 24, floor: 3 }); assert.equal(kept.floor, 3); assert.equal(kept.part, 0);
  const on = E.progress({ done: 1, total: 6 }, null, { percent: '45.000', floor: 2 }); assert.equal(Math.round(on.part * 10), 7); assert.equal(E.goal(on), 'Étage 3 en cours. Encore 5 tâches notées.');
  assert.match(E.goal({ ...on, ready: 'Peinture' }), /^Tout est coché en Peinture/); assert.match(E.goal({ ...on, percent: 100 }), /^Les travaux sont finis\. Il reste \d+ tâches? notée/); assert.match(E.goal({ ...on, percent: 100, done: on.total }), /^Tout est fini/);
  const list = E.stepList([{ id: 'b', position: 2, percent: 90 }, { id: 'a', position: 1, percent: '60.000' }], [{ step_id: 'b', done: true }, { step_id: 'a', done: false }, { step_id: null, done: false }]);
  assert.deepEqual(list.map(x => [x.id, x.left, x.ready]), [['a', 1, false], ['b', 0, true]]);
  assert.deepEqual(list.map(E.stepWords), ['environ\u00a060\u00a0% · 1\u00a0tâche à faire', 'tout est coché, à confirmer']);
});
test('travaux proposés par métier', () => {
  for (const t of ['Plaquiste', 'Plombier', 'Électricien', 'Maçon', 'Menuisier', 'Couvreur', 'Carreleur', 'Peintre', 'Chauffagiste']) { const c = E.stepChoices(t); assert.ok(c.trade.length >= 5, t); assert.equal(new Set([...c.trade, ...c.all].map(x => x[0])).size, c.trade.length + c.all.length, t); }
  assert.equal(E.stepChoices('Autre').trade.length, 0); assert.equal(E.stepChoices(null).all.length, 8); assert.equal(E.stepChoices('plâtrerie peinture').trade[3][0], 'Plaques'); assert.equal(E.stepChoices('Chauffagiste plombier').trade[1][0], 'Tuyaux');
  const left = E.stepChoices('Peintre', ['peinture ', 'Sols']); assert.ok(!left.trade.some(x => x[0] === 'Peinture') && !left.all.some(x => ['Peinture', 'Sols'].includes(x[0])));
});
test('placer : ce qui est vraiment ajouté', () => {
  const p = [X('a', K, 'Martin', D([0, 'matin'], 1))], w = { passages: p, todos: [] };
  let r = E.place({ ...w, rows: [row(K, 'Martin', 1)] }); assert.deepEqual([r.items.length, r.added.length], [0, 0], 'déjà prévu : rien à écrire');
  r = E.place({ ...w, rows: [row(K, 'Martin', 1), row(K, 'Martin', 2)] }); assert.equal(r.added.length, 1, 'un seul jour en plus');
  r = E.place({ ...w, rows: [row(K, 'Martin', 0, 'aprem')] }); assert.equal(r.added.length, 1, 'une demi-journée en plus compte');
  r = E.place({ ...w, rows: [row(K, 'Petit', 0, 'jour'), row(K, 'Petit', 1), row(K, 'Petit', 3)], mode: 'keep' }); assert.deepEqual(r.added.map(x => x.s), ['aprem', 'jour'], "l'après-midi libre et le jour libre, pas le jour pris");
});
test('« date à fixer » ne se colle pas à un passage daté', () => {
  const rows = [row({ contractor_id: 'elec' }, 'Martin')];
  let r = E.place({ passages: [X('a', Elec, 'Martin', D(0))], who: Elec, rows }); assert.equal(r.items.length, 1); assert.notEqual(r.items[0].id, 'a');
  r = E.place({ passages: [X('a', Elec, 'Martin', [])], who: Elec, rows }); assert.equal(r.items.length, 0, 'déjà noté sans date');
});

test('numéros à composer', () => {
  assert.equal(E.dial('+33 (0)6 22 33 44 55'), '+33622334455'); assert.equal(E.dial('0033 (0)6 22 33 44 55'), '0033622334455');
  assert.equal(E.dial('(0)4 67 11 22 33'), '0467112233'); assert.equal(E.dial('06.12.34.56.78'), '0612345678'); assert.equal(E.dial(null), '');
});

// ---------- Comptabilité ----------
const TICKET = Uint8Array.from(Buffer.from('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', 'base64'));   // une petite photo de ticket (60 × 90)
const R = (id, kind, d, amount = null, note = '') => ({ id, kind, day: d, amount, note, created_at: d + 'T10:00:00Z' });
test('justificatifs : types, montants, totaux', () => {
  assert.deepEqual(E.RECEIPT_KINDS.map(x => x[0]), ['carburant', 'repas', 'perso', 'achat', 'entretien', 'administratif']);
  assert.equal(E.receiptKind('entretien'), 'Entretien locaux / véhicules'); assert.equal(E.receiptKind('inconnu'), 'Autre');
  assert.equal(E.parseAmount('84,30'), 84.3); assert.equal(E.parseAmount(' 1 250 '), 1250); assert.equal(E.parseAmount('12.5'), 12.5); assert.equal(E.parseAmount(''), null); assert.equal(E.parseAmount(null), null);
  for (const bad of ['abc', '-5', '12,345', '1e3', '1000000', '12,5,0']) assert.ok(Number.isNaN(E.parseAmount(bad)), bad);
  assert.equal(E.euros(1234.5), '1 234,50 €'); assert.equal(E.euros('84.30'), '84,30 €'); assert.equal(E.euros(0), '0,00 €'); assert.equal(E.euros(999999.99), '999 999,99 €'); assert.equal(E.euros(null), '');
  const t = E.receiptTotals([R('a', 'repas', '2027-03-02', '18.50'), R('b', 'carburant', '2027-03-09', 84.3), R('c', 'repas', '2027-03-10'), R('d', 'carburant', '2027-03-11', 0.1), R('e', 'carburant', '2027-03-12', 0.2)]);
  assert.deepEqual(t.byKind.map(k => [k.kind, k.n, k.sum, k.missing]), [['carburant', 3, 84.6, 0], ['repas', 2, 18.5, 1]], "dans l'ordre des types, au centime près");
  assert.deepEqual([t.n, t.sum, t.missing], [5, 103.1, 1]);
  assert.deepEqual(E.receiptTotals([]), { n: 0, sum: 0, missing: 0, byKind: [] });
});
test('justificatifs : périodes', () => {
  assert.deepEqual(E.period('2027-03'), { key: '2027-03', from: '2027-03-01', to: '2027-03-31', label: 'mars 2027' });
  assert.deepEqual(E.period('2028-02'), { key: '2028-02', from: '2028-02-01', to: '2028-02-29', label: 'février 2028' });
  assert.deepEqual(E.period('2027-T1'), { key: '2027-T1', from: '2027-01-01', to: '2027-03-31', label: '1er trimestre 2027 (janvier à mars)' });
  assert.deepEqual(E.period('2027-T4'), { key: '2027-T4', from: '2027-10-01', to: '2027-12-31', label: '4e trimestre 2027 (octobre à décembre)' });
  assert.deepEqual(E.period('2027'), { key: '2027', from: '2027-01-01', to: '2027-12-31', label: 'année 2027' });
  assert.equal(E.period('2027-13'), null); assert.equal(E.period('n importe quoi'), null); assert.equal(E.period('2027-T5'), null);
  assert.deepEqual(E.periodChoices('2027-03-10').map(p => p.key), ['2027-03', '2027-02', '2027-T1', '2026-T4', '2027', '2026']);
  assert.deepEqual(E.periodChoices('2027-01-05').map(p => p.key), ['2027-01', '2026-12', '2027-T1', '2026-T4', '2027', '2026']);
  assert.equal(E.monthShift('2027-01', -1), '2026-12'); assert.equal(E.monthShift('2026-12', 1), '2027-01'); assert.equal(E.monthShift('2027-03', 0), '2027-03');
});
test('justificatifs : le PDF pour le comptable', () => {
  assert.deepEqual(E.jpegSize(TICKET), { w: 60, h: 90, n: 3 }); assert.equal(E.jpegSize(new Uint8Array([1, 2, 3])), null); assert.equal(E.jpegSize(null), null);
  const rows = [{ ...R('a', 'carburant', '2027-03-09', 84.3, 'Plein du Trafic (Total) — "A9"'), jpeg: TICKET }, { ...R('b', 'repas', '2027-03-02', null, 'Déjeuner chantier Œuvre à 12 €\nligne 2'), jpeg: TICKET }, { ...R('c', 'perso', '2027-03-20', 12, '😀 ' + 'mot '.repeat(150)), jpeg: null }];
  const pdf = E.receiptsPdf({ company: 'Dupont Plâtrerie (SARL)', label: 'mars 2027', made: '2027-04-02', rows });
  assert.ok(pdf instanceof Uint8Array);
  const s = Buffer.from(pdf).toString('latin1');
  assert.ok(s.startsWith('%PDF-1.4') && s.trimEnd().endsWith('%%EOF'));
  // la table des objets pointe au bon endroit : sans cela, un lecteur PDF refuse le fichier
  const xref = Number(s.match(/startxref\n(\d+)\n%%EOF/)[1]); assert.equal(s.slice(xref, xref + 4), 'xref');
  const offs = [...s.slice(xref).matchAll(/^(\d{10}) 00000 n \r?\n/gm)].map(m => Number(m[1])); assert.ok(offs.length >= 10);
  offs.forEach((o, i) => assert.equal(s.slice(o, o + `${i + 1} 0 obj`.length), `${i + 1} 0 obj`, 'objet ' + (i + 1)));
  for (const m of s.matchAll(/\/Length (\d+) >>\nstream\n/g)) assert.equal(s.slice(m.index + m[0].length + Number(m[1]), m.index + m[0].length + Number(m[1]) + 10), '\nendstream', 'longueur de flux');
  assert.equal((s.match(/\/Type \/Page\b/g) || []).length, 4, 'une page de résumé, puis une page par justificatif');
  assert.equal((s.match(/\/Subtype \/Image/g) || []).length, 2, 'les deux photos lisibles sont dedans');
  assert.ok(s.includes('/Width 60 /Height 90') && s.includes('/DCTDecode') && s.includes('/DeviceRGB'));
  // le texte : accents et euro dans l'encodage du PDF, parenthèses protégées, rien qui casse le fichier
  assert.ok(s.includes('Dupont Pl\xe2trerie \\(SARL\\)') && s.includes('84,30 \x80') && s.includes('Entretien') === false && s.includes('Carburant') && s.includes('09/03/2027'));
  assert.ok(s.includes('\x8cuvre \xe0 12 \x80 ligne 2'), 'œ et € sont écrits, le retour à la ligne est aplati');
  assert.ok(s.includes('Photo illisible'), 'une photo perdue est dite, pas cachée'); assert.ok(s.includes('1 sans montant'));
  // dans l'ordre des dates, numérotés
  assert.ok(s.indexOf('02/03/2027') < s.indexOf('09/03/2027') && s.indexOf('09/03/2027') < s.indexOf('20/03/2027'));
  // beaucoup de justificatifs : la liste continue sur plusieurs pages
  const many = E.receiptsPdf({ company: 'A', label: 'année 2027', made: '2028-01-03', rows: [...Array(90)].map((_, i) => ({ ...R('r' + i, 'achat', '2027-05-01', 1), jpeg: null })) });
  assert.equal((Buffer.from(many).toString('latin1').match(/\/Type \/Page\b/g) || []).length, 3 + 90, 'la liste déborde sur trois pages');
  // des caractères larges ne débordent pas sur le montant : 190 points de colonne, un « @ » en prend 10
  const wide = Buffer.from(E.receiptsPdf({ company: 'A', label: 'mars 2027', made: '2027-04-02', rows: [{ ...R('w', 'achat', '2027-03-01', 5, '@'.repeat(80)), jpeg: null }] })).toString('latin1');
  const cut = wide.match(/\((@+)\x85\) Tj/); assert.ok(cut && cut[1].length <= 18 && cut[1].length >= 15, 'coupé à la bonne largeur : ' + (cut && cut[1].length));
  assert.ok(Math.max(...[...wide.matchAll(/\((@+)\) Tj/g)].map(m => m[1].length)) <= 48, 'et sur la page du justificatif, chaque ligne tient entre les marges');
  // un PDF en plusieurs parties : la numérotation continue
  const part2 = Buffer.from(E.receiptsPdf({ company: 'A', label: 'mars 2027, partie 2 sur 2', made: '2027-04-02', first: 65, rows: [{ ...R('p', 'achat', '2027-03-01', 5), jpeg: null }] })).toString('latin1');
  assert.ok(part2.includes('(N\xb0 66 ') && !part2.includes('(N\xb0 1 ') && part2.includes('(66) Tj'));
  const empty = E.receiptsPdf({ company: 'A', label: 'mars 2027', made: '2027-04-02', rows: [] }); assert.equal((Buffer.from(empty).toString('latin1').match(/\/Type \/Page\b/g) || []).length, 1);
});
