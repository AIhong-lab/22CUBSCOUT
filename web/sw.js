/**
 * Service Worker（PWA，SPEC 附錄第 62、97 點）：讓網站可以「加入主畫面」，並把網頁本身存在手機裡。
 * - 只處理同一個網站的 GET（網頁、圖示、manifest）；呼叫 Google 後端的 API（POST、別的網域）完全不經過這裡，
 *   所以孩子的資料不會被存進快取。
 * - 網頁用「有舊版就立刻給舊版，同時在背景下載新版」（stale-while-revalidate）。
 *   手機網路慢的時候不用再空等連線；下次打開就是新版。沒有舊版（第一次）才等網路。
 * - 後端版本提醒看的是這份網頁裡的 APP_VERSION 和登入後 API 的 serverVersion，不靠這裡判斷。
 * - 改了這個檔案要把 VERSION 加 1，舊快取才會清掉。
 */
const VERSION = 'v3';
const CACHE = '22cub-' + VERSION;
const SHELL = ['./', './manifest.json', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('22cub-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return; // API 與外部網址：不處理
  if (req.mode === 'navigate') {
    const opened = caches.open(CACHE);
    const network = fetch(req).then((res) => {
      if (res && res.ok) opened.then((c) => c.put('./', res.clone()));
      return res;
    });
    // 背景更新要做完，否則手機可能在回應之後就把這個 worker 停掉
    e.waitUntil(network.catch(() => {}));
    e.respondWith(opened.then(async (c) => {
      const hit = await c.match('./');
      if (hit) return hit;
      try { return await network; } catch (err) { return Response.error(); }
    }));
    return;
  }
  // 圖示、manifest：先用快取，沒有才連網
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
});
