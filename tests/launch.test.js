// 上線準備（SPEC 附錄第 113 點）：家長註冊教學頁、A4 列印版與 QR Code、官網建議文字、集會名稱整理建議。測試資料一律虛構。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Logic = require('../gas/Logic.js');
const { pages, SITE_URL, qrProblem } = require('../tools/site-build.js');

const ROOT = path.join(__dirname, '..');
const WEB = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8');

test('註冊教學：網頁版與 A4 版都有，截圖都在、只用虛構資料；QR Code 是系統網址', () => {
  const reg = pages().filter((p) => p.id === 'register');
  assert.deepEqual(reg.map((p) => p.dir), ['join/register', 'join/register/print']);
  assert.ok(!Logic.OFFICIAL_PAGES.some((p) => p[0] === 'register'), '教學頁不受官網頁面開關影響，一定看得到');
  const html = fs.readFileSync(path.join(ROOT, 'site/join/register/index.html'), 'utf8');
  const imgs = [...html.matchAll(/src="img\/([^"]+)"/g)].map((m) => m[1]);
  assert.ok(imgs.length >= 8);
  imgs.forEach((f) => assert.ok(fs.existsSync(path.join(ROOT, 'site/join/register/img', f)), '截圖要存在：' + f));
  ['註冊新帳號', '等待團長審核', '綁定', '報名', '忘記密碼', 'web/#signup', 'join/register/print/'].forEach((t) => assert.ok(html.includes(t), '網頁版要有：' + t));
  assert.ok(!/style="|<script>/.test(html), '官網不能用內嵌 style 或 script');
  const a4 = fs.readFileSync(path.join(ROOT, 'site/join/register/print/index.html'), 'utf8');
  assert.ok(a4.includes('assets/qr-web.svg') && a4.includes(SITE_URL + 'web/') && a4.includes('data-print'));
  assert.equal(qrProblem(), '', 'QR Code 內容要是目前的系統網址');
  assert.match(fs.readFileSync(path.join(ROOT, 'site/assets/qr-web.svg'), 'utf8'), /<desc>https:\/\/[^<]+\/web\/<\/desc>/);
  // 截圖產生程式只用虛構的範例姓名
  const shots = fs.readFileSync(path.join(ROOT, 'tools/register-shots.js'), 'utf8');
  assert.match(shots, /const KID = '林小安'/);
  // 官網「加入我們」連到教學
  assert.ok(fs.readFileSync(path.join(ROOT, 'site/join/index.html'), 'utf8').includes('join/register/'));
});

test('官網建議文字：網頁裡的一份和後端預設一樣', () => {
  const m = /^const OFFICIAL_SUGGEST = (\{.*\});$/m.exec(WEB);
  assert.ok(m, '找不到 OFFICIAL_SUGGEST');
  assert.deepEqual(JSON.parse(m[1]), Logic.defaultOfficial().text);
});

test('集會名稱整理建議：開頭的「-」與迄日拿掉、迄日放進備註；正常的名稱不動', () => {
  const src = /^function meetingNameFix\(m\) \{[\s\S]*?^\}$/m.exec(WEB)[0];
  const fix = vm.runInNewContext('(' + src + ')');
  assert.deepEqual({ ...fix({ name: '-2026/12/06 樹屋親子露營', note: '' }) }, { name: '樹屋親子露營', note: '至 2026-12-06' });
  assert.deepEqual({ ...fix({ name: '～2027-1-3 冬令營', note: '帶睡袋' }) }, { name: '冬令營', note: '至 2027-01-03；帶睡袋' });
  assert.deepEqual({ ...fix({ name: '- ', note: '' }) }, { name: '團集會', note: '' });
  assert.equal(fix({ name: '團集會', note: '' }), null);
  assert.equal(fix({ name: '春季健行-大活動', note: '' }), null, '中間的「-」不算');
});
