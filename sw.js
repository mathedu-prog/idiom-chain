/* ═══════════════════════════════════════════════════════════════
   成語接龍 — Service Worker
   · 以 VERSION 命名快取；每次發佈由 build.py --bump 自動遞增，
     已安裝的使用者才會收到「有新版本可用．立即更新」提示。
   · 頁面導覽：網路優先，離線時退回快取。
   · 靜態資源：先回快取，同時在背景更新（stale-while-revalidate）。
   · activate 時清除所有舊版本快取。
   ═══════════════════════════════════════════════════════════════ */
const VERSION = 'v10';
const CACHE = 'idiom-chain-' + VERSION;

// 預先快取的核心檔案（相對路徑，部署在子目錄 /<repo>/ 也能運作）
const CORE = [
  './',
  './index.html',
  './manifest.json',
  './install.html',
  './qr-install.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

// 允許快取的跨網域資源：Google Fonts（離線時仍能顯示相同字體）
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      // 逐一加入並各自攔截錯誤：單一檔案失敗不會讓整個安裝失敗
      return Promise.all(CORE.map(function (url) {
        return cache.add(new Request(url, { cache: 'reload' })).catch(function () { /* 略過 */ });
      }));
    })
    // 不自動 skipWaiting：等使用者在畫面上按「立即更新」，才由頁面送出 SKIP_WAITING
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k.indexOf('idiom-chain-') === 0 && k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('message', function (event) {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  var sameOrigin = url.origin === self.location.origin;
  var isFont = FONT_HOSTS.indexOf(url.hostname) >= 0;
  if (!sameOrigin && !isFont) return;

  // 頁面導覽：網路優先，失敗（離線）時退回快取
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () { /* 略過 */ });
        return res;
      }).catch(function () {
        return caches.match(req, { ignoreSearch: true }).then(function (hit) {
          return hit || caches.match('./index.html') || caches.match('./');
        });
      })
    );
    return;
  }

  // 靜態資源：先回快取，背景更新
  event.respondWith(
    caches.match(req).then(function (hit) {
      var network = fetch(req).then(function (res) {
        if (res && (res.status === 200 || res.type === 'opaque')) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () { /* 略過 */ });
        }
        return res;
      }).catch(function () { return hit; });
      return hit || network;
    })
  );
});
