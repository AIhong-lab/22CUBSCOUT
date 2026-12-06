#!/usr/bin/env node
// 22 團官網（SPEC 附錄第 103 點）：產生 site/ 底下每一頁的 index.html。
// 每一頁都是獨立的網頁（Google 收錄得到），共用 site/assets/site.css 與 site.js；
// 行事曆、公告、活動、功能開關由 site.js 向後端公開 API 讀。
// 用法：node tools/site-build.js（產生）、node tools/site-build.js --check（只檢查是否一致）。
'use strict';
/** 團的正式名稱（2026-12-06 團長指定，SPEC 附錄第 105 點） */
const TEAM_NAME = '臺北市22團崇善文教基金會童軍團';
/** 網站根目錄網址（分享到 LINE、FB 時的預覽圖要完整網址）；搬家時由 tools/move-site.js 一起換（附錄第 104、106 點） */
const SITE_URL = 'https://aihong-lab.github.io/22CUBSCOUT/';
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'site');

/** 五個分團的固定介紹（一般性的說明，不含任何人的資料）；slug 和系統網址一致（web/#cub 等）。
 *  年齡依中華民國童軍總會網站〈我國童軍運動的發展〉（附錄第 109 點） */
const UNITS = [
  { sec: '稚齡', name: '稚齡童軍', slug: 'beaver', ages: '5～8 歲', short: '用遊戲認識大自然，學會照顧自己。',
    prog: { badge: '技能章', search: '例如：諾言、交通、種植', intro: '依序完成地球、星星、月亮、太陽四級，完成該級項目並經團長評定後頒授。技能章依興趣挑戰，分服務類、運動類、技巧類。', src: '內容依據中華民國童軍總會〈稚齡童軍活動進程〉與〈稚齡童軍技能章合格標準〉。' },
    long: '稚齡童軍是童軍的第一站。孩子在服務員帶領下，用遊戲、故事、手作與戶外觀察認識自己和身邊的世界，學會照顧自己、和夥伴好好相處。進程分為地球、星星、月亮、太陽四級。' },
  { sec: '小狼', name: '幼童軍', slug: 'cub', ages: '8～12 歲', short: '小隊生活與進程，一步步學會新本領。',
    prog: { badge: '技能章', search: '例如：結繩、國旗、游泳', intro: '從剛入團（黃領巾）開始，依序完成羚羊、狼、鹿、豹四級，完成該級項目並經評核後頒授。項目下方的「本團細項」可以展開看細節。技能章分服務類、健身類、技巧類。', src: '內容依據中華民國童軍總會〈幼童軍活動進程〉與〈幼童軍技能章合格標準〉；「本團細項」由本團自訂。' },
    long: '幼童軍以小隊為單位一起活動，從剛入團開始，依序完成羚羊、狼、鹿、豹各級進程，並可以挑戰各種技能章。集會內容有遊戲、繩結、手作、戶外活動與服務學習。' },
  { sec: '童軍', name: '童軍', slug: 'scout', ages: '11～15 歲', short: '露營、野炊、繩結，練習自己規劃與領導。',
    prog: { badge: '專科章', search: '例如：露營、結繩、急救', intro: '依序完成初級、中級、高級、獅級、長城、國花：童軍從初級開始，行義童軍從高級接著往上（兩個分團共用同一套）。專科章依興趣挑戰。', src: '內容依據中華民國童軍總會〈童軍、行義童軍訓練進程〉與〈童軍、行義童軍專科章考驗標準〉。' },
    long: '童軍以小隊制度運作，由隊員自己分工、規劃活動。露營、野炊、繩結、地圖與指北針都是基本功；進程與專科章讓每個人依自己的興趣與能力往前走。' },
  { sec: '行義', name: '行義童軍', slug: 'venture', ages: '14～18 歲', short: '挑戰更遠的旅程，開始服務他人。',
    prog: { badge: '專科章', search: '例如：露營、結繩、急救', intro: '行義童軍和童軍共用同一套進程：從高級接著往上，依序完成獅級、長城、國花。專科章依興趣挑戰。', src: '內容依據中華民國童軍總會〈童軍、行義童軍訓練進程〉與〈童軍、行義童軍專科章考驗標準〉。' },
    long: '行義童軍挑戰更長的旅程與更困難的活動，也開始承擔服務與帶領學弟妹的責任，練習規劃、溝通與解決問題。' },
  { sec: '羅浮', name: '羅浮童軍', slug: 'rover', ages: '17～26 歲', short: '以服務為核心，成為團裡的支柱。',
    prog: { badge: '', search: '例如：服務、露營', intro: '依序為見習羅浮、授銜羅浮、服務羅浮。見習羅浮的「途徑1」「途徑2」完成其中一條；服務羅浮的「主題活動」任選一項。羅浮童軍沒有技能章。', src: '內容依據中華民國童軍總會〈羅浮童軍組織與進程〉。' },
    long: '羅浮童軍以「服務」為核心，參與團務與社區服務，也持續自我探索與成長，是 22 團各項活動的重要支柱。' },
];

/** 每一頁：id（和後端 OFFICIAL_PAGES 一致，home 一定開）、路徑、標題、描述、內容 */
function pages() {
  const unitCards = (root) => `<div class="units">${UNITS.map((u) => `<a class="unit u-${u.slug}" data-unit="${u.sec}" href="${root}units/${u.slug}/"><b>${u.name}</b><small>${u.ages}</small><p>${u.short}</p></a>`).join('')}</div>`;
  const list = [
    { id: 'home', dir: '', title: TEAM_NAME, desc: TEAM_NAME + '：稚齡童軍、幼童軍、童軍、行義童軍、羅浮童軍五個分團，在戶外與小隊生活中陪孩子成長。行事曆、公告、活動報名與加入方式。',
      body: (r) => `<section class="hero" data-block="hero"><div class="wrap"><h1 id="tagline">在戶外，學會自己動手</h1><p id="subtitle">從 5 歲到 26 歲，五個分團陪孩子一路成長。</p>
<div class="cta"><a class="btn p" data-p="join" href="${r}join/">加入我們</a><a class="btn s" data-p="units" href="${r}units/">關於我們</a></div></div><div class="mtn" aria-hidden="true"></div></section>
<div class="wrap stack">
<section data-block="units" data-p="units"><h2>五個分團</h2>${unitCards(r)}</section>
<div class="two">
<section class="card" data-block="calendar" data-p="calendar"><h2>近期行事曆</h2><div id="homeCal" class="dyn">載入中…</div><a class="more" href="${r}calendar/">完整行事曆</a></section>
<section class="card" data-block="news" data-p="news"><h2>最新公告</h2><div id="homeNews" class="dyn">載入中…</div><a class="more" href="${r}news/">所有公告</a></section>
</div>
<section class="card" data-block="events" data-p="events"><h2>活動報名</h2><div id="homeEvents" class="dyn">載入中…</div><a class="more" href="${r}events/">所有活動</a></section>
<section class="join" data-block="join" data-p="join"><div><h2>想讓孩子加入？</h2><p>歡迎先來體驗一次集會，再決定要不要入團。</p></div><a class="btn" href="${r}join/">看加入方式</a></section>
<section data-block="links"><div class="links">
<a class="card" data-p="gallery" href="${r}gallery/">活動花絮</a><a class="card" data-p="downloads" href="${r}downloads/">下載專區</a><a class="card" data-p="progress" href="${r}progress/">進程與章</a><a class="card" id="fbLink" href="${r}about/">FB 粉絲專頁</a>
</div></section>
</div>` },
    { id: 'about', dir: 'about', title: '關於 22 團', desc: '認識' + TEAM_NAME + '：團的介紹、五個分團、平常的活動與集會時間。',
      body: () => `<div class="wrap stack"><section class="card"><h1>關於 22 團</h1><div id="aboutText" class="text dyn">載入中…</div></section>
<section class="card" id="activityCard" hidden><h2>集會時間與地點</h2><div id="activityText" class="text"></div></section></div>` },
    { id: 'join', dir: 'join', title: '加入我們', desc: '如何加入' + TEAM_NAME + '：各分團招收對象、體驗流程、線上申請與聯絡方式。',
      body: (r) => `<div class="wrap stack"><section class="card"><h1>加入我們</h1>
<p>${TEAM_NAME}依年齡分成五個分團，歡迎先來體驗，再決定要不要入團。</p>
<table class="tbl"><thead><tr><th>分團</th><th>對象</th></tr></thead><tbody>${UNITS.map((u) => `<tr data-unit="${u.sec}"><td><a href="${r}units/${u.slug}/">${u.name}</a></td><td>${u.ages}</td></tr>`).join('')}</tbody></table></section>
<section class="card"><h2>加入的步驟</h2><ol class="steps">
<li><b>聯絡我們</b>：用下方的聯絡方式告訴我們孩子的年級。</li>
<li><b>來體驗</b>：參加幾次一般團集會，認識夥伴與服務員。</li>
<li><b>線上申請</b>：在網站註冊帳號、填孩子的姓名與分團，等團長審核。</li>
<li><b>正式入團</b>：審核通過後，就可以在網站上看進度、請假與報名活動。</li></ol>
<p><a class="btn p" href="${r}web/#login">線上申請／登入</a></p></section>
<section class="card" id="joinMore" hidden><h2>說明與常見問題</h2><div id="joinText" class="text"></div></section>
<section class="card"><h2>聯絡方式</h2><div id="contactText" class="text dyn">載入中…</div></section></div>` },
    // 「關於我們」（原「分團介紹」，附錄第 110 點）：團的介紹＋五個分團
    { id: 'units', dir: 'units', title: '關於我們', desc: '認識' + TEAM_NAME + '：團的由來、特色與稚齡童軍、幼童軍、童軍、行義童軍、羅浮童軍五個分團。',
      body: (r) => `<div class="wrap stack"><h1>關於我們</h1><section class="card" data-p="about"><div id="aboutText" class="text dyn">載入中…</div></section>
<section><h2>五個分團</h2>${unitCards(r)}</section></div>` },
    ...UNITS.map((u) => ({ id: 'units', unit: u.sec, dir: 'units/' + u.slug, title: u.name, desc: `${TEAM_NAME}的${u.name}（${u.ages}）：${u.short}`,
      body: (r) => `<div class="wrap stack"><section class="card u-${u.slug} unit-head"><h1>${u.name}</h1><p class="ages">${u.ages}</p><p>${u.long}</p>
<p class="cta"><a class="btn p" data-p="join" href="${r}join/">加入我們</a><a class="btn s" data-p="progress" href="${r}progress/${u.slug}/">看進程${u.prog.badge ? '與' + u.prog.badge : ''}</a></p></section>
<div class="two"><section class="card" data-p="calendar"><h2>近期集會與活動</h2><div id="unitCal" class="dyn">載入中…</div><a class="more" href="${r}calendar/">完整行事曆</a></section>
<section class="card" data-p="news"><h2>公告</h2><div id="unitNews" class="dyn">載入中…</div><a class="more" href="${r}news/">所有公告</a></section></div></div>` })),
    { id: 'calendar', dir: 'calendar', title: '行事曆', desc: TEAM_NAME + '的集會與活動行事曆。',
      body: () => `<div class="wrap stack"><section class="card"><h1>行事曆</h1><div class="chips" id="calFilter"></div><div id="calList" class="dyn">載入中…</div></section></div>` },
    { id: 'news', dir: 'news', title: '公佈欄', desc: TEAM_NAME + '的公告。',
      body: () => `<div class="wrap stack"><section class="card"><h1>公佈欄</h1><div class="chips" id="newsFilter"></div><div id="newsList" class="dyn">載入中…</div></section></div>` },
    { id: 'events', dir: 'events', title: '活動報名', desc: TEAM_NAME + '開放報名的活動。',
      body: () => `<div class="wrap stack"><section class="card"><h1>活動報名</h1><p class="muted">報名要先登入團部系統；按「登入後報名」會進到登入畫面，登入後直接打開報名表。</p><div id="eventList" class="dyn">載入中…</div></section></div>` },
    { id: 'progress', dir: 'progress', title: '進程與章', desc: TEAM_NAME + '各分團的進程與技能章（專科章）內容。',
      body: (r) => `<div class="wrap stack"><section class="card"><h1>進程與章</h1><p>各分團的進程與章，內容依據中華民國童軍總會公布的標準。點分團看完整內容，也可以搜尋關鍵字。</p>
<div class="links">${UNITS.map((u) => `<a class="card u-${u.slug}" data-unit="${u.sec}" href="${r}progress/${u.slug}/">${u.name}</a>`).join('')}</div>
<p class="muted">家長登入團部系統後，可以看自己孩子的進度。</p></section></div>` },
    // 各分團的進程與章（附錄第 108 點）：內容由 site.js 向公開 API catalog 讀；行義和童軍是同一套
    ...UNITS.map((u) => ({ id: 'progress', unit: u.sec, dir: 'progress/' + u.slug, title: `${u.name}的進程${u.prog.badge ? '與' + u.prog.badge : ''}`,
      desc: `${TEAM_NAME}${u.name}的各級進程項目${u.prog.badge ? '與' + u.prog.badge : ''}：${u.prog.intro}`,
      body: (r) => `<div class="wrap stack"><section class="card u-${u.slug} unit-head"><h1>${u.name}的進程${u.prog.badge ? '與' + u.prog.badge : ''}</h1><p class="ages">${u.ages}</p><p>${u.prog.intro}</p>
<nav class="chips unitnav" aria-label="其他分團">${UNITS.map((x) => `<a data-unit="${x.sec}" href="${r}progress/${x.slug}/"${x === u ? ' aria-current="page"' : ''}>${x.name}</a>`).join('')}</nav></section>
<section class="card" id="catalog" data-sec="${u.sec}" data-badge="${u.prog.badge}">
<div class="chips cattabs" id="catTabs"><a href="#progress" data-v="progress">進程</a>${u.prog.badge ? `<a href="#badges" data-v="badges">${u.prog.badge}</a>` : ''}</div>
<label class="search"><span>搜尋</span><input type="search" id="catQ" placeholder="${u.prog.search}" autocomplete="off"></label>
<p class="note" id="catVerify" hidden>這份內容是匯入的童軍總會官方原文，團長還在逐條核對。</p>
<div id="catBody" class="dyn">載入中…</div></section>
<p class="muted">${u.prog.src}家長登入<a href="${r}web/#login">團部系統</a>後，可以看自己孩子的進度。</p></div>` })),
    { id: 'gallery', dir: 'gallery', title: '活動花絮', desc: TEAM_NAME + '的活動花絮，照片請到 FB 粉絲專頁觀看。',
      body: () => `<div class="wrap stack"><section class="card"><h1>活動花絮</h1><p class="muted">照片都放在 22 團的 FB 粉絲專頁，這個網站不放照片。每一則花絮按「看相簿」就會打開那一本相簿。</p><div id="galleryList" class="dyn">載入中…</div></section></div>` },
    { id: 'downloads', dir: 'downloads', title: '下載專區', desc: TEAM_NAME + '的表單與文件下載（團員與家長登入後使用）。',
      body: (r) => `<div class="wrap stack"><section class="card" id="dlLogin"><h1>下載專區</h1><p>下載專區的表單與文件只給 22 團的團員與家長（含團長、服務員）使用，請先登入團部系統。</p>
<p class="cta"><a class="btn p" href="${r}web/#downloads">登入後查看</a></p><p class="muted">還沒有帳號：登入畫面按「註冊新帳號」送出申請，團長審核通過後就能使用。</p></section></div>` },
  ];
  return list;
}

const NAV = [['units', '關於我們', 'units/'], ['calendar', '行事曆', 'calendar/'], ['news', '公佈欄', 'news/'],
  ['events', '活動報名', 'events/'], ['gallery', '活動花絮', 'gallery/'], ['downloads', '下載專區', 'downloads/'], ['join', '加入我們', 'join/']];

const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src https://script.google.com https://script.googleusercontent.com; base-uri 'none'; form-action 'none'; object-src 'none'";

function render(p) {
  const depth = p.dir ? p.dir.split('/').length : 0;
  const r = '../'.repeat(depth);
  const title = p.id === 'home' ? p.title : `${p.title}｜${TEAM_NAME}`;
  return `<!doctype html>
<html lang="zh-Hant" data-theme="A">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<!-- 這個檔案由 tools/site-build.js 產生，不要直接改 -->
<title>${title}</title>
<meta name="description" content="${p.desc}">
<link rel="icon" type="image/png" sizes="192x192" href="${r}web/icons/icon-192.png">
<link rel="apple-touch-icon" href="${r}web/icons/apple-touch-icon.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${TEAM_NAME}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${p.desc}">
<meta property="og:url" content="${SITE_URL}${p.dir ? p.dir + '/' : ''}">
<meta property="og:image" content="${SITE_URL}web/icons/icon-512.png">
<link rel="stylesheet" href="${r}assets/site.css">
<script src="${r}assets/site.js"></script>
</head>
<body data-page="${p.id}" data-root="${r}"${p.unit ? ` data-unit="${p.unit}"` : ''}>
<a class="skip" href="#main">跳到主要內容</a>
<header class="top"><div class="bar">
<a class="brand" href="${r}"><b>22</b><span><i>臺北市22團</i><i>崇善文教基金會童軍團</i></span></a>
<button class="menu" type="button" aria-expanded="false" aria-controls="nav">選單</button>
<nav id="nav">${NAV.map(([id, t, href]) => `<a data-p="${id}" href="${r}${href}"${id === p.id && !p.unit ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
<a class="login" id="loginBtn" href="${r}web/#login">登入</a>
</div></header>
<main id="main" tabindex="-1">
<div id="closed" class="wrap" hidden><section class="card"><h1>這個頁面目前沒有開放</h1><p><a href="${r}">回首頁</a></p></section></div>
<div id="content">
${p.body(r)}
</div>
</main>
<footer><div class="wrap"><p><b>${TEAM_NAME}</b></p><p id="footerText" hidden>集會地點與聯絡方式請見「加入我們」。</p><p><a href="${r}web/">團部系統（家長、服務員登入）</a></p></div></footer>
</body>
</html>
`;
}

/** 網站根目錄的 favicon.ico（舊瀏覽器、LINE 會直接要這個檔）：把 192 像素的 App 圖示包成 ICO（內含 PNG） */
function faviconIco() {
  const png = fs.readFileSync(path.join(__dirname, '..', 'web', 'icons', 'icon-192.png'));
  const head = Buffer.alloc(22);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4); // ICO、1 張圖
  head.writeUInt8(192, 6); head.writeUInt8(192, 7); head.writeUInt8(0, 8); head.writeUInt8(0, 9);
  head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12); head.writeUInt32LE(png.length, 14); head.writeUInt32LE(22, 18);
  return Buffer.concat([head, png]);
}

function build(check) {
  const want = pages().map((p) => [path.join(OUT, p.dir, 'index.html'), render(p)]);
  want.push([path.join(OUT, 'favicon.ico'), faviconIco()]);
  const same = (f, h) => fs.existsSync(f) && (Buffer.isBuffer(h) ? fs.readFileSync(f).equals(h) : fs.readFileSync(f, 'utf8') === h);
  const diff = want.filter(([f, h]) => !same(f, h)).map(([f]) => path.relative(OUT, f));
  if (check) {
    if (diff.length) { console.error('官網頁面和 tools/site-build.js 不一致，請執行 node tools/site-build.js：' + diff.join('、')); process.exit(1); }
    console.log('官網頁面與產生程式一致（' + (want.length - 1) + ' 頁＋favicon）');
    return;
  }
  want.forEach(([f, h]) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, h); });
  console.log('已產生官網 ' + (want.length - 1) + ' 頁＋favicon' + (diff.length ? '（更新：' + diff.join('、') + '）' : '（沒有變動）'));
}

if (require.main === module) build(process.argv.includes('--check'));
module.exports = { UNITS, pages, render };
