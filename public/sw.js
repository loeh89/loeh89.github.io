/* Service worker: האתר נפתח גם בלי רשת, עם הנתונים האחרונים שנטענו.
   רשת קודם (כדי שתמיד יוצג התוכן העדכני), ומטמון רק כגיבוי. YouTube ופעולות כתיבה לא נשמרים. */
const CACHE = 'sf-v2';
const SHELL = ['/', '/app.js', '/app.css', '/icon.svg', '/icon-192.png', '/manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.startsWith('/api/admin') || u.pathname.startsWith('/admin') || u.pathname === '/api/oembed') return;
  const isPage = e.request.mode === 'navigate';
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(isPage ? '/' : e.request, copy)); }
    return r;
  }).catch(async () => (await caches.match(isPage ? '/' : e.request, { ignoreSearch: u.pathname === '/api/data' })) || (await caches.match('/')) || Response.error()));
});
