// 雕琢的網頁測試（SPEC 附錄第 86 點）：註冊先檢查帳號、批次核准、一次回報多項、小隊長點名、離線點名。測試資料一律虛構。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, devices } = require('playwright');
const { loadGas } = require('../gas-mock.js');

const ROOT = path.join(__dirname, '..', '..');
const GAS = 'https://script.google.com/macros/s/TEST/exec';
const PAGE = 'https://pages.test/web/';

(async () => {
  const env = loadGas(); // 模擬時間 2026-11-14
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
  const made = env.ctx.ensureDefaultAdmin_();
  const O = env.api({ action: 'login', username: made.username, password: made.password }).token;
  const inv = call(O, 'inviteCreate', { section: '童軍', role: '團長', title: '團長', name: '童軍團長' });
  const S = env.api({ action: 'register', code: inv.code, childName: '', username: 'scoutlead', password: 'scoutleadpass1', nickname: '童軍團長' }).token;
  call(L, 'squadSave', { type: 'add', name: '一小隊' });
  const v = env.api({ action: 'consentText' }).version;
  const kid = call(L, 'cubSave', { name: '測試小狼甲', squad: '一小隊', joinDate: '2025-01-01' });
  call(L, 'cubSave', { name: '測試小狼乙', squad: '一小隊', joinDate: '2025-01-01' });
  env.api({ action: 'register', code: kid.code, childName: '測試小狼甲', username: 'mom01', password: 'mom01pass12', nickname: '小甲媽媽', consentVersion: v });
  call(L, 'meetingSave', { lines: '2026-11-14 團集會' });
  // 童軍：小隊長的本人帳號
  call(S, 'squadSave', { type: 'add', name: '老鷹小隊' });
  const sa = call(S, 'cubSave', { name: '測試童軍甲', squad: '老鷹小隊', joinDate: '2025-01-01' });
  const sb = call(S, 'cubSave', { name: '測試童軍乙', squad: '老鷹小隊', joinDate: '2025-01-01' });
  const SP = env.api({ action: 'register', code: sa.code, childName: '測試童軍甲', username: 'smom01', password: 'smom01pass12', nickname: '童甲媽媽', consentVersion: v }).token;
  call(SP, 'parentCreateScoutAccount', { cubId: sa.cubId, username: 'kid_scout', password: 'kidpass12' });
  env.sheet('小狼名單').data.find((x) => x[0] === sa.cubId)[10] = '小隊長';
  call(S, 'meetingSave', { lines: '2026-11-14 團集會' });
  const evr = call(O, 'eventSave', { title: '冬季露營', desc: '兩天一夜', date: '2026-12-12', endDate: '2026-12-13', regStart: '2026-11-10T08:00', regEnd: '2026-11-30T23:59', fee: 0, questions: [], targets: ['全團'] });
  assert.equal(evr.ok, true, JSON.stringify(evr));
  env.ctx.clearAllCaches_();

  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8').replace(/^const GAS_URL = '[^']*';/m, `const GAS_URL = '${GAS}';`);
  const browser = await chromium.launch();
  const context = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [], dialogs = [];
  let down = false; // 模擬沒有網路（後端連不上，網頁本身還在）
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('dialog', (d) => { dialogs.push(d.message()); d.accept(); });
  await page.route('https://pages.test/**', (rt) => rt.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
  await page.route(GAS, (rt) => {
    if (down) return rt.abort('internetdisconnected');
    const body = env.ctx.doPost({ parameter: {}, postData: { contents: rt.request().postData() } }).t;
    rt.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body });
  });
  const text = () => page.locator('#app').innerText();
  const login = async (u, p) => {
    await page.locator('nav.tabs button[data-v=login]').click();
    await page.fill('input[name=username]', u); await page.fill('input[name=password]', p);
    await page.click('button[type=submit]');
  };
  const logout = async () => { await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await page.goto('about:blank'); await page.goto(PAGE); await page.locator('nav.tabs button[data-v=login]').waitFor(); };
  const noHScroll = async (what) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), what + '：不可以左右捲動');

  // ═════ 註冊第 2 步就知道帳號被用過（不用等到同意個資之後） ═════
  await page.goto(PAGE);
  await page.locator('nav.tabs button[data-v=login]').click();
  await page.getByText('註冊新帳號').click();
  await page.locator('[data-id=家長]').click();
  await page.locator('button', { hasText: '下一步' }).first().click().catch(() => {});
  await page.locator('form#f input[name=username]').waitFor();
  await page.locator('form#f input[type=text]').first().fill('測試小狼丙');
  await page.selectOption('form#f select[name=childSec]', '小狼');
  await page.fill('form#f input[name=nickname]', '小丙媽媽');
  await page.fill('form#f input[name=username]', 'leader01');
  await page.fill('form#f input[name=password]', 'newmompass1'); await page.fill('form#f input[name=password2]', 'newmompass1');
  await page.click('form#f button[type=submit]');
  await page.getByText('這個帳號名稱已經有人使用').waitFor();
  assert.equal(await page.locator('form#f input[name=password]').inputValue(), 'newmompass1', '密碼還在，不用重打');
  await page.fill('form#f input[name=username]', 'newmom3');
  await page.click('form#f button[type=submit]');
  await page.locator('.consent').waitFor();
  await page.locator('input[name=agree]').check();
  await page.click('button[type=submit]');
  await page.getByText('審核中').first().waitFor();
  env.api({ action: 'register', identity: '家長', childNames: ['測試小狼丁'], childSections: ['小狼'], username: 'newmom4', password: 'newmom4pass1', nickname: '小丁媽媽', consentVersion: v, agree: true });
  await logout();

  // ═════ 家長：一次回報多項 ═════
  await login('mom01', 'mom01pass12');
  await page.locator('.hero').waitFor();
  await page.evaluate(() => { state.seg = 'map'; state.view = 'progress'; renderParent(true); });
  await page.locator('[data-repmany]').first().click();
  await page.locator('.sheet [data-rm]').nth(0).check(); await page.locator('.sheet [data-rm]').nth(1).check();
  await page.fill('.sheet #rmNote', '週末在家完成');
  await page.locator('.sheet #rmOk').click();
  await page.getByText('已回報 2 項').waitFor();
  assert.deepEqual(env.rows('完成紀錄').map((x) => [x[4], x[6]]), [['週末在家完成', '待確認'], ['週末在家完成', '待確認']]);
  await logout();

  // ═════ 團長：批次核准、家長回報只有確認、行事曆的「⋯ 其他」 ═════
  await login('leader01', 'leaderpass1');
  await page.locator('#adminQuick').waitFor();
  await page.evaluate(() => goAdmin('requests'));
  await page.locator('#batchOk').waitFor();
  await noHScroll('帳號申請');
  await page.locator('#batchOk').click();
  await page.locator('.sheet #bNew').waitFor(); // 先看清單再確認（附錄第 114 點）
  await page.locator('.sheet #bGo').click();
  await page.getByText('目前沒有新的申請，辛苦了！').waitFor();
  assert.deepEqual(env.rows('小狼名單').filter((x) => /丙|丁/.test(x[1])).map((x) => [x[1], x[7]]), [['測試小狼丙', '在團'], ['測試小狼丁', '在團']]);
  await page.evaluate(() => goAdmin('reports'));
  await page.locator('#repOk').waitFor();
  assert.equal(await page.locator('#repNo').count(), 0, '沒有退回按鈕');
  assert.match(await text(), /童軍以鼓勵為主/);
  await page.evaluate(() => goAdmin('calendar'));
  await page.locator('details.rowmore summary').first().waitFor();
  assert.equal(await page.locator('[data-ct]').first().isVisible(), false, '次要按鈕收起來');
  await noHScroll('行事曆');

  // ═════ 離線點名：有網路時先打開一次 → 斷網照常點、存在手機 → 重新整理也進得去 → 恢復網路自動上傳 ═════
  await page.evaluate(() => goAdmin('roll'));
  await page.locator('#allIn').waitFor();
  down = true;
  await page.locator('#allIn').click();
  await page.locator('#save').click();
  await page.getByText('已先存在這台手機').first().waitFor();
  assert.equal(env.rows('出席紀錄').length, 0, '還沒上傳');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('rollQueue')).length), 1);
  // 沒網路時重新打開網站：直接進離線點名，看得到剛才點的
  await page.goto('about:blank'); await page.goto(PAGE);
  await page.locator('#offBanner').waitFor();
  assert.match(await page.locator('#queueBanner').innerText(), /有 1 筆點名還沒上傳/);
  assert.equal(await page.locator('.roll-btn.on.出席').count(), await page.locator('.roll3').count(), '畫面上是剛才點的結果');
  await noHScroll('離線點名');
  // 恢復網路
  down = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('rollQueue') || '[]').length === 0);
  assert.equal(env.rows('出席紀錄').length, env.rows('小狼名單').filter((x) => (x[11] || '小狼') === '小狼' && x[7] === '在團').length, '自動上傳了');
  await logout();

  // ═════ 童軍小隊長（本人帳號）幫小隊點名 ═════
  await login('kid_scout', 'kidpass12');
  await page.locator('#toSquadRoll').waitFor();
  await noHScroll('童軍本人首頁');
  // 本人帳號不能線上報名：首頁卡片與活動頁都沒有報名鈕（附錄第 88、89 點）
  await page.locator('#evCard [data-evgo]').first().waitFor();
  assert.match(await page.locator('#evCard').innerText(), /看說明[\s\S]*請由家長的帳號報名/);
  await page.locator('#evCard [data-evgo]').first().click();
  await page.getByText('冬季露營').first().waitFor();
  await page.getByText('請由家長的帳號報名').first().waitFor();
  assert.equal(await page.locator('[data-reg]').count(), 0, '活動頁也不能有「我要報名」');
  await page.locator('#title').click();
  await page.locator('#toSquadRoll').waitFor();
  await page.locator('#toSquadRoll').click();
  await page.locator('#sqAll').waitFor();
  assert.match(await text(), /老鷹小隊點名[\s\S]*測試童軍甲[\s\S]*測試童軍乙/);
  await page.locator('#sqAll').click();
  await page.locator(`#sqRows [data-id="${sb.cubId}"] .roll-btn[data-m=遲到]`).click(); // 乙：改成遲到（三顆按鈕）
  await page.locator('#sqSave').click();
  await page.getByText('已儲存 2 筆點名').waitFor();
  const att = env.rows('出席紀錄').filter((x) => x[1] === sa.cubId || x[1] === sb.cubId).map((x) => [x[1], x[2]]).sort();
  assert.deepEqual(att, [[sa.cubId, '出席'], [sb.cubId, '遲到']].sort());

  assert.deepEqual(errors, [], '網頁沒有錯誤');
  await browser.close();
  console.log('雕琢網頁測試通過（註冊先檢查帳號、一次回報多項、批次核准、不退回、行事曆其他、離線點名、小隊長點名）');
})().catch((e) => { console.error(e); process.exit(1); });
