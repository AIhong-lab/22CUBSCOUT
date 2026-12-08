// 附錄第 117 點：進程與技能章只放官網、分團只在「加入我們」裡出現。
// 也是驗收截圖（設 SHOT_DIR 時存 390×844、1280×900 兩種寬度）。測試資料一律虛構。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { loadGas } = require('../gas-mock.js');
const { siteRoute } = require('./site-route.js');

const ROOT = path.join(__dirname, '..', '..');
const GAS = 'https://script.google.com/macros/s/TEST/exec';
const BASE = 'https://pages.test/';
const PAGE = BASE + 'web/';
const SHOT = process.env.SHOT_DIR || '';

const env = loadGas();
const setup = env.ctx.setupCore_();
const call = (token, action, data = {}) => env.api({ action, token, ...data });
const L = env.api({ action: 'register', code: setup.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
call(L, 'squadSave', { type: 'add', name: '一小隊' });
const v = env.api({ action: 'consentText' }).version;
assert.equal(env.api({ action: 'register', identity: '家長', childNames: ['測試小狼甲'], childSections: ['小狼'], username: 'mom01', password: 'mompass12', nickname: '測試媽媽', consentVersion: v, agree: true }).ok, true);
{
  const req = call(L, 'requestList').items[0];
  assert.equal(call(L, 'requestApprove', { requestId: req.requestId, mode: 'new', name: req.name, squad: '一小隊', joinDate: '2026-01-01' }).ok, true);
}
// 孩子開始做兩個技能章（家長畫面只列開始做的章）
{
  const cubId = call(L, 'cubList').cubs.find((c) => c.name === '測試小狼甲').cubId;
  const items = call(L, 'itemsTree').tree || null;
  const ids = ['B-嚮導-1', 'B-游泳-1'];
  const r = call(L, 'signoff', { cubIds: [cubId], itemIds: ids, date: '2026-11-01' });
  assert.equal(r.ok, true, JSON.stringify(r) + JSON.stringify(items && Object.keys(items)));
}

const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8').replace(/^const GAS_URL = '[^']*';/m, `const GAS_URL = '${GAS}';`);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctxOf = async (vp) => {
    const context = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.route(BASE + '**', siteRoute(html, GAS));
    await page.route(GAS, (rt) => rt.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: env.ctx.doPost({ parameter: {}, postData: { contents: rt.request().postData() } }).t }).catch(() => {}));
    return { context, page };
  };
  const noHScroll = async (page, label) => {
    const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(w[0] <= w[1], label + ' 沒有橫向捲動：' + w.join('/'));
  };

  for (const [tag, vp] of [['phone', { width: 390, height: 844 }], ['pc', { width: 1280, height: 900 }]]) {
    const { context, page } = await ctxOf(vp);
    const shot = async (n, full = true) => { if (SHOT) await page.screenshot({ path: path.join(SHOT, `117-${n}-${tag}.png`), fullPage: full }); };

    // ① 官網首頁：導覽列有「進程與技能章」，沒有五個分團
    await page.goto(BASE);
    await page.locator('#homeCal').waitFor();
    assert.equal(await page.locator('main .unit').count(), 0, '首頁沒有分團卡片');
    assert.deepEqual((await page.locator('#nav a').allTextContents()).map((t) => t.trim()), ['關於我們', '行事曆', '公佈欄', '活動報名', '進程與技能章', '活動花絮', '下載專區', '加入我們']);
    await noHScroll(page, '官網首頁');
    await shot('site-home');
    if (tag === 'phone') { await page.locator('.menu').click(); await shot('site-nav', false); await page.locator('.menu').click(); }
    // ② 加入我們：五個分團卡片、下面是年齡對照
    await page.goto(BASE + 'join/');
    await page.locator('#units .unit').first().waitFor();
    assert.equal(await page.locator('#units .unit').count(), 5);
    assert.match(await page.locator('#subtitle').innerText(), /從 5 歲到 26 歲/);
    await noHScroll(page, '加入我們');
    await shot('site-join');
    // 分團頁：導覽列亮「加入我們」、麵包屑、回加入我們、看這個分團的技能章
    await page.locator('#units .unit.u-cub').click();
    await page.waitForURL(/units\/cub\/$/);
    assert.equal(await page.locator('#nav a[aria-current]').getAttribute('data-p'), 'join');
    await page.locator('.crumb a', { hasText: '加入我們' }).waitFor();
    await page.locator('.backjoin a').waitFor();
    await page.locator('#unitProg').click();
    // ③ 進程與技能章（小狼）：技能章、分類、點開看章圖與合格標準
    await page.waitForURL(/progress\/cub\/#badges$/);
    await page.locator('#catBody details.badge').first().waitFor();
    assert.equal(await page.locator('#nav a[aria-current]').getAttribute('data-p'), 'progress');
    await noHScroll(page, '小狼技能章');
    await shot('site-cub-badges');
    await page.locator('#catGroups button[data-g=健身類]').click();
    const one = page.locator('#catBody details.badge').first();
    await one.locator('summary').click();
    assert.match(await one.innerText(), /技能章[\s\S]*合格標準/);
    await one.scrollIntoViewIfNeeded();
    await shot('site-badge-detail', false);
    await page.locator('#catTabs a[data-v=progress]').click();
    await page.locator('#catTabs a[data-v=progress][aria-current=true]').waitFor();
    await shot('site-cub-progress');
    // 稚齡
    await page.goto(BASE + 'progress/');
    await page.locator('.pickunit a.u-beaver').click();
    await page.waitForURL(/progress\/beaver\/$/);
    await page.locator('#catBody details.lv').first().waitFor();
    await shot('site-beaver-progress');
    await page.locator('#catTabs a[data-v=badges]').click();
    await page.locator('#catBody details.badge').first().waitFor();
    await shot('site-beaver-badges');
    // 童軍：直接顯示童軍總會公布的內容（附錄第 120 點）
    await page.goto(BASE + 'progress/scout/');
    await page.locator('#catBody details.lv').first().waitFor();
    assert.equal(await page.locator('#catWip').isHidden(), true);
    await shot('site-scout', false);

    // ④ 系統訪客首頁：兩個大按鈕；「我是新家長，先看看」到官網的加入我們
    await page.goto(PAGE);
    await page.locator('#homeQuick').waitFor();
    assert.deepEqual((await page.locator('#homeQuick button').allInnerTexts()).map((t) => t.trim()), ['我已經有帳號，登入', '我是新家長，先看看']);
    await noHScroll(page, '系統首頁');
    await shot('web-home', false);
    await page.locator('#homeQuick [data-go=join]').click();
    await page.waitForURL(/pages\.test\/join\/$/);
    // 骨架（程式還沒跑完）按「先看看」也直接到官網
    await page.goto('about:blank');
    await page.route(BASE + 'web/', (rt) => rt.fulfill({ contentType: 'text/html; charset=utf-8', body: html.replace("<script>\n'use strict';\n// 後端網址在頁面最前面", "<script type=\"text/plain\">\n// 後端網址在頁面最前面") }));
    await page.goto(PAGE);
    await page.locator('#bootHome [data-boot=join]').click();
    await page.waitForURL(/pages\.test\/join\/$/);
    await page.unroute(BASE + 'web/');
    // 舊網址導到官網對應頁（不是 404、不卡在載入中）
    for (const [h, re] of [['#progress', /progress\/cub\/$/], ['#badges', /progress\/cub\/#badges$/], ['#cub', /units\/cub\/$/], ['#beaver/badges', /progress\/beaver\/#badges$/], ['#scout', /units\/scout\/$/]]) {
      await page.goto('about:blank'); await page.goto(PAGE + h);
      await page.waitForURL(re);
      await page.locator('#content h1').first().waitFor();
    }

    // ⑤ 家長「孩子的進度」：只列開始做的章，連到官網看全部技能章與合格標準
    await page.goto(PAGE);
    await page.locator('#homeQuick [data-go=login]').click();
    await page.fill('input[name=username]', 'mom01'); await page.fill('input[name=password]', 'mompass12');
    await page.click('button[type=submit]');
    await page.locator('nav.tabs button[data-v=progress]').click();
    await page.locator('#pseg button[data-seg=badges]').click();
    await page.locator('#allBadges').waitFor();
    assert.equal(await page.locator('#app .badge').count(), 2, '只列開始做的兩個章');
    assert.match(await page.locator('#allBadges').innerText(), /還有 24 個技能章還沒開始。[\s\S]*看全部技能章與合格標準 ›/);
    assert.match(await page.locator('#allBadgesGo').getAttribute('href'), /^https:\/\/pages\.test\/progress\/cub\/#badges$/);
    await noHScroll(page, '家長孩子的進度');
    await shot('web-parent-badges');
    await context.close();
  }
  assert.deepEqual(errors, [], '頁面不可有 JavaScript 錯誤');
  await browser.close();
  console.log('官網進程與技能章、加入我們、系統首頁兩個大按鈕網頁測試通過');
})().catch((e) => { console.error(e); process.exit(1); });
