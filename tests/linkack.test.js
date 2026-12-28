// 批次核准的「同名直接連結」後端也擋（SPEC 附錄第 131 點，接附錄第 129 點）：
// 第 129 點只在畫面上擋（要勾「我認得上面每一位申請人」才能按核准）。這裡補後端：
// 要直接連結的申請，一定要帶 linkAck（團長在確認視窗看過、勾過的那幾筆申請編號）；沒帶、帶錯、帶別筆的，一律不連結、留著給團長個別處理。
// 所以沒更新的舊畫面、手機主畫面留著的舊版、或繞過畫面直接呼叫後端，都連不上。測試資料一律虛構。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadGas } = require('./gas-mock.js');

const ROOT = path.join(__dirname, '..');
const web = fs.readFileSync(path.join(ROOT, 'web', 'index.html'), 'utf8');

function world() {
  const env = loadGas(); // 模擬時間 2026-11-14 10:00
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
  call(L, 'squadSave', { type: 'add', name: '一小隊' });
  const v = env.api({ action: 'consentText' }).version;
  const reg = (u, names) => env.api({ action: 'register', identity: '家長', childNames: names, childSections: names.map(() => '小狼'), username: u, password: u + 'pass12', nickname: u, consentVersion: v, agree: true });
  // 一位現有團員「測試小狼甲」；三筆申請：同名（可以連結）、兩位同名（跳過）、沒有同名（新增）
  const a = call(L, 'cubSave', { name: '測試小狼甲', squad: '一小隊', joinDate: '2025-01-01' });
  call(L, 'cubSave', { name: '測試小狼雙', squad: '一小隊', joinDate: '2025-01-01' });
  call(L, 'cubSave', { name: '測試小狼雙', squad: '', joinDate: '2025-02-01' });
  assert.equal(reg('stranger1', ['測試小狼甲']).ok, true); // 只知道孩子全名的人
  assert.equal(reg('mom02', ['測試小狼雙']).ok, true);
  assert.equal(reg('mom03', ['測試小狼新']).ok, true);
  const items = call(L, 'requestList').items;
  const idOf = (name) => items.find((x) => x.name === name).requestId;
  const login = (u) => env.api({ action: 'login', username: u, password: u + 'pass12' }).token;
  const bound = (u) => (call(login(u), 'me').cubs || []).map((c) => c.cubId);
  return { env, call, L, reg, a, items, ids: items.map((x) => x.requestId), idOf, bound };
}

const NEED_ACK = /同名的申請要先在確認視窗勾選/;

test('繞過畫面直接呼叫後端：只帶 linkSame、沒帶 linkAck，同名的不連結，留著給團長個別處理', () => {
  const { env, call, L, ids, bound } = world();
  const r = call(L, 'requestApproveBatch', { requestIds: ids, linkSame: true, joinDate: '2026-11-14' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual([r.approved, r.linked], [1, 0], '只有沒同名的那一筆新增');
  const sk = r.skipped.find((x) => x.name === '測試小狼甲');
  assert.ok(sk, '同名那一筆列在沒核准的名單');
  assert.match(sk.reason, NEED_ACK);
  assert.match(sk.reason, /重新整理/, '告訴團長怎麼辦');
  assert.deepEqual(bound('stranger1'), [], '只知道姓名的人沒有連上孩子');
  assert.ok(call(L, 'requestList').items.some((x) => x.name === '測試小狼甲'), '申請還在待審核');
  assert.equal(env.rows('小狼名單').filter((x) => x[1] === '測試小狼甲').length, 1, '也沒有多新增一位同名團員');
});

test('linkAck 帶錯的都不算：true、字串、別筆申請的編號、不存在的編號、物件', () => {
  const bad = (w) => [true, 'all', '*', [], [w.idOf('測試小狼新')], [w.idOf('測試小狼雙')], ['R9999'], [null, '', 0], { [w.idOf('測試小狼甲')]: true }, [[w.idOf('測試小狼甲')]], [{ requestId: w.idOf('測試小狼甲') }]];
  for (let i = 0; i < bad(world()).length; i++) {
    const w = world();
    const linkAck = bad(w)[i];
    const r = w.call(w.L, 'requestApproveBatch', { requestIds: w.ids, linkSame: true, linkAck, joinDate: '2026-11-14' });
    assert.equal(r.ok, true, JSON.stringify(linkAck) + ' ' + JSON.stringify(r));
    assert.equal(r.linked, 0, 'linkAck=' + JSON.stringify(linkAck) + ' 不應該連結');
    assert.deepEqual(w.bound('stranger1'), [], 'linkAck=' + JSON.stringify(linkAck));
    assert.match(r.skipped.find((x) => x.name === '測試小狼甲').reason, NEED_ACK);
  }
});

test('帶對的 linkAck（那一筆申請的編號）才連結；結果和以前一樣', () => {
  const { env, call, L, ids, idOf, a, bound } = world();
  const r = call(L, 'requestApproveBatch', { requestIds: ids, linkSame: true, linkAck: [idOf('測試小狼甲')], joinDate: '2026-11-14' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual([r.approved, r.linked], [2, 1]);
  assert.deepEqual(bound('stranger1'), [a.cubId]);
  assert.equal(env.rows('小狼名單').filter((x) => x[1] === '測試小狼甲').length, 1, '沒有多出重複的團員');
  assert.deepEqual(r.skipped.map((x) => x.name), ['測試小狼雙'], '兩位同名的照舊跳過');
  assert.deepEqual(call(L, 'requestList').items.map((x) => x.name), ['測試小狼雙']);
});

test('linkAck 不能放寬別的規則：沒有 linkSame 不連結；兩位同名、服務員照舊跳過；新增的不受影響', () => {
  const w = world();
  // 帶了 linkAck 但沒有 linkSame：同名的照舊跳過（原因是原本那一句），不會因為有 linkAck 就連結
  const r = w.call(w.L, 'requestApproveBatch', { requestIds: w.ids, linkAck: w.ids, joinDate: '2026-11-14' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual([r.approved, r.linked], [1, 0]);
  assert.match(r.skipped.find((x) => x.name === '測試小狼甲').reason, /已經有同名的團員，請個別處理/);
  assert.deepEqual(w.bound('stranger1'), []);
  // 全部編號都放進 linkAck：兩位同名的還是跳過
  const w2 = world();
  const r2 = w2.call(w2.L, 'requestApproveBatch', { requestIds: w2.ids, linkSame: true, linkAck: w2.ids, joinDate: '2026-11-14' });
  assert.deepEqual([r2.approved, r2.linked], [2, 1]);
  assert.match(r2.skipped.find((x) => x.name === '測試小狼雙').reason, /2 位同名/);
  assert.deepEqual(w2.bound('mom02'), []);
});

test('確認之後才送進來的同名申請不會被順便連結（linkAck 只認團長看過的那幾筆）', () => {
  const { call, L, reg, idOf, a, bound } = world();
  const acked = [idOf('測試小狼甲')];
  // 團長看完確認視窗之後，又有一個人用同一個孩子的名字送申請
  assert.equal(reg('stranger2', ['測試小狼甲']).ok, true);
  const idsNow = call(L, 'requestList').items.map((x) => x.requestId);
  const r = call(L, 'requestApproveBatch', { requestIds: idsNow, linkSame: true, linkAck: acked, joinDate: '2026-11-14' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.linked, 1);
  assert.deepEqual(bound('stranger1'), [a.cubId], '團長確認過的那一筆有連結');
  assert.deepEqual(bound('stranger2'), [], '後來才送的那一筆沒有連結');
  assert.ok(r.skipped.some((x) => x.name === '測試小狼甲' && NEED_ACK.test(x.reason)));
});

test('預覽：要連結的每一筆帶申請編號（給畫面送回來當確認），仍然不回傳團員編號；預覽不寫入', () => {
  const { env, call, L, ids, idOf, a } = world();
  const before = JSON.stringify([env.rows('小狼名單'), env.rows('綁定紀錄'), env.rows('註冊申請')]);
  const pv = call(L, 'requestApproveBatch', { requestIds: ids, linkSame: true, preview: true });
  assert.equal(pv.ok, true, JSON.stringify(pv));
  assert.deepEqual(pv.willLink.map((x) => x.requestId), [idOf('測試小狼甲')]);
  assert.ok(!('cubId' in pv.willLink[0]) && !JSON.stringify(pv).includes(a.cubId), '預覽不回傳團員編號');
  assert.ok(pv.willNew.every((x) => !('requestId' in x)) && pv.skipped.every((x) => !('requestId' in x)), '只有要連結的帶申請編號');
  // 預覽時帶 linkAck 也不會寫入
  call(L, 'requestApproveBatch', { requestIds: ids, linkSame: true, linkAck: ids, preview: true });
  assert.equal(JSON.stringify([env.rows('小狼名單'), env.rows('綁定紀錄'), env.rows('註冊申請')]), before);
});

test('權限照舊：家長不能呼叫批次核准，帶了 linkAck 也一樣', () => {
  const { env, call, ids, idOf, bound } = world();
  const P = env.api({ action: 'login', username: 'stranger1', password: 'stranger1pass12' }).token;
  const r = call(P, 'requestApproveBatch', { requestIds: ids, linkSame: true, linkAck: [idOf('測試小狼甲')], joinDate: '2026-11-14' });
  assert.equal(r.code, 'FORBIDDEN');
  assert.deepEqual(bound('stranger1'), []);
});

test('畫面：勾了「我認得上面每一位申請人」才把預覽裡要連結的申請編號當 linkAck 送出；「只核准新增的」不送', () => {
  assert.match(web, /go\.onclick = \(\) => \{ if \(ack && !ack\.checked\) return; send\(go, ack \? Object\.assign\(\{\}, body, \{ linkAck: \(pv\.willLink \|\| \[\]\)\.map\(\(x\) => x\.requestId\)\.filter\(Boolean\) \}\) : body\); \};/);
  assert.match(web, /goNew\.onclick = \(\) => send\(goNew, Object\.assign\(\{\}, body, \{ linkSame: false \}\)\);/);
  assert.doesNotMatch(web, /linkAck: true/, '不送「全部都確認」這種旗標');
});

test('版本號：改了後端，gas 和網頁一起換新版本號', () => {
  const g = fs.readFileSync(path.join(ROOT, 'gas', 'Config.js'), 'utf8').match(/^var APP_VERSION = '([^']+)';/m)[1];
  assert.ok(g >= '2026-12-22a', '後端版本至少是 2026-12-22a（之後的版本照樣有 linkAck）');
  assert.equal(web.match(/^const APP_VERSION = '([^']+)';/m)[1], g);
});
