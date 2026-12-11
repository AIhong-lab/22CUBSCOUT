// 第二次外部檢查的網頁測試（SPEC 附錄第 87 點）：手機後台分頁跟著權限設定走、童軍的專科章分類。測試資料一律虛構。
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
  const env = loadGas();
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
  const made = env.ctx.ensureDefaultAdmin_();
  const O = env.api({ action: 'login', username: made.username, password: made.password }).token;
  const ia = call(O, 'inviteCreate', { section: '小狼', role: '服務員', title: '服務員', name: '測試服務員' });
  env.api({ action: 'register', code: ia.code, childName: '', username: 'helper01', password: 'helper01pass', nickname: '測試服務員' });
  const inv = call(O, 'inviteCreate', { section: '童軍', role: '團長', title: '團長', name: '童軍團長' });
  const S = env.api({ action: 'register', code: inv.code, childName: '', username: 'scoutlead', password: 'scoutleadpass1', nickname: '童軍團長' }).token;
  const v = env.api({ action: 'consentText' }).version;
  const ka = call(L, 'cubSave', { name: '測試小狼甲', squad: '', joinDate: '2025-01-01' });
  call(L, 'cubSave', { name: '測試小狼乙', squad: '', joinDate: '2025-01-01' });
  call(L, 'meetingSave', { lines: '2026-11-14 團集會' });
  const mid = call(L, 'meetingList').meetings.find((m) => m.date === '2026-11-14').meetingId;
  call(L, 'attendanceSave', { meetingId: mid, marks: { [ka.cubId]: '遲到' } });
  const sa = call(S, 'cubSave', { name: '測試童軍甲', squad: '', joinDate: '2025-01-01' });
  env.api({ action: 'register', code: sa.code, childName: '測試童軍甲', username: 'smom01', password: 'smom01pass12', nickname: '童甲媽媽', consentVersion: v });
  // 服務員：不能看首頁、不能點名、不能簽核；列印還可以
  assert.equal(call(O, 'permSettingsSave', { updates: [{ id: 'tab_home', level: '團長' }, { id: 'tab_attendance', level: '團長' }, { id: 'tab_signoff', level: '團長' }] }).changed, 3);
  env.ctx.clearAllCaches_();

  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8').replace(/^const GAS_URL = '[^']*';/m, `const GAS_URL = '${GAS}';`);
  const browser = await chromium.launch();
  const context = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('dialog', (d) => d.accept());
  await page.route('https://pages.test/**', (rt) => rt.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
  let slowMs = 0; // 模擬後端很慢
  await page.route(GAS, async (rt) => {
    if (slowMs) await new Promise((ok) => setTimeout(ok, slowMs));
    const body = env.ctx.doPost({ parameter: {}, postData: { contents: rt.request().postData() } }).t;
    rt.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body }).catch(() => {});
  });
  const text = () => page.locator('#app').innerText();
  const login = async (u, p) => {
    await page.locator('nav.tabs button[data-v=login]').click();
    await page.fill('input[name=username]', u); await page.fill('input[name=password]', p);
    await page.click('button[type=submit]');
  };
  const logout = async () => { await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await page.goto('about:blank'); await page.goto(PAGE); await page.locator('nav.tabs button[data-v=login]').waitFor(); };
  const tabKeys = () => page.locator('nav.tabs button').evaluateAll((bs) => bs.map((b) => b.dataset.v));

  // ① 服務員（手機）：首頁關掉了 → 不會停在被擋下的首頁；「進程」分頁進去的是有權限的頁面
  await page.goto(PAGE);
  await page.waitForTimeout(1500); if (errors.length) throw new Error(errors.join());
  await login('helper01', 'helper01pass');
  await page.locator('nav.tabs button[data-v=more]').waitFor();
  await page.waitForFunction(() => !document.querySelector('#app .loading') && document.querySelector('#app').innerText.trim().length > 10);
  const keys = await tabKeys();
  assert.ok(!keys.includes('home') && !keys.includes('roll') && !keys.includes('sign'), '沒有權限的分頁不顯示：' + keys.join(','));
  assert.ok(keys.includes('print'), '進程那一格改進「列印」：' + keys.join(','));
  assert.equal(await page.locator('#app .msg.err').count(), 0, '一進後台不可以是錯誤畫面：' + (await text()).slice(0, 80));
  await page.locator('nav.tabs button[data-v=print]').click();
  await page.waitForFunction(() => /列印/.test(document.querySelector('#app').innerText));
  assert.equal(await page.locator('#app .msg.err').count(), 0);

  // ② 童軍家長：章的分類是童軍的四類，不會全部掉進「其他」
  await logout();
  await login('smom01', 'smom01pass12');
  await page.locator('nav.tabs button[data-v=progress]').click();
  await page.locator('#pseg button[data-seg=badges]').click();
  await page.waitForFunction(() => /章的取得紀錄/.test(document.querySelector('#app').innerText));
  const t = await text();
  // 家長畫面只列開始做的章（附錄第 117 點），所以直接檢查童軍用的分類清單
  const gs = await page.evaluate(() => badgeGroupsOf('童軍'));
  assert.ok(gs.includes('技能類') && gs.includes('興趣類') && !gs.includes('技巧類'), '要有童軍的分類：' + gs.join('、'));
  assert.ok(!/其他 已取得/.test(t.replace(/\s+/g, ' ')), '不應該有「其他」');
  assert.ok(!/技巧類/.test(t), '不是幼童軍的分類');

  // ③ 團長：點名後簽核，預設只勾今天有來的人；簽核只有兩步（附錄第 88 點）
  await logout();
  await login('leader01', 'leaderpass1');
  await page.locator('nav.tabs button[data-v=sign]').waitFor();
  await page.evaluate(() => goAdmin('sign', { attended: true }));
  await page.locator('#flt').waitFor();
  assert.match(await text(), /步驟 1／2/);
  assert.equal(await page.locator('#squads .chip').count() > 0, true, '小隊在同一頁選');
  await page.selectOption('#flt', '進程|羚羊');
  await page.locator('#items input').first().check();
  await page.locator('#next').click();
  assert.match(await text(), /步驟 2／2/);
  assert.equal(await page.locator('#cubs input:checked').count(), 1, '只勾今天有來的（遲到也算）');
  assert.match(await page.locator('#cubs').innerText(), /測試小狼甲[\s\S]{0,12}今天有來/);
  await page.locator('#allCubs').click();
  assert.equal(await page.locator('#cubs input:checked').count(), 2);
  await page.locator('#onlyAtt').click();
  assert.equal(await page.locator('#cubs input:checked').count(), 1);
  await page.locator('#go').click();
  await page.getByText('新增 1 筆、略過 0 筆').waitFor();
  assert.match(await text(), /步驟 1／2/, '送出後回到第 1 步接著簽');

  // ④ 服務員看團員頁：「⋯」裡的操作都是團長的，所以不顯示（附錄第 89 點）
  call(O, 'permSettingsSave', { updates: [{ id: 'tab_home', level: '服務員' }, { id: 'tab_attendance', level: '服務員' }, { id: 'tab_signoff', level: '服務員' }] });
  await logout();
  await login('helper01', 'helper01pass');
  await page.locator('nav.tabs button[data-v=more]').waitFor();
  await page.evaluate((id) => goAdmin('cub', { cubId: id }), ka.cubId);
  await page.locator('#cubQuick').waitFor();
  assert.equal(await page.locator('#moreBtn').count(), 0, '服務員不該看到空的 ⋯');
  assert.equal(await page.locator('#pr').count(), 1, '列印還在');

  // ⑤ 最高管理員：分團選單最上面有「全團總覽」（附錄第 90 點）
  env.api({ action: 'register', identity: '家長', childNames: ['測試童軍乙'], childSections: ['童軍'], username: 'newmom01', password: 'newmom01pass', nickname: '新家長', consentVersion: v });
  await logout();
  await login(made.username, made.password);
  // 登入就在全團總覽（附錄第 91 點）；手機標題列只有一顆切換鈕
  await page.locator('#allGrid').waitFor();
  assert.equal(await page.locator('#title').innerText(), '22 團');
  assert.match(await page.locator('#secBtn').innerText(), /全團/);
  assert.equal(await page.locator('#toPublic').count(), 0, '手機上「公開網站」收在「更多」');
  const navAll = await page.locator('nav.tabs button').evaluateAll((bs) => bs.map((b) => b.dataset.v));
  assert.deepEqual(navAll.slice(0, 1), ['allview']);
  assert.ok(!navAll.includes('roll') && !navAll.includes('cubs'), '全團模式不放分團的點名、名單：' + navAll);
  await page.locator('nav.tabs button[data-v=more]').click();
  await page.locator('.more-list').first().waitFor();
  assert.match(await page.locator('#app').innerText(), /我的帳號[\s\S]*查看公開網站[\s\S]*登出/);
  assert.ok(!/我的帳號與 LINE/.test(await page.locator('#app').innerText()), '暫停使用 LINE 官方帳號時選單只叫「我的帳號」（附錄第 122 點）');
  await page.locator('#secBtn').click();
  assert.equal(await page.locator('.sheet [data-ctx]').count(), 6, '全團＋五個分團');
  await page.locator('.sheet [data-ctx="__all"]').click();
  await page.locator('#allGrid').waitFor();
  assert.equal(await page.locator('[data-allsec]').count(), 5);
  assert.match(await page.locator('[data-allsec=小狼]').innerText(), /在團[\s\S]*最近一場集會[\s\S]*團集會・出席 1 人/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), '全團總覽不可以左右捲動');
  if (process.env.SHOT_DIR) await page.screenshot({ path: require('node:path').join(process.env.SHOT_DIR, 'allview.png'), fullPage: true });
  // 點童軍的「待審核」直接到童軍的帳號申請
  await page.locator('[data-allsec=童軍] [data-jump="童軍|requests"]').click();
  await page.getByText('測試童軍乙').first().waitFor();
  assert.match(await page.locator('#secBtn').innerText(), /童軍/);
  assert.ok(await page.locator('nav.tabs button[data-v=cubs]').count() === 1, '進了分團就是分團的選單');

  // ⑥ 報名表的獨立網址（附錄第 92 點）
  const evr = call(O, 'eventSave', { title: '冬季露營', desc: '兩天一夜', date: '2026-12-12', endDate: '2026-12-13', regStart: '2026-11-10T08:00', regEnd: '2026-11-30T23:59', fee: 0, questions: [], targets: ['全團'] });
  call(O, 'eventSave', { title: '另一個活動', desc: '', date: '2026-12-20', endDate: '2026-12-20', regStart: '2026-11-10T08:00', regEnd: '2026-11-30T23:59', fee: 0, questions: [], targets: ['全團'] });
  const evId = env.rows('活動').find((x) => x[1] === '冬季露營')[0];
  env.ctx.clearAllCaches_();
  // 後台活動名單頁有網址、可以複製
  await page.evaluate((id) => goAdmin('events', { regs: id }), evId);
  await page.locator('#evLinkBox').waitFor();
  assert.match(await page.locator('#evLinkBox').innerText(), new RegExp('https://pages\\.test/web/#event=' + evId));
  await page.evaluate(() => { window.__copied = ''; navigator.clipboard.writeText = async (t) => { window.__copied = t; }; });
  await page.locator('#evLink').click();
  await page.waitForFunction(() => window.__copied);
  assert.match(await page.evaluate(() => window.__copied), /【冬季露營】報名表[\s\S]*#event=/);
  // 沒登入打開網址：只看到這個活動，按「我要報名」→ 登入 → 直接是這個活動的報名表
  await logout();
  await page.goto('about:blank'); await page.goto(PAGE + '#event=' + evId);
  await page.locator('[data-reg]').waitFor();
  assert.equal(await page.locator('[data-ev]').count(), 1, '只顯示這一個活動');
  assert.match(await text(), /冬季露營/);
  assert.doesNotMatch(await text(), /另一個活動/);
  await page.locator('[data-reg]').click();
  await page.fill('input[name=username]', 'smom01'); await page.fill('input[name=password]', 'smom01pass12');
  await page.click('button[type=submit]');
  await page.locator('[data-person]').first().waitFor();
  assert.match(await text(), /冬季露營/);
  assert.equal(new URL(page.url()).hash, '#event=' + evId, '網址列就是這個活動的報名網址');
  // 已登入時直接打開網址：直接是報名表
  await page.goto('about:blank'); await page.goto(PAGE + '#event=' + evId);
  await page.locator('[data-person]').first().waitFor();
  // 找不到的活動
  await page.goto('about:blank'); await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }).catch(() => {});
  await page.goto(PAGE + '#event=E-NOPE');
  await page.locator('#evEnded').waitFor();

  // ⑦ 速度（附錄第 93 點）：進後台後背景先抓常用資料；看過的清單先秒開，背景拿到新的再重畫
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.goto('about:blank'); await page.goto(PAGE);
  await login('leader01', 'leaderpass1');
  await page.locator('#adminQuick').waitFor();
  await page.waitForFunction(() => [...pageCache.keys()].some((k) => k.includes('|cubList|')), null, { timeout: 8000 });
  await page.locator('nav.tabs button[data-v=cubs]').click();
  await page.getByText('測試小狼乙').first().waitFor();
  // 別人在別的地方新增了一位（這個瀏覽器不知道）；過了一分鐘
  call(L, 'cubSave', { name: '測試小狼丙', squad: '', joinDate: '2025-01-01' });
  await page.evaluate(() => { pageCache.forEach((v) => { v.at -= 60000; }); });
  await page.locator('nav.tabs button[data-v=home]').click();
  await page.locator('#adminQuick').waitFor();
  await page.locator('nav.tabs button[data-v=cubs]').click();
  await page.getByText('測試小狼乙').first().waitFor();
  await page.getByText('測試小狼丙').first().waitFor({ timeout: 8000 }); // 背景更新後自動重畫

  // ⑧ 首頁：上次看過的公開資料先畫出來，背景拿到新的再更新（附錄第 94 點）
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  call(O, 'noticeSave', { title: '第一則全團公告', content: '內容', target: '全團' });
  await page.goto('about:blank'); await page.goto(PAGE);
  await page.getByText('第一則全團公告').first().waitFor();
  call(O, 'noticeSave', { title: '第二則全團公告', content: '內容', target: '全團' });
  slowMs = 2500;
  await page.goto('about:blank'); await page.goto(PAGE);
  await page.getByText('第一則全團公告').first().waitFor({ timeout: 1500 }); // 不用等後端
  assert.equal(await page.getByText('第二則全團公告').count(), 0, '新的還沒拿到');
  await page.getByText('第二則全團公告').first().waitFor({ timeout: 10000 }); // 背景更新後自動重畫
  slowMs = 0;
  assert.ok(await page.evaluate(() => !Object.keys(localStorage).some((k) => k.startsWith('pub:') && /token|accountId/.test(localStorage.getItem(k)))), '存在手機的只有公開資料');

  // ⑨ 家長連結 LINE（附錄第 95 點）：我的 → 取得配對碼 → 在 LINE 傳出去 → 顯示已連結 → 解除
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.goto('about:blank'); await page.goto(PAGE);
  env.lineOn(); // 這一段測 LINE：打開「使用 LINE 官方帳號」（附錄第 122 點）
  await login('smom01', 'smom01pass12');
  await page.locator('nav.tabs button[data-v=mine]').click();
  await page.locator('#plineGo').click();
  await page.locator('#plineCode').waitFor();
  const pcode = (await page.locator('#plineCode').innerText()).trim();
  assert.match(pcode, /^\d{6}$/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), '連結 LINE 不可以左右捲動');
  env.props.LINE_MESSAGING_TOKEN = 'test-token';
  env.ctx.doPost({ parameter: { key: env.props.WEBHOOK_KEY }, postData: { contents: JSON.stringify({ events: [{ type: 'message', message: { type: 'text', text: pcode }, source: { type: 'user', userId: 'Usmom' }, replyToken: 'rt' }] }) } });
  await page.locator('#plineDone').click();
  await page.locator('#plineUn').waitFor();
  assert.match(await page.locator('#plineCard').innerText(), /已連結/);
  assert.ok(!/Usmom/.test(await page.content()), '畫面上沒有 LINE userId');
  await page.locator('#plineUn').click();
  await page.locator('#plineUn').waitFor({ state: 'detached' });
  assert.equal(env.rows('LINE 連結').length, 0);

  assert.deepEqual(errors, []);
  await browser.close();
  console.log('review2.js：第二次外部檢查的網頁測試通過');
})().catch((e) => { console.error(e); process.exit(1); });
