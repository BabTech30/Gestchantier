// Faux client Supabase en memoire : donnees de DEMONSTRATION pour les captures
// de la video promo. Aucune donnee reelle, aucun appel reseau.
const ROLE = localStorage.getItem('fake.role') || 'admin';
const uid = { admin:'u-admin', chef:'u-chef', ouvrier:'u-ouv', super:'u-super' }[ROLE];
const C = 'c-1';
const RECEIPT_KINDS = ['carburant', 'repas', 'perso', 'achat', 'entretien', 'administratif'], files = new Map();
const TICKET = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCABaADwDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD0qiisP+1PEH/Qtf8Ak9H/AIUgNyisP+1PEH/Qtf8Ak9H/AIUf2p4g/wCha/8AJ6P/AAosBuUVh/2p4g/6Fr/yej/wo/tTxB/0LX/k9H/hRYDcorN0681S4uGS/wBI+xxhciT7SsmTkcYH48+1aVIArD/4SX/qB63/AOAn/wBetysP/hMPD/8Az/8A/kGT/wCJpoA/4SX/AKget/8AgJ/9ej/hJf8AqB63/wCAn/16P+Ew8P8A/P8A/wDkGT/4mj/hMPD/APz/AP8A5Bk/+JoAP+El/wCoHrf/AICf/Xo/4SX/AKget/8AgJ/9ej/hMPD/APz/AP8A5Bk/+Jo/4TDw/wD8/wD/AOQZP/iaALWnav8Ab7hov7N1G2wu7fcwbFPIGAc9ef0NaVZuna9peqXDQWF15sirvK+Wy8ZAzyB6itKgAqj/AG1pP/QUsv8AwIT/ABq9VH+xdJ/6Bdl/4Dp/hQAf21pP/QUsv/AhP8aP7a0n/oKWX/gQn+NH9i6T/wBAuy/8B0/wo/sXSf8AoF2X/gOn+FGgB/bWk/8AQUsv/AhP8aP7a0n/AKCll/4EJ/jR/Yuk/wDQLsv/AAHT/Cj+xdJ/6Bdl/wCA6f4UaAS22oWN3IY7W9t53A3FY5VYgeuAas1WttPsbSQyWtlbwORtLRxKpI9MgVZpAFYf/CH+H/8Anw/8jSf/ABVblYf/AAjX/Uc1v/wL/wDrU0Af8If4f/58P/I0n/xVH/CH+H/+fD/yNJ/8VR/wjX/Uc1v/AMC//rUf8I1/1HNb/wDAv/61AB/wh/h//nw/8jSf/FUf8If4f/58P/I0n/xVH/CNf9RzW/8AwL/+tR/wjX/Uc1v/AMC//rUAWtO0HS9LuGnsLXypGXYW8xm4yDjkn0FaVZunaR9guGl/tLUbnK7dlzPvUcg5Ax14/U1pUAFYf9l+IP8AoZf/ACRj/wAa3Kw/+Kt/6gn/AJFoQB/ZfiD/AKGX/wAkY/8AGj+y/EH/AEMv/kjH/jR/xVv/AFBP/ItH/FW/9QT/AMi0AH9l+IP+hl/8kY/8aP7L8Qf9DL/5Ix/40f8AFW/9QT/yLR/xVv8A1BP/ACLQBa06z1S3uGe/1f7ZGVwI/syx4ORzkfjx71pVm6d/bn2hv7V/s7ydvy/Zt+7dkdd3GMZ/StKgAooopAFFFFABRRRQAUUUUAf/2Q==';   // une petite photo de ticket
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
// Reglages pour simuler le village (tests et captures) :
//   fake.trade     = metier de l'entreprise, texte libre (chaine vide = non renseigne)
//   fake.delivered = nombre de chantiers livres (un sur trois est archive, pour verifier qu'ils comptent toujours)
//   fake.dname     = nom du dernier chantier livre
{ const TR = localStorage.getItem('fake.trade'), ND = localStorage.getItem('fake.delivered'), DN = localStorage.getItem('fake.dname');
  if (TR !== null) db.companies[0].trade = TR || null;
  if (ND !== null) {
    const names = ['Appartement Perrin', 'Maison Girard', 'Cabinet dentaire Rey', 'Boulangerie du Pont', 'Réhabilitation complète de la résidence des Mûriers, bâtiment B', 'Villa Costa', 'École Jean-Moulin', 'Loft Rivière',
      'Pharmacie des Arènes', 'Mas des Cigales', 'Studio Blanc', 'Surélévation et aménagement des combles de la maison Dupuis-Lefèvre', 'Garage Fontaine', 'Hôtel du Parc', 'Maison Nguyen', 'Salon Élégance'];
    const cities = ['Nîmes', 'Alès', 'Uzès', 'Montpellier'];
    for (let i = db.projects.length - 1; i >= 0; i--) if (['termine', 'archive'].includes(db.projects[i].status)) db.projects.splice(i, 1);
    for (let i = 0; i < Number(ND); i++) db.projects.push({ id:'pl-' + (i + 1), company_id:C, name: names[i % names.length] + (i >= names.length ? ' ' + (Math.floor(i / names.length) + 1) : ''), reference:'DEV-' + (1990 - i),
      status: i % 3 === 2 ? 'archive' : 'termine', priority:'normale', client_name:'Client ' + (i + 1), city: cities[i % cities.length], budget_ht: 8000 + i * 650,
      start_date: day(-45 - i * 21), end_date: day(-12 - i * 21), created_at: ts(-60 - i * 21), updated_at: ts(-10 - i * 21) });
  }
  if (DN !== null) { const last = db.projects.filter(p => ['termine', 'archive'].includes(p.status)).sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0]; if (last) last.name = DN; } }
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
db.project_steps = []; db.project_progress = [];
let n = 100;
// ---------- Avancement : memes regles que sql/024 ----------
const near = x => Math.round(x * 1000) / 1000, tasksFloor = id => { const ts2 = db.todos.filter(t => t.project_id === id), ev = ts2.flatMap(t => [Date.parse(t.created_at), ...(t.done ? [Math.max(Date.parse(t.created_at), Date.parse(t.done_at))] : [])]);
  return Math.max(0, ...ev.map(at => Math.floor(ts2.filter(t => t.done && Math.max(Date.parse(t.created_at), Date.parse(t.done_at)) <= at).length * 6 / Math.max(6, ts2.filter(t => Date.parse(t.created_at) <= at).length)))); };
const real = v => Math.floor(v * 6 / 100 + 5e-4);
function refreshProgress(id, lower = false) {
  const all = db.project_steps.filter(s => s.project_id === id), parts = all.filter(s => !s.whole), use = parts.length ? parts : all, old = db.project_progress.find(x => x.project_id === id);
  if (!use.length) { if (old) db.project_progress.splice(db.project_progress.indexOf(old), 1); return; }
  const v = near(use.reduce((a, s) => a + s.weight * s.percent, 0) / use.reduce((a, s) => a + s.weight, 0)), r = real(v), now = new Date().toISOString();
  if (!old) return void db.project_progress.push({ project_id:id, company_id:C, percent:v, floor:Math.max(r, tasksFloor(id)), kept_at:v, updated_at:now });
  const kept = old.kept_at ?? old.percent;
  Object.assign(old, r >= old.floor ? { floor:r, kept_at:v } : lower && v < kept ? { floor:Math.max(r, old.floor - (real(kept) - r)), kept_at:v } : { kept_at:Math.min(kept, v) }, { percent:v, updated_at:now });
}
function stepsGone(rows) { rows.forEach(s => { db.todos.forEach(t => { if (t.step_id === s.id) t.step_id = null; if (t.pushed_step === s.id) t.pushed_step = null; }); refreshProgress(s.project_id);
  if (!s.whole && !db.project_steps.some(x => x.project_id === s.project_id && !x.whole)) { const g = db.project_progress.find(x => x.project_id === s.project_id); if (g) { g.floor = real(g.percent); g.kept_at = g.percent; } } }); }
function tick(t, done) {
  const from = done ? t.project_id : db.project_steps.find(x => x.id === t.pushed_step)?.project_id || t.project_id;
  if (t.done === done || !from) return;
  const here = db.project_steps.filter(s => s.project_id === from);
  if (done) { const s = here.find(x => x.id === t.step_id) || (!t.step_id && !here.some(x => !x.whole) && here[0]); if (s && t.pushed_step === s.id) return; if (t.pushed_step) { t.pushed = 0; t.pushed_step = null; } if (!s || s.percent >= 90) return;
    const mates = db.todos.filter(x => x.project_id === t.project_id && x !== t && (s.whole || x.step_id === s.id)), left = mates.filter(x => !x.done).length, before = s.percent;
    s.percent = near(before + (90 - before) / Math.max(left + 1, (s.whole ? 6 : 3) - (mates.length - left))); t.pushed = near(s.percent - before); t.pushed_step = s.id; refreshProgress(t.project_id);
  } else { const s = here.find(x => x.id === t.pushed_step); if (s && t.pushed > 0 && (!s.set_at || t.done_at >= s.set_at)) { s.percent = near(Math.max(0, s.percent - t.pushed)); t.pushed_step = null; refreshProgress(from, true); } if (t.pushed) t.pushed = 0; }
}
function progressRpc(fn, a) {
  const no = message => ({ data:null, error:{ message } }), p = db.projects.find(x => x.id === (a.p_project || db.project_steps.find(s => s.id === a.p_step)?.project_id));
  if (!['admin', 'chef'].includes(ROLE) || !p) return no('Non autorisé');
  if (!['planifie', 'en_cours'].includes(p.status)) return no("Ce chantier n'est pas en cours.");
  const here = db.project_steps.filter(s => s.project_id === p.id), now = new Date().toISOString();
  if (fn === 'add_steps') { const list = a.p_steps, names = [...here.filter(s => !s.whole).map(s => s.name), ...list.map(x => x.name.trim())].map(x => x.toLowerCase());
    if (!list.length || names.length > 12) return no('12 travaux au plus par chantier.'); if (new Set(names).size < names.length) return no('duplicate key value violates unique constraint');
    const rows = list.map((x, i) => ({ id:'st-' + (n++), company_id:C, project_id:p.id, name:x.name.trim(), whole:false, weight:x.weight || 2, percent:x.percent || 0, position:here.length + i + 1, set_at:now, set_by:uid, created_at:now, updated_at:now }));
    db.project_steps.push(...rows); refreshProgress(p.id); return { data: rows.map(r => r.id), error:null }; }
  const g = () => db.project_progress.find(x => x.project_id === p.id), out = more => { if (a.p_keep != null && g()) { g().floor = Math.max(real(g().percent), Math.min(6, a.p_keep)); g().kept_at = g().percent; } return { data:{ ...more, total:g()?.percent ?? null, floor:g()?.floor ?? null }, error:null }; };
  if (fn === 'set_step_weight') { const x = here.find(y => y.id === a.p_step); if (x.weight !== a.p_seen) return { data:{ moved:true }, error:null }; x.weight = a.p_weight; refreshProgress(p.id); return out({ step:x.id }); }
  if (fn === 'drop_steps') { const gone = here.filter(x => a.p_steps.includes(x.id) && !x.whole); gone.forEach(x => db.project_steps.splice(db.project_steps.indexOf(x), 1)); stepsGone(gone); return out({ gone:gone.length }); }
  const s = a.p_step ? here.find(x => x.id === a.p_step) : here.find(x => x.whole);
  if (a.p_step && !s) return no("Cette partie n'existe plus."); if (Math.abs((s ? s.percent : -1) - (a.p_seen ?? -1)) > .01) return { data:{ moved:true }, error:null };
  let id = s?.id ?? null; const was_at = s?.set_at ?? null;
  if (!s && a.p_percent != null && here.length) return no('Ce chantier est réglé partie par partie.');
  if (a.p_percent == null) { if (s) { db.project_steps.splice(db.project_steps.indexOf(s), 1); refreshProgress(p.id); } }
  else if (!s) { id = 'st-' + (n++); db.project_steps.push({ id, company_id:C, project_id:p.id, name:'Tout le chantier', whole:true, weight:2, position:0, percent:a.p_percent, set_at:now, set_by:uid, created_at:now, updated_at:now }); refreshProgress(p.id); g().floor = real(g().percent); g().kept_at = g().percent; }
  else { const low = a.p_percent < s.percent; Object.assign(s, { percent:a.p_percent, set_at:a.p_at || now, set_by:uid }); db.todos.forEach(t => { if (t.pushed_step === s.id && !t.done) t.pushed_step = null; }); refreshProgress(p.id, low); }
  return out({ step:id, percent:a.p_percent, was_at });
}
// ---------- Passages : memes regles que sql/025 ----------
// fake.passages = 1 : un compagnon sur deux chantiers le meme jour, et des passages d'intervenants
db.passages = []; db.company_pulse = [{ company_id:C, n:1 }];
let rev = 10; const sends = new Map(), daysOf = id => db.assignments.filter(a => a.passage_id === id).sort((a, b) => a.day.localeCompare(b.day)), least = (a, b) => [a, b].filter(Boolean).sort()[0] || null, lastOf = id => daysOf(id).at(-1)?.day || null;
const pulse = () => { db.company_pulse[0].n++; }, manages = () => ['admin', 'chef'].includes(ROLE);
window.__pulse = pulse;
// Les lignes a plat des tests et de la demo : regroupees par personne et par chantier, comme la reprise des donnees existantes
function adopt() { [...db.assignments].sort((a, b) => a.day.localeCompare(b.day)).filter(a => !a.passage_id).forEach(a => { a.slot ||= 'jour';
  let p = db.passages.find(x => x.user_id === a.user_id && x.project_id === a.project_id && daysOf(x.id).some(y => Math.abs(Date.parse(y.day) - Date.parse(a.day)) <= 4 * 864e5));
  if (!p) db.passages.push(p = { id:'pa-' + (n++), company_id:C, project_id:a.project_id, user_id:a.user_id, contractor_id:null, line_id:null, state:'prevu', rev:rev++, created_at:a.created_at || ts(-1), created_by:a.created_by || 'u-admin' });
  a.passage_id = p.id; a.contractor_id = null; }); }
function follow(t, was) {
  if (was?.passage_id && t.passage_id === was.passage_id && (t.project_id !== was.project_id || t.assigned_to !== was.assigned_to)) t.passage_id = null;
  if (!t.passage_id) { if (was?.passage_id) { if (t.assigned_to === was.assigned_to && !t.done) t.assigned_to = null; if (t.due_date === was.due_date) t.due_date = was.own_due || null; } t.own_due = null; return; }
  const p = db.passages.find(x => x.id === t.passage_id); t.own_due = was?.passage_id ? was.own_due : t.due_date || null; t.assigned_to = p.user_id; if (!t.done) t.due_date = least(t.own_due, lastOf(p.id)); }
function putTodo(t, patch) { const was = { ...t }; Object.assign(t, { updated_at:new Date().toISOString() }, patch); follow(t, was);
  const p = t.passage_id && t.done !== was.done && db.passages.find(x => x.id === t.passage_id); if (!p?.contractor_id) return;
  if (!db.todos.some(x => x.passage_id === p.id && !x.done)) { if (p.state === 'prevu') Object.assign(p, { state: manages() ? 'verifie' : 'fini', undo:null }); }
  else if (!t.done && p.state !== 'prevu') { Object.assign(p, { state:'prevu', undo:null, rev:rev++ }); const l = db.project_contractors.find(x => x.id === p.line_id); if (l?.status === 'termine') l.status = 'en_cours'; } }
const dropPassage = p => { db.todos.filter(t => t.passage_id === p.id).forEach(t => putTodo(t, { passage_id:null })); db.assignments = db.assignments.filter(a => a.passage_id !== p.id); db.passages.splice(db.passages.indexOf(p), 1); };
// Supprimer un chantier, un intervenant ou sa ligne emporte ses passages
const cascade = (table, rows) => { const key = { projects:'project_id', contractors:'contractor_id', project_contractors:'line_id' }[table]; if (!key) return;
  rows.forEach(r => { db.passages.filter(p => p[key] === r.id).forEach(dropPassage); if (table === 'contractors') db.project_contractors = db.project_contractors.filter(l => l.contractor_id !== r.id); if (table === 'projects') db.todos = db.todos.filter(t => t.project_id !== r.id); }); };
const KEPT = ['passages', 'assignments', 'todos', 'project_steps', 'project_progress', 'project_contractors'], bad = message => ({ data:null, error:{ message } });
function planning(a) { adopt(); const openP = p => !['termine', 'archive'].includes(db.projects.find(x => x.id === p.project_id)?.status);
  return { data: db.passages.filter(p => { const d = daysOf(p.id), b = lastOf(p.id), left = db.todos.some(t => t.passage_id === p.id && !t.done);
    if (a.p_project) return p.project_id === a.p_project; if (a.p_who) return [p.user_id, p.contractor_id].includes(a.p_who);
    return d.some(x => x.day >= a.p_from && x.day <= a.p_to) || (openP(p) && (!b ? (p.contractor_id ? p.state !== 'verifie' : left) : !!p.contractor_id && (p.state === 'fini' || (p.state === 'prevu' && b < a.p_to)))); })
    .map(p => { const c = db.contractors.find(x => x.id === p.contractor_id); return { id:p.id, rev:p.rev, project_id:p.project_id, user_id:p.user_id, contractor_id:p.contractor_id, state:p.state, created_at:p.created_at, created_by:p.created_by, name:c?.name || null, trade:c?.trade || null, line_id: manages() ? p.line_id : null,
      days: daysOf(p.id).map(x => ({ d:x.day, s:x.slot, at:x.created_at, by:x.created_by })) }; }), error:null }; }
function writePassages({ p_key, p_items }) {
  if (!manages()) return bad('Réservé au patron et aux chefs.'); if (!p_key || !p_items.length) return bad('Demande invalide'); adopt();
  if (sends.has(p_key)) return { data:{ ...sends.get(p_key).answer, again:true }, error:null };
  const ids = p_items.map(x => x.id), get = id => db.passages.find(p => p.id === id), now = new Date().toISOString(), same = (d, a) => d.d === a.day && (d.s || 'jour') === a.slot;
  let moved = p_items.filter(x => (get(x.id)?.rev ?? null) !== (x.seen ?? null)).map(x => x.id);
  if (!moved.length) moved = p_items.flatMap(x => (x.take || []).map(id => db.todos.find(t => t.id === id)?.passage_id).filter(o => o && !ids.includes(o)));
  if (moved.length) return { data:{ moved }, error:null };
  const before = Object.fromEntries(p_items.map(x => get(x.id)).filter(p => p?.contractor_id).map(p => [p.id, daysOf(p.id).length])), kept = Object.fromEntries(p_items.map(x => get(x.id)).filter(p => p?.contractor_id).map(p => [p.id, p.line_id])), saved = JSON.stringify(KEPT.map(k => db[k])), back = () => { JSON.parse(saved).forEach((rows, i) => { db[KEPT[i]].length = 0; db[KEPT[i]].push(...rows); }); }, steps = [], lines = [];
  const stop = m => { back(); return bad(m); };
  for (const x of p_items) { let p = get(x.id);
    for (const t of x.free || []) { const o = db.todos.find(y => y.id === t.id && y.passage_id === x.id); if (o) { putTodo(o, { passage_id:null }); if (t.assigned_to && !o.done) o.assigned_to = t.assigned_to; } }
    (x.drop || []).forEach(t => { const i = db.todos.findIndex(y => y.id === t.id && y.passage_id === x.id && !y.done && !(y.updated_at > t.at)); if (i >= 0) db.todos.splice(i, 1); });
    (x.unstep || []).forEach(id => { const s = db.project_steps.find(y => y.id === id && !y.percent); if (s && !db.todos.some(t => t.step_id === id)) { db.project_steps.splice(db.project_steps.indexOf(s), 1); stepsGone([s]); } });
    if (x.gone) { if (p) { const line = p.line_id; dropPassage(p); if (x.unline && !db.passages.some(q => q.line_id === line)) { const i = db.project_contractors.findIndex(l => l.id === line && l.price_ht == null && !l.notes); if (i >= 0) db.project_contractors.splice(i, 1); } } continue; }
    if (x.contractor_id && !myPlan().plan.contractors) { let max = Math.max(before[x.id] ?? -1, ...[...sends.values()].map(s => s.days[x.id] ?? -1)); if (max < 0 && !x.days.length && p_items.some(y => { const q = get(y.id); return q?.contractor_id === x.contractor_id && q.project_id === x.project_id; })) max = 0; if (max < 0 || x.days.length > max) return stop('Les intervenants font partie des offres Pro et Équipe. Regarde « Mon offre ».'); }
    if (!p) { const pr = db.projects.find(y => y.id === x.project_id); if (!pr) return stop("Ce chantier n'existe plus."); let line = null;
      if (x.contractor_id) { const c = db.contractors.find(y => y.id === x.contractor_id); if (!c) return stop("Cet intervenant n'est plus dans ton carnet."); const old = [...sends.values()].reverse().map(z => z.lines?.[x.id]).find(Boolean); line = db.project_contractors.find(l => l.id === old && l.contractor_id === c.id && l.project_id === pr.id) || db.project_contractors.filter(l => l.contractor_id === c.id && l.project_id === pr.id && l.status !== 'paye').at(-1);
        if (!line) { db.project_contractors.push(line = { id:'pc-' + (n++), company_id:C, project_id:pr.id, contractor_id:c.id, role:c.trade, price_ht:null, status:'prevu', notes:null, created_at:now }); lines.push(x.id); } }
      db.passages.push(p = { id:x.id, company_id:C, project_id:pr.id, user_id:x.user_id || null, contractor_id:x.contractor_id || null, line_id:line?.id || null, state:'prevu', created_at:now, created_by:uid }); }
    else { const keep = db.assignments.filter(a => a.passage_id !== p.id || x.days.some(d => same(d, a))); db.assignments.length = 0; db.assignments.push(...keep); }
    Object.assign(p, { rev:rev++, undo:null }); }
  const busy = p_items.filter(x => !x.gone && get(x.id).user_id).flatMap(x => x.days.flatMap(d => db.assignments.filter(a => a.user_id === get(x.id).user_id && a.day === d.d && a.passage_id !== x.id && (a.slot === 'jour' || (d.s || 'jour') === 'jour' || a.slot === d.s))
    .map(a => ({ user_id:a.user_id, day:a.day, slot:a.slot, passage_id:a.passage_id, project_id:a.project_id, for:x.id }))));
  if (busy.length) { back(); return { data:{ busy }, error:null }; }
  for (const x of p_items) { if (x.gone) continue; const p = get(x.id), pr = db.projects.find(y => y.id === p.project_id), more = x.days.filter(d => !daysOf(p.id).some(a => a.day === d.d));
    if (['termine', 'archive'].includes(pr.status) && more.some(d => d.d >= day(0))) return stop('Ce chantier est terminé.');
    more.forEach(d => db.assignments.push({ id:'as-' + (n++), company_id:C, project_id:p.project_id, user_id:p.user_id, contractor_id:p.contractor_id, passage_id:p.id, day:d.d, slot:d.s || 'jour', created_at:now, created_by:uid }));
    db.todos.filter(t => (x.take || []).includes(t.id) && t.project_id === p.project_id).forEach(t => putTodo(t, { passage_id:p.id }));
    (x.add || []).forEach(t => { const parts = db.project_steps.filter(s => s.project_id === p.project_id && !s.whole); let s = parts.find(y => y.id === t.step_id) || parts.find(y => t.step_name && y.name.toLowerCase() === t.step_name.toLowerCase());
      if (!s && t.step_name && parts.length && parts.length < 12) { const id = progressRpc('add_steps', { p_project:p.project_id, p_steps:[{ name:t.step_name, weight:2 }] }).data[0]; steps.push(id); s = { id }; }
      const row = { id:t.id, company_id:C, project_id:p.project_id, title:t.title, details:null, category:'Chantier', priority:'normale', step_id:s?.id || null, passage_id:p.id, assigned_to:null, due_date:null, done:false, done_at:null, done_by:null, created_by:uid, created_at:now, updated_at:now }; follow(row, null); db.todos.push(row); });
    db.todos.filter(t => t.passage_id === p.id && !t.done).forEach(t => { t.due_date = least(t.own_due, lastOf(p.id)); });
    if (p.contractor_id) { if (db.todos.some(t => t.passage_id === p.id && !t.done)) { p.state = 'prevu'; const l = db.project_contractors.find(y => y.id === p.line_id); if (l.status === 'termine') l.status = 'en_cours'; } else if (x.state) p.state = x.state; } }
  const answer = { ok:true, at:new Date().toISOString(), items: ids.map(get).filter(Boolean).map(p => ({ id:p.id, rev:p.rev, state:p.state })), steps, lines };
  sends.set(p_key, { answer, days:before, lines:kept }); pulse(); return { data:answer, error:null }; }
function reviewPassage({ p_key, p_id, p_seen, p_action, p_open = null, p_last = false }) {
  if (!manages()) return bad('Réservé au patron et aux chefs.'); if (sends.has(p_key)) return { data:{ ...sends.get(p_key).answer, again:true }, error:null };
  const p = db.passages.find(x => x.id === p_id && x.contractor_id); if (!p || p.rev !== p_seen) return { data:{ moved:true }, error:null };
  const l = db.project_contractors.find(x => x.id === p.line_id), mine = db.todos.filter(t => t.passage_id === p.id), now = new Date().toISOString(), others = () => db.passages.filter(o => o.line_id === l.id && o.state !== 'verifie' && o !== p).length; let u = { action:p_action, state:p.state, line:l.status, steps:[] }, done = true; p_last &&= !others();
  const put = (t, v) => { const q = p.contractor_id; p.contractor_id = null; tick(t, v); putTodo(t, { done:v, done_at:v ? now : null, done_by:v ? uid : null }); p.contractor_id = q; };
  if (p_action === 'ok' && (p.state !== 'verifie' || (p_last && ['prevu', 'en_cours'].includes(l.status)))) {
    if (p.state === 'verifie' && p.undo?.action === 'ok') u = p.undo; else u.tasks = mine.filter(t => !t.done).map(t => t.id);
    mine.filter(t => !t.done).forEach(t => put(t, true)); p.state = 'verifie';
    if (p_last) { l.status = 'termine'; db.project_steps.filter(s => s.percent < 100 && mine.some(t => t.step_id === s.id) && !db.todos.some(t => t.step_id === s.id && !t.done)).forEach(s => { u.steps.push({ id:s.id, percent:s.percent }); s.percent = 100; refreshProgress(p.project_id); }); } else if (l.status === 'prevu') l.status = 'en_cours';
    p.undo = u; }
  else if (p_action === 'reprendre' && mine.some(t => t.done && (!p_open || p_open.includes(t.id)))) { const list = mine.filter(t => t.done && (!p_open || p_open.includes(t.id))); u.tasks = list.map(t => t.id); list.forEach(t => put(t, false)); p.state = 'prevu'; if (l.status === 'termine') l.status = 'en_cours'; p.undo = u; }
  else if (p_action === 'annuler' && p.undo) { u = p.undo; u.steps.forEach(x => { const s = db.project_steps.find(y => y.id === x.id); if (s) { s.percent = x.percent; refreshProgress(p.project_id, true); } }); mine.filter(t => u.tasks.includes(t.id)).forEach(t => put(t, u.action !== 'ok')); l.status = u.line; p.state = u.state; p.undo = null; }
  else done = false;
  if (done) { p.rev = rev++; pulse(); } const answer = { ok:done, rev:p.rev, state:p.state, line:l.status, others:others() }; sends.set(p_key, { answer, days:{} }); return { data:answer, error:null }; }
const offline = { data:null, error:{ message:'TypeError: Failed to fetch' } };
// __fail(nom, arguments) : 'avant', 'apres', 'tout' ou 'pend' (jamais de reponse) pour une demande precise
const netFault = async (write, run, name, args) => { (window.__calls ||= []).push(name); await window.__before?.(name);
  const own = window.__fail?.(name, args), m = own || window.__net; if (own === 'pend') return new Promise(() => {}); if (m === 'tout' || (own && m === 'avant') || (write && m === 'avant')) return offline;
  const r = await run(); return write && m === 'apres' ? offline : r; };
window.__db = db;
class Q {
  constructor(t){ this.t=t; this.op='select'; this.filters=[]; this.payload=null; this.one=false; }
  select(){ this.back=true; return this; } order(){ return this; } limit(n){ this.max=n; return this; } range(a,b){ this.from=a; this.max=b-a+1; return this; } single(){ this.one=true; return this; }
  eq(k,v){ this.filters.push(r => r[k]===v); return this; }
  in(k,v){ this.filters.push(r => v.includes(r[k])); return this; }
  gt(k,v){ this.filters.push(r => r[k]>v); return this; } gte(k,v){ this.filters.push(r => r[k]>=v); return this; } lte(k,v){ this.filters.push(r => r[k]<=v); return this; }
  upsert(p,o={}){ this.op='upsert'; this.payload=p; this.opt=o; return this; }
  is(k,v){ this.filters.push(r => (r[k]??null)===v); return this; }
  not(k,op,v){ this.filters.push(r => (r[k]??null)!==v); return this; }
  maybeSingle(){ this.one=true; return this; }
  insert(p){ this.op='insert'; this.payload=p; return this; }
  update(p){ this.op='update'; this.payload=p; return this; }
  delete(){ this.op='delete'; return this; }
  // Pannes simulees par les tests : window.__net = 'avant' (rien ne part), 'apres' (ecrit, mais la reponse se perd), 'tout' ; window.__ko = [tables illisibles]
  then(res, rej){ return netFault(this.op !== 'select', () => this.run(), this.t + ':' + this.op).then(res, rej); }
  run(){
    const tbl = db[this.t] || (db[this.t]=[]); if (this.op !== 'select') pulse(); else if (this.t === 'assignments') adopt();
    if (this.op === 'select' && (window.__ko || []).includes(this.t)) return offline;
    // Comme la vraie base : un compagnon ne change ni les taches, ni le materiel, ni les outils, ni le planning
    if (this.op !== 'select' && ['project_steps','project_progress','assignments','passages','company_pulse'].includes(this.t)) return { data:null, error:{ code:'42501', message:'permission denied for table ' + this.t } };   // tout passe par les fonctions
    if (this.op !== 'select' && ['todos','materials','tools'].includes(this.t) && !['admin','chef'].includes(ROLE)) { window.__refus = (window.__refus||0)+1;
      return ['insert','upsert'].includes(this.op) ? { data:null, error:{ code:'42501', message:'new row violates row-level security policy' } } : { data:[], error:null }; }
    const out = rows => ({ data: this.back ? (this.one ? rows[0] || null : rows.map(r => ({ ...r }))) : null, error:null });
    // Comme la vraie base : un compagnon ne lit ni le carnet d'intervenants ni les prix (et on note toute tentative)
    if (['contractors','project_contractors'].includes(this.t) && !['admin','chef'].includes(ROLE)) { window.__refus = (window.__refus||0)+1; return { data: this.op==='select' ? [] : null, error: this.op==='select' ? null : { message:'refusé' } }; }
    const match = r => this.filters.every(f => f(r));
    // Comme la vraie base : les justificatifs ne sont qu'au patron ; type connu, photo rangee chez l'entreprise, jamais deux fois la meme
    if (this.t === 'receipts') { const rows = [].concat(this.payload || []);
      if (ROLE !== 'admin') { window.__refus = (window.__refus||0)+1; return ['insert','upsert'].includes(this.op) ? { data:null, error:{ code:'42501', message:'new row violates row-level security policy for table "receipts"' } } : { data: this.op === 'select' ? [] : null, error:null }; }
      if (this.op !== 'select' && this.op !== 'delete' && rows.some(p => ('kind' in p && !RECEIPT_KINDS.includes(p.kind)) || (p.amount != null && !(p.amount >= 0 && p.amount < 1e6)) || String(p.note || '').length > 500 || ('day' in p && !/^\d{4}-\d\d-\d\d$/.test(p.day))))
        return { data:null, error:{ code:'23514', message:'new row for relation "receipts" violates check constraint' } };
      if (this.op === 'insert' && rows.some(p => !String(p.photo_path || '').startsWith(C + '/'))) return { data:null, error:{ code:'23514', message:'new row for relation "receipts" violates check constraint "receipts_photo_in_company"' } };
      if (this.op === 'insert' && rows.some(p => tbl.some(r => r.id === p.id || r.photo_path === p.photo_path))) return { data:null, error:{ code:'23505', message:'duplicate key value violates unique constraint "receipts_pkey"' } }; }
    const pl = myPlan()?.plan, act = r => ['planifie', 'en_cours'].includes(r.status);
    if (pl && !pl.contractors && this.op === 'insert' && ['contractors', 'project_contractors'].includes(this.t)) return { data:null, error:{ message:'new row violates row-level security policy' } };
    if (pl && pl.max_open_projects != null && this.t === 'projects' && ['insert', 'update'].includes(this.op) && act(this.payload)) {
      const targets = this.op === 'update' ? tbl.filter(match) : [];
      if ((this.op === 'insert' || targets.some(r => !act(r))) && tbl.filter(r => act(r) && !targets.includes(r)).length >= pl.max_open_projects)
        return { data:null, error:{ message:`L'offre ${pl.name} est limitée à ${pl.max_open_projects} chantiers actifs (planifiés ou en cours). Termine un chantier, ou change d'offre dans « Mon offre ».` } };
    }
    const mk = p => ({ ...(this.t==='todos' ? { done:false, done_at:null, done_by:null } : {}), id:'x-'+(n++), created_at:new Date().toISOString(), updated_at:new Date().toISOString(), author_id:uid, created_by:uid, ...p });
    if (this.op==='upsert') { const keys = (this.opt.onConflict || 'id').split(','), hit = [];
      [].concat(this.payload).forEach(p => { const old = tbl.find(r => keys.every(k => r[k] === p[k]));
        if (old && this.opt.ignoreDuplicates) return; if (old) { Object.assign(old, p); hit.push(old); } else { const r = mk(p); tbl.push(r); hit.push(r); } });
      return out(hit); }
    if (this.op==='insert') { const rows=[].concat(this.payload).map(mk); if (this.t === 'todos') rows.forEach(t => follow(t, null)); tbl.push(...rows); return { data:rows[0], error:null }; }
    if (this.op==='update') { const rows = tbl.filter(match), v = this.payload;
      if (this.t === 'todos' && 'due_date' in v && rows.some(r => r.passage_id && !r.done && !v.done && !('passage_id' in v) && !('project_id' in v && v.project_id !== r.project_id) && !('assigned_to' in v && v.assigned_to !== r.assigned_to) && (v.due_date || null) !== r.due_date)) return bad('Cette tâche suit son passage : change ses jours dans le planning.');
      if (this.t === 'project_contractors' && rows.some(r => ['start_date', 'end_date'].some(k => k in v && (v[k] || null) !== (r[k] || null)))) return bad('Recharge la page : les jours se règlent maintenant dans le planning.');
      rows.forEach(r => this.t === 'todos' ? putTodo(r, this.payload) : Object.assign(r, { updated_at:new Date().toISOString() }, this.payload)); return out(rows); }
    if (this.op==='delete') { const gone = tbl.filter(match); gone.forEach(r => tbl.splice(tbl.indexOf(r), 1)); cascade(this.t, gone); return out(gone); }
    let rows = tbl.filter(match).map(r => ({...r}));
    if (this.t==='projects_safe') rows.forEach(r => { delete r.budget_ht; delete r.budget_ttc; });
    if (this.t==='project_notes') rows.sort((a,b) => b.created_at.localeCompare(a.created_at));
    if (this.max) rows = rows.slice(this.from || 0, (this.from || 0) + this.max);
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
  return { visits, users, companies: [...(window.__signup ? [window.__signup] : []), { id:C, name:'Dupont Plâtrerie', trade:'Plaquiste', status:'active', created_at:ts(-90), members:4, projects:5, last_activity:ts(0, 8), owner_email:'julien@dupont-platrerie.fr', owner_name:'Julien Dupont', owner_phone:'06 12 34 56 78' }, ...extraCompanies] };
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
    .map(x => ({ id:x.id, name:x.name, status:x.status, total: db.todos.filter(t => t.project_id === x.id).length, done: db.todos.filter(t => t.project_id === x.id && t.done).length,
      ...(({ percent = null, floor = null } = {}) => ({ percent, floor }))(db.project_progress.find(g => g.project_id === x.id)) }));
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
  return { role: ROLE === 'super' ? 'super_admin' : ROLE, key: 'BDPn9Fjrp1gH2Clifkv2uFz61xMTw8MDM6CFTJl8Pg9J2s5weeNQ8pznX607i0InPqycpdDPumfg83iFBsgXY-s',
    settings: { morning: x.p_morning ?? true, morning_at: (x.p_morning_at || '07:00') + ':00', evening: x.p_evening ?? manager, evening_at: (x.p_evening_at || '17:30') + ':00',
      weekly: manager && (x.p_weekly ?? ROLE === 'admin'), weekly_at: (x.p_weekly_at || '16:00') + ':00', alerts: manager && (x.p_alerts ?? true) },
    devices: reminders.devices.length, this_device: !!endpoint && reminders.devices.includes(endpoint),
    // le super-admin n'a pas de rappels de chantier : seulement ses alertes d'inscription (sql/027)
    recent: ROLE === 'super' ? adminOverview().companies.filter(c => c.id !== C).slice(0, 5).map(c => ({ kind:'signup', title:'Nouvelle inscription', body:`${c.name}${c.trade ? ` (${c.trade})` : ''} attend ta validation.`, url:'dashboard', created_at:c.created_at, status:'sent' })) : reminders.recent };
}
// ---------- Offres, partenaires, conseils (demo) : meme forme que sql/023 ----------
// fake.plan = gratuit | pro | equipe (par defaut : equipe, tout est ouvert) ; fake.sponsor = 0 : aucun partenaire
const plans = [
  { key:'gratuit', position:1, name:'Gratuit', tagline:'Pour essayer, seul, sur un ou deux chantiers.', price_month:0, max_members:1, max_open_projects:2, max_chefs:0, contractors:false, reminders:false, ads:true, ai:false },
  { key:'pro', position:2, name:'Pro', tagline:"Pour l'artisan et sa petite équipe.", price_month:19, max_members:5, max_open_projects:null, max_chefs:1, contractors:true, reminders:true, ads:false, ai:false },
  { key:'equipe', position:3, name:'Équipe', tagline:"Pour les entreprises avec plusieurs chefs d'équipe.", price_month:39, max_members:15, max_open_projects:null, max_chefs:null, contractors:true, reminders:true, ads:false, ai:true },
];
const PLAN_KEY = localStorage.getItem('fake.plan') || 'equipe';
const offers = { plan: PLAN_KEY, until: localStorage.getItem('fake.until') || null, request: null, mail: false,
  companyPlans: { [C]: { plan: PLAN_KEY, plan_until: null }, 'c-2': { plan:'gratuit', plan_until:null }, 'c-3': { plan:'pro', plan_until:null }, 'c-4': { plan:'pro', plan_until:null }, 'c-5': { plan:'gratuit', plan_until:null } },
  requests: [{ id:'rq-1', company_id:'c-5', company_name:'Maçonnerie Vidal', plan:'pro', current_plan:'gratuit', created_at: ts(0, 8), requester_email:'p.vidal@maconnerie-vidal.example' }],
  sponsors: localStorage.getItem('fake.sponsor') === '0' ? [] : [{ id:'sp-1', name:'Négoce du Sud', title:"-10 % sur le placo jusqu'à fin mars", body:"Sur présentation de l'appli au comptoir.", cta:"Voir l'offre",
    url:'https://example.com/promo', phone:'04 67 00 00 00', trade:null, active:true, starts_on: day(-5), ends_on:null, created_at: ts(-5), views:128, clicks:9, views_30:128, clicks_30:9 }],
  contacts: [{ email:'julien@dupont-platrerie.fr', first_name:'Julien', last_name:'Dupont', role:'admin', company_name:'Dupont Plâtrerie', trade:'Plaquiste', opt_in_at: ts(-12), source:'inscription', token:'11111111-2222-4333-8444-555555555555' },
             { email:'m.roux@toitures-roux.example', first_name:'=Marc', last_name:'Roux', role:'admin', company_name:'Toitures Roux', trade:'Couvreur', opt_in_at: ts(-3), source:'compte', token:'66666666-7777-4888-8999-000000000000' }] };
const planRow = key => plans.find(x => x.key === key);
function myPlan() {
  if (ROLE === 'super') return null;
  const expired = !!offers.until && offers.until < day(0), key = expired ? 'gratuit' : offers.plan;
  return { key, chosen: offers.plan, until: offers.until, expired, plan: { ...planRow(key) }, plans: plans.map(x => ({ ...x })),
    usage: { members: db.profiles.filter(x => x.company_id === C).length, chefs: db.profiles.filter(x => x.company_id === C && x.role === 'chef').length,
             invitations: db.invitations.filter(i => !i.accepted_at).length, open_projects: db.projects.filter(x => ['planifie', 'en_cours'].includes(x.status)).length },
    request: ROLE === 'admin' ? offers.request : null };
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
    // Le coffre « justificatifs » se souvient de ce qu'on y met, n'accepte que le patron et peut tomber en panne (window.__ko = ['storage:lire'], window.__net) ; les photos de chantier restent une image de demonstration
    storage: { from: bucket => { const safe = bucket === 'justificatifs', denied = safe && ROLE !== 'admin', key = path => bucket + '/' + path, down = () => (window.__ko || []).includes('storage:lire');
      const put = async (path, blob) => denied ? { data:null, error:{ statusCode:'403', message:'new row violates row-level security policy' } } : files.has(key(path)) ? { data:null, error:{ statusCode:'409', message:'The resource already exists' } } : (files.set(key(path), blob), (window.__sent ||= []).push(key(path)), { data:{ path }, error:null });
      return { createSignedUrls: async paths => down() ? offline : ({ data: paths.map(path => denied ? { path, signedUrl:null, error:'Object not found' } : { path, signedUrl: files.has(key(path)) ? URL.createObjectURL(files.get(key(path))) : safe ? TICKET : PHOTO }), error:null }),
        download: async path => down() ? offline : denied ? { data:null, error:{ message:'Object not found' } } : { data: files.get(key(path)) || await (await fetch(TICKET)).blob(), error:null },
        upload: (path, blob) => safe ? netFault(true, () => put(path, blob), 'storage:envoi') : Promise.resolve({ data:{}, error:null }),
        remove: async paths => { if ((window.__ko || []).includes('storage:effacer')) return offline; if (denied) return { data:[], error:null }; paths.forEach(path => { files.delete(key(path)); (window.__removed ||= []).push(key(path)); }); return { data:[], error:null }; } }; } },
    rpc: (fn, a) => netFault(['contractor_link', 'cut_contractor_link', 'write_passages', 'review_passage', 'set_todo_done', 'set_progress', 'add_steps', 'set_step_weight', 'drop_steps'].includes(fn), () => rpc(fn, a), 'rpc:' + fn, a),
  };
  async function rpc(fn, a) {
    if (fn === 'contractor_link') { if (!manages()) return bad('Réservé au patron et aux chefs.'); const links = (db.links ||= {}), id = a.p_contractor;
      if (a.p_make) { if (!links[id] && myPlan()?.plan && !myPlan().plan.contractors) return bad('Les intervenants font partie des offres Pro et Équipe. Regarde « Mon offre ».'); if (a.p_phone && !/^[+0-9 .()-]{6,25}$/.test(a.p_phone)) return bad("Ce numéro de téléphone n'est pas valide."); links[id] = { ...(links[id] || { token: String(n++).padStart(40, 'a'), at: new Date().toISOString(), seen: null }), phone: a.p_phone || null }; }
      return { data: links[id] ? { ...links[id] } : null, error: null }; }
    if (fn === 'cut_contractor_link') { if (!manages()) return bad('Réservé au patron et aux chefs.'); delete (db.links ||= {})[a.p_contractor]; return { data: null, error: null }; }
      if (['add_steps', 'set_progress', 'set_step_weight', 'drop_steps'].includes(fn)) return progressRpc(fn, a);
      if (fn === 'planning') return (window.__ko || []).includes('assignments') ? offline : planning(a);
      if (fn === 'write_passages') return writePassages(a);
      if (fn === 'review_passage') return reviewPassage(a);
      if (fn === 'log_visit') return { data:null, error:null };
      if (fn === 'team_rewards') return ROLE === 'super' ? { data:null, error:{ message:'Accès refusé' } } : { data: teamRewards(), error:null };
      if (fn === 'my_reminders') return (window.__ko || []).includes('my_reminders') ? { data:null, error:{ message:'Accès refusé' } } : { data: myReminders(a.p_endpoint), error:null };
      if (fn === 'save_reminder_prefs') { if (a.p_morning_at < '05:00' || a.p_morning_at > '21:30') return { data:null, error:{ message:'Choisis une heure entre 5 h et 21 h 30.' } }; reminders.prefs = a; return { data:null, error:null }; }
      if (fn === 'push_subscribe') { if (!reminders.devices.includes(a.p_endpoint)) reminders.devices.push(a.p_endpoint); window.__pushCalls = [...(window.__pushCalls || []), ['subscribe', a]]; return { data:null, error:null }; }
      if (fn === 'push_unsubscribe') { reminders.devices = reminders.devices.filter(e => e !== a.p_endpoint); window.__pushCalls = [...(window.__pushCalls || []), ['unsubscribe', a]]; return { data:null, error:null }; }
      const log = (action, target) => adminLogRows.unshift({ at:new Date().toISOString(), action, target, actor_email:'contact@gestchantier.example' });
      if (fn === 'admin_recent_log') return { data: adminLogRows, error:null };
      const ok = { data:null, error:null }, no = message => ({ data:null, error:{ message } });
      if (fn === 'my_plan') return { data: myPlan(), error:null };
      if (fn === 'request_plan') { if (ROLE !== 'admin') return no("Réservé au patron de l'entreprise"); offers.request = { id:'rq-me', plan:a.p_plan, created_at:new Date().toISOString() }; window.__planAsked = a.p_plan; return ok; }
      if (fn === 'cancel_plan_request') { offers.request = null; window.__planAsked = null; return ok; }
      if (fn === 'get_sponsor') { window.__sponsorViews = (window.__sponsorViews || 0) + 1; const x = myPlan()?.plan.ads ? offers.sponsors.find(y => y.active) : null;
        return { data: x ? { id:x.id, name:x.name, title:x.title, body:x.body, cta:x.cta, url:x.url, phone:x.phone } : null, error:null }; }
      if (fn === 'sponsor_click') { window.__sponsorClicks = (window.__sponsorClicks || 0) + 1; return ok; }
      if (fn === 'my_mail_pref') return { data: offers.mail, error:null };
      if (fn === 'set_mail_pref') { offers.mail = a.p_on; window.__mailPref = a.p_on; return { data:a.p_on, error:null }; }
      if (fn === 'mail_unsubscribe') { window.__stop = a.p_token; return ok; }
      if (fn === 'invite_member') { const x = myPlan(), used = x.usage.members + x.usage.invitations;
        if (x.plan.max_members != null && used >= x.plan.max_members) return no(`L'offre ${x.plan.name} est limitée à ${x.plan.max_members} ${x.plan.max_members > 1 ? 'personnes' : 'personne'}, invitations en cours comprises. Change d'offre dans « Mon offre » pour agrandir l'équipe.`);
        const token = 'tok-' + (n++); db.invitations.push({ id:'inv-' + (n++), company_id:C, email:a.p_email, role:a.p_role, token, accepted_at:null, created_at:new Date().toISOString(), expires_at:ts(7) }); return { data:token, error:null }; }
      if (fn.startsWith('admin_') && ROLE !== 'super') return no('Réservé au super-admin');
      if (fn === 'admin_offers') return { data: { plans: plans.map(x => ({ ...x })),
        companies: Object.entries(offers.companyPlans).map(([id, x]) => ({ id, plan:x.plan, plan_until:x.plan_until, plan_since:ts(-30), effective: x.plan_until && x.plan_until < day(0) ? 'gratuit' : x.plan })),
        requests: offers.requests.map(x => ({ ...x })), contacts: offers.contacts.map(x => ({ ...x })),
        sponsors: offers.sponsors.map(x => ({ ...x, live: x.active && x.starts_on <= day(0) && (!x.ends_on || x.ends_on >= day(0)) })) }, error:null };
      if (fn === 'admin_set_company_plan') { offers.companyPlans[a.p_company_id] = { plan:a.p_plan, plan_until:a.p_until }; offers.requests = offers.requests.filter(x => x.company_id !== a.p_company_id);
        window.__planSet = a; log('Offre : ' + planRow(a.p_plan).name, ([...extraCompanies, db.companies[0]].find(x => x.id === a.p_company_id) || {}).name); return ok; }
      if (fn === 'admin_refuse_plan_request') { const x = offers.requests.find(y => y.id === a.p_request_id); offers.requests = offers.requests.filter(y => y !== x); log("Demande d'offre refusée", x && x.company_name); return ok; }
      if (fn === 'admin_update_plan') { if (a.p_key === 'gratuit' && a.p_price) return no("L'offre Gratuit reste à 0 €");
        Object.assign(planRow(a.p_key), { price_month:a.p_price, max_members:a.p_max_members, max_open_projects:a.p_max_open_projects, max_chefs:a.p_max_chefs, contractors:a.p_contractors, reminders:a.p_reminders, ads:a.p_ads });
        window.__planSaved = a; log('Offre modifiée', planRow(a.p_key).name); return ok; }
      if (fn === 'admin_save_sponsor') { if (a.p_url && !/^https:\/\/\S+$/.test(a.p_url)) return no('Le lien doit commencer par https:// et ne contenir aucun espace');
        const f = { name:a.p_name, title:a.p_title, body:a.p_body, cta:a.p_cta || 'En savoir plus', url:a.p_url || null, phone:a.p_phone || null, trade:a.p_trade || null, active:a.p_active, starts_on:a.p_starts_on || day(0), ends_on:a.p_ends_on || null };
        const old = offers.sponsors.find(x => x.id === a.p_id);
        if (old) Object.assign(old, f); else offers.sponsors.unshift({ id:'sp-' + (n++), created_at:new Date().toISOString(), views:0, clicks:0, views_30:0, clicks_30:0, ...f });
        log(old ? 'Partenaire modifié' : 'Partenaire ajouté', a.p_name); return { data:'ok', error:null }; }
      if (fn === 'admin_delete_sponsor') { const x = offers.sponsors.find(y => y.id === a.p_id); offers.sponsors = offers.sponsors.filter(y => y !== x); log('Partenaire supprimé', x && x.name); return ok; }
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
      if (fn === 'admin_overview') return (window.__ko || []).includes('admin_overview') ? offline : { data: adminOverview(), error:null };
      if (fn === 'approve_company') { const c = extraCompanies.find(c => c.id === a.p_company_id); c.status = 'active'; log('Entreprise approuvée', c.name); return { data:null, error:null }; } if (fn==='set_todo_done') { const t=db.todos.find(x=>x.id===a.p_todo_id); if (t.done && a.p_done) return { data:null, error:null }; if (t.done === a.p_done) return { data:null, error:null }; tick(t, a.p_done); putTodo(t, { done:a.p_done, done_by:a.p_done?uid:null, done_at:a.p_done?new Date().toISOString():null }); pulse(); } return { data:null, error:null }; }
}
window.__progress = refreshProgress;
if (localStorage.getItem('fake.passages') === '1') { const on = (id, who, project_id, list, more = {}) => { db.passages.push({ id, company_id:C, project_id, user_id:null, contractor_id:null, line_id:null, state:'prevu', rev:rev++, created_at:ts(-3), created_by:'u-admin', ...who, ...more });
    list.forEach(([k, slot = 'jour']) => db.assignments.push({ id:`as-${id}-${k}`, company_id:C, project_id, user_id:null, contractor_id:null, ...who, passage_id:id, day:day(k), slot, created_at:ts(-3), created_by:'u-admin' })); };
  db.assignments = db.assignments.filter(a => !(a.user_id === 'u-ouv' && a.day >= day(0)));
  on('pa-k1', { user_id:'u-ouv' }, 'p-1', [[0, 'matin'], [1]]); on('pa-k2', { user_id:'u-ouv' }, 'p-2', [[0, 'aprem']]);
  on('pa-e1', { contractor_id:'ct-1' }, 'p-1', [[1], [2]], { line_id:'pc-1' });
  db.contractors.push({ id:'ct-3', company_id:C, name:'Sanchez Plomberie', kind:'sous_traitant', trade:'Plombier', phone:'06 98 76 54 32', rate:null, rate_unit:'forfait', created_at:ts(-25) }); db.project_contractors.push({ id:'pc-3', company_id:C, project_id:'p-2', contractor_id:'ct-3', role:'Plombier', price_ht:1800, status:'prevu', notes:null, created_at:ts(-9) });
  on('pa-e2', { contractor_id:'ct-3' }, 'p-2', [[-2], [-1]], { line_id:'pc-3', state:'fini' });
  const add = (id, project_id, title, passage_id, done = false) => { const t = { id, company_id:C, project_id, title, details:null, category:'Chantier', priority:'normale', step_id:null, passage_id, assigned_to:null, due_date:null, done, done_at:done ? ts(-1, 17) : null, done_by:null, created_by:'u-admin', created_at:ts(-4), updated_at:ts(-4) }; follow(t, null); db.todos.push(t); };
  add('tp-1', 'p-1', 'Poser le tableau électrique', 'pa-e1'); add('tp-2', 'p-1', 'Tirer les câbles de la cuisine', 'pa-e1'); add('tp-3', 'p-2', 'Raccorder la douche', 'pa-e2', true); add('tp-4', 'p-1', 'Monter les rails du couloir', 'pa-k1'); }
window.__seed?.(db, { day, ts });   // les tests preparent leurs donnees ici
