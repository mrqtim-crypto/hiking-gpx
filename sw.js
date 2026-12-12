const APP_CACHE = 'hiking-gpx-app-v32';
const TILE_CACHE = 'rudy-tiles-v1';
const DEM_CACHE = 'dem-tiles-v1';

const APP_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './src/app.js',
  './src/gpx.js',
  './src/storage.js',
  './src/mapCanvas.js',
  './src/map3d.js',
  './src/elevationCanvas.js',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_CACHE).then((cache) => cache.addAll(APP_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== APP_CACHE && k !== TILE_CACHE && k !== DEM_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = event.request.url;

  // 台灣魯地圖 / 日本國土地理院 GSI / OpenTopoMap 圖磚：以純 URL 優先讀離線快取
  if (
    url.includes('tile.happyman.idv.tw/map/rudy/') ||
    url.includes('cyberjapandata.gsi.go.jp/xyz/std/') ||
    url.includes('tile.opentopomap.org/')
  ) {
    event.respondWith(
      caches.open(TILE_CACHE).then((cache) =>
        cache.match(url).then((cached) => {
          if (cached) return cached;
          return fetch(event.request).catch(() => new Response('', { status: 404 }));
        })
      )
    );
    return;
  }

  // DEM 高程圖磚（3D 地形）：以純 URL 優先讀離線快取，離線靜默失敗
  if (url.includes('tiles.mapterhorn.com/')) {
    event.respondWith(
      caches.open(DEM_CACHE).then((cache) =>
        cache.match(url).then((cached) => {
          if (cached) return cached;
          return fetch(event.request).catch(() => new Response('', { status: 404 }));
        })
      )
    );
    return;
  }

  // 第三方 CDN（僅在手動開啟 3D 時按需載入）：從 APP_CACHE 離線優先讀取
  if (url.startsWith('https://unpkg.com/maplibre-gl@')) {
    event.respondWith(
      caches.open(APP_CACHE).then((cache) =>
        cache.match(url).then((cached) => {
          if (cached) return cached;
          return fetch(event.request)
            .then((res) => {
              if (res && res.ok) cache.put(url, res.clone());
              return res;
            })
            .catch(() => new Response('', { status: 504 }));
        })
      )
    );
    return;
  }

  // 網頁導航請求（從主畫面冷啟動或重開時）：不依賴外部網路，直接由本機快取秒開
  if (event.request.mode === 'navigate' || url === self.registration.scope || url.endsWith('/hiking-gpx/')) {
    event.respondWith(
      caches.open(APP_CACHE).then(async (cache) => {
        const c1 = await cache.match('./index.html');
        if (c1) return c1;
        const c2 = await cache.match('./');
        if (c2) return c2;
        const c3 = await caches.match('./index.html', { ignoreSearch: true });
        if (c3) return c3;
        return fetch(event.request).catch(
          () => new Response('<h1>離線尚未快取完成，請連線開啟一次後再切飛航模式</h1>', {
            status: 503,
            headers: { 'Content-Type': 'text/html; charset=utf-8' }
          })
        );
      })
    );
    return;
  }

  // App Shell 靜態資源：Cache First（絕對確保回傳合法 Response，不使用 Promise || 串接）
  if (url.startsWith(self.location.origin)) {
    event.respondWith(
      caches.open(APP_CACHE).then(async (cache) => {
        const c1 = await cache.match(event.request, { ignoreSearch: true });
        if (c1) return c1;
        const c2 = await caches.match(event.request);
        if (c2) return c2;
        return fetch(event.request).catch(() => new Response('', { status: 404 }));
      })
    );
  }
});
