// Tout vérifier d'un coup.   npm run verifier : l'essentiel, en quelques secondes.   npm run verifier:tout : avec les écrans, dans un vrai navigateur.
//   npm run verifier:tout -- menu lien      seulement les suites d'écrans dont le nom contient un de ces mots
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import os from 'node:os';
const ROOT = path.resolve(import.meta.dirname, '..'), all = process.argv.includes('--tout'), only = process.argv.slice(2).filter(a => !a.startsWith('--')), OUT = path.join(ROOT, 'tests/sortie'); fs.mkdirSync(OUT, { recursive: true });
const run = (cmd, args, { env = {}, input, ms = 170000 } = {}) => new Promise(done => { const p = spawn(cmd, args, { cwd: ROOT, env: { ...process.env, ...env } }); let out = ''; const stop = setTimeout(() => { out += '\ntrop long, arrêté'; p.kill('SIGKILL'); }, ms); p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d); p.on('error', e => { clearTimeout(stop); done({ code: 1, out: String(e) }); }); p.on('close', code => { clearTimeout(stop); done({ code, out }); }); p.stdin.on('error', () => {}); p.stdin.end(input); });
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8'), tracked = (await run('git', ['ls-files', '-co', '--exclude-standard'])).out.split('\n').filter(f => f && fs.statSync(path.join(ROOT, f), { throwIfNoEntry: false })?.isFile());
let bad = 0, n = 0; const t0 = Date.now(), late = [];
async function step(name, fn) { const t = Date.now(); let why; try { why = await fn(); } catch (e) { why = e.message; } n++; if (why) { bad++; late.push(`\n✗ ${name}\n${String(why).trim().split('\n').slice(-15).join('\n').slice(0, 2500)}`); } console.log(`${why ? '✗' : '✓'} ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`); }
const fail = r => r.code ? r.out || `code ${r.code}` : '';
const psql = (db, file) => run('runuser', ['-u', 'postgres', '--', 'psql', '-X', '-q', '-p', '5499', '-v', 'ON_ERROR_STOP=1', '-d', db], { input: read(file) });
const load = db => run('bash', ['tests/base/charger.sh', db]);

const quick = [
  ['le code se lit sans erreur', async () => (await Promise.all(tracked.filter(f => /^(public|promo|tests|outils)\/.*\.m?js$/.test(f) && !/vendor/.test(f)).map(f => run('node', ['--check', f])))).map(fail).join('')],
  ['les calculs (npm test)', async () => { const r = await run('npm', ['test', '--silent']); return r.code ? r.out.split('\n').filter(l => /not ok|expected|actual|Error/.test(l)).join('\n') : ''; }],
  ['la feuille de style est à jour', async () => { const o = path.join(OUT, 'app.css'), r = await run('npx', ['tailwindcss', '-c', 'tailwind.config.js', '-i', 'src/app.css', '-o', o, '--minify']); return r.code ? r.out : fs.readFileSync(o, 'utf8') === read('public/app.css') ? '' : 'public/app.css est ancien : npm run build:css'; }],
  ['la carte du code est à jour', async () => fail(await run('node', ['outils/carte.mjs', '--verifier']))],
  ['aucun mot de passe ni clé secrète', async () => { const re = /sb_secret_\w{8,}|\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{8,}|-----BEGIN [A-Z ]*PRIVATE KEY|sbp_[a-f0-9]{20,}|nfp_\w{20,}|sk_live_\w+|eyJ[\w-]{15,}\.eyJ[\w-]{30,}\.[\w-]{20,}/; return tracked.filter(f => !/\.(png|jpg|mp4|mp3|ico|woff2?|pdf)$/.test(f) && re.test(read(f))).map(f => 'clé secrète dans ' + f).join('\n'); }],
  ['une seule adresse Supabase, et rien ne manque au cache', async () => { const urls = new Set(['public/app.js', 'public/intervention.js', 'netlify.toml'].flatMap(f => read(f).match(/[a-z]{20}(?=\.supabase\.co)/g) || [])); const lost = [...read('public/sw.js').match(/SHELL = \[([\s\S]*?)\]/)[1].matchAll(/'(\/[^']+)'/g)].map(m => m[1]).filter(f => !fs.existsSync(path.join(ROOT, 'public', f))); return (urls.size === 1 ? '' : 'adresses Supabase différentes : ' + [...urls].join(', ')) + lost.map(f => `\nabsent : public${f}`).join(''); }],
  ['la base : toutes les migrations sur une base neuve, puis ses essais', async () => { const r = await load('gc_sql'); if (r.code) return r.out; const l = await Promise.all(tracked.filter(f => /^tests\/[^/]+\.sql$/.test(f)).map(async f => { const q = await psql('gc_sql', f), m = q.out.match(/(\d+) contrôles, (\d+) raté/); return q.code || !m || m[2] !== '0' ? f + '\n' + q.out.split('\n').filter(x => /RATÉ|ERROR|contrôles/.test(x)).join('\n') : ''; })); return l.filter(Boolean).join('\n'); }],
];
await Promise.all(quick.map(([a, b]) => step(a, b)));

if (all) {
  const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
  const site = http.createServer((q, r) => { const f = path.join(ROOT, 'public', path.normalize(decodeURIComponent(q.url.split('?')[0]))); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': type[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); }); await new Promise(ok => site.listen(0, ok));
  const env = { SITE: `http://localhost:${site.address().port}`, MENU: '1' }, want = s => !only.length || only.some(o => s.includes(o));
  const res = {}, jobs = tracked.filter(f => /^tests\/ecrans\/.*\.js$/.test(f) && !/(outils|kit|lieux|decor-planning)\.js$/.test(f)).map(f => path.basename(f, '.js')).filter(want).flatMap(s => { const parts = /kit\.js|outils\.js/.test(read(`tests/ecrans/${s}.js`)) ? 4 : 1; return Array.from({ length: parts }, (_, i) => [s, `${i}/${parts}`]); });
  jobs.sort((a, b) => (b[1] === '0/1') - (a[1] === '0/1'));   // les suites d'un seul tenant sont les plus longues : en premier
  // la page de l'intervenant : vraie fonction serveur, vraie base
  if (want('lien')) for (const [s, base] of [['page', 8790], ['cas-rares', 8794]]) jobs.unshift(['lien : ' + s, null, base, s]);
  async function job([s, part, base, file]) { let r; if (base) { const db = 'gc_lien_' + base; r = await load(db); if (!r.code) r = await run('python3', ['tests/lien/semer.py', db]); if (!r.code) { const srv = spawn('node', ['tests/lien/serveur.mjs'], { cwd: ROOT, env: { ...process.env, DB: db, BASE: String(base) }, stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise(ok => { srv.stdout.once('data', ok); srv.once('exit', ok); }); r = await run('node', [`tests/lien/${file}.js`], { env: { BASE: String(base) } }); srv.kill(); } }
    else r = await run('node', [`tests/ecrans/${s}.js`, part], { env });
    const lines = r.out.split('\n').filter(l => /^(FAIL|ERREUR|ARRÊT|KO)|trop long|Error/.test(l)), m = r.out.match(/(\d+) contrôles/); (res[s] ||= { n: 0, bad: [] }).n += m ? +m[1] : (r.out.match(/^(PASS|OK|ok)/gm) || []).length; if (r.code || lines.length) res[s].bad.push((part ? `part ${part} : ` : '') + (lines.join('\n') || r.out.slice(-400))); }
  console.log(`\nÉcrans : ${new Set(jobs.map(j => j[0])).size} suites, dans un vrai navigateur…`); let k = 0; await Promise.all(Array.from({ length: Math.min(8, os.cpus().length * 2) }, async () => { while (k < jobs.length) await job(jobs[k++]); })); site.close();
  for (const [s, r] of Object.entries(res)) { n++; const ko = r.bad.length || !r.n; if (ko) { bad++; late.push(`\n✗ ${s}\n${r.bad.join('\n').slice(0, 2500) || 'aucun contrôle'}`); } console.log(`${ko ? '✗' : '✓'} ${s} : ${r.n} contrôles`); }
}
if (late.length) console.log(late.join('\n')); console.log(`\n${bad ? `✗ ${bad} sur ${n} à corriger` : `✓ tout est bon (${n} vérifications${all ? '' : ', sans les écrans'})`} — ${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(bad ? 1 : 0);
