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
  assert.match(css, /\.unit p, \.wcard p, #ageGuide td, \.links a small \{ text-wrap: balance; \}/, '卡片與表格裡的短說明：兩行長度拉平');
  assert.match(css, /\.hero h1 \{ text-wrap: balance; \}/, '原本的大標題設定還在');
  const webCss = /<style>([\s\S]*?)<\/style>/.exec(web)[1];
  assert.match(webCss, /\n  p, li, dd \{ text-wrap: pretty; \}/, '系統：登入頁最下面的說明等內文');
});
