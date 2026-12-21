// 2026-12-21 分團點名專用網址與主畫面圖示（SPEC 附錄第 127 點）：web/?roll=cub 加到主畫面，一按就打開那個分團今天的點名
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const html = read('web/index.html');

const SLUGS = { beaver: ['稚齡', '稚齡童軍'], cub: ['小狼', '幼童軍'], scout: ['童軍', '童軍'], venture: ['行義', '行義童軍'], rover: ['羅浮', '羅浮童軍'] };

/** 頁首那段小程式（讀 ?roll= 換 manifest 與名稱） */
const headScript = /<script>\n\/\/ 分團點名專用網址[\s\S]*?<\/script>/.exec(html)[0].replace(/^<script>|<\/script>$/g, '');

/** 用假的 document／location 跑頁首小程式，回傳它改了什麼 */
function runHead(search) {
  const links = { manifest: { href: 'manifest.json', setAttribute(k, v) { this[k] = v; } } };
  const metas = { title: { content: '22團', setAttribute(k, v) { this[k] = v; } } };
  const document = {
    title: '臺北市22團崇善文教基金會童軍團',
    querySelector(sel) {
      if (sel === 'link[rel=manifest]') return links.manifest;
      if (sel === 'meta[name=apple-mobile-web-app-title]') return metas.title;
      return null;
    },
  };
  const window = {};
  vm.runInNewContext(headScript, { document, window, location: { search } });
  return { manifest: links.manifest.href, appTitle: metas.title.content, title: document.title, rollApp: window.__rollApp };
}

test('五個分團都有自己的 manifest：從主畫面打開就是 ?roll=代號，名稱是「○○點名」，圖示檔都在', () => {
  const main = JSON.parse(read('web/manifest.json'));
  for (const [slug, [, full]] of Object.entries(SLUGS)) {
    const mf = JSON.parse(read(`web/manifest-roll-${slug}.json`));
    assert.equal(mf.start_url, `./?roll=${slug}`, slug);
    assert.equal(mf.id, `./?roll=${slug}`, slug + '：id 和主程式不同，Android 才能和「22團」各裝一個');
    assert.equal(mf.scope, './');
    assert.equal(mf.display, 'standalone');
    assert.equal(mf.short_name, full + '點名');
    assert.deepEqual(mf.icons, main.icons, '圖示和主程式一樣（團徽）');
    for (const ic of mf.icons) assert.ok(fs.existsSync(path.join(ROOT, 'web', ic.src)), ic.src);
  }
  assert.equal(main.start_url, './', '主程式的 manifest 不動');
});

test('頁首小程式：?roll=代號 換成那個分團的 manifest 與主畫面名稱', () => {
  for (const [slug, [sec, full]] of Object.entries(SLUGS)) {
    const r = runHead(`?roll=${slug}`);
    assert.equal(r.manifest, `manifest-roll-${slug}.json`);
    assert.equal(r.appTitle, full + '點名');
    assert.equal(r.title, `22團 ${full}點名`);
    assert.equal(r.rollApp, sec);
  }
});

test('頁首小程式：沒有 ?roll= 或代號不對時什麼都不改', () => {
  for (const s of ['', '?x=1', '?roll=', '?roll=cubx', '?roll=<script>', '?rollx=cub']) {
    const r = runHead(s);
    assert.equal(r.manifest, 'manifest.json', s);
    assert.equal(r.appTitle, '22團', s);
    assert.equal(r.rollApp, undefined, s);
  }
  assert.equal(runHead('?a=1&roll=scout').rollApp, '童軍', '和別的參數一起也認得');
});

test('頁首小程式的代號和網頁的分團代號一致', () => {
  for (const [slug, [sec]] of Object.entries(SLUGS)) assert.match(html, new RegExp(`${sec}: \\{ full: '[^']+', slug: '${slug}'`), sec);
});

test('start()：專用網址先記下要開點名（沒登入先登入），不拿掉 ?roll=；LINE 的 #roll= 連結優先', () => {
  const st = /async function start\(\) \{[\s\S]*?\n\}/.exec(html)[0];
  const i = st.indexOf('const rollApp = rollAppSec();');
  assert.ok(i > st.indexOf("const rm = /^#roll=(.+)$/.exec(h);"), '在 #roll= 之後');
  assert.match(st, /if \(rollApp && !rm\) \{\n\s+pendingRoll\.set\(',' \+ rollApp\);/);
  assert.match(st, /登入後會直接打開\$\{secFull\(rollApp\)\}的點名畫面/);
  // 之後照原本的流程：只有團長、服務員會進點名（state.me.role），分團由後端決定
  assert.match(st, /if \(state\.me\.role\) \{ state\.mode = 'admin'; state\.allMode = false; state\.admin = \{ tab: 'roll'/);
  assert.doesNotMatch(st.slice(i, i + 400), /history\.replaceState|location\.search\s*=/);
});

test('點名頁的「放到手機主畫面」說明：專用網址只帶分團代號；由 GAS、從主畫面打開或沒網路時不顯示', () => {
  const tip = /const rollTipHtml = \(sec\) => \{[\s\S]*?\n\};/.exec(html)[0];
  assert.match(tip, /if \(IN_GAS \|\| isStandalone\(\) \|\| !SEC_INFO\[sec\]\) return '';/);
  assert.match(tip, /href="\.\/\?roll=\$\{SEC_INFO\[sec\]\.slug\}"/);
  assert.match(tip, /加入主畫面/);
  assert.match(tip, /安裝應用程式/);
  assert.match(tip, /勾「記住我」/);
  assert.match(tip, /\$\{esc\(full\)\}/, '分團名稱經過 esc');
  assert.match(html, /\$\{off \? '' : rollTipHtml\(state\.section\)\}<\/section>/);
  assert.match(html, /const rollAppSec = \(\) => \(!IN_GAS && SECTIONS\.includes\(window\.__rollApp\) \? window\.__rollApp : ''\);/);
});

test('dist/Index.html 已重新建置', () => {
  const dist = read('dist/Index.html');
  assert.ok(dist.includes('const rollTipHtml = (sec) =>'), 'dist 要重新建置');
});

test('發佈流程會帶上新的 manifest（整個 web 資料夾）', () => {
  assert.match(read('.github/workflows/pages.yml'), /cp -r web _site\/web/);
});
