// 上線準備（SPEC 附錄第 113 點）：web/#signup 直接到註冊、登入頁連到註冊教學、集會名稱整理建議、官網建議文字。測試資料一律虛構。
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
  const made = env.ctx.ensureDefaultAdmin_();
  // 舊資料：名稱開頭多了「-迄日」的集會，和一場正常的
  call(L, 'meetingSave', { lines: '2026-11-07 樹屋親子露營\n2026-11-08 團集會' });
  const bad = env.rows('集會行事曆').find((x) => x[2] === '樹屋親子露營')[0];
  call(L, 'meetingSave', { meetingId: bad, name: '-2026/11/08 樹屋親子露營' });
  assert.equal(env.rows('集會行事曆').find((x) => x[0] === bad)[2], '-2026/11/08 樹屋親子露營');

  // 一位有家長註冊、一位還沒有
  call(L, 'squadSave', { type: 'add', name: '一小隊' });
  const a = call(L, 'cubSave', { name: '測試小狼甲', squad: '一小隊', joinDate: '2025-01-01' });
  call(L, 'cubSave', { name: '測試小狼乙', squad: '一小隊', joinDate: '2025-01-01' });
  const v = env.api({ action: 'consentText' }).version;
  assert.equal(env.api({ action: 'register', code: a.code, childName: '測試小狼甲', username: 'wolfmom', password: 'wolfmompass1', nickname: '小狼甲媽媽', consentVersion: v }).ok, true);

  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8').replace(/^const GAS_URL = '[^']*';/m, `const GAS_URL = '${GAS}';`);
  const browser = await chromium.launch();
  const errors = [];
  const ctxOf = async (vp) => {
    const context = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.route('https://pages.test/**', (rt) => rt.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
    await page.route(GAS, (rt) => {
      const body = env.ctx.doPost({ parameter: {}, postData: { contents: rt.request().postData() } }).t;
      rt.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body }).catch(() => {});
    });
    page.on('dialog', (d) => d.accept());
    return { context, page };
  };
  const login = async (page, u, p) => {
    await page.goto(PAGE + '#login');
    await page.locator('input[name=username]').waitFor();
    await page.fill('input[name=username]', u); await page.fill('input[name=password]', p);
    await page.click('button[type=submit]');
    await page.waitForFunction(() => typeof state !== 'undefined' && state.me && state.mode === 'admin');
  };

  // ① 註冊教學的「開始註冊」：web/#signup 直接打開選身分；登入頁有教學連結
  let { context, page } = await ctxOf({ width: 390, height: 844 });
  await page.goto(PAGE + '#signup');
  await page.locator('[data-id="家長"]').waitFor();
  assert.match(await page.locator('#app h2').first().innerText(), /註冊第 1 步/);
  await page.goto('about:blank');
  await page.goto(PAGE + '#login');
  await page.locator('#signup').waitFor();
  assert.equal(await page.locator('#regHelp').getAttribute('href'), 'https://pages.test/join/register/');
  await context.close();

  // ② 行事曆：名稱開頭多出「-迄日」的集會列在「名稱需要整理」，按「整理」先填好建議，按儲存才改
  ({ context, page } = await ctxOf({ width: 390, height: 844 }));
  await login(page, 'leader01', 'leaderpass1');
  await page.evaluate(() => goAdmin('calendar'));
  await page.locator('#nameFix').waitFor();
  assert.equal(await page.locator('#nameFix [data-fix]').count(), 1, '只有名稱有問題的那一場');
  await page.locator('#nameFix [data-fix]').click();
  assert.equal(await page.locator('#me input[name=name]').inputValue(), '樹屋親子露營');
  assert.equal(await page.locator('#me input[name=note]').inputValue(), '至 2026-11-08');
  assert.equal(env.rows('集會行事曆').find((x) => x[0] === bad)[2], '-2026/11/08 樹屋親子露營', '按儲存前不改');
  await page.locator('#me button[type=submit]').click();
  await page.waitForFunction(() => !document.querySelector('#nameFix'));
  const row = env.rows('集會行事曆').find((x) => x[0] === bad);
  assert.deepEqual([row[2], row[3]], ['樹屋親子露營', '至 2026-11-08']);
  // 團員名單：只看還沒有家長註冊的
  await page.evaluate(() => goAdmin('cubs'));
  await page.locator('#nobind').waitFor();
  assert.match(await page.locator('label:has(#nobind)').innerText(), /共 1 位/);
  assert.equal(await page.locator('#list [data-nobind]').count(), 1);
  await page.check('#nobind');
  assert.deepEqual(await page.locator('#list .list-row .t').allInnerTexts(), ['測試小狼乙']);
  await context.close();

  // ③ 官網設定：空白的欄位填入建議文字，已寫的不動；按儲存前不寫入
  ({ context, page } = await ctxOf({ width: 1280, height: 900 }));
  await login(page, made.username, made.password);
  await page.evaluate(() => goAdmin('website'));
  await page.locator('#oedit').waitFor();
  await page.fill('#ot-tagline', '自己寫的標語');
  await page.fill('#oi-contact', '');
  await page.click('#otSuggest');
  assert.equal(await page.locator('#ot-tagline').inputValue(), '自己寫的標語', '已經寫的不動');
  assert.match(await page.locator('#oi-contact').inputValue(), /FB 粉絲專頁/);
  assert.equal((env.rows('網站內容').find((x) => x[0] === 'official') || [])[1] || '', '', '按儲存前不寫入');
  await page.click('#fo button[type=submit]');
  await page.getByText('已儲存。官網重新整理後就會更新。').waitFor();
  const saved = JSON.parse(env.rows('網站內容').find((x) => x[0] === 'official')[1]);
  assert.equal(saved.text.tagline, '自己寫的標語');
  assert.match(saved.info.contact.text, /FB 粉絲專頁/);
  await context.close();

  assert.deepEqual(errors, []);
  await browser.close();
  console.log('上線準備網頁測試通過（#signup、註冊教學連結、集會名稱整理、官網建議文字）');
})().catch((e) => { console.error(e); process.exit(1); });
