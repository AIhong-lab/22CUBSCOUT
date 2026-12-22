// 2026-12-11 扮演訪客、新生家長測試後的小修正：①註冊步驟標題不再寫總步數（服務員只有 2 步、家長 3 步，原本第 1 步寫「1／3」對不起來）
// ②羅浮本人「18 歲以上」說清楚是成年規定、未滿 18 歲由家長註冊 ③「我有綁定碼」有說明 ④官網月曆點日期後，當天活動不在畫面裡就捲過去
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const web = fs.readFileSync(path.join(ROOT, 'web', 'index.html'), 'utf8');
const siteJs = fs.readFileSync(path.join(ROOT, 'site', 'assets', 'site.js'), 'utf8');
const build = fs.readFileSync(path.join(ROOT, 'tools', 'site-build.js'), 'utf8');

test('註冊步驟標題：寫「第 n 步」，不寫會對不起來的總步數', () => {
  assert.doesNotMatch(web, /註冊 \d／\d/, '不再出現「註冊 1／3」這種寫法');
  assert.doesNotMatch(web, /註冊 2／\$\{/, '服務員第 2 步不再算總步數');
  assert.match(web, /<h2>註冊第 1 步：你的身分<\/h2>/);
  assert.match(web, /<h2 id="su2h">註冊第 2 步：填寫資料（\$\{esc\(ctx\.identity\)\}）<\/h2>/);
  assert.match(web, /<h2>註冊第 1 步：輸入代碼<\/h2>/);
  assert.equal((web.match(/<h2>註冊第 3 步：個資說明（最後一步）<\/h2>/g) || []).length, 2);
});

test('羅浮本人：18 歲以上是成年規定，未滿 18 歲請家長註冊', () => {
  // 附錄第 132 點起，卡片說明照句子包成 .ph；拿掉標籤後字句不變
  assert.match(web.replace(/<\/?span class="ph">|<\/span>(?=<span class="ph">)/g, ''), /18 歲以上（成年）自己註冊、看自己的紀錄；未滿 18 歲請家長選「家長」幫你註冊/);
});

test('「我有綁定碼」：登入頁與輸入代碼頁都說明綁定碼是什麼；詞典「綁定」也提到', () => {
  assert.match(web, /<p class="muted small center" id="regHint">綁定碼是團長給的一組英文數字/);
  assert.match(web, /輸入綁定碼註冊，帳號會直接連上孩子，不用等審核。/);
  assert.match(build, /團長也可以先給家長一組「綁定碼」，在登入頁按「我有綁定碼」輸入，就直接綁定，不用等審核。/);
});

test('官網月曆：點日期後，當天活動不在畫面裡就捲到看得到', () => {
  const show = /const showDay = \(k\) => \{[\s\S]*?\n    \};/.exec(siteJs)[0];
  assert.match(show, /box\.getBoundingClientRect\(\)/);
  assert.match(show, /if \(r\.top < 0 \|\| r\.bottom > vh\)/);
  assert.match(show, /box\.scrollIntoView\(\{ block: 'nearest'/);
  assert.match(show, /prefers-reduced-motion: reduce/, '設定減少動態時不用平滑捲動');
});
