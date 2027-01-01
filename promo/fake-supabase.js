// Faux client Supabase en memoire : donnees de DEMONSTRATION pour les captures
// de la video promo. Aucune donnee reelle, aucun appel reseau.
const ROLE = localStorage.getItem('fake.role') || 'admin';
const uid = { admin:'u-admin', chef:'u-chef', ouvrier:'u-ouv' }[ROLE];
const C = 'c-1';
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const ts  = (n, h = 8) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, 15, 0, 0); return d.toISOString(); };
const db = {
  profiles: [
    { id:'u-admin', email:'julien@dupont-platrerie.fr', first_name:'Julien', last_name:'Dupont', role:'admin', status:'active', company_id:C, created_at:ts(-90) },
    { id:'u-chef',  email:'claire@dupont-platrerie.fr', first_name:'Claire', last_name:'Morel', role:'chef', status:'active', company_id:C, created_at:ts(-80) },
    { id:'u-ouv',   email:'karim@dupont-platrerie.fr',  first_name:'Karim', last_name:'Benali', role:'ouvrier', status:'active', company_id:C, created_at:ts(-70) },
    { id:'u-ouv2',  email:'theo@dupont-platrerie.fr',   first_name:'Théo', last_name:'Garcia', role:'ouvrier', status:'active', company_id:C, created_at:ts(-60) },
  ],
  companies: [{ id:C, name:'Dupont Plâtrerie', trade:'Plaquiste', status:'active', created_at:ts(-90) }],
  projects: [
    { id:'p-1', company_id:C, name:'Rénovation Villa Martin', reference:'DEV-2031', status:'en_cours', priority:'haute', client_name:'M. et Mme Martin', address:'12 rue des Oliviers', zip_code:'30000', city:'Nîmes', budget_ht:42000, start_date:day(-12), end_date:day(20), created_at:ts(-20), updated_at:ts(0) },
    { id:'p-2', company_id:C, name:'Bureaux Agence Sud', reference:'DEV-2034', status:'en_cours', priority:'normale', client_name:'Agence Sud Immobilier', address:'4 avenue Carnot', zip_code:'30100', city:'Alès', budget_ht:18500, start_date:day(-3), end_date:day(12), created_at:ts(-15), updated_at:ts(-1) },
    { id:'p-3', company_id:C, name:'Extension maison Leroy', reference:'DEV-2040', status:'planifie', priority:'normale', client_name:'Mme Leroy', address:'8 chemin du Mas', zip_code:'30900', city:'Nîmes', budget_ht:27300, start_date:day(18), end_date:day(45), created_at:ts(-8), updated_at:ts(-2) },
    { id:'p-4', company_id:C, name:'Cabinet médical Pasteur', reference:'DEV-2042', status:'devis', priority:'urgente', client_name:'Dr Fabre', address:'21 bd Pasteur', zip_code:'34000', city:'Montpellier', budget_ht:35800, created_at:ts(-4), updated_at:ts(-3) },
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
    { id:'n-1', company_id:C, project_id:'p-1', content:'Placo posé dans le salon et le couloir. Reste les bandes demain matin.', author_id:'u-ouv', created_at:ts(0, 16) },
    { id:'n-2', company_id:C, project_id:'p-1', content:'La cliente souhaite une niche en plus dans la salle de bain. Devis complémentaire à prévoir.', author_id:'u-chef', created_at:ts(-1, 11) },
    { id:'n-3', company_id:C, project_id:'p-1', content:'Livraison des montants reçue, tout est conforme.', author_id:'u-ouv2', created_at:ts(-3, 9) },
  ],
  invitations: [],
};
db.projects_safe = db.projects;
let n = 100;
class Q {
  constructor(t){ this.t=t; this.op='select'; this.filters=[]; this.payload=null; this.one=false; }
  select(){ return this; } order(){ return this; } single(){ this.one=true; return this; }
  eq(k,v){ this.filters.push(r => r[k]===v); return this; }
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
    if (this.op==='insert') { const row={ id:'x-'+(n++), created_at:new Date().toISOString(), author_id:uid, created_by:uid, ...this.payload }; tbl.push(row); return { data:row, error:null }; }
    if (this.op==='update') { tbl.filter(match).forEach(r => Object.assign(r, this.payload)); return { data:null, error:null }; }
    if (this.op==='delete') { for (let i=tbl.length-1;i>=0;i--) if (match(tbl[i])) tbl.splice(i,1); return { data:null, error:null }; }
    let rows = tbl.filter(match).map(r => ({...r}));
    if (this.t==='projects_safe') rows.forEach(r => { delete r.budget_ht; delete r.budget_ttc; });
    return { data: this.one ? (rows[0]||null) : rows, error:null };
  }
}
export function createClient(){
  return {
    auth: { getSession: async () => ({ data:{ session:{ user:{ id:uid } } }, error:null }), onAuthStateChange(){}, signOut: async () => ({}) },
    from: t => new Q(t),
    rpc: async (fn, a) => { if (fn==='set_todo_done') { const t=db.todos.find(x=>x.id===a.p_todo_id); t.done=a.p_done; t.done_by=a.p_done?uid:null; t.done_at=a.p_done?new Date().toISOString():null; } return { data:null, error:null }; },
  };
}
