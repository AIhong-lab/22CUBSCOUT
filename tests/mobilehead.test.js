// 2026-12-11 團長說手機版標題列有點擠：官網 520px 以下「選單」改成三條線圖示，按鈕字縮一點
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const css = fs.readFileSync(path.join(__dirname, '..', 'site', 'assets', 'site.css'), 'utf8');
const home = fs.readFileSync(path.join(__dirname, '..', 'site', 'index.html'), 'utf8');

test('官網手機標題列：520px 以下選單是圖示按鈕，至少 44px 寬', () => {
  const m = css.match(/手機版標題列有點擠[\s\S]*?@media \(max-width: 520px\) \{([\s\S]*?)\n\}/);
  assert.ok(m, '有 520px 的規則');
  assert.match(m[1], /\.bar \.menu \{[^}]*width: 44px;[^}]*font-size: 0;/);
  assert.match(m[1], /\.bar \.menu::before \{[^}]*linear-gradient/);
  assert.match(m[1], /\.bar \.login \{[^}]*font-size: 16px;/);
});

test('選單按鈕的字還在，報讀軟體讀得到「選單」', () => {
  assert.match(home, /<button class="menu" type="button" aria-expanded="false" aria-controls="nav">選單<\/button>/);
});

test('標題列三樣東西：團名、選單、登入；「加入我們」只留在選單和大圖區（2026-12-21 設計審查）', () => {
  for (const s of ['class="brand"', 'class="menu"', 'id="loginBtn"']) assert.ok(home.includes(s), s);
  assert.ok(!home.includes('class="head-join"'), '標題列沒有另外的「加入我們」按鈕');
  assert.ok(!css.includes('.head-join'), '樣式也拿掉');
});
