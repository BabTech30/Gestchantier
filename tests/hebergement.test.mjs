// Les règles de l'hébergeur (public/.htaccess, Hostinger) doivent rester les mêmes que celles de netlify.toml (ancien site, gardé en secours).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const toml = readFileSync(root + 'netlify.toml', 'utf8'), ht = readFileSync(root + 'public/.htaccess', 'utf8');
const names = ['X-Frame-Options', 'X-Content-Type-Options', 'Referrer-Policy', 'Permissions-Policy', 'Strict-Transport-Security', 'Content-Security-Policy'];
const inToml = n => (toml.match(new RegExp(`^\\s*${n} = "(.*)"$`, 'm')) || [])[1];
const inHt = n => (ht.match(new RegExp(`^\\s*Header always set ${n} "(.*)"$`, 'm')) || [])[1];

test('les protections de sécurité sont identiques chez les deux hébergeurs', () => {
  for (const n of names) { assert.ok(inToml(n), n + ' absent de netlify.toml'); assert.equal(inHt(n), inToml(n), n); }
  assert.match(inHt('Content-Security-Policy'), /script-src 'self';/);
});
test('les téléphones reçoivent toujours la dernière version', () => {
  assert.match(ht, /Header always set Cache-Control "public, max-age=0, must-revalidate"/);
  assert.match(ht, /<Files "sw\.js">[^<]*no-cache, no-store, must-revalidate[^<]*<\/Files>/);
});
test('une adresse inconnue ouvre l\'appli, et l\'accueil aussi', () => {
  assert.match(ht, /DirectoryIndex app\.html/);
  assert.match(ht, /RewriteRule \^ \/app\.html \[L\]/);
  assert.ok(!readdirSync(root + 'public').includes('index.html'), 'un index.html cacherait l\'appli');
});
