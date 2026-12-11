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
  assert.match(home, /\$\{signedIn\(\) \? '' : '<button type="button" id="homeSignup"[^>]*>註冊新帳號<\/button>'\}/, '已登入時不顯示註冊按鈕');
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
