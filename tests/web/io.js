// 匯入匯出頁的網頁測試（SPEC 附錄第 85 點）：貼上 → 檢查 → 匯入；選檔案；下載 CSV。測試資料一律虛構。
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
  call(L, 'squadSave', { type: 'add', name: '一小隊' });

  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8').replace(/^const GAS_URL = '[^']*';/m, `const GAS_URL = '${GAS}';`);
  const browser = await chromium.launch();
  const context = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block', acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('dialog', (d) => d.accept());
  await page.route('https://pages.test/**', (rt) => rt.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
  await page.route(GAS, (rt) => {
    const body = env.ctx.doPost({ parameter: {}, postData: { contents: rt.request().postData() } }).t;
    rt.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body });
  });
  const noHScroll = async (what) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), what + '：不可以左右捲動');
  const out = () => page.locator('#ioOut').innerText();
  const pick = async (k) => { await page.locator(`#ioKinds [data-io=${k}]`).click(); };
  const run = async (text, doneRe) => {
    await page.fill('#ioText', text);
    assert.equal(await page.locator('#ioGo').isDisabled(), true, '還沒檢查不能匯入');
    await page.locator('#ioCheck').click();
    await page.getByText('檢查通過').waitFor();
    await page.locator('#ioGo').click();
    await page.waitForFunction((re) => new RegExp(re).test(document.querySelector('#ioOut').innerText), doneRe.source);
  };

  await page.goto(PAGE);
  await page.locator('nav.tabs button[data-v=login]').click();
  await page.fill('input[name=username]', 'leader01'); await page.fill('input[name=password]', 'leaderpass1');
  await page.click('button[type=submit]');
  await page.locator('#adminQuick').waitFor();
  await page.evaluate(() => goAdmin('io'));
  await page.locator('#ioKinds').waitFor();
  await noHScroll('匯入匯出頁');

  // ① 名單：從 Excel 複製貼上（Tab 分隔，含標題列）
  await run('姓名\t小隊\t入團日\n測試團員甲\t一小隊\t2025-09-01\n測試團員乙\t一小隊\t2025-09-01', /已新增 2 位團員/);
  assert.deepEqual(env.rows('小狼名單').map((x) => [x[1], x[2], x[3]]), [['測試團員甲', '一小隊', '2025-09-01'], ['測試團員乙', '一小隊', '2025-09-01']]);

  // ② 頒章紀錄：有錯時指出哪一列、不能匯入；改對後檢查會說會新增幾筆
  await pick('awards');
  await page.fill('#ioText', '姓名,級別或章,頒發日期\n測試團員甲,羚羊,2026-03-01\n不存在的人,狼,2026-03-01');
  await page.locator('#ioCheck').click();
  await page.getByText('還不能匯入').waitFor();
  assert.match(await out(), /第 2 列：名單裡找不到「不存在的人」/);
  assert.equal(await page.locator('#ioGo').isDisabled(), true);
  await page.fill('#ioText', '姓名,級別或章,頒發日期\n測試團員甲,羚羊,2026-03-01\n測試團員乙,"嚮導",2026/5/5');
  await page.locator('#ioCheck').click();
  await page.getByText('會新增 3 筆頒章').waitFor(); // 甲：剛入團＋羚羊；乙：嚮導
  await page.locator('#ioGo').click();
  await page.getByText('已匯入 3 筆頒章紀錄').waitFor();
  assert.equal(env.rows('頒章紀錄').length, 3);

  // ③ 出席（點名表）：選 CSV 檔，符號 O／假 會自動轉換
  await pick('att');
  await page.setInputFiles('#ioFile', { name: '點名表.csv', mimeType: 'text/csv', buffer: Buffer.from('﻿姓名,2026-10-11,2026-10-25\r\n測試團員甲,O,假\r\n測試團員乙,遲到,\r\n', 'utf8') });
  await page.getByText('檔案已讀入').waitFor();
  await page.locator('#ioCheck').click();
  await page.getByText('會新增 3 筆出席紀錄、2 場集會').waitFor();
  await page.locator('#ioGo').click();
  await page.getByText('已匯入 3 筆出席紀錄').waitFor();
  assert.deepEqual(env.rows('出席紀錄').map((x) => x[2]).sort(), ['出席', '請假', '遲到']);

  // ④ 行事曆、⑤ 活動
  await pick('cal');
  await run('日期,名稱\n2027-02-20,團集會\n2027-03-06,春季健行（大活動）', /已新增 2 場集會/);
  assert.equal(env.rows('集會行事曆').find((x) => x[1] === '2027-03-06')[7], '大活動');
  await pick('events');
  await run('活動名稱,活動日期,結束日期,開始報名,結束報名,每人費用,人數上限,說明\n冬季露營,2026-12-12,2026-12-13,2026-11-10 08:00,2026-12-05,1200,40,兩天一夜', /已新增 1 個活動/);
  assert.equal(env.rows('活動')[0][1], '冬季露營');
  await noHScroll('匯入後');

  // 匯出：團員名單、一位團員的完整紀錄、範例檔
  const dl = async (click) => { const d = page.waitForEvent('download'); await click(); return fs.readFileSync(await (await d).path(), 'utf8'); };
  const list = await dl(() => page.locator('#xCubs').click());
  assert.match(list, /姓名,小隊,入團日,目前級別,狀態,職務,離團日/);
  assert.match(list, /測試團員甲,一小隊,2025-09-01,羚羊,在團/);
  await page.locator('#xCub').click();
  await page.fill('.sheet #xq', '乙');
  const one = await dl(() => page.locator('.sheet [data-x]').first().click());
  assert.match(one, /22團 團員紀錄,測試團員乙[\s\S]*嚮導,2026-05-05[\s\S]*2026-10-11,團集會,遲到/);
  await page.locator('.sheet [data-close]').click();
  const sample = await dl(() => page.locator('#ioSample').click());
  assert.match(sample, /活動名稱,活動日期,結束日期,開始報名,結束報名,每人費用,人數上限,說明/);

  assert.deepEqual(errors, [], '網頁沒有錯誤');
  await browser.close();
  console.log('匯入匯出網頁測試通過（名單、頒章、出席、行事曆、活動的匯入；名單與單一團員紀錄的匯出；範例檔）');
})().catch((e) => { console.error(e); process.exit(1); });
