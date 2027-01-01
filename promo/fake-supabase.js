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
const PHOTO = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500"><defs><linearGradient id="wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9e6df"/><stop offset="1" stop-color="#d6d2c8"/></linearGradient><linearGradient id="side" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#bdb8ac"/><stop offset="1" stop-color="#d2cdc2"/></linearGradient><linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8d8577"/><stop offset="1" stop-color="#6f685c"/></linearGradient><linearGradient id="sun" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff7d6" stop-opacity=".95"/><stop offset="1" stop-color="#fff7d6" stop-opacity="0"/></linearGradient></defs><rect width="800" height="500" fill="#cfcabf"/><polygon points="0,0 150,40 150,380 0,500" fill="url(#side)"/><polygon points="800,0 650,40 650,380 800,500" fill="#c9c4b8"/><rect x="150" y="40" width="500" height="340" fill="url(#wall)"/><polygon points="0,500 150,380 650,380 800,500" fill="url(#floor)"/><polygon points="0,0 150,40 650,40 800,0" fill="#f1efe9"/><g stroke="#b9b3a6" stroke-width="2"><line x1="275" y1="40" x2="275" y2="380"/><line x1="400" y1="40" x2="400" y2="380"/><line x1="525" y1="40" x2="525" y2="380"/><line x1="150" y1="210" x2="650" y2="210"/></g><g fill="#f7f5f0" opacity=".95"><rect x="266" y="40" width="18" height="340"/><rect x="391" y="40" width="18" height="230"/><rect x="150" y="202" width="250" height="16"/></g><g fill="#9a9488"><circle cx="165" cy="70" r="2.5"/><circle cx="165" cy="130" r="2.5"/><circle cx="165" cy="190" r="2.5"/><circle cx="165" cy="250" r="2.5"/><circle cx="165" cy="310" r="2.5"/><circle cx="510" cy="70" r="2.5"/><circle cx="510" cy="130" r="2.5"/><circle cx="510" cy="190" r="2.5"/><circle cx="510" cy="250" r="2.5"/><circle cx="510" cy="310" r="2.5"/><circle cx="540" cy="70" r="2.5"/><circle cx="540" cy="130" r="2.5"/><circle cx="540" cy="250" r="2.5"/><circle cx="540" cy="310" r="2.5"/><circle cx="635" cy="70" r="2.5"/><circle cx="635" cy="130" r="2.5"/><circle cx="635" cy="190" r="2.5"/><circle cx="635" cy="250" r="2.5"/><circle cx="635" cy="310" r="2.5"/></g><rect x="548" y="90" width="82" height="110" fill="#bfe3f5" stroke="#8b8577" stroke-width="5"/><line x1="589" y1="90" x2="589" y2="200" stroke="#8b8577" stroke-width="3"/><polygon points="548,200 630,200 520,470 330,470" fill="url(#sun)" opacity=".55"/><g stroke="#c9871a" stroke-width="7" stroke-linecap="round" fill="none"><line x1="205" y1="395" x2="240" y2="175"/><line x1="290" y1="395" x2="255" y2="175"/><line x1="214" y1="340" x2="282" y2="340"/><line x1="222" y1="285" x2="274" y2="285"/><line x1="231" y1="230" x2="265" y2="230"/></g><rect x="232" y="165" width="32" height="12" rx="3" fill="#8a5d10"/><g><rect x="440" y="392" width="62" height="58" rx="6" fill="#e2e8f0" stroke="#94a3b8" stroke-width="3"/><path d="M440 400 Q471 360 502 400" fill="none" stroke="#64748b" stroke-width="4"/><rect x="446" y="392" width="50" height="10" fill="#f8fafc"/></g><g transform="rotate(-8 610 430)"><rect x="560" y="418" width="120" height="26" rx="4" fill="#f59e0b"/><rect x="560" y="418" width="120" height="8" rx="4" fill="#fbbf24"/></g><rect x="335" y="440" width="70" height="12" rx="3" fill="#475569" transform="rotate(12 370 446)"/></svg>');
db.platform_notices = [
  { id:'pn-1', title:'Nouveau : le planning se copie d\'une semaine à l\'autre', body:'Ouvre le planning, puis « Copier la semaine précédente ».', company_id:null, created_by:'u-super', created_at:ts(-1, 10), expires_at:ts(29, 10) },
  { id:'pn-0', title:'Maintenance terminée', body:'', company_id:null, created_by:'u-super', created_at:ts(-50, 10), expires_at:ts(-20, 10) },
];
const adminLogRows = [
  { at:ts(0, 9), action:'Entreprise approuvée', target:'Toitures Roux', actor_email:'contact@gestchantier.example' },
  { at:ts(-1, 10), action:'Annonce envoyée', target:'Nouveau : le planning se copie d\'une semaine à l\'autre → toutes les entreprises', actor_email:'contact@gestchantier.example' },
  { at:ts(-2, 14), action:'Mot de passe réinitialisé', target:'m.roux@toitures-roux.example', actor_email:'contact@gestchantier.example' },
  { at:ts(-12, 16), action:'Entreprise suspendue', target:'Elec Sud', actor_email:'contact@gestchantier.example' },
];
const mfa = { factors: [] };
db.projects_safe = db.projects;
// Intervenants et sous-traitants (patron et chefs uniquement)
db.contractors = [
  { id:'ct-1', company_id:C, name:'Martin Électricité', kind:'sous_traitant', trade:'Électricien', contact_name:'Paul Martin', phone:'06 22 33 44 55', email:null, rate:380, rate_unit:'jour', notes:null, created_at:ts(-30) },
  { id:'ct-2', company_id:C, name:'Atelier Lemoine', kind:'intervenant', trade:'Architecte', contact_name:null, phone:null, email:'contact@atelier-lemoine.example', rate:null, rate_unit:'forfait', notes:null, created_at:ts(-20) },
];
db.project_contractors = [
  { id:'pc-1', company_id:C, project_id:'p-1', contractor_id:'ct-1', role:'Tableau et prises', price_ht:4200, status:'en_cours', start_date:null, end_date:null, notes:null, created_at:ts(-10) },
];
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
    // Comme la vraie base : un compagnon ne lit ni le carnet d'intervenants ni les prix (et on note toute tentative)
    if (['contractors','project_contractors'].includes(this.t) && !['admin','chef'].includes(ROLE)) { window.__refus = (window.__refus||0)+1; return { data: this.op==='select' ? [] : null, error: this.op==='select' ? null : { message:'refusé' } }; }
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
  { id:'c-2', name:'Babtech', trade:'Chauffagiste', status:'pending', created_at:ts(0, 9), members:1, projects:0, last_activity:ts(0, 9), owner_email:'contact@babtech.example', owner_name:'Léa Bernard', owner_phone:'06 11 22 33 44' },
  { id:'c-3', name:'Toitures Roux', trade:'Couvreur', status:'active', created_at:ts(-21), members:6, projects:9, last_activity:ts(-1, 17), owner_email:'m.roux@toitures-roux.example', owner_name:'Marc Roux', owner_phone:'06 55 44 33 22' },
  { id:'c-5', name:'Maçonnerie Vidal', trade:'Maçon', status:'active', created_at:ts(-60), members:2, projects:3, last_activity:ts(-19, 11), owner_email:'p.vidal@maconnerie-vidal.example', owner_name:'Pierre Vidal', owner_phone:'06 77 88 99 00' },
  { id:'c-4', name:'Elec Sud', trade:'Électricien', status:'suspended', created_at:ts(-40), members:3, projects:4, last_activity:ts(-12), owner_email:'contact@elec-sud.example', owner_name:'Nadia Petit', owner_phone:null },
];
function adminOverview() {
  const visits = [...Array(30).keys()].map(i => ({ day: day(i - 29), visitor: Math.round(3 + 4 * Math.abs(Math.sin(i * 1.7)) + i / 6), member: Math.round(2 + 6 * Math.abs(Math.cos(i * 0.9)) + i / 4) }));
  const users = db.profiles.map(p => ({ ...p, company_name: p.company_id ? 'Dupont Plâtrerie' : null, last_sign_in_at: ts(0, 7), last_seen_at: p.id === 'u-ouv2' ? ts(-9) : ts(0, 8), confirmed: true }));
  users.unshift({ id:'u-x1', email:'contact@babtech.example', first_name:'Léa', last_name:'Bernard', role:'admin', status:'pending', company_id:'c-2', company_name:'Babtech', created_at:ts(0, 9), last_sign_in_at:ts(0, 9), last_seen_at:ts(0, 9) },
                { id:'u-x2', email:'paul.durand@mail.example', first_name:'Paul', last_name:'Durand', role:null, status:'pending', company_id:null, company_name:null, created_at:ts(-1, 20), last_sign_in_at:ts(-1, 20), last_seen_at:null },
                { id:'u-x3', email:'contact@elec-sud.example', first_name:'Nadia', last_name:'Petit', role:'admin', status:'active', company_id:'c-4', company_name:'Elec Sud', created_at:ts(-40), last_sign_in_at:ts(-12), last_seen_at:ts(-12) });
  return { visits, users, companies: [{ id:C, name:'Dupont Plâtrerie', trade:'Plaquiste', status:'active', created_at:ts(-90), members:4, projects:5, last_activity:ts(0, 8), owner_email:'julien@dupont-platrerie.fr', owner_name:'Julien Dupont', owner_phone:'06 12 34 56 78' }, ...extraCompanies] };
}
// ---------- Recompenses et rappels (demo) : meme forme que les fonctions team_rewards / my_reminders de la base ----------
const localDay = iso => { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
let earnedTrophies = null;
function teamRewards() {
  const today = day(0), noteDays = new Set(db.project_notes.map(x => localDay(x.created_at)));
  const dow = n => (new Date(day(n) + 'T12:00:00').getDay() + 6) % 7;            // 0 = lundi
  let streak = 0;
  for (let n = 0; n > -400; n--) { if (noteDays.has(day(n))) streak++; else if (n !== 0 && dow(n) < 5) break; }
  const mon = -dow(0);
  const projects = db.projects.filter(x => ['planifie', 'en_cours', 'termine'].includes(x.status))
    .sort((a, b) => ['en_cours', 'planifie', 'termine'].indexOf(a.status) - ['en_cours', 'planifie', 'termine'].indexOf(b.status))
    .map(x => ({ id:x.id, name:x.name, status:x.status, total: db.todos.filter(t => t.project_id === x.id).length, done: db.todos.filter(t => t.project_id === x.id && t.done).length }));
  const counts = { photos: db.project_notes.filter(x => x.photo_path).length, journal_days: noteDays.size, todos_done: db.todos.filter(t => t.done).length,
    todos_late: db.todos.filter(t => !t.done && t.due_date && t.due_date < today).length, delivered: db.projects.filter(x => ['termine', 'archive'].includes(x.status)).length,
    tools: db.tools.length, tools_ko: db.tools.filter(t => t.status !== 'ok').length, members: db.profiles.filter(x => x.company_id === C).length };
  const should = [counts.photos >= 1 && 'premiere_photo', streak >= 5 && 'semaine_pleine', counts.todos_done >= 5 && !counts.todos_late && 'zero_retard',
    counts.delivered >= 1 && 'chantier_livre', counts.photos >= 50 && 'cinquante_photos', counts.journal_days >= 20 && 'un_mois', counts.delivered >= 10 && 'dix_chantiers',
    counts.tools >= 3 && !counts.tools_ko && 'outils_a_jour', counts.todos_done >= 100 && 'cent_taches', 'planning_rempli', counts.members >= 3 && 'equipe_reunie',
    projects.some(x => x.total >= 6 && x.done === x.total) && 'chantier_complet'].filter(Boolean);
  if (!earnedTrophies) {            // par defaut, ce qui est deja merite a ete gagne « avant » (pas de fete au premier affichage)
    let seed = null; try { seed = JSON.parse(localStorage.getItem('fake.trophies')); } catch (e) {}
    earnedTrophies = (seed || should).map((code, i) => ({ code, earned_at: ts(-20 + i * 3) }));
  }
  const fresh = should.filter(code => !earnedTrophies.some(t => t.code === code));
  fresh.forEach(code => earnedTrophies.push({ code, earned_at: new Date().toISOString() }));
  return { today, streak, week: [0, 1, 2, 3, 4, 5].map(i => ({ day: day(mon + i), filled: noteDays.has(day(mon + i)) })), projects, trophies: earnedTrophies.map(t => ({ ...t })), fresh, counts };
}
const reminders = { prefs: null, devices: [], recent: [
  { kind:'morning', title:'Ta journée', body:"Aujourd'hui : Rénovation Villa Martin, 12 rue des Oliviers, 30000 Nîmes. 3 tâches t'attendent.", url:'dashboard', created_at: ts(0, 7), status:'sent' },
  { kind:'evening', title:'Le journal du jour', body:'Une photo et deux lignes pour Rénovation Villa Martin, et la série continue : 2 jours d\'affilée.', url:'projects', created_at: ts(-1, 17), status:'sent' } ] };
function myReminders(endpoint) {
  const manager = ['admin', 'chef'].includes(ROLE), x = reminders.prefs || {};
  return { role: ROLE, key: 'BDPn9Fjrp1gH2Clifkv2uFz61xMTw8MDM6CFTJl8Pg9J2s5weeNQ8pznX607i0InPqycpdDPumfg83iFBsgXY-s',
    settings: { morning: x.p_morning ?? true, morning_at: (x.p_morning_at || '07:00') + ':00', evening: x.p_evening ?? manager, evening_at: (x.p_evening_at || '17:30') + ':00',
      weekly: manager && (x.p_weekly ?? ROLE === 'admin'), weekly_at: (x.p_weekly_at || '16:00') + ':00', alerts: manager && (x.p_alerts ?? true) },
    devices: reminders.devices.length, this_device: !!endpoint && reminders.devices.includes(endpoint), recent: reminders.recent };
}
export function createClient(){
  return {
    auth: { getSession: async () => ({ data:{ session: localStorage.getItem('fake.out') === '1' ? null : { user:{ id:uid } } }, error:null }), onAuthStateChange(){},
      signOut: async () => { localStorage.setItem('fake.out', '1'); return {}; },
      signInWithPassword: async c => { window.__login = c.email; localStorage.removeItem('fake.out'); return { data:{}, error:null }; }, refreshSession: async () => ({}),
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ data:{ currentLevel:'aal1', nextLevel:'aal1' }, error:null }),
        listFactors: async () => ({ data:{ all:mfa.factors, totp:mfa.factors.filter(f => f.status==='verified') }, error:null }),
        enroll: async () => { const f={ id:'f-'+(n++), status:'unverified' }; mfa.factors.push(f); return { data:{ id:f.id, totp:{ qr_code:PHOTO, secret:'JBSWY3DPEHPK3PXP', uri:'otpauth://totp/GestChantier?secret=JBSWY3DPEHPK3PXP' } }, error:null }; },
        challengeAndVerify: async ({ factorId, code }) => { if (code !== '123456') return { data:null, error:{ message:'Invalid TOTP code entered' } }; mfa.factors.find(f => f.id===factorId).status='verified'; return { data:{}, error:null }; },
        unenroll: async ({ factorId }) => { mfa.factors = mfa.factors.filter(f => f.id!==factorId); return { data:{}, error:null }; } }, updateUser: async () => ({ data:{}, error:null }), resetPasswordForEmail: async () => ({ data:{}, error:null }) },
    from: t => new Q(t),
    functions: { invoke: async () => ({ data: { sent: reminders.devices.length ? 1 : 0, removed: 0, failed: 0, devices: reminders.devices.length }, error: null }) },
    storage: { from: () => ({ createSignedUrls: async paths => ({ data: paths.map(path => ({ path, signedUrl: PHOTO })), error:null }),
      upload: async () => ({ data:{}, error:null }), remove: async () => ({ data:[], error:null }) }) },
    rpc: async (fn, a) => {
      if (fn === 'log_visit') return { data:null, error:null };
      if (fn === 'team_rewards') return ROLE === 'super' ? { data:null, error:{ message:'Accès refusé' } } : { data: teamRewards(), error:null };
      if (fn === 'my_reminders') return { data: myReminders(a.p_endpoint), error:null };
      if (fn === 'save_reminder_prefs') { if (a.p_morning_at < '05:00' || a.p_morning_at > '21:30') return { data:null, error:{ message:'Choisis une heure entre 5 h et 21 h 30.' } }; reminders.prefs = a; return { data:null, error:null }; }
      if (fn === 'push_subscribe') { if (!reminders.devices.includes(a.p_endpoint)) reminders.devices.push(a.p_endpoint); window.__pushCalls = [...(window.__pushCalls || []), ['subscribe', a]]; return { data:null, error:null }; }
      if (fn === 'push_unsubscribe') { reminders.devices = reminders.devices.filter(e => e !== a.p_endpoint); window.__pushCalls = [...(window.__pushCalls || []), ['unsubscribe', a]]; return { data:null, error:null }; }
      const log = (action, target) => adminLogRows.unshift({ at:new Date().toISOString(), action, target, actor_email:'contact@gestchantier.example' });
      if (fn === 'admin_recent_log') return { data: adminLogRows, error:null };
      if (fn === 'admin_send_notice') { const c = [...extraCompanies, db.companies[0]].find(x => x.id === a.p_company_id);
        db.platform_notices.unshift({ id:'pn-'+(n++), title:a.p_title, body:a.p_body, company_id:a.p_company_id, created_by:uid, created_at:new Date().toISOString(), expires_at:new Date(Date.now() + a.p_days * 86400e3).toISOString() });
        log('Annonce envoyée', `${a.p_title} → ${c ? c.name : 'toutes les entreprises'}`); return { data:'ok', error:null }; }
      if (fn === 'admin_delete_notice') { const i = db.platform_notices.findIndex(x => x.id === a.p_notice_id); const [x] = db.platform_notices.splice(i, 1); log('Annonce retirée', x.title); return { data:null, error:null }; }
      if (fn === 'admin_set_company_status') { const c = extraCompanies.find(x => x.id === a.p_company_id); if (c) { c.status = a.p_status; log(a.p_status === 'suspended' ? 'Entreprise suspendue' : 'Entreprise réactivée', c.name); } return { data:null, error:null }; }
      if (fn === 'reject_company') { const c = extraCompanies.find(x => x.id === a.p_company_id); c.status = 'rejected'; log('Entreprise rejetée', c.name); return { data:null, error:null }; }
      if (fn === 'admin_reset_password') return { data:'Xk7mPq2wRt9Z', error:null };
      if (fn === 'admin_company_detail') return { data:{ company: db.companies[0],
        members: db.profiles.filter(p => p.company_id === C).map(p => ({ ...p, phone: p.id === 'u-admin' ? '06 12 34 56 78' : null, last_seen_at: ts(0, 8), last_sign_in_at: ts(0, 7) })),
        projects: db.projects, counts:{ todos_open:7, todos_done:1, materials:7, tools:6, messages:3, notes:3, invitations:0 } }, error:null };
      if (fn === 'admin_overview') return { data: adminOverview(), error:null };
      if (fn === 'approve_company') { const c = extraCompanies.find(c => c.id === a.p_company_id); c.status = 'active'; log('Entreprise approuvée', c.name); return { data:null, error:null }; } if (fn==='set_todo_done') { const t=db.todos.find(x=>x.id===a.p_todo_id); t.done=a.p_done; t.done_by=a.p_done?uid:null; t.done_at=a.p_done?new Date().toISOString():null; } return { data:null, error:null }; },
  };
}
