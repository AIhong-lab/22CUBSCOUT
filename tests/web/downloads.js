// 下載專區要登入（SPEC 附錄第 110 點）：沒登入時請他登入，登入後直接打開下載專區；審核中的人看不到檔案。測試資料一律虛構。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { loadGas } = require('../gas-mock.js');
const Logic = require('../../gas/Logic.js');

const ROOT = path.join(__dirname, '..', '..');
const GAS = 'https://script.google.com/macros/s/TEST/exec';
const PAGE = 'https://pages.test/web/';
const SHOT = process.env.SHOT_DIR;

(async () => {
  const env = loadGas();
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
  const made = env.ctx.ensureDefaultAdmin_();
  const O = env.api({ action: 'login', username: made.username, password: made.password }).token;
  const v = env.api({ action: 'consentText' }).version;
  call(L, 'squadSave', { type: 'add', name: '一小隊' });
  const k = call(L, 'cubSave', { name: '測試小狼甲', squad: '一小隊', joinDate: '2025-01-01' });
  env.api({ action: 'register', code: k.code, childName: '測試小狼甲', username: 'wolfmom', password: 'wolfmompass1', nickname: '小狼媽媽', consentVersion: v });
  const off = Logic.defaultOfficial();
  off.downloads = [{ title: '入團報名表', note: '印出來填', url: 'https://drive.google.com/file/d/example/view' }];
  assert.equal(call(O, 'officialSave', { official: off }).ok, true);

  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8').replace(/^const GAS_URL = '[^']*';/m, `const GAS_URL = '${GAS}';`);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('https://pages.test/**', (rt) => rt.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
  await page.route(GAS, (rt) => {
    const body = env.ctx.doPost({ parameter: {}, postData: { contents: rt.request().postData() } }).t;
    rt.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body }).catch(() => {});
  });

  // 從官網的「登入後查看」進來（web/#downloads）：沒登入只看到請登入，沒有檔案
  await page.goto(PAGE + '#downloads');
  await page.locator('#dlLogin').waitFor();
  assert.ok(!/入團報名表/.test(await page.locator('#app').innerText()), '沒登入看不到檔案');
  if (SHOT) await page.screenshot({ path: path.join(SHOT, 'downloads-guest-390.png'), fullPage: true });
  await page.click('#dlLogin');
  await page.fill('input[name=username]', 'wolfmom'); await page.fill('input[name=password]', 'wolfmompass1');
  await page.click('button[type=submit]');
  // 登入後直接回到下載專區
  await page.locator('#dlCard a', { hasText: '開啟檔案' }).first().waitFor();
  assert.match(await page.locator('#dlCard').innerText(), /入團報名表[\s\S]*印出來填/);
  assert.equal(await page.locator('#dlCard a[href^="https://drive.google.com/"]').count(), 1);
  if (SHOT) await page.screenshot({ path: path.join(SHOT, 'downloads-parent-390.png'), fullPage: true });
  // 「我的」頁也有入口
  await page.locator('nav.tabs button[data-v=mine]').click();
  await page.locator('#dlGo').click();
  await page.locator('#dlCard a', { hasText: '開啟檔案' }).first().waitFor();

  assert.deepEqual(errors, []);
  await browser.close();
  console.log('下載專區網頁測試通過（沒登入請登入、登入後直接打開、我的頁入口）');
})().catch((e) => { console.error(e); process.exit(1); });
