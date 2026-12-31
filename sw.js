/* 社長めぐり ― オフラインプレイ用サービスワーカー */
const CACHE = 'shacho-meguri-v2';
const VER = '2';
const ASSETS = [
  './', './index.html',
  './css/style.css?v=' + VER,
  './js/map-data.js?v=' + VER, './js/data.js?v=' + VER, './js/engine.js?v=' + VER, './js/game.js?v=' + VER,
  './manifest.json', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // ページ本体はネットワーク優先（更新をすぐ反映）。オフライン時はキャッシュで起動。
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(res => res).catch(() =>
        caches.match('./index.html').then(r => r || caches.match('./'))
      )
    );
    return;
  }

  // 画像・CSS・JSはキャッシュ優先。無ければ取得してキャッシュする。
  event.respondWith(
    caches.match(req).then(cached => {
      if (cached) return cached;
      return fetch(req).then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(cache => cache.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});
