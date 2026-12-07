// 22 團介紹的預設內容、「關於我們」、下載專區要登入（SPEC 附錄第 110 點）。測試資料一律虛構。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadGas } = require('./gas-mock.js');
const Logic = require('../gas/Logic.js');

function world() {
  const env = loadGas();
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
  const made = env.ctx.ensureDefaultAdmin_();
  const O = env.api({ action: 'login', username: made.username, password: made.password }).token;
  const v = env.api({ action: 'consentText' }).version;
  call(L, 'squadSave', { type: 'add', name: '一小隊' });
  return { env, call, L, O, v };
}

test('認識 22 團：預設是整理好的團介紹；試算表裡還是舊範本時也用預設；團長改過就用團長的', () => {
  const { env, call, O } = world();
  const about = () => env.api({ action: 'siteInfo' }).about;
  assert.match(about(), /民國 53 年/);
  assert.match(about(), /崇善童軍文教基金會/);
  assert.ok(!/【(這是範本|請填寫)/.test(about()), '沒有範本標記，官網會直接顯示');
  // 舊系統存在試算表裡的範本
  call(O, 'siteContentSave', { about: '【這是範本，請團長到後台改成實際內容】\n幼童軍是什麼？', activity: '', fb: '' });
  assert.match(about(), /民國 53 年/, '舊範本不顯示');
  call(O, 'siteContentSave', { about: '團長自己寫的介紹', activity: '', fb: '' });
  assert.equal(about(), '團長自己寫的介紹');
});

test('官網文字有預設內容；沒給的沿用預設、給空字串才清空', () => {
  const d = Logic.defaultOfficial();
  assert.match(d.text.tagline, /\S/);
  // 聯絡方式搬到官網資訊四欄（附錄第 115 點）
  assert.match(d.info.contact.text, /崇善童軍北市22團/);
  assert.equal(d.info.contact.show, false, '預設不顯示，團長自己勾（附錄第 116 點）');
  Object.keys(Logic.OFFICIAL_TEXT).forEach((k) => assert.ok(d.text[k].length <= Logic.OFFICIAL_TEXT[k], k));
  assert.deepEqual(Logic.normalizeOfficial({ text: { tagline: '自己的標語' } }).info.contact, d.info.contact);
  assert.deepEqual(Logic.normalizeOfficial({ info: { contact: { text: '', show: true } } }).info.contact, { text: '', show: false }, '空白就不顯示');
});

test('下載專區：公開資料不帶檔案；要登入，而且是團長、服務員或在團孩子的家長才拿得到', () => {
  const { env, call, L, O, v } = world();
  const next = Logic.defaultOfficial();
  next.downloads = [{ title: '入團報名表', note: '印出來填', url: 'https://drive.google.com/file/d/example/view' }];
  assert.equal(call(O, 'officialSave', { official: next }).ok, true);
  assert.ok(!('downloads' in env.api({ action: 'siteInfo' }).official));
  assert.equal(env.api({ action: 'downloadList' }).code, 'SESSION_EXPIRED', '沒登入拿不到');
  assert.deepEqual(call(L, 'downloadList').items, [{ title: '入團報名表', note: '印出來填', url: 'https://drive.google.com/file/d/example/view' }]);
  // 在團孩子的家長
  const k = call(L, 'cubSave', { name: '測試小狼甲', squad: '一小隊', joinDate: '2025-01-01' });
  const P = env.api({ action: 'register', code: k.code, childName: '測試小狼甲', username: 'mom01', password: 'mom01pass12', nickname: '甲媽媽', consentVersion: v }).token;
  assert.equal(call(P, 'downloadList').items.length, 1);
  // 審核中的人（沒有綁定任何孩子）
  const Q = env.api({ action: 'register', identity: '家長', childNames: ['測試小狼乙'], childSections: ['小狼'], username: 'newmom', password: 'newmompass1', nickname: '新家長', consentVersion: v }).token;
  const q = call(Q, 'downloadList');
  assert.equal(q.eligible, false);
  assert.deepEqual(q.items, []);
  assert.match(q.notice, /團員/);
});

test('官網：導覽列的「分團介紹」改成「關於我們」（團介紹＋五個分團）；下載專區頁只叫人登入', () => {
  const { pages, render } = require('../tools/site-build.js');
  const units = pages().find((p) => p.id === 'units' && !p.unit);
  const h = render(units);
  assert.match(h, /<h1>關於我們<\/h1>/);
  assert.match(h, /id="aboutText"/);
  assert.ok(!/>分團介紹</.test(h), '導覽列沒有「分團介紹」');
  assert.ok(!/>關於 22 團<\/a>/.test(h), '導覽列只有一個「關於我們」');
  const dl = render(pages().find((p) => p.id === 'downloads'));
  assert.match(dl, /web\/#downloads/);
  assert.ok(!/downloadList/.test(dl));
  const js = fs.readFileSync(path.join(__dirname, '..', 'site', 'assets', 'site.js'), 'utf8');
  assert.ok(!/downloads/.test(js), '官網程式不讀下載專區的檔案');
});
