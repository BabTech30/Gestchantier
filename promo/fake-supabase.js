// Faux client Supabase en memoire : donnees de DEMONSTRATION pour les captures
// de la video promo. Aucune donnee reelle, aucun appel reseau.
const ROLE = localStorage.getItem('fake.role') || 'admin';
const uid = { admin:'u-admin', chef:'u-chef', ouvrier:'u-ouv', super:'u-super' }[ROLE];
const C = 'c-1';
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const ts  = (n, h = 8) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, 15, 0, 0); return d.toISOString(); };
const db = {
  profiles: [
    { id:'u-admin', email:'julien@dupont-platrerie.fr', first_name:'Julien', last_name:'Dupont', role:'admin', status:'active', company_id:C, created_at:ts(-90) },
    { id:'u-chef',  email:'claire@dupont-platrerie.fr', first_name:'Claire', last_name:'Morel', role:'chef', status:'active', company_id:C, created_at:ts(-80) },
    { id:'u-ouv',   email:'karim@dupont-platrerie.fr',  first_name:'Karim', last_name:'Benali', role:'ouvrier', status:'active', company_id:C, created_at:ts(-70) },
    { id:'u-super', email:'contact@gestchantier.example', first_name:'Bastien', last_name:'B.', role:'super_admin', status:'active', company_id:null, created_at:ts(-120) },
    { id:'u-ouv2',  email:'theo@dupont-platrerie.fr',   first_name:'Théo', last_name:'Garcia', role:'ouvrier', status:'active', company_id:C, created_at:ts(-60) },
  ],
  companies: [{ id:C, name:'Dupont Plâtrerie', trade:'Plaquiste', status:'active', created_at:ts(-90) }],
  projects: [
    { id:'p-1', company_id:C, name:'Rénovation Villa Martin', reference:'DEV-2031', status:'en_cours', priority:'haute', client_name:'M. et Mme Martin', address:'12 rue des Oliviers', zip_code:'30000', city:'Nîmes', budget_ht:42000, start_date:day(-12), end_date:day(20), created_at:ts(-20), updated_at:ts(0) },
    { id:'p-2', company_id:C, name:'Bureaux Agence Sud', reference:'DEV-2034', status:'en_cours', priority:'normale', client_name:'Agence Sud Immobilier', address:'4 avenue Carnot', zip_code:'30100', city:'Alès', budget_ht:18500, start_date:day(-3), end_date:day(12), created_at:ts(-15), updated_at:ts(-1) },
    { id:'p-3', company_id:C, name:'Extension maison Leroy', reference:'DEV-2040', status:'planifie', priority:'normale', client_name:'Mme Leroy', address:'8 chemin du Mas', zip_code:'30900', city:'Nîmes', budget_ht:27300, start_date:day(18), end_date:day(45), created_at:ts(-8), updated_at:ts(-2) },
    { id:'p-4', company_id:C, name:'Cabinet médical Pasteur', reference:'DEV-2042', status:'devis', priority:'urgente', client_name:'Dr Fabre', client_phone:'04 67 00 00 00', address:'21 bd Pasteur', zip_code:'34000', city:'Montpellier', budget_ht:35800, created_at:ts(-22), updated_at:ts(-3) },
    { id:'p-5', company_id:C, name:'Appartement Perrin', reference:'DEV-2019', status:'termine', priority:'basse', client_name:'M. Perrin', address:'3 place du Marché', zip_code:'30000', city:'Nîmes', budget_ht:9600, start_date:day(-50), end_date:day(-30), created_at:ts(-60), updated_at:ts(-30) },
  ],
  tools: [
    { id:'t-1', company_id:C, name:'Visseuse Makita 18V', category:'Électroportatif', quantity:4, status:'ok', location:'camion', created_at:ts(-60) },
    { id:'t-2', company_id:C, name:'Laser rotatif Bosch', category:'Mesure / laser', quantity:1, status:'reparation', location:'atelier', notes:'Calibrage en cours, retour prévu vendredi', created_at:ts(-60) },
    { id:'t-3', company_id:C, name:'Échafaudage roulant 6 m', category:'Échafaudage / échelle', quantity:1, status:'ok', location:'chantier', project_id:'p-1', created_at:ts(-60) },
    { id:'t-4', company_id:C, name:'Lève-plaque', category:'Outillage à main', quantity:2, status:'ok', location:'chantier', project_id:'p-2', created_at:ts(-60) },
    { id:'t-5', company_id:C, name:'Ponceuse girafe', category:'Électroportatif', quantity:1, status:'hs', location:'depot', notes:'Moteur grillé, à remplacer', created_at:ts(-60) },
    { id:'t-6', company_id:C, name:'Malaxeur', category:'Électroportatif', quantity:2, status:'ok', location:'depot', created_at:ts(-60) },
  ],
  materials: [
    { id:'m-1', company_id:C, name:'Plaques BA13 standard', quantity:120, unit:'plaques', status:'a_commander', supplier:'Point P', project_id:'p-3', needed_by:day(14), created_at:ts(-2) },
    { id:'m-2', company_id:C, name:'Plaques hydro BA13', quantity:24, unit:'plaques', status:'a_commander', supplier:'Point P', project_id:'p-1', needed_by:day(-1), created_at:ts(-5) },
    { id:'m-3', company_id:C, name:'Rails R48', quantity:180, unit:'mètres', status:'commande', supplier:'Placo', project_id:'p-2', needed_by:day(2), created_at:ts(-4) },
    { id:'m-4', company_id:C, name:'Laine de verre 100 mm', quantity:16, unit:'rouleaux', status:'commande', supplier:'Isover', project_id:'p-1', created_at:ts(-6) },
    { id:'m-5', company_id:C, name:'Bandes à joint', quantity:12, unit:'rouleaux', status:'en_stock', created_at:ts(-20) },
    { id:'m-6', company_id:C, name:'Enduit à joint', quantity:20, unit:'sacs', status:'en_stock', created_at:ts(-20) },
    { id:'m-7', company_id:C, name:'Montants M48', quantity:90, unit:'unités', status:'livre', supplier:'Placo', project_id:'p-1', created_at:ts(-10) },
  ],
  todos: [
    { id:'d-1', company_id:C, title:'Commander les plaques hydro', priority:'urgente', due_date:day(-1), category:'Commande', project_id:'p-1', assigned_to:'u-chef', done:false, created_at:ts(-5) },
    { id:'d-2', company_id:C, title:'Relancer le devis du Dr Fabre', priority:'normale', due_date:day(0), category:'Devis / client', project_id:'p-4', assigned_to:'u-admin', done:false, created_at:ts(-3) },
    { id:'d-3', company_id:C, title:'Poser l\'isolant chambre 2', priority:'normale', due_date:day(1), category:'Chantier', project_id:'p-1', assigned_to:'u-ouv', done:false, created_at:ts(-2) },
    { id:'d-4', company_id:C, title:'Monter les cloisons open space', priority:'normale', due_date:day(3), category:'Chantier', project_id:'p-2', assigned_to:'u-ouv2', done:false, created_at:ts(-2) },
    { id:'d-5', company_id:C, title:'Contrôle technique du Master', priority:'basse', due_date:day(9), category:'Véhicule', done:false, created_at:ts(-9) },
    { id:'d-7', company_id:C, title:'Poncer les joints du couloir', priority:'normale', due_date:day(2), category:'Chantier', project_id:'p-1', assigned_to:'u-ouv', done:false, created_at:ts(-1) },
    { id:'d-8', company_id:C, title:'Charger le camion pour Alès', priority:'basse', due_date:day(3), category:'Chantier', project_id:'p-2', assigned_to:'u-ouv', done:false, created_at:ts(-1) },
    { id:'d-6', company_id:C, title:'Bandes et enduit salon', priority:'normale', category:'Chantier', project_id:'p-1', assigned_to:'u-ouv', done:true, done_by:'u-ouv', done_at:ts(-1, 16), created_at:ts(-6) },
  ],
  announcements: [
    { id:'a-1', company_id:C, title:'Réunion d\'équipe lundi 7h30', content:'Point planning de la semaine au depot.\nCafé et croissants offerts !', priority:'important', pinned:true, author_id:'u-admin', created_at:ts(-1, 18) },
    { id:'a-2', company_id:C, title:'Port du casque obligatoire', content:'Rappel sécurité : casque et chaussures sur le chantier Martin, passage de l\'inspection jeudi.', priority:'urgent', pinned:false, author_id:'u-chef', created_at:ts(-2, 12) },
    { id:'a-3', company_id:C, title:'Nouveau camion disponible', content:'Le Master est arrivé. Les clés sont au bureau.', priority:'info', pinned:false, author_id:'u-admin', created_at:ts(-4, 9) },
  ],
  project_notes: [
    { id:'n-1', company_id:C, project_id:'p-1', content:'Placo posé dans le salon et le couloir. Reste les bandes demain matin.', photo_path:'c-1/p-1/demo.jpg', author_id:'u-ouv', created_at:ts(0, 16) },
    { id:'n-2', company_id:C, project_id:'p-1', content:'La cliente souhaite une niche en plus dans la salle de bain. Devis complémentaire à prévoir.', author_id:'u-chef', created_at:ts(-1, 11) },
    { id:'n-3', company_id:C, project_id:'p-1', content:'Livraison des montants reçue, tout est conforme.', author_id:'u-ouv2', created_at:ts(-3, 9) },
  ],
  invitations: [],
  assignments: [],
};
// Planning de demo : la semaine en cours
{ const mon = -((new Date().getDay() + 6) % 7); const plan = { 'u-ouv':['p-1','p-1','p-1','p-2','p-2'], 'u-ouv2':['p-2','p-2','p-2','p-2','p-1'], 'u-chef':['p-1','p-2','p-1','p-3','p-1'], 'u-admin':['p-4',null,'p-3',null,null] };
  Object.entries(plan).forEach(([u, list]) => list.forEach((p, i) => p && db.assignments.push({ id:`as-${u}-${i}`, company_id:C, project_id:p, user_id:u, day:day(mon + i), created_by:'u-admin', created_at:ts(-1, 18) })));
  db.assignments.push({ id:'as-prev', company_id:C, project_id:'p-1', user_id:'u-ouv', day:day(mon + 5 - 7), created_by:'u-admin', created_at:ts(-8) }); }
const PHOTO = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#cbd5e1"/><stop offset="1" stop-color="#94a3b8"/></linearGradient></defs><rect width="800" height="500" fill="url(#g)"/><rect x="60" y="80" width="300" height="360" fill="#f1f5f9" stroke="#64748b" stroke-width="4"/><rect x="380" y="80" width="360" height="360" fill="#e2e8f0" stroke="#64748b" stroke-width="4"/><path d="M60 260h300M380 200h360M560 80v360" stroke="#94a3b8" stroke-width="3"/></svg>');
const mfa = { factors: [] };
db.projects_safe = db.projects;
let n = 100;
class Q {
  constructor(t){ this.t=t; this.op='select'; this.filters=[]; this.payload=null; this.one=false; }
  select(){ return this; } order(){ return this; } limit(n){ this.max=n; return this; } single(){ this.one=true; return this; }
  eq(k,v){ this.filters.push(r => r[k]===v); return this; }
  gt(k,v){ this.filters.push(r => r[k]>v); return this; } gte(k,v){ this.filters.push(r => r[k]>=v); return this; } lte(k,v){ this.filters.push(r => r[k]<=v); return this; }
  upsert(p){ this.op='upsert'; this.payload=p; return this; }
  is(k,v){ this.filters.push(r => (r[k]??null)===v); return this; }
  not(k,op,v){ this.filters.push(r => (r[k]??null)!==v); return this; }
  maybeSingle(){ this.one=true; return this; }
  insert(p){ this.op='insert'; this.payload=p; return this; }
  update(p){ this.op='update'; this.payload=p; return this; }
  delete(){ this.op='delete'; return this; }
  then(res, rej){ return Promise.resolve(this.run()).then(res, rej); }
  run(){
    const tbl = db[this.t] || (db[this.t]=[]);
    const match = r => this.filters.every(f => f(r));
    const mk = p => ({ id:'x-'+(n++), created_at:new Date().toISOString(), author_id:uid, created_by:uid, ...p });
    if (this.op==='upsert') { const p=this.payload, old=tbl.find(r => r.user_id===p.user_id && r.day===p.day); if (old) Object.assign(old, p); else tbl.push(mk(p)); return { data:null, error:null }; }
    if (this.op==='insert') { const rows=[].concat(this.payload).map(mk); tbl.push(...rows); return { data:rows[0], error:null }; }
    if (this.op==='update') { tbl.filter(match).forEach(r => Object.assign(r, this.payload)); return { data:null, error:null }; }
    if (this.op==='delete') { for (let i=tbl.length-1;i>=0;i--) if (match(tbl[i])) tbl.splice(i,1); return { data:null, error:null }; }
    let rows = tbl.filter(match).map(r => ({...r}));
    if (this.t==='projects_safe') rows.forEach(r => { delete r.budget_ht; delete r.budget_ttc; });
    if (this.t==='project_notes') rows.sort((a,b) => b.created_at.localeCompare(a.created_at));
    if (this.max) rows = rows.slice(0, this.max);
    return { data: this.one ? (rows[0]||null) : rows, error:null };
  }
}
// Donnees du tableau de bord super-admin (demo)
const extraCompanies = [
  { id:'c-2', name:'Babtech', trade:'Chauffagiste', status:'pending', created_at:ts(0, 9), members:1, projects:0, last_activity:ts(0, 9), owner_email:'contact@babtech.example' },
  { id:'c-3', name:'Toitures Roux', trade:'Couvreur', status:'active', created_at:ts(-21), members:6, projects:9, last_activity:ts(-1, 17), owner_email:'m.roux@toitures-roux.example' },
  { id:'c-4', name:'Elec Sud', trade:'Électricien', status:'suspended', created_at:ts(-40), members:3, projects:4, last_activity:ts(-12), owner_email:'contact@elec-sud.example' },
];
function adminOverview() {
  const visits = [...Array(30).keys()].map(i => ({ day: day(i - 29), visitor: Math.round(3 + 4 * Math.abs(Math.sin(i * 1.7)) + i / 6), member: Math.round(2 + 6 * Math.abs(Math.cos(i * 0.9)) + i / 4) }));
  const users = db.profiles.map(p => ({ ...p, company_name: p.company_id ? 'Dupont Plâtrerie' : null, last_sign_in_at: ts(0, 7), last_seen_at: p.id === 'u-ouv2' ? ts(-9) : ts(0, 8), confirmed: true }));
  users.unshift({ id:'u-x1', email:'contact@babtech.example', first_name:'Léa', last_name:'Bernard', role:'admin', status:'pending', company_id:'c-2', company_name:'Babtech', created_at:ts(0, 9), last_sign_in_at:ts(0, 9), last_seen_at:ts(0, 9) },
                { id:'u-x2', email:'paul.durand@mail.example', first_name:'Paul', last_name:'Durand', role:null, status:'pending', company_id:null, company_name:null, created_at:ts(-1, 20), last_sign_in_at:ts(-1, 20), last_seen_at:null },
                { id:'u-x3', email:'contact@elec-sud.example', first_name:'Nadia', last_name:'Petit', role:'admin', status:'active', company_id:'c-4', company_name:'Elec Sud', created_at:ts(-40), last_sign_in_at:ts(-12), last_seen_at:ts(-12) });
  return { visits, users, companies: [{ id:C, name:'Dupont Plâtrerie', trade:'Plaquiste', status:'active', created_at:ts(-90), members:4, projects:5, last_activity:ts(0, 8), owner_email:'julien@dupont-platrerie.fr' }, ...extraCompanies] };
}
export function createClient(){
  return {
    auth: { getSession: async () => ({ data:{ session:{ user:{ id:uid } } }, error:null }), onAuthStateChange(){}, signOut: async () => ({}), refreshSession: async () => ({}),
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ data:{ currentLevel:'aal1', nextLevel:'aal1' }, error:null }),
        listFactors: async () => ({ data:{ all:mfa.factors, totp:mfa.factors.filter(f => f.status==='verified') }, error:null }),
        enroll: async () => { const f={ id:'f-'+(n++), status:'unverified' }; mfa.factors.push(f); return { data:{ id:f.id, totp:{ qr_code:PHOTO, secret:'JBSWY3DPEHPK3PXP', uri:'otpauth://totp/GestChantier?secret=JBSWY3DPEHPK3PXP' } }, error:null }; },
        challengeAndVerify: async ({ factorId, code }) => { if (code !== '123456') return { data:null, error:{ message:'Invalid TOTP code entered' } }; mfa.factors.find(f => f.id===factorId).status='verified'; return { data:{}, error:null }; },
        unenroll: async ({ factorId }) => { mfa.factors = mfa.factors.filter(f => f.id!==factorId); return { data:{}, error:null }; } }, updateUser: async () => ({ data:{}, error:null }), resetPasswordForEmail: async () => ({ data:{}, error:null }) },
    from: t => new Q(t),
    storage: { from: () => ({ createSignedUrls: async paths => ({ data: paths.map(path => ({ path, signedUrl: PHOTO })), error:null }),
      upload: async () => ({ data:{}, error:null }), remove: async () => ({ data:[], error:null }) }) },
    rpc: async (fn, a) => {
      if (fn === 'log_visit') return { data:null, error:null };
      if (fn === 'admin_recent_log') return { data:[{ at:ts(0, 9), action:'Entreprise approuvée', target:'Toitures Roux', actor_email:'contact@gestchantier.example' }, { at:ts(-2, 14), action:'Mot de passe réinitialisé', target:'m.roux@toitures-roux.example', actor_email:'contact@gestchantier.example' }], error:null };
      if (fn === 'admin_reset_password') return { data:'Xk7mPq2wRt9Z', error:null };
      if (fn === 'admin_company_detail') return { data:{ company: db.companies[0],
        members: db.profiles.filter(p => p.company_id === C).map(p => ({ ...p, phone: p.id === 'u-admin' ? '06 12 34 56 78' : null, last_seen_at: ts(0, 8), last_sign_in_at: ts(0, 7) })),
        projects: db.projects, counts:{ todos_open:7, todos_done:1, materials:7, tools:6, messages:3, notes:3, invitations:0 } }, error:null };
      if (fn === 'admin_overview') return { data: adminOverview(), error:null };
      if (fn === 'approve_company') { extraCompanies.find(c => c.id === a.p_company_id).status = 'active'; return { data:null, error:null }; } if (fn==='set_todo_done') { const t=db.todos.find(x=>x.id===a.p_todo_id); t.done=a.p_done; t.done_by=a.p_done?uid:null; t.done_at=a.p_done?new Date().toISOString():null; } return { data:null, error:null }; },
  };
}
