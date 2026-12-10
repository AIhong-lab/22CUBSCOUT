// 22 團官網與後台「官網設定」的網頁測試（SPEC 附錄第 103 點）。測試資料一律虛構。
// 官網（site/）放在 https://pages.test/，系統（web/）在 https://pages.test/web/，和正式網站的結構一樣。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { loadGas } = require('../gas-mock.js');
const { xlsxEntries, ROWS } = require('../calendar-fixture.js');

const ROOT = path.join(__dirname, '..', '..');
const GAS = 'https://script.google.com/macros/s/TEST/exec';
const BASE = 'https://pages.test/';
const SHOT = process.env.SHOT_DIR;

(async () => {
  const env = loadGas(); // 模擬時間 2026-11-14
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
  const made = env.ctx.ensureDefaultAdmin_();
  const O = env.api({ action: 'login', username: made.username, password: made.password }).token;
  call(L, 'meetingSave', { lines: '2026-11-21 幼童軍團集會\n2026-12-05 小隊競賽日' });
  assert.equal(call(L, 'noticeSave', { title: '集會請帶水壺', content: '天氣熱，請帶水壺。' }).ok, true);
  assert.equal(call(O, 'noticeSave', { title: '全團冬季露營', content: '詳情請看活動報名。', target: '全團' }).ok, true);

  const webHtml = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8').replace(/^const GAS_URL = '[^']*';/m, `const GAS_URL = '${GAS}';`);
  const siteJs = fs.readFileSync(path.join(ROOT, 'site/assets/site.js'), 'utf8').replace(/^const GAS_URL = '[^']*';/m, `const GAS_URL = '${GAS}';`);
  const browser = await chromium.launch();
  const errors = [];
  const ctxOf = async (viewport) => {
    const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
    await context.route('https://pages.test/**', (rt) => {
      const u = new URL(rt.request().url());
      let rel = decodeURIComponent(u.pathname).replace(/^\//, '');
      if (rel.startsWith('web/')) {
        const f = path.join(ROOT, rel);
        if (rel === 'web/' || rel === 'web/index.html') return rt.fulfill({ contentType: 'text/html; charset=utf-8', body: webHtml });
        return fs.existsSync(f) && fs.statSync(f).isFile() ? rt.fulfill({ path: f }) : rt.fulfill({ status: 404, body: '' });
      }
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
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Refused/.test(m.text())) errors.push(m.text()); });
    page.on('dialog', (d) => d.accept());
    return { context, page };
  };

  // ① 官網首頁（預設：全部開、外觀 A）
  let { context, page } = await ctxOf({ width: 1280, height: 900 });
  await page.goto(BASE);
  await page.locator('#homeCal .row').first().waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'A');
  assert.match(await page.locator('#homeCal').innerText(), /11\/21（六）[\s\S]*幼童軍團集會/);
  { const t = await page.locator('#homeNews').innerText(); assert.ok(/全團冬季露營/.test(t) && /集會請帶水壺/.test(t), t); }
  assert.equal(await page.locator('#nav a[data-p=gallery]').isVisible(), true);
  assert.equal((await page.locator('#loginBtn').innerText()).trim(), '登入');
  assert.equal(await page.locator('#loginBtn').getAttribute('href'), 'web/#login');
  if (SHOT) await page.screenshot({ path: path.join(SHOT, 'official-home-A-pc.png'), fullPage: true });
  // 分團頁：幼童軍看得到全團與幼童軍的公告
  await page.goto(BASE + 'units/cub/');
  await page.locator('#unitNews .row').first().waitFor();
  { const t = await page.locator('#unitNews').innerText(); assert.ok(/全團冬季露營/.test(t) && /集會請帶水壺/.test(t), t); }
  await page.goto(BASE + 'units/scout/');
  await page.locator('#unitNews .row').first().waitFor();
  assert.ok(!/集會請帶水壺/.test(await page.locator('#unitNews').innerText()), '童軍頁不顯示幼童軍的公告');
  // 各分團的進程與章（附錄第 108 點）：分團頁的按鈕連到官網自己的進程頁
  await page.goto(BASE + 'units/cub/');
  assert.equal(await page.locator('.unit-head a[data-p=progress]').getAttribute('href'), '../../progress/cub/#badges');
  assert.equal((await page.locator('.unit-head a[data-p=progress]').innerText()).trim(), '看這個分團的技能章 ›');
  assert.equal(await page.locator('#nav a[aria-current]').getAttribute('data-p'), 'join', '分團頁在「加入我們」底下（附錄第 117 點）');
  await page.goto(BASE + 'progress/');
  assert.equal(await page.locator('.pickunit a[data-unit=童軍]').getAttribute('href'), '../progress/scout/');
  await page.goto(BASE + 'progress/cub/');
  await page.locator('#catBody details.lv').first().waitFor();
  assert.equal(await page.locator('#catVerify').isHidden(), true, '幼童軍不用核對');
  // 搜尋：進程頁找進程（標出關鍵字、本團細項也找得到），技能章頁找技能章（附錄第 117 點）
  await page.fill('#catQ', '結繩');
  assert.match(await page.locator('#catCount').innerText(), /找到 \d+ 項/);
  await page.fill('#catQ', '不看稿背誦');
  assert.match(await page.locator('#catCount').innerText(), /找到 [1-9]/, '本團細項的通過標準也找得到');
  await page.fill('#catQ', '沒有這種東西xyz');
  await page.getByText('找不到符合的項目').waitFor();
  await page.fill('#catQ', '');
  await page.locator('#catBody details.lv').first().waitFor();
  await page.locator('#catTabs a[data-v=badges]').click();
  await page.locator('#catBody details.badge').first().waitFor();
  await page.fill('#catQ', '游泳');
  assert.match(await page.locator('#catCount').innerText(), /找到 1 個技能章/);
  assert.equal(await page.locator('#catBody details.badge').count(), 1);
  await page.fill('#catQ', '');
  // 第二次打開：先用手機裡存的，不用等後端
  assert.ok(await page.evaluate(() => !!localStorage.getItem('site:cat:小狼')));
  // 行義和童軍同一套，童軍的內容還沒核對：顯示「整理中」（附錄第 117 點）；章叫「專科章」
  await page.goto(BASE + 'progress/venture/');
  await page.locator('#catBody details.lv').first().waitFor(); // 直接顯示童軍總會公布的內容（附錄第 120 點）
  assert.equal(await page.locator('#catWip').isHidden(), true);
  assert.equal(await page.locator('#catVerify').innerText(), '以下是中華民國童軍總會公布的內容。');
  assert.equal((await page.locator('#catTabs a[data-v=badges]').textContent()).trim(), '專科章');
  if (SHOT) await page.screenshot({ path: path.join(SHOT, 'official-progress-venture-wip-pc.png'), fullPage: false });
  // 羅浮沒有章，也還在整理
  await page.goto(BASE + 'progress/rover/');
  await page.locator('#catBody details.lv').first().waitFor();
  assert.equal(await page.locator('#catTabs a').count(), 1);
  // 「關於」還是範本：顯示準備中（預設已有團介紹，先存成範本，附錄第 110 點）
  assert.equal(call(O, 'siteContentSave', { about: '【請填寫：團的介紹】', activity: '', fb: '' }).ok, true);
  await page.evaluate(() => { try { Object.keys(localStorage).filter((k) => /^site:/.test(k)).forEach((k) => localStorage.removeItem(k)); } catch (e) {} });
  await page.goto(BASE + 'about/'); // 「關於我們」是 about/（附錄第 117 點）
  await page.getByText('這一頁的內容團長還在準備中').waitFor();
  // 公佈欄篩選
  await page.goto(BASE + 'news/');
  await page.locator('#newsList details').first().waitFor();
  await page.locator('#newsFilter button[data-v=全團]').click();
  assert.ok(!/集會請帶水壺/.test(await page.locator('#newsList').innerText()));
  await context.close();

  // ② 後台「官網設定」：只有能改網站內容的人看得到；改外觀、關頁面、關分團、填文字、加下載
  ({ context, page } = await ctxOf({ width: 1280, height: 900 }));
  await page.goto(BASE + 'web/');
  await page.locator('nav.tabs button[data-v=login]').click();
  await page.fill('input[name=username]', 'leader01'); await page.fill('input[name=password]', 'leaderpass1');
  await page.click('button[type=submit]');
  await page.waitForFunction(() => typeof state !== 'undefined' && state.me && state.mode === 'admin');
  assert.equal(await page.evaluate(() => pageOk('website')), false, '分團團長預設不能改官網');
  await page.locator('#hdrLogout').click(); await page.getByText('已登出').waitFor();
  await page.locator('nav.tabs button[data-v=login]').click();
  await page.fill('input[name=username]', made.username); await page.fill('input[name=password]', made.password);
  await page.click('button[type=submit]');
  await page.locator('#allGrid').waitFor();
  await page.evaluate(() => goAdmin('website'));
  await page.locator('#oedit').waitFor();
  assert.match(await page.locator('#gseg').innerText(), /官網設定/);
  await page.check('input[name=otheme][value=C]');
  await page.uncheck('[data-grp=pages][data-key=gallery]');
  await page.uncheck('[data-grp=home][data-key=events]');
  await page.uncheck('[data-grp=units][data-key=羅浮]');
  await page.fill('#ot-tagline', '日行一善，從小隊開始');
  await page.fill('#oi-contact', '請透過 22 團 LINE 官方帳號聯絡我們。');
  await page.check('#oi-contact-show'); // 07g 起預設不勾，要自己勾才公開（附錄第 116 點）
  await page.click('[data-add=downloads]');
  await page.locator('#ol-downloads .orow input[data-f=title]').fill('入團報名表');
  await page.locator('#ol-downloads .orow input[data-f=url]').fill('ftp://bad.example/x');
  await page.click('#fo button[type=submit]');
  await page.locator('#fo .msg.err').waitFor();
  assert.match(await page.locator('#fo .out').innerText(), /https/);
  await page.locator('#ol-downloads .orow input[data-f=url]').fill('https://drive.google.com/file/d/example/view');
  await page.click('#fo button[type=submit]');
  await page.getByText('已儲存。官網重新整理後就會更新').waitFor();
  if (SHOT) await page.screenshot({ path: path.join(SHOT, 'official-admin-pc.png'), fullPage: true });
  const saved = JSON.parse(env.rows('網站內容').find((x) => x[0] === 'official')[1]);
  assert.equal(saved.theme, 'C');
  assert.equal(saved.downloads[0].title, '入團報名表');
  await context.close();

  // ③ 官網照設定變：外觀 C、花絮頁關掉、羅浮看不到、首頁沒有活動區塊（手機）
  ({ context, page } = await ctxOf({ width: 390, height: 844 }));
  await page.goto(BASE);
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'C');
  assert.equal((await page.locator('#tagline').innerText()).trim(), '日行一善，從小隊開始');
  assert.equal(await page.locator('[data-block=events]').isVisible(), false);
  assert.equal(await page.locator('.unit[data-unit=羅浮]').isVisible(), false);
  assert.equal(await page.locator('#nav').isVisible(), false, '手機選單先收起來');
  await page.click('.menu');
  assert.equal(await page.locator('#nav a[data-p=downloads]').isVisible(), true);
  assert.equal(await page.locator('#nav a[data-p=gallery]').isVisible(), false);
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(sw <= 390, '手機沒有橫向捲動 ' + sw);
  if (SHOT) await page.screenshot({ path: path.join(SHOT, 'official-home-C-phone.png'), fullPage: true });
  await page.goto(BASE + 'gallery/');
  await page.locator('#closed').waitFor({ state: 'visible' });
  await page.goto(BASE + 'units/rover/');
  await page.locator('#closed').waitFor({ state: 'visible' });
  // 分團關掉時，它的進程頁也關掉，其他進程頁上方的分團列不列出它（附錄第 108 點）
  await page.goto(BASE + 'progress/rover/');
  await page.locator('#closed').waitFor({ state: 'visible' });
  await page.goto(BASE + 'progress/cub/');
  await page.locator('#catBody details.lv').first().waitFor();
  assert.equal(await page.locator('.unitnav a[data-unit=羅浮]').isVisible(), false);
  { const w = await page.evaluate(() => [document.documentElement.scrollWidth, ...Array.from(document.querySelectorAll('body *')).filter((e) => e.getBoundingClientRect().right > 391).slice(0, 3).map((e) => e.tagName + '.' + e.className)]); assert.ok(w[0] <= 390, '進程頁手機沒有橫向捲動：' + w.join(' ')); }
  if (SHOT) await page.screenshot({ path: path.join(SHOT, 'official-progress-cub-phone.png'), fullPage: true });
  // 下載專區要登入（附錄第 110 點）：官網只有「登入後查看」，不列檔案
  await page.goto(BASE + 'downloads/');
  await page.locator('#dlLogin a[href$="web/#downloads"]').waitFor();
  assert.ok(!/入團報名表/.test(await page.locator('main').innerText()), '官網不列下載檔案');
  // 「關於我們」（about/）：團介紹；五個分團在「加入我們」（附錄第 117 點）
  // 試算表裡是舊範本（「【這是範本」）時，用整理好的 22 團介紹
  assert.equal(call(O, 'siteContentSave', { about: '【這是範本，請改成實際內容】', activity: '', fb: '' }).ok, true);
  await page.goto(BASE + 'about/');
  await page.locator('#aboutText').getByText('民國 53 年').first().waitFor();
  assert.equal(await page.locator('#nav a', { hasText: '關於我們' }).count(), 1);
  if (SHOT) await page.screenshot({ path: path.join(SHOT, 'official-about-phone.png'), fullPage: true });
  await page.goto(BASE + 'join/');
  await page.locator('#infoList').getByText('請透過 22 團 LINE 官方帳號聯絡我們').waitFor();
  assert.match(await page.locator('#footInfo').innerText(), /聯絡方式：請透過 22 團 LINE 官方帳號聯絡我們/, '頁尾也有（附錄第 115 點）');
  // 記住我登入過的人：右上角是「進入系統」
  await page.evaluate(() => localStorage.setItem('token', 'x'));
  await page.goto(BASE + 'calendar/');
  assert.equal((await page.locator('#loginBtn').innerText()).trim(), '進入系統');
  await context.close();

  // ⑤ 行事曆改讀團長的行事曆試算表、活動報名首頁只能看（附錄第 109 點）
  {
    const XID = '1XlsxCalendarFileIdForTests000001';
    env.drive.calFiles = { [XID]: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', name: '22團116年團集會行事曆.xlsx', entries: xlsxEntries(ROWS) } };
    const cur = call(O, 'officialGet').official;
    const sv = call(O, 'officialSave', { official: { ...cur, home: { ...cur.home, events: true }, calendarFile: 'https://drive.google.com/file/d/' + XID + '/view?usp=sharing' } });
    assert.equal(sv.calendar.count, 5, JSON.stringify(sv));
    assert.ok(call(L, 'eventSave', { title: '冬季露營', desc: '兩天一夜', date: '2026-12-20', regStart: '2026-11-01T00:00', regEnd: '2026-12-10T23:59', fee: 500, questions: [] }).id);
    ({ context, page } = await ctxOf({ width: 390, height: 844 }));
    await page.goto(BASE + 'calendar/');
    // 第一次打開：直接列出全部團群，不用先選（附錄第 114 點）
    await page.locator('#calMonth .mcal-t').waitFor(); // 月曆（附錄第 120 點）；清單收在「用清單看全部」
    await page.locator('#calAll summary').click();
    const tbl = page.locator('#calList table.cal');
    await tbl.waitFor();
    assert.equal(await page.locator('#calAsk').count(), 0);
    assert.equal(await tbl.locator('tbody tr').count(), 4); // 五列裡團群寫「服務員」的那一列不放在官網（附錄第 121 點）
    assert.ok(!/服務員/.test(await tbl.innerText()));
    assert.equal(await page.locator('#calFilter button[aria-pressed=true]').innerText(), '全部團群');
    const opts = await page.locator('#calFilter button').allInnerTexts();
    assert.ok(opts.includes('幼童軍') && opts[0] === '全部團群', opts.join(','));
    assert.ok(!opts.includes('羅浮童軍'), '官網設定關掉的分團不列');
    if (SHOT) await page.screenshot({ path: path.join(SHOT, 'official-calendar-all-phone.png'), fullPage: true });
    await page.locator('#calFilter button', { hasText: '幼童軍' }).click();
    assert.deepEqual(await tbl.locator('th').allInnerTexts(), ['日期', '團群', '活動地點']);
    const t1 = await tbl.innerText();
    assert.match(t1, /1\/1（五）[\s\S]*全團[\s\S]*七星山/);
    assert.match(t1, /1\/16～1\/17（六～日）[\s\S]*幼童軍[\s\S]*某某林場/);
    assert.match(t1, /7月底8月初/);
    assert.ok(!/某營地/.test(t1), '童軍以上的活動不在幼童軍裡');
    assert.ok(!/王小明|傳統登山|值日甲隊|春節連假/.test(await page.content()), '只有日期、團群、地點');
    assert.equal(await page.locator('#calFilter button[aria-pressed=true]').innerText(), '幼童軍');
    { const sw = await page.evaluate(() => document.documentElement.scrollWidth); assert.ok(sw <= 390, '行事曆手機沒有橫向捲動 ' + sw); }
    if (SHOT) await page.screenshot({ path: path.join(SHOT, 'official-calendar-cub-phone.png'), fullPage: true });
    // 第二次打開：記得上次選的；可以換成全部
    await page.reload();
    await page.locator('#calAll summary').click();
    await tbl.waitFor();
    assert.equal(await page.locator('#calFilter button[aria-pressed=true]').innerText(), '幼童軍');
    await page.locator('#calFilter button', { hasText: '全部團群' }).click();
    assert.equal(await tbl.locator('tbody tr').count(), 4);
    // 首頁：近期行事曆是試算表的；活動報名只能看、沒有報名按鈕
    await page.goto(BASE);
    // 一打開是這個月（附錄第 121 點）；這個月沒有活動時按「看 ○ 月」到下一場
    await page.locator('#homeCal .mcal-t').waitFor();
    if (await page.locator('#homeCal .mcal-next button').count()) await page.locator('#homeCal .mcal-next button').click();
    await page.locator('#homeCal .row').first().waitFor();
    assert.match(await page.locator('#homeCal').innerText(), /七星山/);
    await page.locator('#homeEvents .event').first().waitFor();
    assert.equal(await page.locator('#homeEvents a').count(), 0, '首頁的活動只能看');
    assert.match(await page.locator('#homeEvents').innerText(), /冬季露營[\s\S]*報名前請先登入/);
    // 活動報名頁：按鈕是「登入來報名」，進到系統
    await page.goto(BASE + 'events/');
    await page.locator('#eventList .event a').first().waitFor();
    assert.equal((await page.locator('#eventList .event a').first().innerText()).trim(), '登入來報名');
    // 分團頁：只有那個分團的
    await page.goto(BASE + 'units/scout/');
    await page.locator('#unitCal .row').first().waitFor();
    { const t = await page.locator('#unitCal').innerText(); assert.ok(/某營地/.test(t) && !/某某林場/.test(t), t); }
    await context.close();
  }

  // ④ 後端讀不到：顯示訊息，不會一直「載入中」
  ({ context, page } = await ctxOf({ width: 1280, height: 900 }));
  await context.unroute(GAS);
  await context.route(GAS, (rt) => rt.abort());
  await page.goto(BASE + 'events/');
  await page.getByText('暫時讀不到資料').waitFor();
  await context.close();

  await browser.close();
  assert.deepEqual(errors, []);
  console.log('官網網頁測試通過');
})().catch((e) => { console.error(e); process.exit(1); });
