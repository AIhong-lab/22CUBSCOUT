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
    // 服務員內部的會議不放在給家長看的行事曆（附錄第 121 點）
    const dStaff = pick(3);
    assert.equal(call('meetingSave', { _sec: '小狼', lines: dStaff + ' 測試服務員例行會議', target: '全團' }).ok, true);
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
      await goTo(dStaff);
      assert.ok(!/服務員例行會議/.test(await page.locator('#homeCal').innerText()), '首頁行事曆沒有服務員會議');
      if (dStaff.slice(0, 7) !== dAll.slice(0, 7) || dStaff.slice(0, 7) !== dCub.slice(0, 7)) { /* 跨月時那一天可能和別的活動不同月，下面只檢查同月的情況 */ }
      else assert.ok(!(await cell(page, '#homeCal', +dStaff.slice(8))).cls.includes('on'), '服務員會議那天沒有圈');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= w, '沒有橫向捲動');
      // 換月的按鈕至少 44×44
      const nb = await page.locator('#homeCal button[data-m="1"]').boundingBox();
      assert.ok(nb.width >= 44 && nb.height >= 44, '換月按鈕 ' + JSON.stringify(nb));
      if (w === 390) { await page.goto(BASE); await page.locator('#homeCal .mcal-t').waitFor(); await shot(page, 'r120-home-390', true); }
      // 加入我們：有「第一次來體驗」兩張卡
      await page.goto(BASE + 'join/');
      await page.locator('#welcome').waitFor();
      assert.equal(await page.locator('#welcome .wcard').count(), 2);
      // 加入步驟第 1 步：沒有任何聯絡方式時不指向不存在的卡片
      assert.equal(await page.locator('#infoCard').isHidden(), true);
      assert.equal(await page.locator('#joinHow').innerText(), '先和我們聯絡');
      assert.match(await page.locator('#ageGuide').innerText(), /8 歲、11～12 歲、14～15 歲、17～18 歲/);
      assert.match(await page.locator('#welcome h2').innerText(), /第一次來體驗/);
      // 完整行事曆頁也是月曆
      await page.goto(BASE + 'calendar/');
      await page.locator('#calMonth .mcal-t').waitFor();
      assert.equal(await page.locator('#calMonth').getAttribute('data-ym'), today.slice(0, 7), '一打開是這個月');
      assert.ok(!/服務員例行會議/.test(await page.locator('main').innerText()), '行事曆頁沒有服務員會議');
      assert.equal(await page.locator('#calAll').getAttribute('open'), null, '清單預設收著');
      await context.close();
    }
  }

  // ═════ 一之二、點日期看當天活動（#calDay）：預設藏著，這個月有可以點的日期才有提示；標題只當文字顯示 ═════
  {
    const TIP = '點一個有圈圈的日期，看當天的集會與活動';
    const BAD = '<img src=x onerror=__xss=1>測試惡意標題';
    const today = env.api({ action: 'siteInfo' }).today;
    const [y, m] = today.split('-').map(Number);
    const dBad = new Date(Date.UTC(y, m - 1, +today.slice(8) + 4)).toISOString().slice(0, 10);
    assert.equal(call('meetingSave', { _sec: '小狼', lines: dBad + ' ' + BAD }).ok, true);
    assert.ok(env.api({ action: 'siteInfo' }).meetings.some((x) => x.date === dBad && x.name === BAD), '惡意標題原樣存進去（由網頁負責跳脫）');
    const dayState = (page) => page.evaluate(() => { const b = document.getElementById('calDay'); return { hidden: b.hidden, text: b.textContent, day: b.dataset.day || '', live: b.getAttribute('aria-live'), shown: b.getBoundingClientRect().height > 0 }; });
    const xss = (page) => page.evaluate(() => ({ flag: typeof window.__xss, imgs: document.querySelectorAll('main img[src="x"], #calDay img, .mcal img').length }));
    for (const [url, box] of [['calendar/', '#calMonth'], ['', '#homeCal']]) {
      const { context, page } = await ctxOf({ width: 390, height: 900 });
      await page.goto(BASE + url);
      await page.locator(box + ' .mcal-t').waitFor();
      const ymOf = () => page.locator(box).getAttribute('data-ym');
      const move = async (n) => { for (let i = 0; i < Math.abs(n); i++) await page.locator(`${box} button[data-m="${n > 0 ? 1 : -1}"]`).click(); };
      // 一打開（這個月）：有可以點的日期才有提示
      const n0 = await page.locator(box + ' td[data-d]').count();
      let st = await dayState(page);
      assert.equal(st.live, 'polite');
      assert.deepEqual([st.hidden, st.text], n0 ? [false, TIP] : [true, ''], url + ' 一打開 ' + JSON.stringify(st));
      // 沒有活動的月份：提示不出現
      await move(3);
      assert.equal(await page.locator(box + ' td[data-d]').count(), 0);
      st = await dayState(page);
      assert.deepEqual([st.hidden, st.text, st.shown], [true, '', false], url + ' 沒有活動的月份 ' + JSON.stringify(st));
      // 回到有活動的月份：提示出現
      await move(-3);
      while ((await ymOf()) < dBad.slice(0, 7)) await move(1);
      st = await dayState(page);
      assert.deepEqual([st.hidden, st.text, st.shown], [false, TIP, true], url + ' 有活動的月份 ' + JSON.stringify(st));
      // 點有活動的日期：下面顯示當天活動；惡意標題只是文字
      const td = page.locator(`${box} td[data-d="${dBad}"]`);
      assert.equal(await td.getAttribute('role'), 'button');
      await td.click();
      st = await dayState(page);
      assert.equal(st.hidden, false); assert.equal(st.day, dBad);
      assert.equal(await page.locator('#calDay h3').innerText(), `${+dBad.slice(5, 7)} 月 ${+dBad.slice(8, 10)} 日`);
      assert.ok((await page.locator('#calDay').innerText()).includes(BAD), '當天活動的標題照字面顯示：' + st.text);
      assert.ok(!st.text.includes(TIP), '顯示當天活動時沒有提示文字');
      assert.deepEqual(await xss(page), { flag: 'undefined', imgs: 0 }, '惡意標題不會變成標籤、不會執行');
      // 鍵盤也可以（Enter）：換一天
      const other = page.locator(`${box} td[data-d]:not([data-d="${dBad}"])`).first();
      if (await other.count()) {
        const k = await other.getAttribute('data-d');
        await other.focus(); await page.keyboard.press('Enter');
        assert.equal((await dayState(page)).day, k, '鍵盤 Enter 換成另一天');
        assert.ok(!(await page.locator('#calDay').innerText()).includes(BAD) || k === dBad);
        await td.focus(); await page.keyboard.press(' ');
        assert.equal((await dayState(page)).day, dBad);
      }
      // 換到沒有活動的月份：當天活動清掉、整塊藏起來；再回來是提示
      await move(3);
      st = await dayState(page);
      assert.deepEqual([st.hidden, st.text, st.day], [true, '', ''], url + ' 換月後 ' + JSON.stringify(st));
      await move(-3);
      st = await dayState(page);
      assert.deepEqual([st.hidden, st.text, st.day], [false, TIP, ''], url + ' 換回來 ' + JSON.stringify(st));
      assert.deepEqual(await xss(page), { flag: 'undefined', imgs: 0 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, '沒有橫向捲動');
      await context.close();
    }
    // 資料讀不到：提示不出現（有「重新載入」按鈕）
    {
      const { context, page } = await ctxOf({ width: 390, height: 900 });
      await page.unroute(GAS);
      await page.route(GAS, (rt) => rt.abort());
      await page.goto(BASE + 'calendar/');
      await page.locator('#calMonth [data-retry]').waitFor();
      const st = await dayState(page);
      assert.deepEqual([st.hidden, st.text], [true, ''], '讀不到資料時 ' + JSON.stringify(st));
      const rb = await page.locator('#calMonth [data-retry]').boundingBox();
      assert.ok(rb.height >= 44, '「重新載入」按鈕 ' + JSON.stringify(rb));
      await context.close();
    }
  }

  // ═════ 一之三、白話小詞典搜尋：只留符合的詞條，找不到時有說明 ═════
  {
    const { context, page } = await ctxOf({ width: 390, height: 900 });
    await page.goto(BASE + 'join/glossary/');
    await page.locator('#glossary dt').first().waitFor();
    const shown = () => page.evaluate(() => [...document.querySelectorAll('#glossary dt')].filter((dt) => !dt.hidden).map((dt) => ({ t: dt.textContent + (dt.nextElementSibling ? dt.nextElementSibling.textContent : ''), dd: dt.nextElementSibling ? !dt.nextElementSibling.hidden : true, h: dt.getBoundingClientRect().height })));
    const total = (await shown()).length;
    assert.ok(total >= 5, '詞條數 ' + total);
    assert.equal(await page.locator('#glossNone').isHidden(), true);
    await page.fill('#glossQ', '綁定');
    let list = await shown();
    assert.ok(list.length >= 1 && list.length < total, '輸入「綁定」剩 ' + list.length + '／' + total);
    assert.ok(list.every((x) => x.t.includes('綁定') && x.dd && x.h > 0), '只剩含「綁定」的詞條 ' + JSON.stringify(list.map((x) => x.t.slice(0, 12))));
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('#glossary dt')].filter((dt) => dt.hidden).every((dt) => dt.getBoundingClientRect().height === 0 && dt.nextElementSibling.hidden)), true, '不符合的詞條和說明一起藏起來');
    assert.equal(await page.locator('#glossNone').isHidden(), true);
    await page.fill('#glossQ', '這個詞不存在zzz');
    list = await shown();
    assert.equal(list.length, 0);
    assert.equal(await page.locator('#glossNone').isVisible(), true);
    assert.equal(await page.locator('#glossNone').innerText(), '沒有找到相關的詞');
    await page.fill('#glossQ', '');
    assert.equal((await shown()).length, total, '清空後全部回來');
    assert.equal(await page.locator('#glossNone').isHidden(), true);
    const qb = await page.locator('#glossQ').boundingBox();
    assert.ok(qb.height >= 44, '搜尋框高度 ' + JSON.stringify(qb));
    await context.close();
  }

  // ═════ 二、接了團長的行事曆試算表：全團實心、分團空心、日期未定另外列 ═════
  {
    const cur = call('officialGet').official;
    assert.equal(call('officialSave', { official: { ...cur, calendarFile: GID } }).ok, true);
    const { context, page } = await ctxOf({ width: 390, height: 900 });
    await page.goto(BASE + 'calendar/');
    await page.locator('#calMonth .mcal-t').waitFor();
    // 一打開是這個月（附錄第 121 點）；這個月沒有活動時，提示下一場在哪個月，按一下就過去
    const today2 = env.api({ action: 'siteInfo' }).today;
    assert.equal(await page.locator('#calMonth').getAttribute('data-ym'), today2.slice(0, 7), '一打開是這個月');
    if (today2 < '2027-01') {
      assert.match(await page.locator('#calMonth .mcal-next').innerText(), /下一場在 2027 年 1 月/);
      const jb = await page.locator('#calMonth .mcal-next button').boundingBox();
      assert.ok(jb.height >= 44 && jb.width >= 44, '「看 1 月」按鈕 ' + JSON.stringify(jb));
      await page.locator('#calMonth .mcal-next button').click();
    }
    assert.equal(await page.locator('#calMonth').getAttribute('data-ym'), '2027-01');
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

  // ═════ 四、審查後修正（附錄第 121 點）：進程總頁每張卡有一句說明、有 FB 時加入步驟指到聯絡卡、進程頁等太久有說明 ═════
  {
    const { context, page } = await ctxOf({ width: 390, height: 900 });
    await page.goto(BASE + 'progress/');
    await page.locator('.pickunit').waitFor();
    const cards = await page.locator('.pickunit a.unit p').allInnerTexts();
    assert.equal(cards.length, 5);
    assert.match(cards.join('|'), /地球、星星、月亮、太陽[\s\S]*羚羊、狼、鹿、豹[\s\S]*初級、中級、高級[\s\S]*獅級、長城、國花[\s\S]*見習羅浮/);
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('.pickunit a.unit p')].every((x) => parseFloat(getComputedStyle(x).fontSize) >= 16)), true, '卡片說明不小於 16px');
    // 詞典：章的叫法、行義的年齡
    await page.goto(BASE + 'join/glossary/');
    const g = await page.locator('main').innerText();
    assert.match(g, /稚齡童軍、幼童軍叫「技能章」，童軍、行義童軍叫「專科章」/);
    assert.match(g, /14 到 18 歲/);
    // 只有 FB 網址、沒勾聯絡資訊時：第 1 步說私訊 FB，也留團集會找團長的退路（2026-12-21 設計審查）
    assert.equal(call('siteContentSave', { fb: 'https://www.facebook.com/example-test-page' }).ok, true);
    await page.goto(BASE + 'join/');
    await page.locator('#infoCard:not([hidden])').waitFor();
    assert.match(await page.locator('#joinHow').innerText(), /FB 粉絲專頁私訊我們，或團集會時直接找團長/);
    await context.close();
    // 進程頁第一次打開、後端回得慢：5 秒後有說明和「再試一次」；資料到了就換成內容
    const slow = await ctxOf({ width: 390, height: 900 });
    await slow.page.route(GAS, async (rt) => {
      const body = rt.request().postData() || '';
      if (/"action":"catalog"/.test(body)) await new Promise((r) => setTimeout(r, 7000));
      rt.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: env.ctx.doPost({ parameter: {}, postData: { contents: body } }).t }).catch(() => {});
    });
    await slow.page.goto(BASE + 'progress/cub/');
    await slow.page.locator('#catSlow').waitFor({ timeout: 6500 });
    const rb = await slow.page.locator('#catRetry').boundingBox();
    assert.ok(rb.height >= 44, '「再試一次」按鈕 ' + JSON.stringify(rb));
    await slow.page.locator('#catBody details.lv').first().waitFor({ timeout: 8000 });
    assert.equal(await slow.page.locator('#catSlow').count(), 0, '資料到了說明就不見');
    // 第二次打開（暫存過期也先顯示）：不用等
    await slow.page.evaluate(() => { const k = 'site:cat:小狼', c = JSON.parse(localStorage.getItem(k)); c.at = 0; localStorage.setItem(k, JSON.stringify(c)); });
    await slow.page.reload();
    await slow.page.locator('#catBody details.lv').first().waitFor({ timeout: 2000 });
    await slow.context.close();
  }

  await browser.close();
  assert.deepEqual(errors, []);
  console.log('sitehome e2e：通過');
})().catch((e) => { console.error(e); process.exit(1); });
