// L'appli ouverte : son cadre, le menu de chaque rôle, le passage d'une page à l'autre.
import { pendingGo, setPendingGo, state, $, $$, tpl, render, bind, escapeHtml, initials, ROLE_LABELS } from './socle.js';
import { barMin, setBarMin, drawTabbar, pullable, openMore, openAccount, refreshBell, openBell } from './compte.js';
import { planCan, loadPlan, planWith, lockedHtml } from './offres.js';
import { home, setHome, behind, setBehind } from './village.js';
import { renderAdminPage } from './admin.js';
import { setRenderTurn, renderTurn, renderDashboard } from './accueil.js';
import { renderProjects } from './chantiers.js';
import { moduleFilters, allStale } from './donnees.js';
import { renderModule, MODULES } from './listes.js';
import { openQuickPhoto } from './journal.js';
import { renderAccounting } from './compta.js';
import { renderPlanning } from './planning.js';
import { renderTeam } from './equipe.js';
import { loadRewards, renderRewards } from './recompenses.js';
import { syncPush } from './rappels.js';
import { logout } from './session.js';

// ============================================================
// MAIN APP
// ============================================================
export function showApp() {
  const node = tpl('tpl-app');
  // Demande au navigateur de ne pas effacer la session quand il fait de la place
  try { navigator.storage?.persist?.().catch(() => {}); } catch (e) {}
  bind(node, 'company-name', state.company?.name || (state.profile.role === 'super_admin' ? 'Super-admin' : ''));
  bind(node, 'full-name',    `${state.profile.first_name || ''} ${state.profile.last_name || ''}`.trim() || state.profile.email);
  bind(node, 'role-label',   ROLE_LABELS[state.profile.role] || '-');
  bind(node, 'avatar',       initials(state.profile.first_name, state.profile.last_name));
  const isSuper = state.profile.role === 'super_admin';
  if (isSuper) { bind(node, 'home-label', 'Pilotage'); bind(node, 'home-tab', 'Pilotage'); }
  // Sur telephone, ces boutons sont ranges dans « Plus » (le super-admin, lui, n'a pas de « Plus »)
  if (!isSuper) $$('[data-mobile-more]', node).forEach(b => b.classList.add('hidden', 'md:block'));

  // Filter nav by role
  $$('[data-role]', node).forEach(el => {
    const allowed = el.dataset.role.split(',').map(s => s.trim());
    if (!allowed.includes(state.profile.role)) el.remove();
  });

  // Wire nav
  $$('[data-page]', node).forEach(b => {
    b.addEventListener('click', () => navigate(b.dataset.page));
  });

  // Logout / refresh
  $$('[data-action="logout"]',  node).forEach(b => b.addEventListener('click', logout));
  $$('[data-action="refresh"]', node).forEach(b => b.addEventListener('click', () => renderPage(true)));
  $$('[data-action="account"]', node).forEach(b => b.addEventListener('click', openAccount));
  $$('[data-action="bell"]', node).forEach(b => b.addEventListener('click', openBell));
  $$('[data-action="more"]', node).forEach(b => b.addEventListener('click', openMore));
  const setMin = v => { setBarMin(v); drawTabbar(); }, tabbar = $('.tabbar', node);
  $('[data-action="bar"]', tabbar).addEventListener('click', () => setMin(!barMin()));
  pullable(tabbar, '.bar-tab', barMin, setMin);
  const quick = $('[data-bind="quick-photo"]', node);
  quick?.addEventListener('change', () => { const f = quick.files[0]; quick.value = ''; if (f) openQuickPhoto(f); });

  render(node);
  drawTabbar(null);
  // Ouverture depuis une notification : on arrive directement sur le bon ecran
  if (pendingGo) { state.page = pendingGo; setPendingGo(null); }
  if (!pagesFor(state.profile.role).includes(state.page)) state.page = 'dashboard';
  navigate(state.page);
  refreshBell();
  if (!isSuper) loadRewards().catch(() => {});
  syncPush().catch(() => {});
}

// ============================================================
// NAVIGATION
// ============================================================
export const PAGE_TITLES = { dashboard:'Accueil', projects:'Chantiers', planning:'Planning', todos:'Toutes les tâches', materials:'Matériel', tools:'Outillage',
                      messages:'Messages', contractors:'Intervenants', accounting:'Comptabilité', team:'Équipe', rewards:'Trophées', companies:'Entreprises', users:'Utilisateurs', offers:'Offres', notices:'Annonces', log:'Journal' };
// Pages rangees dans « Plus » sur telephone
export const MORE_PAGES = ['team', 'contractors', 'accounting', 'tools', 'rewards', 'todos', 'materials', 'messages'], LIST_PAGES = ['todos', 'materials', 'messages'];   // les listes completes : le quotidien se fait depuis l'accueil et le chantier
const ADMIN_PAGES = ['dashboard', 'companies', 'users', 'offers', 'notices', 'log'];
// Chaque role a son propre menu : le super-admin ne voit pas les ecrans d'artisan, et inversement
export function pagesFor(role) {
  if (role === 'super_admin') return ADMIN_PAGES;
  return ['dashboard', 'projects', 'planning', 'todos', 'materials', 'tools', 'messages', ...(role === 'ouvrier' ? [] : ['contractors', 'team']), ...(role === 'admin' ? ['accounting'] : []), 'rewards'];   // la comptabilité : le patron seul
}

let siteFilter = '';   // le materiel ouvert depuis un chantier est filtre ; la fois d'apres, par le menu, on revoit tout
export function navigate(page, site = '') {
  if (page === 'materials' && (site || siteFilter)) { moduleFilters.materials = { ...MODULES.materials.defaultFilters, project: site }; siteFilter = site; }
  if (!pagesFor(state.profile.role).includes(page)) page = 'dashboard';
  const changed = state.page !== page;
  state.page = page;
  $$('.nav-btn').forEach(b => {
    const active = b.dataset.page === page;
    b.classList.toggle('bg-brand-500/15', active);
    b.classList.toggle('text-brand-400',  active);
    b.classList.toggle('text-slate-400',  !active);
    b.classList.toggle('hover:bg-ink-700/50', !active);
  });
  $$('.tab-btn').forEach(b => {
    const active = b.dataset.page ? b.dataset.page === page : MORE_PAGES.includes(page);
    b.classList.toggle('on', active);
    if (active) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  bind(document, 'page-title', page === 'dashboard' && state.profile.role === 'super_admin' ? 'Pilotage' : PAGE_TITLES[page] || '');
  if (changed) window.scrollTo(0, 0);
  renderPage();
}

export async function renderPage(force=false) {
  const host = $('#page');
  if (!host) return;
  home?.close(); setHome(null); setRenderTurn(renderTurn + 1);
  if (behind) { force = true; setBehind(false); allStale(); }   // quelque chose a change depuis la derniere lecture
  host.innerHTML = '';
  if (state.profile.role === 'super_admin') await renderAdminPage(host, force);
  else if (state.page === 'dashboard') await renderDashboard(host, force);
  else if (state.page === 'projects')  await renderProjects(host, force);
  else if (state.page === 'planning')  await renderPlanning(host, force);
  else if (state.page === 'contractors' && !planCan('contractors'))
    host.innerHTML = lockedHtml(`Les intervenants font partie de l'offre ${escapeHtml(planWith('contractors'))}`,
      "Carnet d'intervenants et de sous-traitants, avec leur rôle, leur prix et le reste à payer sur chaque chantier. Ce que tu as déjà saisi est gardé.");
  else if (MODULES[state.page])        await renderModule(host, MODULES[state.page], force);
  else if (state.page === 'team')      await renderTeam(host, force);
  else if (state.page === 'accounting') await renderAccounting(host);
  else if (state.page === 'rewards')   await renderRewards(host);
  if (force) refreshBell();
  if (force && state.profile.role !== 'super_admin') loadPlan().catch(() => {});   // l'offre a pu changer entre-temps
}
