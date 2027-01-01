// DB=base BASE=port node serveur.mjs. Page (avec la vraie règle de sécurité) sur BASE+1 ; faux Supabase sur BASE = vraie fonction serveur + vraie base locale + stockage en mémoire
import http from 'node:http'; import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '../..'), DB = process.env.DB || 'e2e', P = +(process.env.BASE || 8790);
let handler; globalThis.Deno = { env: { get: k => ({ SUPABASE_URL: `http://localhost:${P}`, SUPABASE_SERVICE_ROLE_KEY: 'cle', APP_ORIGINS: `http://localhost:${P + 1}` })[k] }, serve: h => { handler = h; } };
fs.mkdirSync(ROOT + '/tests/sortie', { recursive: true }); fs.copyFileSync(ROOT + '/supabase/functions/intervention/index.ts', ROOT + `/tests/sortie/fn${P}.ts`); await import(ROOT + `/tests/sortie/fn${P}.ts`);
const files = new Map(); let failStore = false;
const lit = v => v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`;
const sql = (q, role) => execFileSync('runuser', ['-u', 'postgres', '--', 'psql', '-p', '5499', '-d', DB, '-AtqX', '-v', 'ON_ERROR_STOP=1', '-c', (role ? `set role ${role};` : '') + q], { encoding: 'utf8', cwd: '/tmp' }).trim();
const body = r => new Promise(ok => { const c = []; r.on('data', x => c.push(x)); r.on('end', () => ok(Buffer.concat(c))); });
http.createServer(async (req, res) => { const b = await body(req), u = req.url; try {
  if (u.startsWith('/functions/v1/intervention')) { const r = await handler(new Request(`http://localhost:${P}${u}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : b })); res.writeHead(r.status, Object.fromEntries(r.headers)); return res.end(Buffer.from(await r.arrayBuffer())); }
  if (u.startsWith('/rest/v1/rpc/')) { const a = JSON.parse(b), fn = u.split('/').pop(); if (req.headers.authorization !== 'Bearer cle') { res.writeHead(401); return res.end('{}'); }
    try { const out = sql(`select public.${fn}(${Object.entries(a).map(([k, v]) => `${k} => ${lit(v)}`).join(', ')})`, 'service_role'); res.writeHead(200); return res.end(out || 'null'); } catch (e) { res.writeHead(400); return res.end(JSON.stringify({ message: String(e.stderr || e) })); } }
  if (u.startsWith('/storage/v1/object/chantier-photos/')) { const k = u.split('chantier-photos/')[1]; if (failStore) { res.writeHead(500); return res.end('{}'); } if (req.method === 'DELETE') files.delete(k); else files.set(k, b); res.writeHead(200); return res.end('{}'); }
  if (u === '/_files') { res.writeHead(200); return res.end(JSON.stringify([...files].map(([k, v]) => [k, v.length, v.subarray(0, 3).toString('hex'), v.includes('Exif')]))); }
  if (u === '/_fail') { failStore = !failStore; return res.end('' + failStore); }
  if (u === '/_sql') { try { return res.end(sql(b.toString())); } catch (e) { res.writeHead(400); return res.end(String(e.stderr)); } }
  res.writeHead(404); res.end(); } catch (e) { res.writeHead(500); res.end(String(e)); } }).listen(P);
const CSP = fs.readFileSync(ROOT + '/netlify.toml', 'utf8').match(/Content-Security-Policy = "([^"]+)"/)[1], T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
http.createServer((q, r) => { const f = ROOT + '/public' + decodeURIComponent(q.url.split('?')[0]); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': T[path.extname(f)] || 'application/octet-stream', 'Content-Security-Policy': CSP }); r.end(fs.readFileSync(f)); }).listen(P + 1);
console.log('prêt');
