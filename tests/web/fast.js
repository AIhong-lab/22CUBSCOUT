// 打開網站更快（SPEC 附錄第 97 點）：新舊後端都要快、不重複打後端、章圖一定會出現、骨架按鈕不會白按。
// 後端每一趟故意等 DELAY 毫秒（模擬 Google 後端 1～3 秒）。測試資料一律虛構。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, devices } = require('playwright');
const { loadGas } = require('../gas-mock.js');

const ROOT = path.join(__dirname, '..', '..');
const GAS = 'https://script.google.com/macros/s/TEST/exec';
const PAGE = 'https://pages.test/web/';
const DELAY = 1200;
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const env = loadGas();
const r = env.ctx.setupCore_();
const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '團長' }).token;
env.api({ action: 'noticeSave', token: L, title: '測試公告甲', content: '集合時間改了', target: '全團' });
env.api({ action: 'unitImageSave', token: L, category: '技能章', unit: '嚮導', image: PNG });
// 公開的進程與章已搬到官網（附錄第 108 點）：系統裡公開看得到章圖的是分團頁的級別圖
env.api({ action: 'unitImageSave', token: L, category: '進程', unit: '羚羊', image: PNG });

const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8').replace(/^const GAS_URL = '[^']*';/m, `const GAS_URL = '${GAS}';`);

/** old＝舊後端（2026-12-01b：不認得 bundle，siteInfo 只回行事曆） */
async function session(mode, run, initScript) {
  const browser = await chromium.launch();
  const context = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  const page = await context.newPage();
  if (initScript) await page.addInitScript(initScript);
  const errors = [], calls = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('https://pages.test/**', (rt) => rt.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
  await page.route(GAS, async (rt) => {
    const req = JSON.parse(rt.request().postData());
    calls.push(req.action + (req.bundle ? '+bundle' : ''));
    if (mode.old) { delete req.bundle; if (req.action === 'publicHome') req.action = 'nope'; }
    await new Promise((ok) => setTimeout(ok, DELAY));
    rt.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: env.ctx.doPost({ parameter: {}, postData: { contents: JSON.stringify(req) } }).t });
  });
  try { await run({ page, calls, context }); } finally { await browser.close(); }
  assert.deepEqual(errors, [], '網頁沒有錯誤');
}
const timeTo = async (page, url, locator) => { await page.goto('about:blank'); const t = Date.now(); await page.goto(url); await page.locator(locator).first().waitFor(); return Date.now() - t; };
const count = (calls, a) => calls.filter((x) => x === a).length;

(async () => {
  // ═════ 舊後端：公告和行事曆同時問，不會排成一列（原本 PR 版約 2 倍後端時間） ═════
  for (const target of ['', '#notices']) {
    await session({ old: true }, async ({ page, calls }) => {
      const ms = await timeTo(page, PAGE + target, 'text=測試公告甲');
      assert.ok(ms < DELAY * 1.7, `舊後端 ${target || '首頁'}：公告要在約一趟後端時間內出現（實際 ${ms}ms）`);
      await page.waitForTimeout(DELAY + 300);
      assert.equal(count(calls, 'notices'), 1, '公告只問一次：' + calls);
      assert.ok(count(calls, 'siteInfo+bundle') + count(calls, 'siteInfo') <= 1, '行事曆只問一次：' + calls);
      assert.equal(count(calls, 'unitImages'), 1, '章圖只問一次：' + calls);
      assert.equal(await page.evaluate(() => localStorage.getItem('pubBundleOk')), null, '記住：後端還不支援一包');
    });
  }
  // 舊後端、只開首頁：章圖還是要讀到（家長登入後用；分團頁已搬到官網，附錄第 117 點）
  await session({ old: true }, async ({ page, calls }) => {
    await page.goto(PAGE + '#home');
    await page.waitForFunction(() => typeof unitImgs !== 'undefined' && !!unitImgs && Object.keys(unitImgs).length > 0, null, { timeout: DELAY * 4 });
    assert.equal(count(calls, 'unitImages'), 1);
  });

  // ═════ 新後端：第一次（不知道支援）三趟同時送；之後只送一趟 ═════
  await session({}, async ({ page, calls }) => {
    const ms1 = await timeTo(page, PAGE, 'text=測試公告甲');
    assert.ok(ms1 < DELAY * 1.7, `新後端第一次：${ms1}ms`);
    await page.waitForTimeout(DELAY + 300);
    assert.equal(await page.evaluate(() => localStorage.getItem('pubBundleOk')), '1', '記住：後端支援一包');
    calls.length = 0;
    await page.evaluate(() => { Object.keys(localStorage).filter((k) => k.startsWith('pub:')).forEach((k) => localStorage.removeItem(k)); });
    const ms2 = await timeTo(page, PAGE + '#notices', 'text=測試公告甲');
    assert.ok(ms2 < DELAY * 1.7, `新後端再開公佈欄：${ms2}ms`);
    await page.waitForTimeout(DELAY + 300);
    assert.deepEqual(calls, ['siteInfo+bundle'], '只打一趟後端：' + calls);
    // 新後端一包裡的章圖會用上
    await page.goto('about:blank');
    await page.goto(PAGE + '#home');
    await page.waitForFunction(() => typeof unitImgs !== 'undefined' && !!unitImgs && Object.keys(unitImgs).length > 0, null, { timeout: DELAY * 4 });
  });

  // 記住支援一包、後端卻退回舊版（例如還原部署）：公告仍然會出現
  await session({ old: true }, async ({ page }) => {
    await page.goto(PAGE + '#about');
    await page.evaluate(() => localStorage.setItem('pubBundleOk', '1'));
    await page.goto('about:blank');
    await page.goto(PAGE + '#notices');
    await page.locator('text=測試公告甲').first().waitFor({ timeout: DELAY * 5 });
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => localStorage.getItem('pubBundleOk')), null, '發現後端不支援，改回同時送');
  });

  // ═════ 骨架：程式還沒下載完時按了分團，程式跑起來後照著打開 ═════
  await session({}, async ({ page }) => {
    await page.goto(PAGE);
    await page.locator('#homeQuick').waitFor();
    assert.equal(await page.locator('#bootHome').count(), 0, '骨架已被真正的首頁換掉');
  });
  await session({}, async ({ page }) => {
    await page.goto(PAGE);
    await page.locator('#noticeCard, #infoBack').first().waitFor();
    assert.match(await page.locator('#app').innerText(), /公佈欄/);
  }, () => { window.__bootTap = 'notices'; });

  // 版面不跳動（CLS）：骨架和真正首頁的分團按鈕、登入按鈕在同一個位置
  {
    const browser = await chromium.launch();
    const context = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
    const page = await context.newPage();
    const cut = html.indexOf("<script>\n'use strict';\n// 後端網址在頁面最前面");
    assert.ok(cut > 0, '找得到主程式');
    const skelOnly = html.slice(0, cut) + '</body></html>';
    let body = skelOnly;
    await page.route('https://pages.test/**', (rt) => rt.fulfill({ contentType: 'text/html; charset=utf-8', body }));
    await page.route(GAS, (rt) => rt.abort());
    const boxes = async (sel) => page.$$eval(sel, (els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; }));
    await page.goto(PAGE);
    const a = await boxes('#bootHome .quick button');
    body = html;
    await page.goto('about:blank'); await page.goto(PAGE);
    await page.locator('#homeQuick').waitFor();
    const b = await boxes('#homeQuick button');
    assert.deepEqual(a, b, '骨架與真正首頁的按鈕位置一樣');
    // 真正的版面偏移分數（CLS）：從打開到首頁畫好
    await page.goto('about:blank');
    await page.addInitScript(() => { window.__cls = 0; new PerformanceObserver((l) => { l.getEntries().forEach((x) => { if (!x.hadRecentInput) window.__cls += x.value; }); }).observe({ type: 'layout-shift', buffered: true }); });
    await page.goto(PAGE);
    await page.locator('#homeQuick').waitFor();
    await page.waitForTimeout(1500);
    const cls = await page.evaluate(() => window.__cls);
    assert.ok(cls < 0.1, '版面偏移分數要小於 0.1（實際 ' + cls.toFixed(3) + '）');
    console.log('首頁版面偏移分數（CLS）', cls.toFixed(3));
    await browser.close();
  }

  // 骨架的無障礙：報讀軟體知道在載入中；按鈕不是死的（有 data-boot）
  const skel = html.slice(html.indexOf('<div id="bootHome"'), html.indexOf('<div id="bootLoading"'));
  assert.match(skel, /aria-busy="true"/);
  assert.match(skel, /role="status"/);
  assert.equal((skel.match(/data-boot=/g) || []).length, 2); // 兩個大按鈕：登入、新家長先看看（附錄第 117 點）
  assert.doesNotMatch(skel, /tabindex="-1"/);
  console.log('打開網站更快的網頁測試通過（舊後端同時送、新後端一趟、記住支援與否、章圖一定出現、骨架按鈕）');
})().catch((e) => { console.error(e); process.exit(1); });
