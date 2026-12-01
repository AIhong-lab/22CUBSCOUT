/**
 * Service Worker（PWA，SPEC 附錄第 62、97 點）：讓網站可以「加入主畫面」，並把網頁本身存在手機裡。
 * - 只處理同一個網站的 GET（網頁、圖示、manifest）；呼叫 Google 後端的 API（POST、別的網域）完全不經過這裡，
 *   所以孩子的資料、登入、點名、報名都不會被存進快取，也不會吃到快取。
 * - 網頁用「有舊版就立刻給舊版，同時在背景下載新版」（stale-while-revalidate）。
 *   手機網路慢的時候不用再空等連線；背景下載到的新版和剛打開的不一樣時，通知網頁顯示「網站有新版本」，
 *   使用者按了就換，不按的話下次打開就是新版。沒有舊版（第一次）才等網路。
 * - 後端版本提醒看的是這份網頁裡的 APP_VERSION 和登入後 API 的 serverVersion，不靠這裡判斷。
 * - 改了這個檔案要把 VERSION 加 1，舊快取才會清掉（activate 時刪掉其他版本的 22cub- 快取）。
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

/** 告訴剛打開的那一頁：背景已經下載到新版 */
async function tellNewVersion(clientId) {
  // 剛打開的頁面可能還沒準備好（拿不到）：等一下再找，最多約 10 秒
  for (let i = 0; i < 20; i++) {
    const c = clientId ? await self.clients.get(clientId) : null;
    const list = c ? [c] : (clientId ? [] : await self.clients.matchAll({ type: 'window' }));
    if (list.length) { list.forEach((x) => x.postMessage({ type: 'new-version' })); return; }
    await new Promise((ok) => setTimeout(ok, 500));
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return; // API 與外部網址：不處理
  if (req.mode === 'navigate') {
    const hitP = caches.match('./', { cacheName: CACHE });
    // 背景下載新版；複製回應要在交給網頁之前做（網頁讀完內容後就不能再複製）
    const network = fetch(req).then((res) => {
      if (!res || !res.ok || res.type !== 'basic') return { res, saved: Promise.resolve() };
      const forCache = res.clone(), forCompare = res.clone();
      const saved = (async () => {
        const c = await caches.open(CACHE);
        // 比對用的舊版要另外從快取拿一份：給網頁的那一份會被網頁讀掉
        const old = await c.match('./');
        if (!old) return c.put('./', forCache);
        const [oldText, newText] = await Promise.all([old.text(), forCompare.text()]);
        await c.put('./', forCache);
        if (oldText !== newText) await tellNewVersion(e.resultingClientId || e.clientId);
      })().catch(() => {});
      return { res, saved };
    });
    // 背景更新（存快取、通知）要做完，否則手機可能在回應之後就把這個 worker 停掉
    e.waitUntil(network.then((n) => n.saved).catch(() => {}));
    e.respondWith(hitP.then(async (hit) => {
      if (hit) return hit;
      try { return (await network).res; } catch (err) { return Response.error(); }
    }));
    return;
  }
  // 圖示、manifest：先用快取，沒有才連網
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
});
