// 榮譽章（紅章、綠章、金章）與童趣樣式的網頁測試（SPEC 附錄第 101 點）。測試資料一律虛構。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, devices } = require('playwright');
const { loadGas } = require('../gas-mock.js');

const ROOT = path.join(__dirname, '..', '..');
const GAS = 'https://script.google.com/macros/s/TEST/exec';
const PAGE = 'https://pages.test/web/';
// 1×1 的 PNG：測試「選照片 → 縮成 JPEG → 上傳」
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

(async () => {
  const env = loadGas(); // 模擬時間 2026-11-14
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
  call(L, 'squadSave', { type: 'add', name: '一小隊' });
  const kid = call(L, 'cubSave', { name: '測試小狼甲', squad: '一小隊', joinDate: '2025-01-01' });
  const kid2 = call(L, 'cubSave', { name: '測試小狼乙', squad: '一小隊', joinDate: '2025-01-01' });
  const v = env.api({ action: 'consentText' }).version;
  env.api({ action: 'register', code: kid.code, childName: '測試小狼甲', username: 'mom01', password: 'mom01pass12', nickname: '小甲媽媽', consentVersion: v });
  call(L, 'meetingSave', { lines: '2026-11-07 團集會\n2026-11-14 團集會' });
  const mids = env.rows('集會行事曆').map((x) => x[0]);
  call(L, 'attendanceSave', { meetingId: mids[0], marks: { [kid.cubId]: '出席' } });

  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8').replace(/^const GAS_URL = '[^']*';/m, `const GAS_URL = '${GAS}';`);
  const browser = await chromium.launch();
  const shot = async (page, name) => { if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, name + '.png'), fullPage: true }); };
  const open = async (opts) => {
    const context = await browser.newContext({ ...opts, serviceWorkers: 'block' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('dialog', (d) => { if (process.env.DBG) console.log('DIALOG', d.message()); d.accept(); });
    await page.route('https://pages.test/**', (rt) => rt.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
    await page.route(GAS, (rt) => {
      const body = env.ctx.doPost({ parameter: {}, postData: { contents: rt.request().postData() } }).t;
      rt.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body });
    });
    const login = async (u, p) => {
      await page.goto(PAGE);
      await page.locator('nav.tabs button[data-v=login]').click();
      await page.fill('input[name=username]', u); await page.fill('input[name=password]', p);
      await page.click('button[type=submit]');
    };
    const noHScroll = async (what) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), what + '：不可以左右捲動');
    const minFont = async (what) => {
      const small = await page.evaluate(() => [...document.querySelectorAll('#app *')].filter((el) => el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && el.offsetParent && !el.closest('.uic, svg') && parseFloat(getComputedStyle(el).fontSize) < 16).map((el) => el.tagName + ':' + el.textContent.trim().slice(0, 12)));
      assert.deepEqual(small, [], what + '：字不可以小於 16px');
    };
    return { page, errors, login, noHScroll, minFont, close: () => context.close() };
  };

  // ═════ 家長（手機）：童趣樣式、榮譽章卡、申請成績與特殊表現紅章 ═════
  let s = await open(devices['iPhone 13']);
  let page = s.page;
  await s.login('mom01', 'mom01pass12');
  await page.locator('#honorCard').waitFor();
  assert.equal(await page.evaluate(() => document.body.classList.contains('kid')), true, '幼童軍家長畫面是童趣模式');
  assert.match(await page.locator('#app').innerText(), /下一步挑戰/);
  assert.match(await page.locator('#honorCard').innerText(), /累計紅章 0 枚/);
  // 紅章集點卡（附錄第 118 點）：五格加一格目標，還沒有紅章時全部是空格
  assert.equal(await page.locator('#redCard .rc').count(), 6);
  assert.equal(await page.locator('#redCard .rc.on').count(), 0);
  assert.match(await page.locator('#redCard').innerText(), /集滿 5 枚紅章，就換到綠章 1 枚/);
  await s.noHScroll('家長首頁'); await s.minFont('家長首頁');
  // 成績紅章：只填科數
  await page.locator('#hGrade').click();
  await page.locator('.sheet #hgN').fill('5');
  await page.locator('.sheet #hgNote').fill('上學期期中');
  assert.match(await page.locator('.sheet').innerText(), /不用填分數/);
  assert.match(await page.locator('.sheet #hgP option').first().innerText(), /出席 1 次、已發 0 枚/);
  await page.locator('.sheet #hgOk').click();
  await page.getByText('達標 5 科・上學期期中').waitFor();
  // 特殊表現：文字＋照片（要勾同意）
  await page.locator('#hSpecial').click();
  await page.locator('.sheet #hsT').fill('校內作文比賽第二名');
  await page.locator('.sheet #hsD').fill('2026-11-01'); // 模擬後端的今天是 2026-11-14
  await page.locator('.sheet #hsF').setInputFiles({ name: 'award.png', mimeType: 'image/png', buffer: PNG });
  await page.locator('.sheet img.hphoto').waitFor();
  await page.locator('.sheet #hsGo').click(); // 沒勾同意 → 擋下（跳提示）
  assert.equal(env.rows('榮譽章紀錄').length, 1);
  await page.locator('.sheet #hsOk').check();
  await page.locator('.sheet #hsGo').click();
  await page.getByText('校內作文比賽第二名（附照片）').waitFor();
  assert.equal(env.drive.blobs.length, 1, '照片存到雲端硬碟');
  await shot(page, 'honor-parent-mobile');
  // 闖關畫面用活潑的用語
  await page.evaluate(() => { state.seg = 'map'; state.view = 'progress'; renderParent(true); });
  await page.getByText('闖關地圖').waitFor();
  assert.deepEqual(await page.locator('#pseg button').allInnerTexts(), ['闖關', '徽章', '出席']);
  await s.noHScroll('闖關'); await s.minFont('闖關');
  await shot(page, 'kid-map-mobile');
  assert.deepEqual(s.errors, []);
  await s.close();

  // ═════ 團長（手機）：首頁提醒 → 審核 → 點名頁發出席紅章 → 發章 → 統計 ═════
  s = await open(devices['iPhone 13']);
  page = s.page;
  await s.login('leader01', 'leaderpass1');
  await page.locator('#adminQuick').waitFor();
  assert.equal(await page.evaluate(() => document.body.classList.contains('kid')), false, '後台不是童趣模式');
  // 系統提示沒有紅色項目時是收起來的，先打開
  await page.evaluate(() => { const d = document.querySelector('#sysTips'); if (d && !d.parentElement.open) d.parentElement.open = true; });
  await page.getByText('有 2 筆紅章申請等團部審核').waitFor();
  await page.evaluate(() => goAdmin('honor'));
  await page.locator('.hreq').first().waitFor();
  assert.equal(await page.locator('.hreq').count(), 2);
  await s.noHScroll('榮譽章待審核'); await s.minFont('榮譽章待審核');
  await shot(page, 'honor-review-mobile');
  // 特殊表現：看照片、核發 2 枚
  const sp = page.locator('.hreq', { hasText: '校內作文比賽第二名' });
  await sp.locator('[data-hphoto]').click();
  await sp.locator('img.hphoto').waitFor();
  await sp.locator('[data-hn]').fill('2');
  await sp.locator('[data-hok]').click();
  await page.waitForFunction(() => document.querySelectorAll('.hreq').length === 1);
  // 成績：達標 5 科、出席 1 次 → 發 1 枚
  assert.match(await page.locator('.hreq').innerText(), /出席 1 次、已發 0 枚 → 這次最多可發 1 枚/);
  await page.locator('.hreq [data-hok]').click();
  await page.getByText('榮譽章申請都審完了，辛苦了！').waitFor();
  assert.deepEqual(env.rows('榮譽章紀錄').map((x) => [x[2], x[4], x[8]]).sort(), [['成績', 1, '已核發'], ['特殊表現', 2, '已核發']]);
  // 點名頁：出席紅章
  await page.evaluate((id) => goAdmin('roll', { meetingId: id }), mids[1]);
  await page.locator('#rows .roll3').first().waitFor();
  await page.locator('#allIn').click();
  await page.locator('#save').click();
  await page.locator('#haSave').waitFor();
  assert.equal(await page.locator('[data-ha]:checked').count(), 2, '準時出席的預設都打勾');
  await page.locator(`[data-ha="${kid2.cubId}"]`).uncheck();
  await page.locator('#haSave').click();
  await page.waitForFunction(() => !/這一場還沒發/.test(document.querySelector('#honorRoll').innerText));
  assert.deepEqual(env.rows('榮譽章紀錄').filter((x) => x[2] === '出席').map((x) => x[1]), [kid.cubId]);
  await s.noHScroll('點名頁出席紅章');
  await shot(page, 'honor-roll-mobile');
  // 發章：特殊活動，全選
  await page.evaluate(() => goAdmin('honor', { tab: 'grant' }));
  await page.locator('#hgAll').check();
  await page.locator('#hgNote').fill('大露營');
  await page.locator('#hgC').fill('2');
  await s.noHScroll('發章');
  await page.locator('#hgGo').click();
  await page.getByText('榮譽章統計').waitFor();
  // 甲：2＋1＋1＋2＝6 枚紅章 → 綠 1、紅 1
  const row = page.locator('#ht tr', { hasText: '測試小狼甲' });
  assert.deepEqual(await row.locator('td').allInnerTexts().then((t) => t.slice(1, 5)), ['0', '1', '1', '6']);
  await s.noHScroll('榮譽章統計'); await s.minFont('榮譽章統計');
  await row.click();
  await page.locator('.sheet [data-hrev]').first().waitFor();
  assert.equal(await page.locator('.sheet [data-hrev]').count(), 4);
  assert.deepEqual(s.errors, []);
  await s.close();

  // ═════ 電腦版：後台選單有「榮譽章」；家長畫面截圖 ═════
  s = await open({ viewport: { width: 1280, height: 900 } });
  page = s.page;
  await s.login('leader01', 'leaderpass1');
  await page.waitForFunction(() => document.body.classList.contains('admin') && !!document.querySelector('#app .card'));
  await page.evaluate(() => goAdmin('honor', { tab: 'list' }));
  await page.getByText('榮譽章統計').waitFor();
  assert.ok(await page.locator('#gseg').getByText('榮譽章').count() >= 1, '「進程與頒章」的頁內切換有榮譽章');
  await shot(page, 'honor-list-desktop');
  assert.deepEqual(s.errors, []);
  await s.close();
  s = await open({ viewport: { width: 1280, height: 900 } });
  page = s.page;
  await s.login('mom01', 'mom01pass12');
  await page.locator('#honorCard').waitFor();
  assert.match(await page.locator('#honorCard').innerText(), /累計紅章 6 枚/);
  // 6 枚紅章：5 枚換成綠章，卡上剩 1 枚，還差 4 枚
  assert.equal(await page.locator('#redCard .rc.on').count(), 1);
  assert.match(await page.locator('#redCard').innerText(), /再 4 枚紅章就換到綠章 1 枚/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, '集點卡不會把畫面撐寬');
  await shot(page, 'honor-parent-desktop');
  assert.deepEqual(s.errors, []);
  await s.close();

  await browser.close();
  console.log('榮譽章網頁測試通過');
})().catch((e) => { console.error(e); process.exit(1); });
