// 附錄第 128 點：AEO／SEO（sitemap、地點、結構化資料、家長常問、發佈時先把官網設定寫進網頁）
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const build = require('../tools/site-build.js');
const { prerender, prerenderPage } = require('../tools/site-prerender.js');
const T = require('../site/assets/site-text.js');
const read = (p) => fs.readFileSync(path.join(ROOT, 'site', p, 'index.html'), 'utf8');
const strip = (h) => h.replace(/<[^>]+>/g, '');
const ld = (h, id) => JSON.parse(new RegExp(`<script type="application/ld\\+json" id="${id}">([^<]*)</script>`).exec(h)[1]);

test('sitemap.xml：和產生程式一致；不收錄的頁、列印版、下載專區、系統不放', () => {
  const xml = fs.readFileSync(path.join(ROOT, 'site', 'sitemap.xml'), 'utf8');
  assert.equal(xml, build.sitemap(build.pages()));
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.ok(locs.every((u) => u.startsWith(build.SITE_URL) && u.endsWith('/')));
  ['', 'about/', 'join/', 'join/glossary/', 'units/cub/', 'progress/beaver/'].forEach((d) => assert.ok(locs.includes(build.SITE_URL + d), d));
  ['404.html', 'join/register/print/', 'downloads/', 'web/'].forEach((d) => assert.ok(!locs.includes(build.SITE_URL + d), d));
  assert.equal(new Set(locs).size, locs.length, '沒有重複');
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
});

test('地點：首頁、關於我們、加入我們、分團頁的說明都寫到北投樹屋', () => {
  ['', 'about', 'join', 'units', 'units/beaver', 'units/rover'].forEach((d) => {
    const desc = /<meta name="description" content="([^"]+)">/.exec(read(d))[1];
    assert.ok(desc.includes(build.PLACE), d + '：' + desc);
  });
  assert.ok(build.PLACE_NOTE.startsWith(build.PLACE));
});

test('結構化資料：首頁有團體資料（名稱、別名、地點、成立年），加入我們的問答和畫面上的家長常問一字不差', () => {
  const org = ld(read(''), 'ldOrg');
  assert.equal(org['@type'], 'Organization');
  assert.equal(org.name, '臺北市22團崇善文教基金會童軍團');
  assert.equal(org.url, build.SITE_URL);
  assert.ok(org.alternateName.includes('崇善童軍北市22團'));
  assert.equal(org.location.name, build.PLACE);
  assert.equal(org.location.address.addressLocality, '北投區');
  assert.equal(org.foundingDate, '1964');
  assert.ok(fs.existsSync(path.join(ROOT, 'web', 'icons', 'icon-512.png')), 'logo 的檔案要在');
  assert.ok(!('sameAs' in org), 'FB 網址由發佈時從後台補上，不寫死');
  const join = read('join');
  const faq = ld(join, 'ldFaq');
  assert.equal(faq['@type'], 'FAQPage');
  const sec = /<section class="card" id="joinFaq"><h2>家長常問<\/h2><dl class="faq">([\s\S]*?)<\/dl><\/section>/.exec(join)[1];
  const dts = [...sec.matchAll(/<dt>([\s\S]*?)<\/dt><dd>([\s\S]*?)<\/dd>/g)].map((m) => [strip(m[1]), strip(m[2])]);
  assert.equal(dts.length, build.JOIN_FAQ.length);
  assert.deepEqual(faq.mainEntity.map((q) => [q.name, q.acceptedAnswer.text]), dts);
  assert.ok(dts.some(([q]) => /幾歲/.test(q)) && dts.some(([, a]) => a.includes(build.PLACE)));
  // 只有首頁有團體資料、只有加入我們有問答
  build.pages().forEach((p) => {
    const h = build.render(p);
    assert.equal(/id="ldOrg"/.test(h), p.id === 'home', p.dir);
    assert.equal(/id="ldFaq"/.test(h), p.id === 'join', p.dir);
  });
  // 結構化資料裡不會出現提早結束 script 的字
  assert.ok(!/<\/script/i.test(JSON.stringify(build.JOIN_FAQ)));
});

test('搜尋引擎驗證碼：空白不放；格式不對不放；填了只放在首頁', () => {
  const home = build.pages().find((p) => p.id === 'home'), join = build.pages().find((p) => p.id === 'join');
  assert.doesNotMatch(build.render(home), /google-site-verification|msvalidate/);
  const save = { ...build.SEARCH_VERIFY };
  try {
    build.SEARCH_VERIFY.google = 'abc"><script>x'; build.SEARCH_VERIFY.bing = 'short';
    assert.doesNotMatch(build.render(home), /google-site-verification|msvalidate/);
    build.SEARCH_VERIFY.google = 'Ab12_cd-34EF56gh'; build.SEARCH_VERIFY.bing = '0123456789ABCDEF0123456789ABCDEF';
    assert.match(build.render(home), /<meta name="google-site-verification" content="Ab12_cd-34EF56gh">\n<meta name="msvalidate\.01" content="0123456789ABCDEF0123456789ABCDEF">/);
    assert.doesNotMatch(build.render(join), /google-site-verification/);
  } finally { Object.assign(build.SEARCH_VERIFY, save); }
});

test('site-text.js：每一頁在 site.js 前面載入、帶版本參數；site.js 不再自己定義這些函式', () => {
  const ver = require('crypto').createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'site', 'assets', 'site-text.js'))).digest('hex').slice(0, 8);
  build.pages().forEach((p) => {
    const h = build.render(p);
    const a = h.indexOf('assets/site-text.js?v=' + ver + '"'), b = h.indexOf('assets/site.js?v=');
    assert.ok(a > 0 && a < b, p.dir);
  });
  const js = fs.readFileSync(path.join(ROOT, 'site', 'assets', 'site.js'), 'utf8');
  assert.match(js, /const \{ esc, para, rich, isDraft, shownInfo, safeUrl \} = window\.SiteText;/);
  assert.doesNotMatch(js, /const (esc|rich|isDraft|shownInfo|safeUrl) = /);
  assert.equal(T.esc('<a href="x">&\''), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
  assert.equal(T.rich('團的由來\n民國 53 年成立。'), '<h2>團的由來</h2><p>民國 53 年成立。</p>');
  assert.equal(T.safeUrl('javascript:alert(1)'), '');
});

/** 測試用的後台資料（和 siteInfo 回應同樣的欄位） */
const DATA = () => ({
  ok: true,
  about: '團的由來\n民國 53 年成立，$& 也照寫。<script>alert(1)</script>',
  activity: '每月兩次團集會。',
  fb: 'https://www.facebook.com/example22',
  official: {
    pages: { about: true, join: true },
    text: { tagline: '跟著小隊去冒險', heroSub: '先來玩，喜歡再入團 $1', subtitle: '五個分團 $&', join: '說明\n報名前先體驗。' },
    info: { contact: { show: true, text: 'FB 私訊' }, fee: { show: false, text: '一年 1000 元' }, time: { show: true, text: '週六上午' }, place: { show: true, text: '【請填寫】' } },
  },
});
const tmpSite = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
  fs.cpSync(path.join(ROOT, 'site'), dir, { recursive: true });
  fs.mkdirSync(path.join(dir, 'web'));
  fs.writeFileSync(path.join(dir, 'web', 'index.html'), '<p id="footInfo" hidden></p>');
  return dir;
};

test('發佈時先寫進網頁：關於我們、集會、加入說明、聯絡資訊、主標副標、頁尾、FB', () => {
  const dir = tmpSite();
  const r = prerender(dir, DATA());
  assert.deepEqual(r.miss, []);
  const get = (p) => fs.readFileSync(path.join(dir, p, 'index.html'), 'utf8');
  const about = get('about');
  assert.ok(about.includes(`<div id="aboutText" class="text dyn">${T.rich(DATA().about)}</div>`));
  assert.ok(about.includes('$&amp; 也照寫') && about.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), '先跳脫、$ 照寫');
  assert.doesNotMatch(about, /<script>alert/);
  assert.doesNotMatch(about, /載入中/, '關於我們不再只有載入中');
  assert.match(about, /<section class="card" id="activityCard"><h2>集會時間與地點<\/h2><div id="activityText" class="text"><p>每月兩次團集會。<\/p><\/div><\/section>/);
  const home = get('');
  assert.match(home, /<h1 id="tagline">跟著小隊去冒險<\/h1>/);
  assert.match(home, /<p id="heroSub" data-d="孩子可以先來玩幾次，喜歡再決定入團。">先來玩，喜歡再入團 \$1<\/p>/);
  assert.deepEqual(ld(home, 'ldOrg').sameAs, ['https://www.facebook.com/example22']);
  const join = get('join');
  assert.match(join, /<p id="subtitle" class="lead">五個分團 \$&amp;<\/p>/);
  assert.match(join, /<section class="card" id="joinMore"><h2>說明與常見問題<\/h2><div id="joinText" class="text"><h2>說明<\/h2><p>報名前先體驗。<\/p><\/div><\/section>/);
  assert.match(join, /<dl class="faq" id="infoList"><dt>聯絡方式<\/dt><dd data-info="contact">FB 私訊<\/dd><dt>集會時間<\/dt><dd data-info="time">週六上午<\/dd><\/dl>/);
  assert.doesNotMatch(join, /一年 1000 元|【請填寫】/, '沒勾顯示、還是範本的不寫');
  assert.match(join, /<a class="btn s" rel="noopener" href="https:\/\/www\.facebook\.com\/example22">22 團 FB 粉絲專頁<\/a>/);
  assert.match(join, /<span id="joinHow">用這一頁最下面「聯絡與集會資訊」的方式找我們（FB 粉絲專頁可以私訊）<\/span>/);
  // 頁尾在每一頁（不含系統）
  ['', 'join/glossary', 'progress/cub'].forEach((p) => assert.match(get(p), /<p id="footerText">集會地點與聯絡方式請見「加入我們」。<\/p><p id="footInfo"><span class="footinfo-i">聯絡方式：FB 私訊<\/span><span class="footinfo-i">集會時間：週六上午<\/span><\/p>/, p));
  assert.equal(fs.readFileSync(path.join(dir, 'web', 'index.html'), 'utf8'), '<p id="footInfo" hidden></p>', '系統的網頁不動');
  // 再跑一次不會重複寫
  const again = prerender(dir, DATA());
  assert.equal(again.changed, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('發佈時先寫進網頁：關掉的頁不寫、範本不寫、FB 不是 https 不寫、讀到的資料不對就什麼都不改', () => {
  const dir = tmpSite();
  const d = DATA();
  d.official.pages = { about: false, join: true };
  d.fb = 'javascript:alert(1)';
  d.official.text = {};
  d.official.info = {};
  prerender(dir, d);
  const about = fs.readFileSync(path.join(dir, 'about', 'index.html'), 'utf8');
  assert.match(about, /載入中/, '關掉的頁不寫內容');
  assert.match(about, /id="activityCard" hidden/);
  const home = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  assert.ok(!('sameAs' in ld(home, 'ldOrg')));
  assert.match(fs.readFileSync(path.join(dir, 'join', 'index.html'), 'utf8'), /id="infoCard" hidden/);
  fs.rmSync(dir, { recursive: true, force: true });

  const dir2 = tmpSite();
  const draft = DATA(); draft.about = '【這是範本】請改成 22 團的介紹';
  prerender(dir2, draft);
  assert.match(fs.readFileSync(path.join(dir2, 'about', 'index.html'), 'utf8'), /載入中/);
  const snapshot = fs.readFileSync(path.join(dir2, 'join', 'index.html'), 'utf8');
  [null, {}, { ok: false, official: {} }, { ok: true }, { ok: true, official: 'x' }].forEach((bad) => assert.ok(prerender(dir2, bad).skipped));
  assert.equal(fs.readFileSync(path.join(dir2, 'join', 'index.html'), 'utf8'), snapshot);
  fs.rmSync(dir2, { recursive: true, force: true });
});

test('發佈時先寫進網頁：寫入的位置都還在（網頁結構改了要一起改 site-prerender.js）', () => {
  const pages = build.pages();
  const html = (id) => build.render(pages.find((p) => p.id === id && !p.unit));
  const r1 = prerenderPage(html('about'), DATA()), r2 = prerenderPage(html('join'), DATA()), r3 = prerenderPage(html('home'), DATA());
  assert.deepEqual([...r1.miss, ...r2.miss, ...r3.miss], []);
  assert.notEqual(r3.html, html('home'));
});

test('發佈流程：每天重新發佈一次，複製網站後先寫進官網設定', () => {
  const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'pages.yml'), 'utf8');
  assert.match(yml, /schedule:\n\s+- cron: '0 19 \* \* \*'/);
  const a = yml.indexOf('cp -r site/* _site/'), b = yml.indexOf('node tools/site-prerender.js _site'), c = yml.indexOf('actions/upload-pages-artifact');
  assert.ok(a > 0 && a < b && b < c);
  assert.equal(require('../tools/site-prerender.js').gasUrl(), /^const GAS_URL = '([^']+)';/m.exec(fs.readFileSync(path.join(ROOT, 'site', 'assets', 'site.js'), 'utf8'))[1]);
});
