// 2026-12-22 整站總表「AI 破綻 10 點＋18 點」沒過的項目裡，不用團長提供素材或決定就能改的（SPEC 附錄第 130 點）。只改官網與網頁樣式。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const css = read('site/assets/site.css');
const siteJs = read('site/assets/site.js');
const web = read('web/index.html');
const page = (dir) => read(path.join('site', dir, 'index.html'));

test('① 內文孤字：官網與系統的內文交給瀏覽器調整斷行，短說明用 balance', () => {
  assert.match(css, /p, li, dd, td, figcaption \{ text-wrap: pretty; \}/, '一般內文：最後一行不要只剩一兩個字');
  assert.match(css, /\.hero h1 \{ text-wrap: balance; \}/, '原本的大標題設定還在');
  const webCss = /<style>([\s\S]*?)<\/style>/.exec(web)[1];
  assert.match(webCss, /\n  p, li, dd \{ text-wrap: pretty; \}/, '系統：登入頁最下面的說明等內文');
});

test('② 月曆不只靠顏色：有活動的日期下面寫分團兩個字，圖例說明「多團」', () => {
  assert.match(siteJs, /const ABBR = \{ 稚齡: '稚齡', 小狼: '幼童', 童軍: '童軍', 行義: '行義', 羅浮: '羅浮' \};/);
  assert.match(siteJs, /const dayMark = \(d\) => \{ const x = on\[d\]; if \(x\.all\) return '全團'; if \(x\.secs\.length > 1\) \{ used\.multi = true; return '多團'; \} return ABBR\[x\.secs\[0\]\] \|\| ''; \};/);
  assert.match(siteJs, /<span>\$\{d\}<\/span>\$\{on\[d\] \? `<small class="mcal-g" aria-hidden="true">\$\{dayMark\(d\)\}<\/small>` : ''\}/, '寫在日期數字後面，不用 span（月曆的圈圈樣式是 td span）');
  assert.match(siteJs, /used\.multi \? '<span>多團：同一天有兩個以上分團<\/span>' : ''/);
  assert.match(css, /\.mcal-g \{ display: block; font-size: 16px; line-height: 1\.25; color: var\(--muted\); white-space: nowrap; \}/, '字不小於 16px');
  assert.match(css, /\.mcal-t td\.on\.all \.mcal-g \{ color: var\(--brand\); font-weight: 600; \}/);
});

test('② 月曆（把 mountMonth 拿出來實際跑）：幼童、全團、多團都寫在格子裡，沒活動的日子不寫', () => {
  const src = siteJs.slice(siteJs.indexOf('  function mountMonth('), siteJs.indexOf('  /** 服務員內部的會議'));
  assert.ok(src.length > 500, '找得到 mountMonth');
  const UNITS = [['稚齡', '稚齡童軍', 'beaver'], ['小狼', '幼童軍', 'cub'], ['童軍', '童軍', 'scout'], ['行義', '行義童軍', 'venture'], ['羅浮', '羅浮童軍', 'rover']];
  const deps = {
    document: { getElementById: () => null },
    UNITS, SLUG: Object.fromEntries(UNITS.map((u) => [u[0], u[2]])), FULL: Object.fromEntries(UNITS.map((u) => [u[0], u[1]])),
    ABBR: { 稚齡: '稚齡', 小狼: '幼童', 童軍: '童軍', 行義: '行義', 羅浮: '羅浮' },
    WEEK: ['日', '一', '二', '三', '四', '五', '六'], pad2: (n) => String(n).padStart(2, '0'),
    esc: (s) => String(s), empty: (t) => `<p class="muted">${t}</p>`,
  };
  const mountMonth = new Function(...Object.keys(deps), src + '\nreturn mountMonth;')(...Object.values(deps));
  const el = { dataset: {}, innerHTML: '', querySelector: () => null };
  mountMonth(el, [
    { start: '2026-12-05', end: '2026-12-05', groups: ['小狼'], row: '<div class="row">A</div>' },
    { start: '2026-12-12', end: '2026-12-13', groups: [], row: '<div class="row">B</div>' },
    { start: '2026-12-19', end: '2026-12-19', groups: ['稚齡', '童軍'], row: '<div class="row">C</div>' },
  ], '2026-12-01', {});
  const h = el.innerHTML;
  assert.match(h, /<td class="on r1-cub"><span>5<\/span><small class="mcal-g" aria-hidden="true">幼童<\/small><i class="vh">幼童軍活動<\/i><\/td>/);
  assert.match(h, /<td class="on all"><span>12<\/span><small class="mcal-g" aria-hidden="true">全團<\/small>/);
  assert.match(h, /<td class="on all"><span>13<\/span><small class="mcal-g" aria-hidden="true">全團<\/small>/);
  assert.match(h, /<td class="on r1-beaver r2-scout"><span>19<\/span><small class="mcal-g" aria-hidden="true">多團<\/small><i class="vh">稚齡童軍、童軍活動<\/i>/);
  assert.match(h, /<td class=" today"><span>1<\/span><i class="vh">今天<\/i><\/td>/, '今天沒有活動：只有虛線圈，不寫分團');
  assert.match(h, /<td class=""><span>2<\/span><\/td>/, '沒活動的日子照舊');
  assert.match(h, /<span>多團：同一天有兩個以上分團<\/span><\/p>/, '有用到「多團」圖例才說明');
  assert.equal((h.match(/mcal-g/g) || []).length, 4);
  // 沒有兩個以上分團同一天的月份，圖例不寫「多團」
  mountMonth(el, [{ start: '2026-12-05', end: '2026-12-05', groups: ['小狼'], row: '' }], '2026-12-01', {});
  assert.doesNotMatch(el.innerHTML, /多團/);
});

test('③ 首頁載入不跳：公告、活動報名兩張卡一開始藏著，有內容才出現；月曆先留高度；FB 卡發佈時就寫好', () => {
  const home = page('');
  assert.match(home, /<div class="two solo" id="homeTwo">/, '一開始只有行事曆一張卡，佔滿一列');
  assert.match(home, /<section class="card" data-block="news" data-p="news" hidden data-empty="1"><h2>最新公告<\/h2>/);
  assert.match(home, /<section class="card" data-block="events" data-p="events" hidden data-empty="1"><h2>活動報名<\/h2>/);
  assert.match(home, /<section class="card" data-block="calendar" data-p="calendar"><h2>近期行事曆<\/h2>/, '行事曆照舊一開始就在');
  // site.js 原本的規則不用改：有公告時 applyConfig 會把卡打開，hideEmpty 把 data-empty 拿掉；沒有時維持藏著
  assert.match(siteJs, /if \(none\) \{ card\.hidden = true; card\.dataset\.empty = '1'; \} else if \(card\.dataset\.empty\) \{ delete card\.dataset\.empty; if \(!o\) card\.hidden = false; \}/);
  assert.match(css, /#homeCal:has\(> \.skel\) \{ min-height: 400px; \}/, '月曆還沒畫出來時先留大約一張月曆的高度');
  // 發佈時先把 FB 卡寫好（讀到網址才寫）
  const { prerenderPage } = require('../tools/site-prerender.js');
  const data = { ok: true, fb: 'https://www.facebook.com/example22', about: '', activity: '', official: { pages: {}, text: {}, info: {} } };
  const out = prerenderPage(home, data);
  assert.match(out.html, /<a class="card" id="fbLink" href="https:\/\/www\.facebook\.com\/example22" rel="noopener">FB 粉絲專頁<\/a>/);
  assert.deepEqual(out.miss, []);
  assert.match(prerenderPage(home, Object.assign({}, data, { fb: 'javascript:alert(1)' })).html, /<a class="card" id="fbLink" href="about\/" hidden>FB 粉絲專頁<\/a>/, '不是 https 網址就不寫');
});

test('④ 加入我們「加入的步驟」：按鈕只留註冊、登入兩顆，教學和小詞典改成文字連結', () => {
  const join = page('join');
  const sec = join.slice(join.indexOf('<h2>加入的步驟</h2>'), join.indexOf('<section class="card" id="joinFaq">'));
  assert.equal(sec.split('class="btn').length - 1, 2, '這一塊只有兩顆按鈕');
  assert.match(sec, /<p class="cta"><a class="btn p" id="joinSignup" href="\.\.\/web\/#signup">註冊新帳號<\/a><a class="btn s" id="joinLogin" href="\.\.\/web\/#login">登入<\/a><\/p>/);
  assert.match(sec, /<p class="textlinks"><a class="tl" href="\.\.\/join\/register\/">家長註冊教學（圖解）<\/a><a class="tl" href="\.\.\/join\/glossary\/">白話小詞典<\/a><\/p>/);
  assert.match(css, /\.textlinks \{ display: flex; flex-wrap: wrap; gap: 0 24px; margin: 8px 0 0; \}/, '一個連結一格，換行時上下不重疊');
  assert.match(css, /\.textlinks a \{ color: var\(--brand\); font-weight: 600; text-underline-offset: 4px; \}/);
  assert.match(css, /a\.tl \{ display: inline-flex; align-items: center; min-height: 44px; min-width: 44px; white-space: nowrap; \}/, '文字連結一樣至少 44px 高');
});

test('⑤ 卡片一眼懂：進程卡的按鈕寫清楚看什麼；首頁「活動花絮」卡和「下載專區」一樣有一行說明', () => {
  const prog = page('progress');
  assert.doesNotMatch(prog, /看詳細/);
  ['稚齡童軍', '幼童軍', '童軍', '行義童軍', '羅浮童軍'].forEach((n) => assert.ok(prog.includes(`<span class="go">看${n}的進程</span>`), n));
  const home = page('');
  assert.match(home, /<a class="card" data-p="gallery" href="gallery\/">活動花絮<small>每次活動的相簿<\/small><\/a><a class="card locked" data-p="downloads" href="web\/#downloads">下載專區<small>登入後使用<\/small><\/a>/);
});

test('⑥ 內容少的頁面，頁尾貼在畫面最下面（只在螢幕上，列印不受影響）', () => {
  assert.match(css, /@media screen \{\n  body \{ min-height: 100vh; min-height: 100dvh; display: flex; flex-direction: column; \}\n  main \{ flex: 1 0 auto; \}\n\}/);
  // 每一頁的結構都是 header、main、footer 直接放在 body 底下
  ['', 'blog', 'units/cub', 'join'].forEach((d) => assert.match(page(d), /<\/header>\n<main id="main" tabindex="-1">[\s\S]*<\/main>\n<footer>/, d || 'home'));
  assert.match(read('site/404.html'), /<\/main>\n<footer>/);
});

test('⑦ 強調色只留金色：首頁「想讓孩子加入？」那一塊從咖啡色改成和標題列一樣的深綠', () => {
  const rootA = /:root \{([\s\S]*?)\n\}/.exec(css)[1];
  assert.match(rootA, /--join-bg: #2f5d3a; --join-ink: #fff;/);
  assert.doesNotMatch(css, /#6b4f2a/i, '咖啡色不再出現');
  assert.match(rootA, /--accent: #e8c66a; --accent-ink: #2f5d3a; --brand: #2f5d3a;/, '金色仍是唯一的強調色');
  // 分團顏色是識別用（卡片色條、月曆圈圈），照舊
  assert.match(rootA, /--u-cub: #1f4e9c;/);
});

test('⑧ 圓角統一：卡片 16、小東西 8、按鈕全圓、圓圈 50%，樣式裡不再散著 4、6、10、12px', () => {
  assert.match(css, /--radius: 16px; --radius-s: 8px; --btn-radius: 999px;/);
  const used = [...new Set([...css.matchAll(/border-radius: ([^;]+);/g)].map((m) => m[1]))].sort();
  assert.deepEqual(used, ['0', '50%', 'var(--btn-radius)', 'var(--radius)', 'var(--radius-s)']);
});

/** 樣式表裡「螢幕上」的規則：拿掉列印區塊和 A4 列印版（.a4，紙本另外一套、要一張印完） */
function screenCss() {
  const noPrint = css.replace(/@media print \{[\s\S]*?\n\}/, '');
  return noPrint.split("\n").filter((l) => !/^\s*\.a4/.test(l)).join("\n");
}

test('⑨ 字級收成 6 級：16、18、19（內文）、21、24、大標 30（手機 28）', () => {
  const sizes = [...new Set([...screenCss().matchAll(/font-size: (\d+)px/g)].map((m) => +m[1]))].filter((n) => n > 0).sort((a, b) => a - b);
  assert.deepEqual(sizes, [16, 18, 19, 21, 24, 28, 30]);
  assert.match(css, /\nh1 \{ font-size: 30px; margin: 0 0 12px; \}/);
  assert.match(css, /@media \(max-width: 699px\) \{ h1 \{ font-size: 28px; \} \}/, '手機上每一頁的大標和首頁一樣 28px');
  assert.match(css, /@media \(max-width: 699px\) \{ \.hero h1 \{ font-size: 28px; \} \}/, '首頁大圖區的設定照舊（附錄第 120 點）');
  // 標題列：字只會變小或不變，電腦版選單不會因為這次修改多佔寬度
  assert.match(css, /nav#nav a \{ border: 0; padding: [^;]+; font-size: 16px; \}/);
  assert.doesNotMatch(css.slice(css.indexOf('@media (min-width: 1360px)'), css.indexOf('/* 大標題 */')), /font-size/, '1360px 以上不再放大選單的字');
});

test('⑩ 間距是 4 的倍數：螢幕上的 margin、padding、gap 不再有 6、10、14 這些值', () => {
  const bad = [];
  screenCss().split('\n').forEach((l) => {
    const re = /(?:^|[\s;{])((?:margin|padding)(?:-(?:top|right|bottom|left))?|gap|row-gap|column-gap|top|right|bottom|left):\s*([^;}]+)/g;
    let m;
    while ((m = re.exec(l))) {
      const off = (m[2].match(/-?\d+(?:\.\d+)?px/g) || []).filter((v) => Math.abs(parseFloat(v)) % 4 !== 0 && parseFloat(v) !== -999);
      if (off.length) bad.push(m[1] + ': ' + m[2].trim() + '  ← ' + l.trim().slice(0, 50));
    }
  });
  assert.deepEqual(bad, []);
  // 可點的東西仍然至少 44px 高（靠 min-height，不靠上下留白）
  ['.menu { min-height: 44px; }', '.login { min-height: 44px;', '.chips button, .chips a { min-height: 44px;', 'nav#nav a { min-height: 44px;'].forEach((r) => assert.ok(css.includes(r), r));
  // 標題列在窄畫面只會更省空間：間距縮小、不放大
  assert.match(css, /@media \(max-width: 520px\) \{\n  \.bar \{ gap: 4px; padding-left: 12px; padding-right: 12px; \}/);
  assert.match(css, /nav#nav a \{ border: 0; padding: 4px 8px; font-size: 16px; \}/, '電腦版選單每一項的寬度和以前一樣');
});

test('①之三 分團卡、進程卡每一塊最多 7 個字（電腦版一排五張時卡片裡一行放得下 7 個字，整塊就不會從中間拆開）', () => {
  // 第二版上線後在正式站 1366px 看：進程卡一句比一行長，句子裡面又被拆成「月／亮」「羚／羊」「高／級」「羅／浮」
  const { UNITS } = require('../tools/site-build.js');
  const cards = (html) => [...html.matchAll(/<a class="unit u-[^>]*>.*?<p>(.*?)<\/p>/g)].map((m) => m[1]);
  const pages = { join: page('join'), units: page('units'), progress: page('progress') };
  for (const [name, html] of Object.entries(pages)) {
    const list = cards(html);
    assert.equal(list.length, 5, name + '：五張卡');
    list.forEach((p, i) => {
      const segs = [...p.matchAll(/<span class="ph">([^<]*)<\/span>/g)].map((m) => m[1]);
      assert.equal(segs.join(''), name === 'progress' ? UNITS[i].prog.card : UNITS[i].short, name + '：整句都包在塊裡，文字沒變');
      segs.forEach((s) => assert.ok([...s].length <= 7, `${name}：「${s}」超過 7 個字`));
      segs.forEach((s) => assert.doesNotMatch(s, /[A-Za-z0-9 ]/, `${name}：「${s}」有半形字，字數就不等於寬度`));
    });
  }
  // 幾個看得到的例子：詞不會被拆開
  ['月亮、', '羚羊、', '高級、', '見習羅浮、', '授銜羅浮、', '服務羅浮', '三個階段。', '依興趣挑戰。'].forEach((s) => assert.ok(pages.progress.includes(`<span class="ph">${s}</span>`), s));
  // 年齡表的年級照舊只在 ～ 後面切，「國小二、三年級」不切
  assert.ok(pages.join.includes('<td>國小二、三年級</td>'));
});

test('①之二 卡片短說明照句子斷行（上線後在正式站看到「繩／結」「四／級」被拆開）：逗號、分號、冒號、～ 後面才換行', () => {
  const { UNITS, AGE_GUIDE } = require('../tools/site-build.js');
  assert.match(css, /\.ph \{ display: inline-block; \}/);
  assert.match(css, /\n\.links a small \{ text-wrap: balance; \}/, '只有首頁連結的一行小字還用 balance');
  assert.doesNotMatch(css, /\.unit p, \.wcard p, #ageGuide td/, '卡片和年齡表不再用 balance（中文沒有空格，會把詞拆開）');
  const join = page('join'), prog = page('progress'), units = page('units');
  assert.ok(join.includes('<span class="ph">繩結，</span>'), '「繩結」和後面的逗號在同一塊');
  assert.ok(prog.includes('<span class="ph">太陽四級；</span>'), '「四級」在同一塊');
  assert.ok(join.includes('<td><span class="ph">幼兒園中班～</span><span class="ph">國小一年級</span></td>'));
  assert.ok(join.includes('<td>國小二、三年級</td>'));
  // 文字本身一個字都沒變：把標籤拿掉後和原本的句子一樣
  const strip = (h) => h.replace(/<\/?span[^>]*>/g, '');
  UNITS.forEach((u) => { assert.ok(strip(join).includes(`<p>${u.short}</p>`), u.short); assert.ok(strip(prog).includes(`<p>${u.prog.card}</p>`), u.prog.card); });
  AGE_GUIDE.forEach(([, g]) => assert.ok(strip(join).includes(`<td>${g}</td>`), g));
});
