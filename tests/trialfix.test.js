// 上線前試用找到的問題（SPEC 附錄第 114 點）：批次核准、密碼訊息、臨時碼訊息、個資說明提醒、帳號問題聯絡方式、官網。測試資料一律虛構。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadGas } = require('./gas-mock.js');
const Logic = require('../gas/Logic.js');

const ROOT = path.join(__dirname, '..');

function world(opt) {
  const env = loadGas(opt); // 模擬時間 2026-11-14 10:00
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
  const made = env.ctx.ensureDefaultAdmin_();
  const O = env.api({ action: 'login', username: made.username, password: made.password }).token;
  call(L, 'squadSave', { type: 'add', name: '一小隊' });
  const v = opt && opt.keepPlaceholders ? '' : env.api({ action: 'consentText' }).version;
  const reg = (u, names) => env.api({ action: 'register', identity: '家長', childNames: names, childSections: names.map(() => '小狼'), username: u, password: u + 'pass12', nickname: u, consentVersion: v, agree: true });
  return { env, call, L, O, v, reg };
}

test('批次核准：服務員一律跳過；勾「同名只有一位就連結」時連到現有團員，先預覽不寫入', () => {
  const { env, call, L, reg } = world();
  const a = call(L, 'cubSave', { name: '測試小狼甲', squad: '一小隊', joinDate: '2025-01-01' });
  call(L, 'cubSave', { name: '測試小狼雙', squad: '一小隊', joinDate: '2025-01-01' });
  call(L, 'cubSave', { name: '測試小狼雙', squad: '', joinDate: '2025-02-01' }); // 兩位同名
  assert.equal(reg('mom01', ['測試小狼甲']).ok, true); // 只有一位同名 → 可以直接連結
  assert.equal(reg('mom02', ['測試小狼雙']).ok, true); // 兩位同名 → 跳過
  assert.equal(reg('mom03', ['測試小狼新']).ok, true); // 沒有同名 → 新增
  assert.equal(env.api({ action: 'register', identity: '服務員', staffSection: '小狼', username: 'helper9', password: 'helper9pass1', nickname: '測試服務員', agree: true }).ok, true);
  const ids = call(L, 'requestList').items.map((x) => x.requestId);
  assert.equal(ids.length, 4);
  const before = JSON.stringify([env.rows('小狼名單'), env.rows('綁定紀錄'), env.rows('註冊申請'), env.rows('管理員')]);
  const pv = call(L, 'requestApproveBatch', { requestIds: ids, linkSame: true, preview: true });
  assert.equal(pv.ok, true, JSON.stringify(pv));
  assert.equal(pv.preview, true);
  assert.deepEqual(pv.willLink.map((x) => [x.name, x.cubName, x.squad]), [['測試小狼甲', '測試小狼甲', '一小隊']]);
  assert.deepEqual(pv.willNew.map((x) => x.name), ['測試小狼新']);
  assert.deepEqual(pv.skipped.map((x) => x.name).sort(), ['測試小狼雙', '測試服務員']);
  assert.match(pv.skipped.find((x) => x.name === '測試服務員').reason, /服務員申請請個別核准/);
  assert.match(pv.skipped.find((x) => x.name === '測試小狼雙').reason, /2 位同名/);
  assert.ok(!JSON.stringify(pv).includes(a.cubId) && !('cubId' in pv.willLink[0]), '預覽不回傳團員ID');
  assert.equal(JSON.stringify([env.rows('小狼名單'), env.rows('綁定紀錄'), env.rows('註冊申請'), env.rows('管理員')]), before, '預覽不寫入');
  // 沒勾連結：同名的跳過
  const pv2 = call(L, 'requestApproveBatch', { requestIds: ids, preview: true });
  assert.equal(pv2.willLink.length, 0);
  assert.ok(pv2.skipped.some((x) => x.name === '測試小狼甲' && /同名/.test(x.reason)));
  // 真的核准：要連結的要帶 linkAck（預覽回傳的申請編號，附錄第 131 點；沒帶的情況在 tests/linkack.test.js）
  const r = call(L, 'requestApproveBatch', { requestIds: ids, linkSame: true, linkAck: pv.willLink.map((x) => x.requestId), joinDate: '2026-11-14' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual([r.approved, r.linked], [2, 1]);
  assert.equal(env.rows('小狼名單').filter((x) => x[1] === '測試小狼甲').length, 1, '沒有多出重複的團員');
  const P = env.api({ action: 'login', username: 'mom01', password: 'mom01pass12' }).token;
  assert.deepEqual(call(P, 'me').cubs.map((c) => c.cubId), [a.cubId], '家長連到原本那一位');
  assert.ok(!env.rows('管理員').some((x) => x[1] === '測試服務員'), '服務員沒有被批次核准');
  assert.deepEqual(call(L, 'requestList').items.map((x) => x.name).sort(), ['測試小狼雙', '測試服務員']);
});

test('密碼太短的訊息統一成「至少 8 個字」', () => {
  assert.equal(Logic.validatePassword('abc', 8, 'u').error, '密碼至少 8 個字');
  const { env } = world();
  const r = env.api({ action: 'register', identity: '服務員', staffSection: '小狼', username: 'helper8', password: 'short', nickname: '測試服務員', agree: true });
  assert.equal(r.ok, false);
  assert.doesNotMatch(r.message, /字元/);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8'), /至少 8 個字元/);
});

test('臨時碼訊息：告訴家長打開系統網址 → 按「登入」→「忘記密碼？」', () => {
  const { env, call, O, reg } = world();
  reg('mom01', ['測試小狼甲']);
  const list = call(O, 'accountList');
  assert.equal(list.ok, true, JSON.stringify(list));
  const id = list.accounts.find((x) => x.username === 'mom01').accountId;
  const t = call(O, 'accountTempCode', { accountId: id });
  assert.equal(t.ok, true, JSON.stringify(t));
  assert.ok(t.message.includes('請打開 ' + env.ctx.DEFAULT_WEB_URL + 'web/ →按「登入」→「忘記密碼？」'), t.message);
});

test('後台首頁：個資說明還有幾處【請填寫】', () => {
  const todo = world({ keepPlaceholders: true });
  const n = todo.call(todo.O, 'adminHome').alerts.consentTodo;
  assert.equal(todo.call(todo.L, 'adminHome').alerts.consentTodo, 0, '不能改個資說明的分團團長不顯示');
  const c = todo.env.api({ action: 'consentText' });
  const rc = todo.env.api({ action: 'consentText', audience: '羅浮本人' });
  assert.ok(n > 0);
  assert.equal(n, c.placeholders.length + rc.placeholders.length);
  const done = world();
  assert.equal(done.call(done.O, 'adminHome').alerts.consentTodo, 0);
});

test('官網設定：帳號問題的聯絡方式是獨立欄位、沒有建議文字', () => {
  assert.equal(Logic.defaultOfficial().text.accountHelp, '');
  assert.notEqual(Logic.defaultOfficial().info.contact.text, '');
  const { env, call, O } = world();
  const cur = call(O, 'officialGet').official;
  const sv = call(O, 'officialSave', { official: { ...cur, text: { ...cur.text, accountHelp: '請私訊 22 團 LINE 官方帳號' } } });
  assert.equal(sv.ok, true, JSON.stringify(sv));
  const pub = env.api({ action: 'siteInfo' }).official.text;
  assert.equal(pub.accountHelp, '請私訊 22 團 LINE 官方帳號');
  assert.equal(call(O, 'officialGet').official.info.contact.text, cur.info.contact.text, '官網的聯絡方式沒變');
  assert.equal(env.api({ action: 'siteInfo' }).official.info.contact, undefined, '聯絡方式預設不勾，不公開（附錄第 116 點）');
  assert.equal(Logic.normalizeOfficial({ text: { accountHelp: 'x'.repeat(301) } }, true).errors.length, 1);
});

test('官網：「關於我們」是團的介紹（附錄第 117 點）、加入我們有年齡對照、白話小詞典', () => {
  const read = (p) => fs.readFileSync(path.join(ROOT, 'site', p, 'index.html'), 'utf8');
  const about = read('about');
  assert.doesNotMatch(about, /http-equiv="refresh"/, 'about/ 是真的頁面，不再轉到 units/');
  assert.match(about, /id="aboutText"/);
  assert.match(about, /id="activityCard"/);
  const units = read('units');
  assert.doesNotMatch(units, /id="aboutText"/, '五個分團總覽不放團介紹');
  const join = read('join');
  assert.match(join, /id="ageGuide"/);
  assert.match(join, /孩子幾歲，該去哪個分團/);
  assert.match(join, /href="\.\.\/join\/glossary\/"/);
  const { AGE_GUIDE, GLOSSARY } = require('../tools/site-build.js');
  // 5～26 歲每一歲都有對應、沒有重複
  const ages = [];
  AGE_GUIDE.forEach(([a]) => { const m = /^(\d+)(?:～(\d+))? 歲$/.exec(a); for (let i = +m[1]; i <= +(m[2] || m[1]); i++) ages.push(i); });
  assert.deepEqual(ages, Array.from({ length: 22 }, (_, i) => i + 5));
  assert.match(join, /7 歲|5～7 歲/);
  assert.match(join, /8 歲<\/td><td>[^<]*<\/td><td><span class="agel"><a[^>]*>稚齡童軍<\/a><\/span><span class="agel"><span>或<\/span><a[^>]*>幼童軍<\/a><\/span>/);
  const g = read('join/glossary');
  ['團集會', '小隊', '闖關', '技能章', '綁定', '服務員'].forEach((w) => assert.ok(GLOSSARY.some(([t]) => t.includes(w)) && g.includes(w), w));
  assert.match(g, /http-equiv="Content-Security-Policy"/);
});
