// ============================================================
// L'ÉTABLI : les calculs, sans écran ni base de données
// ============================================================
// Ce qui décide de la prochaine chose à régler, des étages d'un chantier et des jours travaillés.
// Rien ici ne lit ni n'écrit : on donne des listes, on reçoit une réponse. Testable sans navigateur.

export const FLOORS = 6;
export const PASS = 5;            // cartes au plus par passage
export const EVENING = 14;        // à partir de cette heure : tâches du jour à cocher, équipe du lendemain
const ORDER_AHEAD = 3;            // matériel à commander : jours avant la date de besoin

// ---------- Jours ----------
const pad = n => String(n).padStart(2, '0');
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateOf = iso => { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const shift = (iso, n) => { const d = dateOf(iso); d.setDate(d.getDate() + n); return isoOf(d); };

// Dimanche de Pâques (calendrier grégorien)
export function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
    h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return `${y}-${pad(Math.floor(n / 31))}-${pad((n % 31) + 1)}`;
}
const holidayCache = new Map();
// Les 11 jours fériés français
export function holidays(y) {
  if (!holidayCache.has(y)) { const p = easter(y);
    holidayCache.set(y, new Set([`${y}-01-01`, shift(p, 1), `${y}-05-01`, `${y}-05-08`, shift(p, 39), shift(p, 50), `${y}-07-14`, `${y}-08-15`, `${y}-11-01`, `${y}-11-11`, `${y}-12-25`])); }
  return holidayCache.get(y);
}
// '' si on travaille ; sinon « samedi », « dimanche » ou « férié »
export function offName(iso) {
  const d = dateOf(iso).getDay();
  return holidays(Number(iso.slice(0, 4))).has(iso) ? 'férié' : d === 6 ? 'samedi' : d === 0 ? 'dimanche' : '';
}
export const isOff = iso => !!offName(iso);
export function nextWorkday(iso) { let d = shift(iso, 1); while (isOff(d)) d = shift(d, 1); return d; }

const say = (iso, opt) => dateOf(iso).toLocaleDateString('fr-FR', opt).replace(/(^|\s)1(?=\s)/, '$11er');
export const weekday = iso => say(iso, { weekday: 'long' });
// L'année n'est écrite que si elle évite une confusion : autre année qu'aujourd'hui, et à plus de six mois
const yearIf = (iso, today) => today && iso.slice(0, 4) !== today.slice(0, 4) && Math.abs(dateOf(iso) - dateOf(today)) > 183 * 864e5 ? { year: 'numeric' } : {};
export const dayMonth = (iso, today) => say(iso, { day: 'numeric', month: 'long', ...yearIf(iso, today) });                    // 8 janvier, 1er février, 8 mars 2026
export const fullDay = (iso, today) => say(iso, { weekday: 'long', day: 'numeric', month: 'long', ...yearIf(iso, today) });    // lundi 18 janvier
// aujourd'hui, demain, ou « lundi 18 janvier »
export const dayWord = (iso, today) => iso === today ? "aujourd'hui" : iso === shift(today, 1) ? 'demain' : iso === shift(today, -1) ? 'hier' : fullDay(iso, today);
// aujourd'hui, demain, hier, ou le seul nom du jour : pour un bouton
export const dayShort = (iso, today) => [-1, 0, 1].some(n => iso === shift(today, n)) ? dayWord(iso, today) : weekday(iso);
export const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const s = n => n > 1 ? 's' : '';
export const list = names => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}`;

// ---------- Tâches ----------
export function sortTodos(rows) {
  const prio = { urgente: 0, normale: 1, basse: 2 };
  return [...rows].sort((a, b) =>
    (a.done - b.done)
    || ((a.due_date || '9999') < (b.due_date || '9999') ? -1 : (a.due_date || '9999') > (b.due_date || '9999') ? 1 : 0)
    || (prio[a.priority] - prio[b.priority])
  );
}
export const BATCH = 100;         // tâches ajoutées en une fois ; le reste du texte est gardé
// Plusieurs tâches écrites ou dictées d'un coup : une par ligne, ou séparées par ; ou une virgule (mais pas « 2,5 m »)
export function splitTasks(text) {
  return String(text || '').split(/\r?\n|;|,(?!\d)/).map(t => t.replace(/^[\s\-–•*.]+/, '').replace(/[\s.]+$/, '')).filter(Boolean).map(t => cap(t).slice(0, 200));
}

// ---------- Étages ----------
// Six étages, comptés sur 6 tâches au moins : une tâche faite sur une seule ne monte pas l'immeuble d'un coup.
const floorNow = (done, total) => total ? Math.floor(done / Math.max(total, FLOORS) * FLOORS) : 0;
// Le plus haut étage atteint, en rejouant les dates : ajouter des tâches ne fait jamais redescendre.
// Décocher une tâche efface sa date : l'étage revient alors à sa vraie valeur.
export function peakFloor(todos) {
  const ev = [];
  todos.forEach(t => {
    const born = Date.parse(t.created_at) || 0;
    ev.push([born, 0]);
    if (t.done) ev.push([Math.max(born, Date.parse(t.done_at) || born), 1]);
  });
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let total = 0, done = 0, best = 0;
  ev.forEach(([at, isDone], i) => {
    if (isDone) done++; else total++;
    if (i === ev.length - 1 || ev[i + 1][0] !== at) best = Math.max(best, floorNow(done, total));   // des tâches ajoutées ensemble comptent ensemble
  });
  return best;
}
// { done, total, floor, part } : `part` = ce qui est déjà posé de l'étage en cours (0 à 1).
// `row` = l'avancement calculé par la base ({ percent, floor }), dès que quelqu'un a touché à un curseur : il remplace le compte des tâches.
export function progress({ done, total }, todos = null, row = null) {
  if (todos) { total = todos.length; done = todos.filter(t => t.done).length; }
  if (row) { const percent = Number(row.percent), floor = Number(row.floor); return { done, total, floor, percent, part: floor < FLOORS ? Math.max(0, Math.min(1, percent * FLOORS / 100 - floor)) : 0 }; }
  const exact = total ? done / Math.max(total, FLOORS) * FLOORS : 0, now = floorNow(done, total), floor = todos ? Math.max(now, peakFloor(todos)) : now;
  return { done, total, floor, part: floor < FLOORS ? Math.max(0, Math.min(1, exact - floor)) : 0 };
}
// Le seul but proche d'un chantier, en une phrase
// `ready` : la première partie dont tout est coché mais pas encore confirmée
export function goal({ done, total, floor, percent = null, ready = '' }) {
  const left = total - done;
  if (percent != null) {
    if (percent >= 100) return left ? `Les travaux sont finis. Il reste ${left} tâche${s(left)} notée${s(left)}.` : 'Tout est fini. Tu peux passer le chantier en Terminé.';
    if (ready) return `Tout est coché en ${ready}. C'est fini\u00a0?`;
    return `${floor < FLOORS ? `Étage ${floor + 1} en cours.` : 'Tous les étages sont posés.'}${left ? ` Encore ${left} tâche${s(left)} notée${s(left)}.` : ''}`;
  }
  if (!total) return 'Pas encore de tâche sur ce chantier.';
  if (!left) return 'Tout ce qui est noté est fait.';
  const need = Math.ceil((floor + 1) * Math.max(total, FLOORS) / FLOORS - 1e-9) - done;
  if (total < FLOORS || floor >= FLOORS || need > left || need < 1) return `Encore ${left} tâche${s(left)} à faire.`;
  return `Encore ${need} tâche${s(need)} et l'étage ${floor + 1} est posé.`;
}

// ---------- Avancement par travaux ----------
// Ce qu'on affiche : au 5 le plus proche, jamais 0 si c'est commencé, jamais 100 si ce n'est pas fini
export const shownPercent = v => v <= 0 ? 0 : v >= 100 ? 100 : Math.max(5, Math.min(95, Math.round(v / 5) * 5));
export const percentWords = v => v <= 0 ? 'pas commencé' : v >= 100 ? 'fini' : `environ\u00a0${shownPercent(v)}\u00a0%`;
// « + » depuis 67 va à 70, « - » à 60
export const stepBy = (v, dir) => Math.max(0, Math.min(100, dir > 0 ? Math.floor(v / 10 + 1e-6) * 10 + 10 : Math.ceil(v / 10 - 1e-6) * 10 - 10));
// Chaque partie avec ses tâches. `ready` : tout est coché (au moins une tâche), il reste à confirmer.
export function stepList(steps, todos) {
  return [...steps].sort((a, b) => a.position - b.position || String(a.created_at).localeCompare(String(b.created_at))).map(x => {
    const mine = todos.filter(t => t.step_id === x.id), left = mine.filter(t => !t.done).length, percent = Number(x.percent);
    return { ...x, percent, count: mine.length, left, ready: percent < 100 && mine.length > 0 && !left };
  });
}
export const stepWords = x => x.percent >= 100 ? 'fini' : x.ready ? 'tout est coché, à confirmer' : percentWords(x.percent) + (x.left ? ` · ${x.left}\u00a0tâche${s(x.left)} à faire` : '');
// Les travaux proposés, par métier : 1 = petit, 2 = moyen, 4 = gros
export const ALL_STEPS = [['Démolition', 2], ['Gros œuvre', 4], ['Cloisons', 4], ['Plomberie', 2], ['Électricité', 2], ['Sols', 2], ['Peinture', 2], ['Finitions', 1]];
const TRADE_STEPS = [
  [/plaqu|platr|placo|cloison/, [['Préparation', 1], ['Rails et montants', 2], ['Isolation', 2], ['Plaques', 4], ['Bandes et joints', 4], ['Finitions', 1]]],
  [/chauff|clim/, [['Dépose', 1], ['Tuyaux', 4], ['Chaudière ou pompe à chaleur', 4], ['Radiateurs', 2], ['Mise en service', 1]]],
  [/plomb/, [['Dépose', 1], ["Arrivées d'eau", 4], ['Évacuations', 2], ['Appareils sanitaires', 4], ['Essais', 1]]],
  [/elec/, [['Saignées et gaines', 4], ['Câbles', 2], ['Tableau', 2], ['Prises et interrupteurs', 2], ['Essais', 1]]],
  [/macon|gros.?oeuvre/, [['Terrassement', 2], ['Fondations', 4], ['Murs', 4], ['Dalle', 2], ['Enduits', 2]]],
  [/menuis|charpent|ebenis/, [['Prise de cotes', 1], ['Fabrication', 4], ['Pose', 4], ['Réglages', 1], ['Finitions', 1]]],
  [/couvr|toit|zing/, [['Dépose', 2], ['Charpente', 4], ['Écran et liteaux', 2], ['Couverture', 4], ['Zinguerie', 2]]],
  [/carrel/, [['Dépose', 2], ['Préparation du sol', 2], ['Étanchéité', 1], ['Pose', 4], ['Joints', 1]]],
  [/peint/, [['Protection', 1], ['Préparation des murs', 4], ['Sous-couche', 2], ['Peinture', 4], ['Retouches', 1]]],
];
const plain = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').trim();
export const sameName = (a, b) => plain(a) === plain(b);
// Deux groupes : le métier, puis tous travaux ; un nom n'apparaît qu'une fois, et pas s'il est déjà sur le chantier
export function stepChoices(trade, taken = []) {
  const own = TRADE_STEPS.find(([re]) => re.test(plain(trade)))?.[1] || [], free = list => list.filter(([n]) => !taken.some(t => sameName(t, n)));
  return { trade: free(own), all: free(ALL_STEPS.filter(([n]) => !own.some(([o]) => sameName(o, n)))) };
}
export const MAX_STEPS = 12;

// ---------- Équipe ----------
export const inDates = (p, d) => (!p.start_date || d >= p.start_date) && (!p.end_date || d <= p.end_date);
const isOpen = p => ['planifie', 'en_cours'].includes(p.status);

// Qui n'a pas de chantier le jour visé, et ce qu'on peut recopier du dernier jour travaillé
export function teamPlan({ members, projects, assignments, today, hour }) {
  if (isOff(today)) return null;
  const target = hour < EVENING ? today : nextWorkday(today), from = shift(today, -14);
  const active = members.filter(m => m.status === 'active');
  const has = (id, d) => assignments.find(a => a.user_id === id && a.day === d);
  const missing = active.filter(m => !has(m.id, target) && assignments.some(a => a.user_id === m.id && a.day >= from && a.day < target));
  if (!missing.length) return null;
  let source = null;
  for (let n = 1; n <= 7 && !source; n++) { const d = shift(target, -n); if (missing.some(m => has(m.id, d))) source = d; }
  const rows = [], skipped = [];
  missing.forEach(m => {
    const a = source && has(m.id, source), p = a && projects.find(x => x.id === a.project_id);
    if (!a) return skipped.push({ id: m.id, why: 'nothing' });
    if (!p || !isOpen(p)) return skipped.push({ id: m.id, why: 'over' });
    // un chantier en retard sur sa date continue : si la personne y était déjà après la fin prévue, on recopie
    if (p.end_date && target > p.end_date && source <= p.end_date) return skipped.push({ id: m.id, why: 'late', end: p.end_date });
    if (p.start_date && target < p.start_date) return skipped.push({ id: m.id, why: 'early' });
    rows.push({ user_id: m.id, project_id: p.id });
  });
  return { target, source, missing: missing.map(m => m.id), rows, skipped };
}
// Ce que déplacer quelqu'un entraîne, écrit avant de le faire
export function moveEffects({ projects, assignments, userId, to, day, today }) {
  const out = [], old = assignments.find(a => a.user_id === userId && a.day === day), from = old && projects.find(p => p.id === old.project_id), dest = projects.find(p => p.id === to);
  if (from && from.id !== to && isOpen(from) && inDates(from, day) && !assignments.some(a => a.day === day && a.project_id === from.id && a.user_id !== userId))
    out.push(`${from.name} n'aura plus personne ${dayWord(day, today)}.`);
  if (dest?.start_date && day < dest.start_date) out.push(`${dest.name} commence le ${dayMonth(dest.start_date, today)}.`);
  if (dest?.end_date && day > dest.end_date) out.push(`${dest.name} devait finir le ${dayMonth(dest.end_date, today)}.`);
  return out;
}

// ---------- La file : une seule chose à la fois, toujours dans le même ordre ----------
// data : { todos, materials, messages (non lus), members, projects, assignments, failed: Set, later: {clé: jour}, split: Set }
// `later` : « Plus tard » par carte, et article par article pour les commandes ; `hold:` = cachée jusqu'à demain sans avoir été mise de côté.
// Rend toutes les cartes, dans l'ordre ; c'est l'écran qui s'arrête à cinq par passage.
const sameShop = t => String(t || '').trim().toLowerCase().replace(/\s+/g, ' ');
export function buildQueue(data, { today, hour }, role) {
  if (!['admin', 'chef'].includes(role)) return [];
  const { todos = [], materials = [], messages = [], projects = [], failed = new Set(), later = {}, split = new Set() } = data, out = [];
  const oops = (table, b) => out.push({ key: `err:${table}`, kind: 'error', table, b });
  const open = projects.filter(isOpen);

  // une entreprise qui démarre : d'abord un chantier, puis ce qu'il y a à y faire
  if (failed.has('projects')) oops('projects', 'projects');
  else if (!projects.length) out.push({ key: 'start:project', kind: 'start-project', b: 'projects' });
  else if (open.length && !failed.has('todos') && !todos.length) out.push({ key: 'start:tasks', kind: 'start-tasks', b: `site:${open[0].id}`, project: open[0].id });

  // 1. l'équipe à placer
  if (failed.has('assignments') || failed.has('members')) oops(failed.has('assignments') ? 'assignments' : 'members', 'planning');
  else if (!failed.has('projects')) { const plan = teamPlan({ ...data, members: data.members || [], projects, assignments: data.assignments || [], today, hour }); if (plan) out.push({ key: `team:${plan.target}`, kind: 'team', b: 'planning', plan }); }

  // 2. le matériel à commander, 3. ce qui devrait être arrivé
  if (failed.has('materials')) oops('materials', 'materials');
  else {
    const due = materials.filter(m => m.status === 'a_commander' && m.needed_by && m.needed_by <= shift(today, ORDER_AHEAD) && later[`order:${m.id}`] !== today).sort((a, b) => a.needed_by.localeCompare(b.needed_by)), seen = new Set();
    due.forEach(m => {
      if (seen.has(m.id)) return;
      const shop = sameShop(m.supplier), same = shop && !split.has(shop) ? due.filter(x => sameShop(x.supplier) === shop) : [m];
      same.forEach(x => seen.add(x.id));
      out.push({ key: `order:${same.map(x => x.id).join(',')}`, kind: 'order', b: 'materials', items: same.map(x => x.id), shop: same.length > 1 ? shop : '' });
    });
    materials.filter(m => m.status === 'commande' && m.needed_by && m.needed_by <= today).sort((a, b) => a.needed_by.localeCompare(b.needed_by))
      .forEach(m => out.push({ key: `got:${m.id}`, kind: 'got', b: 'materials', items: [m.id] }));
  }

  // 4. les tâches en retard, 5. celles du jour (à 7 h, personne ne peut encore les cocher)
  if (failed.has('todos')) oops('todos', 'todos');
  else sortTodos(todos.filter(t => !t.done && t.due_date && (t.due_date < today || (t.due_date === today && hour >= EVENING))))
    .forEach(t => out.push({ key: `todo:${t.id}`, kind: 'todo', b: 'todos', id: t.id, late: t.due_date < today }));

  // 6. les messages, du plus ancien au plus récent
  if (failed.has('announcements')) oops('announcements', 'messages');
  else [...messages].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).forEach(m => out.push({ key: `msg:${m.id}`, kind: 'msg', b: 'messages', id: m.id }));

  return out.filter(c => later[c.key] !== today && later[`hold:${c.key}`] !== today);
}
// Ce qu'une carte met de côté : chaque article pour une commande, la carte elle-même sinon
export const laterKeys = c => c.kind === 'order' ? c.items.map(id => `order:${id}`) : [c.key];
// Combien de choses ont vraiment été mises de côté par la personne, et reviendront demain
export function setAside(data, when, role) {
  const later = data.later || {}, hold = Object.fromEntries(Object.entries(later).filter(([k]) => k.startsWith('hold:')));
  return buildQueue({ ...data, later: hold }, when, role).reduce((n, c) => n + laterKeys(c).filter(k => later[k] === when.today).length, 0);
}
