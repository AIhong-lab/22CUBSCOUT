// 2026-12-11 全站檢查：①系統首頁「怎麼登入？」新家長可以直接按「註冊新帳號」；②官網進程頁句子裡的「團部系統」是一般連結，不是大按鈕
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const web = fs.readFileSync(path.join(ROOT, 'web', 'index.html'), 'utf8');

test('系統首頁「怎麼登入？」：分成三種情況，沒登入時有「註冊新帳號」按鈕直接進註冊', () => {
  const home = /\nfunction renderHome\(\) \{[\s\S]*?\n\}\n/.exec(web)[0];
  assert.match(home, /<section class="card" id="homeHow"><h2>怎麼登入？<\/h2>/);
  assert.match(home, /已經有帳號：/);
  assert.match(home, /孩子已經在團，還沒有帳號：<\/b>按下面「註冊新帳號」/);
  assert.match(home, /還沒入團：/);
  assert.match(home, /\$\{signedIn\(\) \? '' : '<button type="button" id="homeSignup" class="btn ghost"[^>]*>註冊新帳號<\/button>'\}/, '已登入時不顯示註冊按鈕');
  assert.match(home, /const su = \$\('#homeSignup'\); if \(su\) su\.onclick = \(\) => renderSignup1\(\);/);
  assert.doesNotMatch(home, /按「我已經有帳號，登入」，再按「註冊新帳號」/, '舊的繞路說明已拿掉');
});

test('官網進程頁：句子裡的「團部系統」是一般連結（不是 btn 大按鈕）', () => {
  for (const s of ['beaver', 'cub', 'scout', 'venture', 'rover']) {
    const h = fs.readFileSync(path.join(ROOT, 'site', 'progress', s, 'index.html'), 'utf8');
    assert.match(h, /家長登入<a href="\.\.\/\.\.\/web\/#login">團部系統<\/a>後，可以看自己孩子的進度。/, s);
    assert.doesNotMatch(h, /<a class="btn s" href="\.\.\/\.\.\/web\/#login">團部系統<\/a>/, s);
  }
});

test('系統首頁：沒登入時「怎麼登入？」緊接在兩顆大按鈕下面，登入後才放到最下面', () => {
  const home = /\nfunction renderHome\(\) \{[\s\S]*?\n\}\n/.exec(web)[0];
  assert.match(home, /我是新家長，先看看<\/button>\s*<\/div>\s*\$\{signedIn\(\) \? '' : howCard\}\s*<div class="chips" id="homeLinks">/);
  assert.match(home, /<section class="card" id="calCard" hidden><\/section>\s*\$\{signedIn\(\) \? howCard : ''\}/);
  assert.equal((home.match(/id="homeHow"/g) || []).length, 1, '說明卡只寫一次');
});

test('首頁兩顆大按鈕：窄於 720px 上下排，字不會斷在奇怪的地方', () => {
  assert.match(web, /@media \(min-width: 720px\) \{ \.quick\.big2 \{ grid-template-columns: repeat\(2, 1fr\); \} \}/);
  assert.doesNotMatch(web, /@media \(min-width: 560px\) \{ \.quick\.big2/);
});

test('全站配色檢查：首頁「註冊新帳號」用網站的按鈕樣式；稚齡分團顏色和官網一樣是深橘', () => {
  assert.match(web, /id="homeSignup" class="btn ghost"/);
  assert.match(web, /稚齡: '#b45309'/);
  assert.doesNotMatch(web, /#d97706/);
});

test('團徽：系統標題列與官網標題列都用去背的團徽（內嵌圖，不另外連檔案）', () => {
  assert.match(web, /header\.top h1::before \{ content: ''; [^}]*background: url\(data:image\/png;base64,[A-Za-z0-9+/=]+\) center \/ contain no-repeat; \}/);
  assert.doesNotMatch(web, /header\.top h1::before \{ content: '22'/);
  const css = fs.readFileSync(path.join(ROOT, 'site', 'assets', 'site.css'), 'utf8');
  assert.match(css, /\.brand b, html\[data-theme\] \.brand b \{[^}]*background: url\(data:image\/png;base64,[A-Za-z0-9+/=]+\) center \/ contain no-repeat; \}/);
  assert.ok(fs.existsSync(path.join(ROOT, 'site', 'assets', 'emblem.png')), '團徽原檔（含字）留在 site/assets');
});

test('分享預覽縮圖換成團徽：1200×630，官網每頁和系統頁都指向它', () => {
  const png = fs.readFileSync(path.join(__dirname, '..', 'site', 'assets', 'og-image.png'));
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
  const web = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');
  assert.ok(web.includes('assets/og-image.png'));
  assert.doesNotMatch(web, /og:image" content="[^"]*web\/icons\//);
  const { pages, render } = require('../tools/site-build.js');
  pages().forEach((p) => assert.ok(render(p).includes('<meta property="og:image:width" content="1200">'), p.dir));
});
