/* Service worker of ltestament.com: phone notifications (reminders of the daily wird of a khatma — js/push.js,
   supabase/functions/push), and the Mushaf for reading offline (Dec 13 2026): its pages and fonts are served from the
   store the page keeps them in (book.js, 'lt-mushaf-v1'); the Mushaf's own page, scripts and styles come from the network
   first, from the last copy kept when there is none. */
var MC = 'lt-mushaf-v1', SC = 'lt-shell-v1';
self.addEventListener('fetch', function (e) {
  var q = e.request; if (q.method !== 'GET' || q.headers.has('range')) return;
  var u = new URL(q.url); if (u.origin !== self.location.origin) return;
  if (/^\/(data\/mushaf\/p\d+\.json|fonts\/qpc-v[24]\/p\d+\.woff2|data\/quran-pages\.json)$/.test(u.pathname)) {
    e.respondWith(caches.open(MC).then(function (c) { return c.match(u.pathname).then(function (h) { return h || fetch(q).then(function (r) { if (r.ok) c.put(u.pathname, r.clone()); return r; }); }); }));
    return;
  }
  var shell = q.mode === 'navigate' ? /^\/((en|fr|es|ru|ur)\/)?book\//.test(u.pathname) : /^\/(js|css|fonts|img)\//.test(u.pathname);
  if (!shell) return;
  e.respondWith(fetch(q).then(function (r) {
    if (r.ok) { var cl = r.clone(); caches.open(SC).then(function (c) { c.put(q.mode === 'navigate' ? u.pathname : q, cl); }); }
    return r;
  }).catch(function () { return caches.open(SC).then(function (c) { return c.match(q.mode === 'navigate' ? u.pathname : q, { ignoreSearch: q.mode === 'navigate' }); }).then(function (h) { if (h) return h; throw new Error('offline'); }); }));
});
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'العهد الأخير', {
    body: d.body || '', icon: '/img/icons/icon-192.png', badge: '/img/icons/icon-192.png', tag: d.tag || 'wird', lang: d.lang || 'ar', dir: d.dir || 'rtl',
    data: { url: d.url || '/book/' }
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || '/book/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (ws) {
    for (var i = 0; i < ws.length; i++) if (ws[i].url.indexOf('/book') >= 0 && 'focus' in ws[i]) { ws[i].navigate(url); return ws[i].focus(); }
    return self.clients.openWindow(url);
  }));
});
