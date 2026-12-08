// 模擬環境以各角色實測找到的問題（SPEC 附錄第 106 點）：網頁的部分。
// 返回鍵、公告提示只算看得到的、家長進活動頁仍是家長導覽、前端頁面權限、出席圖例、忘記密碼頁、權限頁用語、簽核頁子分頁。測試資料一律虛構。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { loadGas } = require('../gas-mock.js');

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
  const wolf = call(L, 'cubSave', { name: '測試小狼甲', squad: '一小隊', joinDate: '2025-01-01' });
  env.api({ action: 'register', code: wolf.code, childName: '測試小狼甲', username: 'wolfmom', password: 'wolfmompass1', nickname: '小狼媽媽', consentVersion: v });
  call(L, 'meetingSave', { lines: '2026-11-07 團集會\n2026-11-14 團集會' });
  const mids = env.rows('集會行事曆').map((x) => x[0]);
  call(L, 'attendanceSave', { meetingId: mids[0], marks: { [wolf.cubId]: '出席' } });
  call(L, 'attendanceSave', { meetingId: mids[1], marks: { [wolf.cubId]: '遲到' } });
  // 童軍：團長、團員與家長
  const inv = call(O, 'inviteCreate', { section: '童軍', role: '團長', title: '團長', name: '童軍團長' });
  const S = env.api({ action: 'register', code: inv.code, childName: '', username: 'scoutlead', password: 'scoutpass1', nickname: '童軍團長' }).token;
  const scout = call(S, 'cubSave', { name: '測試童軍甲', joinDate: '2025-01-01' });
  env.api({ action: 'register', code: scout.code, childName: '測試童軍甲', username: 'scoutmom', password: 'scoutmompass1', nickname: '童軍媽媽', consentVersion: v });
  // 只給幼童軍的公告（童軍家長看不到，所以也不能說「各分團另有 1 則」）
  assert.equal(call(L, 'noticeSave', { title: '小狼的公告', content: '只給幼童軍' }).ok, true);
  // 小狼服務員
  const help = call(O, 'inviteCreate', { section: '小狼', role: '服務員', name: '小狼服務員' });
  env.api({ action: 'register', code: help.code, childName: '', username: 'helper01', password: 'helperpass1', nickname: '小狼服務員' });
  // 活動（家長從活動頁報名）
  assert.ok(call(L, 'eventSave', { title: '冬季露營', desc: '兩天一夜', date: '2026-12-20', regStart: '2026-11-01T00:00', regEnd: '2026-12-10T23:59', fee: 500, questions: [], payInfo: '集會時交給團長' }).id);

  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8').replace(/^const GAS_URL = '[^']*';/m, `const GAS_URL = '${GAS}';`);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('dialog', (d) => d.accept());
  await page.route('https://pages.test/**', (rt) => rt.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
  await page.route(GAS, (rt) => {
    const post = rt.request().postData();
    const body = env.ctx.doPost({ parameter: {}, postData: { contents: post } }).t;
    rt.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body }).catch(() => {});
  });
  const text = () => page.locator('#app').innerText();
  const tabsOf = () => page.locator('nav.tabs button').evaluateAll((bs) => bs.map((b) => b.dataset.v));
  const login = async (u, p) => {
    await page.locator('nav.tabs button[data-v=login]').click();
    await page.fill('input[name=username]', u); await page.fill('input[name=password]', p);
    await page.click('button[type=submit]');
  };
  const fresh = async () => { await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await page.goto('about:blank'); await page.goto(PAGE); await page.locator('nav.tabs button[data-v=login]').waitFor(); };
  const shot = async (name) => { if (SHOT) await page.screenshot({ path: path.join(SHOT, name), fullPage: true }); };

  // ① 返回鍵：回到上一個畫面，而不是離開網站
  await page.goto(PAGE);
  await page.locator('#noticeCard').waitFor();
  await page.locator('nav.tabs button[data-v=notices]').click();
  await page.locator('#infoBack').waitFor();
  await page.goBack();
  await page.locator('#noticeCard').waitFor();
  assert.equal(page.url().startsWith(PAGE), true, '返回後還在網站裡');
  assert.equal(await page.locator('#infoBack').count(), 0, '回到首頁');
  // 忘記密碼頁（第 8 項）：保留公開導覽、有聯絡方式
  await page.locator('nav.tabs button[data-v=login]').click();
  await page.getByText('忘記密碼').first().click();
  await page.locator('#contactBox').waitFor();
  assert.ok((await tabsOf()).includes('home'), '忘記密碼頁有下方導覽');
  await page.goBack();
  await page.locator('input[name=username]').waitFor();

  // 家長：進程 → 返回回到首頁；登出後返回不會回到要登入的畫面
  await login('wolfmom', 'wolfmompass1');
  await page.locator('nav.tabs button[data-v=progress]').waitFor();
  assert.ok(!(await tabsOf()).includes('login'));
  await page.locator('nav.tabs button[data-v=progress]').click();
  await page.locator('#pseg').waitFor();
  // 第 14 項：分頁與切換列用同一套說法（附錄第 118 點：分頁統一叫「孩子的進度」，切換列仍是活潑版「闖關」）
  assert.equal((await page.locator('nav.tabs button[data-v=progress]').innerText()).trim(), '孩子的進度');
  assert.match(await page.locator('#pseg').innerText(), /闖關/);
  // 第 11 項：出席格子只放圖示與日期，下方有圖例
  await page.locator('#pseg button', { hasText: '出席' }).click();
  await page.locator('#stampLegend').waitFor();
  assert.match(await page.locator('#stampLegend').innerText(), /出席[\s\S]*遲到（算出席）[\s\S]*請假/);
  const over = await page.locator('.stamp').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).length);
  assert.equal(over, 0, '出席格子沒有被切掉');
  await shot('fieldfix2-stamps-390.png');
  await page.goBack(); // 進程 → 地圖
  await page.goBack(); // → 首頁
  await page.locator('nav.tabs button[data-v=home].on, nav.tabs button[data-v=home][aria-current]').first().waitFor().catch(() => {});
  assert.equal(await page.evaluate(() => state.view), 'home', '返回回到家長首頁');
  assert.ok(!(await tabsOf()).includes('login'), '返回時不會跑回登入畫面');

  // ③ 家長從首頁進活動報名，仍是家長的導覽
  await page.evaluate(() => renderInfo('events'));
  await page.getByText('冬季露營').first().waitFor();
  const t3 = await tabsOf();
  assert.ok(t3.includes('mine') && t3.includes('progress'), '活動頁仍是家長分頁：' + t3.join(','));
  assert.ok(!t3.includes('login'), '不會出現「登入」');

  // 登出 → 返回：不會看到要登入才看得到的畫面
  await page.evaluate(() => logout());
  await page.locator('input[name=username]').waitFor();
  await page.goBack();
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => !!state.me), false);
  assert.ok(!/測試小狼甲/.test(await text()), '登出後返回看不到孩子的資料');

  // ② 童軍家長首頁：只有幼童軍的公告時，不說「各分團另有 1 則」
  await fresh();
  await login('scoutmom', 'scoutmompass1');
  await page.locator('#noticeCard').waitFor();
  const nc = await page.locator('#noticeCard').innerText();
  assert.ok(!/另有/.test(nc), '童軍家長看不到幼童軍的公告，就不提：' + nc);
  // 童軍不是活潑版：分頁叫「進程」
  assert.equal((await page.locator('nav.tabs button[data-v=progress]').innerText()).trim(), '孩子的進度');
  // 幼童軍家長首頁直接列出這則公告
  await fresh();
  await login('wolfmom', 'wolfmompass1');
  await page.locator('#noticeCard').waitFor();
  assert.match(await page.locator('#noticeCard').innerText(), /小狼的公告/, '幼童軍家長首頁直接看到自己分團的公告');

  // ⑥ 前端頁面權限：服務員直接呼叫 goAdmin('privacy') 會被擋回後台首頁
  await fresh();
  await login('helper01', 'helperpass1');
  await page.waitForFunction(() => state.me && state.me.role);
  await page.evaluate(() => { state.mode = 'admin'; renderAdmin(); });
  await page.waitForTimeout(300);
  await page.evaluate(() => goAdmin('privacy'));
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => state.admin.page), null, '沒有權限的頁面不會打開');
  assert.ok(!/匿名化|刪除個資/.test(await text()));
  await page.evaluate(() => goAdmin('cubEdit'));
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => state.admin.page), null, '服務員不能開名單編輯');

  // ⑩ 權限頁：顯示分類名稱、分團用全名（「幼童軍」而不是「小狼」）
  await fresh();
  await login(made.username, made.password);
  await page.waitForFunction(() => state.me && state.me.isOwner);
  await page.evaluate(() => { state.mode = 'admin'; goAdmin('perms'); });
  await page.locator('#app input[type=checkbox]').first().waitFor();
  const pt = await text();
  assert.ok(!/\btab_[a-z_]+\b|\bpub_[a-z_]+\b|\bmember_[a-z_]+\b/.test(pt), '不顯示功能代號');
  assert.ok(/幼童軍/.test(pt));

  // ⑱ 簽核頁子分頁：手機上不折行（可左右滑）
  await page.evaluate(() => { state.allMode = false; state.section = '小狼'; goAdmin('sign'); });
  await page.locator('#gseg').waitFor({ timeout: 5000 }).catch(() => {});
  const seg = page.locator('#gseg');
  assert.equal(await seg.count(), 1, '簽核頁有子分頁');
  {
    const hs = await seg.locator('button').evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().height));
    assert.ok(hs.every((h) => h < 60), '子分頁按鈕沒有折成兩行：' + hs.join(','));
    await shot('fieldfix2-gseg-390.png');
  }

  assert.deepEqual(errors, []);
  await browser.close();
  console.log('實測修正（第二批）網頁測試通過（返回鍵、公告提示、活動頁導覽、前端頁面權限、出席圖例、忘記密碼頁、權限頁用語、子分頁）');
})().catch((e) => { console.error(e); process.exit(1); });
