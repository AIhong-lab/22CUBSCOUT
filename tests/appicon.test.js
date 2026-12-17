// 2026-12-18 手機 App 圖示換成團徽（SPEC 附錄第 123 點）：四張圖示尺寸對、不透明；Service Worker 版本加 1；官網頁尾有加入主畫面的入口
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

/** 讀 PNG 檔頭（IHDR）：寬、高、色彩型態（2＝RGB 不透明，6＝RGBA） */
function pngInfo(p) {
  const b = fs.readFileSync(path.join(ROOT, p));
  assert.equal(b.toString('latin1', 1, 4), 'PNG', p + ' 要是 PNG');
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), color: b[25] };
}

test('App 圖示四張：尺寸正確、不透明（iPhone 透明處會變黑）', () => {
  for (const [f, s] of [['icon-192.png', 192], ['icon-512.png', 512], ['maskable-512.png', 512], ['apple-touch-icon.png', 180]]) {
    const i = pngInfo('web/icons/' + f);
    assert.equal(i.w, s, f); assert.equal(i.h, s, f);
    assert.equal(i.color, 2, f + ' 要是不透明的 RGB');
  }
  const mf = JSON.parse(read('web/manifest.json'));
  assert.equal(mf.display, 'standalone');
  assert.equal(mf.short_name, '22團');
  for (const ic of mf.icons) assert.ok(fs.existsSync(path.join(ROOT, 'web', ic.src)), ic.src);
  assert.ok(fs.existsSync(path.join(ROOT, 'tools/appicon.py')), '圖示由 tools/appicon.py 產生');
});

test('換了圖示：Service Worker 版本加 1（舊快取的狼頭圖示才會清掉）', () => {
  assert.match(read('web/sw.js'), /^const VERSION = 'v4';/m);
});

test('加入主畫面說明：iPhone 新版的「⋯」、Android 的「安裝」、加好後的樣子', () => {
  const tip = /const homeTipHtml = [\s\S]*?<\/details>`\);/.exec(read('web/index.html'))[0];
  assert.match(tip, /新版 iOS 要先按網址列旁的「⋯」/);
  assert.match(tip, /「安裝應用程式」→「安裝」/);
  assert.match(tip, /團徽圖示，名稱是「22團」/);
  assert.equal(read('dist/Index.html').includes('團徽圖示，名稱是「22團」'), true, 'dist 要重新建置');
});

test('官網每頁頁尾：有到團部系統登入畫面加入主畫面的說明', () => {
  for (const p of ['site/index.html', 'site/join/index.html', 'site/progress/cub/index.html']) {
    const s = read(p);
    assert.match(s, /想像 App 一樣用手機打開：先到<a href="(\.\.\/)*web\/#login">團部系統的登入畫面<\/a>/, p);
  }
});
