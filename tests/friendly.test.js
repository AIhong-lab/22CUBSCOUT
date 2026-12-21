// 附錄第 118 點：親切版改版（全站一套樣式、語氣、官網歡迎新家長、照片版位）
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const web = fs.readFileSync(path.join(ROOT, 'web', 'index.html'), 'utf8');
const css = /<style>([\s\S]*?)<\/style>/.exec(web)[1];
const site = (p) => fs.readFileSync(path.join(ROOT, 'site', p, 'index.html'), 'utf8');
const siteCss = fs.readFileSync(path.join(ROOT, 'site', 'assets', 'site.css'), 'utf8');
const siteJs = fs.readFileSync(path.join(ROOT, 'site', 'assets', 'site.js'), 'utf8');
const { PHOTO_SLOTS, photoFile, WELCOME_CARDS } = require('../tools/site-build.js');

test('系統樣式：舊的三層覆寫與 kid 黃色版拿掉，只有一套親切版', () => {
  ['改版之二', '所有邊角一律方的', '傳統管理系統（ERP', '2026-12 改版（SPEC 附錄第 98 點）', 'body.kid {', 'body.kid .'].forEach((k) => assert.ok(!css.includes(k), k));
  assert.match(css, /2026-12 親切版（SPEC 附錄第 118 點）/);
  assert.match(css, /--pri: #2f5d3a;/); assert.match(css, /--bg: #f6f0e2;/); assert.match(css, /--accent: #e8c66a;/);
  assert.match(css, /\.card \{ background: #fff; border: 0; border-radius: 16px; box-shadow: 0 2px 0 #e5dcc6; \}/);
  assert.match(css, /\.btn \{ min-height: 52px;[^}]*border-radius: 999px/);
  assert.match(css, /border: 2px solid var\(--field-line\); border-radius: 12px/);
  assert.match(css, /--field-line: #d9cfb4/);
  assert.match(web, /<meta name="theme-color" content="#2f5d3a">/);
});

test('系統樣式：沒有小於 16px 的字', () => {
  const small = [...css.matchAll(/font(?:-size)?:\s*(\d+(?:\.\d+)?)px/g)].map((m) => +m[1]).filter((n) => n < 16);
  assert.deepEqual(small, []);
  const inline = [...web.matchAll(/font-size:\s*(\d+)px/g)].map((m) => +m[1]).filter((n) => n < 16);
  assert.deepEqual(inline, []);
  assert.deepEqual([...siteCss.matchAll(/font-size:\s*(\d+)px/g)].map((m) => +m[1]).filter((n) => n < 16), []);
});

test('系統文字：登入頁、訪客首頁、等待審核、空白時的說法', () => {
  ['歡迎回來', '登入後可以看孩子的出席、請假、報名活動。', '第一次來？註冊新帳號', '看 1 分鐘圖解教學', '記住我，下次不用再登入', '公用或別人的手機請不要勾',
    '歡迎來到 22 團。孩子可以先來玩幾次，喜歡再入團。', '看集會日期 ▾', '我要請假', '已請假的可以在這裡取消', '看出席紀錄 ›',
    '申請已送出，謝謝您', '團長會核對孩子資料', '核准後用剛設定的帳號密碼登入，就會看到孩子', '不用再申請一次', '看看審核好了沒', '已送出的申請', "'審核中'",
    '目前沒有新公告。有消息會先貼在這裡。', '最近沒有要報名的活動，下次集會見。', '報名前請先登入。第一次來？先註冊一個帳號，大約 3 分鐘。',
    '這裡只放公開的介紹，不會顯示任何孩子的資料。', '登入來報名', '下一步：看個資說明', '孩子的進度', '目前沒有新的申請，辛苦了！'].forEach((t) => assert.ok(web.includes(t), t));
  ['請假／出席 ›', '查詢頁不會顯示任何孩子的資料', '登入後報名', '>重新整理</button>\'', '<h2>我的申請</h2>${requestsHtml', "'我的申請'", '等待團長審核', '登入／註冊', '剛換到綠章'].forEach((t) => assert.ok(!web.includes(t), t));
  assert.match(web, /const WAIT_NOTE = '團長會在一週內審核，核准後登入就會看到孩子。'/, '一週那句保留');
  // 骨架和畫好的首頁同一句歡迎語
  assert.equal(web.split('歡迎來到 22 團。孩子可以先來玩幾次，喜歡再入團。').length - 1, 2);
});

test('官網：副標、加入的四個步驟、第一次來體驗（在加入我們）、花絮空白、主標換行', () => {
  const home = site(''), join = site('join');
  assert.match(home, /<p id="heroSub">孩子可以先來玩幾次，喜歡再決定入團。<\/p>/);
  // 附錄第 120 點：給來體驗的家長看的兩張卡不放首頁，搬到「加入我們」
  assert.ok(!home.includes('id="welcome"') && !home.includes('wcard'), '首頁沒有歡迎新家長');
  assert.match(join, /<section id="welcome"><h2>第一次來體驗<\/h2>/);
  WELCOME_CARDS.forEach(([t]) => assert.ok(join.includes(`<h3>${t}</h3>`), t));
  assert.equal(join.split('<div class="card wcard">').length - 1, 2);
  ['先聊聊</b>：<span id="joinHow">團集會時直接找團長（集會時間在「行事曆」頁）</span>，告訴我們孩子幾歲、讀幾年級，我們幫你找適合的分團。', '來體驗</b>：先來參加一兩次集會，看看孩子喜不喜歡，再決定要不要入團。',
    '線上申請</b>：在網站註冊帳號、填孩子的姓名與分團，等團長審核。', '正式入團</b>：審核通過後，就能在網站上看進度、請假、報名活動。'].forEach((t) => assert.ok(join.includes(t), t));
  assert.match(join, /id="joinSignup" href="\.\.\/web\/#signup">註冊新帳號<\/a><a class="btn s" id="joinLogin" href="\.\.\/web\/#login">登入<\/a>/, '登入、註冊拆成兩顆');
  assert.ok(siteJs.includes('花絮整理中，下次活動後會放上來。'));
  assert.match(siteCss, /\.hero h1 \{ text-wrap: balance; \}/);
  assert.match(siteCss, /@media \(max-width: 699px\) \{ \.hero h1 \{ font-size: 28px; \} \}/, '首頁大圖區縮小（附錄第 120 點）');
  // 附錄第 128 點起長文字的畫法在 site-text.js（和發佈時寫進網頁的程式共用）
  assert.match(fs.readFileSync(path.join(ROOT, 'site', 'assets', 'site-text.js'), 'utf8'), /`<h2>\$\{esc\(head\)\}<\/h2>`/, '長文字的小標是真正的 h2');
});

test('照片版位：沒有圖就整塊不出現；登入頁橫幅和檔案一致', () => {
  assert.deepEqual(Object.keys(PHOTO_SLOTS), ['home-hero', 'unit-beaver', 'unit-cub', 'unit-scout', 'unit-venture', 'unit-rover', 'join', 'login-banner']);
  Object.values(PHOTO_SLOTS).forEach((s) => { assert.ok(s.alt && s.w && s.h && s.max <= 300); });
  assert.equal(PHOTO_SLOTS['login-banner'].max, 80);
  [['home-hero', ''], ['join', 'join'], ['unit-cub', 'units/cub']].forEach(([k, p]) => {
    assert.equal(site(p).includes(`data-photo="${k}"`), !!photoFile(k), k + ' 有檔案才有版位');
  });
  const m = /const LOGIN_PHOTO = '([^']*)';/.exec(web);
  assert.ok(m);
  assert.equal(m[1], photoFile('login-banner'), 'web/index.html 的 LOGIN_PHOTO 要和 site/assets/photos/ 裡的檔案一致');
  assert.match(siteJs, /document\.addEventListener\('error', \(e\) => hidePhoto\(e\.target\), true\)/, '載入失敗也隱藏');
  assert.ok(fs.existsSync(path.join(ROOT, 'site', 'assets', 'photos', 'README.md')));
});

test('附錄第 119 點：稱呼不設寬度上限、官網副標可改、大圖區漸層夠深、輸入框都套到樣式', () => {
  const web = fs.readFileSync(path.join(ROOT, 'web', 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'site', 'assets', 'site.css'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'site', 'assets', 'site.js'), 'utf8');
  const Logic = require(path.join(ROOT, 'gas', 'Logic.js'));
  assert.ok(!/\.hello \{[^}]*max-width: \d+vw/.test(web), '稱呼沒有螢幕百分比的寬度上限');
  assert.equal(Logic.OFFICIAL_TEXT.heroSub, 60);
  assert.equal(Logic.defaultOfficial().text.heroSub, '孩子可以先來玩幾次，喜歡再決定入團。');
  assert.equal(Logic.normalizeOfficial({ text: { heroSub: '歡迎來玩' } }, false).text.heroSub, '歡迎來玩');
  assert.ok(js.includes("hs.textContent = t.heroSub || hs.dataset.d"), '官網會套用後台填的副標；沒填時寫回頁面原本的句子（實際行為在 tests/web/review119.js 量）');
  assert.ok(css.includes('--hero-bg: linear-gradient(#3f7a4d, #2f5d3a)'), '外觀 A 的大圖區上端調深');
  assert.ok(web.includes('input:not([type]), input[type=url], input[type=text]'), '沒寫 type 與網址輸入框也有樣式');
  assert.ok(web.includes('上一張卡已換成綠章，新的一張開始了。') && web.includes('出席、成績、特殊活動的紅章都算'));
});
