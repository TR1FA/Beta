// Keš za rad bez interneta. Kod svake izmene aplikacije povećaj verziju.
var CACHE = 'beta-v4';
var ASSETS = [
  './',
  'index.html',
  'css/app.css',
  'js/app.js',
  'js/ui.js',
  'js/icons.js',
  'js/sheets.js',
  'js/store.js',
  'js/calc.js',
  'js/guide.js',
  'js/charts.js',
  'js/notify.js',
  'js/config.js',
  'js/cloud.js',
  'js/family.js',
  'lib/supabase.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png',
  'icons/badge-96.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(ASSETS.map(function (url) { return new Request(url, { cache: 'reload' }); }));
  }));
  self.skipWaiting();
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// Odmah iz keša (radi i bez signala), a u pozadini osveži keš sa mreže.
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  var network = fetch(req).then(function (res) {
    if (res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
    return res;
  }).catch(function () { return null; });
  e.waitUntil(network);
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (cached) {
    return cached || network.then(function (res) { return res || caches.match(req.mode === 'navigate' ? 'index.html' : req); });
  }).then(function (res) { return res || new Response('', { status: 504 }); }));
});

// Dodir na obaveštenje otvara aplikaciju (i odgovarajući unos)
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = new URL((e.notification.data && e.notification.data.url) || './#/danas', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if ('focus' in c) { return (c.navigate ? c.navigate(url).catch(function () { return c; }) : Promise.resolve(c)).then(function (w) { return (w || c).focus(); }); }
    }
    return self.clients.openWindow(url);
  }));
});

// Push sa servera (alarmi, podsetnici, poruke porodice)
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: 'Beta', body: e.data ? e.data.text() : '' }; }
  var urgent = d.kind === 'alarm' || d.kind === 'missed' || d.kind === 'nudge';
  e.waitUntil(self.registration.showNotification(d.title || 'Beta', {
    body: d.body || '',
    icon: 'icons/icon-192.png',
    badge: 'icons/badge-96.png',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    requireInteraction: d.kind === 'alarm',
    vibrate: urgent ? [220, 120, 220, 120, 320] : [140],
    timestamp: d.at || Date.now(),
    data: { url: d.url || './#/danas' }
  }));
});