// 上線前試用第二批（SPEC 附錄第 115 點）：分團團長產生臨時碼、官網資訊四欄、我的頁加入主畫面、切換孩子的標籤、
// 分團方塊字置中、白話的級別說明、名單匯入不重複、官網行事曆未定標示。測試資料一律虛構。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { loadGas } = require('../gas-mock.js');
const { siteRoute } = require('./site-route.js');
const { ROWS } = require('../calendar-fixture.js');

const ROOT = path.join(__dirname, '..', '..');
const GAS = 'https://script.google.com/macros/s/TEST/exec';
const BASE = 'https://pages.test/';
const PAGE = BASE + 'web/';
const SHOT = process.env.SHOT_DIR || '';
const LINE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/13.20.0';

const env = loadGas();
const setup = env.ctx.setupCore_();
const call = (token, action, data = {}) => env.api({ action, token, ...data });
const L = env.api({ action: 'register', code: setup.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
const made = env.ctx.ensureDefaultAdmin_();
const O = env.api({ action: 'login', username: made.username, password: made.password }).token;
call(L, 'squadSave', { type: 'add', name: '一小隊' });
const v = env.api({ action: 'consentText' }).version;
// 家長：兩個孩子（小狼、稚齡），團長核准
assert.equal(env.api({ action: 'register', identity: '家長', childNames: ['測試小狼甲', '測試稚齡乙'], childSections: ['小狼', '稚齡'], username: 'mom01', password: 'mompass12', nickname: '測試媽媽', consentVersion: v, agree: true }).ok, true);
for (const sec of ['小狼', '稚齡']) {
  const req = call(O, 'requestList', { _sec: sec }).items[0];
  const ok = call(O, 'requestApprove', { _sec: sec, requestId: req.requestId, mode: 'new', name: req.name, squad: sec === '小狼' ? '一小隊' : '', joinDate: '2026-11-01' });
  assert.equal(ok.ok, true, JSON.stringify(ok));
}
// 官網資訊：聯絡方式、集會時間顯示；收費沒勾
{
  const cur = call(O, 'officialGet').official;
  const sv = call(O, 'officialSave', { official: { ...cur, info: { contact: { text: '請私訊測試用 LINE 官方帳號', show: true }, fee: { text: '每學期 1000 元（範例）', show: false }, time: { text: '每週六下午兩點', show: true }, place: { text: '', show: true } } } });
  assert.equal(sv.ok, true, JSON.stringify(sv));
}
// 行事曆試算表：重複的列、未定的列
const GID = '1GoogleSheetCalendarIdForTests001';
env.drive.calFiles = { [GID]: { mime: 'application/vnd.google-apps.spreadsheet', name: '行事曆', sheets: [ROWS.slice(0, 3).concat([
  ['', '4/10', '六', '', '', '', '▲', '', '', '某公園', '', '甲活動', ''],
  ['', '4/10', '六', '', '', '', '', '▲', '', '某公園', '', '乙活動', ''],
  ['', '5/1', '六', '', '', '▲', '', '', '', '未定', '', '丙活動', ''],
])] } };
{ const cur = call(O, 'officialGet').official; assert.equal(call(O, 'officialSave', { official: { ...cur, calendarFile: GID } }).ok, true); }

const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8').replace(/^const GAS_URL = '[^']*';/m, `const GAS_URL = '${GAS}';`);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctxOf = async (vp, extra = {}) => {
    const context = await browser.newContext(Object.assign({ viewport: vp, serviceWorkers: 'block' }, extra));
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.route(BASE + '**', siteRoute(html, GAS));
    await page.route(GAS, (rt) => rt.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: env.ctx.doPost({ parameter: {}, postData: { contents: rt.request().postData() } }).t }).catch(() => {}));
    page.on('dialog', (d) => d.accept());
    return { context, page };
  };
  const login = async (page, u, p) => {
    await page.goto(PAGE + '#login');
    await page.locator('input[name=username]').waitFor();
    await page.fill('input[name=username]', u); await page.fill('input[name=password]', p);
    await page.click('#f button[type=submit]');
    await page.waitForFunction(() => typeof state !== 'undefined' && !!state.me);
  };

  // ═════ 首頁分團方塊：字在方塊正中間（第 14 項） ═════
  let { context, page } = await ctxOf({ width: 390, height: 844 });
  await page.goto(PAGE);
  await page.locator('#homeQuick').waitFor();
  assert.equal(await page.locator('#app [data-sec]').count(), 0, '首頁沒有分團方塊（附錄第 117 點）');
  await page.evaluate(() => { document.getElementById('app').insertAdjacentHTML('beforeend', `<div class="quick" id="tSec">${SECTIONS.map((x) => `<button>${secMark(x, 'ic')}${secFull(x)}</button>`).join('')}</div>`); });
  const off = await page.locator('#tSec .secmark').evaluateAll((els) => els.map((e) => {
    const b = e.getBoundingClientRect(), rg = document.createRange(); rg.selectNodeContents(e); const t = rg.getBoundingClientRect();
    return [Math.abs((t.left + t.right) / 2 - (b.left + b.right) / 2), Math.abs((t.top + t.bottom) / 2 - (b.top + b.bottom) / 2)];
  }));
  assert.equal(off.length, 5);
  off.forEach(([dx, dy]) => assert.ok(dx <= 2 && dy <= 3, '分團方塊的字要置中 ' + dx + ',' + dy));
  if (SHOT) await page.screenshot({ path: path.join(SHOT, 'pre-home-secmark.png') });
  // 忘記密碼：用帳號問題的聯絡方式，沒填時用有勾顯示的官網聯絡方式；不帶「或在本頁線上申請」
  await page.goto('about:blank');
  await page.goto(PAGE + '#login');
  await page.locator('input[name=username]').waitFor();
  await page.getByText('忘記密碼？').click();
  await page.locator('#contactBox').getByText('請私訊測試用 LINE 官方帳號').waitFor();
  assert.doesNotMatch(await page.locator('#contactBox').innerText(), /線上申請/);
  await context.close();

  // ═════ 家長：右上角「切換孩子」有標籤、級別說明白話、我的頁有加入主畫面與 LINE 提示（第 5、7、14 項） ═════
  ({ context, page } = await ctxOf({ width: 390, height: 844 }, { userAgent: LINE_UA }));
  await login(page, 'mom01', 'mompass12');
  await page.locator('#cubSelLabel').waitFor();
  assert.match(await page.locator('#cubSelLabel').innerText(), /^切換孩子/);
  assert.ok(await page.locator('#cubSelLabel').isVisible());
  assert.equal(await page.locator('label[for=cubSel] #cubSel').count(), 1);
  await page.locator('.levelchip').first().waitFor();
  assert.match(await page.locator('.levelchip').first().innerText(), /還沒有級別，正在做第一步：/);
  assert.doesNotMatch(await page.content(), /新入團：先進行/);
  { const sw = await page.evaluate(() => document.documentElement.scrollWidth); assert.ok(sw <= 390, '家長首頁沒有橫向捲動 ' + sw); }
  if (SHOT) await page.screenshot({ path: path.join(SHOT, 'pre-parent-kidswitch.png') });
  await page.evaluate(() => renderMine());
  await page.locator('#a2hs').waitFor();
  assert.match(await page.locator('#a2hs').textContent(), /加入主畫面/);
  assert.match(await page.locator('#lineTip').innerText(), /用預設瀏覽器開啟/);
  await context.close();

  // ═════ 上線前最終檢查：320 寬的小手機，切換孩子的選單至少看得到三個字；375 寬不退步 ═════
  for (const [w, need] of [[320, 0], [375, 122]]) { // 122：不同機器的字型會差 1px（原本寫 123，在這台量到 122，main 上也一樣）
    ({ context, page } = await ctxOf({ width: w, height: 640 }));
    await login(page, 'mom01', 'mompass12');
    await page.locator('#cubSel').waitFor();
    await page.waitForTimeout(300);
    const k = await page.evaluate(() => {
      const s = document.getElementById('cubSel'); const cs = getComputedStyle(s); const h = document.getElementById('title');
      return { text: s.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), fs: parseFloat(cs.fontSize), h: s.getBoundingClientRect().height, right: s.getBoundingClientRect().right,
        tsw: h.scrollWidth, tcw: h.clientWidth, th: h.getBoundingClientRect().height, sw: document.documentElement.scrollWidth, name: s.labels[0] ? s.labels[0].textContent : '' };
    });
    // 選單裡放字的空間：三個字＋「…」＋右邊的箭頭（箭頭約 24px）
    assert.ok(k.text >= Math.max(need, k.fs * 4 + 24), w + ' 寬：選單至少放得下三個字 ' + JSON.stringify(k));
    assert.ok(k.h >= 44, w + ' 寬：選單高度至少 44 ' + JSON.stringify(k));
    assert.ok(k.right <= w && k.sw <= w, w + ' 寬：沒有橫向捲動、選單沒有超出畫面 ' + JSON.stringify(k));
    assert.ok(k.tsw <= k.tcw + 1 && k.th < 40, w + ' 寬：標題沒有被截斷、只有一行 ' + JSON.stringify(k));
    assert.match(k.name, /切換/, '選單仍然有標籤（給報讀軟體）');
    if (SHOT) await page.screenshot({ path: path.join(SHOT, 'final-kidswitch-' + w + '.png'), clip: { x: 0, y: 0, width: w, height: 90 } });
    await context.close();
  }

  // ═════ 上線前最終檢查：綁定碼註冊第 2 步先檢查帳號有沒有人用；邀請碼說明指到登入頁最下面的「我有綁定碼」 ═════
  {
    assert.ok(!html.includes('註冊新帳號 → 我有綁定碼'), '邀請碼說明不再寫「註冊新帳號 → 我有綁定碼」');
    assert.equal(html.split('登入 → 登入頁最下面的『我有綁定碼』').length - 1, 2, '畫面說明與複製給對方的訊息都改了');
    const cub = call(O, 'cubList', { _sec: '小狼' }).cubs.find((c) => c.name === '測試小狼甲');
    const code = call(O, 'cubNewCode', { _sec: '小狼', cubId: cub.cubId });
    assert.ok(code.code, JSON.stringify(code));
    ({ context, page } = await ctxOf({ width: 390, height: 844 }));
    const sent = [];
    page.on('request', (rq) => { if (rq.url() === GAS && rq.method() === 'POST') { try { sent.push(JSON.parse(rq.postData()).action); } catch (e) { /* 不是 JSON */ } } });
    await page.goto(PAGE + '#login');
    await page.locator('#loginCard').waitFor();
    // 「我有綁定碼」在登入頁下面的卡片，不在「註冊新帳號」流程裡
    const codeBtn = page.locator('#app button', { hasText: '我有綁定碼' });
    assert.equal(await codeBtn.count(), 1, '登入頁有「我有綁定碼」');
    await codeBtn.click();
    await page.locator('input[name=code]').waitFor();
    assert.match(await page.locator('#f button[type=submit]').innerText(), /下一步：設定帳號/);
    assert.doesNotMatch(await page.locator('#app').innerText(), /setup/);
    await page.fill('input[name=code]', code.code); await page.fill('input[name=childName]', '測試小狼甲');
    await page.click('#f button[type=submit]');
    await page.locator('input[name=nickname]').waitFor();
    assert.equal(await page.locator('input[name=nickname]').getAttribute('maxlength'), '30');
    // 已經有人用的帳號：停在第 2 步、帳號欄標紅，不會走到個資說明
    await page.fill('input[name=username]', 'mom01'); await page.fill('input[name=password]', 'newpass123'); await page.fill('input[name=password2]', 'newpass123'); await page.fill('input[name=nickname]', '測試爸爸');
    await page.click('#f button[type=submit]');
    await page.locator('#f .out .msg, #f .out').filter({ hasText: /./ }).first().waitFor();
    assert.match(await page.locator('#app h2').first().innerText(), /註冊第 2 步/, '帳號重複時停在第 2 步');
    assert.equal(await page.locator('#u').getAttribute('aria-invalid'), 'true');
    assert.ok(sent.includes('usernameCheck'), '第 2 步有先問帳號 ' + sent.join());
    // 換一個沒人用的帳號就往下
    await page.fill('input[name=username]', 'dad_final01');
    await page.click('#f button[type=submit]');
    await page.waitForFunction(() => /註冊第 3 步/.test(document.querySelector('#app h2').textContent));
    // 限速（available: null）不擋：直接讓後端回 null，仍然走到第 3 步
    await page.locator('#back').click();
    await page.locator('input[name=nickname]').waitFor();
    await page.route(GAS, (rt) => {
      let a = ''; try { a = JSON.parse(rt.request().postData()).action; } catch (e) { /* 不是 JSON */ }
      if (a === 'usernameCheck') return rt.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ ok: true, available: null }) });
      return rt.fallback();
    });
    await page.fill('input[name=username]', 'mom01'); await page.fill('input[name=password]', 'newpass123'); await page.fill('input[name=password2]', 'newpass123');
    await page.click('#f button[type=submit]');
    await page.waitForFunction(() => /註冊第 3 步/.test(document.querySelector('#app h2').textContent));
    await context.close();
  }

  // ═════ 附錄第 116 點：360 寬 Android 的頁首、「還有 X」在孩子卡正下方 ═════
  ({ context, page } = await ctxOf({ width: 360, height: 780 }));
  await login(page, 'mom01', 'mompass12');
  await page.locator('#otherKids').waitFor();
  assert.equal(await page.locator('.hero #otherKids').count(), 1, '提示在孩子卡裡');
  await page.waitForTimeout(400); // 等公告、活動插進來
  {
    const order = await page.evaluate(() => {
      const k = document.querySelector('#otherKids').getBoundingClientRect().top;
      const others = [...document.querySelectorAll('#app > section.card:not(.hero), #app > .card:not(.hero)')].map((e) => e.getBoundingClientRect().top);
      return { k, min: Math.min(...others) };
    });
    assert.ok(order.k < order.min, '「還有 X」在公佈欄等卡片上面 ' + JSON.stringify(order));
  }
  {
    const t = await page.evaluate(() => { const h = document.getElementById('title'); const r = h.getBoundingClientRect(); return { sw: h.scrollWidth, cw: h.clientWidth, h: r.height, text: h.textContent }; });
    assert.ok(t.sw <= t.cw + 1, '標題沒有被截斷 ' + JSON.stringify(t));
    assert.ok(t.h < 40, '標題只有一行 ' + JSON.stringify(t));
    assert.ok(await page.locator('#cubSelLabel .kw-s').isVisible(), '窄螢幕顯示「切換」');
    assert.ok(await page.locator('#cubSelLabel .kw-l').isHidden());
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(sw <= 360, '沒有橫向捲動 ' + sw);
  }
  if (SHOT) await page.screenshot({ path: path.join(SHOT, 'pre-parent-360.png') });
  // 註冊暫存的密碼：離開註冊流程（回首頁）就清掉，返回鍵紀錄裡的也一樣
  {
    const r = await page.evaluate(() => {
      const ctx = { username: 'x', password: 'abcd1234', password2: 'abcd1234' };
      signupDraft.password = 'abcd1234'; signupDraft.password2 = 'abcd1234'; signupDraft.username = 'x';
      navEntries.push({ name: 'renderSignup2', args: [ctx], snap: {}, key: 'test' });
      dropDraftPw('renderSignup3');
      const kept = signupDraft.password;
      renderHome();
      return { kept, pw: signupDraft.password, pw2: signupDraft.password2, user: signupDraft.username, ctx: ctx.password };
    });
    assert.deepEqual(r, { kept: 'abcd1234', pw: undefined, pw2: undefined, user: 'x', ctx: undefined });
  }
  await context.close();

  // ═════ 分團團長的帳號頁：只列自己分團、只能產生臨時碼、提醒會登出所有裝置（決定 A、第 8 項） ═════
  ({ context, page } = await ctxOf({ width: 390, height: 844 }));
  await login(page, 'leader01', 'leaderpass1');
  await page.waitForFunction(() => state.mode === 'admin');
  assert.equal(await page.evaluate(() => pageOk('accounts')), true);
  await page.evaluate(() => goAdmin('accounts'));
  await page.locator('#accScope').waitFor();
  assert.match(await page.locator('#accScope').innerText(), /只列幼童軍的家長與服務員帳號/);
  const rows = await page.locator('#list .list-row').allInnerTexts();
  assert.equal(rows.length, 1, rows.join('|'));
  assert.match(rows[0], /mom01/);
  assert.match(rows[0], /測試小狼甲/);
  assert.doesNotMatch(rows[0], /測試稚齡乙/, '小狼團長看不到同一位家長在稚齡的孩子（附錄第 116 點）');
  await page.locator('#list [data-m]').click();
  await page.locator('.sheet #tcWarn').waitFor();
  assert.match(await page.locator('.sheet #tcWarn').innerText(), /所有裝置登出/);
  assert.equal(await page.locator('.sheet #st').count(), 0, '分團團長不能停用');
  assert.equal(await page.locator('.sheet #del').count(), 0, '分團團長不能刪除');
  await page.locator('.sheet #tc').click();
  await page.locator('.sheet .copytext').waitFor();
  assert.match(await page.locator('.sheet .copytext').innerText(), /所有裝置都已登出/);
  if (SHOT) { await page.waitForTimeout(600); await page.screenshot({ path: path.join(SHOT, 'pre-leader-tempcode.png') }); }
  await page.locator('.sheet [data-close]').click();

  // ═════ 名單匯入：家長先註冊、核准時建立的團員不會重複（決定 D） ═════
  const before = env.rows('小狼名單').length;
  await page.evaluate(() => goAdmin('io'));
  await page.locator('#ioText').waitFor();
  await page.fill('#ioText', '姓名,小隊,入團日\n測試小狼甲,一小隊,2024-09-01\n測試小狼新,一小隊,2025-02-01');
  await page.locator('#ioCheck').click();
  await page.waitForFunction(() => /檢查通過/.test(document.querySelector('#ioOut').innerText));
  const chk = await page.locator('#ioOut').innerText();
  assert.match(chk, /會新增 1 位團員/);
  assert.match(chk, /略過已經在名單上的 1 位[\s\S]*測試小狼甲/);
  assert.match(chk, /小隊或入團日和名單不同/);
  assert.equal(env.rows('小狼名單').length, before, '檢查不寫入');
  await page.locator('#ioGo').click();
  await page.waitForFunction(() => /已新增 1 位團員/.test(document.querySelector('#ioOut').innerText));
  assert.equal(env.rows('小狼名單').length, before + 1);
  assert.equal(env.rows('小狼名單').filter((x) => x[1] === '測試小狼甲').length, 1, '沒有重複建檔');
  await context.close();

  // ═════ 官網：加入我們、頁尾照勾選顯示；行事曆合併重複列、標示未定；註冊教學有「還沒入團的家長」（決定 B、第 10、13 項） ═════
  ({ context, page } = await ctxOf({ width: 390, height: 844 }));
  await page.goto(BASE + 'join/');
  await page.locator('#infoCard:not([hidden])').waitFor();
  const info = await page.locator('#infoList').innerText();
  assert.match(info, /聯絡方式[\s\S]*請私訊測試用 LINE 官方帳號/);
  assert.match(info, /集會時間[\s\S]*每週六下午兩點/);
  assert.doesNotMatch(info, /收費|1000 元|集會地點/);
  assert.doesNotMatch(await page.content(), /準備中/);
  const foot = await page.locator('#footInfo').innerText();
  assert.match(foot, /集會時間：每週六下午兩點/);
  assert.match(foot, /聯絡方式：請私訊測試用 LINE 官方帳號/);
  if (SHOT) await page.screenshot({ path: path.join(SHOT, 'pre-site-join-info.png'), fullPage: true });
  await page.goto(BASE + 'join/register/');
  await page.locator('#regContact:not([hidden])').waitFor();
  assert.match(await page.locator('#newFamily').innerText(), /先帶孩子來體驗[\s\S]*請私訊測試用 LINE 官方帳號/);
  await page.goto(BASE + 'calendar/');
  await page.locator('#calMonth .mcal-t').waitFor();
  await page.locator('#calAll summary').click();
  const tbl = page.locator('#calList table.cal');
  await tbl.waitFor();
  const trs = await tbl.locator('tbody tr').allInnerTexts();
  assert.equal(trs.filter((t) => /^4\/10/.test(t)).length, 1, '同一天同地點的兩列合併成一列：' + trs.join('|'));
  assert.match(trs.find((t) => /^4\/10/.test(t)), /童軍、行義童軍/);
  assert.match(trs.find((t) => /^5\/1/.test(t)), /地點未定/);
  assert.ok((await tbl.locator('.tag.tbd').count()) >= 1);
  assert.match(await page.locator('#calList').innerText(), /標「未定」的是日期或地點還沒確定/);
  if (SHOT) await page.screenshot({ path: path.join(SHOT, 'pre-site-calendar.png'), fullPage: true });
  // 都沒勾：整張卡不出現、也沒有「準備中」
  { const cur = call(O, 'officialGet').official; Object.values(cur.info).forEach((x) => { x.show = false; }); assert.equal(call(O, 'officialSave', { official: cur }).ok, true); }
  await page.evaluate(() => localStorage.clear());
  await page.goto(BASE + 'join/');
  await page.waitForFunction(() => !/載入中/.test(document.body.innerText));
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#infoCard').isHidden(), true);
  assert.equal(await page.locator('#footInfo').isHidden(), true);
  assert.doesNotMatch(await page.content(), /準備中/);
  await context.close();

  // ═════ 附錄第 119 點：360 寬標題列的稱呼完整顯示；官網可點範圍與大圖區對比 ═════
  {
    env.api({ action: 'register', identity: '服務員', username: 'staff119', password: 'staffpass9x', nickname: '測試服務員', staffSection: '小狼' });
    const rq = call(O, 'requestList', { _sec: '小狼' }).items.find((x) => x.type === '服務員');
    assert.equal(call(O, 'requestApprove', { _sec: '小狼', requestId: rq.requestId }).ok, true);
    for (const [u, pw, want] of [['staff119', 'staffpass9x', '測試服務員，您好'], ['leader01', 'leaderpass1', '小狼團長，您好']]) {
      ({ context, page } = await ctxOf({ width: 360, height: 780 }));
      await login(page, u, pw);
      await page.locator('#hello').waitFor();
      await page.waitForTimeout(300);
      const h = await page.evaluate(() => { const e = document.getElementById('hello'); return { text: e.textContent, sw: e.scrollWidth, cw: e.clientWidth, doc: document.documentElement.scrollWidth, badge: getComputedStyle(document.getElementById('title'), '::before').width }; });
      assert.equal(h.text, want);
      assert.ok(h.sw <= h.cw + 1, '360 寬稱呼完整顯示，沒有變成 … ' + JSON.stringify(h));
      assert.ok(h.doc <= 360, '沒有橫向捲動 ' + JSON.stringify(h));
      assert.equal(h.badge, '34px', '「22」圓章還在');
      if (SHOT) await page.screenshot({ path: path.join(SHOT, 'pre-hello-360-' + u + '.png') });
      await context.close();
    }
    ({ context, page } = await ctxOf({ width: 390, height: 844 }));
    for (const p of ['', 'join/', 'calendar/', 'progress/cub/']) {
      await page.goto(BASE + p);
      await page.waitForTimeout(900);
      const small = await page.evaluate(() => [...document.querySelectorAll('a[href], button, summary')].filter((el) => {
        const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !el.closest('[hidden]') && !el.matches('.skip') && !(el.closest('details:not([open])') && !el.closest('summary')) && (r.width < 43.5 || r.height < 43.5);
      }).map((el) => el.tagName + ':' + el.textContent.trim().slice(0, 10) + ' ' + Math.round(el.getBoundingClientRect().width) + 'x' + Math.round(el.getBoundingClientRect().height)));
      assert.deepEqual(small, [], '官網「' + (p || '首頁') + '」可點的東西都至少 44×44');
    }
    await page.goto(BASE);
    await page.locator('#heroSub').waitFor();
    const worst = await page.evaluate(() => {
      const lum = (c) => { const a = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
      const nums = (s) => (s.match(/rgba?\([^)]+\)/g) || []).map((x) => x.match(/[\d.]+/g).slice(0, 3).map(Number));
      const hero = document.querySelector('.hero'); const fg = nums(getComputedStyle(document.getElementById('heroSub')).color)[0];
      const bgs = nums(getComputedStyle(hero).backgroundImage + ' ' + getComputedStyle(hero).backgroundColor).filter((c) => c.join() !== '0,0,0');
      return Math.min(...bgs.map((b) => { const a = lum(fg), c = lum(b); return (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05); }));
    });
    assert.ok(worst >= 4.5, '官網大圖區的字對比至少 4.5:1，現在 ' + worst.toFixed(2));
    await context.close();
  }

  await browser.close();
  assert.deepEqual(errors, []);
  console.log('prelaunch e2e：通過');
})().catch((e) => { console.error(e); process.exit(1); });
