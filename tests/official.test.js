// 22 團官網的功能開關（SPEC 附錄第 103 點）。測試資料一律虛構。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Logic = require('../gas/Logic.js');
const { loadGas } = require('./gas-mock.js');

function world() {
  const env = loadGas();
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
  const made = env.ctx.ensureDefaultAdmin_();
  const O = env.api({ action: 'login', username: made.username, password: made.password }).token;
  return { env, call, L, O };
}

test('官網設定：預設全部開、外觀 A；壞掉的值改回預設', () => {
  const d = Logic.defaultOfficial();
  assert.equal(d.theme, 'A');
  assert.ok(Object.values(d.pages).every(Boolean));
  assert.ok(Object.values(d.home).every(Boolean));
  assert.deepEqual(Object.keys(d.units), Logic.SECTIONS);
  assert.deepEqual(Logic.normalizeOfficial('不是 JSON', false), d);
  const n = Logic.normalizeOfficial({ theme: 'Z', pages: { gallery: false, hacker: false }, home: { join: 'no' }, extra: 1 }, false);
  assert.equal(n.theme, 'A');
  assert.equal(n.pages.gallery, false);
  assert.ok(!('hacker' in n.pages) && !('extra' in n), '白名單以外的鍵丟掉');
  assert.equal(n.home.join, true, '不是 true/false 的值不採用');
});

test('官網設定：檢查花絮、下載連結與文字長度', () => {
  const r = Logic.normalizeOfficial({
    units: { 稚齡: false, 小狼: false, 童軍: false, 行義: false, 羅浮: false },
    text: { tagline: 'x'.repeat(41) },
    gallery: [{ title: '冬季露營', date: '2026-12-20', url: 'https://www.facebook.com/x' }, { title: '', url: 'https://a.example/b' }, { title: '壞連結', url: 'javascript:alert(1)' }],
    downloads: [{ title: '報名表', url: 'http://drive.example/x' }],
  }, true);
  assert.equal(r.errors.length, 5, r.errors.join('|'));
  assert.ok(r.value.units.小狼, '全部關掉時改回全開');
  assert.equal(r.value.gallery.length, 1);
  assert.equal(r.value.downloads.length, 0);
  assert.equal(r.value.text.tagline.length, 40);
});

test('官網設定 API：公開讀得到、只有能改網站內容的人能存、不會被 siteContentSave 蓋掉', () => {
  const { env, call, L, O } = world();
  const pub = () => env.api({ action: 'siteInfo' });
  { const def = Logic.defaultOfficial(); delete def.calendarFile; delete def.downloads; def.info = {}; /* 四欄預設都不勾，公開資料不帶（附錄第 116 點） */ assert.deepEqual(pub().official, def, '還沒設定時是預設（公開資料不帶行事曆試算表的檔案ID）'); }
  const next = Logic.defaultOfficial();
  next.theme = 'C'; next.pages.gallery = false; next.home.events = false; next.units.羅浮 = false;
  next.text.tagline = '在戶外學會自己動手';
  next.downloads = [{ title: '入團報名表', note: '印出來填', url: 'https://drive.google.com/file/d/example/view' }];
  assert.equal(call(L, 'officialSave', { official: next }).code, 'FORBIDDEN', '預設只有總團、最高管理員');
  assert.equal(env.api({ action: 'officialSave', official: next }).ok, false);
  assert.equal(call(O, 'officialSave', { official: next }).ok, true);
  const o = pub().official;
  assert.equal(o.theme, 'C');
  assert.equal(o.pages.gallery, false);
  assert.equal(o.units.羅浮, false);
  assert.ok(!('downloads' in o), '下載專區的檔案不放在公開資料（附錄第 110 點）');
  assert.equal(call(O, 'officialGet').official.downloads[0].title, '入團報名表');
  assert.equal(call(O, 'officialGet').official.text.tagline, '在戶外學會自己動手');
  // 錯誤時不存
  const bad = JSON.parse(JSON.stringify(next)); bad.gallery = [{ title: '花絮', url: 'ftp://x' }];
  assert.match(call(O, 'officialSave', { official: bad }).message, /https/);
  assert.equal(pub().official.gallery.length, 0);
  // 改「認識 22 團」不會動到官網設定；再存一次也不會越存越多列
  call(O, 'siteContentSave', { about: '我們是 22 團', activity: '', fb: '' });
  call(O, 'officialSave', { official: next });
  assert.equal(pub().official.theme, 'C');
  assert.equal(env.rows('網站內容').filter((r) => r[0] === 'official').length, 1);
});

test('官網：網址設定與系統一致、每頁有 CSP、不放外部資源', () => {
  const root = path.join(__dirname, '..');
  const web = fs.readFileSync(path.join(root, 'web', 'index.html'), 'utf8').match(/^const GAS_URL = '([^']+)';/m)[1];
  const js = fs.readFileSync(path.join(root, 'site', 'assets', 'site.js'), 'utf8').match(/^const GAS_URL = '([^']+)';/m);
  assert.ok(js, 'site.js 要有 GAS_URL');
  assert.equal(js[1], web, '官網和系統要連同一個後端');
  const pages = [];
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (e.name === 'index.html') pages.push(f); });
  walk(path.join(root, 'site'));
  assert.ok(pages.length >= 13, '頁數 ' + pages.length);
  pages.forEach((f) => {
    const h = fs.readFileSync(f, 'utf8');
    assert.match(h, /http-equiv="Content-Security-Policy"/, f);
    assert.ok(!/noindex/.test(h), f + ' 官網要讓 Google 收錄');
    assert.ok(!/<script>(?!\s*<\/script>)/.test(h), f + ' 不放內嵌程式');
    assert.ok(!/(src|href)="(https?:)?\/\//.test(h.replace(/href="https:\/\/www\.facebook\.com[^"]*"/g, '').replace(/<a class="btn p" href="https:\/\/www\.scout\.org\.tw\/autopage\/70\/466" rel="noopener">/g, '')), f + ' 不載入外部資源');
  });
  const out = require('child_process').execFileSync(process.execPath, [path.join(root, 'tools', 'site-build.js'), '--check'], { encoding: 'utf8' });
  assert.match(out, /一致/);
});

test('官網：site.css、site.js 的連結帶內容雜湊的版本參數（改了檔案，訪客才不會拿到舊的快取）', () => {
  const root = path.join(__dirname, '..');
  const ver = (name) => require('crypto').createHash('sha256').update(fs.readFileSync(path.join(root, 'site', 'assets', name))).digest('hex').slice(0, 8);
  const pages = [];
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (e.name === 'index.html') pages.push(f); });
  walk(path.join(root, 'site'));
  pages.forEach((f) => {
    const h = fs.readFileSync(f, 'utf8');
    const css = h.match(/href="(?:\.\.\/)*assets\/site\.css([^"]*)"/g) || [], js = h.match(/src="(?:\.\.\/)*assets\/site\.js([^"]*)"/g) || [];
    assert.equal(css.length, 1, f); assert.equal(js.length, 1, f);
    assert.ok(css[0].endsWith('site.css?v=' + ver('site.css') + '"'), f + ' ' + css[0]);
    assert.ok(js[0].endsWith('site.js?v=' + ver('site.js') + '"'), f + ' ' + js[0]);
  });
  // 系統網頁的分享預覽：有 og 標籤、維持 noindex，網址跟著官網的設定走
  const web = fs.readFileSync(path.join(root, 'web', 'index.html'), 'utf8');
  const { SITE_URL } = require('../tools/site-build.js');
  assert.match(web, /<meta name="robots" content="noindex">/);
  assert.match(web, /<meta name="description" content="[^"]+">/);
  assert.match(web, /<meta property="og:title" content="[^"]+">/);
  assert.match(web, /<meta property="og:description" content="[^"]+">/);
  assert.ok(web.includes(`<meta property="og:image" content="${SITE_URL}web/icons/icon-512.png">`));
  assert.ok(web.includes(`<meta property="og:url" content="${SITE_URL}web/">`));
  assert.ok(fs.existsSync(path.join(root, 'web', 'icons', 'icon-512.png')));
});

test('官網：每個分團有自己的進程與章頁（附錄第 108 點），分團頁連過去、不再連到系統的查詢頁', () => {
  const { UNITS, pages, render } = require('../tools/site-build.js');
  const all = pages();
  UNITS.forEach((u) => {
    const p = all.find((x) => x.dir === 'progress/' + u.slug);
    assert.ok(p, u.slug);
    assert.equal(p.unit, u.sec, '分團關掉時這頁也關');
    const h = render(p);
    assert.match(h, new RegExp(`id="catalog" data-sec="${u.sec}"`));
    assert.equal(/data-v="badges"/.test(h), !!u.prog.badge, u.slug + ' 有沒有章的分頁');
    assert.ok(!/ style="/.test(h), '不放內嵌樣式（CSP）');
    const unitPage = render(all.find((x) => x.dir === 'units/' + u.slug));
    assert.ok(unitPage.includes(`href="../../progress/${u.slug}/${u.prog.badge ? '#badges' : ''}"`), u.slug + ' 看這個分團的技能章（附錄第 117 點）');
  });
  all.forEach((p) => assert.ok(!/web\/#[a-z]+\/(progress|badges)/.test(render(p)), p.dir + ' 不連到系統的查詢頁'));
});
