// 實測回報的修正（SPEC 附錄第 102 點）：級別名稱不重複加「級」。測試資料一律虛構。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Logic = require('../gas/Logic.js');

test('級別顯示名稱：本來就有「級」的不再加一個「級」，不叫「級」的照原樣', () => {
  assert.equal(Logic.levelLabel('狼'), '狼級');
  assert.equal(Logic.levelLabel('地球'), '地球級');
  assert.equal(Logic.levelLabel('剛入團'), '剛入團');
  assert.equal(Logic.levelLabel('初級'), '初級');
  assert.equal(Logic.levelLabel('中級'), '中級');
  assert.equal(Logic.levelLabel('獅級'), '獅級');
  assert.equal(Logic.levelLabel('長城'), '長城');
  assert.equal(Logic.levelLabel('見習羅浮'), '見習羅浮');
});

test('後端不再自己接「級」字（一律用 Logic.levelLabel）', () => {
  ['AdminApi.js', 'ItemsAdmin.js', 'Notify.js', 'ParentLine.js'].forEach((f) => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'gas', f), 'utf8');
    assert.ok(!/\+ '級'/.test(src), f + ' 還有自己接「級」的寫法');
  });
});
