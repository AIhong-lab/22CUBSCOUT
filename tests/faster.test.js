// 打開網站更快（SPEC 附錄第 97 點）的後端檢查：首頁一包的內容只有公開資料、章圖多時也能快取。測試資料一律虛構。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGas } = require('./gas-mock.js');

function setup() {
  const env = loadGas();
  const r = env.ctx.setupCore_();
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '團長' }).token;
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const badges = [...new Set(env.rows('項目總表').filter((x) => x[1] === '技能章' && !x[7]).map((x) => x[2]))];
  const big = (i) => 'data:image/png;base64,' + String.fromCharCode(65 + i).repeat(44000 - 22);
  return { env, L, call, badges, big };
}

test('首頁一包（siteInfo＋bundle）：內容和分開呼叫的公開 API 一樣，不多給任何欄位', () => {
  const { env, L, call } = setup();
  call(L, 'noticeSave', { title: '公告甲', content: '集合時間改了', target: '全團' });
  call(L, 'meetingSave', { lines: '2026-12-20 團集會' });
  const plain = env.api({ action: 'siteInfo' });
  const b = env.api({ action: 'siteInfo', bundle: true });
  assert.deepEqual(Object.keys(b).sort(), Object.keys(plain).concat(['notices', 'images']).sort(), '只多公告與章圖');
  assert.deepEqual(b.notices, env.api({ action: 'notices' }).notices, '公告和公開的公佈欄一樣（沒有發布人、帳號ID）');
  assert.deepEqual(b.images, env.api({ action: 'unitImages' }).images);
  assert.doesNotMatch(JSON.stringify(b), /團長|leader01|passwordHash|lineUserId/, '沒有發布人或帳號資料');
  // 登入憑證不影響內容（不會因為帶了 token 就多給）
  const withTok = env.api({ action: 'siteInfo', bundle: true, token: L });
  assert.deepEqual(withTok, b);
});

test('章圖很多（超過 100KB）時也能快取：切段存進 CacheService；太大就不放進首頁那一包', () => {
  const { env, L, call, badges, big } = setup();
  for (let i = 0; i < 4; i++) assert.equal(call(L, 'unitImageSave', { category: '技能章', unit: badges[i], image: big(i) }).ok, true);
  const first = env.api({ action: 'unitImages' }).images;
  assert.equal(Object.keys(first).length, 4);
  const cache = env.ctx.CacheService.getScriptCache();
  assert.match(String(cache.get('PUB_IMAGES')), /^#\d+$/, '切段存');
  // 直接改試算表（不經過後台）：5 分鐘內仍回快取的內容，代表真的有快取
  env.sheet('章圖').data.splice(1);
  env.ctx.invalidate_('章圖'); // 試算表層的暫存也清掉（真實環境由 onEdit 清），只剩公開快取
  assert.equal(Object.keys(env.api({ action: 'unitImages' }).images).length, 4, '第二次從快取拿');
  // 後台任何動作會清掉公開快取
  call(L, 'noticeSave', { title: '公告乙', content: '', target: '全團' });
  assert.equal(Object.keys(env.api({ action: 'unitImages' }).images).length, 0);
  // 超過約 25 萬字：首頁一包給 null，網頁再單獨要
  for (let i = 0; i < 6; i++) call(L, 'unitImageSave', { category: '技能章', unit: badges[i], image: big(i) });
  const b = env.api({ action: 'siteInfo', bundle: true });
  assert.equal(b.images, null);
  assert.equal(Object.keys(env.api({ action: 'unitImages' }).images).length, 6);
});

test('GitHub Pages 只發佈網站需要的檔案（不能公開 docs/、gas/、CLAUDE.md）', () => {
  const fs = require('node:fs');
  const wf = fs.readFileSync(require('node:path').join(__dirname, '..', '.github/workflows/pages.yml'), 'utf8');
  const cps = wf.split('\n').map((x) => x.trim()).filter((x) => /^cp /.test(x));
  assert.deepEqual(cps, ['cp -r web _site/web', 'cp index.html _site/index.html', 'cp docs/line-richmenu.jpg _site/docs/line-richmenu.jpg']);
  assert.match(wf, /path: _site\b/);
  assert.doesNotMatch(wf, /cp -r \.|cp -r docs|cp -r gas|CLAUDE\.md/);
});
