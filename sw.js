// 오프라인용: 앱 파일·가게 정보는 '인터넷 먼저, 안 되면 저장본', 외부 라이브러리는 '저장본 먼저'
const V = 'seoulmap-v3';
const SHELL = ['./', 'index.html', 'app.js?v=3', 'core.js?v=3', 'places.json', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
const LIBS = ['https://unpkg.com/leaflet@1.9.4/dist/leaflet.js', 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL).then(() => Promise.all(LIBS.map(u => c.add(new Request(u, { mode: 'cors' })).catch(() => {}))))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin === location.origin) {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
  } else if (u.hostname === 'unpkg.com' || u.hostname === 'cdn.jsdelivr.net') {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => { const c = res.clone(); caches.open(V).then(x => x.put(e.request, c)); return res; })));
  }
  // 지도 배경 그림(타일)은 저장하지 않음: 공급자 정책 준수, 오프라인에선 목록·기록만 사용
});
