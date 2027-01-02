// La session : ouvrir l'appli pour la personne connectée, la fermer, tout oublier à la déconnexion.
import { recoveryToken, linkError, recoveryPending, setRecoveryPending, recoveryVerified, setRecoveryVerified, supa, state, tpl, render, notify } from './socle.js';
import { showSetup, showAuth, showOnboarding, showNewPassword, showPending } from './connexion.js';
import { showMfaChallenge, setNotifs } from './compte.js';
import { showApp } from './navigation.js';
import { loadPlan, handleUnsubscribeLink } from './offres.js';
import { home, setHome, seenPassages, setPulse, setBehind } from './village.js';
import { setDraftKeep } from './etabli-ecran.js';
import { setRenderTurn, renderTurn } from './accueil.js';
import { cache, loadFailed, loadingNow, stale } from './donnees.js';
import { setRewards, setRewardsLoading, settleTimer } from './recompenses.js';
import { pushFlag, lsGet, withTimeout, disablePush } from './rappels.js';

// ============================================================
// AUTH FLOW
// ============================================================
export async function logout() {
  // Plus de rappels sur cet appareil une fois deconnecte (ils reprennent a la prochaine connexion)
  if (lsGet(pushFlag()) === '1') await withTimeout(disablePush(true), 3000).catch(() => {});
  await supa.auth.signOut();
  wipe();
  showAuth();
}
// Plus rien de la personne precedente en memoire
export function wipe() {
  home?.close(); setHome(null); setRenderTurn(renderTurn + 1);
  setRewards(null); setRewardsLoading(null); clearTimeout(settleTimer); setNotifs([]); setPulse(null); setBehind(false); stale.clear(); seenPassages.clear();
  state.user = state.profile = state.company = null; state.plan = null; state.sponsor = null;
  state.projects = [];
  Object.keys(cache).forEach(k => cache[k] = null);
  Object.keys(loadingNow).forEach(k => delete loadingNow[k]);
  loadFailed.clear(); setDraftKeep({ who: null, text: '', ids: new Map() });
}

async function loadProfile() {
  const { data: profile, error } = await supa.from('profiles').select('*').eq('id', state.user.id).maybeSingle();
  if (error) throw error;
  state.profile = profile;
  if (profile?.company_id) {
    const { data: company } = await supa.from('companies').select('*').eq('id', profile.company_id).maybeSingle();
    state.company = company;
  } else {
    state.company = null;
  }
  state.plan = null; state.sponsor = null;
  if (state.company && profile.role !== 'super_admin') await loadPlan().catch(() => {});
}

async function tryAcceptInvite() {
  const params = new URLSearchParams(location.search);
  const token = params.get('invite');
  if (!token) return false;
  // On a un token : tenter l'acceptation
  const { error } = await supa.rpc('accept_invitation', { p_token: token });
  // Nettoyer l'URL dans tous les cas (pour ne pas reboucler)
  const cleanUrl = location.pathname;
  history.replaceState({}, '', cleanUrl);
  if (error) {
    notify('Invitation : ' + error.message, 'error');
    return false;
  }
  notify('Invitation acceptée, bienvenue !', 'success');
  await loadProfile();
  return true;
}

export async function boot() {
  if (!supa) { showSetup(); return; }
  if (!boot.stopChecked) { boot.stopChecked = true; handleUnsubscribeLink().catch(() => {}); }
  render(tpl('tpl-loading'));
  const { data: { session }, error } = await supa.auth.getSession();
  if (error) { notify(error.message, 'error'); showAuth(); return; }

  // Pas connecte mais token d'invitation present : montrer signup pre-rempli
  const inviteToken = new URLSearchParams(location.search).get('invite');

  if (!session) {
    if (inviteToken) {
      // Memoriser le token pour l'utiliser après signup/login
      sessionStorage.setItem('gc.pending_invite', inviteToken);
      notify('Crée ton compte ou connecte-toi pour accepter l\'invitation', 'info');
    }
    logVisit(false);
    if (linkError && !boot.warned) { boot.warned = true; notify("Ce lien n'est plus valable. Demande un nouveau lien avec « Mot de passe oublié ? ».", 'error'); }
    showAuth();
    return;
  }
  state.user = session.user;
  // Ecran « nouveau mot de passe » seulement si la session vient bien du lien recu par email
  // (verifie une seule fois : le jeton change ensuite, par exemple apres le code de double authentification)
  if (recoveryPending && !recoveryVerified) {
    if (session.access_token === recoveryToken) setRecoveryVerified(true); else setRecoveryPending(false);
  }
  logVisit(true);
  // Double authentification activee : le code est demande avant tout le reste
  const { data: aal } = await supa.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') { showMfaChallenge(); return; }
  if (recoveryPending) { showNewPassword(); return; }
  try { await loadProfile(); }
  catch (e) { notify(e.message, 'error'); showAuth(); return; }

  // Si token d'invitation present (URL ou pending), tenter acceptation
  const pending = sessionStorage.getItem('gc.pending_invite');
  if (inviteToken || pending) {
    if (!inviteToken && pending) {
      // Restaurer le token dans l'URL pour le handler unifie
      history.replaceState({}, '', location.pathname + '?invite=' + encodeURIComponent(pending));
    }
    sessionStorage.removeItem('gc.pending_invite');
    await tryAcceptInvite();
  }

  // Routing par etat
  if (!state.profile) { showAuth(); return; }
  if (state.profile.role === 'super_admin') { showApp(); return; }
  if (!state.profile.company_id || !state.profile.role) { showOnboarding(); return; }
  if (state.profile.status === 'pending') { showPending(); return; }
  if (state.company?.status === 'rejected') { showPending('Inscription refusée', "L'inscription de ton entreprise n'a pas été acceptée. Contacte-nous pour en savoir plus."); return; }
  if (state.profile.status === 'suspended' || state.company?.status === 'suspended') {
    showPending('Accès suspendu', "Ton accès est suspendu pour le moment. Contacte ton responsable ou notre équipe."); return;
  }
  showApp();
}

// Compteur de visites (une fois par onglet) et derniere activite. Aucun cookie, aucune adresse IP.
function logVisit(signedIn) {
  let first = true;
  try { first = !sessionStorage.getItem('gc.visit'); sessionStorage.setItem('gc.visit', '1'); } catch (e) {}
  if (!first && !signedIn) return;
  supa.rpc('log_visit', { p_count: first }).then(() => {}, () => {});
}
