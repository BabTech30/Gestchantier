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
test('la conséquence avant de déplacer', () => {
  const d = { projects: [P('Petit'), P('Martin', { start_date: E.shift(day, 5), end_date: E.shift(day, 9) })], assignments: [A('karim', 'Petit', 1)], userId: 'karim', today: day, day: E.shift(day, 1) };
  assert.deepEqual(E.moveEffects({ ...d, to: 'Martin' }), ["Petit n'aura plus personne demain.", 'Martin commence le 15 mars.']);
  assert.deepEqual(E.moveEffects({ ...d, to: null }), ["Petit n'aura plus personne demain."]); assert.deepEqual(E.moveEffects({ ...d, to: 'Petit' }), []);
  assert.deepEqual(E.moveEffects({ ...d, assignments: [A('karim', 'Petit', 1), A('julie', 'Petit', 1)], to: null }), []);
  assert.deepEqual(E.moveEffects({ ...d, assignments: [], to: 'Martin', day: E.shift(day, 12) }), ['Martin devait finir le 19 mars.']);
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
