// 實測修正第二批的補充網頁測試（SPEC 附錄第 106、107 點）：外部檢查指出 PR #33 還沒有自動化斷言的部分。
// 返回鍵的進階路徑（沒存先問、登入後跳過登入頁、後台多頁、重新整理後）、審核中帳號三種組合、
// 公開資訊頁給審核中帳號與後台模式、前端頁面權限的提示、重複提示、繳費方式的畫面、官網「關於」與頁尾、花絮空狀態。測試資料一律虛構。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { loadGas } = require('../gas-mock.js');

const ROOT = path.join(__dirname, '..', '..');
const GAS = 'https://script.google.com/macros/s/TEST/exec';
const BASE = 'https://pages.test/';
const PAGE = BASE + 'web/';

(async () => {
  const env = loadGas(); // 模擬時間 2026-11-14
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
  const made = env.ctx.ensureDefaultAdmin_();
  const O = env.api({ action: 'login', username: made.username, password: made.password }).token;
  const v = env.api({ action: 'consentText' }).version;
  call(L, 'squadSave', { type: 'add', name: '一小隊' });
  const wolf = call(L, 'cubSave', { name: '測試小狼甲', squad: '一小隊', joinDate: '2025-01-01' });
  call(L, 'cubSave', { name: '測試小狼乙', squad: '一小隊', joinDate: '2025-01-01' });
  const P = env.api({ action: 'register', code: wolf.code, childName: '測試小狼甲', username: 'wolfmom', password: 'wolfmompass1', nickname: '小狼媽媽', consentVersion: v }).token;
  call(L, 'meetingSave', { lines: '2026-11-14 團集會' });
  // 一個技能章的項目全部簽完：家長畫面該說「等待頒發」，但同一畫面只說一次
  const badgeItems = env.rows('項目總表').filter((x) => x[1] === '技能章' && x[2] === '環保' && !x[7]).map((x) => x[0]);
  assert.ok(badgeItems.length > 0);
  assert.equal(call(L, 'signoff', { cubIds: [wolf.cubId], itemIds: badgeItems, date: '2026-11-08' }).ok, true);
  // 審核中帳號：只申請服務員、只申請孩子、兩者都申請
  const reg = (u, extra) => assert.equal(env.api({ action: 'register', username: u, password: u + 'pass12', nickname: u, consentVersion: v, ...extra }).ok, true);
  reg('onlystaff', { identity: '服務員', staffSection: '小狼' });
  reg('onlykid', { identity: '家長', childNames: ['測試小狼丙'], childSections: ['小狼'] });
  reg('bothreq', { identity: '服務員', staffSection: '小狼', childNames: ['測試小狼丁'], childSections: ['小狼'] });
  // 小狼服務員
  const help = call(O, 'inviteCreate', { section: '小狼', role: '服務員', name: '小狼服務員' });
  env.api({ action: 'register', code: help.code, childName: '', username: 'helper01', password: 'helperpass1', nickname: '小狼服務員' });
  // 兩個活動：有寫繳費方式（多行、含特殊字元）、沒寫
  const ev1 = call(L, 'eventSave', { title: '冬季露營', desc: '兩天一夜', date: '2026-12-20', regStart: '2026-11-01T00:00', regEnd: '2026-12-10T23:59', fee: 500, questions: [], payInfo: '集會時交給團長\n轉帳 <b>請私訊</b> & 備註後五碼' }).id;
  const ev2 = call(L, 'eventSave', { title: '城市尋寶', desc: '一日', date: '2026-12-27', regStart: '2026-11-01T00:00', regEnd: '2026-12-20T23:59', fee: 200, questions: [] }).id;
  [ev1, ev2].forEach((id) => assert.equal(call(P, 'eventRegister', { eventId: id, people: [{ name: '測試小狼甲', identity: '小狼', answers: {} }] }).ok, true));

  const webHtml = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8').replace(/^const GAS_URL = '[^']*';/m, `const GAS_URL = '${GAS}';`);
  const siteJs = fs.readFileSync(path.join(ROOT, 'site/assets/site.js'), 'utf8').replace(/^const GAS_URL = '[^']*';/m, `const GAS_URL = '${GAS}';`);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await context.route('https://pages.test/**', (rt) => {
    const u = new URL(rt.request().url());
    let rel = decodeURIComponent(u.pathname).replace(/^\//, '');
    if (rel === 'web/' || rel === 'web/index.html') return rt.fulfill({ contentType: 'text/html; charset=utf-8', body: webHtml });
    if (rel.startsWith('web/')) { const f = path.join(ROOT, rel); return fs.existsSync(f) && fs.statSync(f).isFile() ? rt.fulfill({ path: f }) : rt.fulfill({ status: 404, body: '' }); }
    if (rel === 'assets/site.js') return rt.fulfill({ contentType: 'text/javascript; charset=utf-8', body: siteJs });
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    const f = path.join(ROOT, 'site', rel);
    if (rel.includes('..') || !fs.existsSync(f)) return rt.fulfill({ status: 404, body: 'not found' });
    return rt.fulfill({ path: f });
  });
  await context.route(GAS, (rt) => {
    const body = env.ctx.doPost({ parameter: {}, postData: { contents: rt.request().postData() } }).t;
    rt.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body }).catch(() => {});
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Refused/.test(m.text())) errors.push(m.text()); });
  let answer = true; // 確認視窗：true＝確定、false＝取消
  const dialogs = [];
  page.on('dialog', (d) => { dialogs.push(d.message()); (answer ? d.accept() : d.dismiss()); });
  const text = () => page.locator('#app').innerText();
  const tabsOf = () => page.locator('nav.tabs button').evaluateAll((bs) => bs.map((b) => b.dataset.v));
  const login = async (u, p) => {
    await page.locator('nav.tabs button[data-v=login]').click();
    await page.fill('input[name=username]', u); await page.fill('input[name=password]', p);
    await page.click('button[type=submit]');
  };
  const fresh = async () => { await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await page.goto('about:blank'); await page.goto(PAGE); await page.locator('nav.tabs button[data-v=login]').waitFor(); };
  const count = (s, re) => (s.match(re) || []).length;

  // ═══ 官網：「認識 22 團」還是範本、頁尾與聯絡方式都沒填、花絮沒有資料（第 9、17 項） ═══
  // 預設已經有整理好的團介紹與官網文字（附錄第 110 點）；這裡先存成「還沒填」的樣子來測準備中的畫面
  assert.equal(call(O, 'siteContentSave', { about: '【請填寫：團的介紹】', activity: '', fb: '' }).ok, true);
  { const o0 = call(O, 'officialGet').official; Object.keys(o0.text).forEach((k) => { o0.text[k] = ''; }); Object.values(o0.info).forEach((x) => { x.show = false; }); assert.equal(call(O, 'officialSave', { official: o0 }).ok, true); }
  await page.goto(BASE);
  await page.locator('#homeCal').waitFor();
  await page.waitForFunction(() => document.querySelector('#footerText') && document.querySelector('#footerText').hidden === true);
  assert.equal(await page.locator('a[data-p=about]:visible').count(), 0, '「關於」還是範本時，選單與首頁按鈕都不放');
  await page.goto(BASE + 'about/');
  await page.locator('#aboutText').getByText('這一頁的內容團長還在準備中').waitFor(); // 「關於我們」（about/，附錄第 117 點）直接打網址仍是「準備中」
  await page.goto(BASE + 'gallery/');
  await page.getByText('花絮整理中，下次活動後會放上來。').waitFor();
  // 有 FB 網址時，花絮空狀態放 FB 按鈕；填好「關於」、聯絡方式後，入口與頁尾才出現
  assert.equal(call(O, 'siteContentSave', { about: '我們是一群喜歡戶外的童軍。', activity: '', fb: 'https://www.facebook.com/test22scout' }).ok, true);
  const off = call(O, 'officialGet').official;
  off.info.contact = { text: '請透過 LINE 官方帳號留言', show: true }; // 聯絡方式在官網資訊四欄（附錄第 115 點）
  assert.equal(call(O, 'officialSave', { official: off }).ok, true);
  await page.goto(BASE + 'gallery/');
  await page.locator('#galleryList a', { hasText: 'FB 粉絲專頁' }).waitFor();
  await page.goto(BASE);
  await page.waitForFunction(() => document.querySelector('#footerText') && !document.querySelector('#footerText').hidden);
  await page.goto(BASE + 'about/');
  await page.locator('#aboutText').getByText('我們是一群喜歡戶外的童軍。').waitFor(); // 填好之後「關於我們」顯示團介紹

  // ═══ 審核中帳號三種組合（第 4 項）＋ 公開資訊頁不會破版（infoChrome） ═══
  await page.goto(PAGE);
  await page.locator('nav.tabs button[data-v=login]').waitFor();
  await login('onlystaff', 'onlystaffpass12');
  await page.getByText('團長核准後，上方會出現「後台」按鈕').waitFor();
  assert.ok(!/孩子/.test(await page.locator('#app .welcome').innerText()), '只申請服務員的人不會看到「孩子」的說法（附錄第 118 點）');
  await page.locator('nav.tabs button[data-v=mine]').click();
  await page.getByText('服務員（審核中）').waitFor();
  const mine = await text();
  assert.match(mine, /已送出的申請/);
  assert.ok(!/新增孩子/.test(mine), '純服務員申請不顯示新增孩子');
  assert.equal(await page.locator('#plineCard').count(), 0, '不顯示連結 LINE');
  // 審核中帳號點公佈欄、活動：標題列不會出現 undefined，仍是家長分頁
  await page.evaluate(() => renderInfo('notices'));
  await page.locator('#infoBack').waitFor();
  assert.equal(await page.locator('#title').innerText(), '22 團');
  assert.ok((await tabsOf()).includes('mine'));
  await page.evaluate(() => renderInfo('events'));
  await page.getByText('冬季露營').first().waitFor();
  assert.ok(!/undefined/.test(await page.locator('header.top').innerText() + await text()));

  await fresh();
  await login('onlykid', 'onlykidpass12');
  await page.getByText('核准後用剛設定的帳號密碼登入，就會看到孩子').first().waitFor();
  assert.ok(!/後台/.test(await text()), '只申請孩子的家長不會看到「後台」的說明');
  await fresh();
  await login('bothreq', 'bothreqpass12');
  await page.getByText('這裡會顯示孩子的紀錄，上方也會出現「後台」按鈕').waitFor();
  await page.locator('nav.tabs button[data-v=mine]').click();
  await page.getByText('新增孩子').first().waitFor({ state: 'attached' }); // 也有申請孩子：仍可再加孩子

  // ═══ 家長：重複提示（第 12 項）、繳費方式（第 15 項）、登入後返回跳過登入頁 ═══
  await fresh();
  await login('wolfmom', 'wolfmompass1');
  await page.locator('#payCard').waitFor();
  const home = await text();
  assert.ok(count(home, /等待團長評核頒發/g) <= 1, '「等待團長評核頒發」同一畫面只說一次');
  assert.ok(!(await tabsOf()).includes('login'));
  await page.goBack(); // 登入後按返回：跳過登入畫面
  await page.waitForTimeout(400);
  assert.equal(await page.locator('form input[name=password]').count(), 0, '登入後返回不會回到登入表單');
  // 繳費方式：多行換行、特殊字元照原文顯示；沒寫的活動提示去問團長
  const howOf = async (id) => {
    await page.evaluate((x) => renderEventForm(x), id);
    await page.locator('#payHow').waitFor();
    return page.locator('#payHow').evaluate((e) => ({ t: e.innerText, h: e.innerHTML }));
  };
  const filled = await howOf(ev1);
  assert.match(filled.t, /集會時交給團長\n轉帳 <b>請私訊<\/b> & 備註後五碼/, '換行保留、標籤照原文顯示');
  assert.match(filled.h, /&lt;b&gt;/, '不會插入 HTML');
  assert.match((await howOf(ev2)).t, /團長還沒有寫繳費方式/, '沒寫的活動顯示預設提醒');
  // 訪客看不到繳費方式：公開資料不帶
  assert.ok(!JSON.stringify(env.api({ action: 'siteInfo' })).includes('集會時交給團長'));

  // ═══ 服務員：前端頁面權限（第 6 項） ═══
  await fresh();
  await login('helper01', 'helperpass1');
  await page.waitForFunction(() => state.me && state.me.role);
  await page.evaluate(() => { state.mode = 'admin'; renderAdmin(); });
  await page.waitForTimeout(300);
  await page.evaluate(() => goAdmin('backfill'));
  await page.getByText('您沒有這個頁面的權限').waitFor();
  assert.equal(await page.evaluate(() => state.admin.page), null, '服務員不能開補登');
  await page.evaluate((id) => goAdmin('cub', { cubId: id }), wolf.cubId);
  await page.getByText('測試小狼甲').first().waitFor(); // 團員頁服務員可以看
  assert.equal(await page.evaluate(() => state.admin.page && state.admin.page.name), 'cub');

  // ═══ 團長：重複提示（第 12 項）、返回鍵進階路徑（第 1 項） ═══
  await fresh();
  await login('leader01', 'leaderpass1');
  await page.locator('#qReq').waitFor();
  assert.equal(count(await text(), /筆註冊申請等待審核/g), 1, '有審核權限時，首頁只出現一次待審核');
  assert.ok(!/\d/.test(await page.locator('#qReq').innerText()), '快捷鈕不重複數字');
  // 後台多頁切換後按返回：一頁一頁退回
  await page.evaluate(() => goAdmin('calendar'));
  await page.waitForFunction(() => state.admin.page && state.admin.page.name === 'calendar');
  await page.evaluate(() => goAdmin('cubs'));
  await page.waitForFunction(() => state.admin.page && state.admin.page.name === 'cubs');
  await page.goBack();
  await page.waitForFunction(() => state.admin.page && state.admin.page.name === 'calendar');
  await page.goBack();
  await page.waitForFunction(() => !state.admin.page);
  // 點名沒存就按返回 → 選「停留」：還在點名頁、勾的還在；再按返回選「離開」才離開
  await page.evaluate(() => goAdmin('roll'));
  await page.locator('.roll-btn').first().waitFor();
  await page.locator(`.roll3[data-id=${wolf.cubId}] .roll-btn[data-m=出席]`).click();
  answer = false; dialogs.length = 0;
  await page.goBack();
  await page.waitForTimeout(400);
  assert.ok(dialogs.some((m) => /點名還沒儲存/.test(m)), '先問');
  assert.equal(await page.evaluate(() => state.admin.page && state.admin.page.name), 'roll', '選停留：還在點名頁');
  assert.equal(await page.locator(`.roll3[data-id=${wolf.cubId}] .roll-btn.on`).getAttribute('data-m'), '出席', '勾的還在');
  await page.goBack(); // 立刻再按一次返回，仍要先問
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => state.admin.page && state.admin.page.name), 'roll');
  answer = true;
  await page.goBack(); // 這次選離開
  await page.waitForFunction(() => !state.admin.page);
  assert.ok(page.url().startsWith(PAGE), '沒有跳出網站');
  // 停留 → 存檔 → 返回：正常離開，不會多一層
  await page.evaluate(() => goAdmin('roll'));
  await page.locator('.roll-btn').first().waitFor();
  await page.locator(`.roll3[data-id=${wolf.cubId}] .roll-btn[data-m=遲到]`).click();
  answer = false;
  await page.goBack();
  await page.waitForTimeout(400);
  answer = true;
  await page.locator('#rollSave, button', { hasText: '儲存點名' }).first().click();
  await page.waitForFunction(() => !document.querySelector('[aria-busy=true]'));
  await page.waitForTimeout(300);
  await page.goBack();
  await page.waitForFunction(() => !state.admin.page);
  // 「下一頁」時沒存選停留：之後按返回不會跑到後面那一頁（以前會多出一筆舊頁面，返回跑到行事曆）
  await page.evaluate(() => goAdmin('roll'));
  await page.locator('.roll-btn').first().waitFor();
  await page.evaluate(() => goAdmin('calendar'));
  await page.waitForFunction(() => state.admin.page && state.admin.page.name === 'calendar');
  await page.goBack();
  await page.waitForFunction(() => state.admin.page && state.admin.page.name === 'roll');
  await page.locator('.roll-btn').first().waitFor();
  await page.locator(`.roll3[data-id=${wolf.cubId}] .roll-btn[data-m=出席]`).click();
  answer = false;
  await page.goForward();
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => state.admin.page && state.admin.page.name), 'roll', '選停留');
  answer = true;
  const seen = [];
  for (let k = 0; k < 2; k++) {
    await page.goBack();
    await page.waitForTimeout(400);
    seen.push(await page.evaluate(() => (state.admin.page ? state.admin.page.name : 'home')));
  }
  assert.ok(!seen.includes('calendar'), '返回不會跑到後面那一頁：' + seen.join(','));
  assert.equal(seen[seen.length - 1], 'home');

  // 團長在後台進活動頁：用公開導覽，按「進入系統」回後台
  await page.evaluate(() => renderInfo('events'));
  await page.getByText('冬季露營').first().waitFor();
  await page.locator('nav.tabs button[data-v=login]').click();
  await page.waitForFunction(() => state.mode === 'admin' && document.body.classList.contains('admin'));

  // 重新整理後按返回：留在網站裡、從頭開始
  await page.evaluate(() => goAdmin('calendar'));
  await page.waitForFunction(() => state.admin.page && state.admin.page.name === 'calendar');
  await page.reload();
  await page.waitForFunction(() => state.me && state.me.role);
  await page.goBack();
  await page.waitForTimeout(600);
  assert.ok(page.url().startsWith(PAGE), '重新整理後按返回仍在網站裡');
  await page.waitForFunction(() => state.me && document.querySelector('#app').innerText.length > 0);

  assert.deepEqual(errors, []);
  await browser.close();
  console.log('實測修正補充網頁測試通過（返回鍵進階、審核中三種、公開頁導覽、頁面權限提示、重複提示、繳費方式、官網關於與頁尾、花絮）');
})().catch((e) => { console.error(e); process.exit(1); });
