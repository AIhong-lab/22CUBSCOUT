// PR #43 審查後的修正（SPEC 附錄第 119 點）：一律在真的網頁上量尺寸、對比、重疊，不是檢查程式裡有沒有某段字。
// 官網：標題列每個元素的鍵盤焦點框看得到、連結的可點範圍不重疊而且每一段都夠大、三種外觀的按鈕字對比、
// 副標清空後回到預設句、A4 註冊教學一張印完。系統：底部頁籤的焦點框、很長的稱呼不會把「22 團」擠掉。
// 測試資料一律虛構。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { loadGas } = require('../gas-mock.js');
const { siteRoute } = require('./site-route.js');
const { pages } = require('../../tools/site-build.js');

const ROOT = path.join(__dirname, '..', '..');
const GAS = 'https://script.google.com/macros/s/TEST/exec';
const BASE = 'https://pages.test/';
const PAGE = BASE + 'web/';
const SHOT = process.env.SHOT_DIR || '';
const DEFAULT_SUB = '孩子可以先來玩幾次，喜歡再決定入團。';

const env = loadGas();
const setup = env.ctx.setupCore_();
const call = (token, action, data = {}) => env.api({ action, token, ...data });
env.api({ action: 'register', code: setup.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' });
const made = env.ctx.ensureDefaultAdmin_();
const O = env.api({ action: 'login', username: made.username, password: made.password }).token;
const v = env.api({ action: 'consentText' }).version;
const LONG = '測試用很長很長的稱呼一二三四五六'; // 十六個字
assert.equal(env.api({ action: 'register', identity: '家長', childNames: ['測試小狼甲'], childSections: ['小狼'], username: 'longname1', password: 'longpass12', nickname: LONG, consentVersion: v, agree: true }).ok, true);
assert.equal(env.api({ action: 'register', identity: '服務員', username: 'longstaff1', password: 'longpass12', nickname: LONG, staffSection: '小狼' }).ok, true);
assert.equal(env.api({ action: 'register', identity: '家長', childNames: ['測試小狼乙'], childSections: ['小狼'], username: 'five01', password: 'fivepass12', nickname: '王小明媽媽', consentVersion: v, agree: true }).ok, true);
for (const rq of call(O, 'requestList', { _sec: '小狼' }).items) {
  const ok = rq.type === '服務員' ? call(O, 'requestApprove', { _sec: '小狼', requestId: rq.requestId })
    : call(O, 'requestApprove', { _sec: '小狼', requestId: rq.requestId, mode: 'new', name: rq.name, squad: '', joinDate: '2026-11-01' });
  assert.equal(ok.ok, true, JSON.stringify(ok));
}
const setOfficial = (patch) => {
  const cur = call(O, 'officialGet').official;
  const next = Object.assign({}, cur, patch, { text: Object.assign({}, cur.text, patch.text || {}) });
  const r = call(O, 'officialSave', { official: next });
  assert.equal(r.ok, true, JSON.stringify(r));
};

const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8').replace(/^const GAS_URL = '[^']*';/m, `const GAS_URL = '${GAS}';`);

// ── 在網頁裡執行的量測工具 ──
const TOOLS = () => {
  const nums = (s) => (String(s).match(/rgba?\([^)]+\)/g) || []).map((x) => x.match(/[\d.]+/g).map(Number)).filter((c) => c.length < 4 || c[3] > 0.5).map((c) => c.slice(0, 3));
  const lum = (c) => { const a = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  // 元素「後面」的底色：從 from 往上找第一個有底色或漸層的（漸層回傳每一個色）
  const bgsOf = (from) => {
    for (let e = from; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      const list = nums(cs.backgroundImage).concat(nums(cs.backgroundColor));
      if (list.length) return list;
    }
    return [[255, 255, 255]];
  };
  // 收合起來的 <details> 裡面的東西量得到大小但其實看不到，用 checkVisibility 排除
  const visible = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && (!el.checkVisibility || el.checkVisibility()); };
  const label = (el) => el.tagName + ':' + (el.textContent || '').trim().replace(/\s+/g, '').slice(0, 10);
  window.__m = { nums, ratio, bgsOf, visible, label };
};

// 目前鍵盤焦點所在的元素：外框顏色和它後面的底色差多少（外框畫在元素外面，所以看的是上一層的底色）
const focusInfo = () => {
  const m = window.__m; const el = document.activeElement;
  if (!el || el === document.body) return null;
  const cs = getComputedStyle(el);
  const oc = m.nums(cs.outlineColor)[0] || [0, 0, 0];
  const bgs = m.bgsOf(el.parentElement);
  return { who: m.label(el), cls: el.className || '', inHeader: !!el.closest('header'), inTabs: !!el.closest('nav.tabs'), style: cs.outlineStyle, width: parseFloat(cs.outlineWidth) || 0,
    ratio: cs.outlineStyle === 'none' ? 0 : Math.min(...bgs.map((b) => m.ratio(oc, b))), outline: oc.join(), bg: bgs.map((b) => b.join()).join(' / ') };
};

// 可點的東西：每一段（換行時一個連結會有好幾段）至少 44×44，而且不同的連結不重疊
const tapProblems = () => {
  const m = window.__m; const out = [];
  const els = [...document.querySelectorAll('a[href], button, summary, select, input')].filter((el) => m.visible(el) && !el.matches('.skip') && !el.closest('[hidden]') && !(el.closest('details:not([open])') && !el.closest('summary')));
  const boxes = [];
  els.forEach((el) => {
    const rs = [...el.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
    rs.forEach((r) => {
      if (r.width < 43.5 || r.height < 43.5) out.push('太小 ' + m.label(el) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
      boxes.push({ el, r });
    });
  });
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
    const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
    const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (w > 1 && h > 1) out.push('重疊 ' + m.label(a.el) + ' ↔ ' + m.label(b.el) + ' ' + Math.round(w) + 'x' + Math.round(h));
  }
  return [...new Set(out)];
};

// 有自己底色的連結與按鈕：字和底色的對比
const buttonContrast = () => {
  const m = window.__m; const out = [];
  [...document.querySelectorAll('a[href], button')].filter(m.visible).forEach((el) => {
    const cs = getComputedStyle(el);
    const own = m.nums(cs.backgroundImage).concat(m.nums(cs.backgroundColor));
    if (!own.length || !(el.textContent || '').trim()) return;
    const fg = m.nums(cs.color)[0]; const worst = Math.min(...own.map((b) => m.ratio(fg, b)));
    if (worst < 4.5) out.push(m.label(el) + ' ' + worst.toFixed(2));
  });
  return [...new Set(out)];
};

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctxOf = async (vp) => {
    const context = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
    await context.addInitScript(TOOLS);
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
  const shot = async (page, name, opt) => { if (SHOT) await page.screenshot(Object.assign({ path: path.join(SHOT, name + '.png') }, opt || {})); };
  // 用 Tab 一個一個走，回傳走過的每個元素的焦點框資料
  const tabWalk = async (page, max, keep) => {
    const seen = [];
    for (let i = 0; i < max; i++) {
      await page.keyboard.press('Tab');
      const f = await page.evaluate(focusInfo);
      if (f && keep(f)) seen.push(f);
    }
    return seen;
  };

  // 設 R119_ALL=1 時每一段都跑完再一起回報（用來確認這些測試在修正前的程式上會失敗）
  const failed = [];
  const section = async (name, fn) => {
    if (!process.env.R119_ALL) return fn();
    try { await fn(); console.log('通過：' + name); } catch (e) { failed.push(name); console.log('失敗：' + name + '\n  ' + String(e.message).split('\n').slice(0, 14).join('\n  ')); }
  };

  // ═════ 一、官網標題列：用 Tab 走過每個元素，焦點框都看得到（三種外觀、手機與電腦） ═════
  for (const theme of ['A', 'B', 'C']) await section('一 官網標題列焦點框與按鈕對比（外觀 ' + theme + '）', async () => {
    setOfficial({ theme });
    for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
      const { context, page } = await ctxOf(vp);
      await page.goto(BASE);
      await page.waitForFunction((t) => document.documentElement.dataset.theme === t, theme);
      await page.waitForTimeout(300);
      if (vp.width < 760 && await page.locator('#menuBtn, .menu-btn, header button').first().isVisible().catch(() => false)) await page.locator('#menuBtn, .menu-btn, header button').first().click().catch(() => {});
      if (theme === 'A' && vp.width === 1280) {
        await page.locator('header .login').focus(); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
        await shot(page, 'r119-site-login-focus', { clip: { x: 640, y: 0, width: 640, height: 110 } });
        await page.evaluate(() => document.activeElement.blur());
      }
      const expect = await page.evaluate(() => [...document.querySelectorAll('header a[href], header button, header summary')].filter(window.__m.visible).length);
      const all = await page.evaluate(() => [...document.querySelectorAll('a[href], button, summary')].filter(window.__m.visible).length);
      const walked = await tabWalk(page, all + 6, () => true);
      const seen = walked.filter((f) => f.inHeader);
      assert.ok(seen.length >= Math.min(expect, 3), '外觀 ' + theme + '／' + vp.width + '：Tab 走得到標題列的元素 ' + seen.length + '/' + expect);
      assert.ok(seen.some((f) => /login/.test(f.cls)), '外觀 ' + theme + '／' + vp.width + '：走到「登入」');
      const weak = (f) => f.style === 'none' || f.width < 2 || f.ratio < 3;
      assert.deepEqual(seen.filter(weak), [], '外觀 ' + theme + '／' + vp.width + '：標題列每個元素的焦點框和底色對比至少 3:1');
      assert.deepEqual(walked.filter(weak), [], '外觀 ' + theme + '／' + vp.width + '：首頁每個可以停的元素，焦點框和底色對比至少 3:1');
      // 順便：有底色的按鈕，字的對比至少 4.5:1（外觀 C 的金色按鈕）
      for (const p of ['', 'join/', 'join/register/']) {
        await page.goto(BASE + p);
        await page.waitForFunction((t) => document.documentElement.dataset.theme === t, theme);
        await page.waitForTimeout(300);
        if (theme === 'C' && vp.width === 390 && p === '') await shot(page, 'r119-site-themeC');
        assert.deepEqual(await page.evaluate(buttonContrast), [], '外觀 ' + theme + '／' + vp.width + '／「' + (p || '首頁') + '」：按鈕的字對比至少 4.5:1');
      }
      await context.close();
    }
  });
  setOfficial({ theme: 'A' });

  // ═════ 二、官網每一頁：可點的東西每一段至少 44×44，而且互相不重疊（360、390） ═════
  setOfficial({ info: { contact: { text: '請私訊測試用官方帳號', show: true }, fee: { text: '每學期 1000 元（範例）', show: true }, time: { text: '每週六下午兩點', show: true }, place: { text: '測試用活動中心', show: true } } });
  const sitePaths = pages().map((p) => (p.dir ? p.dir + '/' : '')).filter((p) => !/print\/$/.test(p));
  assert.ok(sitePaths.length >= 15 && sitePaths.includes('join/'), '官網頁面清單 ' + sitePaths.length);
  for (const w of [360, 390]) await section('二 官網可點範圍（' + w + '）', async () => {
    const { context, page } = await ctxOf({ width: w, height: 844 });
    const found = [];
    for (const p of sitePaths) {
      await page.goto(BASE + p);
      if (new URL(page.url()).pathname !== '/' + p) continue; // 只是轉址的頁面
      await page.waitForTimeout(500);
      (await page.evaluate(tapProblems)).forEach((x) => found.push('「' + (p || '首頁') + '」' + x));
      if (w === 390 && p === 'join/') { const t = page.locator('table.tbl').first(); await t.scrollIntoViewIfNeeded(); await shot(page, 'r119-site-age-table'); }
    }
    assert.deepEqual(found, [], '官網 ' + w + ' 寬：可點的東西每一段至少 44×44、互相不重疊');
    await context.close();
  });

  // ═════ 三、系統底部頁籤的焦點框（白底要用深色框） ═════
  await section('三 系統底部頁籤焦點框', async () => {
    const { context, page } = await ctxOf({ width: 390, height: 844 });
    await login(page, 'five01', 'fivepass12');
    await page.locator('nav.tabs button').first().waitFor();
    await page.waitForTimeout(300);
    await page.locator('nav.tabs button').nth(1).focus(); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
    await shot(page, 'r119-web-tabs-focus', { clip: { x: 0, y: 744, width: 390, height: 100 } });
    await page.evaluate(() => { document.activeElement.blur(); window.scrollTo(0, 0); });
    const seen = await tabWalk(page, 40, () => true);
    const tabs = seen.filter((f) => f.inTabs);
    assert.ok(tabs.length >= 3, 'Tab 走得到底部頁籤 ' + tabs.length);
    assert.deepEqual(seen.filter((f) => f.style === 'none' || f.width < 2 || f.ratio < 3), [], '家長首頁每個可以停的元素（含底部頁籤）焦點框和底色對比至少 3:1');
    await context.close();
    // 電腦版：頁籤在深綠標題列裡，一樣要看得到
    const wide = await ctxOf({ width: 1280, height: 800 });
    await login(wide.page, 'five01', 'fivepass12');
    await wide.page.locator('nav.tabs button').first().waitFor();
    await wide.page.waitForTimeout(300);
    const seenW = await tabWalk(wide.page, 30, (f) => f.inTabs || f.inHeader);
    assert.ok(seenW.filter((f) => f.inTabs).length >= 3, '電腦版 Tab 走得到頁籤');
    assert.deepEqual(seenW.filter((f) => f.style === 'none' || f.width < 2 || f.ratio < 3), [], '電腦版標題列與頁籤的焦點框和底色對比至少 3:1');
    await wide.context.close();
  });

  // ═════ 三之二、綠色主按鈕的焦點框（上線前最終檢查）：登入頁、訪客首頁用 Tab 走過，白底、米色底上都要看得到 ═════
  await section('三之二 綠色主按鈕焦點框', async () => {
    for (const hash of ['#login', '#home']) {
      const { context, page } = await ctxOf({ width: 390, height: 844 });
      await page.goto(PAGE + hash);
      await page.locator(hash === '#login' ? '#f button[type=submit]' : '#homeQuick button').first().waitFor();
      await page.waitForTimeout(300);
      await page.evaluate(() => { document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0); });
      const seen = await tabWalk(page, 30, () => true);
      const main = seen.filter((f) => /\bbtn\b/.test(f.cls) && !/\b(alt|ghost|danger)\b/.test(f.cls) && !f.inHeader);
      if (hash === '#login') assert.ok(main.length >= 1, hash + '：Tab 走得到綠色主按鈕 ' + JSON.stringify(seen.map((f) => f.who)));
      // 輸入框的焦點是邊框變色加一圈底色（不是 outline），不在這裡量
      const weak = seen.filter((f) => !/^(INPUT|SELECT|TEXTAREA):/.test(f.who) && (f.style === 'none' || f.width < 2 || f.ratio < 3));
      assert.deepEqual(weak, [], hash + '：每個按鈕與連結（含綠色主按鈕）焦點框和底色對比至少 3:1');
      assert.deepEqual(main.filter((f) => f.ratio < 3), [], hash + '：綠色主按鈕的焦點框');
      if (hash === '#login') { await page.locator('#f button[type=submit]').focus(); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab'); await shot(page, 'final-btn-focus'); }
      await context.close();
    }
  });

  // ═════ 四、很長的稱呼：標題至少留著「22 團」，稱呼變成 …；五個字的稱呼完整顯示 ═════
  const titleInfo = () => {
    const h1 = document.getElementById('title'); const he = document.getElementById('hello');
    const cs = getComputedStyle(h1);
    const c = document.createElement('canvas').getContext('2d'); c.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
    const need = c.measureText('22 團').width + (parseFloat(cs.letterSpacing) || 0) * 4;
    const badge = parseFloat(getComputedStyle(h1, '::before').width) + parseFloat(getComputedStyle(h1, '::before').marginRight);
    const tn = [...h1.childNodes].find((n) => n.nodeType === 3 && n.nodeValue.indexOf('22 團') === 0);
    const rg = document.createRange(); if (tn) { rg.setStart(tn, 0); rg.setEnd(tn, 4); }
    const tr = tn ? rg.getBoundingClientRect() : { width: 0, right: 9999 };
    // 後面的分團名稱：要嘛整段看得到，要嘛整段不見，不可以只露半個字
    const sub = h1.querySelector('.tsub'); const hr = h1.getBoundingClientRect(); const sr = sub ? sub.getBoundingClientRect() : null;
    const subOk = !sr || sr.top >= hr.bottom - 0.5 || (sr.left >= hr.left && sr.right <= hr.right + 0.5 && sr.bottom <= hr.bottom + 0.5);
    return { title: h1.textContent, subOk, subShown: !!sr && sr.top < hr.bottom - 0.5, room: h1.clientWidth - badge, textW: Math.round(tr.width), textIn: tr.right <= h1.getBoundingClientRect().right + 0.5, need: Math.ceil(need), cut: h1.scrollWidth > h1.clientWidth + 1,
      hello: he ? he.textContent : '', helloCut: he ? he.scrollWidth > he.clientWidth + 1 : null, helloW: he ? Math.round(he.getBoundingClientRect().width) : 0,
      doc: document.documentElement.scrollWidth, rightEdge: Math.max(...[...document.querySelectorAll('#headerRight > *')].map((x) => x.getBoundingClientRect().right)) };
  };
  for (const [u, w] of [['longname1', 360], ['longname1', 390], ['longstaff1', 360], ['longname1', 1280], ['longstaff1', 1280]]) await section('四 很長的稱呼（' + u + '／' + w + '）', async () => {
    const { context, page } = await ctxOf({ width: w, height: 800 });
    await login(page, u, 'longpass12');
    await page.locator('#hello').waitFor();
    await page.waitForTimeout(300);
    if (u === 'longname1' && w === 360) await shot(page, 'r119-web-longname-360', { clip: { x: 0, y: 0, width: 360, height: 90 } });
    const t = await page.evaluate(titleInfo);
    assert.ok(t.room >= t.need && t.textIn && t.textW >= t.need - 2, u + '／' + w + '：標題至少放得下「22 團」 ' + JSON.stringify(t));
    assert.equal(t.subOk, true, u + '／' + w + '：分團名稱不會只露半個字 ' + JSON.stringify(t));
    assert.ok(t.doc <= w && t.rightEdge <= w, u + '／' + w + '：沒有橫向捲動、右邊沒有被切掉 ' + JSON.stringify(t));
    if (w < 760) assert.equal(t.helloCut, true, u + '／' + w + '：太長的稱呼用 … ' + JSON.stringify(t));
    if (w >= 1000) assert.equal(t.subShown, true, u + '／' + w + '：電腦版看得到「22 團」後面的名稱 ' + JSON.stringify(t));
    assert.ok(t.helloW >= 80, u + '／' + w + '：稱呼還看得到開頭 ' + JSON.stringify(t));
    await context.close();
  });
  await section('四 五個字的稱呼完整顯示', async () => {
    const { context, page } = await ctxOf({ width: 360, height: 780 });
    await login(page, 'five01', 'fivepass12');
    await page.locator('#hello').waitFor();
    await page.waitForTimeout(300);
    const t = await page.evaluate(titleInfo);
    assert.equal(t.hello, '王小明媽媽，您好');
    assert.equal(t.helloCut, false, '360 寬五個字的稱呼完整顯示 ' + JSON.stringify(t));
    assert.equal(t.title, '22 團 幼童軍');
    assert.ok(t.room >= t.need && t.textIn && t.subOk && t.subShown, '標題完整，看得到分團名稱 ' + JSON.stringify(t));
    await context.close();
  });

  // ═════ 五、官網副標：清空以後，看過網站的人也會看到預設句 ═════
  await section('五 官網副標清空', async () => {
    const { context, page } = await ctxOf({ width: 390, height: 844 });
    setOfficial({ text: { heroSub: '測試用的舊副標' } });
    await page.goto(BASE);
    await page.waitForFunction(() => document.getElementById('heroSub').textContent === '測試用的舊副標');
    setOfficial({ text: { heroSub: '' } });
    env.ctx.clearPublicCache_();
    const got = page.waitForResponse((r) => r.url() === GAS);
    await page.goto(BASE);
    await got;
    await page.waitForTimeout(600);
    assert.equal(await page.locator('#heroSub').textContent(), DEFAULT_SUB, '副標清空後顯示預設句');
    await page.goto(BASE);
    await page.waitForTimeout(600);
    assert.equal(await page.locator('#heroSub').textContent(), DEFAULT_SUB, '再開一次也是預設句');
    await context.close();
  });

  // ═════ 六、A4 註冊教學：一張印完，最小的字不小於 11pt ═════
  await section('六 A4 一張印完', async () => {
    const { context, page } = await ctxOf({ width: 794, height: 1123 });
    await page.goto(BASE + 'join/register/print/');
    await page.locator('.a4').waitFor();
    await page.waitForTimeout(500);
    await page.emulateMedia({ media: 'print' });
    const small = await page.evaluate(() => {
      const out = [];
      const tw = document.createTreeWalker(document.querySelector('.a4'), NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        if (!n.nodeValue.trim()) continue;
        const el = n.parentElement; const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
        if (cs.display === 'none' || !r.width) continue;
        const pt = parseFloat(cs.fontSize) * 0.75;
        if (pt < 11) out.push(n.nodeValue.trim().slice(0, 12) + ' ' + pt.toFixed(1) + 'pt');
      }
      return out;
    });
    assert.deepEqual(small, [], 'A4 列印版最小的字不小於 11pt');
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    const n = (pdf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
    if (SHOT) fs.writeFileSync(path.join(SHOT, 'r119-a4.pdf'), pdf);
    assert.equal(n, 1, 'A4 註冊教學一張印完，現在是 ' + n + ' 頁');
    await context.close();
  });

  await browser.close();
  assert.deepEqual(failed, [], '有幾段沒通過');
  assert.deepEqual(errors, []);
  console.log('review119 e2e：通過');
})().catch((e) => { console.error(e); process.exit(1); });
