// 實測回報修正的網頁測試（SPEC 附錄第 102 點）：登出馬上生效、舊請求過期不會清掉新的登入、換頁後舊的讀取不會蓋掉新畫面、
// 分團要自己選、服務員沒填孩子時沒有第 3 步、羅浮本人沒有「新增孩子」、首頁公告的說明、級別名稱。測試資料一律虛構。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { loadGas } = require('../gas-mock.js');

const ROOT = path.join(__dirname, '..', '..');
const GAS = 'https://script.google.com/macros/s/TEST/exec';
const PAGE = 'https://pages.test/web/';

(async () => {
  const env = loadGas();
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
  call(L, 'cubSave', { name: '測試小狼甲', squad: '', joinDate: '2025-01-01' });
  call(L, 'meetingSave', { lines: '2026-11-14 團集會' });
  assert.equal(call(L, 'noticeSave', { title: '小狼的公告', content: '只給幼童軍' }).ok, true); // 分團公告（不是全團）
  const rv = env.api({ action: 'consentText', audience: '羅浮本人' }).version;
  assert.equal(env.api({ action: 'register', identity: '羅浮本人', selfName: '測試羅浮甲', username: 'rover01', password: 'rover01pass1', nickname: '測試羅浮甲', consentVersion: rv }).ok, true);

  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8').replace(/^const GAS_URL = '[^']*';/m, `const GAS_URL = '${GAS}';`);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('dialog', (d) => d.accept());
  await page.route('https://pages.test/**', (rt) => rt.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
  let slow = {}; // 動作 → 延遲毫秒（'*'＝全部）
  await page.route(GAS, async (rt) => {
    const post = rt.request().postData();
    let a = ''; try { a = JSON.parse(post).action; } catch (e) {}
    const ms = slow[a] || slow['*'] || 0;
    if (ms) await new Promise((ok) => setTimeout(ok, ms));
    const body = env.ctx.doPost({ parameter: {}, postData: { contents: post } }).t;
    rt.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body }).catch(() => {});
  });
  const text = () => page.locator('#app').innerText();
  const login = async (u, p) => {
    await page.locator('nav.tabs button[data-v=login]').click();
    await page.fill('input[name=username]', u); await page.fill('input[name=password]', p);
    await page.click('button[type=submit]');
  };
  const fresh = async () => { await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await page.goto('about:blank'); await page.goto(PAGE); await page.locator('nav.tabs button[data-v=login]').waitFor(); };

  // ① 首頁只放全團公告：有分團公告時講清楚去哪裡看
  await page.goto(PAGE);
  await page.locator('#noticeCard').waitFor();
  assert.match(await page.locator('#noticeCard').innerText(), /目前沒有全團公告。各分團另有 1 則公告/);
  // 導覽按鈕有文字標籤
  assert.equal(await page.locator('nav.tabs button[data-v=home]').getAttribute('aria-label'), '首頁');
  // 級別名稱
  assert.deepEqual(await page.evaluate(() => [lvName('狼'), lvName('初級'), lvName('長城'), lvName('剛入團'), idName('小狼'), idName('家長')]), ['狼級', '初級', '長城', '剛入團', '幼童軍', '家長']);

  // ② 註冊：分團要自己選；服務員沒填孩子就沒有第 3 步
  await page.locator('nav.tabs button[data-v=login]').click();
  await page.click('#signup');
  await page.locator('[data-id=家長]').click();
  await page.fill('#kidBox input[name=child]', '測試小狼乙');
  await page.fill('form#f input[name=nickname]', '小乙媽媽');
  await page.fill('form#f input[name=username]', 'newmom9');
  await page.fill('form#f input[name=password]', 'newmompass1'); await page.fill('form#f input[name=password2]', 'newmompass1');
  assert.equal(await page.locator('#kidBox select[name=childSec]').inputValue(), '', '不替家長預設分團');
  await page.click('form#f button[type=submit]');
  await page.getByText('請選擇分團').waitFor();
  await page.locator('#back').click();
  await page.locator('[data-id=服務員]').click();
  assert.match(await page.locator('#su2h').innerText(), /註冊第 2 步/);
  assert.equal((await page.locator('#su2go').innerText()).trim(), '送出申請');
  await page.locator('#wk').check();
  assert.match(await page.locator('#su2h').innerText(), /註冊第 2 步/);
  assert.equal((await page.locator('#su2go').innerText()).trim(), '下一步');

  // ③ 登出馬上生效（後端很慢也不用等）；按鈕處理中有標示
  await fresh();
  await login('leader01', 'leaderpass1');
  await page.locator('#hdrLogout').waitFor();
  const t1 = await page.evaluate(() => store.get('token'));
  slow = { '*': 2500 };
  await page.locator('#hdrLogout').click();
  await page.getByText('已登出。').waitFor({ timeout: 1000 });
  // 馬上再登入：登入按鈕顯示處理中；之前那一趟登出回來時，不可以把新的登入清掉
  await page.fill('input[name=username]', 'leader01'); await page.fill('input[name=password]', 'leaderpass1');
  await page.click('button[type=submit]');
  assert.equal(await page.locator('form#f button[type=submit]').getAttribute('aria-busy'), 'true');
  await page.locator('#hdrLogout').waitFor({ timeout: 15000 });
  slow = {};
  // ④ 用舊憑證送出的請求回「登入過期」：不清掉現在的登入、不跳回登入畫面
  const res = await page.evaluate(async (old) => {
    const cur = store.get('token');
    store.set('token', old, false);
    const p = apiRaw('me').then(() => 'ok', (e) => e.code);
    store.set('token', cur, false);
    return [await p, store.get('token') === cur];
  }, t1);
  assert.deepEqual(res, ['SESSION_EXPIRED', true]);
  assert.ok(await page.locator('#hdrLogout').count(), '還在後台');

  // ⑤ 換頁後，舊畫面的讀取回來時不可以蓋掉新畫面
  if (await page.locator('#secBtn').count() && !(await page.locator('nav.tabs button[data-v=roll]').count())) { /* 全團模式沒有點名 */ }
  await page.locator('nav.tabs button[data-v=roll]').waitFor();
  await page.evaluate(() => pageCache.clear());
  slow = { meetingList: 2000 };
  await page.locator('nav.tabs button[data-v=roll]').click();
  await page.waitForTimeout(100);
  await page.locator('nav.tabs button[data-v=cubs]').click();
  await page.getByText('測試小狼甲').first().waitFor();
  const before = await text();
  await page.waitForTimeout(2600);
  assert.equal(await text(), before, '點名頁的資料晚到，不會蓋掉團員頁');
  slow = {};

  // ⑥ 羅浮本人：等群長審核；「我的」沒有新增孩子
  await fresh();
  await login('rover01', 'rover01pass1');
  await page.getByText('審核中').first().waitFor();
  assert.ok(!/孩子/.test(await text()), '羅浮本人的畫面不出現「孩子」');
  await page.locator('nav.tabs button[data-v=mine]').click();
  await page.getByText('只看自己的紀錄').waitFor();
  assert.equal(await page.locator('#fr').isVisible(), false, '沒有新增孩子的表單');
  assert.equal(await page.locator('#plineCard').count(), 0, '暫停使用 LINE 官方帳號時不顯示連結 LINE（附錄第 122 點）');

  // ⑦ 有登入憑證時直接打開公開首頁：不再寫「登入」
  await page.goto('about:blank'); await page.goto(PAGE + '#home');
  await page.locator('#homeQuick').waitFor();
  assert.match(await page.locator('nav.tabs button[data-v=login]').innerText(), /我的頁面/);
  await page.locator('nav.tabs button[data-v=login]').click();
  await page.getByText('審核中').first().waitFor();

  assert.deepEqual(errors, []);
  await browser.close();
  console.log('實測回報修正網頁測試通過（登出、過期舊請求、換頁競態、註冊分團、羅浮本人、首頁公告）');
})().catch((e) => { console.error(e); process.exit(1); });
