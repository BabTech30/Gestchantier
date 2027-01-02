// L'équipe : membres et invitations.
import { supa, state, $, $$, tpl, notify, escapeHtml, fmtDate, initials, ROLE_LABELS } from './socle.js';
import { renderPage } from './navigation.js';
import { loadPlan } from './offres.js';

// ============================================================
// TEAM (équipe : membres + invitations)
// ============================================================
export async function renderTeam(host) {
  const node = tpl('tpl-page-team');

  // Bouton "Inviter" reserve admin/super_admin
  $$('[data-role]', node).forEach(el => {
    const allowed = el.dataset.role.split(',').map(s => s.trim());
    if (!allowed.includes(state.profile.role)) el.remove();
  });
  const inviteBtn = $('[data-action="invite"]', node);
  if (inviteBtn) inviteBtn.addEventListener('click', () => openInviteModal());

  // Charger les membres
  const companyId = state.profile.role === 'super_admin' ? null : state.company?.id;
  let qProfiles = supa.from('profiles').select('id, email, first_name, last_name, role, status, created_at').not('role', 'is', null);
  if (companyId) qProfiles = qProfiles.eq('company_id', companyId);
  const { data: members, error: e1 } = await qProfiles.order('created_at', { ascending: true });
  if (e1) { notify(e1.message, 'error'); host.appendChild(node); return; }

  const membersEl = $('[data-bind="members"]', node);
  if (state.profile.role === 'admin') {
    const d = await loadPlan(), pl = d?.plan;
    if (pl) {
      const used = Number(d.usage.members) + Number(d.usage.invitations), full = pl.max_members != null && used >= pl.max_members;
      membersEl.insertAdjacentHTML('beforebegin', `<p class="text-sm ${full ? 'text-amber-300' : 'text-slate-400'} mb-4" data-bind="plan-usage">Offre ${escapeHtml(pl.name)} : ${used}${pl.max_members == null ? '' : ` / ${pl.max_members}`} personne${used > 1 ? 's' : ''}${Number(d.usage.invitations) ? ', invitations comprises' : ''}.${full ? ' Pour agrandir l\'équipe, change d\'offre.' : ''} <button type="button" data-action="offer" class="underline">Mon offre</button></p>`);
    }
  }
  if (!members?.length) {
    membersEl.innerHTML = '<p class="text-sm text-slate-500">Aucun membre.</p>';
  } else {
    members.forEach(m => {
      const row = document.createElement('div');
      row.className = 'flex items-center gap-3 p-3 rounded-lg hover:bg-ink-800/50';
      row.innerHTML = `
        <div class="w-9 h-9 rounded-full bg-gradient-to-br from-brand-500 to-pink-500 flex items-center justify-center font-bold text-onbrand text-sm">${escapeHtml(initials(m.first_name, m.last_name))}</div>
        <div class="flex-1 min-w-0">
          <div class="font-medium truncate">${escapeHtml((m.first_name || '') + ' ' + (m.last_name || '')).trim() || escapeHtml(m.email)}</div>
          <div class="text-xs text-slate-500 truncate">${escapeHtml(m.email)}</div>
        </div>
        <span class="badge bg-ink-700 text-slate-300">${escapeHtml(ROLE_LABELS[m.role] || m.role)}</span>
        <span class="badge ${m.status === 'active' ? 'bg-emerald-900/60 text-emerald-300' : 'bg-amber-900/60 text-amber-300'}">${escapeHtml(m.status)}</span>
      `;
      membersEl.appendChild(row);
    });
  }

  // Charger les invitations en cours
  if (['admin','super_admin'].includes(state.profile.role)) {
    let qInv = supa.from('invitations').select('*').is('accepted_at', null).order('created_at', { ascending: false });
    if (companyId) qInv = qInv.eq('company_id', companyId);
    const { data: invitations } = await qInv;
    const pendingEl = $('[data-bind="pending"]', node);
    const pendingWrap = $('[data-bind="pending-wrap"]', node);
    if (!invitations?.length) {
      pendingWrap.classList.add('hidden');
    } else {
      invitations.forEach(inv => {
        const row = document.createElement('div');
        row.className = 'flex items-center gap-3 p-3 rounded-lg bg-ink-900/40';
        const link = `${location.origin}${location.pathname}?invite=${inv.token}`;
        const isExpired = new Date(inv.expires_at) < new Date();
        row.innerHTML = `
          <div class="flex-1 min-w-0">
            <div class="font-medium truncate">${escapeHtml(inv.email)}</div>
            <div class="text-xs text-slate-500">${escapeHtml(ROLE_LABELS[inv.role] || inv.role)} &middot; expire ${fmtDate(inv.expires_at)}</div>
          </div>
          ${isExpired ? '<span class="badge bg-rose-900/60 text-rose-300">expirée</span>' : ''}
          <button class="copy text-xs bg-ink-700 hover:bg-ink-600 text-slate-200 px-3 py-1.5 rounded-lg" title="Copier le lien">Copier</button>
          <button class="revoke text-xs bg-rose-700/70 hover:bg-rose-600 text-white px-3 py-1.5 rounded-lg">Révoquer</button>
        `;
        row.querySelector('.copy').addEventListener('click', async () => {
          try { await navigator.clipboard.writeText(link); notify('Lien copié', 'success'); }
          catch { prompt('Copie le lien :', link); }
        });
        row.querySelector('.revoke').addEventListener('click', async () => {
          if (!confirm(`Révoquer l'invitation pour ${inv.email} ?`)) return;
          const { error } = await supa.rpc('revoke_invitation', { p_invitation_id: inv.id });
          if (error) { notify(error.message, 'error'); return; }
          notify('Invitation révoquée', 'success'); renderPage(true);
        });
        pendingEl.appendChild(row);
      });
    }
  } else {
    $('[data-bind="pending-wrap"]', node).classList.add('hidden');
  }

  host.appendChild(node);
}

function openInviteModal() {
  const node = tpl('tpl-modal-invite');
  function close() { modalEl.remove(); }
  $$('[data-action="close"]', node).forEach(b => b.addEventListener('click', close));

  const form = $('form[data-form="invite"]', node);
  const resultEl = $('[data-bind="result"]', node);
  const linkEl = $('[data-bind="link"]', node);

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(form);
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = '...';
    const { data, error } = await supa.rpc('invite_member', {
      p_email: fd.get('email').trim(),
      p_role:  fd.get('role'),
    });
    btn.disabled = false; btn.textContent = 'Générer le lien';
    if (error) { notify(error.message, 'error'); return; }
    const link = `${location.origin}${location.pathname}?invite=${data}`;
    linkEl.value = link;
    resultEl.classList.remove('hidden');
    notify('Invitation créée', 'success');
  });

  $('[data-action="copy"]', node).addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(linkEl.value); notify('Lien copié', 'success'); }
    catch { linkEl.select(); document.execCommand('copy'); notify('Lien copié', 'success'); }
  });

  document.body.appendChild(node);
  const modalEl = document.body.lastElementChild;
}
