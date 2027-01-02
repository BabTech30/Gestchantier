// Les fichiers de l'appli se tiennent-ils ?   node outils/liens.mjs   (lancé par npm run verifier)
// Depuis que l'appli est découpée (public/app.js démarre, public/app/ contient un fichier par écran), un nom utilisé sans être importé
// ne casse qu'au moment où l'on passe par là. Ce contrôle le voit tout de suite, sans navigateur :
//   - chaque nom importé existe bien dans le fichier d'où il vient, et sert ;
//   - un nom défini dans un autre fichier de app/ n'est jamais utilisé sans import ;
//   - un fichier ne réécrit jamais une variable d'un autre (interdit par le navigateur) : passer par une fonction du fichier qui la possède ;
//   - au premier niveau d'un fichier (hors de toute fonction), on ne lit rien d'un autre fichier de app/, sauf du socle, qui n'importe personne :
//     l'ordre de chargement des fichiers ne compte donc jamais. Seul app.js, chargé en dernier, peut tout lire.
import { parse } from 'acorn'; import { analyze } from 'eslint-scope'; import fs from 'node:fs'; import path from 'node:path';
const PUB = path.resolve(import.meta.dirname, '..', 'public'), files = ['app.js', ...fs.readdirSync(path.join(PUB, 'app')).filter(f => f.endsWith('.js')).sort().map(f => 'app/' + f)];
const bad = [], info = {};
for (const f of files) { const src = fs.readFileSync(path.join(PUB, f), 'utf8'), ast = parse(src, { ecmaVersion: 'latest', sourceType: 'module', locations: true, ranges: true });
  const sm = analyze(ast, { ecmaVersion: 2022, sourceType: 'module' }), mod = sm.globalScope.childScopes[0], exp = new Set(), from = new Map(), fns = [];
  (function walk(n) { if (!n || typeof n.type !== 'string') return; if (/Function/.test(n.type)) fns.push([n.start, n.end]); for (const k in n) { const c = n[k]; if (Array.isArray(c)) c.forEach(walk); else if (c && typeof c.type === 'string') walk(c); } })(ast);
  for (const n of ast.body) { if (n.type === 'ExportNamedDeclaration' && n.declaration) for (const d of n.declaration.declarations || [n.declaration]) exp.add(d.id.name);
    if (n.type === 'ImportDeclaration') for (const s of n.specifiers) from.set(s.local.name, [path.posix.normalize(path.posix.join(path.posix.dirname(f), n.source.value)), s.imported?.name]); }
  info[f] = { exp, from, mod, fns, top: new Set(mod.variables.map(v => v.name)), free: [...new Set(sm.globalScope.through.map(r => r.identifier.name))] }; }
const owner = new Map(); for (const f of files) for (const n of info[f].top) if (!info[f].from.has(n)) owner.set(n, f);
for (const f of files) { const { from, mod, fns, free } = info[f];
  for (const [name, [src, imported]] of from) { if (info[src] && imported && !info[src].exp.has(imported)) bad.push(`${f} importe « ${imported} », que ${src} n'exporte pas`); if (!info[src] && !fs.existsSync(path.join(PUB, src))) bad.push(`${f} importe un fichier absent : ${src}`); }
  for (const n of free) if (owner.has(n)) bad.push(`${f} utilise « ${n} » sans l'importer de ${owner.get(n)}`);
  for (const v of mod.variables) { const src = from.get(v.name)?.[0]; if (!src) continue;
    if (!v.references.length) bad.push(`${f} importe « ${v.name} » sans s'en servir`);
    for (const r of v.references) { const at = r.identifier.loc.start.line;
      if (r.isWrite()) bad.push(`${f}:${at} réécrit « ${v.name} », qui appartient à ${src} : passer par une fonction de ce fichier`);
      if (f !== 'app.js' && info[src] && src !== 'app/socle.js' && !fns.some(([a, b]) => r.identifier.start >= a && r.identifier.start < b)) bad.push(`${f}:${at} lit « ${v.name} » (${src}) au chargement, hors de toute fonction`); } }
  if (f === 'app/socle.js' && [...from.values()].some(([src]) => info[src])) bad.push('app/socle.js doit n\'importer aucun autre fichier de l\'appli'); }
if (!files.slice(1).every(f => info['app.js'].from.size && fs.readFileSync(path.join(PUB, 'app.js'), 'utf8').includes(`'./${f}'`))) bad.push('public/app.js doit importer chaque fichier de public/app/');
if (bad.length) { console.log(bad.join('\n')); process.exit(1); }
