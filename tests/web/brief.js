// 團長交辦清單的網頁測試（SPEC 附錄第 96 點）：惡意碼注入、個資範本、記住我、離線點名開關、核對按鈕。測試資料一律虛構。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, devices } = require('playwright');
const { loadGas } = require('../gas-mock.js');
const { siteRoute } = require('./site-route.js');

const ROOT = path.join(__dirname, '..', '..');
const GAS = 'https://script.google.com/macros/s/TEST/exec';
const PAGE = 'https://pages.test/web/';
const BAD = '<img src=x onerror=__xss=1>'; // 姓名最多 30 字，所以用短的

async function open(env, run) {
  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8').replace(/^const GAS_URL = '[^']*';/m, `const GAS_URL = '${GAS}';`);
  const browser = await chromium.launch();
  const context = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('dialog', (d) => d.accept());
  await page.route('https://pages.test/**', siteRoute(html, GAS)); // 官網在根目錄（附錄第 108 點）
  await page.route(GAS, (rt) => rt.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: env.ctx.doPost({ parameter: {}, postData: { contents: rt.request().postData() } }).t }));
  const login = async (u, p) => {
    await page.locator('nav.tabs button[data-v=login]').click();
    assert.equal(await page.locator('input[name=remember]').isChecked(), false, '記住我預設不勾（附錄第 96 點）');
    await page.fill('input[name=username]', u); await page.fill('input[name=password]', p);
    await page.click('button[type=submit]');
  };
  const fresh = async () => { await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await page.goto('about:blank'); await page.goto(PAGE); await page.locator('nav.tabs button[data-v=login]').waitFor(); };
  try { await run({ page, login, fresh, text: () => page.locator('#app').innerText() }); } finally { await browser.close(); }
  assert.deepEqual(errors, [], '網頁沒有錯誤');
}

(async () => {
  // ═════ ① 個資說明還有【請填寫】：註冊的同意按鈕停用 ═════
  {
    const env = loadGas({ keepPlaceholders: true });
    const r = env.ctx.setupCore_();
    const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '團長' }).token;
    const cub = env.api({ action: 'cubSave', token: L, name: '測試小狼甲', squad: '', joinDate: '2025-03-01' });
    await open(env, async ({ page }) => {
      await page.goto(PAGE);
      await page.locator('nav.tabs button[data-v=login]').click();
      await page.getByText('我有綁定碼').click();
      await page.fill('input[name=code]', cub.code);
      await page.fill('input[name=childName]', '測試小狼甲');
      await page.click('button[type=submit]');
      await page.locator('input[name=username]').waitFor();
      await page.fill('input[name=username]', 'parent01'); await page.fill('input[name=password]', 'parentpass1'); await page.fill('input[name=password2]', 'parentpass1').catch(() => {});
      await page.fill('input[name=nickname]', '甲媽媽').catch(() => {});
      await page.click('button[type=submit]');
      await page.locator('#consentTodo').waitFor();
      assert.equal(await page.locator('input[name=agree]').isDisabled(), true);
      assert.equal(await page.locator('#f button[type=submit]').isDisabled(), true);
    });
  }

  // ═════ ⑦ 帳號檢查被限速時（回 available: null），家長、羅浮的註冊照樣能走到同意那一步（外部複檢） ═════
  {
    const env = loadGas();
    env.ctx.setupCore_();
    for (let i = 0; i < 31; i++) env.api({ action: 'usernameCheck', username: 'probe' + i });
    assert.equal(env.api({ action: 'usernameCheck', username: 'probe99' }).available, null, '已經在限速');
    await open(env, async ({ page, fresh }) => {
      await page.goto(PAGE);
      await page.locator('nav.tabs button[data-v=login]').click();
      await page.getByText('註冊新帳號').click();
      await page.locator('[data-id=家長]').click();
      await page.locator('form#f input[name=username]').waitFor();
      await page.locator('form#f input[type=text]').first().fill('測試小狼丙');
      await page.selectOption('form#f select[name=childSec]', '小狼');
      await page.fill('form#f input[name=nickname]', '小丙媽媽');
      await page.fill('form#f input[name=username]', 'newmom3');
      await page.fill('form#f input[name=password]', 'newmompass1'); await page.fill('form#f input[name=password2]', 'newmompass1');
      await page.click('form#f button[type=submit]');
      await page.locator('.consent').waitFor();
      await fresh();
      await page.locator('nav.tabs button[data-v=login]').click();
      await page.getByText('註冊新帳號').click();
      await page.locator('[data-id=羅浮本人]').click();
      await page.fill('input[name=selfName]', '測試羅浮甲');
      await page.fill('input[name=username]', 'rover01');
      await page.fill('input[name=password]', 'roverpass9'); await page.fill('input[name=password2]', 'roverpass9');
      await page.click('button[type=submit]');
      await page.locator('.consent').waitFor();
    });
  }

  // ═════ ③ 惡意碼：放進姓名、小隊、公告、活動、網站內容，打開各頁都不會執行 ═════
  const env = loadGas();
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '團長' + BAD }).token;
  const made = env.ctx.ensureDefaultAdmin_();
  const O = env.api({ action: 'login', username: made.username, password: made.password }).token;
  call(L, 'squadSave', { type: 'add', name: '小隊' + BAD.slice(0, 10) });
  const kid = call(L, 'cubSave', { name: '測試' + BAD, squad: '', joinDate: '2025-03-01' });
  assert.equal(kid.ok, true, JSON.stringify(kid));
  call(L, 'meetingSave', { lines: '2026-11-21 團集會' + BAD });
  call(O, 'noticeSave', { title: '公告' + BAD, content: '內容' + BAD, target: '全團' });
  call(O, 'eventSave', { title: '活動' + BAD, desc: BAD, date: '2026-12-12', endDate: '2026-12-12', regStart: '2026-11-10T08:00', regEnd: '2026-11-30T23:59', fee: 0, questions: [{ label: '題目' + BAD, type: 'choice', options: ['甲' + BAD, '乙'] }], targets: ['全團'] });
  call(O, 'siteContentSave', { about: '關於' + BAD, activity: BAD, fb: '' });
  const v = env.api({ action: 'consentText' }).version;
  env.api({ action: 'register', code: kid.code, childName: '測試' + BAD, username: 'parent01', password: 'parentpass1', nickname: '媽媽' + BAD, consentVersion: v });
  env.ctx.clearAllCaches_();
  await open(env, async ({ page, login, fresh, text }) => {
    const noXss = async (where) => { await page.waitForTimeout(300); assert.equal(await page.evaluate(() => window.__xss || 0), 0, where + '：不可以執行網頁裡的程式'); };
    await page.goto(PAGE);
    await page.getByText('公告<img', { exact: false }).first().waitFor();
    await noXss('公開首頁');
    for (const h of ['#notices', '#calendar', '#events', '#about']) { await page.goto('about:blank'); await page.goto(PAGE + h); await page.waitForTimeout(500); await noXss(h); }
    await fresh();
    await login('parent01', 'parentpass1');
    await page.getByText('測試<img', { exact: false }).first().waitFor();
    await noXss('家長首頁');
    for (const t of ['progress', 'mine']) { await page.locator(`nav.tabs button[data-v=${t}]`).click(); await page.waitForTimeout(400); await noXss('家長 ' + t); }
    await fresh();
    await login('leader01', 'leaderpass1');
    await page.locator('#adminQuick').waitFor();
    await noXss('後台首頁');
    for (const pg of ['cubs', 'roll', 'notices', 'events', 'calendar', 'requests']) { await page.evaluate((x) => goAdmin(x), pg); await page.waitForTimeout(500); await noXss('後台 ' + pg); }
    await page.evaluate((id) => goAdmin('cub', { cubId: id }), kid.cubId);
    await page.locator('#cubQuick').waitFor();
    await noXss('團員頁');
    assert.match(await text(), /測試<img src=x onerror/, '惡意碼當成文字顯示');

    // ═════ ⑧ 離線點名：可以關掉；登入過期時清除名單 ═════
    await page.evaluate(() => goAdmin('roll'));
    await page.locator('.roll3').first().waitFor();
    assert.ok(await page.evaluate(() => !!localStorage.getItem('rollCache')), '預設會暫存');
    assert.match(await text(), /登出時自動清除/);
    await page.evaluate(() => goAdmin('mine'));
    await page.locator('#offRollTog').click();
    await page.locator('#offRollCard', { hasText: '不會' }).waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('rollCache')), null, '關掉時清掉');
    await page.evaluate(() => goAdmin('roll'));
    await page.locator('.roll3').first().waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('rollCache')), null, '關掉後不再暫存');
    await page.evaluate(() => goAdmin('mine'));
    await page.locator('#offRollTog').click();
    await page.evaluate(() => goAdmin('roll'));
    await page.locator('.roll3').first().waitFor();
    assert.ok(await page.evaluate(() => !!localStorage.getItem('rollCache')));
    env.sheet('登入工作階段').data.splice(1); env.ctx.clearAllCaches_(); // 讓登入過期
    await page.evaluate(() => { pageCache.clear(); goAdmin('cubs'); });
    await page.locator('input[name=username]').waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('rollCache')), null, '登入過期時清掉名單');

    // ═════ ⑪ 童軍進程「核對中」：團長按核對完成後公開頁不再顯示 ═════
    await fresh();
    await page.goto('about:blank'); await page.goto(PAGE + '#scout/progress');
    await page.waitForURL(/progress\/scout\/$/); // 轉到官網（附錄第 108 點）
    // 核對完成前也直接顯示童軍總會公布的內容，上面有一行說明（附錄第 120 點）
    await page.locator('#catBody details.lv').first().waitFor();
    assert.equal(await page.locator('#catWip').isHidden(), true);
    assert.equal(await page.locator('#catVerify').isVisible(), true);
    await fresh();
    await login(made.username, made.password);
    await page.locator('#allGrid').waitFor();
    await page.locator('#secBtn').click(); await page.locator('.sheet [data-ctx="童軍"]').click();
    await page.locator('#secBtn', { hasText: '童軍' }).waitFor();
    await page.evaluate(() => goAdmin('items'));
    await page.locator('#verify').click();
    await page.getByText('已核對').first().waitFor();
    await fresh();
    await page.goto('about:blank'); await page.goto(PAGE + '#scout/progress');
    await page.waitForURL(/progress\/scout\/$/);
    await page.locator('#catBody details.lv').first().waitFor();
    await page.waitForTimeout(1500); // 等背景更新
    assert.equal(await page.locator('#catVerify').isHidden(), true, '核對完成後不顯示核對中');
    assert.equal(await page.locator('#catWip').isHidden(), true, '核對完成後顯示內容，不是整理中');
  });
  console.log('團長交辦清單網頁測試通過（惡意碼注入、個資範本、記住我、離線點名開關與過期清除、核對完成）');
})().catch((e) => { console.error(e); process.exit(1); });
