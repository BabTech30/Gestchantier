// Les récompenses : le chantier qui monte, la série du journal, les trophées.
import * as E from '../etabli.js';
import { supa, state, $, $$, escapeHtml, fmtDate, openPanel, openSheet } from './socle.js';
import { navigate } from './navigation.js';
import { home } from './village.js';
import { ask, laterCards } from './etabli-ecran.js';
import { cache, canManage, loadFailed, loadTable } from './donnees.js';

// ============================================================
// RÉCOMPENSES : le chantier qui monte, la série du journal, les trophées de l'équipe
// ============================================================
// Tout est calcule par la base a partir du vrai travail (team_rewards) : rien ne se triche depuis l'appli.
// Pas de classement : les recompenses sont celles de toute l'equipe.
export const FLOORS = E.FLOORS;
export const TROPHIES = [
  { code:'premiere_photo',   icon:'📸', name:'1re photo',         how:"Ajoute une photo au journal d'un chantier.",                    prog: r => [r.counts.photos, 1] },
  { code:'semaine_pleine',   icon:'🔥', name:'Semaine pleine',    how:"Le journal rempli 5 jours d'affilée.",                          prog: r => [r.streak, 5] },
  { code:'zero_retard',      icon:'⏱️', name:'Zéro retard',       how:'Au moins 5 tâches faites, et plus aucune en retard.',           prog: r => [Math.min(r.counts.todos_done, 5), 5],
    note: r => r.counts.todos_late ? `${r.counts.todos_late} tâche${r.counts.todos_late > 1 ? 's' : ''} en retard à rattraper.` : '' },
  { code:'chantier_livre',   icon:'🏠', name:'Chantier livré',    how:'Passe un premier chantier en « Terminé ».',                      prog: r => [r.counts.delivered, 1] },
  { code:'cinquante_photos', icon:'🖼️', name:'50 photos',         how:'50 photos dans les journaux de chantier.',                      prog: r => [r.counts.photos, 50] },
  { code:'un_mois',          icon:'🗓️', name:'1 mois de journal', how:'20 jours avec au moins une note dans le journal.',              prog: r => [r.counts.journal_days, 20] },
  { code:'dix_chantiers',    icon:'🏘️', name:'10 chantiers',      how:'10 chantiers terminés.',                                        prog: r => [r.counts.delivered, 10] },
  { code:'outils_a_jour',    icon:'🧰', name:'Outils à jour',     how:'Au moins 3 outils enregistrés, tous en état de marche.',        prog: r => [r.counts.tools - r.counts.tools_ko, Math.max(r.counts.tools, 3)],
    note: r => r.counts.tools_ko ? `${r.counts.tools_ko} outil${r.counts.tools_ko > 1 ? 's' : ''} à réparer.` : '' },
  { code:'cent_taches',      icon:'✅', name:'100 tâches',        how:'100 tâches cochées par l\'équipe.',                             prog: r => [r.counts.todos_done, 100] },
  { code:'planning_rempli',  icon:'📋', name:'Planning rempli',   how:'Une semaine entière planifiée, du lundi au vendredi.',          prog: () => null },
  { code:'equipe_reunie',    icon:'🤝', name:'Équipe réunie',     how:"3 personnes actives dans l'équipe.",                            prog: r => [r.counts.members, 3] },
  { code:'chantier_complet', icon:'🏗️', name:'Chantier complet',  how:"Toutes les tâches d'un chantier cochées (6 tâches au moins).",
    prog: r => { const best = r.projects.filter(p => p.total >= 6).sort((a, b) => b.done / b.total - a.done / a.total)[0]; return best ? [best.done, best.total] : null; } },
];
export let rewards = null;              // derniere reponse de la base
export const setRewards = v => (rewards = v);   // rewards se réécrit aussi depuis un autre fichier
let rewardsLoading = null;
export const setRewardsLoading = v => (rewardsLoading = v);   // rewardsLoading se réécrit aussi depuis un autre fichier
// Avancement d'un chantier { done, total, floor, part }. Avec la liste des taches, l'etage le plus haut atteint est garde :
// ajouter du travail ne fait jamais redescendre l'immeuble. Sans elle (pas lue, ou 1000 lignes : liste coupee), calcul direct.
// Des que quelqu'un a touche a un curseur, c'est la base qui donne le pourcentage et l'etage (project_progress) : un seul calcul pour toute l'appli.
const progressRow = p => cache.project_progress && !loadFailed.has('project_progress') ? cache.project_progress.find(x => x.project_id === p.id) || null : p.percent != null ? p : null;
export const projectSteps = id => E.stepList((cache.project_steps || []).filter(x => x.project_id === id && !x.whole), (cache.todos || []).filter(t => t.project_id === id));
export const progressOf = p => { const row = progressRow(p), put = row && laterCards();
  return { ...E.progress({ done: p.done || 0, total: p.total || 0 },
    cache.todos && !loadFailed.has('todos') && cache.todos.length < 1000 ? cache.todos.filter(t => t.project_id === p.id) : null, row),
    ready: row ? projectSteps(p.id).find(x => x.ready && !put[`fin:${x.id}`])?.name || '' : '' }; };
export const goalOf = p => canManage() ? E.goal(p) : E.goal(p).replace(/ Tu peux passer.*$| C'est fini.\?$/, '');
export const begun = p => p.floor > 0 || p.part > 0 || p.percent > 0;
export const floorWords = p => p.floor || !begun(p) ? `étage ${p.floor} sur ${FLOORS}` : 'étage 1 en cours';
export const roughly = p => p.percent ?? (p.floor + p.part) * 100 / FLOORS;      // sans curseur : ce que disent les taches
// Apres une coche ou un reglage : relire l'avancement d'un seul chantier
export const hasSteps = id => !!id && (cache.project_steps || []).some(x => x.project_id === id);
export const readProgress = async id => { const [steps, row] = await Promise.all([ask(supa.from('project_steps').select('*').eq('project_id', id)), ask(supa.from('project_progress').select('*').eq('project_id', id).maybeSingle())]); return { steps: steps || [], row }; };
export function putProgress(id, { steps, row }) {
  cache.project_steps = [...(cache.project_steps || []).filter(x => x.project_id !== id), ...steps];
  cache.project_progress = [...(cache.project_progress || []).filter(x => x.project_id !== id), ...(row ? [row] : [])];
}
export const floorOf = p => progressOf(p).floor;
// « Étage 4 posé : Villa Martin. » si ce que fait `change` vient de finir un etage ; sinon ''
export function floorAfter(projectId, change) {
  const p = state.projects.find(x => x.id === projectId), before = p ? floorOf(p) : 0;
  change();
  const now = p ? floorOf(p) : 0;
  return now > before ? `Étage ${now} posé : ${p.name}.` : '';
}
// Les recompenses sont relues quand tout est calme, 12 s apres le dernier geste : une serie de coches n'est jamais coupee par une fete
export let settleTimer = 0;
export function settle(ms = 12000) {
  clearTimeout(settleTimer);
  settleTimer = setTimeout(async () => {
    if (!state.profile) return;
    if (!allCalm()) return settle(5000);
    await loadRewards(true).catch(() => {});
    home?.patch();
  }, ms);
}
// Rien en cours : pas de fenetre ouverte, pas de saisie, pas d'enregistrement
export const allCalm = () => !$('[data-modal]') && !document.activeElement?.matches?.('input:not([type="range"]), textarea, select') && !home?.busy();
export const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;

export async function loadRewards(force = false) {
  if (!state.profile?.company_id) return null;
  if (rewards && !force) return rewards;
  if (rewardsLoading) return rewardsLoading;
  const who = state.user?.id;
  rewardsLoading = (async () => {
    const { data, error } = await supa.rpc('team_rewards');
    if (error || !data || who !== state.user?.id) return rewards;
    rewards = data;
    const events = (data.fresh || []).map(code => TROPHIES.find(x => x.code === code)).filter(Boolean);
    if (events.length) celebrate(events);
    return rewards;
  })();
  try { return await rewardsLoading; } finally { rewardsLoading = null; }
}

// Petite fete a l'ecran : un nouveau trophee (un etage pose est seulement ecrit, sans rien interrompre)
function celebrate(trophies) {
  $$('[data-celebrate]').forEach(m => m.remove());
  const lines = trophies.slice(0, 4).map(t => ({ icon: t.icon, title: `Nouveau trophée : ${t.name}`, text: t.how }));
  const colors = ['#fbbf24', '#f59e0b', '#fb7185', '#38bdf8', '#34d399', '#f8fafc'];
  const confetti = [...Array(28)].map((_, i) =>
    `<i style="left:${(i * 37) % 100}%;background:${colors[i % colors.length]};animation-delay:${(i % 7) * 0.12}s;animation-duration:${2.2 + (i % 5) * 0.35}s"></i>`).join('');
  const el = document.createElement('div');
  el.className = 'fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-5';
  el.dataset.modal = ''; el.dataset.celebrate = '';
  el.innerHTML = `
    <div class="confetti" aria-hidden="true">${confetti}</div>
    <div class="celebrate glass rounded-3xl p-6 w-full max-w-sm text-center relative" role="dialog" aria-label="Bravo l'équipe">
      <div class="text-5xl mb-2" aria-hidden="true">${lines[0].icon}</div>
      <div class="text-[11px] uppercase tracking-wider text-brand-400 font-bold">Bravo l'équipe !</div>
      ${lines.map((l, i) => `
        <div class="${i ? 'mt-4 pt-4 border-t border-ink-700/50' : 'mt-1'}">
          <div class="${i ? 'font-bold' : 'text-2xl font-bold'}">${i ? l.icon + ' ' : ''}${escapeHtml(l.title)}</div>
          <p class="text-sm text-slate-400 mt-1">${escapeHtml(l.text)}</p>
        </div>`).join('')}
      <div class="flex gap-2 mt-6">
        ${state.page === 'rewards' ? '' : '<button type="button" data-do="see" class="flex-1 bg-ink-700 hover:bg-ink-600 font-bold py-2.5 rounded-lg transition">Voir les trophées</button>'}
        <button type="button" data-do="ok" class="flex-1 bg-brand-500 hover:bg-brand-400 text-onbrand font-bold py-2.5 rounded-lg transition">Continuer</button>
      </div>
    </div>`;
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-do]');
    if (!b && e.target !== el) return;
    el.remove();
    if (b?.dataset.do === 'see') { $$('[data-modal]').forEach(m => m.remove()); navigate('rewards'); }
  });
  document.body.appendChild(el);
}

const WEEK_LABELS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
function weekDots(r, small = false) {
  return `<div class="flex ${small ? 'gap-1' : 'gap-2 sm:gap-3'}" role="img" aria-label="Journal de la semaine : ${r.week.filter(d => d.filled).length} jours remplis">
    ${r.week.map((d, i) => { const day = String(d.day).slice(0, 10);
      return `<div class="day-dot ${d.filled ? 'on' : ''} ${day === r.today ? 'today' : ''} ${small ? 'sm' : ''}">${small ? '' : `<b>${d.filled ? '✓' : ''}</b><span>${WEEK_LABELS[i]}</span>`}</div>`; }).join('')}
  </div>`;
}
export function journalTitle(r) {
  const n = Number(r.counts?.journal_days) || 0;   // un total : il ne baisse jamais, meme apres une absence
  return n ? `${plural(n, 'jour')} de journal` : 'Le journal est encore vide';
}
function building(p) {
  const g = progressOf(p), f = p.status === 'termine' ? FLOORS : g.floor, part = p.status === 'termine' ? 0 : Math.round(g.part * 100);
  return `<div class="bld" role="img" aria-label="Étage ${f} sur ${FLOORS}">
    <div class="bld-roof ${f === FLOORS ? 'on' : ''}"></div>
    ${[...Array(FLOORS)].map((_, i) => { const n = FLOORS - i;
      return `<div class="bld-floor ${n <= f ? 'on' : ''} ${n === f + 1 && part > 0 ? 'part' : ''}" ${n === f + 1 && part > 0 ? `style="--part:${part}%"` : ''}><i></i><i></i><i></i></div>`; }).join('')}
    <div class="bld-ground"></div>
  </div>`;
}

export async function renderRewards(host) {
  host.innerHTML = '<div class="spinner mx-auto my-10"></div>';
  const [r] = await Promise.all([loadRewards(true), loadTable('todos', true), loadTable('project_steps', true), loadTable('project_progress', true)]);
  if (state.page !== 'rewards') return;
  if (!r) { host.innerHTML = '<p class="text-sm text-slate-500">Les trophées ne sont pas disponibles pour l\'instant. Réessaie dans un instant.</p>'; return; }

  const today = r.week.find(d => String(d.day).slice(0, 10) === r.today);
  const dayHint = !today ? 'Dimanche : repos.' : today.filled ? "C'est noté pour aujourd'hui." : "Une photo ou deux mots gardent la trace du jour.";

  const active = r.projects.filter(p => p.status !== 'termine');
  const shown = [...active, ...r.projects.filter(p => p.status === 'termine').slice(0, 2)];
  const projectCard = p => {
    if (p.status === 'termine') return `
      <div class="glass rounded-2xl p-4 md:p-5 flex items-center gap-4">
        ${building(p)}
        <div class="min-w-0 flex-1">
          <div class="font-semibold truncate">${escapeHtml(p.name)}</div>
          <div class="text-2xl font-bold mt-1">Chantier livré</div>
          <div class="text-sm text-slate-400">Monté jusqu'au toit. Bravo l'équipe !</div>
        </div>
      </div>`;
    const g = progressOf(p), f = g.floor;
    return `
      <div class="glass rounded-2xl p-4 md:p-5 flex items-center gap-4">
        ${building(p)}
        <div class="min-w-0 flex-1">
          <div class="font-semibold truncate">${escapeHtml(p.name)}</div>
          <div class="text-2xl font-bold mt-1">Étage ${f} <span class="text-base font-semibold text-slate-500">sur ${FLOORS}</span></div>
          <div class="text-sm text-slate-400">${g.percent != null ? `${E.cap(E.percentWords(g.percent))}${g.percent > 0 && g.percent < 100 ? ' fait' : ''}${g.total ? ` · ${plural(g.done, 'tâche')} ${g.done > 1 ? 'faites' : 'faite'} sur ${g.total}` : ''}` : g.total ? `${plural(g.done, 'tâche')} ${g.done > 1 ? 'faites' : 'faite'} sur ${g.total} · ${Math.round(g.done / g.total * 100)} %` : 'Aucune tâche'}</div>
          <div class="text-xs text-slate-500 mt-1.5">${escapeHtml(goalOf(g))}</div>
        </div>
      </div>`;
  };

  const earned = new Map(r.trophies.map(t => [t.code, t.earned_at]));
  const tile = t => {
    const at = earned.get(t.code), pr = at ? null : t.prog(r);
    const isNew = at && Date.now() - new Date(at) < 3 * 86400e3;
    return `
      <button type="button" data-trophy="${t.code}" class="trophy ${at ? 'on' : ''}" aria-label="${escapeHtml(t.name)} : ${at ? 'gagné' : 'pas encore gagné'}">
        <span class="trophy-ico" aria-hidden="true">${t.icon}</span>
        <span class="trophy-name">${escapeHtml(t.name)}</span>
        ${isNew ? '<span class="badge bg-brand-500 text-onbrand">Nouveau</span>'
          : at ? '<span class="text-[11px] text-slate-500">Gagné</span>'
          : pr ? `<span class="trophy-bar"><i style="width:${Math.min(t.note && t.note(r) ? 85 : 100, Math.round(pr[0] / pr[1] * 100))}%"></i></span>`
          : '<span class="text-[11px] text-slate-500">À gagner</span>'}
      </button>`;
  };

  host.innerHTML = `
    <div class="anim-in space-y-6">
      <div class="glass rounded-2xl p-5 md:p-6">
        <div class="flex items-start justify-between gap-4 flex-wrap">
          <div class="min-w-0">
            <div class="text-xs uppercase tracking-wider text-slate-500 mb-1">Journal de l'équipe</div>
            <div class="text-2xl md:text-3xl font-bold"><span aria-hidden="true">📔</span> ${escapeHtml(journalTitle(r))}</div>
            <p class="text-sm text-slate-400 mt-2">${dayHint}</p>
          </div>
          ${weekDots(r)}
        </div>
      </div>

      <div>
        <h2 class="text-lg font-semibold">Le chantier qui monte</h2>
        <p class="text-sm text-slate-400 mb-3">Chaque tâche cochée et chaque avancée notée font monter le chantier. Ajouter du travail ne fait jamais redescendre.</p>
        ${shown.length ? `<div class="grid grid-cols-1 lg:grid-cols-2 gap-3">${shown.map(projectCard).join('')}</div>`
          : '<div class="glass rounded-2xl p-5 text-sm text-slate-500">Aucun chantier en cours. Dès qu\'un chantier est planifié, son immeuble apparaît ici.</div>'}
      </div>

      <div>
        <h2 class="text-lg font-semibold">Trophées de l'équipe · ${earned.size} sur ${TROPHIES.length}</h2>
        <p class="text-sm text-slate-400 mb-3">Gagnés par toute l'équipe, jamais contre un collègue. Aucun classement. Appuie sur un trophée pour voir comment le gagner.</p>
        <div class="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-3" data-bind="trophies">${TROPHIES.map(tile).join('')}</div>
      </div>
    </div>`;

  $('[data-bind="trophies"]', host).addEventListener('click', e => {
    const b = e.target.closest('[data-trophy]'); if (!b) return;
    const t = TROPHIES.find(x => x.code === b.dataset.trophy), at = earned.get(t.code), pr = at ? null : t.prog(r), note = !at && t.note ? t.note(r) : '';
    (innerWidth < 768 ? openSheet : openPanel)(t.name, `
      <div class="text-center px-2 pb-2">
        <div class="trophy-big ${at ? 'on' : ''}" aria-hidden="true">${t.icon}</div>
        <p class="mt-3">${escapeHtml(t.how)}</p>
        ${at ? `<p class="text-sm text-emerald-300 font-semibold mt-3">Gagné par l'équipe le ${fmtDate(at)}</p>`
          : pr ? `<div class="trophy-bar lg mt-4"><i style="width:${Math.min(100, Math.round(pr[0] / pr[1] * 100))}%"></i></div>
                  <p class="text-sm text-slate-400 mt-2">${Math.min(pr[0], pr[1])} sur ${pr[1]}</p>` : '<p class="text-sm text-slate-400 mt-3">Pas encore gagné.</p>'}
        ${note ? `<p class="text-sm text-amber-300 mt-2">${escapeHtml(note)}</p>` : ''}
      </div>`);
  });
}

// Carte compacte sur l'accueil : la serie, les trophees, le chantier le plus avance
export async function paintRewardsCard(box) {
  const r = await loadRewards();
  if (!r) return;   // la carte peut etre remplie avant d'etre affichee : l'accueil se construit en parallele
  const top = r.projects.filter(p => p.status !== 'termine' && (p.total || p.percent != null)).map(p => ({ ...p, ...progressOf(p) })).sort((a, b) => b.floor + b.part - a.floor - a.part)[0];
  box.hidden = false;
  box.innerHTML = `
    <button type="button" class="glass rounded-2xl p-4 md:p-5 w-full text-left flex items-center gap-3 md:gap-4 hover:border-brand-500/40 transition">
      <span class="text-3xl" aria-hidden="true">📔</span>
      <span class="flex-1 min-w-0">
        <span class="block font-bold truncate">${escapeHtml(journalTitle(r))}</span>
        <span class="block text-sm text-slate-400 truncate">${plural(r.trophies.length, 'trophée')} sur ${TROPHIES.length}${top ? ` · ${escapeHtml(top.name)} : ${floorWords(top)}` : ''}</span>
      </span>
      <span class="hidden sm:block">${weekDots(r, true)}</span>
      <svg class="shrink-0 text-slate-500" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>
    </button>`;
  box.firstElementChild.addEventListener('click', () => navigate('rewards'));
}
