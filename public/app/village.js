// L'accueil « village » : le dessin, ce qu'il lit, ce qui l'anime.
import * as E from '../etabli.js';
import { drawBuilding, SIZE, many } from '../batiments.js';
import { supa, state, $, $$, escapeHtml, dateOf, addDays, mondayOf } from './socle.js';
import { seenKey, refreshBell } from './compte.js';
import { planCan } from './offres.js';
import { openBench } from './etabli-ecran.js';
import { adminAt, rereadPilotage } from './admin.js';
import { loadProjects } from './chantiers.js';
import { writes, cache, canManage, todayISO, loadFailed, needProjects, setFellBack, fellBack, readTable, loadTable, loadMembers, memberName } from './donnees.js';
import { sortTodos } from './listes.js';
import { isOwner } from './compta.js';
import { FLOORS, TROPHIES, rewards, projectSteps, progressOf, begun, floorWords, roughly, settle, allCalm, plural, loadRewards } from './recompenses.js';
import { lsGet, lsSet, withTimeout } from './rappels.js';

// ============================================================
// ACCUEIL « VILLAGE » : le tableau de bord sous forme de petit village
// ============================================================
// Chaque bâtiment est une rubrique de l'appli et montre ce qui s'y passe aujourd'hui.
// Un appui : l'essentiel dans une fiche, puis « Entrer » ouvre le vrai écran.
// Dessin original (SVG) ; les couleurs suivent le thème (voir .village dans src/app.css).
export const homeMode = () => lsGet('gc.home') === 'village' ? 'village' : 'classic';
export function homeSwitch() {
  const m = homeMode();
  const b = (k, l) => `<button type="button" data-home="${k}" aria-pressed="${m === k}" class="px-3.5 py-1.5 rounded-full text-sm font-bold transition ${m === k ? 'bg-brand-500 text-onbrand' : 'text-slate-400 hover:text-slate-200'}">${l}</button>`;
  return `<div class="inline-flex bg-ink-800 border border-ink-700 rounded-full p-1" role="group" aria-label="Présentation de l'accueil">${b('classic', 'Classique')}${b('village', 'Village')}</div>`;
}
const V_PAWN = ['#10b981', '#38bdf8', '#a78bfa', '#f472b6', '#fb923c', '#34d399'];
const V_BADGE = { amber: '#f59e0b', rose: '#f43f5e', green: '#10b981', orange: '#fb923c' };
export const vShort = (s, n = 15) => { s = String(s || '').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
const vRow = (main, sub = '', right = '') => `
  <div class="flex items-center justify-between gap-3 p-3 rounded-xl bg-ink-900/50">
    <div class="min-w-0"><div class="font-medium truncate">${main}</div>${sub ? `<div class="text-xs text-slate-400 truncate">${sub}</div>` : ''}</div>
    ${right ? `<div class="shrink-0">${right}</div>` : ''}
  </div>`;
export const vTag = (text, tone = 'slate') => `<span class="badge ${{ rose: 'bg-rose-900/60 text-rose-300', amber: 'bg-amber-900/60 text-amber-300', green: 'bg-emerald-900/60 text-emerald-300', orange: 'bg-orange-900/60 text-orange-300', slate: 'bg-ink-700 text-slate-300' }[tone]} whitespace-nowrap">${text}</span>`;

// ---- Habillages par metier ----
// Meme village pour tous : seuls quelques dessins et quelques mots changent. Tout sort de cette table.
// Ajouter un metier = ajouter une entree (avant la derniere, qui sert de repli) :
//   mots     : debuts de mots qui font reconnaitre le metier (sans accent, en minuscules)
//   rue      : nom de la rue des chantiers livres          maison : ce qui distingue ses maisons (phrase de la fiche)
//   teinte   : [clair, fonce] : toit de l'atelier, bande de la camionnette, toit de l'horloge
//   toits    : toits des maisons livrees, a tour de role
//   fournitures, outils : ce qu'on range au depot et a l'atelier (fiches)      charge : couleurs de ce que la grue souleve
//   cour     : a cote du depot (boite 54 x 42)        etabli : a cote de l'atelier (48 x 42)
//   ouvrage  : le metier au travail sur le chantier (46 x 26, pose sur le dernier etage fini)
//   galerie  : sur le toit de la camionnette (34 x 8)  flanc : l'embleme sur son cote (zone 4..18 x 2..10)
//   embleme  : (cx, cy) => enseigne de l'atelier, dans un carre de 14
//   stock    : (x, y) => les materiaux poses sur le premier terrain, tant qu'aucun chantier n'est livre (24 de large environ)
//   mur, toit, detail : (h) => retouches d'une maison livree ; h = { x, w : facade, wy : haut du mur, ry : haut du toit, g : sol,
//                        dx : porte (6 x 11), wx, fy : fenetre (7 x 7), i : rang, a, d : couleurs du toit, flip : porte a gauche }
const vG = (cx, cy, inner) => `<g transform="translate(${cx} ${cy})">${inner}</g>`;
const vRects = (list, fill) => list.map(([x, y, w, h, r = 0]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`).join('');
const V_TRADES = (() => {
  const q = v => Math.round(v * 100) / 100;
  const f = k => k[0] === '.' ? ` class="${k.slice(1)}"` : ` fill="${k}"`;
  const r = (x, y, w, h, k, rx = 0, op = 0) => `<rect x="${q(x)}" y="${q(y)}" width="${q(w)}" height="${q(h)}"${rx ? ` rx="${rx}"` : ''}${f(k)}${op ? ` opacity="${op}"` : ''}/>`;
  const c = (x, y, rad, k, op = 0) => `<circle cx="${q(x)}" cy="${q(y)}" r="${rad}"${f(k)}${op ? ` opacity="${op}"` : ''}/>`;
  const o = (x, y, rad, k, w = 2) => `<circle cx="${q(x)}" cy="${q(y)}" r="${rad}" fill="none" stroke="${k}" stroke-width="${w}"/>`;
  const p = (d, k) => `<path d="${d}"${f(k)}/>`;
  const l = (d, k, w = 1.5) => `<path d="${d}" fill="none" stroke="${k}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const n = (k, fn) => Array.from({ length: k }, (_, i) => fn(i)).join('');
  // matieres
  const W1 = '#e3b377', W2 = '#c98a4b', W3 = '#8a5a2b', CU = '#e08a4a', T1 = '#e06a3a', T2 = '#d2552a', T3 = '#a33d1b';
  const M1 = '#cbd5e1', M2 = '#94a3b8', M3 = '#64748b', INK = '#1e293b', WH = '#f8fafc', CY = '#22d3ee';
  const HOT = '#ef4444', COLD = '#3b82f6';
  // objets qui reviennent
  const pallet = (x, y, w) => r(x, y, w, 2, W3) + r(x + 1, y + 2, 3, 2, W3) + r(x + w / 2 - 1.5, y + 2, 3, 2, W3) + r(x + w - 4, y + 2, 3, 2, W3);
  const bucket = (x, y, k) => r(x, y, 10, 10, WH, 2) + r(x, y + 3, 10, 3.2, k) + r(x - .6, y - 1, 11.2, 2, M1, 1);
  const bench = () => r(0, 22, 46, 3.5, W2, 1) + r(3, 25.5, 3.5, 16.5, W3) + r(39.5, 25.5, 3.5, 16.5, W3) + r(3, 34, 40, 2.2, W3);
  const trestles = (x, y, w) => l(`M${x + 4} ${y} L${x + 1} 42 M${x + 4} ${y} L${x + 8} 42 M${x + w - 4} ${y} L${x + w - 8} 42 M${x + w - 4} ${y} L${x + w - 1} 42`, W3, 1.6);
  const vise = x => r(x + 2, 15, 8, 7, '#475569', 1) + r(x, 13, 12, 3, M3, 1);
  const ladder = (k, len = 34) => r(0, 5.6, len, 1.3, k) + r(0, 2.2, len, 1.3, k) + n(Math.floor(len / 5), i => r(2.5 + i * 5, 2.2, 1.1, 4.7, k));
  const radiator = (x, y, k, h) => n(k, i => r(x + i * 3.7, y, 3.1, h, WH, 1.5)) + r(x, y + 2.5, k * 3.7 - .6, 1.4, M1) + r(x, y + h - 4, k * 3.7 - .6, 1.4, M1);
  const POTS = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#a855f7', '#ec4899', '#14b8a6', '#eab308', '#f97316'];
  return [
  { key: 'plaquiste', mots: ['plaqu', 'platr', 'placo', 'cloison'], rue: 'Rue des Plaquistes', maison: 'aux murs bien lisses',
    teinte: ['#a8b5c7', '#7c8ba1'], toits: [['#14b8a6', '#0d9488'], ['#94a3b8', '#64748b'], ['#38bdf8', '#0284c7']],
    embleme: (cx, cy) => vG(cx, cy, `<rect x="-6.5" y="-5.5" width="9" height="11" rx="1" fill="#e2e8f0"/>${[[-4.6, -3.4], [0.6, -3.4], [-4.6, 3.4], [0.6, 3.4]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".8" fill="#64748b"/>`).join('')}<path d="M2.2 2.6 l3 -6.4 l2.6 1.2 l-3 6.4 z" fill="#94a3b8"/><rect x="1.6" y="2.2" width="3.2" height="4" rx="1.2" transform="rotate(25 3.2 4.2)" fill="#f59e0b"/>`),
    stock: (x, y) => vRects([[x, y - 3, 24, 3, .5], [x + 1.5, y - 6.5, 24, 3, .5], [x, y - 10, 24, 3, .5]], '#e2e8f0') + vRects([[x, y - 0.8, 24, .8], [x + 1.5, y - 4.3, 24, .8], [x, y - 7.8, 24, .8]], '#94a3b8'),
    mur: h => `<rect x="${h.x + 2}" y="${h.wy}" width="${h.w - 4}" height="${h.g - h.wy - 3}" fill="#f8fafc" opacity=".42"/>`,
    detail: h => `<rect x="${h.x + 2}" y="${h.wy + 1}" width="${h.w - 4}" height="1.4" fill="#f8fafc" opacity=".8"/>`,
    fournitures: 'Plaques, rails, enduit', outils: 'Visseuses, lève-plaque, laser', charge: ['#eef2f6', '#aab4c2'],
    cour: pallet(0, 38, 30) + n(7, i => r(1, 34.6 - i * 3.5, 28, 3, i > 4 ? (i % 2 ? '#86c5a8' : '#a7d8c0') : i % 2 ? '#c3ccd8' : WH, .5))
      + n(4, i => r(35 + i * 4.4, 6 + (i % 2) * 3, 3, 36 - (i % 2) * 3, i % 2 ? M1 : M2, 1)) + r(34, 18, 17.6, 2, '#475569') + bucket(41, 31.5, '#38bdf8'),
    etabli: trestles(0, 24, 46) + r(1, 20, 44, 4, WH, .5) + r(1, 22.6, 44, 1.4, '#c3ccd8') + r(9, 15.5, 22, 3.6, '#facc15', 1) + c(20, 17.3, 1.2, '#166534')
      + bucket(18, 31.5, '#38bdf8') + r(36, 2, 4, 18, WH, .5) + r(40, 4, 3.2, 16, '#c3ccd8', .5),
    ouvrage: r(0, 0, 46, 2, M2) + r(0, 24, 46, 2, M2) + n(6, i => r(i * 8.8, 2, 2, 22, M2)) + r(0, 2, 27, 22, '#eef2f6') + r(13, 2, .8, 22, '#aab4c2')
      + n(4, i => c(5, 5 + i * 5.4, .6, M2) + c(21, 5 + i * 5.4, .6, M2)) + p('M30 24 L32.5 4 L39.5 5 L37 25 Z', WH),
    galerie: r(3, 6.2, 27, 1.8, '#c3ccd8') + r(3, 4.2, 27, 1.8, WH) + r(3, 2.2, 27, 1.8, '#a7d8c0') + r(8, 1.6, 1.2, 6.4, '#475569') + r(24, 1.6, 1.2, 6.4, '#475569'),
    flanc: r(6, 2.5, 8, 6, M1, .5) + r(9, 4, 8, 6, M2, .5) },
  { key: 'plombier', mots: ['plomb', 'sanitaire'], rue: 'Rue des Plombiers', maison: "avec sa descente d'eau toute neuve",
    teinte: ['#3b82f6', '#2563eb'], toits: [['#3b82f6', '#2563eb'], ['#64748b', '#475569'], ['#0ea5e9', '#0284c7']],
    embleme: (cx, cy) => vG(cx, cy, `<path d="M-6 -2.5 h5 a3.5 3.5 0 0 1 3.5 3.5 v5.5" fill="none" stroke="#38bdf8" stroke-width="3.4" stroke-linecap="round"/><path d="M5 -6.5 q2.6 3.4 0 4.8 q-2.6 -1.4 0 -4.8 z" fill="#38bdf8"/>`),
    stock: (x, y) => [0, 1, 2, 3].map(k => `<rect x="${x + (k % 2) * 1.5}" y="${y - 3 - k * 3}" width="23" height="2.4" rx="1.2" fill="${k % 2 ? '#94a3b8' : '#d97706'}"/>`).join('') + `<circle cx="${x + 23.5}" cy="${y - 1.8}" r="1.2" fill="#92400e"/><circle cx="${x + 23.5}" cy="${y - 7.8}" r="1.2" fill="#92400e"/>`,
    detail: h => `<rect x="${h.x - .5}" y="${h.wy - 1}" width="${h.w + 1}" height="2.2" rx="1.1" fill="#38bdf8"/><rect x="${h.x + (h.flip ? h.w - 4.6 : 2.4)}" y="${h.wy}" width="2.2" height="${h.g - h.wy - 1}" fill="#38bdf8"/>`,
    fournitures: 'Tubes, raccords, robinetterie', outils: 'Pinces, chalumeau, cintreuse', charge: [CU, '#9a5a24'],
    cour: r(0, 16, 2, 26, M3) + r(34, 16, 2, 26, M3) + n(9, i => { const row = i < 4 ? 0 : i < 7 ? 1 : 2, k = i - [0, 4, 7][row], cu = (i * 2) % 3 !== 0;
        return c(6 + row * 4 + k * 8, 37.5 - row * 7, 3.8, cu ? CU : '#9ca3af') + c(6 + row * 4 + k * 8, 37.5 - row * 7, 1.9, cu ? '#7c3f12' : '#4b5563'); })
      + r(39, 4, 3.6, 38, '#9ca3af', 1.8) + r(44, 9, 3.6, 33, CU, 1.8) + r(49, 2, 3.6, 40, '#9ca3af', 1.8) + o(46, 34, 6, HOT, 2.4) + o(46, 34, 3.2, COLD, 2),
    etabli: bench() + vise(5) + l('M11 13 V6 Q11 2.5 14.5 2.5 H29', CU, 3) + r(33, 12, 6, 10, '#2563eb', 2) + l('M36 12 V9 L31 8', M2, 1.5) + p('M31 8 l-6 -1.6 l6 -1.6 z', '#38bdf8')
      + r(11, 29, 18, 2.6, '#dc2626', 1) + r(27, 27, 5, 6.5, M2, 1),
    ouvrage: r(5, 3, 36, 3.4, CU, 1.7) + n(4, i => c(10 + i * 8.6, 4.7, 2.3, i % 2 ? COLD : HOT))
      + l('M10 7 V26', HOT, 2) + l('M27.2 7 V18 H33 V26', HOT, 2) + l('M18.6 7 V14 H14 V26', COLD, 2) + l('M35.8 7 V12 H40 V26', COLD, 2) + r(1, 0, 3, 26, CU),
    galerie: r(0, 5.8, 34, 2, CU, 1) + r(2, 3.4, 32, 2, '#9ca3af', 1) + r(4, 1, 28, 2, CU, 1) + r(8, .6, 1.2, 7.4, '#475569') + r(24, .6, 1.2, 7.4, '#475569'),
    flanc: p('M11 1.6 q4.4 5 0 8 q-4.4 -3 0 -8 z', '#0ea5e9') },
  { key: 'electricien', mots: ['elec', 'courant', 'domoti'], rue: 'Rue des Électriciens', maison: 'aux fenêtres bien éclairées',
    teinte: ['#eab308', '#ca8a04'], toits: [['#52617a', '#3d4a60'], ['#eab308', '#ca8a04'], ['#64748b', '#475569']],
    embleme: (cx, cy) => vG(cx, cy, `<path d="M1.4 -7 l-5.6 8 h3.8 l-1.6 6 l6.4 -8.6 h-4 z" fill="#facc15"/>`),
    stock: (x, y) => [0, 13].map((c, k) => `<rect x="${x + c + 1.5}" y="${y - 9.5}" width="8" height="8" fill="${k ? '#f97316' : '#facc15'}"/>${vRects([[x + c + 1.5, y - 7, 8, .8], [x + c + 1.5, y - 4.4, 8, .8]], k ? '#c2410c' : '#ca8a04')}${vRects([[x + c, y - 11, 2, 11, .8], [x + c + 9, y - 11, 2, 11, .8]], '#b98a44')}`).join(''),
    detail: h => `<rect class="v-glow" x="${h.wx - 3.5}" y="${h.fy - 3.5}" width="14" height="14" rx="3.5"/><rect x="${h.wx}" y="${h.fy}" width="7" height="7" rx="1" fill="#fde047"/><rect x="${h.dx + 1.8}" y="${h.g - 14.6}" width="2.4" height="2.4" rx="1.2" fill="#fde047"/>`,
    fournitures: 'Câbles, gaines, appareillage', outils: 'Testeurs, perforateur, échelles', charge: ['#f97316', W3],
    cour: r(28, 13, 3, 29, W2, 1) + r(49, 13, 3, 29, W2, 1) + r(31, 17, 18, 21, '#f97316', 2) + n(5, i => r(33 + i * 3.4, 17, .8, 21, '#c2410c')) + r(30, 26, 20, 2, W3)
      + o(40, 7, 5, M3, 3) + c(14, 28, 13.5, W2) + o(14, 28, 9.5, W3, 1.5) + n(4, i => c(14 + 6.6 * Math.cos(i * 1.57 + .8), 28 + 6.6 * Math.sin(i * 1.57 + .8), .9, W3)) + c(14, 28, 3, '#3f2d1c'),
    etabli: r(2, 4, 26, 37, '#e2e8f0', 2) + r(2, 4, 26, 5.5, M3, 2) + p('M15 5 l-2.6 3 h2 l-1 2.4 l3.2 -3.4 h-2 z', '#fde047')
      + n(15, i => r(5 + (i % 5) * 4.4, 13 + Math.floor(i / 5) * 9, 3.4, 6, [INK, INK, HOT, INK, '#22c55e'][(i + Math.floor(i / 5)) % 5], .6))
      + l('M39 41 V16', M3, 1.4) + c(39, 12, 8, '.v-glow') + c(39, 12, 3.6, '#fde047') + o(39, 35, 6, '#f97316', 2.8),
    ouvrage: r(0, 1, 46, 2.6, M3) + l('M12 3.6 Q17 24 22 3.6', '#facc15', 1.6) + l('M17 3.6 Q23.5 19 30 3.6', COLD, 1.6) + l('M20 3.6 Q25 28 30.5 14', HOT, 1.6)
      + l('M6 3.6 V11', M2, 1) + c(6, 14, 6.5, '.v-glow') + c(6, 14, 3, '#fde047')
      + r(32, 8, 13, 17, '#e2e8f0', 1.5) + n(6, i => r(34.2 + (i % 3) * 3.2, 10.5 + Math.floor(i / 3) * 7, 2.3, 4.6, i === 4 ? HOT : INK, .4)),
    galerie: ladder('#facc15') + r(9, .6, 1.2, 7.4, '#475569') + r(25, .6, 1.2, 7.4, '#475569'),
    flanc: p('M12.5 1.4 L7.5 6.6 h3.2 l-1.6 4 l5.4 -5.8 h-3.2 z', '#f59e0b') },
  { key: 'macon', mots: ['macon', 'gros oeuvre', 'gros-oeuvre', 'gros œuvre', 'beton', 'terrass'], rue: 'Rue des Maçons', maison: 'aux murs de briques',
    teinte: ['#c2410c', '#9a3412'], toits: [['#78716c', '#57534e'], ['#b45309', '#92400e'], ['#64748b', '#475569']],
    embleme: (cx, cy) => vG(cx, cy, vRects([[-6.5, -5.5, 6, 3, .4], [0.5, -5.5, 6, 3, .4], [-6.5, -1.5, 2.5, 3, .4], [-3, -1.5, 6, 3, .4], [4, -1.5, 2.5, 3, .4], [-6.5, 2.5, 6, 3, .4], [0.5, 2.5, 6, 3, .4]], '#ea580c')),
    stock: (x, y) => `<rect x="${x}" y="${y - 2}" width="24" height="2" fill="#92400e"/>` + [0, 1, 2].map(r => [0, 1, 2, 3].map(c => `<rect x="${x + 1 + c * 5.6 + (r % 2) * 1.2}" y="${y - 5.2 - r * 3.3}" width="4.8" height="2.7" rx=".3" fill="${(r + c) % 2 ? '#c2410c' : '#ea580c'}"/>`).join('')).join(''),
    mur: h => `<rect x="${h.x + 2}" y="${h.wy}" width="${h.w - 4}" height="${h.g - h.wy - 3}" fill="#c2410c" opacity=".7"/>` + [5, 9, 13, 17].filter(k => h.wy + k < h.g - 4).map(k => `<rect x="${h.x + 2}" y="${h.wy + k}" width="${h.w - 4}" height=".8" fill="#fed7aa" opacity=".55"/>`).join(''),
    fournitures: 'Parpaings, sable, ciment', outils: 'Bétonnière, niveaux, étais', charge: ['#aeb6c0', '#6b7480'],
    cour: pallet(0, 38, 29) + n(12, i => { const x = .5 + (i % 3) * 9.4, y = 31.6 - Math.floor(i / 3) * 6.5; return r(x, y, 8.8, 6, '#aeb6c0', 1) + r(x + 1.5, y + 1.6, 2.2, 2.8, '#6b7480') + r(x + 5, y + 1.6, 2.2, 2.8, '#6b7480'); })
      + p('M29 42 Q41 14 54 42 Z', '#e7c873') + p('M36 42 Q42 26 50 42 Z', '#d9b455') + l('M45 10 V27', W2, 1.8) + p('M42 26 h6 l-1 6 h-4 z', M2),
    etabli: l('M20 26 L13 41 M20 26 L29 41 M9 41 H32', M3, 1.8) + p('M9 11 L25 6 L30 21 Q22 29 12 24 Z', '#f97316') + p('M9 11 L25 6 L26 9 L10 14 Z', '#c2410c') + c(13, 38, 4, INK) + c(13, 38, 1.5, M2)
      + p('M29 27 H47 L44 35 H33 Z', '#16a34a') + p('M31 27 Q38 20 45 27 Z', '#e7c873') + c(35, 38.5, 3.5, INK) + c(35, 38.5, 1.3, M2) + l('M44 33 L47.5 41', M3, 1.5),
    ouvrage: n(5, i => r(i * 9.2, 19.4, 8.6, 6.6, '#aeb6c0', 1)) + n(4, i => r(4.6 + i * 9.2, 12.2, 8.6, 6.6, i % 2 ? '#9aa3ad' : '#aeb6c0', 1)) + n(2, i => r(i * 9.2, 5, 8.6, 6.6, '#aeb6c0', 1))
      + r(29, 7.2, 11, 5, INK, 1) + r(30, 7.2, 9, 2, M1) + l('M0 3.4 H46', '#f43f5e', .9),
    galerie: n(3, i => r(2 + i * 9.8, 3.6, 9.2, 4.4, i % 2 ? '#e2e8f0' : M1, 2)) + r(7, .2, 9.2, 4, '#e2e8f0', 2) + r(17, .2, 9.2, 4, M1, 2),
    flanc: r(5, 6.6, 5.2, 3.2, M2) + r(10.8, 6.6, 5.2, 3.2, M2) + r(7.9, 2.8, 5.2, 3.2, M2) },
  { key: 'menuisier', mots: ['menuis', 'ebenist', 'agenceu', 'bois'], rue: 'Rue des Menuisiers', maison: 'aux volets de bois',
    teinte: ['#a16207', '#854d0e'], toits: [['#a16207', '#854d0e'], ['#78716c', '#57534e'], ['#64748b', '#475569']],
    embleme: (cx, cy) => vG(cx, cy, `<path d="M-7 2.4 L3 -4.6 L3 .6 L-7 4.2 z" fill="#cbd5e1"/><path d="M-6 4 l1.4 1.4 l1.4 -1.8 l1.4 1.3 l1.4 -1.8 l1.4 1.3 l1.4 -1.8" fill="none" stroke="#94a3b8" stroke-width=".9"/><rect x="2.6" y="-6" width="4.6" height="8" rx="1.6" fill="#b45309"/>`),
    stock: (x, y) => [0, 1, 2, 3].map(k => `<rect x="${x + (k % 2) * 2}" y="${y - 3 - k * 3}" width="22" height="2.5" rx=".4" fill="${k % 2 ? '#b98a44' : '#d6a35c'}"/><rect x="${x + (k % 2) * 2 + 20}" y="${y - 3 - k * 3}" width="2" height="2.5" fill="#8a6428"/>`).join(''),
    detail: h => `<rect x="${h.wx - 2.8}" y="${h.fy - .5}" width="2.4" height="8" fill="#b45309"/><rect x="${h.wx + 7.4}" y="${h.fy - .5}" width="2.4" height="8" fill="#b45309"/><rect x="${h.dx}" y="${h.g - 11}" width="6" height="11" rx="1" fill="#92400e"/><circle cx="${h.dx + 4.6}" cy="${h.g - 5.5}" r=".8" fill="#fde68a"/>`,
    fournitures: 'Planches, panneaux, quincaillerie', outils: 'Scies, rabots, serre-joints', charge: [W1, W3],
    cour: n(7, i => r(i % 2, 37.6 - i * 4.6, 32 - (i % 3), 4, [W1, W2, '#d9a05b'][i % 3], .8) + r(i % 2 + 32 - (i % 3) - 3, 37.6 - i * 4.6 + 1, 1.6, 2, W3, .8))
      + r(36, 8, 5, 34, W1, 1) + r(42, 3, 5, 39, W2, 1) + r(48, 11, 4.5, 31, '#a86f35', 1),
    etabli: bench() + r(5, 18, 31, 4, W1, .5) + p('M13 17 L33 8.5 L34.4 11.6 L15 18.4 Z', M1) + r(31, 5, 7.5, 7.5, '#92400e', 2.4) + o(8, 15, 2.1, W1, 1.2) + o(41, 19.5, 1.8, W1, 1.2)
      + n(3, i => r(12, 38.6 - i * 3, 22, 2.6, i % 2 ? W2 : W1, .5)),
    ouvrage: r(0, 0, 46, 3, W2) + r(0, 23, 46, 3, W2) + r(0, 0, 3, 26, W2) + r(43, 0, 3, 26, W2) + r(20, 3, 3, 20, W2) + l('M3.5 22 L19.5 4', '#a86f35', 2.4)
      + r(26.5, 6.5, 13, 13, W1, 1) + r(28.5, 8.5, 9, 9, '#7dd3fc') + r(32.5, 8.5, 1, 9, W1) + r(28.5, 12.5, 9, 1, W1),
    galerie: r(0, 5.8, 34, 2, '#d9a05b') + r(1, 3.5, 33, 2, W2) + r(3, 1.2, 29, 2, W1) + r(8, .6, 1.2, 7.4, '#475569') + r(25, .6, 1.2, 7.4, '#475569'),
    flanc: r(5, 3.4, 12, 5.4, W2, 1) + r(7, 5.6, 8, .9, W3) },
  { key: 'couvreur', mots: ['couvr', 'couvert', 'toit', 'zingu', 'ardois', 'charpent'], rue: 'Rue des Couvreurs', maison: 'sous son toit de tuiles',
    teinte: ['#dc6b4a', '#b9502f'], toits: [['#dc6b4a', '#b9502f'], ['#52617a', '#3d4a60'], ['#c2410c', '#9a3412']],
    embleme: (cx, cy) => vG(cx, cy, `<path d="M-7 1.5 L0 -5.5 L7 1.5" fill="none" stroke="#f97316" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><rect x="-4.5" y="1.8" width="9" height="4.6" rx=".6" fill="#94a3b8"/>`),
    stock: (x, y) => [0, 1, 2].map(r => [0, 1, 2, 3].map(c => `<path d="M${x + 1 + c * 5.6 + (r % 2) * 1.4} ${y - 4 - r * 3.4} h4.8 v1.6 a2.4 2.4 0 0 1 -4.8 0 z" fill="${(r + c) % 2 ? '#b9502f' : '#dc6b4a'}"/>`).join('')).join(''),
    toit: h => { const m = h.x + h.w / 2, t = h.ry - 3, b = h.wy + 1.5, k = (h.w / 2 + 1.5) / (b - t);
      return `<path d="M${h.x - 1.5} ${b} L${m} ${t} L${h.x + h.w + 1.5} ${b} z" fill="${h.a}"/>` + [4.5, 9, 13.5].filter(u => t + u < b - 1).map(u => `<rect x="${m - u * k + 1.5}" y="${t + u}" width="${2 * u * k - 3}" height="1.3" fill="${h.d}"/>`).join('')
        + `<path d="M${h.x - 1.5} ${b} L${m} ${t} L${h.x + h.w + 1.5} ${b}" fill="none" stroke="${h.d}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>`; },
    fournitures: 'Tuiles, liteaux, zinc', outils: 'Échelles, plieuse, harnais', charge: [T1, T3],
    cour: pallet(0, 38, 31) + n(6, i => r(1, 32.6 - i * 5.4, 29, 5, i % 2 ? T2 : T1, 2) + n(6, k => r(5 + k * 4.4, 32.6 - i * 5.4, .8, 5, T3)))
      + r(36, 3, 3.2, 38, M1, 1.6) + r(41, 7, 3.2, 34, M2, 1.6) + pallet(35, 38, 18) + n(5, i => r(36, 34.6 - i * 3.4, 16, 2.8, i % 2 ? '#475569' : '#334155', .5)),
    etabli: l('M3 41 L13 2 M11 41 L21 2', W1, 1.8) + n(6, i => l(`M${q(4.5 + i * 1.54)} ${35 - i * 6} h8`, W1, 1.4))
      + trestles(22, 30, 25) + p('M22 23 h25 v3 a5 5 0 0 1 -5 5 h-15 a5 5 0 0 1 -5 -5 z', M1) + r(22, 23, 25, 1.6, M2) + n(3, i => r(29, 38.6 - i * 3, 11, 2.6, i % 2 ? T2 : T1, 1.2)),
    ouvrage: r(0, 23, 46, 3, W2) + l('M1.5 23.5 L23 3 L44.5 23.5', W2, 3) + r(21.8, 4, 2.4, 19, '#a86f35') + l('M23 21.5 L12.5 13.5 M23 21.5 L33.5 13.5', '#a86f35', 1.8)
      + l('M0 25 L12.6 13', T2, 5) + n(3, i => l(`M${q(2.6 + i * 4.2)} ${q(25.4 - i * 4)} l-3 -3`, T3, 1)) + n(4, i => l(`M${q(27.5 + i * 4.3)} ${q(7.3 + i * 4.1)} l2.6 -2.6`, W1, 1.5)),
    galerie: ladder(M1) + n(2, i => r(12 + i * 7.4, .2, 6.6, 2.2, i ? T2 : T1, 1)) + r(9, .6, 1.2, 7.4, '#475569') + r(25, .6, 1.2, 7.4, '#475569'),
    flanc: l('M5 9 L11 3 L17 9', T2, 2.2) },
  { key: 'carreleur', mots: ['carrel', 'faienc', 'mosai', 'chapiste'], rue: 'Rue des Carreleurs', maison: 'avec son seuil carrelé',
    teinte: ['#06b6d4', '#0891b2'], toits: [['#0891b2', '#0e7490'], ['#64748b', '#475569'], ['#14b8a6', '#0d9488']],
    embleme: (cx, cy) => vG(cx, cy, vRects([[-6.5, -6.5, 6, 6, 1], [0.5, 0.5, 6, 6, 1]], '#22d3ee') + vRects([[0.5, -6.5, 6, 6, 1], [-6.5, 0.5, 6, 6, 1]], '#e2e8f0')),
    stock: (x, y) => [0, 1, 2].map(k => `<rect x="${x + k * 8}" y="${y - 9 - (k % 2) * 2}" width="7.2" height="${9 + (k % 2) * 2}" rx=".6" fill="${k % 2 ? '#e2e8f0' : '#22d3ee'}"/><rect x="${x + k * 8}" y="${y - 5}" width="7.2" height="1" fill="#0e7490" opacity=".6"/>`).join(''),
    detail: h => [...Array(Math.floor((h.w - 4) / 3.3))].map((_, k) => `<rect x="${h.x + 2 + k * 3.3}" y="${h.g - 3}" width="3.3" height="3" fill="${k % 2 ? '#e2e8f0' : '#22d3ee'}"/>`).join(''),
    fournitures: 'Carreaux, colle, joints', outils: 'Coupe-carreaux, peignes, niveaux', charge: ['#e7d3b1', '#0891b2'],
    cour: r(-.6, 13.4, 26.4, 26.4, '#475569', 1.5) + n(16, i => r(.5 + (i % 4) * 6.1, 14.5 + Math.floor(i / 4) * 6.1, 5.4, 5.4, (i + Math.floor(i / 4)) % 2 ? CY : WH, .8)) + r(2, 39.8, 3, 2.2, '#475569') + r(20, 39.8, 3, 2.2, '#475569')
      + pallet(29, 38, 24) + n(4, i => r(30, 31 - i * 7, 22, 6.4, i % 2 ? '#e7d3b1' : '#d8bf94', 1) + r(38, 33 - i * 7, 6, 2.6, '#0891b2')),
    etabli: r(0, 24, 46, 3, W2, 1) + r(3, 27, 3.5, 15, W3) + r(39.5, 27, 3.5, 15, W3) + r(5, 20, 32, 4, INK, 1) + r(5, 17, 32, 1.6, M1) + r(9, 18.4, 15, 1.8, CY) + l('M25 17 L33 8', HOT, 2.6) + c(33, 8, 2.1, HOT)
      + bucket(9, 31.5, '#f97316') + n(5, i => r(24 + i * 3.4, 29.5, 2.5, 12.5, i % 2 ? CY : WH, .5)),
    ouvrage: n(12, i => r((i % 4) * 5.8, 1.6 + Math.floor(i / 4) * 5.8, 5.2, 5.2, (i % 4 + Math.floor(i / 4)) % 2 ? WH : '#67e8f9', .6)) + n(6, i => r(i * 5.8, 20.6, 5.2, 5.2, i % 2 ? CY : WH, .6))
      + r(34.8, 22.4, 11.2, 3.4, '#9ca3af') + n(4, i => r(36 + i * 2.6, 22.4, .7, 3.4, '#6b7280')) + bucket(33, 8, '#f97316'),
    galerie: n(3, i => r(2 + i * 10, 2.6, 9.4, 5.4, i % 2 ? '#d8bf94' : '#e7d3b1', 1) + r(4.6 + i * 10, 4.3, 4.2, 2, '#0891b2')) + r(9, .6, 1.2, 7.4, '#475569') + r(25, .6, 1.2, 7.4, '#475569'),
    flanc: r(6.4, 2, 4.2, 4.2, '#0891b2') + r(11, 6.6, 4.2, 4.2, '#0891b2') + r(11, 2, 4.2, 4.2, '#a5f3fc') + r(6.4, 6.6, 4.2, 4.2, '#a5f3fc') },
  { key: 'peintre', mots: ['peint', 'decorat', 'ravale', 'facadi'], rue: 'Rue des Peintres', maison: 'à la façade fraîchement peinte',
    teinte: ['#a855f7', '#9333ea'], toits: [['#64748b', '#475569'], ['#78716c', '#57534e'], ['#52617a', '#3d4a60']],
    embleme: (cx, cy) => vG(cx, cy, `<rect x="-6.5" y="-6.5" width="10.5" height="5.2" rx="1.6" fill="#c084fc"/><path d="M4 -3.9 h2.6 v4.2 h-5.6 v2.4" fill="none" stroke="#94a3b8" stroke-width="1.3"/><rect x="-.2" y="2.4" width="2.4" height="4.6" rx="1" fill="#b45309"/>`),
    stock: (x, y) => ['#f472b6', '#38bdf8', '#facc15'].map((c, k) => `<rect x="${x + 1 + k * 8}" y="${y - 8}" width="6.4" height="8" rx="1" fill="#cbd5e1"/><rect x="${x + 1 + k * 8}" y="${y - 6}" width="6.4" height="3" fill="${c}"/><path d="M${x + 1.8 + k * 8} ${y - 8} q2.4 -3.4 4.8 0" fill="none" stroke="#94a3b8" stroke-width=".8"/>`).join(''),
    mur: h => `<rect x="${h.x + 2}" y="${h.wy}" width="${h.w - 4}" height="${h.g - h.wy - 3}" fill="${['#f472b6', '#38bdf8', '#facc15', '#4ade80', '#c084fc'][h.i % 5]}" opacity=".62"/>`,
    fournitures: 'Peintures, enduits, rouleaux', outils: 'Escabeaux, ponceuse, pistolet', charge: [WH, '#ec4899'],
    cour: n(9, i => { const row = i < 4 ? 0 : i < 7 ? 1 : 2, k = i - [0, 4, 7][row]; return bucket(2 + row * 6.5 + k * 13, 32 - row * 11.5, POTS[i]); }),
    etabli: l('M6 41 L15.5 12 L25 41', M2, 2) + n(3, i => l(`M${q(8.6 + i * 2.3)} ${34 - i * 7} H${q(22.4 - i * 2.3)}`, M2, 1.5)) + r(11, 10.5, 9, 2.6, M3, 1) + r(11.5, 1.5, 8, 9, WH, 1.5) + r(11.5, 4, 8, 3, '#ec4899')
      + l('M45 41 L37 10', W1, 1.7) + l('M37 10 h4.4 v-2.6', M3, 1.3) + r(29, 3.4, 13, 5, COLD, 2.5) + p('M27 37 h17 l-2 4.6 h-13 z', '#475569') + r(30, 37, 10, 1.7, COLD),
    ouvrage: r(0, 0, 46, 26, '#e5e7eb', 1) + r(0, 0, 24, 26, '#38bdf8', 1) + r(22, 2, 7, 5, '#38bdf8', 2.5) + r(22, 10.5, 10, 5, '#38bdf8', 2.5) + r(22, 19, 6, 5, '#38bdf8', 2.5)
      + r(33.4, 9, 4.2, 8, WH, 1.6) + l('M37.6 13 H41.5 V22', M3, 1.4) + r(0, 24, 46, 2, '#fde047'),
    galerie: ladder(M2, 24) + r(25.5, 1.4, 7, 6.6, WH, 1.5) + r(25.5, 3.4, 7, 2.4, '#ec4899') + r(8, .6, 1.2, 7.4, '#475569'),
    flanc: r(5, 2.4, 9, 4, '#ec4899', 2) + l('M14 4.4 h3 v2.8 h-6 v2.6', M3, 1) },
  { key: 'chauffagiste', mots: ['chauff', 'clim', 'frigor', 'thermi', 'fumist', 'pompe a chaleur'], rue: 'Rue des Chauffagistes', maison: 'avec sa cheminée qui fume',
    teinte: ['#f97316', '#ea580c'], toits: [['#ea580c', '#c2410c'], ['#64748b', '#475569'], ['#b45309', '#92400e']],
    embleme: (cx, cy) => vG(cx, cy, `<path d="M.2 -7 c3.8 3.6 5.2 6 5.2 8.6 a5.4 5.4 0 0 1 -10.8 0 c0 -2 .9 -3.6 2.4 -5.2 c.3 1.6 .9 2.5 1.8 2.8 c-.6 -2.4 .2 -4.4 1.4 -6.2 z" fill="#fb923c"/><path d="M0 0 c1.8 1.6 2.4 2.6 2.4 3.8 a2.4 2.4 0 0 1 -4.8 0 c0 -1.4 1 -2.6 2.4 -3.8 z" fill="#fde68a"/>`),
    stock: (x, y) => `<rect x="${x + 1}" y="${y - 11}" width="22" height="2" rx="1" fill="#94a3b8"/>` + [0, 1, 2, 3, 4, 5].map(k => `<rect x="${x + 1.5 + k * 3.6}" y="${y - 10}" width="2.8" height="8.5" rx="1.2" fill="#e2e8f0"/>`).join('') + `<rect x="${x + 2.5}" y="${y - 1.5}" width="1.4" height="1.5" fill="#94a3b8"/><rect x="${x + 20}" y="${y - 1.5}" width="1.4" height="1.5" fill="#94a3b8"/>`,
    detail: h => { const cx = h.x + (h.flip ? 7.5 : h.w - 7.5); return `<rect x="${cx - 2.3}" y="${h.ry - 5}" width="4.6" height="8" fill="#78716c"/><rect x="${cx - 3}" y="${h.ry - 6}" width="6" height="2" rx=".6" fill="#57534e"/><circle class="v-smoke" cx="${cx + 1.5}" cy="${h.ry - 9.5}" r="2.2"/><circle class="v-smoke" cx="${cx + 4}" cy="${h.ry - 13.5}" r="2.9"/><rect x="${h.wx}" y="${h.fy}" width="7" height="7" rx="1" fill="#fdba74"/>`; },
    fournitures: 'Chaudières, radiateurs, tubes', outils: 'Analyseur, cintreuse, poste à souder', charge: [WH, HOT],
    cour: r(1, 40, 3, 2, M3) + r(12, 40, 3, 2, M3) + r(0, 5, 16, 35.5, '#f1f5f9', 7) + r(0, 24, 16, 2.6, M1) + c(8, 14, 2.6, HOT) + r(6.5, 2, 3, 3.4, M2)
      + radiator(19.5, 19, 6, 21) + r(20, 40, 2, 2, M3) + r(38.5, 40, 2, 2, M3) + r(45, 17, 8.4, 25, '#2563eb', 4) + r(47.6, 12.6, 3.2, 5, M2, 1) + r(45, 24, 8.4, 2.4, '#1d4ed8'),
    etabli: r(12, 0, 6, 4.4, M2) + r(4, 4, 22, 28, WH, 3) + r(7, 8, 16, 7.4, INK, 1.5) + r(9, 10, 6.4, 3.4, '#22c55e', .5) + c(19.4, 11.7, 1.7, M2) + c(15, 23.4, 4.4, INK) + p('M15 26.6 q-3.4 -2.4 0 -6.4 q3.4 4 0 6.4 z', '#fb923c')
      + r(8, 32, 2.6, 10, HOT) + r(13.7, 32, 2.6, 10, M2) + r(19.4, 32, 2.6, 10, COLD) + radiator(30, 20, 5, 19) + r(31, 39, 2, 3, M3) + r(44.5, 39, 2, 3, M3) + c(29.4, 36.4, 1.7, HOT),
    ouvrage: radiator(2, 7, 7, 15) + l('M1.6 20.5 V26', HOT, 2) + l('M28 20.5 V26', COLD, 2) + c(28.4, 10, 1.7, M2) + l('M33 4 h11 v4.4 h-11 v4.4 h11 v4.4 h-11 v4.4 h11 v4.4', HOT, 1.9),
    galerie: r(3, 1, 25, 7, '#f1f5f9', 3.5) + r(11, 1, 2, 7, M1) + c(22, 4.5, 1.5, HOT) + r(8, 7.2, 1.2, .8, '#475569') + r(24, 7.2, 1.2, .8, '#475569'),
    flanc: p('M11 1.4 q5.4 5.4 0 8.8 q-5.4 -3.4 0 -8.8 z', '#f97316') },
  // repli : « Autre », metier vide ou texte libre non reconnu
  { key: 'autre', mots: [], rue: 'Rue des Artisans', maison: 'toute neuve',
    teinte: ['#64748b', '#475569'], toits: [['#f59e0b', '#d97706'], ['#64748b', '#475569'], ['#0d9488', '#0f766e']],
    embleme: (cx, cy) => vG(cx, cy, `<rect x="-1.2" y="-2.5" width="2.6" height="9.5" rx="1.2" transform="rotate(-35)" fill="#b45309"/><rect x="-6" y="-6.4" width="10.5" height="4.8" rx="1.2" transform="rotate(-35)" fill="#94a3b8"/>`),
    stock: (x, y) => [[x, 11], [x + 12.5, 8]].map(([cx, s]) => `<rect x="${cx}" y="${y - s}" width="11" height="${s}" rx="1" fill="#b98a44"/><path d="M${cx + 1} ${y - s + 1} l9 ${s - 2} M${cx + 10} ${y - s + 1} l-9 ${s - 2}" stroke="#8a6428" stroke-width="1"/><rect x="${cx}" y="${y - s}" width="11" height="${s}" rx="1" fill="none" stroke="#8a6428" stroke-width="1"/>`).join(''),
    detail: h => h.i % 3 ? '' : `<rect x="${h.x + (h.flip ? 5 : h.w - 9.5)}" y="${h.ry - 4}" width="4.5" height="7" fill="#78716c"/>`,
    fournitures: 'Matériaux et fournitures', outils: 'Outils et machines', charge: ['#f59e0b', '#d97706'],
    cour: pallet(0, 38, 24) + r(1, 23, 22, 15, W2, 1.5) + l('M1.8 23.8 L22.2 37.2 M22.2 23.8 L1.8 37.2', W3, 1.2) + r(5, 10, 16, 13, W1, 1.5) + l('M5.8 10.8 L20.2 22.2', W3, 1.2)
      + r(28, 20, 11, 22, '#0ea5e9', 3) + r(28, 25, 11, 1.8, '#0369a1') + r(28, 35, 11, 1.8, '#0369a1') + r(42, 27, 11, 15, M2, 2) + r(42, 27, 11, 3, M3, 2),
    etabli: bench() + r(7, 14, 17, 8, '#dc2626', 1.5) + l('M11 14 q4.5 -5.4 9 0', '#7f1d1d', 1.5) + r(14.4, 17, 2.2, 2.2, '#fde68a') + vise(29)
      + r(6, 0, 34, 9, M3, 1.5) + l('M11 2.4 v4.4 M9.4 2.4 h3.2', M1, 1.4) + l('M19 2 l0 5', M1, 1.4) + o(19, 2.6, 1.3, M1, 1.1) + l('M26 6.6 l4 -4', M1, 1.4) + l('M34 2 v5', '#facc15', 1.6),
    ouvrage: r(2, 9, 2, 17, M3) + r(42, 9, 2, 17, M3) + n(6, i => r(4 + i * 6.34, 11, 6.34, 5.4, i % 2 ? WH : '#f97316')) + r(4, 19.6, 38, 1.6, M2) + p('M19.4 26 L22.6 15.6 L25.8 26 Z', '#f97316') + r(20.7, 20.4, 3.8, 2, WH),
    galerie: r(4, 2.4, 10, 5.6, W2, 1) + r(16, 4, 12, 4, M2, 1) + r(8, 7.2, 1.2, .8, '#475569') + r(24, 7.2, 1.2, .8, '#475569'),
    flanc: c(11, 6, 3.6, M2) + c(11, 6, 1.5, WH) },
  ];
})();
const vNorm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const vTrade = text => { const t = vNorm(text); return (t && V_TRADES.find(m => m.mots.some(w => t.includes(w)))) || V_TRADES[V_TRADES.length - 1]; };

// ---- La rue des chantiers livres : une maison par chantier termine ou archive ----
const V_DY = 64;                                           // hauteur de la rangée de plus du patron : la Comptabilité prend la place des Trophées, qui descendent là
const V_CAP = 8;                                            // maisons dessinees au plus ; au-dela, un « +N »
const V_HX = i => (i < 4 ? 10 : 50) + 33 * i;               // bord gauche de la maison n° i (la place est au milieu)
export const V_STEPS = [                                           // les paliers : ce qui arrive dans la rue, et quand
  { n: 1,  nom: 'le nom de la rue',  quoi: 'la rue reçoit sa chaussée et son nom' },
  { n: 5,  nom: 'la fontaine',       quoi: 'la fontaine arrive sur la place' },
  { n: 10, nom: "l'horloge",         quoi: "la tour de l'horloge s'élève au bout de la rue" },
  { n: 25, nom: 'le second rang',    quoi: 'un second rang de toits pousse derrière la rue' },
];

// Le dessin. `b` decrit chaque batiment : { label, sub, n, tone, aria }. `T` = habillage du metier, `liv` = chantiers livres.
// Rend { svg, parts } : chaque morceau qui peut changer vit dans un <g data-part>, et `parts` garde son texte pour comparer ensuite.
function villageSvg(b, { sites, pawns, team, van, lit, at, trade: T = vTrade(''), life = {}, route = 0, tag = '', liv = { count: 0, names: [], from: null } }) {
  const o = [], top = [], parts = new Map(), dy = b.accounting ? V_DY : 0, H = 590 + dy;   // dy : la rue des chantiers livrés descend d'une rangée
  const part = (key, html, to = o) => { parts.set(key, html); to.push(`<g data-part="${escapeHtml(key)}">${html}</g>`); };
  const shadow = (x, y, w) => `<ellipse class="v-shadow" cx="${x + w / 2}" cy="${y}" rx="${w / 2 + 4}" ry="6"/>`;
  const tree = (x, y, s = 1) => `<ellipse class="v-shadow" cx="${x}" cy="${y + 13 * s}" rx="${9 * s}" ry="3.5"/><rect class="v-trunk" x="${x - 2}" y="${y + 2 * s}" width="4" height="${11 * s}"/><circle class="v-tree" cx="${x}" cy="${y - 4 * s}" r="${10 * s}"/><circle class="v-tree2" cx="${x - 3 * s}" cy="${y - 7 * s}" r="${5.5 * s}"/>`;
  // un lampadaire allume par jour de journal, jusqu'a cinq ; ils restent allumes
  const lamp = (x, y, on) => (on ? `<circle class="v-glow v-halo" cx="${x}" cy="${y}" r="20"/><circle class="v-glow" cx="${x}" cy="${y}" r="9"/>` : '') + `<rect class="v-sub" x="${x - 1}" y="${y}" width="2" height="16"/><circle class="${on ? 'v-lamp' : 'v-lamp-off'}" data-lamp="${on ? 'on' : 'off'}" cx="${x}" cy="${y}" r="3.2"/>`;
  const person = (x, y, c) => `<ellipse class="v-shadow" cx="${x}" cy="${y + 12}" rx="6.5" ry="2.6"/><rect x="${x - 5}" y="${y - 2}" width="10" height="13" rx="4" fill="${c}"/><circle cx="${x}" cy="${y - 6}" r="4.6" fill="#f1c9a5"/><path d="M${x - 5.4} ${y - 6.5} a5.4 5.4 0 0 1 10.8 0 z" fill="#fbbf24"/><rect x="${x - 6.4}" y="${y - 7.3}" width="12.8" height="1.8" rx=".9" fill="#f59e0b"/>`;
  const road = (x, y, w, h) => `<rect class="v-edge" x="${x - 2}" y="${y - 2}" width="${w + 4}" height="${h + 4}" rx="10"/><rect class="v-path" x="${x}" y="${y}" width="${w}" height="${h}" rx="8"/>`;
  // chantier : six etages, un etage plein par sixieme de taches faites
  // `done` : ce qui est deja pose de l'etage en cours (0 a 1)
  const site = (x, y, w, floor, crane, busy, done = 0) => {
    const fh = 13, h = FLOORS * (fh + 2), s = [shadow(x, y + h + 2, w)], wy = y + h - floor * (fh + 2);
    busy = busy && floor < FLOORS;   // immeuble fini : plus rien a poser
    for (let i = 0; i < FLOORS; i++) { const fy = y + h - (i + 1) * (fh + 2);
      s.push(i < floor ? `<rect x="${x}" y="${fy}" width="${w}" height="${fh}" rx="2" fill="#f59e0b"/><rect x="${x}" y="${fy + fh - 3}" width="${w}" height="3" rx="1.5" fill="#d97706"/>` + [0, 1, 2].map(k => `<rect x="${x + 7 + k * ((w - 22) / 2)}" y="${fy + 3}" width="8" height="6" rx="1" fill="#04060d" opacity=".45"/>`).join('')
                       : busy && i - floor < 2 ? '' : `<rect class="v-dash" x="${x + .5}" y="${fy + .5}" width="${w - 1}" height="${fh - 1}" rx="2"/>`); }
    s.push(`<rect class="v-sub" x="${x - 4}" y="${y - 2}" width="1.6" height="${h + 2}" opacity=".8"/><rect class="v-sub" x="${x + w + 2.4}" y="${y - 2}" width="1.6" height="${h + 2}" opacity=".8"/>`);
    if (crane) { const drop = floor >= FLOORS ? 4 : floor === FLOORS - 1 ? 7 : 16;   // le crochet remonte quand l'immeuble arrive en haut
      s.push(`<rect x="${x + w + 12}" y="${y - 34}" width="3" height="${h + 34}" fill="#f59e0b"/><rect x="${x - 8}" y="${y - 34}" width="${w + 32}" height="3" fill="#f59e0b"/><rect class="v-sub" x="${x + 6}" y="${y - 31}" width="1" height="${drop}"/>`
        + (floor >= FLOORS ? `<rect class="v-sub" x="${x + 4.5}" y="${y - 27}" width="4" height="2.4" rx="1"/>` : `<rect x="${x + 1}" y="${y - 31 + drop}" width="11" height="6.4" rx="1" fill="${T.charge[0]}"/><rect x="${x + 1}" y="${y - 31 + drop + 4.4}" width="11" height="2" rx="1" fill="${T.charge[1]}"/>`)
        + `<rect class="v-wall2" x="${x + w + 8}" y="${y + h - 4}" width="11" height="6"/>`); }
    if (busy) s.push(`<g data-work transform="translate(${x} ${wy - .5 - 26 * w / 46}) scale(${w / 46})">${T.ouvrage}</g>`);
    if (done > 0 && floor < FLOORS) s.push(`<g data-fill="${Math.round(done * 100)}"><rect class="v-card" x="${x}" y="${wy - 7}" width="${w}" height="5" rx="2.5"/><rect x="${x}" y="${wy - 7}" width="${Math.max(5, Math.round(w * done * 10) / 10)}" height="5" rx="2.5" fill="#fbbf24"/></g>`);
    return s.join('');
  };
  const lot = (x, y, w) => `<rect class="v-dash" x="${x}" y="${y + 52}" width="${w}" height="38" rx="4"/><rect class="v-trunk" x="${x + w / 2 - 1}" y="${y + 60}" width="2" height="22"/><rect class="v-card" x="${x + w / 2 - 15}" y="${y + 56}" width="30" height="13" rx="2" stroke="#f59e0b" stroke-width="1.2"/><rect x="${x + w / 2 - 10}" y="${y + 61}" width="20" height="3" rx="1.5" fill="#f59e0b"/>`;
  // un batiment = une zone qu'on peut toucher ou atteindre au clavier
  const zone = (key, [x, y, w, h], body) => { const i = b[key]; if (!i) return;
 part(`b:${key}`, `<g data-b="${escapeHtml(key)}" role="button" tabindex="0" aria-label="${escapeHtml(i.aria)}">${body}<rect class="v-focus" x="${x - 6}" y="${y - 6}" width="${w + 12}" height="${h + 12}" rx="14"/><rect class="v-hit" x="${x - 6}" y="${y - 6}" width="${w + 12}" height="${h + 12}"/></g>`); };
  // une etiquette tient dans sa place [lo, hi] : deux etiquettes voisines ne peuvent donc pas se chevaucher (voir fitVillagePills)
  const pill = (key, cx, y, an = 'mid', { lo = 4, hi = 386, leftOf = false } = {}) => { const i = b[key]; if (!i) return;
    const label = escapeHtml(i.label), bw = i.n != null ? Math.max(22, String(i.n).length * 6.5 + 12) : 0;
    const w = Math.min(hi - lo, Math.max(i.label.length * 6.7 + 20 + (bw ? bw + 6 : 0), i.sub ? i.sub.length * 5.1 + 20 : 0)), x = Math.max(lo, Math.min(hi - w, an === 'end' ? cx - w : an === 'start' ? cx : cx - w / 2));
 part(`p:${key}`, `<g data-b="${escapeHtml(i.to || key)}" data-pill data-cx="${cx}" data-an="${an}" data-lo="${lo}" data-hi="${hi}"${leftOf ? ' data-left-of' : ''} aria-hidden="true"><rect class="${i.plate ? 'v-plate' : 'v-pill'}" x="${x}" y="${y}" width="${w}" height="${i.sub ? 33 : 22}" rx="${i.plate ? 5 : 11}"/><text class="${i.plate ? 'v-plate-t' : 'v-ink'}" data-t x="${x + 10}" y="${y + 15.5}" font-size="${i.plate ? 11 : 12}" font-weight="700">${label}</text>`
      + (i.n != null ? `<rect data-br x="${x + w - bw - 4}" y="${y + 3.5}" width="${bw}" height="15" rx="7.5" fill="${V_BADGE[i.tone] || V_BADGE.amber}"/><text data-bt x="${x + w - bw / 2 - 4}" y="${y + 14.7}" text-anchor="middle" font-size="10.5" font-weight="800" fill="#04060d">${escapeHtml(i.n)}</text>` : '')
      + (i.sub ? `<text class="v-sub" data-s x="${x + 10}" y="${y + 27.5}" font-size="10">${escapeHtml(i.sub)}</text>` : '') + '</g>', top); };

  // ---- sol, chemins, verdure ----
  o.push(`<rect class="v-ground" width="390" height="${H}"/>`);
  [[262, 8, 122, 52], [4, 122, 66, 26], [112, 158, 52, 84], [324, 332, 62, 40], [120, 20, 24, 60], [4, 496 + dy, 382, 48], ...(dy ? [[4, 486, 140, 58], [278, 528, 108, 22]] : [])].forEach(([x, y, w, h], i) => o.push(`<rect class="${i % 2 ? 'v-grass2' : 'v-grass'}" x="${x}" y="${y}" width="${w}" height="${h}" rx="18" opacity=".7"/>`));
  o.push(road(150, 300, 18, 252 + dy), road(-10, 292, 410, 30), road(180, 140, 30, 164), road(64, 250, 30, 60), road(296, 250, 30, 60), road(44, 322, 28, 50), road(196, 322, 28, 50));
  if (team) o.push(road(331, 322, 28, 62));
  for (let x = 6; x < 390; x += 26) o.push(`<rect class="v-edge" x="${x}" y="306" width="12" height="2" rx="1"/>`);
  [[10, 132, .8], [150, 196, .8], [284, 50, .85], [298, 348, .7], [378, 338, .6], ...(team ? [] : [[328, 394, 1.1], [362, 410, .9]])].forEach(a => o.push(tree(...a)));
  [[170, 286], [262, 332], [128, 332], [300, 286], [236, 286]].forEach((a, i) => part(`lamp:${i}`, lamp(...a, i < lit)));

  // ---- batiments ----
  // les bâtiments se dessinent dans batiments.js ; `life` : ce qu'ils montrent de l'entreprise
  const place = (key, x, y, scale = 1, more = '', w = 0) => zone(key, [x, y, w || SIZE[key][0] * scale, SIZE[key][1] * scale], drawBuilding(key, x, y, life[key], scale) + more);
  place(dy ? 'accounting' : 'rewards', 20, 19); place('todos', 140, 19); place('planning', 26, 151);
  const S = [[248, 150, 56], [330, 150, 46]];
  sites.forEach((p, i) => zone(`site:${p.id}`, [S[i][0] - 4, S[i][1] - (i ? 0 : 34), S[i][2] + (i ? 8 : 24), 92 + (i ? 0 : 34)], site(...S[i], p.floor, !i, p.status === 'en_cours' || p.floor > 0, p.part)));
  if (sites.length < 2) zone('projects', sites.length ? [326, 198, 54, 46] : [244, 198, 136, 46], S.slice(sites.length).map(a => lot(...a)).join(''));
  zone('messages', [316, 26, 42, 36], `<rect class="v-trunk" x="322" y="36" width="2" height="26"/><rect class="v-trunk" x="350" y="36" width="2" height="26"/><rect class="v-card v-board" x="316" y="26" width="42" height="26" rx="3"/><rect x="321" y="31" width="14" height="7" fill="#fbbf24"/><rect class="v-sub" x="338" y="31" width="15" height="4"/><rect class="v-sub" x="321" y="41" width="20" height="3"/><rect x="344" y="39" width="9" height="8" fill="#38bdf8"/>`);
  // la camionnette des intervenants roule sur la grand-rue, aux couleurs du metier
  if (van) zone('contractors', [14, 282, 64, 44], `<g transform="translate(-4 -48.3) scale(1.15)"><ellipse class="v-shadow" cx="46" cy="320" rx="24" ry="3.5"/><g data-load transform="translate(23 288)">${T.galerie}</g><rect x="24" y="296" width="32" height="20" rx="3" fill="#f8fafc"/><rect x="24" y="307" width="32" height="3" fill="${T.teinte[0]}"/><g transform="translate(24 296)">${T.flanc}</g><rect x="54" y="301" width="14" height="15" rx="3" fill="#cbd5e1"/><rect x="58" y="303" width="8" height="6" rx="1" fill="#38bdf8"/><circle class="v-door" cx="33" cy="318" r="3.6"/><circle class="v-door" cx="60" cy="318" r="3.6"/></g>`);
  // depot et atelier : meme batiment pour tous ; la cour et l'etabli disent le metier
  // en stock : sur les rayons ; commande en route : en pointille, devant (six au plus, le compte exact est dans la fiche)
  const way = many(Math.min(6, route), k => `<rect data-crate="route" x="${11.6 + 12 * k}" y="433" width="8.8" height="8.8" rx="1.5" fill="none" stroke="#f59e0b" stroke-width="1.3" stroke-dasharray="2.4 1.8"/>`);
  place('materials', 8, 354, 1, way + `<ellipse class="v-shadow" cx="117" cy="437" rx="30" ry="4"/><g data-yard="${escapeHtml(T.key)}" transform="translate(88 391) scale(1.08)">${T.cour}</g>`, 138);
  place('tools', 174, 354, 1, `<ellipse class="v-shadow" cx="273" cy="437" rx="27" ry="4"/><g data-bench transform="translate(249 391) scale(1.06)">${T.etabli}</g>`, 124);
  if (team) place('team', 308, 365);
  // ---- la rangee de plus, chez le patron : les Trophees, pres des chantiers livres ----
  if (dy) { o.push(road(166, 522, 22, 12), tree(28, 508, .8), tree(66, 520, .65), tree(112, 506, .75), tree(368, 520, .6));
    place('rewards', 190, 485.5, .8); }

  // ---- la rue des chantiers livres ----
  const G = 541, n = liv.count, shown = Math.min(n, V_CAP), isNew = k => liv.from != null && liv.from < k ? ' class="v-new"' : '';
  const home = (x, i, name) => {
    const w = 28, [a, d] = T.toits[i % T.toits.length], wy = G - 19 - [0, 4, 2][i % 3], ry = wy - 14, flip = i % 2, dx = x + (flip ? 5 : w - 11), wx = x + (flip ? w - 12 : 5), h = { x, w, wy, ry, g: G, dx, wx, fy: wy + 4.5, i, a, d, flip };
    return `<g data-home${isNew(i + 1)}>${name ? `<title>${escapeHtml(name)}</title>` : ''}<ellipse class="v-shadow" cx="${x + w / 2}" cy="${G + 1}" rx="${w / 2 + 2}" ry="3"/>`
      + `<rect class="v-wall" x="${x + 2}" y="${wy}" width="${w - 4}" height="${G - wy}"/>${T.mur ? T.mur(h) : ''}<rect class="v-wall2" x="${x + 2}" y="${G - 3}" width="${w - 4}" height="3"/>`
      + (T.toit ? T.toit(h) : `<rect x="${x}" y="${ry}" width="${w}" height="15.5" rx="2.5" fill="${a}"/><rect x="${x}" y="${ry + 6}" width="${w}" height="2" fill="${d}" opacity=".55"/><rect x="${x}" y="${ry + 11}" width="${w}" height="4.5" rx="1.8" fill="${d}"/>`)
      + `<rect class="v-door" x="${dx}" y="${G - 11}" width="6" height="11" rx="1"/><rect class="v-win" x="${wx}" y="${h.fy}" width="7" height="7" rx="1.2"/>${T.detail ? T.detail(h) : ''}</g>`;
  };
  const plot = (x, next) => `<rect class="v-plot${next ? ' v-plot-next' : ''}" x="${x + 2.5}" y="${G - 20}" width="23" height="20" rx="2"/>`;
  const st = [];
  st.push(n ? road(-10, 546, 410, 14) : '<rect class="v-track" x="6" y="545" width="378" height="7" rx="3.5"/>');
  if (n >= 25) [0, 1, 2, 4, 5, 6].forEach(j => { const x = V_HX(j) + 19, c = T.toits[(j + 1) % T.toits.length];
    st.push(`<g data-back${isNew(25)}><rect class="v-wall2" x="${x + 2}" y="505" width="20" height="34"/><rect x="${x}" y="494" width="24" height="13" rx="2" fill="${c[1]}"/><rect x="${x}" y="503" width="24" height="3" fill="${c[0]}" opacity=".5"/></g>`); });
  // la place : un rond-point, puis la fontaine au 5e chantier livre
  if (n >= 5) st.push(`<g data-step="5"${isNew(5)}><circle class="v-edge" cx="159" cy="531" r="16.5"/><circle class="v-path" cx="159" cy="531" r="14.5"/><ellipse class="v-stone" cx="159" cy="533" rx="11.5" ry="5.8"/><ellipse class="v-water" cx="159" cy="532.4" rx="9" ry="3.9"/><rect class="v-stone" x="157.5" y="520" width="3" height="12.5"/><ellipse class="v-stone" cx="159" cy="521.5" rx="5.2" ry="2"/><path class="v-jet" d="M159 518 q-5 1 -6 11.5 M159 518 q5 1 6 11.5"/><circle class="v-water" cx="159" cy="517.6" r="1.5"/></g>`);
  else if (n >= 1) st.push('<ellipse class="v-plot" cx="159" cy="532" rx="10" ry="5"/>');
  for (let i = 0; i < shown; i++) st.push(home(V_HX(i), i, liv.names[shown - 1 - i]));
  // les terrains a batir jusqu'au bout du rang, puis la verdure qui attend son tour
  const plots = n >= V_CAP ? 0 : Math.max(1, (n < 4 ? 4 : V_CAP) - n);
  for (let i = n; i < n + plots; i++) st.push(plot(V_HX(i), i === n));
  for (let i = n + plots; i < V_CAP; i++) st.push(tree(V_HX(i) + 14 + (i % 2 ? 3 : -3), G - 12 - (i % 2) * 3, i % 2 ? .62 : .75));
  // aucun chantier livre : le premier terrain est pret, avec son panneau et les materiaux du metier
  if (!n) st.push(`<g data-empty>${T.stock(V_HX(0) + 2, G - 2)}<rect class="v-trunk" x="39.5" y="${G - 28}" width="2" height="28"/><rect class="v-card" x="29.5" y="${G - 39}" width="22" height="13" rx="2" stroke="#f59e0b" stroke-width="1.2"/><rect x="33" y="${G - 34}" width="15" height="3" rx="1.5" fill="#f59e0b"/></g>`);
  if (n >= 10) st.push(`<g data-step="10"${isNew(10)}><ellipse class="v-shadow" cx="363" cy="${G + 1}" rx="14" ry="3"/><rect class="v-wall" x="354" y="501" width="18" height="${G - 501}"/><rect class="v-wall2" x="354" y="${G - 3}" width="18" height="3"/><path d="M350.5 503 L363 486 L375.5 503 z" fill="${T.teinte[0]}"/><rect x="350.5" y="501" width="25" height="3.4" rx="1.4" fill="${T.teinte[1]}"/><circle cx="363" cy="514" r="5.8" fill="#f8fafc" stroke="${T.teinte[1]}" stroke-width="1.4"/><path d="M363 514.2 v-3.8 M363 514.2 h2.9" fill="none" stroke="#0f172a" stroke-width="1.2" stroke-linecap="round"/><rect class="v-win" x="360.8" y="523.5" width="4.4" height="4.4" rx="1"/><rect class="v-door" x="360" y="${G - 9.5}" width="6" height="9.5" rx="2.4"/></g>`);
  else if (n >= 5) st.push(`<rect class="v-plot" x="354" y="${G - 28}" width="18" height="28" rx="2"/>`);
  else st.push(tree(362, G - 14, .8));
  if (n > shown) st.push(`<rect class="v-trunk" x="329" y="526" width="2" height="15"/>`);   // le poteau du « +N »
  zone('delivered', [10, 494 + dy, 370, 62], `<g data-street="${n}" data-trade="${escapeHtml(T.key)}"${dy ? ` transform="translate(0 ${dy})"` : ''}>${st.join('')}</g>`);

  // ---- l'equipe, la ou le planning l'a placee aujourd'hui ----
  const SPOT = [[[230, 194], [230, 212], [230, 230]], [[340, 230], [353, 232], [366, 230]]];
  part('pawns', pawns.map((list, i) => list.slice(0, 3).map((c, k) => person(...SPOT[i][k], c)).join('')).join(''));

  // ---- etiquettes (au-dessus de tout) ----
  pill(dy ? 'accounting' : 'rewards', 70, 94, 'mid', { hi: 136 }); pill('todos', 195, 104, 'mid', { lo: 140, hi: 242 });
  pill('messages', 338, 64, 'mid', { lo: 262 }); pill('projects', 318, 99, 'mid', { lo: 248 });
  pill('planning', 8, 244, 'start', { hi: 136 });
  // les deux chantiers se partagent la largeur sous les immeubles : celui de droite d'abord, l'autre prend la place qui reste
  if (sites[1]) pill(`site:${sites[1].id}`, 386, 247, 'end', { lo: 262 });
  if (sites[0]) pill(`site:${sites[0].id}`, sites[1] ? 284 : 344, 247, 'end', { lo: 140, hi: sites[1] ? 386 : 344, leftOf: !!sites[1] });
  pill('contractors', 8, 326, 'start', { hi: 124 });
  pill('materials', 77, 446, 'mid', { hi: 146 }); pill('tools', 230, 446, 'mid', { lo: 172, hi: 286 }); pill('team', 345, 446, 'mid', { lo: 290 });
  if (dy) pill('rewards', 266, 504, 'start', { lo: 264 });
  pill('plate', 6, 566 + dy, 'start', { hi: 172 });
  pill('delivered', n ? 384 : 195, (n ? 566 : 554) + dy, n ? 'end' : 'mid', { lo: n ? 178 : 4 });
  if (n > shown) { const t = `+${n - shown}`, w = Math.min(40, t.length * 7.4 + 12);
    top.push(`<g data-b="delivered" data-pill data-fixed data-more aria-hidden="true"><rect class="v-pill" x="${330 - w / 2}" y="${511 + dy}" width="${w}" height="19" rx="9.5"/><text class="v-ink" x="330" y="${524.6 + dy}" text-anchor="middle" font-size="11.5" font-weight="800"${t.length > 4 ? ' textLength="30" lengthAdjust="spacingAndGlyphs"' : ''}>${escapeHtml(t)}</text></g>`); }

  // le jour montre par les pions, quand ce n'est pas aujourd'hui
  part('tag', tag ? `<g data-daytag aria-hidden="true"><rect x="${186 - tag.length * 3.9}" y="184" width="${tag.length * 7.8 + 20}" height="20" rx="10" fill="#f59e0b"/><text x="196" y="198.2" text-anchor="middle" font-size="12" font-weight="800" fill="#04060d">${escapeHtml(tag)}</text></g>` : '', top);

  const svg = `<svg viewBox="0 0 390 ${H}" xmlns="http://www.w3.org/2000/svg" role="group" aria-label="Le village de ton entreprise : chaque bâtiment ouvre une rubrique">${o.join('')}${top.join('')}
    <g class="v-me" style="transform:translate(${at[0]}px,${at[1]}px)" aria-hidden="true">${person(0, 0, '#f43f5e')}<path class="v-mark" d="M-5 -22 h10 l-5 6 z" fill="#fbbf24"/></g></svg>`;
  return { svg, parts };
}
// Ajuste chaque etiquette a la largeur reelle de son texte (les polices varient d'un telephone a l'autre).
// Une etiquette ne sort jamais de sa place [data-lo, data-hi] : on raccourcit le texte s'il le faut.
function fitVillagePills(svg) {
  let last = 0;   // bord gauche de l'etiquette precedente
  const len = e => { try { return e.getComputedTextLength(); } catch (err) { return 0; } };
  $$('[data-pill]:not([data-fixed])', svg).forEach(g => {
    const t = $('[data-t]', g), s = $('[data-s]', g), br = $('[data-br]', g), bt = $('[data-bt]', g), r = $('rect', g);
    let tw = len(t), sw = s ? len(s) : 0;
    if (!tw) return;
    const bw = br ? Number(br.getAttribute('width')) : 0, pad = 20 + (bw ? bw + 6 : 0), an = g.dataset.an, lo = Number(g.dataset.lo);
    let hi = Number(g.dataset.hi), cx = Number(g.dataset.cx);
    if (g.hasAttribute('data-left-of') && last) { hi = Math.min(hi, last - 4); cx = Math.min(cx, hi); }
    const room = hi - lo;
    const cut = (e, w, p) => { for (let txt = e.textContent; w + p > room && txt.length > 5;) { txt = txt.replace(/…$/, '').slice(0, -1).trimEnd() + '…'; e.textContent = txt; w = len(e); } return w; };
    tw = cut(t, tw, pad); if (s) sw = cut(s, sw, 20);
    const w = Math.max(tw + pad, sw + 20), x = Math.max(lo, Math.min(hi - w, an === 'end' ? cx - w : an === 'start' ? cx : cx - w / 2));
    r.setAttribute('x', x); r.setAttribute('width', w); t.setAttribute('x', x + 10);
    if (s) s.setAttribute('x', x + 10);
    if (br) { br.setAttribute('x', x + w - bw - 4); bt.setAttribute('x', x + w - bw / 2 - 4); }
    last = x;
  });
}

// ---- L'accueil ouvert : les donnees lues, le village, l'établi ----
export let home = null;
export const setHome = v => (home = v);   // home se réécrit aussi depuis un autre fichier
export const firstName = id => { const m = (cache.members || []).find(x => x.id === id), f = (m?.first_name || '').trim();
  return f && (cache.members || []).filter(x => (x.first_name || '').trim() === f).length === 1 ? f : memberName(id) || "quelqu'un"; };
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// Messages marques « J'ai lu » dans l'accueil : un par un, sur l'appareil
const msgKey = () => `gc.v.lus.${state.user.id}`;
export const readMsgs = () => { try { const x = JSON.parse(lsGet(msgKey()) || '[]'); return Array.isArray(x) ? x : []; } catch (e) { return []; } };
export const markRead = (id, on) => { const ids = [].concat(id), gc = (cache.notices || []).some(n => ids.includes(n.id)), was = gc ? readNotices() : readMsgs().filter(x => (cache.announcements || []).some(m => m.id === x));
  lsSet(gc ? noticeKey() : msgKey(), JSON.stringify([...was.filter(x => !ids.includes(x)), ...(on ? ids : [])].slice(-200))); refreshBell().catch(() => {}); };
// Annonces de GestChantier (ecrites dans l'espace super-admin) : au village, elles se lisent comme un message
const noticeKey = () => `gc.notices.${state.user.id}`;
export const readNotices = () => { try { const x = JSON.parse(lsGet(noticeKey()) || '[]'); return Array.isArray(x) ? x : []; } catch (e) { return []; } };
export async function loadNotices() {
  const who = state.user?.id, { data, error } = await answered(supa.from('platform_notices').select('*').gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(5));
  if (!error && who === state.user?.id) cache.notices = data || [];   // hors reseau : on garde celles deja lues
}
// Avant, ouvrir la cloche valait lecture, et un message n'etait nouveau que 7 jours : ce qui etait deja ecarte ainsi le reste
function adoptBell() {
  const flag = `gc.v.lus.ok.${state.user.id}`; if (lsGet(flag) || !cache.announcements || loadFailed.has('announcements')) return;
  const cut = Date.parse(lsGet(seenKey()) || '') || Date.now() - 7 * 86400e3, seen = readMsgs();
  const old = cache.announcements.filter(m => Date.parse(m.created_at) <= cut && m.author_id !== state.user.id && !seen.includes(m.id) && Date.now() - Date.parse(m.created_at) < BOARD_MS)
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).map(m => m.id);
  if (old.length) markRead(old, true);
  lsSet(flag, '1');
}
// Un message reste deux semaines au panneau du village ; epingle, il y reste tant qu'un plus recent ne le remplace pas
export const BOARD_MS = 14 * 86400e3;
let justWrote = false;   // on vient d'ecrire un message : le village s'ouvre sur le panneau
export const setJustWrote = v => (justWrote = v);   // justWrote se réécrit aussi depuis un autre fichier

// ---- Le planning : des passages (qui vient, ou, quels jours, pour quelles taches), equipe et intervenants confondus ----
export const askPlanning = (from, to, project = null, who = null) => answered(supa.rpc('planning', { p_from: from, p_to: to, p_project: project, p_who: who }));
// Une lecture qui reste sans reponse est une lecture ratee : sinon l'ecran attendrait sans fin
export const answered = query => withTimeout(query, 12000).catch(error => ({ data: null, error }));
export const seenPassages = new Map();   // pour dire de qui est une tache, dans les listes
const keepPassages = rows => { rows.forEach(p => seenPassages.set(p.id, p)); return rows; };
export const loadPlanning = async (from, to, held) => keepPassages(await readTable('assignments', () => askPlanning(from, to), held));
export const overBy = (p, d, today) => p.state === 'verifie' && d > today;   // il a fini plus tot que prevu : ses jours d'apres ne comptent plus
export const whoKey = x => x.user_id ? `u:${x.user_id}` : `c:${x.contractor_id}`;
export const whoOf = key => key.startsWith('u:') ? { user_id: key.slice(2) } : { contractor_id: key.slice(2) };
export const whoName = (p, short = false) => p.user_id ? ((cache.members || []).some(m => m.id === p.user_id) ? (short ? firstName(p.user_id) : memberName(p.user_id)) : "Quelqu'un qui n'est plus dans l'équipe")
  : p.name || (cache.contractors || []).find(c => c.id === p.contractor_id)?.name || 'Intervenant';
export const ofContractor = t => !!t.passage_id && !t.assigned_to;   // la tache d'un passage de l'equipe est toujours confiee a la personne
export const slotWord = s => E.SLOTS[s] ? ` ${E.SLOTS[s]}` : '';
export const isShut = p => ['termine', 'archive'].includes(p?.status);

// Tout ce que l'accueil montre, calcule a partir des donnees en memoire. `day` : le jour montre par les pions (aujourd'hui, ou demain depuis le planning)
export function homeModel(h) {
  const today = todayISO(), me = state.profile.id, manager = canManage(), r = rewards;
  const todos = cache.todos || [], materials = cache.materials || [], tools = cache.tools || [], members = cache.members || [], passages = h.passages || [], plan = h.plan, day = h.day || today;
  const msgs = [...(cache.announcements || []), ...(h.village ? cache.notices || [] : []).map(n => ({ id: n.id, title: n.title, content: n.body || '', created_at: n.created_at, gc: true }))];
  const bad = t => loadFailed.has(t);
  const active = state.projects.filter(p => ['en_cours', 'planifie'].includes(p.status))
    .map(p => ({ ...p, ...progressOf((r?.projects || []).find(x => x.id === p.id) || { id: p.id }), steps: projectSteps(p.id) }))
    .sort((a, b) => (a.status === 'en_cours' ? 0 : 1) - (b.status === 'en_cours' ? 0 : 1) || b.floor - a.floor);
  // les deux immeubles dessines gardent leur place tant que l'accueil est ouvert
  h.siteIds = (h.siteIds || []).filter(id => active.some(p => p.id === id));
  active.forEach(p => { if (h.siteIds.length < 2 && !h.siteIds.includes(p.id)) h.siteIds.push(p.id); });
  const sites = h.siteIds.map(id => active.find(p => p.id === id));
  const open = sortTodos(todos.filter(t => !t.done)), late = open.filter(t => t.due_date && t.due_date < today), dueToday = open.filter(t => E.todayTask(t, passages, today));
  const byNeed = (a, b) => (a.needed_by || '9').localeCompare(b.needed_by || '9');
  const toOrder = materials.filter(m => m.status === 'a_commander').sort(byNeed), ordered = materials.filter(m => m.status === 'commande').sort(byNeed), stock = materials.filter(m => m.status === 'en_stock');
  const broken = tools.filter(t => t.status !== 'ok');
  // nouveau = ecrit par quelqu'un d'autre, et pas encore marque « J'ai lu » (ouvrir la cloche ne vaut pas lecture)
  const since = Date.now() - BOARD_MS, recent = x => new Date(x.created_at).getTime() > since, seenMsgs = readMsgs(), seenNotices = readNotices();
  const fresh = msgs.filter(x => x.gc ? !seenNotices.includes(x.id) : recent(x) && x.author_id !== me && !seenMsgs.includes(x.id));
  const byDate = [...msgs].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))), board = byDate.find(x => fresh.includes(x) || (!x.gc && recent(x))) || byDate.find(x => x.pinned) || byDate.find(x => x.gc) || null;
  // une ligne par personne et par chantier : quelqu'un sur deux chantiers dans la journee en a deux
  const placed = d => E.onDay(passages, d).filter(({ p }) => !overBy(p, d, today) && (p.contractor_id || members.some(m => m.id === p.user_id))).map(({ p, s }) => ({ p, s, key: whoKey(p), user_id: p.user_id, project_id: p.project_id }));
  const crowd = d => new Set(placed(d).map(a => a.key)).size;
  const mine = d => E.onDay(passages, d).filter(({ p }) => p.user_id === me).map(({ p, s }) => ({ p, s, site: state.projects.find(x => x.id === p.project_id) })).filter(x => x.site);
  // ce qui est a faire pour moi : mes taches, et celles de mes chantiers du jour confiees a personne (pas celles d'un intervenant)
  const here = mine(today), own = open.filter(t => t.assigned_to === me || (!t.assigned_to && !t.passage_id && here.some(x => x.site.id === t.project_id)));
  // Chantiers livres : termines ET archives (meme regle que le compteur de la base), pour que la rue ne retrecisse jamais
  const stamp = p => String(p.updated_at || p.end_date || p.created_at || '');
  const done = state.projects.filter(p => ['termine', 'archive'].includes(p.status)).sort((x, y) => stamp(y).localeCompare(stamp(x)));
  const nDone = Math.max(Number(r?.counts?.delivered) || 0, done.length);
  return { today, me, manager, r, todos, materials, tools, msgs, members, passages, plan, day, bad, active, sites, open, late, dueToday, toOrder, ordered, stock, broken, fresh, board, placed, crowd, mine, own, done, nDone,
    people: members.filter(m => m.status === 'active'), nextStep: V_STEPS.find(x => x.n > nDone), lit: Math.min(5, Number(r?.counts?.journal_days) || 0),
    T: vTrade(state.company?.trade), van: manager && planCan('contractors'), books: isOwner() };
}

// Ce que disent les etiquettes et les lecteurs d'ecran
function villageLabels(m) {
  const { manager, today, open, late, toOrder, broken, fresh, board, active, tools, r, nDone, done, T, bad } = m, lost = 'pas lu';
  const team = m.crowd(today), sites = m.mine(today).map(x => x.site), site = sites[0];
  const b = {
    todos: { label: 'Bureau', sub: bad('todos') ? lost : open.length ? `${plural(open.length, 'tâche')} à faire` : 'rien en attente', n: late.length || null, tone: 'rose',
      aria: `Bureau, à prévoir : ${bad('todos') ? lost : `${plural(open.length, 'tâche')} à faire${late.length ? `, dont ${late.length} en retard` : ''}`}` },
    planning: { label: 'Planning', sub: bad('assignments') ? lost : manager ? (team ? `${team} placé${team > 1 ? 's' : ''} aujourd’hui` : 'personne aujourd’hui') : (site ? sites.length > 1 ? 'toi : 2 chantiers' : `toi : ${vShort(site.name, 14)}` : 'rien pour toi ce jour'),
      aria: `Planning : ${bad('assignments') ? lost : manager ? `${plural(team, 'personne')} prévue${team > 1 ? 's' : ''} sur les chantiers aujourd'hui` : site ? `aujourd'hui tu es sur ${E.list(sites.map(x => x.name))}` : "tu n'es placé sur aucun chantier aujourd'hui"}` },
    projects: { label: 'Chantiers', n: active.length || null, sub: active.length ? '' : 'aucun en cours', aria: `Chantiers : ${active.length} en cours ou planifiés` },
    messages: { label: 'Messages', n: fresh.length || null, sub: bad('announcements') ? lost : board ? vShort(board.title, 22) : 'rien au panneau', aria: `Messages : ${bad('announcements') ? lost : `${fresh.length ? `${fresh.length} ${fresh.length > 1 ? 'nouveaux messages' : 'nouveau message'}` : 'rien de nouveau'}${board ? `. Au panneau : ${board.title}` : ''}`}` },
    materials: { label: 'Dépôt', n: toOrder.length || null, tone: 'rose', sub: bad('materials') ? lost : toOrder.length ? 'à commander' : 'rien à commander', aria: `Dépôt, matériel : ${bad('materials') ? lost : toOrder.length ? `${toOrder.length} à commander` : 'rien à commander'}${m.ordered.length ? `, ${m.ordered.length} en commande` : ''}` },
    tools: { label: 'Atelier', n: broken.length || null, tone: 'orange', sub: bad('tools') ? lost : broken.length ? 'à réparer' : tools.length ? `${plural(tools.length, 'outil')} · tout est là` : 'aucun outil',
      aria: `Atelier, outillage : ${bad('tools') ? lost : broken.length ? `${broken.length} à réparer` : 'tout est en état'}` },
    rewards: { ...(m.books ? { label: 'Trophées', sub: `${r ? r.trophies.length : 0} sur ${TROPHIES.length}` } : { label: `Trophées · ${r ? r.trophies.length : 0} sur ${TROPHIES.length}` }), aria: `Trophées : ${r ? r.trophies.length : 0} sur ${TROPHIES.length}` },
    team: manager ? { label: 'Équipe', n: m.members.length, tone: 'green', aria: `Équipe : ${plural(m.members.length, 'personne')}` } : null,
    contractors: m.van ? { label: 'Intervenants', aria: 'Intervenants et sous-traitants' } : null,
    accounting: m.books ? { label: 'Comptabilité', ...(n => ({ sub: n == null ? 'tickets et factures' : n ? `${n > 99 ? '100 tickets et +' : plural(n, 'ticket')} ce mois` : 'aucun ticket ce mois', aria: `Comptabilité : tes tickets et factures en photo${n == null ? '' : `, ${n > 99 ? 'au moins ' : ''}${n ? plural(n, 'justificatif') : 'aucun'} ce mois-ci`}` }))(ticketsNow()) } : null,
    delivered: { label: 'Chantiers livrés', n: nDone || null, tone: 'green', sub: nDone ? '' : 'Ton premier chantier livré aura sa maison ici',
      aria: nDone ? `Chantiers livrés : ${nDone}, ${T.rue}${done[0] ? `. Dernier livré : ${done[0].name}` : ''}` : 'Chantiers livrés : aucun pour l\'instant. Ton premier chantier livré aura sa maison ici' },
    plate: nDone ? { label: T.rue, plate: true, to: 'delivered' } : null,
  };
  m.sites.forEach((p, i) => { b[`site:${p.id}`] = { label: vShort(p.name, i ? 13 : 17), sub: p.status === 'planifie' && !begun(p) ? 'planifié' : floorWords(p), aria: `Chantier ${p.name} : ${floorWords(p)}${begun(p) ? `, ${E.percentWords(roughly(p)).replace(/%$/, '% fait')}` : ''}` }; });
  return b;
}

// Les passages de la periode montree ; h.site : tous ceux d'un chantier, h.who : tous ceux d'une personne, en plus
export const spanOf = h => { const t = todayISO(); return [h.from && h.from < addDays(t, -14) ? h.from : addDays(t, -14), h.to && h.to > addDays(t, 45) ? h.to : addDays(t, 45)]; };
export const putPassages = (h, rows) => { h.passages = keepPassages(rows); h.plan = E.planRows(rows); };
export const uniq = rows => [...new Map(rows.map(x => [x.id, x])).values()];
export async function readPassages(h) {
  const [from, to] = spanOf(h), site = h.site, who = h.who, extra = (a, b) => askPlanning(from, to, a, b).then(x => x.error ? null : x.data || [], () => null);
  for (let tries = 0; ; tries++) {
    const at = writes, [rows, bySite, byWho] = await Promise.all([loadPlanning(from, to, () => h.at ? h.passages : null), site ? extra(site, null) : [], who ? extra(null, who) : []]);
    if (at !== writes && tries < 3) continue;                 // un geste est passe pendant la lecture
    const lost = !bySite || !byWho, far = lost && h.at ? h.passages.filter(p => p.days.length && !p.days.some(x => x.d >= from && x.d <= to)) : [];   // ce qu'on savait deja, hors de la periode
    if (lost) { if (h.at) setFellBack(fellBack + 1); else loadFailed.add('assignments'); }
    putPassages(h, uniq([...far, ...rows, ...(bySite || []), ...(byWho || [])]));
    if (site && bySite) h.sited = site;                       // tous les passages de ce chantier sont la, meme lointains
    return;
  }
}

// Les recompenses ne sont pas relues ici apres un geste : une fete ne coupe jamais une serie (voir settle)
export async function readHome(h, force, withRewards = true) {
  const today = todayISO();
  await Promise.all([
    withRewards ? loadRewards(force && !!rewards).catch(() => null) : null, needProjects(force) ? loadProjects() : null,
    loadTable('todos', force), loadTable('materials', force), loadTable('tools', force), loadTable('announcements', force), h.village ? loadNotices() : null, loadTable('project_steps', force), loadTable('project_progress', force), loadMembers(force),
    canManage() ? loadTable('contractors', force) : null, canManage() && planCan('contractors') ? loadTable('project_contractors', force) : null,
    readPassages(h), h.village ? loadTickets() : null,
  ]);
  if (!force && h.plan.some(a => !state.projects.some(p => p.id === a.project_id))) await loadProjects();   // un chantier cree entre-temps
  adoptBell();
  h.at = Date.now();
}

// Ce que chaque bâtiment montre (voir batiments.js). `null` : pas lu, donc rien d'affirmé.
function villageLife(m, color) {
  const there = m.placed(m.day), monday = mondayOf(m.day), on = Math.round((dateOf(m.day) - dateOf(monday)) / 86400e3);
  return {
    accounting: { tickets: ticketsNow() },
    todos: { open: m.bad('todos') ? null : m.open.length, late: m.late.length },
    planning: { hour: new Date().getHours(), date: Number(m.day.slice(8)), on, week: m.bad('assignments') ? null : [0, 1, 2, 3, 4].map(i => m.crowd(addDays(monday, i))) },
    materials: { stock: m.bad('materials') ? null : m.stock.length },
    tools: { ok: m.bad('tools') ? null : m.tools.length - m.broken.length, broken: m.broken.length, teinte: m.T.teinte, embleme: m.T.embleme },
    team: { people: m.bad('assignments') ? [] : m.people.map(x => ({ color: color(x.id), out: there.some(a => a.user_id === x.id) })) },
    rewards: { won: m.r ? m.r.trophies.length : null, all: TROPHIES.length },
  };
}
// Les justificatifs du mois en cours, comptés pour le bâtiment de la Comptabilité (le patron seul)
let monthTickets = { of: '', n: null };
const ticketsOf = () => `${state.company?.id}:${todayISO().slice(0, 7)}`, ticketsNow = () => monthTickets.of === ticketsOf() ? monthTickets.n : null;
export async function loadTickets() {
  if (!isOwner()) return;
  const of = ticketsOf(), { from, to } = E.period(todayISO().slice(0, 7));
  const { data, error } = await answered(supa.from('receipts').select('id').gte('day', from).lte('day', to).limit(100));
  if (!error) monthTickets = { of, n: data.length };   // hors réseau : on garde le dernier compte
}

// Le village. Rend { refresh, mark } : `refresh` ne refait que les morceaux qui ont change, `mark` entoure un batiment et y mene le personnage.
function paintVillage(box, h, onTap) {
  let svg, parts, lit = null, tagged = '';
  // ce qui est nouveau depuis la derniere visite se pose avec un petit mouvement (une seule fois)
  const first = homeModel(h), livKey = `gc.v.liv.${state.company?.id || ''}`, seen = lsGet(livKey), from = seen != null && Number(seen) < first.nDone ? Number(seen) : null;
  lsSet(livKey, String(first.nDone));
  const color = (m, id) => V_PAWN[Math.max(0, m.members.findIndex(x => x.id === id)) % V_PAWN.length];
  const draw = m => {
    const mySite = m.mine(m.today)[0]?.site, at = mySite && h.siteIds.includes(mySite.id) ? spot(m, `site:${mySite.id}`) : [196, 310];
    return villageSvg(villageLabels(m), { sites: m.sites, team: m.manager, van: m.van, lit: m.lit, at, trade: m.T, life: villageLife(m, id => color(m, id)), route: m.ordered.length,
      pawns: m.sites.map(p => m.placed(m.day).filter(a => a.project_id === p.id && a.user_id !== m.me).map(a => a.user_id ? color(m, a.user_id) : '#94a3b8')), tag: m.day === m.today ? '' : E.cap(E.dayShort(m.day, m.today)),
      liv: { count: m.nDone, names: m.done.map(p => p.name), from } });
  };
  const spot = (m, key) => key.startsWith('site:') ? (h.siteIds.indexOf(key.slice(5)) === 1 ? [353, 236] : [276, 232])
    : { todos: [195, 154], planning: [81, 238], projects: [276, 232], messages: [372, 52], materials: [46, 440], tools: [210, 440], rewards: m.books ? [226, 553] : [124, 84], team: [345, 440], contractors: [92, 312], accounting: [116, 84],
        delivered: [V_HX(Math.max(0, Math.min(m.nDone, V_CAP) - 1)) + 13.5, 551 + (m.books ? V_DY : 0)] }[key];
  const build = m => { const d = draw(m); parts = d.parts; box.innerHTML = `<div class="village${m.books ? " tall" : ""} -mx-5 md:mx-auto">${d.svg}</div>`; svg = $('svg', box); requestAnimationFrame(() => svg.isConnected && fitVillagePills(svg)); };
  const group = key => $$('[data-b][role]', svg).find(g => g.dataset.b === key) || (key?.startsWith('site:') ? $$('[data-b][role]', svg).find(g => g.dataset.b === 'projects') : null);
  box.hidden = false;
  build(first);
  const api = {
    refresh() {
      const m = homeModel(h), d = draw(m), keys = [...d.parts.keys()];
      if (keys.length !== parts.size || keys.some(k => !parts.has(k))) { build(m); return api.mark(tagged, false); }   // un batiment de plus ou de moins : on redessine
      const focused = document.activeElement?.closest?.('.village [data-b][role]')?.dataset.b;
      keys.filter(k => d.parts.get(k) !== parts.get(k)).forEach(k => {
        const g = $$('[data-part]', svg).find(x => x.dataset.part === k);
        g.innerHTML = d.parts.get(k);
        g.classList.remove('v-pulse'); void g.getBoundingClientRect(); g.classList.add('v-pulse');
      });
      parts = d.parts;
      if (focused && document.activeElement === document.body) group(focused)?.focus({ preventScroll: true });
      fitVillagePills(svg);
      api.mark(tagged, false);
    },
    mark(key, walk = true) {
      tagged = key;
      $$('[data-b].on', svg).forEach(g => g.classList.remove('on'));
      lit = key ? group(key) : null;
      lit?.classList.add('on');
      if (!walk || !key) return;
      const to = spot(homeModel(h), lit ? lit.dataset.b : key);
      if (to) $('.v-me', svg).style.transform = `translate(${to[0]}px,${to[1]}px)`;
    },
    // le batiment dont on parle reste visible entre l'en-tete et l'établi : la page defile juste assez
    reveal(top, bottom) {
      if (!lit) return;
      const a = lit.getBoundingClientRect(), b = a.bottom + 26, by = b > bottom ? Math.min(b - bottom, a.top - top) : a.top < top ? a.top - top : 0;
      if (Math.abs(by) > 2) window.scrollBy({ top: by, behavior: reduced() ? 'auto' : 'smooth' });
    },
    focus: key => group(key)?.focus({ preventScroll: true }),
  };
  box.addEventListener('click', e => { const g = e.target.closest('[data-b]'); if (g) onTap(g.dataset.b); });
  box.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-b]')) { e.preventDefault(); onTap(e.target.dataset.b, true); } });
  return api;
}

// Ouvre l'accueil : lit les donnees, pose le village (ou non) et l'établi
export async function openHome(node, { village, force }) {
  const h = { passages: [], plan: [], day: null, siteIds: null, at: 0, changed: null, village };
  await readHome(h, force);
  const host = $('[data-bind="etabli"]', node), hintBox = $('[data-bind="home-hint"]', node), manager = canManage();
  const hint = () => { if (!village) return;
    const m = homeModel(h), n = bench.count(), off = E.offName(m.today), mine = m.own.length, lost = ['projects', 'todos', 'materials', 'assignments', 'announcements', 'members', 'project_progress'].some(m.bad);
    const line = lost ? "Je n'ai pas tout pu lire" : manager ? (off ? `C'est ${off}` : n ? `${plural(n, 'chose')} à régler` : 'Rien à régler') : mine ? `${plural(mine, 'tâche')} pour toi` : 'Rien de noté pour toi';
    hintBox.innerHTML = `<div class="text-xs text-slate-400 leading-tight truncate">${E.cap(E.fullDay(m.today))}</div><div class="font-bold text-slate-200 leading-tight mt-0.5" data-bind="to-see">${line}</div>`; };
  const api = {
    get at() { return h.at; }, busy: () => bench.busy(),
    patch() { v?.refresh(); hint(); h.changed?.(); },
    get plan() { return h.plan; }, get passages() { return h.passages; },
    async refresh() { await readHome(h, true, false); if (home !== api) return; api.patch(); bench.repaint(); settle(); },
    onChange(fn) { h.changed = fn; },
    close() { bench.close(); },
  };
  const v = village ? paintVillage($('[data-bind="village"]', node), h, (key, keys) => bench.tap(key, keys)) : null;
  const bench = openBench(host, h, v, { patch: () => api.patch(), refresh: () => readHome(h, true, false).then(() => api.patch()) });
  hint();
  if (justWrote) { justWrote = false; if (village) bench.tap('messages'); }
  return api;
}
// Le pouls : un chiffre que la base augmente a chaque changement de l'entreprise. S'il a bouge, un collegue (ou nous) a change quelque chose : on relit.
// Le chiffre est lu AVANT les donnees, et retenu seulement si tout a pu etre lu : un changement n'est jamais manque.
export let pulse = null, behind = false, beating = false;
export const setPulse = v => (pulse = v);   // pulse se réécrit aussi depuis un autre fichier
export const setBehind = v => (behind = v);   // behind se réécrit aussi depuis un autre fichier
async function beat() {
  if (beating || document.visibilityState !== 'visible' || !state.company || !state.profile || state.profile.role === 'super_admin' || !allCalm()) return;
  const who = state.user?.id; beating = true;
  try {
    const { data, error } = await withTimeout(supa.from('company_pulse').select('n').eq('company_id', state.company.id).maybeSingle(), 8000);
    if (error || who !== state.user?.id) return;
    const n = Number(data?.n || 0); if (n === pulse || !allCalm()) return;
    if (!home) { behind = true; pulse = n; return; }     // les autres pages relisent a la prochaine ouverture
    const kept = fellBack; await home.refresh(); behind = true;
    if (who === state.user?.id && !loadFailed.size && kept === fellBack) pulse = n;
  } catch (e) { /* pas de reseau : au prochain battement */ } finally { beating = false; }
}
setInterval(beat, 20000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !state.profile) return;
  if (state.profile.role === 'super_admin') { if (state.page === 'dashboard' && Date.now() - adminAt > 30000 && !$('[data-modal]')) rereadPilotage().catch(() => {}); return; }
  if (home && Date.now() - home.at > 60000 && allCalm()) home.refresh().catch(() => {}); else beat();
});
