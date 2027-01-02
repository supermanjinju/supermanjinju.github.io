/* 가좌동 213곳 건물 지도 — 오프라인 서비스워커 (scope: /gajwa-map/)
   - HTML(문서)은 network-first: 새 index.html·수정 내용이 항상 먼저. 오프라인일 때만 캐시.
   - data.js·지도 이미지·아이콘·매니페스트는 stale-while-revalidate: 캐시로 바로 그리고 뒤에서 갱신.
   - 이 폴더(gajwa-map) 안의 요청만 다룬다. 사이트의 다른 캐시(superman-home-*)는 건드리지 않는다. */
const CACHE = 'gajwa-map-v1';
const PRECACHE = [
  './',
  './index.html',
  './data.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
  './maps/z01.webp',
  './maps/z02.webp',
  './maps/z03.webp',
  './maps/z04.webp',
  './maps/z05.webp',
  './maps/z06.webp'
];
const SCOPE_PATH = new URL('./', self.location.href).pathname; // '/gajwa-map/'

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k.indexOf('gajwa-map-') === 0 && k !== CACHE)
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf(SCOPE_PATH) !== 0) return;

  const accept = req.headers.get('accept') || '';
  const isHTML = req.mode === 'navigate' || accept.indexOf('text/html') !== -1;

  if (isHTML) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true })
          .then((hit) => hit || caches.match('./index.html'))
          .then((hit) => hit || new Response('오프라인 상태입니다. 연결 후 다시 열어 주세요.',
            { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })))
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      const net = fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => hit || Response.error());
      return hit || net;
    })
  );
});
