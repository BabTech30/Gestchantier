// La page d'accueil : elle pose le village, l'établi et les cartes.
import * as E from '../etabli.js';
import { supa, state, $, $$, tpl, escapeHtml, fmtMoney, fmtDate, projectAddress, mapLink, ROLE_LABELS, STATUS_LABELS, STATUS_COLORS } from './socle.js';
import { navigate, renderPage } from './navigation.js';
import { paintSponsorCard } from './offres.js';
import { homeMode, homeSwitch, setHome, markRead, readNotices, loadNotices, openHome } from './village.js';
import { loadProjects } from './chantiers.js';
import { cache, todayISO, fmtDateTime, badge, loadFailed, needProjects, loadTable, loadMembers, memberName, projectName } from './donnees.js';
import { MAT_STATUS, TODO_PRIO, MSG_PRIO, sortTodos, sortMessages, dueBadge } from './listes.js';
import { paintRewardsCard } from './recompenses.js';
import { lsGet, lsSet, paintPushCard } from './rappels.js';

// ============================================================
// DASHBOARD
// ============================================================

export let renderTurn = 0;
export const setRenderTurn = v => (renderTurn = v);   // renderTurn se réécrit aussi depuis un autre fichier
export async function renderDashboard(host, force) {
  const node = tpl('tpl-page-dashboard'), turn = ++renderTurn;
  if (needProjects(force)) await loadProjects();
  const projects = state.projects;

  const isSuper = false;   // le super-admin a son propre espace (renderAdminPage)
  // Deux presentations de l'accueil, au choix de chacun (retenu sur l'appareil) : classique ou village
  const village = homeMode() === 'village';
  const switchEl = $('[data-bind="home-switch"]', node);
  switchEl.innerHTML = (village || lsGet('gc.home.tried') ? '' : '<span class="badge bg-amber-900/60 text-amber-300 mr-2" data-bind="home-new">Nouveau</span>') + homeSwitch();
  switchEl.addEventListener('click', e => {
    const b = e.target.closest('[data-home]'); if (!b || b.dataset.home === homeMode()) return;
    lsSet('gc.home', b.dataset.home); lsSet('gc.home.tried', '1');
    renderPage();
  });
  const showFinance = ['admin','chef'].includes(state.profile.role);

  const kpis = [
    { label:'Chantiers actifs', value: projects.filter(p => p.status === 'en_cours').length, color:'text-amber-400' },
    { label:'Planifiés',        value: projects.filter(p => p.status === 'planifie').length, color:'text-sky-400' },
    { label:'Terminés',         value: projects.filter(p => p.status === 'termine').length,  color:'text-emerald-400' },
    { label:'Total',            value: projects.length, color:'text-brand-400' },
  ];
  if (showFinance) {
    const ca = projects.filter(p => ['en_cours','termine'].includes(p.status)).reduce((s,p) => s + Number(p.budget_ht || 0), 0);
    kpis[3] = { label:'CA en cours', value: fmtMoney(ca), color:'text-brand-400' };
  }

  // Annonces de GestChantier : en haut, jusqu'a « J'ai lu ». Au village, elles sont au panneau et dans l'établi.
  const noticesEl = $('[data-bind="notices"]', node);
  const paintNotices = () => {
    const list = village ? [] : (cache.notices || []).filter(n => !readNotices().includes(n.id));
    noticesEl.hidden = !list.length;
    noticesEl.innerHTML = list.map(n => `
      <div class="glass rounded-2xl p-4 md:p-5 border-l-4 border-l-brand-500">
        <div class="text-[11px] uppercase tracking-wider text-brand-400 font-bold mb-1">Message de GestChantier</div>
        <div class="font-semibold">${escapeHtml(n.title)}</div>
        ${n.body ? `<div class="text-sm text-slate-300 whitespace-pre-line mt-1">${escapeHtml(n.body)}</div>` : ''}
        <button type="button" data-read="${escapeHtml(n.id)}" class="mt-3 bg-ink-700 hover:bg-ink-600 text-sm font-bold px-3.5 py-2 rounded-lg transition">J'ai lu</button>
      </div>`).join('');
  };
  noticesEl.addEventListener('click', e => {
    const b = e.target.closest('[data-read]'); if (!b) return;
    markRead(b.dataset.read, true); paintNotices();
  });
  if (!village) loadNotices().then(paintNotices).catch(() => {});
  // Recompenses et rappels : remplis a part, sans retarder l'affichage de l'accueil
  paintPushCard($('[data-bind="push-card"]', node)).catch(() => {});
  paintSponsorCard($('[data-bind="sponsor-card"]', node)).catch(() => {});
  const now = await openHome(node, { village, force });
  if (turn !== renderTurn) { now.close(); return; }   // on est deja parti ailleurs
  setHome(now);
  if (village) {
    $$('[data-classic]', node).forEach(el => el.remove());
    host.appendChild(node);
    $('[data-bind="etabli"]', host).dispatchEvent(new Event('shown'));
    return;
  }
  force = false;   // tout vient d'etre relu
  paintRewardsCard($('[data-bind="rewards-card"]', node)).catch(() => {});

  const kpisEl = $('[data-bind="kpis"]', node);
  kpisEl.innerHTML = kpis.map(k => `
    <div class="glass rounded-2xl p-5">
      <div class="text-xs uppercase tracking-wider text-slate-500 mb-2">${escapeHtml(k.label)}</div>
      <div class="text-2xl md:text-3xl font-bold ${k.color}">${escapeHtml(k.value)}</div>
    </div>
  `).join('');

  const recent = [...projects].sort((a,b) => new Date(b.updated_at) - new Date(a.updated_at)).slice(0, 6);
  const recentEl = $('[data-bind="recent"]', node);
  if (!recent.length) {
    recentEl.innerHTML = `<p class="text-sm text-slate-500">Aucun chantier pour l'instant. ${isSuper ? '' : "Crée ton premier chantier dans l'onglet Chantiers."}</p>`;
  } else {
    recentEl.innerHTML = recent.map(p => `
      <div class="flex items-center justify-between p-3 rounded-lg hover:bg-ink-800/50 transition">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-2 h-10 rounded-full ${{'devis':'bg-slate-500','planifie':'bg-sky-500','en_cours':'bg-amber-500','termine':'bg-emerald-500','archive':'bg-slate-700'}[p.status]}"></div>
          <div class="min-w-0">
            <div class="font-medium truncate">${escapeHtml(p.name)}</div>
            <div class="text-xs text-slate-500">${escapeHtml(p.client_name || '-')} ${p.city ? '&middot; ' + escapeHtml(p.city) : ''}</div>
          </div>
        </div>
        <span class="badge ${STATUS_COLORS[p.status]}">${STATUS_LABELS[p.status]}</span>
      </div>
    `).join('');
  }

  // ---- Alertes des modules métier (pas pour le super-admin) ----
  const urgentEl = $('[data-bind="urgent-todos"]', node);
  const msgEl    = $('[data-bind="last-messages"]', node);
  if (isSuper) {
    urgentEl.closest('.space-y-6').remove();
  } else {
    let [tools, materials, todos, msgs] = await Promise.all([
      loadTable('tools', force), loadTable('materials', force),
      loadTable('todos', force), loadTable('announcements', force),
    ]);
    const today = todayISO();
    const alertsEl = $('[data-bind="alerts"]', node);
    let open = [], paintWidgets = () => {};
    const paintLists = () => {
    open = todos.filter(t => !t.done);
    const alerts = [
      { label:'Tâches en retard',     value: open.filter(t => t.due_date && t.due_date < today).length, page:'todos',     color:'text-rose-400' },
      { label:"À faire aujourd'hui",  value: open.filter(t => E.todayTask(t, now.passages, today)).length, page:'todos',     color:'text-amber-400' },
      { label:'Matériel à commander', value: materials.filter(m => m.status === 'a_commander').length, page:'materials', color:'text-sky-400' },
      { label:'Outils à réparer',     value: tools.filter(t => t.status !== 'ok').length,              page:'tools',     color:'text-orange-400' },
    ];
    alertsEl.innerHTML = alerts.map(a => `
      <button data-goto="${a.page}" class="glass rounded-2xl p-5 text-left hover:border-brand-500/40 transition">
        <div class="text-xs uppercase tracking-wider text-slate-500 mb-2">${escapeHtml(a.label)}</div>
        <div class="text-2xl md:text-3xl font-bold ${a.value ? a.color : 'text-slate-600'}">${a.value}</div>
      </button>
    `).join('');
    $$('[data-goto]', alertsEl).forEach(b => b.addEventListener('click', () => navigate(b.dataset.goto)));

    const top = sortTodos(open).slice(0, 5);
    urgentEl.innerHTML = top.length
      ? top.map(t => `
          <div class="flex items-center justify-between gap-3 p-3 rounded-lg bg-ink-900/40">
            <div class="min-w-0">
              <div class="font-medium truncate">${escapeHtml(t.title)}</div>
              <div class="text-xs text-slate-500 truncate">${escapeHtml(projectName(t.project_id) || 'Général')}</div>
            </div>
            <div class="flex items-center gap-2 shrink-0">${dueBadge(t)}${badge(TODO_PRIO[t.priority])}</div>
          </div>`).join('')
      : `<p class="text-sm text-slate-500">${loadFailed.has('todos') ? "Je n'ai pas pu lire les tâches." : 'Aucune tâche en attente.'}</p>`;
    };
    paintLists();
    now.onChange(async () => { [tools, materials, todos] = await Promise.all([loadTable('tools'), loadTable('materials'), loadTable('todos')]); paintLists(); paintWidgets(); });   // un geste de l'établi change aussi ces chiffres

    // ---- Widgets : ma journee, livraisons, journal, devis a relancer ----
    const widgetsEl = $('[data-bind="widgets"]', node);
    const [members, lastNotes] = await Promise.all([
      loadMembers(force),
      supa.from('project_notes').select('*').order('created_at', { ascending: false }).limit(5).then(r => r.data || []),
    ]);
    const card = (title, body, hint = '') => `
      <div class="glass rounded-2xl p-6">
        <h2 class="text-lg font-semibold ${hint ? 'mb-1' : 'mb-4'}">${title}</h2>
        ${hint ? `<p class="text-sm text-slate-400 mb-4">${hint}</p>` : ''}
        <div class="space-y-2">${body}</div>
      </div>`;
    const empty = t => `<p class="text-sm text-slate-500">${t}</p>`;
    const row = (main, sub, right = '') => `
      <div class="flex items-center justify-between gap-3 p-3 rounded-lg bg-ink-900/40">
        <div class="min-w-0"><div class="font-medium truncate">${main}</div><div class="text-xs text-slate-500 truncate">${sub}</div></div>
        <div class="flex items-center gap-2 shrink-0">${right}</div>
      </div>`;
    const projectOf = id => state.projects.find(p => p.id === id);

    paintWidgets = () => {
    const todayTeam = now.plan.filter(a => a.day === today), sitesOf = id => todayTeam.filter(a => a.user_id === id).map(a => ({ a, p: projectOf(a.project_id) })).filter(x => x.p);
    const mine = sortTodos(open.filter(t => t.assigned_to === state.profile.id));
    const mySites = sitesOf(state.profile.id);
    const deliveries = materials.filter(m => m.needed_by && ['a_commander', 'commande'].includes(m.status))
      .sort((a, b) => a.needed_by.localeCompare(b.needed_by)).slice(0, 5);
    const staleQuotes = projects.filter(p => p.status === 'devis' && Date.now() - new Date(p.created_at) > 15 * 86400e3);
    const widgets = [
      card('Ma journée', mySites.map(({ a, p: myProject }) => `
          <div class="flex items-center justify-between gap-3 p-3 rounded-lg bg-brand-500/15 border border-brand-500/30">
            <div class="min-w-0"><div class="text-xs text-slate-400">${{ matin: 'Ce matin', aprem: 'Cet après-midi' }[a.slot] || "Aujourd'hui"}, tu es sur</div><div class="font-bold truncate">${escapeHtml(myProject.name)}</div>
              <div class="text-xs text-slate-500 truncate">${escapeHtml(projectAddress(myProject))}</div></div>
            <div class="shrink-0">${mapLink(myProject)}</div>
          </div>`).join('') + (mine.length
        ? mine.slice(0, 5).map(t => row(escapeHtml(t.title), escapeHtml(projectName(t.project_id) || 'Général'), dueBadge(t) + mapLink(projectOf(t.project_id)))).join('')
        : empty("Aucune tâche ne t'est confiée pour l'instant.")), 'Ton chantier du jour et tes prochaines tâches.'),
      ...(showFinance ? [card("L'équipe aujourd'hui", members.length
        ? members.map(m => { const on = sitesOf(m.id);
            return row(escapeHtml(memberName(m.id)), escapeHtml(ROLE_LABELS[m.role] || ''), on.length ? on.map(x => `<span class="badge bg-emerald-900/60 text-emerald-300 max-w-[11rem] truncate">${escapeHtml(x.p.name)}</span>`).join('') : '<span class="badge bg-ink-700 text-slate-400">Pas placé</span>'); }).join('')
        : empty('Aucun membre dans l\'équipe.'), 'Qui est sur quel chantier. Pour changer, ouvre le Planning.')] : []),
      card('Livraisons et commandes', deliveries.length
        ? deliveries.map(m => row(escapeHtml(m.name), `${escapeHtml(projectName(m.project_id) || 'Sans chantier')} · pour le ${fmtDate(m.needed_by)}`,
            (m.needed_by < today ? '<span class="badge bg-rose-900/70 text-rose-300">En retard</span>' : '') + badge(MAT_STATUS[m.status]))).join('')
        : empty('Aucune commande avec une date à surveiller.'), 'Le matériel à commander ou attendu, par date de besoin.'),
      card('Dernières notes du journal', lastNotes.length
        ? lastNotes.map(n => row((n.photo_path ? '<span class="badge bg-sky-900/60 text-sky-300 mr-1">Photo</span>' : '') + escapeHtml(n.content), `${escapeHtml(n.author_label || memberName(n.author_id) || 'Équipe')} · ${escapeHtml(projectName(n.project_id) || '')} · ${fmtDateTime(n.created_at)}`)).join('')
        : empty("Aucune note pour l'instant. Ouvre un chantier puis « Journal »."), 'Les nouvelles du terrain, tous chantiers confondus.'),
    ];
    if (showFinance) widgets.push(card('Devis à relancer', staleQuotes.length
      ? staleQuotes.map(p => row(escapeHtml(p.name), `${escapeHtml(p.client_name || 'Client non renseigné')} · devis depuis ${Math.floor((Date.now() - new Date(p.created_at)) / 86400e3)} jours`,
          p.client_phone ? `<a href="tel:${E.dial(p.client_phone)}" class="badge bg-emerald-900/60 text-emerald-300">Appeler</a>` : '')).join('')
      : empty('Aucun devis en attente depuis plus de 15 jours.'), 'Les chantiers restés au stade « devis » depuis plus de 15 jours.'));
    widgetsEl.innerHTML = widgets.join('');
    };
    paintWidgets();

    const lastMsgs = sortMessages(msgs).slice(0, 3);
    msgEl.innerHTML = lastMsgs.length
      ? lastMsgs.map(m => `
          <div class="p-3 rounded-lg bg-ink-900/40 border-l-4 ${MSG_PRIO[m.priority][2]}">
            <div class="flex items-center justify-between gap-2">
              <div class="font-medium truncate">${m.pinned ? '&#128204; ' : ''}${escapeHtml(m.title)}</div>
              ${badge(MSG_PRIO[m.priority])}
            </div>
            <div class="text-xs text-slate-400 mt-1 line-clamp-2">${escapeHtml(m.content)}</div>
          </div>`).join('')
      : '<p class="text-sm text-slate-500">Aucun message.</p>';
  }
  host.appendChild(node);
}
