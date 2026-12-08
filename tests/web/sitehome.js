// 官網首頁再整理（SPEC 附錄第 120 點）：大圖區縮小、「第一次來體驗」搬到加入我們、行事曆是月曆
// （今天＝空心虛線圈、分團＝該分團顏色的空心圈、全團＝實心圈）、下載專區直接進登入、
// 童軍以上直接顯示童軍總會公布的內容。一律在網頁上實際量。測試資料一律虛構。
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const { loadGas } = require('../gas-mock.js');
const { siteRoute } = require('./site-route.js');
const { ROWS } = require('../calendar-fixture.js');

const GAS = 'https://script.google.com/macros/s/TEST/exec';
const BASE = 'https://pages.test/';
const SHOT = process.env.SHOT_DIR || '';

const env = loadGas();
env.ctx.setupCore_();
const made = env.ctx.ensureDefaultAdmin_();
const O = env.api({ action: 'login', username: made.username, password: made.password }).token;
const call = (action, data = {}) => env.api({ action, token: O, ...data });
const GID = '1GoogleSheetCalendarIdForTests120';
env.drive.calFiles = { [GID]: { mime: 'application/vnd.google-apps.spreadsheet', name: '行事曆', sheets: [ROWS] } };

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctxOf = async (vp) => {
    const context = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.route(BASE + '**', siteRoute('<!doctype html><title>x</title>', GAS));
    await page.route(GAS, (rt) => rt.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: env.ctx.doPost({ parameter: {}, postData: { contents: rt.request().postData() } }).t }).catch(() => {}));
    return { context, page };
  };
  const shot = async (page, name, full) => { if (SHOT) await page.screenshot({ path: path.join(SHOT, name + '.png'), fullPage: !!full }); };
  // 某一天那一格的樣子
  const cell = (page, box, day) => page.evaluate(([sel, d]) => {
    const td = [...document.querySelectorAll(sel + ' .mcal-t td')].find((x) => x.querySelector('span') && x.querySelector('span').textContent === String(d));
    if (!td) return null;
    const sp = td.querySelector('span'), cs = getComputedStyle(sp);
    return { cls: td.className, filled: cs.backgroundColor !== 'rgba(0, 0, 0, 0)', shadow: cs.boxShadow, outline: cs.outlineStyle, sr: (td.querySelector('.vh') || {}).textContent || '', size: Math.round(sp.getBoundingClientRect().width) };
  }, [box, day]);

  // ═════ 一、系統裡的集會（沒有接行事曆試算表時）：今天、分團、全團三種標示 ═════
  {
    const today = env.api({ action: 'siteInfo' }).today;
    const [y, m] = today.split('-').map(Number);
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate(), td = +today.slice(8);
    // 找這個月今天以後的兩天（月底不夠就用下個月，下面會換月）
    const pick = (n) => { const d = new Date(Date.UTC(y, m - 1, td + n)); return d.toISOString().slice(0, 10); };
    const dCub = pick(1), dAll = pick(2);
    assert.equal(call('meetingSave', { _sec: '小狼', lines: dCub + ' 測試幼童軍團集會' }).ok, true);
    assert.equal(call('meetingSave', { _sec: '小狼', lines: dAll + ' 測試全團活動', target: '全團' }).ok, true);
    const pub = env.api({ action: 'siteInfo' }).meetings;
    assert.deepEqual(pub.map((x) => x.target).sort(), ['全團', '小狼'], JSON.stringify(pub));
    for (const w of [390, 1280]) {
      const { context, page } = await ctxOf({ width: w, height: 900 });
      await page.goto(BASE);
      await page.locator('#homeCal .mcal-t').waitFor();
      // 大圖區縮小：不超過第一屏的三成
      const hero = await page.evaluate(() => Math.round(document.querySelector('.hero').getBoundingClientRect().height));
      assert.ok(hero <= (w < 700 ? 260 : 230), w + ' 寬首頁大圖區高度 ' + hero);
      // 首頁沒有給體驗家長看的卡片
      assert.equal(await page.locator('#welcome, .wcard').count(), 0, '首頁沒有「歡迎新家長」');
      // 下載專區：直接進系統登入
      const dl = page.locator('.links a[data-p=downloads]');
      assert.match(await dl.getAttribute('href'), /web\/#downloads$/);
      assert.match(await dl.innerText(), /下載專區[\s\S]*登入後使用/);
      // 月曆：今天是空心虛線圈
      if (dCub.slice(0, 7) === today.slice(0, 7)) {
        const t = await cell(page, '#homeCal', td);
        assert.ok(/today/.test(t.cls) && !t.filled && t.outline === 'dashed' && /今天/.test(t.sr), '今天是空心圈 ' + JSON.stringify(t));
      }
      const goTo = async (date) => { while ((await page.locator('#homeCal').getAttribute('data-ym')) < date.slice(0, 7)) await page.locator('#homeCal button[data-m="1"]').click(); };
      await goTo(dCub);
      const c = await cell(page, '#homeCal', +dCub.slice(8));
      assert.ok(/r1-cub/.test(c.cls) && !c.filled && /rgb\(31, 78, 156\)/.test(c.shadow) && /幼童軍活動/.test(c.sr), '分團集會是該分團顏色的空心圈 ' + JSON.stringify(c));
      await goTo(dAll);
      const a = await cell(page, '#homeCal', +dAll.slice(8));
      assert.ok(/\ball\b/.test(a.cls) && a.filled && /全團活動/.test(a.sr), '全團是實心圈 ' + JSON.stringify(a));
      assert.ok(a.size >= 36, '日期圈夠大 ' + a.size);
      assert.match(await page.locator('#homeCal .mcal-legend').innerText(), /全團/);
      assert.match(await page.locator('#homeCal .mcal-list').innerText(), /測試全團活動/);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= w, '沒有橫向捲動');
      // 換月的按鈕至少 44×44
      const nb = await page.locator('#homeCal button[data-m="1"]').boundingBox();
      assert.ok(nb.width >= 44 && nb.height >= 44, '換月按鈕 ' + JSON.stringify(nb));
      if (w === 390) { await page.goto(BASE); await page.locator('#homeCal .mcal-t').waitFor(); await shot(page, 'r120-home-390', true); }
      // 加入我們：有「第一次來體驗」兩張卡
      await page.goto(BASE + 'join/');
      await page.locator('#welcome').waitFor();
      assert.equal(await page.locator('#welcome .wcard').count(), 2);
      assert.match(await page.locator('#welcome h2').innerText(), /第一次來體驗/);
      // 完整行事曆頁也是月曆
      await page.goto(BASE + 'calendar/');
      await page.locator('#calMonth .mcal-t').waitFor();
      assert.equal(await page.locator('#calAll').getAttribute('open'), null, '清單預設收著');
      await context.close();
    }
  }

  // ═════ 二、接了團長的行事曆試算表：全團實心、分團空心、日期未定另外列 ═════
  {
    const cur = call('officialGet').official;
    assert.equal(call('officialSave', { official: { ...cur, calendarFile: GID } }).ok, true);
    const { context, page } = await ctxOf({ width: 390, height: 900 });
    await page.goto(BASE + 'calendar/');
    await page.locator('#calMonth .mcal-t').waitFor();
    assert.equal(await page.locator('#calMonth').getAttribute('data-ym'), '2027-01', '從第一筆活動的月份開始');
    const d1 = await cell(page, '#calMonth', 1), d16 = await cell(page, '#calMonth', 16), d2 = await cell(page, '#calMonth', 2);
    assert.ok(d1.filled && /\ball\b/.test(d1.cls), '1/1 全團是實心圈 ' + JSON.stringify(d1));
    assert.ok(!d16.filled && /r1-cub/.test(d16.cls), '1/16 幼童軍是空心圈 ' + JSON.stringify(d16));
    assert.ok(!d2.filled && d2.shadow === 'none' && !d2.cls.trim(), '沒有活動的日子沒有圈 ' + JSON.stringify(d2));
    assert.match(await page.locator('#calMonth .mcal-list').innerText(), /七星山[\s\S]*某某林場/);
    assert.match(await page.locator('#calTbd').innerText(), /日期未定[\s\S]*7月底8月初/);
    assert.ok(!/王小明|傳統登山|值日甲隊/.test(await page.content()), '只有日期、團群、地點');
    await shot(page, 'r120-calendar-390', true);
    await context.close();
  }

  // ═════ 三、童軍以上：直接顯示童軍總會公布的內容（不用等團長按核對完成） ═════
  {
    const { context, page } = await ctxOf({ width: 390, height: 900 });
    for (const s of ['scout', 'venture', 'rover']) {
      await page.goto(BASE + 'progress/' + s + '/');
      await page.locator('#catBody details.lv').first().waitFor();
      assert.equal(await page.locator('#catWip').isHidden(), true, s + ' 不是準備中');
      assert.equal(await page.locator('#catVerify').innerText(), '以下是中華民國童軍總會公布的內容。');
      assert.ok(!/整理中/.test(await page.locator('main').innerText()), s + ' 沒有「整理中」');
    }
    await page.goto(BASE + 'progress/');
    await page.locator('.pickunit').waitFor();
    assert.ok(!/整理中/.test(await page.locator('.pickunit').innerText()));
    await page.goto(BASE + 'progress/scout/');
    await page.locator('#catBody details.lv').first().waitFor();
    await shot(page, 'r120-scout-390');
    await context.close();
  }

  await browser.close();
  assert.deepEqual(errors, []);
  console.log('sitehome e2e：通過');
})().catch((e) => { console.error(e); process.exit(1); });
