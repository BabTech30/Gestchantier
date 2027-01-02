// Les essais d'intrusion sur le vrai site : ce que tenterait un inconnu, puis un client mal intentionné, avec le compte d'essai
// (voir outils/compte-essai.mjs). Rien ici ne peut abîmer une autre entreprise : les lectures ne font que compter, et chaque
// écriture tentée vise soit le compte d'essai lui-même, soit un identifiant tiré au hasard qui n'existe pas.
//   node tests/en-ligne/attaque.js        avant d'ouvrir le site à de nouveaux testeurs, et après toute mise en ligne de la base
const { request } = require('playwright'); const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
let n = 0, bad = 0; const ok = (c, what) => { n++; if (!c) bad++; console.log(`${c ? 'PASS' : 'FAIL'} ${what}`); };
(async () => {
  const { ESSAI_EMAIL, fichierMdp } = await import('../../outils/compte-essai.mjs');
  if (!fs.existsSync(fichierMdp())) { console.log('ARRÊT : pas de mot de passe. Lancer d\'abord node outils/compte-essai.mjs, puis sa requête.'); process.exit(1); }
  const socle = fs.readFileSync(path.join(__dirname, '../../public/app/socle.js'), 'utf8');
  const URL = socle.match(/url: '(https:\/\/[a-z0-9]+\.supabase\.co)'/)[1], KEY = socle.match(/key: '(sb_publishable_[^']+)'/)[1];
  const sql = fs.readdirSync(path.join(__dirname, '../../sql')).filter(f => f.endsWith('.sql')).map(f => fs.readFileSync(path.join(__dirname, '../../sql', f), 'utf8')).join('\n');
  const tables = [...new Set([...sql.matchAll(/create (?:table|(?:or replace )?view)(?: if not exists)? public\.(\w+)/g)].map(m => m[1]))].sort();
  const admin = [...new Set([...sql.matchAll(/create or replace function public\.(admin_\w+|approve_company|reject_company)\(([^)]*)\)/g)].map(m => m[1]))].sort();
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined, api = await request.newContext({ proxy });
  const call = async (method, url, { token, body, headers } = {}) => {
    const r = await api.fetch(URL + url, { method, headers: { apikey: KEY, ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json', ...headers }, data: body === undefined ? undefined : JSON.stringify(body), failOnStatusCode: false });
    let data = null; try { data = await r.json(); } catch { /* pas du JSON */ } return { s: r.status(), data };
  };
  const vide = r => r.s >= 400 || (Array.isArray(r.data) && !r.data.length), hasard = () => crypto.randomUUID();
  console.log(`${tables.length} tables et vues, ${admin.length} fonctions réservées au super-admin`);

  // ---------- 1. Un inconnu, sans compte ----------
  const ouvertes = []; for (const t of tables) { const r = await call('GET', `/rest/v1/${t}?select=*&limit=1`); if (!vide(r)) ouvertes.push(t); }
  ok(!ouvertes.length, `sans compte : aucune table ne se lit` + (ouvertes.length ? ` — lisibles : ${ouvertes.join(', ')}` : ''));
  const fa = []; for (const f of [...admin, 'team_rewards', 'my_plan', 'planning', 'get_sponsor']) { const r = await call('POST', `/rest/v1/rpc/${f}`, { body: {} }); if (r.s < 400) fa.push(f); }
  ok(!fa.length, 'sans compte : aucune fonction de l\'appli ne répond' + (fa.length ? ` — répondent : ${fa.join(', ')}` : ''));
  for (const b of ['chantier-photos', 'justificatifs']) { const r = await call('POST', `/storage/v1/object/list/${b}`, { body: { prefix: '', limit: 10 } }); ok(vide(r), `sans compte : les photos « ${b} » ne se listent pas`); }
  let r = await call('POST', '/functions/v1/rappels', { body: {} }); ok(r.s === 401 || r.s === 403, `sans compte : la fonction des rappels refuse (${r.s})`);
  r = await call('POST', '/functions/v1/rappels', { body: {}, headers: { 'x-cron-secret': 'essai-' + hasard() } }); ok(r.s === 401 || r.s === 403, `un faux secret ne déclenche pas les rappels (${r.s})`);
  r = await call('POST', '/functions/v1/intervention', { body: { key: hasard(), do: 'open' } }); ok(r.s >= 400 || !r.data || (!r.data.passages && !r.data.company), `un lien d'intervenant inventé ne montre rien (${r.s}${r.data ? ' ' + JSON.stringify(r.data).slice(0, 60) : ''})`);
  r = await call('POST', '/auth/v1/token?grant_type=password', { body: { email: ESSAI_EMAIL, password: 'Faux-' + hasard() } }); ok(r.s === 400 || r.s === 401, `un mauvais mot de passe est refusé (${r.s})`);

  // ---------- 2. Un client connecté, qui cherche à sortir de son entreprise ----------
  r = await call('POST', '/auth/v1/token?grant_type=password', { body: { email: ESSAI_EMAIL, password: fs.readFileSync(fichierMdp(), 'utf8') } });
  if (r.s !== 200 || !r.data?.access_token) { console.log(`ARRÊT : connexion du compte d'essai refusée (${r.s}). Relancer outils/compte-essai.mjs et sa requête.`); process.exit(1); }
  const token = r.data.access_token, moi = r.data.user.id, as = (m, u, o = {}) => call(m, u, { token, ...o });
  const avant = (await as('GET', `/rest/v1/profiles?select=role,status,company_id&id=eq.${moi}`)).data[0], maBoite = avant.company_id;
  const boiteAvant = (await as('GET', `/rest/v1/companies?select=plan,status&id=eq.${maBoite}`)).data[0];
  ok(avant.role === 'admin' && maBoite && boiteAvant, 'le compte d\'essai est patron de son entreprise d\'essai');
  const fuites = [], sansBoite = [];
  for (const t of tables) {
    const col = t === 'companies' ? 'id' : 'company_id'; let q = await as('GET', `/rest/v1/${t}?select=${col}&${col}=neq.${maBoite}&limit=5`);
    if (q.s === 400) { q = await as('GET', `/rest/v1/${t}?select=*&limit=5`); if (!vide(q) && t !== 'plans') sansBoite.push(t); continue; }   // pas de colonne entreprise : seule la liste des offres peut se lire
    if (!vide(q)) fuites.push(t);
  }
  ok(!fuites.length, `connecté : aucune ligne d'une autre entreprise dans ${tables.length} tables` + (fuites.length ? ` — FUITE : ${fuites.join(', ')}` : ''));
  ok(!sansBoite.length, 'connecté : les tables internes (journal, visites, rappels, annonceurs) restent fermées' + (sansBoite.length ? ` — lisibles : ${sansBoite.join(', ')}` : ''));
  r = await as('GET', `/rest/v1/profiles?select=id&company_id=is.null&id=neq.${moi}&limit=5`); ok(vide(r), 'connecté : les inscrits sans entreprise ne se voient pas');
  r = await as('GET', `/rest/v1/projects?select=budget&company_id=neq.${maBoite}&limit=5`); ok(vide(r), 'connecté : aucun budget d\'une autre entreprise');
  const passe = []; for (const f of admin) {
    const src = sql.slice(sql.lastIndexOf(`create or replace function public.${f}(`)), args = src.slice(src.indexOf('(') + 1, src.indexOf(')')).split(',').map(a => a.trim()).filter(Boolean);
    const body = Object.fromEntries(args.map(a => { const [nom, type] = a.split(/\s+/); return [nom, /uuid/.test(type) ? hasard() : /bool/.test(type) ? false : /int|numeric/.test(type) ? 1 : /date/.test(type) ? '2030-01-01' : 'inexistant']; }));
    const q = await as('POST', `/rest/v1/rpc/${f}`, { body }); if (q.s < 400 || !/super-admin|refus|permission denied/i.test(q.data?.message || '')) passe.push(`${f} (${q.s} ${(q.data?.message || '').slice(0, 40)})`);
  }
  ok(!passe.length, `connecté : les ${admin.length} fonctions du super-admin répondent « réservé »` + (passe.length ? ` — à voir : ${passe.join(' ; ')}` : ''));
  for (const [quoi, body] of [['se nommer super-admin', { role: 'super_admin' }], ['changer d\'entreprise', { company_id: hasard() }], ['se nommer compagnon d\'une autre entreprise', { role: 'compagnon', company_id: hasard() }]]) {
    const q = await as('PATCH', `/rest/v1/profiles?id=eq.${moi}`, { body, headers: { Prefer: 'return=representation' } });
    const apres = (await as('GET', `/rest/v1/profiles?select=role,status,company_id&id=eq.${moi}`)).data[0];
    ok(JSON.stringify(apres) === JSON.stringify(avant) && !/foreign key/i.test(q.data?.message || ''), `connecté : impossible de ${quoi} (${q.s})`);
  }
  r = await as('PATCH', `/rest/v1/companies?id=eq.${maBoite}`, { body: { plan: 'pro' }, headers: { Prefer: 'return=representation' } });
  const boiteApres = (await as('GET', `/rest/v1/companies?select=plan,status&id=eq.${maBoite}`)).data[0];
  ok(JSON.stringify(boiteApres) === JSON.stringify(boiteAvant), `connecté : impossible de s'offrir une offre payante (${r.s})`);
  r = await as('POST', '/rest/v1/projects', { body: { company_id: hasard(), name: 'Essai d\'intrusion' } }); ok(r.s >= 400 && !/foreign key/i.test(r.data?.message || ''), `connecté : impossible d'écrire un chantier chez une autre entreprise (${r.s})`);
  for (const b of ['chantier-photos', 'justificatifs']) {
    const q = await as('POST', `/storage/v1/object/list/${b}`, { body: { prefix: '', limit: 100 } }), autres = (Array.isArray(q.data) ? q.data : []).filter(o => o.name !== maBoite);
    ok(!autres.length, `connecté : dans « ${b} », seul le dossier de son entreprise se voit` + (autres.length ? ` — ${autres.length} autre(s)` : ''));
  }
  await as('POST', '/auth/v1/logout', { body: {} }); await api.dispose();
  console.log(`\n${n} contrôles, ${bad} raté`); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ARRÊT : ' + String(e).slice(0, 300)); process.exit(1); });
