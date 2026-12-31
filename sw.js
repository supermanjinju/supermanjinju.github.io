/* 슈퍼맨 공인중개사 사무소 — 최소 서비스워커 (PWA 홈 화면 추가용)
   - 매일 바뀌는 index.html · brief.json · briefs/* 가 옛 캐시에 갇히지 않도록
     항상 네트워크를 먼저 확인하는 network-first 방식만 사용합니다.
   - 오프라인일 때만 마지막으로 받아 둔 같은 주소의 응답을 보여 줍니다. */
const CACHE_NAME = 'superman-home-v10';

self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(
          keys.filter(function (key) { return key !== CACHE_NAME; })
              .map(function (key) { return caches.delete(key); })
        );
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  const request = event.request;

  // GET이 아닌 요청, 같은 주소(origin)가 아닌 외부 요청(폰트 CDN 등)은 그대로 통과시킵니다.
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then(function (response) {
        // 정상 응답은 최신본으로 캐시를 갱신해 두고 그대로 돌려줍니다(네트워크 우선).
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME)
            .then(function (cache) { return cache.put(request, copy); })
            .catch(function () {});
        }
        return response;
      })
      .catch(function () {
        // 네트워크가 끊겼을 때만: 같은 주소 캐시 → 없으면 오류 응답
        return caches.match(request).then(function (cached) {
          return cached || Response.error();
        });
      })
  );
});
