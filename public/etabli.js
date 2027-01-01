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

// ---------- Passages : qui vient, où, quels jours, pour quoi ----------
// Un passage a la forme rendue par la base : { id, rev, project_id, user_id ou contractor_id, state, name, trade, days: [{ d, s }] }
// s = 'jour' (toute la journée), 'matin' ou 'aprem'.
export const SLOTS = { jour: '', matin: 'le matin', aprem: "l'après-midi" };
const slotOf = x => x.s || x.slot || 'jour', otherHalf = x => x === 'matin' ? 'aprem' : 'matin', slotRank = { matin: 0, jour: 1, aprem: 2 };
export const clash = (a, b) => a === 'jour' || b === 'jour' || a === b;
const byDay = (a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0;
export const lastDay = p => p.days.reduce((m, x) => x.d > m ? x.d : m, '');
export const isHere = (p, d) => p.days.some(x => x.d === d);
export const samePerson = (a, b) => a.user_id ? a.user_id === b.user_id : !!a.contractor_id && a.contractor_id === b.contractor_id;
// Une ligne par jour, du matin à l'après-midi
export const planRows = passages => passages.flatMap(p => p.days.map(x => ({ passage_id: p.id, project_id: p.project_id, user_id: p.user_id || null, contractor_id: p.contractor_id || null, day: x.d, slot: slotOf(x) })))
  .sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : slotRank[a.slot] - slotRank[b.slot]);
export const onDay = (passages, d) => passages.flatMap(p => p.days.filter(x => x.d === d).map(x => ({ p, s: slotOf(x) }))).sort((a, b) => slotRank[a.s] - slotRank[b.s]);
// À faire aujourd'hui : échéance du jour, ou son passage est là aujourd'hui
export const todayTask = (t, passages, today) => !t.done && (t.due_date === today || (!!t.passage_id && passages.some(p => p.id === t.passage_id && isHere(p, today))));
// « lun. 12 au mer. 14 janvier », « demain, le matin », « date à fixer »
export function daysWords(days, today) {
  if (!days.length) return 'date à fixer';
  const sorted = [...days].sort(byDay), half = x => SLOTS[slotOf(x)], groups = [];
  if (sorted.length === 1) return dayWord(sorted[0].d, today) + (half(sorted[0]) ? `, ${half(sorted[0])}` : '');
  sorted.forEach(x => { const g = groups[groups.length - 1], last = g && g[g.length - 1];
    if (g && slotOf(last) === slotOf(x) && (shift(last.d, 1) === x.d || (isOff(shift(last.d, 1)) && nextWorkday(last.d) === x.d))) g.push(x); else groups.push([x]); });
  const name = (d, month) => say(d, { weekday: 'short', day: 'numeric', ...(month ? { month: 'long' } : {}) }).replace(/ 1(?= |$)/, ' 1er');
  return groups.map((g, i) => { const a = g[0].d, b = g[g.length - 1].d, next = groups[i + 1]?.[0].d, month = !next || next.slice(0, 7) !== b.slice(0, 7);
    return (a === b ? name(b, month) : `${name(a, a.slice(0, 7) !== b.slice(0, 7))} au ${name(b, month)}`) + (half(g[0]) ? ` ${half(g[0])}` : ''); }).join(', ');
}
// Un intervenant à relancer : il a dit qu'il a fini, ou ses jours sont passés (le dernier jour compte à partir de 14 h)
export const toCheck = (p, today, hour) => !!p.contractor_id && (p.state === 'fini' || (p.state === 'prevu' && p.days.length > 0 && (lastDay(p) < today || (lastDay(p) === today && hour >= EVENING))));
// La tâche écrite toute seule quand un intervenant vient sans rien de noté, et la partie du chantier où elle va
const TRADE_NAMES = [[/elec/, 'Électricité'], [/plomb/, 'Plomberie'], [/peint/, 'Peinture'], [/carrel|parquet|solier/, 'Sols'], [/macon/, 'Gros œuvre'], [/demol/, 'Démolition'], [/plaqu|platr|placo/, 'Cloisons'], [/chauff/, 'Chauffage'], [/menuis/, 'Menuiserie'], [/couvr/, 'Couverture']];
export const tradeWork = trade => TRADE_NAMES.find(([re]) => re.test(plain(trade)))?.[1] || cap(String(trade || '').trim());
const autoTitle = p => tradeWork(p.trade) || 'Intervention';
const isAuto = (t, p) => !!p.contractor_id && !t.done && !t.details && (t.title === autoTitle(p) || t.title.startsWith(`${autoTitle(p)}, `) && / passage$/.test(t.title));

// Le brouillon d'un geste : on y change des passages, puis il rend l'envoi ({ items }), l'état d'après et de quoi tout remettre (undo).
// Un numéro unique, même sur un vieil iPhone (randomUUID n'existe qu'à partir d'iOS 15.4)
export const newId = () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16));
function draft(passages, todos) {
  const map = new Map(), tasksOf = p => todos.filter(t => t.passage_id === p.id);
  const edit = p => { if (!map.has(p.id)) map.set(p.id, { p, days: p.days.map(x => ({ d: x.d, s: slotOf(x) })), take: [], free: [], add: [], drop: [], fresh: false, gone: false }); return map.get(p.id); };
  const fresh = (who, project_id, more = {}) => { const p = { id: newId(), rev: null, project_id, user_id: who.user_id || null, contractor_id: who.contractor_id || null, name: who.name, trade: who.trade, state: 'prevu', days: [] };
    map.set(p.id, { p, days: [], take: [], free: [], add: [], drop: [], fresh: true, gone: false, ...more }); return map.get(p.id); };
  const open = c => [...tasksOf(c.p).filter(t => !t.done && !c.free.includes(t.id) && !c.drop.includes(t.id)), ...c.take.map(id => todos.find(t => t.id === id)).filter(t => t && !t.done), ...c.add];
  const daysOf = p => map.get(p.id)?.gone ? [] : map.get(p.id)?.days || p.days;
  const all = () => [...passages.filter(p => !map.get(p.id)?.gone).map(p => ({ ...p, days: daysOf(p) })), ...[...map.values()].filter(c => c.fresh && !c.gone).map(c => ({ ...c.p, days: c.days }))];
  const give = (c, ids) => ids.forEach(id => { const t = todos.find(x => x.id === id); if (!t || t.passage_id === c.p.id || c.take.includes(id)) return;
    const from = t.passage_id && passages.find(p => p.id === t.passage_id); if (from) { const o = edit(from); if (!o.free.includes(id)) o.free.push(id); }
    c.take.push(id); });
  function end() {
    // un passage de l'équipe qui n'a plus ni jour ni tâche à faire n'existe plus
    map.forEach(c => { if (!c.gone && !c.fresh && c.p.user_id && !c.days.length && !open(c).length) c.gone = true; });
    const list = [...map.values()].filter(c => !(c.fresh && c.gone)), who = p => p.user_id ? { user_id: p.user_id } : { contractor_id: p.contractor_id }, T = id => todos.find(t => t.id === id);
    const days = l => [...l].sort(byDay).map(x => ({ d: x.d, s: slotOf(x) })), again = id => { const t = T(id); return { id, title: t.title, step_id: t.step_id || null }; };
    const items = list.map(c => ({ id: c.p.id, seen: c.fresh ? null : c.p.rev, ...(c.gone ? { gone: true } : { project_id: c.p.project_id, ...who(c.p), days: days(c.days) }), ...(c.state ? { state: c.state } : {}),
      take: c.take, free: c.free.map(id => ({ id })), add: c.add, drop: c.drop.map(id => ({ id, at: T(id).updated_at })) }));
    // `res` : la réponse de la base, avec les nouveaux numéros
    const undo = res => { const rev = id => res.items.find(x => x.id === id)?.rev ?? null, own = id => T(id).passage_id ? { id } : { id, assigned_to: T(id).assigned_to || null }, steps = res.steps || [];
      return list.map(c => c.fresh ? { id: c.p.id, seen: rev(c.p.id), gone: true, free: c.take.map(own), drop: c.add.map(t => ({ id: t.id, at: res.at })), unstep: steps, unline: (res.lines || []).includes(c.p.id) }
        : { id: c.p.id, seen: c.gone ? null : rev(c.p.id), project_id: c.p.project_id, ...who(c.p), days: days(c.p.days), take: c.gone ? tasksOf(c.p).map(t => t.id).filter(id => !c.drop.includes(id)) : c.free, free: c.gone ? [] : c.take.map(own),
          add: c.drop.map(again), drop: c.gone ? [] : c.add.map(t => ({ id: t.id, at: res.at })), unstep: steps, ...(c.p.contractor_id ? { state: c.p.state } : {}) }); };
    return { items, undo, after: all(), touched: list.filter(c => !c.gone).map(c => ({ ...c.p, days: days(c.days), fresh: c.fresh })) };
  }
  return { edit, fresh, open, all, give, end };
}
// Placer. rows = [{ user_id ou contractor_id, project_id, d, s }] ; who = { name, trade, active } pour un intervenant.
// `added` : les jours vraiment ajoutés ({ user_id ou contractor_id, d, s }) ; rien à écrire = items vide.
// Sans `mode`, rend { busy } si quelqu'un de l'équipe est déjà pris ailleurs. mode : 'move' (on l'enlève de là-bas), 'keep' (seulement ce qui est libre), 'share' (matin là-bas, après-midi ici).
export function place({ passages, todos = [], rows, who = {}, take = [], add = [], mode = '', dr = null }) {
  const own = !dr; dr ||= draft(passages, todos);
  const busy = [], added = [], sorted = [...rows].sort((a, b) => !a.d ? 0 : byDay(a, b)); let first = null, done = 0;
  for (const r of sorted) {
    let want = r.s || 'jour';
    if (r.d && r.user_id) {
      const others = dr.all().filter(p => p.user_id === r.user_id && p.project_id !== r.project_id).flatMap(p => p.days.filter(x => x.d === r.d).map(x => ({ p, s: slotOf(x) }))), hit = others.filter(o => clash(o.s, want));
      if (hit.length && !mode) { hit.forEach(o => busy.push({ user_id: r.user_id, d: r.d, s: o.s, want, project_id: o.p.project_id, passage_id: o.p.id })); continue; }
      if (hit.length && mode !== 'move') {
        const all = hit.some(o => o.s === 'jour') || hit.length > 1;
        if (!all) { if (want !== 'jour') continue; want = otherHalf(hit[0].s); }                            // une moitié est libre
        else if (mode === 'share' && hit.length === 1) { const c = dr.edit(hit[0].p), x = c.days.find(y => y.d === r.d); want = want === 'jour' ? 'aprem' : want; x.s = otherHalf(want); }
        else continue;
      } else hit.forEach(o => { const c = dr.edit(o.p), x = c.days.find(y => y.d === r.d); if (o.s === 'jour' && want !== 'jour') x.s = otherHalf(want); else c.days = c.days.filter(y => y !== x); });
    }
    const near = p => !r.d ? (p.days.length ? 99 : 4) : !p.days.length ? 4 : Math.min(...p.days.map(x => Math.abs(Math.round((dateOf(x.d) - dateOf(r.d)) / 864e5))));
    const same = dr.all().filter(p => samePerson(p, r) && p.project_id === r.project_id && (r.user_id ? true : p.state === 'prevu'));
    const join = same.map(p => ({ p, n: near(p) })).filter(x => x.n <= 4).sort((a, b) => a.n - b.n)[0]?.p;
    const c = join ? dr.edit(join) : dr.fresh({ name: r.name ?? who.name, trade: r.trade ?? who.trade, user_id: r.user_id, contractor_id: r.contractor_id }, r.project_id);
    const put = s => added.push({ ...(r.user_id ? { user_id: r.user_id } : { contractor_id: r.contractor_id }), d: r.d, s });
    if (!r.d) { if (!join) put(want); } else { const x = c.days.find(y => y.d === r.d); if (!x) { c.days.push({ d: r.d, s: want }); put(want); } else if (x.s !== want && x.s !== 'jour') { x.s = 'jour'; put(want); } }
    first ||= c; done++;
  }
  if (busy.length) return { busy };
  if (!first || (own && !added.length && !take.length && !add.length)) return { items: [], done: 0, added };
  dr.give(first, take); first.add.push(...add.map(t => ({ id: t.id || newId(), title: t.title, step_id: t.step_id || null, ...(t.step_name ? { step_name: t.step_name } : {}) })));
  const out = dr.end();
  // un intervenant qui vient pour la première fois sans tâche : une tâche au nom de son métier
  out.items.forEach((it, i) => { const c = out.touched.find(p => p.id === it.id); if (!c?.fresh || !c.contractor_id || it.take.length || it.add.length) return;
    const n = passages.filter(p => samePerson(p, c) && p.project_id === c.project_id).length + 1, step = tradeWork(c.trade); it.add.push({ id: newId(), title: autoTitle(c) + (n > 1 ? `, ${n}e passage` : ''), step_id: null, ...(step ? { step_name: step } : {}) }); });
  return { ...out, done, added };
}
// Changer les jours ou les tâches d'un passage. want = { days, take, free, add, drop, state }
export function change({ passages, todos = [], p, want = {}, mode = '', other = null }) {
  const dr = draft(passages, todos), c = dr.edit(p);
  if (want.days) {
    const kept = want.days.filter(x => p.days.some(y => y.d === x.d && slotOf(y) === slotOf(x))), more = want.days.filter(x => !kept.includes(x)), busy = [];
    c.days = kept.map(x => ({ d: x.d, s: slotOf(x) }));
    if (p.user_id) more.forEach(x => dr.all().filter(q => q.user_id === p.user_id && q.id !== p.id).forEach(q => q.days.filter(y => y.d === x.d && clash(slotOf(y), slotOf(x))).forEach(y => {
      if (mode !== 'move') return busy.push({ user_id: p.user_id, d: x.d, s: slotOf(y), want: slotOf(x), project_id: q.project_id, passage_id: q.id });
      const o = dr.edit(q), z = o.days.find(k => k.d === x.d); if (slotOf(z) === 'jour' && slotOf(x) !== 'jour') z.s = otherHalf(slotOf(x)); else o.days = o.days.filter(k => k !== z); })));
    if (busy.length) return { busy };
    c.days.push(...more.map(x => ({ d: x.d, s: slotOf(x) })));
  }
  c.free.push(...(want.free || [])); c.drop.push(...(want.drop || [])); c.add.push(...(want.add || []).map(t => ({ step_id: null, ...t, id: t.id || newId() }))); dr.give(c, want.take || []);
  if (want.state) c.state = want.state;
  if (want.gone) c.gone = true;
  other?.(dr, c);
  return dr.end();
}
export const removeDay = ({ passages, todos, p, d }) => change({ passages, todos, p, want: { days: p.days.filter(x => x.d !== d) } });
// Retirer les jours à venir ; ce qui est passé reste. `from` = premier jour enlevé
const cut = (dr, c, todos, from) => { const p = c.p, past = p.days.filter(x => x.d < from), mine = todos.filter(t => t.passage_id === p.id && !t.done);
  if (!past.length) { c.gone = true; c.drop.push(...mine.filter(t => isAuto(t, p)).map(t => t.id)); } else { c.days = past.map(x => ({ d: x.d, s: slotOf(x) })); if (p.user_id) c.free.push(...mine.map(t => t.id)); } };
export const dropFuture = ({ passages, todos = [], p, from }) => change({ passages, todos, p, other: (dr, c) => cut(dr, c, todos, from) });
// Quelqu'un de l'équipe reprend les jours à venir et les tâches qui restent
export function replaceBy({ passages, todos = [], p, user_id, from }) {
  const dr = draft(passages, todos), days = p.days.filter(x => x.d >= from), left = todos.filter(t => t.passage_id === p.id && !t.done).map(t => t.id);
  cut(dr, dr.edit(p), todos, from);
  return place({ passages, todos, dr, take: left, rows: (days.length ? days : [{}]).map(x => ({ user_id, project_id: p.project_id, d: x.d, s: x.d ? slotOf(x) : 'jour' })) });
}

// Enlever quelqu'un d'une journée, où qu'il soit
export function clearDay({ passages, todos = [], user_id, d }) { const dr = draft(passages, todos); passages.filter(p => p.user_id === user_id && isHere(p, d)).forEach(p => { const c = dr.edit(p); c.days = c.days.filter(x => x.d !== d); }); return dr.end(); }
// Un chantier se termine : ce qui était encore prévu s'en va
export function clearSite({ passages, todos = [], site, from }) { const dr = draft(passages, todos), list = passages.filter(p => p.project_id === site && p.state !== 'verifie' && p.days.some(x => x.d >= from)); list.forEach(p => cut(dr, dr.edit(p), todos, from)); return { ...dr.end(), count: new Set(list.flatMap(p => p.days.filter(x => x.d >= from).map(x => x.d))).size }; }
// Un intervenant doit revenir, on ne sait pas quand. `days` : les jours où il est vraiment venu ; ce qui reste passe dans un passage « date à fixer »
export function unsure({ passages, todos = [], p, days }) {
  if (!days.length) return change({ passages, todos, p, want: { days: [], state: 'prevu' } });
  const dr = draft(passages, todos), c = dr.edit(p), n = dr.fresh(p, p.project_id), left = dr.open(c).map(t => t.id); c.days = days.map(x => ({ d: x.d, s: slotOf(x) })); c.state = 'verifie';
  if (left.length) dr.give(n, left); else { const k = passages.filter(x => samePerson(x, p) && x.project_id === p.project_id).length + 1, step = tradeWork(p.trade); n.add.push({ id: newId(), title: `${autoTitle(p)}, ${k}e passage`, step_id: null, ...(step ? { step_name: step } : {}) }); }
  return dr.end();
}
// Le premier jour qu'on peut encore changer : aujourd'hui avant 14 h, demain ensuite
export const fromDay = (today, hour) => hour < EVENING ? today : shift(today, 1);

// ---------- Décaler ----------
// gap = { week: n } garde le jour de la semaine ; { work: n } compte en jours travaillés
export function gapBetween(a, b) {
  const n = Math.round((dateOf(b) - dateOf(a)) / 864e5); if (n % 7 === 0) return { week: n / 7 };
  let k = 0, d = a; while (d !== b) { d = shift(d, Math.sign(n)); if (!isOff(d)) k += Math.sign(n); } return { work: k || Math.sign(n) };
}
const walk = (d, n) => { while (n) { d = shift(d, Math.sign(n)); if (!isOff(d)) n -= Math.sign(n); } return d; };
export function slide(days, from, gap, min = from) {
  const out = days.filter(x => x.d < from).map(x => ({ d: x.d, s: slotOf(x) })), moved = days.filter(x => x.d >= from).sort(byDay);
  moved.forEach(x => { let d = gap.week != null ? shift(x.d, gap.week * 7) : walk(x.d, gap.work); const wasOff = isOff(x.d) && gap.week != null;
    while (d < min || (isOff(d) && !wasOff) || out.some(y => y.d === d)) d = nextWorkday(d); out.push({ d, s: slotOf(x) }); });
  return out.sort(byDay);
}
// Tout un chantier. `pick` : les passages choisis. Rend une ligne par passage ({ p, days, hit }) et l'envoi pour ceux qui peuvent bouger ;
// un passage gêné (déjà pris ailleurs) ne bouge pas.
export function shiftSite({ passages, todos = [], site, from, gap, pick = null }) {
  const rows = passages.filter(p => p.project_id === site && p.state !== 'verifie' && p.days.some(x => x.d >= from)).map(p => ({ p, days: slide(p.days, from, gap), hit: null })).map(r => ({ ...r, still: planRows([r]).every((x, i) => x.day === planRows([r.p])[i].day) })), on = r => !r.hit && !r.still && (!pick || pick.has(r.p.id));
  const look = r => { if (!r.p.user_id) return null; const now = passages.map(q => ({ q, days: rows.find(x => x.p === q && x !== r && on(x))?.days || q.days }));
    for (const { q, days } of now) if (q !== r.p && q.user_id === r.p.user_id) for (const x of r.days) { const y = days.find(z => z.d === x.d && clash(slotOf(z), x.s)); if (y) return { d: x.d, project_id: q.project_id }; } return null; };
  for (let again = true; again;) { again = false; for (const r of rows) if (!r.hit) { const hit = look(r); if (hit) { r.hit = hit; again = true; } } }
  const dr = draft(passages, todos); rows.filter(on).forEach(r => { dr.edit(r.p).days = r.days; });
  return { rows, ...dr.end() };
}
// La semaine d'avant, pour l'équipe seulement : quelqu'un qui a déjà quelque chose ce jour-là n'est pas touché
export function copyWeek({ passages, todos = [], members, projects, monday, today }) {
  const old = planRows(passages).filter(r => r.user_id && r.day >= shift(monday, -7) && r.day < monday), busy = (u, d) => passages.some(p => p.user_id === u && isHere(p, d));
  const rows = old.map(r => ({ user_id: r.user_id, project_id: r.project_id, d: shift(r.day, 7), s: r.slot })).filter(r => r.d >= today && !isOff(r.d) && !busy(r.user_id, r.d)
    && members.some(m => m.id === r.user_id && m.status === 'active') && projects.some(p => p.id === r.project_id && isOpen(p)));
  return { ...place({ passages, todos, rows, mode: 'keep' }), people: new Set(rows.map(r => r.user_id)).size };
}

// Qui n'a pas de chantier le jour visé, et ce qu'on peut recopier du dernier jour travaillé. `off` : noté absent ce jour-là
export function teamPlan({ members, projects, assignments, today, hour, off = () => false }) {
  if (isOff(today)) return null;
  const target = hour < EVENING ? today : nextWorkday(today), from = shift(today, -14), rows = assignments.filter(a => a.user_id);
  const active = members.filter(m => m.status === 'active');
  const has = (id, d) => rows.filter(a => a.user_id === id && a.day === d);
  const missing = active.filter(m => !has(m.id, target).length && !off(m.id, target) && rows.some(a => a.user_id === m.id && a.day >= from && a.day < target));
  if (!missing.length) return null;
  let source = null;
  for (let n = 1; n <= 7 && !source; n++) { const d = shift(target, -n); if (missing.some(m => has(m.id, d).length)) source = d; }
  const out = [], skipped = [];
  missing.forEach(m => {
    const then = source ? has(m.id, source) : []; let why = then.length ? '' : 'nothing', end = null, n = 0;
    then.forEach(a => {
      const p = projects.find(x => x.id === a.project_id);
      if (!p || !isOpen(p)) { why ||= 'over'; return; }
      // un chantier en retard sur sa date continue : si la personne y était déjà après la fin prévue, on recopie
      if (p.end_date && target > p.end_date && source <= p.end_date) { why ||= 'late'; end = p.end_date; return; }
      if (p.start_date && target < p.start_date) { why ||= 'early'; return; }
      out.push({ user_id: m.id, project_id: p.id, s: slotOf(a) }); n++;
    });
    if (!n) skipped.push({ id: m.id, why, ...(end ? { end } : {}) });
  });
  return { target, source, missing: missing.map(m => m.id), rows: out, skipped };
}
// Ce qu'un changement entraîne, écrit avant de le faire : un chantier qui se retrouve sans personne, ou un jour hors de ses dates
export function effects({ before, after, projects, today, dest = null, days = [] }) {
  const out = [], rows = planRows(before), now = planRows(after), alone = new Map();
  rows.filter(r => r.day >= today && !now.some(x => x.day === r.day && x.project_id === r.project_id)).forEach(r => { const p = projects.find(x => x.id === r.project_id);
    if (p && isOpen(p) && inDates(p, r.day) && p.id !== dest) { const l = alone.get(p.name) || []; if (!l.includes(r.day)) l.push(r.day); alone.set(p.name, l); } });
  alone.forEach((l, name) => out.push(l.length > 2 ? `${name} n'aura plus personne ${l.length} jours.` : `${name} n'aura plus personne ${list(l.map(d => dayWord(d, today)))}.`));
  const p = dest && projects.find(x => x.id === dest);
  if (p?.start_date && days.some(d => d < p.start_date)) out.push(`${p.name} commence le ${dayMonth(p.start_date, today)}.`);
  if (p?.end_date && days.some(d => d > p.end_date)) out.push(`${p.name} ${p.end_date < today ? 'devait' : 'doit'} finir le ${dayMonth(p.end_date, today)}.`);
  return out;
}

// ---------- La file : une seule chose à la fois, toujours dans le même ordre ----------
// data : { todos, materials, messages (non lus), members, projects, passages, assignments (les passages, une ligne par jour), failed: Set, later: {clé: jour}, split: Set }
// `later` : « Plus tard » par carte, et article par article pour les commandes ; `hold:` = cachée jusqu'à demain sans avoir été mise de côté.
// Rend toutes les cartes, dans l'ordre ; c'est l'écran qui s'arrête à cinq par passage.
export const pressing = m => !!m.gc;
const sameShop = t => String(t || '').trim().toLowerCase().replace(/\s+/g, ' ');
export function buildQueue(data, { today, hour }, role) {
  if (!['admin', 'chef'].includes(role)) return [];
  const { todos = [], materials = [], messages = [], projects = [], passages = [], failed = new Set(), later = {}, split = new Set() } = data, out = [];
  const oops = (table, b) => out.push({ key: `err:${table}`, kind: 'error', table, b });
  const open = projects.filter(isOpen);

  // une entreprise qui démarre : d'abord un chantier, puis ce qu'il y a à y faire
  if (failed.has('projects')) oops('projects', 'projects');
  else if (!projects.length) out.push({ key: 'start:project', kind: 'start-project', b: 'projects' });
  else if (open.length && !failed.has('todos') && !todos.length) out.push({ key: 'start:tasks', kind: 'start-tasks', b: `site:${open[0].id}`, project: open[0].id });

  // une annonce de GestChantier se lit d'abord ; les messages de l'équipe à la fin
  const mail = failed.has('announcements') ? [] : [...messages].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).map(m => ({ key: `msg:${m.id}`, kind: 'msg', b: 'messages', id: m.id, first: pressing(m) }));
  const post = first => mail.filter(c => c.first === first).forEach(({ first: _, ...c }) => out.push(c));
  post(true);

  // 1. l'équipe à placer
  if (failed.has('assignments') || failed.has('members')) oops(failed.has('assignments') ? 'assignments' : 'members', 'planning');
  else if (!failed.has('projects')) { const plan = teamPlan({ ...data, members: data.members || [], projects, assignments: data.assignments || [], today, hour, off: (id, d) => !!later[`off:${id}:${d}`] }); if (plan) out.push({ key: `team:${plan.target}`, kind: 'team', b: 'planning', plan }); }

  // 1 bis. les intervenants dont les jours sont passés, ou qui ont dit avoir fini : c'est bon ?
  const check = failed.has('assignments') || failed.has('projects') ? [] : passages.filter(p => toCheck(p, today, hour) && projects.some(x => x.id === p.project_id && isOpen(x))).sort((a, b) => lastDay(a) < lastDay(b) ? -1 : 1);
  check.forEach(p => out.push({ key: `passage:${p.id}`, kind: 'passage', b: `site:${p.project_id}`, id: p.id }));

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
  else sortTodos(todos.filter(t => !t.done && !check.some(p => p.id === t.passage_id) && t.due_date && (t.due_date < today || (t.due_date === today && hour >= EVENING))))
    .forEach(t => out.push({ key: `todo:${t.id}`, kind: 'todo', b: 'todos', id: t.id, late: t.due_date < today }));

  // 6. les messages de l'équipe, du plus ancien au plus récent
  if (failed.has('announcements')) oops('announcements', 'messages');
  else post(false);

  return out.filter(c => later[c.key] !== today && later[`hold:${c.key}`] !== today);
}
// Ce qu'une carte met de côté : chaque article pour une commande, la carte elle-même sinon
export const laterKeys = c => c.kind === 'order' ? c.items.map(id => `order:${id}`) : [c.key];
// Combien de choses ont vraiment été mises de côté par la personne, et reviendront demain
export function setAside(data, when, role) {
  const later = data.later || {}, hold = Object.fromEntries(Object.entries(later).filter(([k]) => k.startsWith('hold:')));
  return buildQueue({ ...data, later: hold }, when, role).reduce((n, c) => n + laterKeys(c).filter(k => later[k] === when.today).length, 0);
}

// ---------- Partagé avec la page de l'intervenant ----------
// Un numéro à composer : « +33 (0)6 12... » s'appelle sans ce zéro
export const dial = phone => String(phone || '').replace(/^(\s*(?:\+|00)[\d\s.]*)\(\s*0\s*\)/, '$1').replace(/[^0-9+]/g, '');
// Une photo réduite et redessinée (1600 px, JPEG) : légère, et sans le lieu que le téléphone y cache
export async function shrinkPhoto(file, max = 1600, quality = 0.82) {
  let pic, url = '';
  try { pic = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch (e) {                                   // vieux Safari, ou format que createImageBitmap ne lit pas
    url = URL.createObjectURL(file); pic = new Image();
    try { await new Promise((ok, ko) => { pic.onload = ok; pic.onerror = () => ko(new Error('image')); pic.src = url; }); } catch (x) { URL.revokeObjectURL(url); throw x; }
  }
  const w = pic.naturalWidth || pic.width, h = pic.naturalHeight || pic.height, k = Math.min(1, max / Math.max(w, h)), canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * k)); canvas.height = Math.max(1, Math.round(h * k));
  canvas.getContext('2d').drawImage(pic, 0, 0, canvas.width, canvas.height); pic.close?.(); if (url) URL.revokeObjectURL(url);
  return new Promise((ok, ko) => canvas.toBlob(b => b ? ok(b) : ko(new Error('image')), 'image/jpeg', quality));
}

// ============================================================
// Comptabilité : les justificatifs du patron (tickets, factures en photo)
// ============================================================
export const RECEIPT_KINDS = [['carburant', 'Carburant'], ['repas', 'Repas'], ['perso', 'Perso'], ['achat', 'Achat ponctuel'], ['entretien', 'Entretien locaux / véhicules'], ['administratif', 'Administratif']];
export const receiptKind = k => (RECEIPT_KINDS.find(x => x[0] === k) || [k, 'Autre'])[1];
// Un montant tapé au clavier : « 84,30 » → 84.3 ; rien → null ; illisible → NaN
export function parseAmount(s) {
  const t = String(s ?? '').replace(/[\s\u00a0\u202f€]/g, '');
  return !t ? null : /^\d{1,6}([.,]\d{1,2})?$/.test(t) ? Number(t.replace(',', '.')) : NaN;
}
const hasAmount = r => r.amount != null && r.amount !== '' && Number.isFinite(Number(r.amount));
// « 1 234,50 € », toujours écrit pareil (à l'écran comme dans le PDF)
export const euros = n => { if (n == null || n === '' || !Number.isFinite(Number(n))) return '';
  const c = Math.round(Number(n) * 100); return `${String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+$)/g, ' ')},${pad(c % 100)} €`; };
// Les totaux, comptés en centimes : par type (dans l'ordre des types), puis en tout. `missing` : ceux qui n'ont pas de montant.
export function receiptTotals(rows) {
  const sum = l => l.filter(hasAmount).reduce((s, r) => s + Math.round(Number(r.amount) * 100), 0) / 100, miss = l => l.filter(r => !hasAmount(r)).length;
  const byKind = RECEIPT_KINDS.map(([kind, label]) => { const l = rows.filter(r => r.kind === kind); return { kind, label, n: l.length, sum: sum(l), missing: miss(l) }; }).filter(k => k.n);
  return { n: rows.length, sum: sum(rows), missing: miss(rows), byKind };
}
// Une période à envoyer au comptable : un mois « 2027-03 », un trimestre « 2027-T1 », une année « 2027 »
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const monthEnd = (y, m) => pad(new Date(Date.UTC(y, m, 0)).getUTCDate());
export function period(key) {
  let m = /^(\d{4})-(\d{2})$/.exec(key || '');
  if (m) { const y = +m[1], mo = +m[2]; return mo < 1 || mo > 12 ? null : { key, from: `${key}-01`, to: `${key}-${monthEnd(y, mo)}`, label: `${MOIS[mo - 1]} ${y}` }; }
  m = /^(\d{4})-T([1-4])$/.exec(key || '');
  if (m) { const y = +m[1], q = +m[2], a = q * 3 - 2, b = q * 3;
    return { key, from: `${y}-${pad(a)}-01`, to: `${y}-${pad(b)}-${monthEnd(y, b)}`, label: `${q === 1 ? '1er' : q + 'e'} trimestre ${y} (${MOIS[a - 1]} à ${MOIS[b - 1]})` }; }
  return /^\d{4}$/.test(key || '') ? { key, from: `${key}-01-01`, to: `${key}-12-31`, label: `année ${key}` } : null;
}
export const monthShift = (ym, n) => { const [y, m] = ym.split('-').map(Number), t = y * 12 + m - 1 + n; return `${Math.floor(t / 12)}-${pad(t % 12 + 1)}`; };
// Ce qu'on propose d'envoyer : ce mois, le mois dernier, ce trimestre, le précédent, cette année, l'an dernier
export function periodChoices(today) {
  const ym = today.slice(0, 7), y = +today.slice(0, 4), q = Math.ceil(+today.slice(5, 7) / 3);
  return [ym, monthShift(ym, -1), `${y}-T${q}`, q === 1 ? `${y - 1}-T4` : `${y}-T${q - 1}`, String(y), String(y - 1)].map(period);
}

// ---- Le PDF pour le comptable : écrit ici, sans bibliothèque (aucun script extérieur n'est permis) ----
// Largeur, hauteur et nombre de couleurs d'une photo JPEG, lus dans le fichier ; null si ce n'en est pas une
export function jpegSize(b) {
  if (!b || b.length < 4 || b[0] !== 0xFF || b[1] !== 0xD8) return null;
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xFF) return null;
    const k = b[i + 1];
    if (k === 0xFF) { i++; continue; }
    if (k === 0x01 || (k >= 0xD0 && k <= 0xD8)) { i += 2; continue; }
    if (k >= 0xC0 && k <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(k)) return { w: (b[i + 7] << 8) | b[i + 8], h: (b[i + 5] << 8) | b[i + 6], n: b[i + 9] };
    const len = (b[i + 2] << 8) | b[i + 3]; if (len < 2) return null;
    i += 2 + len;
  }
  return null;
}
// Le texte dans l'alphabet du PDF (WinAnsi) : une ligne, sans retour ; ce qu'il ne sait pas écrire devient « ? »
const WIN = { '€': 128, '‚': 130, '„': 132, '…': 133, 'Š': 138, 'Œ': 140, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '™': 153, 'š': 154, 'œ': 156, 'ž': 158, 'Ÿ': 159 };
const WIN_BACK = new Set(Object.values(WIN));
const pdfChars = s => [...String(s ?? '').replace(/[\s\u00a0\u202f]+/g, ' ').trim()].map(ch => { const c = ch.codePointAt(0);
  return WIN[ch] ? String.fromCharCode(WIN[ch]) : (c >= 32 && c <= 126) || (c >= 161 && c <= 255) || WIN_BACK.has(c) ? ch : '?'; }).join('');
const pdfStr = s => '(' + s.replace(/[\\()]/g, '\\$&') + ')';
// Largeur d'un texte en Helvetica : les vraies largeurs de la police (millièmes du corps), de l'espace à « ~ », puis les signes à part.
// Une lettre accentuée a la largeur de sa lettre. Sans cela, un texte plein de « @ » ou de « — » débordait sur le montant.
const W_ASCII = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015,
  667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333,
  556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const W_MORE = { 128: 556, 130: 222, 132: 333, 133: 1000, 138: 667, 140: 1000, 142: 611, 145: 222, 146: 222, 147: 333, 148: 333, 149: 350, 150: 556, 151: 1000, 153: 1000, 154: 500, 156: 944, 158: 500, 159: 667,
  161: 333, 166: 260, 168: 333, 169: 737, 170: 370, 171: 556, 172: 584, 174: 737, 175: 333, 176: 400, 177: 584, 178: 333, 179: 333, 180: 333, 182: 537, 183: 278, 184: 333, 185: 333, 186: 365, 187: 556, 188: 834, 189: 834, 190: 834, 191: 611,
  198: 1000, 208: 722, 215: 584, 216: 778, 222: 667, 223: 611, 230: 889, 240: 556, 247: 584, 248: 611, 254: 556 };
const glyph = ch => { const c = ch.charCodeAt(0); if (c >= 32 && c <= 126) return W_ASCII[c - 32]; if (W_MORE[c]) return W_MORE[c];
  const base = ch.normalize('NFD').charCodeAt(0); return base !== c && base >= 65 && base <= 122 ? W_ASCII[base - 32] : 556; };
// en gras, les chiffres gardent leur largeur (les montants s'alignent) ; les lettres sont un peu plus larges
const textW = (s, size, bold) => [...s].reduce((n, ch) => n + glyph(ch), 0) * size / 1000 * (bold && /[^\d ,.\x80]/.test(s) ? 1.08 : 1);
const fit = (s, max, size) => { let t = pdfChars(s); if (textW(t, size) <= max) return t; while (t && textW(t + '\x85', size) > max) t = t.slice(0, -1); return t.trimEnd() + '\x85'; };
const wrap = (s, max, size, lines) => { const out = []; let cur = '';
  for (let word of pdfChars(s).split(' ')) {
    while (textW(word, size) > max) { let k = word.length; while (k > 1 && textW(word.slice(0, k), size) > max) k--; if (cur) { out.push(cur); cur = ''; } out.push(word.slice(0, k)); word = word.slice(k); }
    if (cur && textW(cur + ' ' + word, size) > max) { out.push(cur); cur = word; } else cur = cur ? cur + ' ' + word : word;
  }
  if (cur) out.push(cur);
  return out.length > lines ? [...out.slice(0, lines - 1), fit(out[lines - 1] + ' ' + out[lines], max, size).replace(/\x85?$/, '\x85')] : out; };
// rows : { kind, day, note, amount, created_at, jpeg } ; jpeg : les octets de la photo, ou null si elle n'a pas pu être lue.
// Rend les octets du PDF : une page de résumé (totaux par type, liste), puis une page par justificatif, dans l'ordre des dates.
export function receiptsPdf({ company, label, made, rows, first = 0 }) {   // first : combien de justificatifs dans les PDF d'avant (numérotation à la suite)
  const PW = 595, PH = 842, M = 40, pages = [];   // A4, en points
  let cur = null, y = 0;
  const page = () => { cur = { ops: [], imgs: [] }; pages.push(cur); y = PH - M - 12; };
  const text = (x, at, s, { size = 10, bold = false, right = false, gray = 0 } = {}) => { const t = pdfChars(s); if (!t) return;
    cur.ops.push(`BT ${gray} g /F${bold ? 2 : 1} ${size} Tf ${(right ? x - textW(t, size, bold) : x).toFixed(1)} ${at.toFixed(1)} Td ${pdfStr(t)} Tj ET`); };
  const rule = (at, g = .75) => cur.ops.push(`${g} G 0.5 w ${M} ${at.toFixed(1)} m ${PW - M} ${at.toFixed(1)} l S`);
  const fr = d => String(d || '').slice(0, 10).split('-').reverse().join('/');
  const list = [...rows].sort((a, b) => String(a.day).localeCompare(String(b.day)) || String(a.created_at || '').localeCompare(String(b.created_at || '')));
  const tot = receiptTotals(list), B = { bold: true };

  // ---- le résumé ----
  page();
  text(M, y - 4, 'Justificatifs', { size: 20, bold: true }); y -= 28;
  text(M, y, fit(company, PW - 2 * M, 13), { size: 13 }); y -= 18;
  text(M, y, `${cap(label)} · ${tot.n} justificatif${tot.n > 1 ? 's' : ''}`, { size: 11 }); y -= 15;
  text(M, y, `Document préparé le ${fr(made)} avec GestChantier. Montants TTC saisis par l'entreprise, à vérifier sur les pièces.`, { size: 8.5, gray: .4 }); y -= 28;
  if (!tot.n) text(M, y, 'Aucun justificatif sur cette période.', { size: 11 });
  else {
    text(M, y, 'Par type', { size: 12, bold: true }); text(PW - M - 110, y, 'Nombre', { right: true, gray: .4 }); text(PW - M, y, 'Total', { right: true, gray: .4 }); y -= 7; rule(y); y -= 15;
    tot.byKind.forEach(k => { text(M, y, k.label); text(PW - M - 110, y, String(k.n), { right: true }); text(PW - M, y, k.n > k.missing ? euros(k.sum) : '\u2014', { right: true }); y -= 15; });
    rule(y + 9); y -= 6; text(M, y, 'Total', B); text(PW - M - 110, y, String(tot.n), { ...B, right: true }); text(PW - M, y, tot.n > tot.missing ? euros(tot.sum) : '\u2014', { ...B, right: true }); y -= 15;
    if (tot.missing) { text(M, y, `${tot.missing} sans montant saisi : à lire sur la pièce.`, { size: 9, gray: .4 }); y -= 13; }
    y -= 16;
    const head = () => { text(M, y, 'N°', B); text(M + 30, y, 'Date', B); text(M + 95, y, 'Type', B); text(M + 250, y, 'Description', B); text(PW - M, y, 'Montant', { ...B, right: true }); y -= 7; rule(y); y -= 14; };
    head();
    list.forEach((r, i) => { if (y < M + 24) { page(); head(); }
      text(M, y, String(i + 1 + first)); text(M + 30, y, fr(r.day)); text(M + 95, y, fit(receiptKind(r.kind), 150, 10)); text(M + 250, y, fit(r.note, 190, 10)); text(PW - M, y, euros(r.amount), { right: true }); y -= 15; });
  }
  // ---- une page par justificatif ----
  list.forEach((r, i) => { page();
    text(M, y, `N° ${i + 1 + first} · ${fr(r.day)} · ${receiptKind(r.kind)}`, { size: 13, bold: true }); text(PW - M, y, euros(r.amount), { size: 13, bold: true, right: true }); y -= 9; rule(y); y -= 17;
    wrap(r.note, PW - 2 * M, 10.5, 6).forEach(l => { text(M, y, l, { size: 10.5 }); y -= 14; });
    const s = jpegSize(r.jpeg);
    if (!s || !s.w || !s.h || ![1, 3].includes(s.n)) { text(M, y - 10, "Photo illisible : elle n'a pas pu être jointe.", { size: 10, gray: .4 }); return; }
    const bw = PW - 2 * M, bh = y - 4 - (M + 18), k = Math.min(bw / s.w, bh / s.h), w = s.w * k, h = s.h * k, name = `Im${cur.imgs.length + 1}`;
    cur.imgs.push({ name, ...s, data: r.jpeg });
    cur.ops.push(`q ${w.toFixed(1)} 0 0 ${h.toFixed(1)} ${(M + (bw - w) / 2).toFixed(1)} ${(y - 4 - h).toFixed(1)} cm /${name} Do Q`); });

  // ---- le fichier ----
  const objs = [null, null, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];   // 1 : catalogue, 2 : pages, 3 et 4 : polices
  const add = o => objs.push(o);   // rend le numéro de l'objet
  const kids = pages.map((p, i) => { cur = p;
    text(M, M - 12, fit(`GestChantier · ${company} · ${label}`, PW - 2 * M - 80, 8), { size: 8, gray: .5 }); text(PW - M, M - 12, `page ${i + 1} / ${pages.length}`, { size: 8, gray: .5, right: true });
    const xo = p.imgs.map(im => `/${im.name} ${add([`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /${im.n === 1 ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.data.length} >>\nstream\n`, im.data, '\nendstream'])} 0 R`).join(' ');
    const body = p.ops.join('\n'), c = add(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
    return add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xo ? ` /XObject << ${xo} >>` : ''} >> /Contents ${c} 0 R >>`); });
  objs[0] = '<< /Type /Catalog /Pages 2 0 R >>'; objs[1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map(k => `${k} 0 R`).join(' ')}] >>`;
  const info = add(`<< /Title ${pdfStr(pdfChars(`Justificatifs ${label} - ${company}`))} /Producer (GestChantier) >>`);
  const chunks = [], offs = []; let pos = 0;
  const put = b => { const u = typeof b === 'string' ? Uint8Array.from(b, ch => ch.charCodeAt(0) & 255) : b; chunks.push(u); pos += u.length; };
  put('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  objs.forEach((o, i) => { offs.push(pos); put(`${i + 1} 0 obj\n`); [].concat(o).forEach(put); put('\nendobj\n'); });
  const xref = pos;
  put(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(pos); let at = 0; chunks.forEach(c => { out.set(c, at); at += c.length; });
  return out;
}
