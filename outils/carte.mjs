// La carte du code, lue dans le code lui-même.
//   npm run carte                  écrit docs/carte.md
//   npm run impact -- passages     tout ce qui touche une table, une fonction ou un mot, avant de le modifier
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const ROOT = path.resolve(import.meta.dirname, '..'), read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'public', 'sql', 'supabase/functions', 'tests', 'promo/fake-supabase.js'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(f => f && /\.(js|mjs|ts|html|sql|py)$/.test(f) && !/vendor/.test(f) && fs.existsSync(path.join(ROOT, f))).sort();
const line = (s, i) => s.slice(0, i).split('\n').length, esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), word = n => new RegExp(`(?<![\\w-])${esc(n)}(?![\\w-])`, 'g');

// ---- les morceaux : chaque fichier est découpé en parties qui ont un nom ----
function jsParts(f, s) { const L = s.split('\n'), cuts = [[0, 'début']];
  L.forEach((l, i) => { const a = l.match(/^\/\/ -{4,}\s*(.+?)\s*-{4,}/); if (a) cuts.push([i, a[1]]); else if (/^\/\/ ={10,}/.test(l) && /^\/\/ ={10,}/.test(L[i + 2] || '')) cuts.push([i, L[i + 1].replace(/^\/\/\s*/, '')]); });
  return cuts.map(([a, name], k) => ({ file: f, name, from: a + 1, text: L.slice(a, cuts[k + 1]?.[0] ?? L.length).join('\n') })).filter(p => p.text.trim()); }
const sqlDefs = [], tables = new Map();
for (const f of files.filter(x => x.startsWith('sql/'))) { const s = read(f), clean = s.replace(/--[^\n]*/g, m => ' '.repeat(m.length));
  for (const m of clean.matchAll(/create\s+(?:or\s+replace\s+)?function\s+(?:(public|private)\.)?(\w+)\s*\(/gi)) { const tag = clean.slice(m.index).match(/\bas\s+(\$\w*\$)/i), at = tag ? m.index + tag.index + tag[0].length : m.index, end = tag ? clean.indexOf(tag[1], at) : clean.indexOf(';', at); sqlDefs.push({ kind: 'fonction', name: m[2], schema: m[1] || 'public', file: f, from: line(s, m.index), text: clean.slice(m.index, end < 0 ? undefined : end) }); }
  for (const m of clean.matchAll(/create\s+trigger\s+(\w+)[\s\S]*?\bon\s+(?:public\.|auth\.)?(\w+)[\s\S]*?execute\s+(?:function|procedure)\s+(?:public\.|private\.)?(\w+)/gi)) sqlDefs.push({ kind: 'déclencheur', name: m[1], table: m[2], run: m[3], file: f, from: line(s, m.index), text: m[0] });
  for (const m of clean.matchAll(/create\s+policy\s+("[^"]+"|\w+)\s+on\s+(?:public\.|storage\.)?(\w+)[^;]*;/gi)) sqlDefs.push({ kind: 'règle d\'accès', name: m[1].replace(/"/g, ''), table: m[2], file: f, from: line(s, m.index), text: m[0] });
  for (const m of clean.matchAll(/create\s+(?:or\s+replace\s+)?(table|view)\s+(?:if\s+not\s+exists\s+)?(public|private)\.(\w+)/gi)) if (!tables.has(m[3])) tables.set(m[3], { name: m[3], schema: m[2], file: f, view: /view/i.test(m[1]) }); }
// une fonction réécrite dans plusieurs migrations : seule la dernière compte
const last = new Map(); for (const d of sqlDefs) last.set(d.kind + d.name + (d.table || ''), d);
const sql = [...last.values()], fns = sql.filter(d => d.kind === 'fonction'), history = n => [...new Set(sqlDefs.filter(d => d.kind === 'fonction' && d.name === n).map(d => d.file.slice(4, 7)))];
const client = files.filter(f => /^(public|supabase)\//.test(f)).flatMap(f => /\.(js|ts)$/.test(f) ? jsParts(f, read(f)) : [{ file: f, name: 'page', from: 1, text: read(f) }]);
const tests = files.filter(f => /^(tests|promo)\//.test(f)).map(f => ({ file: f, name: path.basename(f), from: 1, text: read(f) }));
const short = f => f.replace(/^public\/|^supabase\/functions\/|^tests\//, '').replace('/index.ts', ' (serveur)');
const where = (n, parts) => parts.flatMap(p => { const at = [...p.text.matchAll(word(n))].map(m => p.from + line(p.text, m.index) - 1); return at.length ? [{ ...p, at: [...new Set(at)] }] : []; });
const inClient = n => { const o = {}; for (const p of where(n, client)) (o[short(p.file)] ||= []).push(p.name === 'page' || p.name === 'début' ? '' : p.name); return Object.entries(o).map(([f, l]) => f + (l.filter(Boolean).length ? ` (${[...new Set(l.filter(Boolean))].map(x => x.split(' : ')[0]).join(' ; ')})` : '')).join(', ') || '—'; };
const inTests = n => where(n, tests.filter(t => t.file.startsWith('tests/'))).map(t => short(t.file)).join(', ') || '—';
const inSql = n => where(n, fns.filter(d => d.name !== n)).map(d => '`' + d.name + '`').join(', ') || '—';

function map() { const cell = s => s.replace(/\|/g, '\\|'), out = ['# Carte du code', '', 'Fabriquée par `npm run carte` à partir du code : ne pas la modifier à la main. `npm run verifier` échoue si elle n\'est plus à jour.', 'Pour l\'impact détaillé d\'un changement, avec les lignes : `npm run impact -- <table, fonction ou mot>`.', ''];
  out.push('## Les écrans', ''); for (const f of files.filter(x => /^public\/.*\.(js|html)$/.test(x))) { const ps = f.endsWith('.js') ? jsParts(f, read(f)).filter(p => p.name !== 'début') : []; out.push(`- **${short(f)}**${ps.length ? ' : ' + ps.map(p => p.name).join(' · ') : ''}`); }
  out.push('', '## Les données', '', '| Table | Née en | Écrans | Fonctions de la base | Déclencheurs |', '|---|---|---|---|---|');
  for (const t of [...tables.values()].sort((a, b) => a.name.localeCompare(b.name))) out.push(`| \`${t.name}\`${t.view ? ' (vue)' : ''}${t.schema === 'private' ? ' 🔒' : ''} | ${t.file.slice(4, 7)} | ${cell(inClient(t.name))} | ${inSql(t.name)} | ${sql.filter(d => d.kind === 'déclencheur' && d.table === t.name).map(d => '`' + d.run + '`').join(', ') || '—'} |`);
  out.push('', '🔒 = invisible de l\'application, seulement par les fonctions de la base.', '', '## Les fonctions de la base', '', 'La **dernière** migration est la seule version qui compte : partir d\'elle pour toute modification.', '', '| Fonction | Écrite en | Appelée par les écrans | Par d\'autres fonctions | Essais |', '|---|---|---|---|---|');
  for (const d of [...fns].sort((a, b) => a.name.localeCompare(b.name))) { const h = history(d.name); out.push(`| \`${d.name}\`${d.schema === 'private' ? ' 🔒' : ''} | ${h.map((x, i) => i === h.length - 1 ? `**${x}**` : x).join(' → ')} | ${cell(inClient(d.name))} | ${[inSql(d.name).replace(/^—$/, ''), ...sql.filter(x => x.kind === 'déclencheur' && x.run === d.name).map(x => `déclencheur sur \`${x.table}\``)].filter(Boolean).join(', ') || '—'} | ${inTests(d.name)} |`); }
  return out.join('\n') + '\n'; }

function impact(n) { const show = (title, rows) => { if (rows.length) console.log(`\n${title}\n` + rows.map(r => '  ' + r).join('\n')); }, at = p => p.at.slice(0, 8).join(', ') + (p.at.length > 8 ? ` … (${p.at.length})` : '');
  const t = tables.get(n), defs = sqlDefs.filter(d => d.name === n), code = where(n, client), s = where(n, sql.filter(d => d.name !== n)), te = where(n, tests);
  if (!t && !defs.length && !code.length && !s.length && !te.length) { console.log(`« ${n} » n'apparaît nulle part.`); process.exit(1); }
  console.log(`Impact de « ${n} »`); if (t) console.log(`Table créée dans ${t.file}`); if (defs.length) { const d = defs.at(-1); console.log(`${d.kind} ; version qui compte : ${d.file}:${d.from}${defs.length > 1 ? ` (écrite ${defs.length} fois : partir de celle-ci)` : ''}`); }
  show('Écrans et serveur', code.map(p => `${p.file}:${at(p)}  — ${p.name}`)); show('Base de données', s.map(d => `${d.file}:${d.from}  — ${d.kind} ${d.name}${d.table ? ' sur ' + d.table : ''}`));
  const seen = new Set([n, ...s.map(d => d.name)]), next = s.filter(d => d.kind === 'fonction').flatMap(d => [...where(d.name, client).map(p => `${d.name} → ${p.file}:${at(p)}  — ${p.name}`), ...where(d.name, fns.filter(x => !seen.has(x.name))).map(x => `${d.name} → fonction ${x.name}`)]);
  show('Par ricochet (qui appelle ces fonctions)', [...new Set(next)]); show('Essais à relancer', te.map(p => `${p.file}${p.file.startsWith('promo') ? '  — fausse base : à garder fidèle' : ''}`)); if (!te.some(p => p.file.startsWith('tests/'))) console.log('\n⚠ Aucun essai ne cite ce nom : vérifier qu\'un essai le couvre quand même, sinon en écrire un.'); }

const a = process.argv[2], OUT = 'docs/carte.md';
if (a === '--verifier') { if (!fs.existsSync(path.join(ROOT, OUT)) || read(OUT) !== map()) { console.log('docs/carte.md n\'est plus à jour : npm run carte'); process.exit(1); } }
else if (a) impact(a); else { fs.writeFileSync(path.join(ROOT, OUT), map()); console.log(`${OUT} : ${tables.size} tables, ${fns.length} fonctions`); }
