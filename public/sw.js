// Service Worker — strategie network-first avec fallback cache
// Pour un SaaS avec donnees live, on prefere toujours le reseau,
// et on utilise le cache UNIQUEMENT en cas de coupure (mode chantier).
// Il affiche aussi les rappels (notifications) envoyes par GestChantier.

const CACHE = 'gc-v13';
const SHELL = [
  '/',
  '/app.html',
  '/mentions-legales.html',
  '/app.css',
  '/app.js',
  '/app/socle.js',
  '/app/connexion.js',
  '/app/compte.js',
  '/app/navigation.js',
  '/app/offres.js',
  '/app/village.js',
  '/app/etabli-ecran.js',
  '/app/admin.js',
  '/app/accueil.js',
  '/app/chantiers.js',
  '/app/donnees.js',
  '/app/listes.js',
  '/app/journal.js',
  '/app/compta.js',
  '/app/planning.js',
  '/app/equipe.js',
  '/app/recompenses.js',
  '/app/rappels.js',
  '/app/session.js',
  '/etabli.js',
  '/batiments.js',
  '/theme.js',
  '/vendor/supabase.js',
  '/manifest.webmanifest',
  '/icon.svg',
  '/icons/icon-192.png',
  '/icons/badge.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Ne pas mettre en cache les requetes Supabase (donnees live + auth)
  if (req.method !== 'GET' || /supabase\.co/.test(req.url)) return;

  // Même origine uniquement
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        const clone = res.clone();
        caches.open(CACHE).then((cache) => cache.put(req, clone)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(req).then((c) => c || caches.match('/app.html')))
  );
});

// ---------- Rappels ----------
// Un rappel ne peut ouvrir qu'un ecran connu de l'appli (jamais une adresse libre)
const PAGES = ['dashboard', 'projects', 'planning', 'todos', 'materials', 'tools', 'messages', 'team', 'rewards'];
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = {}; }
  event.waitUntil(
    self.registration.showNotification(text(d.title, 80) || 'GestChantier', {
      body: text(d.body, 300),
      icon: '/icons/icon-192.png',
      badge: '/icons/badge.png',
      tag: text(d.tag, 20) || 'rappel',
      renotify: d.tag === 'signup',   // chaque inscription se signale, meme si la precedente est encore affichee
      lang: 'fr',
      data: { page: PAGES.includes(d.url) ? d.url : 'dashboard' },
    })
  );
});

// Un appui sur le rappel ouvre directement le bon ecran
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const page = PAGES.includes(event.notification.data && event.notification.data.page) ? event.notification.data.page : 'dashboard';
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const client = all.find((c) => new URL(c.url).origin === self.location.origin);
    if (client) {
      try { await client.focus(); } catch (e) { /* certains navigateurs refusent : on envoie quand meme la page */ }
      client.postMessage({ type: 'go', page });
      return;
    }
    await self.clients.openWindow('/app.html?go=' + encodeURIComponent(page));
  })());
});
