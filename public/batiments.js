// ============================================================
// LES BÂTIMENTS DU VILLAGE : un dessin par métier de bureau, qui montre ce qui se passe dans l'entreprise
// ============================================================
// Rien ici ne lit ni n'écrit : on donne des nombres, on reçoit un dessin. Testable sans navigateur.
// Chaque bâtiment se dessine depuis son coin haut gauche (0, 0), à la taille dite dans SIZE ; villageSvg le pose à sa place.
// Un nombre inconnu (pas lu) se donne `null` : le dessin reste neutre, il ne dit jamais « zéro » à tort.
// Les couleurs qui suivent le thème clair ou sombre sont des classes (v-wall, v-win…), les autres sont fixes.

export const SIZE = { accounting: [84, 71], todos: [110, 81], planning: [100, 81], materials: [76, 79], tools: [72, 79], team: [74, 71], rewards: [84, 71] };
// ce que chaque dessin sait montrer au plus ; au-delà, l'étiquette et la fiche donnent le compte exact
export const MOST = { tickets: 6, notes: 8, crates: 8, tools: 5, helmets: 8 };

export const many = (n, f) => Array.from({ length: Math.max(0, n) }, (_, i) => f(i)).join('');
const cap = (n, most) => Math.max(0, Math.min(most, Math.round(Number(n) || 0)));
const box = (x, y, w, h, fill, r = 0, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${/^v-/.test(fill) ? `class="${fill}"` : `fill="${fill}"`}${more}/>`;
const path = (d, fill, more = '') => `<path d="${d}" ${/^v-/.test(fill) ? `class="${fill}"` : `fill="${fill}"`}${more}/>`;
const line = (d, stroke, w = 1) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const shade = (w, y) => `<ellipse class="v-shadow" cx="${w / 2}" cy="${y}" rx="${w / 2 + 4}" ry="5.5"/>`;
const pane = (x, y, w, h) => box(x - 2.5, y - 2.5, w + 5, h + 5, 'v-glow', 3) + box(x, y, w, h, 'v-win', 1.2);
const wall = (x, y, w, h) => box(x, y, w, h, 'v-wall') + box(x, y + h - 4, w, 4, 'v-wall2');
const WOOD = '#c98a4b', WOOD_D = '#8a5a2b', GOLD = '#fbbf24', GOLD_D = '#d97706';

// ---------- Comptabilité : une petite banque ; le ticket qui sort de la façade s'allonge à chaque justificatif du mois ----------
const accounting = ({ tickets = null } = {}) => {
  const n = tickets == null ? 1 : cap(tickets, MOST.tickets), h = 7 + 3.6 * n, y = 35;
  const roll = tickets === 0 ? '' : `<g data-ticket="${tickets == null ? '?' : n}">${path(`M34 ${y} h16 v${h} l-2 2.4 -2 -2.4 -2 2.4 -2 -2.4 -2 2.4 -2 -2.4 -2 2.4 -2 -2.4 z`, '#ffffff', ' stroke="#94a3b8" stroke-width=".7"')}${many(tickets == null ? 0 : n, i => `<g data-line>${box(36.2, y + 4 + 3.6 * i, 6.4, 1.5, '#94a3b8', .6)}${box(44.6, y + 4 + 3.6 * i, 3.4, 1.5, '#10b981', .6)}</g>`)}</g>`;
  return shade(84, 70)
    + box(10, 30, 64, 34, 'v-wall') + box(6, 62, 72, 4, 'v-wall2') + box(2, 66, 80, 5, 'v-stone', 1)
    + pane(21.3, 39, 3, 15) + pane(59.7, 39, 3, 15)
    + many(4, i => { const x = [12.5, 26.5, 51.5, 65.5][i]; return box(x, 32, 6, 30, 'v-wall2') + box(x + 1.2, 32, 1.4, 30, 'v-wall') + box(x - 1, 31, 8, 2.4, 'v-stone', .6) + box(x - 1, 60, 8, 2.4, 'v-stone', .6); })
    + path('M3 25 L42 3 L81 25 z', '#10b981') + path('M15 22.5 L42 7.4 L69 22.5 z', '#34d399', ' opacity=".55"') + box(3, 24, 78, 6.5, '#059669', 1)
    + `<circle cx="42" cy="16.4" r="6.4" fill="${GOLD}" stroke="${GOLD_D}" stroke-width="1.2"/>` + line('M44.4 13.9 a3.2 3.2 0 1 0 0 5 M38.6 15.6 h4 M38.6 17.3 h3.6', '#78350f', 1.1)
    + box(32, 33, 20, 3.4, 'v-door', 1.2) + roll;
};

// ---------- Bureau : le tableau de liège en façade ; un papier par tâche à faire, rose si elle est en retard ----------
const todos = ({ open = null, late = 0 } = {}) => {
  const n = cap(open, MOST.notes), red = Math.min(n, cap(late, MOST.notes));
  const note = i => { const x = 13 + (i % 4) * 10.6, y = 40 + Math.floor(i / 4) * 11.6, tilt = [-5, 3, -2, 6, 4, -4, 5, -3][i];
    return `<g data-note="${i < red ? 'late' : 'todo'}" transform="rotate(${tilt} ${x + 4} ${y + 4})">${box(x, y, 8.4, 8.8, i < red ? '#fb7185' : '#fde047', .8)}${box(x + 1.6, y + 3, 5, 1, i < red ? '#9f1239' : '#a16207', .5)}${box(x + 1.6, y + 5.2, 3.4, 1, i < red ? '#9f1239' : '#a16207', .5)}</g>`; };
  return shade(110, 80) + wall(3, 26, 104, 55)
    + box(0, 19, 110, 10, '#f59e0b', 2) + box(0, 25.5, 110, 3.5, '#d97706', 1)
    + box(8.5, 35.5, 48, 29, WOOD_D, 2) + box(10.5, 37.5, 44, 25, '#d6a76c', 1) + many(n, note)
    + pane(64, 36, 15, 12) + pane(87, 36, 13, 12) + pane(87, 56, 13, 12)
    + box(64, 57, 15, 24, 'v-door', 1.5) + `<circle class="v-win" cx="76" cy="69.5" r="1.1"/>` + path('M61 57 h21 l-2.5 -6 h-16 z', '#f59e0b') + many(3, i => path(`M${65.5 + i * 5.2} 57 h2.6 l-.5 -6 h-2 z`, '#ffffff', ' opacity=".75"'))
    + box(12, 69, 40, 6, WOOD_D, 1.5) + many(5, i => `<circle class="v-tree" cx="${16 + i * 8}" cy="68.5" r="3.6"/>`)
    // le porte-bloc sur le toit
    + box(45, 1.5, 20, 22, WOOD_D, 2) + box(47, 4, 16, 18, '#ffffff', 1) + box(51, 0, 8, 4, '#94a3b8', 1.4) + many(3, i => line(`M49.4 ${9 + i * 4.6} l1.2 1.3 2.2 -2.6`, '#10b981', 1.2) + box(54.6, 8.4 + i * 4.6, 6.4, 1.3, '#94a3b8', .6));
};

// ---------- Planning : la tour de l'horloge, et un grand calendrier ; une barre par jour de la semaine, haute selon le monde placé ----------
// week : [du lundi au vendredi] combien de personnes ; on : rang du jour montré (0 = lundi), ou -1
const planning = ({ hour = 9, date = '', week = null, on = -1 } = {}) => {
  const a = (((Number(hour) || 0) % 12) * 30 - 90) * Math.PI / 180, top = Math.max(4, ...(week || [0]).map(n => Number(n) || 0));
  const bars = (week || []).slice(0, 5).map(n => Math.max(0, Number(n) || 0)).map((n, i) => { const h = n ? Math.max(3.5, 15 * Math.min(1, n / top)) : 1.4, x = 69 + i * 4.5; return box(x, 73 - h, 3.2, h, i === on ? '#f59e0b' : n ? '#6366f1' : 'v-sub', .8, ` data-day="${n}"`); }).join('');
  return shade(100, 80)
    + wall(37, 38, 60, 43) + box(35, 31, 64, 9.5, '#6366f1', 2) + box(35, 37, 64, 3.5, '#4f46e5', 1)
    + wall(8, 20, 31, 61) + box(8, 53, 31, 2.4, 'v-wall2') + path('M3 21 L23.5 -3 L44 21 z', '#6366f1') + path('M23.5 -3 L44 21 H33 z', '#4f46e5') + box(3, 19.5, 41, 4, '#4f46e5', 1.5)
    + line('M23.5 -3 v-6', '#94a3b8', 1.4) + path('M24 -9 h8 l-2.4 2.6 2.4 2.6 h-8 z', '#f59e0b')
    + `<circle cx="23.5" cy="37" r="11.6" fill="#4f46e5"/><circle class="v-card" cx="23.5" cy="37" r="9.6"/>` + many(12, i => { const t = i * Math.PI / 6, r = i % 3 ? 8 : 7; return `<path d="M${(23.5 + r * Math.sin(t)).toFixed(1)} ${(37 - r * Math.cos(t)).toFixed(1)} L${(23.5 + 8.7 * Math.sin(t)).toFixed(1)} ${(37 - 8.7 * Math.cos(t)).toFixed(1)}" class="v-board"/>`; })
    + line(`M23.5 37 L${(23.5 + 4.6 * Math.cos(a)).toFixed(1)} ${(37 + 4.6 * Math.sin(a)).toFixed(1)}`, '#f43f5e', 2) + line('M23.5 37 V30.6', '#f43f5e', 1.2) + '<circle cx="23.5" cy="37" r="1.5" fill="#f43f5e"/>'
    + box(17, 62, 13, 19, 'v-door', 6) + box(17, 70, 13, 11, 'v-door') + '<circle class="v-win" cx="27" cy="72" r="1"/>'
    // le calendrier
    + box(46, 45, 47, 31.5, '#4f46e5', 3) + box(47.5, 46.5, 44, 28.5, 'v-card', 2) + path('M47.5 53.5 v-5 a2 2 0 0 1 2 -2 h40 a2 2 0 0 1 2 2 v5 z', '#f43f5e') + many(4, i => box(53 + i * 10.6, 43.4, 2.2, 6, '#cbd5e1', 1))
    + (date === '' ? '' : `<text class="v-ink" data-date x="58" y="69.6" text-anchor="middle" font-size="14" font-weight="800">${Number(date) || ''}</text>`) + bars;
};

// ---------- Dépôt : un hangar ouvert ; les caisses en stock sont sur les rayons ----------
const materials = ({ stock = null } = {}) => {
  const n = cap(stock, MOST.crates);
  const crate = i => { const x = 13.6 + (i % 4) * 12.5, y = i < 4 ? 65.6 : 51.8; return `<g data-crate="stock">${box(x, y, 11, 9.6, WOOD, 1.2)}${line(`M${x + 1} ${y + 3.2} h9 M${x + 1} ${y + 6.4} h9`, WOOD_D, .9)}</g>`; };
  return shade(76, 78) + wall(3, 40, 70, 39)
    + path('M0 42 V31 Q0 9 38 9 Q76 9 76 31 V42 z', '#0d9488') + many(5, i => line(`M${10 + i * 14} ${[19.5, 12.8, 11, 12.8, 19.5][i]} V38`, '#0f766e', 1.2)) + box(0, 36.5, 76, 6, '#0f766e', 1.5)
    + box(10, 44, 56, 35, 'v-door', 1.5) + many(3, i => box(10, 44 + i * 2, 56, 1.3, '#94a3b8', .4))
    + box(11.4, 51, 1.7, 28, '#94a3b8') + box(37.2, 51, 1.6, 28, '#94a3b8') + box(63, 51, 1.7, 28, '#94a3b8') + box(11.4, 61.4, 53.2, 2.2, '#f59e0b') + box(11.4, 75.2, 53.2, 2.2, '#f59e0b')
    + many(n, crate)
    + '<circle class="v-card" cx="38" cy="24" r="10.4" stroke="#0f766e" stroke-width="1.6"/>' + path('M38 17.4 l6.6 3.2 v7.2 l-6.6 3.2 -6.6 -3.2 v-7.2 z', WOOD) + path('M38 17.4 l6.6 3.2 -6.6 3.2 -6.6 -3.2 z', '#e0a96d') + line('M38 23.8 v7 M34.7 19 l6.6 3.2', WOOD_D, 1);
};

// ---------- Atelier : toit en dents de scie, grande porte ouverte ; les outils au mur, en orange et décrochés s'ils sont à réparer ----------
const TOOL = [   // dans une case de 6 x 12, pendus par le haut
  c => line('M3 3.4 V11', WOOD_D, 1.6) + box(.2, 1.2, 5.6, 3, c, .8),                                  // marteau
  c => box(1.9, .8, 2.2, 4.4, WOOD_D, 1) + path('M.9 5 h4.2 l-1.1 6.6 h-2 z', c),                        // scie
  c => line('M3 4 V11', c, 1.8) + `<circle cx="3" cy="2.6" r="1.9" fill="none" stroke="${c}" stroke-width="1.5"/>`, // clé
  c => box(1.6, .8, 2.8, 5, c, 1.2) + line('M3 6 V11.4', '#94a3b8', 1.2),                                // tournevis
  c => box(2.2, .6, 1.6, 5, WOOD_D, .8) + path('M.4 6 h5.2 v2.4 l-2.6 3.4 -2.6 -3.4 z', c),              // truelle
];
const tools = ({ ok = null, broken = 0, teinte = ['#64748b', '#475569'], embleme = () => '' } = {}) => {
  const ko = ok == null ? 0 : cap(broken, MOST.tools), n = ok == null ? 0 : Math.min(MOST.tools, cap(ok, MOST.tools) + ko);
  const hang = i => { const bad = i < ko, x = 13.4 + i * 6.7; return `<g data-tool="${bad ? 'ko' : 'ok'}" transform="translate(${x} ${bad ? 52.6 : 50.4})${bad ? ' rotate(24 3 1)' : ''}">${TOOL[i](bad ? '#fb923c' : '#e2e8f0')}</g>`; };
  return shade(72, 78) + wall(3, 40, 66, 39)
    + many(3, i => path(`M${i * 24} 42 V18.5 L${i * 24 + 24} 32 V42 z`, teinte[0]) + path(`M${i * 24} 18.5 L${i * 24 + 24} 32 v2.6 L${i * 24} 21.2 z`, teinte[1]) + box(i * 24 + 2, 25.5, 3.2, 10, 'v-win', .6)) + box(0, 37, 72, 5.5, teinte[1], 1)
    + box(9, 45, 39, 34, 'v-door', 1.5) + box(11.5, 47.6, 34, 17.6, '#8f6b43', 1) + many(5, i => `<circle cx="${16.4 + i * 6.7}" cy="50" r=".8" fill="#3f2d1c"/>`) + many(n, hang)
    + box(11.5, 69, 34, 2.8, WOOD, .8) + box(14, 71.8, 2.4, 7.2, WOOD_D) + box(40.6, 71.8, 2.4, 7.2, WOOD_D) + box(20, 66, 6, 3, '#64748b', .6) + box(30, 65.4, 9, 3.6, '#ef4444', .8)
    + box(51, 47, 16, 16, 'v-card', 3, ` stroke="${teinte[0]}" stroke-width="1.4"`) + embleme(59, 55) + box(54, 67.5, 10, 7, 'v-wall2', 1) + line('M56 69.5 h6 M56 72 h6', '#94a3b8', 1);
};

// ---------- Équipe : la base de vie du chantier ; un casque au mur par personne, qui part quand elle est placée le jour montré ----------
// people : [{ color, out }], out : elle est sur un chantier ce jour-là
const team = ({ people = [] } = {}) => {
  const list = people.slice(0, MOST.helmets), rows = list.length > 4 ? 2 : 1;
  const spot = ({ color, out }, i) => { const x = 31 + (i % 4) * 10.4, y = (rows === 1 ? 57.5 : 53) + Math.floor(i / 4) * 9.6;
    return `<g data-helmet="${out ? 'out' : 'in'}">${out ? `<circle cx="${x}" cy="${y - 3}" r="1" fill="#3f2d1c"/>` : path(`M${x - 4} ${y} a4 4.4 0 0 1 8 0 z`, color) + box(x - 5, y - .6, 10, 1.7, color, .8) + box(x - .8, y - 4.6, 1.6, 4, '#ffffff', .6, ' opacity=".55"')}</g>`; };
  return shade(74, 70)
    + box(13, 7, 60, 30, 'v-wall') + box(12, 5, 62, 4.6, '#0ea5e9', 1) + box(12, 33.4, 62, 4, '#0284c7', .8) + many(3, i => box([12, 42.2, 71.4][i], 7, 2.6, 30, '#0ea5e9')) + pane(20, 15, 16, 11) + pane(50, 15, 16, 11) + line('M28 15 v11 M58 15 v11', '#0284c7', .9)
    + box(1, 38, 72, 33, 'v-wall') + box(0, 37, 74, 4.6, '#0ea5e9', 1) + box(0, 67, 74, 4, '#0284c7', .8) + box(0, 38, 2.6, 32, '#0ea5e9') + box(71.4, 38, 2.6, 32, '#0ea5e9')
    + line('M1.5 37 L11.5 20 M6 29.4 h5.6 M3 34.6 h8.6 M8.6 25 h3', '#94a3b8', 1.5)
    + box(6, 47, 12, 20, 'v-door', 1.2) + '<circle class="v-win" cx="15.4" cy="57.5" r="1"/>'
    + box(23.5, 45.5, 46, 20, WOOD_D, 1.6) + box(25, 47, 43, 17, '#b98a58', 1) + list.map(spot).join('')
    + box(38, -1, 12, 7, 'v-card', 1.4, ' stroke="#0ea5e9" stroke-width="1"') + path('M40.4 3.8 a3.6 3.8 0 0 1 7.2 0 z', GOLD) + box(39.6, 3.2, 8.8, 1.3, GOLD_D, .6);
};

// ---------- Trophées : la vitrine, une coupe d'or sur le toit ; une médaille s'allume par trophée gagné ----------
const rewards = ({ won = null, all = 12 } = {}) => {
  const n = won == null ? 0 : cap(won, all), per = Math.ceil(all / 2), step = 66 / per;
  const medal = i => { const x = 9 + step * (i % per) + step / 2, y = i < per ? 46.6 : 58.6; return `<g data-medal="${i < n ? 'on' : 'off'}">${i < n ? path(`M${x - 2.6} ${y - 5.4} h5.2 l-1.6 3.6 h-2 z`, '#f43f5e') + `<circle cx="${x}" cy="${y}" r="3.5" fill="${GOLD}" stroke="${GOLD_D}" stroke-width=".9"/>` : `<circle cx="${x}" cy="${y}" r="3" fill="none" stroke="#94a3b8" stroke-width=".8" opacity=".7"/>`}</g>`; };
  return shade(84, 70) + wall(4, 34, 76, 33) + box(0, 66, 84, 5, 'v-stone', 1)
    + box(0, 29, 84, 7.5, '#e11d48', 2) + box(0, 33.6, 84, 3, '#be123c', 1) + box(20, 24.5, 44, 5.5, '#be123c', 1.5)
    + box(7, 39.5, 70, 24.5, '#9f1239', 2) + box(8.5, 41, 67, 21.5, 'v-door', 1) + many(all, medal)
    + path('M30.5 2 h23 q.6 13 -8.6 15.4 v3.2 h5.4 v4.2 h-16.6 v-4.2 h5.4 v-3.2 q-9.2 -2.4 -8.6 -15.4 z', n ? GOLD : '#94a3b8') + line('M31 5 h-5 q-.4 7.4 7.4 8.4 M53 5 h5 q.4 7.4 -7.4 8.4', n ? GOLD_D : '#64748b', 1.8) + path('M34.4 4.4 h3 q0 7 2.6 9.8 q-5.4 -2.6 -5.6 -9.8 z', '#ffffff', ' opacity=".55"');
};

const BUILD = { accounting, todos, planning, materials, tools, team, rewards };
// Le bâtiment `key`, posé en (x, y) ; `data` : ce qu'il montre, ci-dessus.
export const drawBuilding = (key, x, y, data = {}, scale = 1) => `<g data-build="${key}" transform="translate(${x} ${y})${scale === 1 ? '' : ` scale(${scale})`}">${BUILD[key](data)}</g>`;
