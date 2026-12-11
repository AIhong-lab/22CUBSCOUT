// 2026-12-11 扮演團長走一遍後台後的小修正：①首頁個資說明只提醒一次、路徑寫對 ②權限設定說明框不再多空行、不整段粗體
// ③小隊篩選「全團」改寫「全部小隊」④「小隊設定」改成實際分頁名稱 ⑤羅浮版個資警告寫羅浮本人 ⑥移交中心不寫附錄編號
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const web = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');

test('首頁系統提示：個資說明只提醒一次，路徑寫存在的頁面', () => {
  assert.doesNotMatch(web, /團務設定 → 系統與網站/, '沒有這個頁面');
  assert.match(web, /const setPath = isTopAdmin\(\) \? '切到「全團」→「團務與系統 → 一般設定」' : '到「團務設定 → 一般設定」';/);
  assert.match(web, /filter\(\(x\) => !\(al\.consentTodo > 0 && \/\^個資告知內容\/\.test\(x\)\)\)/, '個資說明已提醒過就不再列一次');
});

test('權限設定說明框：一行寫完（msg 會保留換行），不整段粗體', () => {
  const m = web.match(/<div class="msg info" id="roleNote"[^>]*>([\s\S]*?)<\/div>/);
  assert.ok(m, '找得到說明框');
  assert.doesNotMatch(m[1], /\n/, '內容裡沒有換行與縮排');
  assert.match(m[0], /font-weight:400/);
  assert.doesNotMatch(web, /角色階層說明|六大分類/);
});

test('小隊篩選第一顆寫「全部小隊」，值仍是「全團」', () => {
  assert.match(web, /data-s="\$\{esc\(s\)\}">\$\{esc\(s === '全團' \? '全部小隊' : s\)\}<\/button>/);
});

test('小隊、羅浮版個資、移交中心的文字', () => {
  assert.doesNotMatch(web, /請到「小隊設定」|先在「小隊設定」建立/);
  assert.match(web, /小隊名稱請到「團員管理 → 小隊」/);
  assert.match(web, /填完以前羅浮本人不能同意、不能註冊/);
  assert.doesNotMatch(web, /試算表選單「最高管理員」（附錄第 79 點）/);
});
