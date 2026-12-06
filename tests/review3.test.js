// 外部審查的三項修正（SPEC 附錄第 111 點）：adminAdd 套用候選篩選、繳費方式只給可報名的帳號、審核中服務員的說明文字。測試資料一律虛構。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadGas } = require('./gas-mock.js');

function world() {
  const env = loadGas();
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
  const made = env.ctx.ensureDefaultAdmin_();
  const O = env.api({ action: 'login', username: made.username, password: made.password }).token;
  const inv = call(O, 'inviteCreate', { section: '童軍', role: '團長', title: '團長', name: '童軍團長' });
  const S = env.api({ action: 'register', code: inv.code, childName: '', username: 'scoutlead', password: 'scoutpass1', nickname: '童軍團長' }).token;
  const v = env.api({ action: 'consentText' }).version;
  call(L, 'squadSave', { type: 'add', name: '一小隊' });
  const idOf = (u) => env.rows('帳號').find((x) => x[1] === u)[0];
  return { env, call, L, O, S, v, idOf };
}

test('adminAdd：直接帶帳號ID 也要通過和候選清單同一套篩選', () => {
  const { env, call, L, O, S, v, idOf } = world();
  // 童軍的家長（不在小狼）
  const scout = call(S, 'cubSave', { name: '測試童軍甲', joinDate: '2025-01-01' });
  env.api({ action: 'register', code: scout.code, childName: '測試童軍甲', username: 'scoutmom', password: 'scoutmompass1', nickname: '童軍媽媽', consentVersion: v });
  // 審核中的帳號（沒有任何綁定）
  env.api({ action: 'register', identity: '服務員', staffSection: '小狼', username: 'pending01', password: 'pendingpass1', nickname: '審核中的人', consentVersion: v });
  // 小狼家長（自己分團）
  const wolf = call(L, 'cubSave', { name: '測試小狼甲', squad: '一小隊', joinDate: '2025-01-01' });
  env.api({ action: 'register', code: wolf.code, childName: '測試小狼甲', username: 'wolfmom', password: 'wolfmompass1', nickname: '小狼媽媽', consentVersion: v });
  const before = env.rows('管理員').length;

  const other = call(L, 'adminAdd', { accountId: idOf('scoutmom'), role: '服務員', name: '童軍媽媽' });
  assert.equal(other.code, 'FORBIDDEN', '其他分團的家長不能用帳號ID 直接加');
  assert.match(other.message, /分團/);
  const pend = call(L, 'adminAdd', { accountId: idOf('pending01'), role: '服務員', name: '審核中的人' });
  assert.equal(pend.code, 'FORBIDDEN', '審核中的帳號不能用帳號ID 直接加');
  assert.match(pend.message, /審核/);
  assert.equal(env.rows('管理員').length, before, '被拒絕時不寫入');

  // 符合篩選的照常可以：自己分團的家長、其他分團的團長（兼任）
  assert.ok(!call(L, 'adminAdd', { accountId: idOf('wolfmom'), role: '服務員', name: '小狼媽媽' }).code);
  assert.ok(!call(L, 'adminAdd', { accountId: idOf('scoutlead'), role: '服務員', name: '童軍團長' }).code);
  // 最高管理員照舊看得到全部（和 adminCandidates 一致）
  assert.ok(!call(O, 'adminAdd', { accountId: idOf('pending01'), role: '服務員', name: '審核中的人' }).code);
});

test('eventList：繳費方式只給可以報名的帳號；審核中的帳號、訪客都拿不到', () => {
  const { env, call, L, v } = world();
  const ev = call(L, 'eventSave', { title: '冬季露營', desc: '兩天一夜', date: '2026-12-20', regStart: '2026-11-01T00:00', regEnd: '2026-12-10T23:59', fee: 500, questions: [], payInfo: '集會時交給團長' });
  assert.ok(ev.id);
  const k = call(L, 'cubSave', { name: '測試小狼乙', squad: '一小隊', joinDate: '2025-01-01' });
  const P = env.api({ action: 'register', code: k.code, childName: '測試小狼乙', username: 'mom02', password: 'mom02pass12', nickname: '乙媽媽', consentVersion: v }).token;
  assert.equal(call(P, 'eventList').events.find((e) => e.id === ev.id).payInfo, '集會時交給團長', '已通過審核的家長看得到');
  const Q = env.api({ action: 'register', identity: '家長', childNames: ['測試小狼丙'], childSections: ['小狼'], username: 'newmom', password: 'newmompass1', nickname: '新家長', consentVersion: v }).token;
  const q = call(Q, 'eventList');
  assert.equal(q.eligible, false);
  q.events.forEach((e) => assert.ok(!('payInfo' in e), '審核中的帳號不帶繳費方式'));
  const pub = env.api({ action: 'siteInfo' }).events.find((e) => e.id === ev.id);
  assert.ok(pub && !('payInfo' in pub), '訪客（公開資料）不帶');
});

test('我的頁：「解除綁定」的說明只在畫面上真的有那個按鈕時出現', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');
  const m = /function unbindHint\(me, staffApplicant\) \{[\s\S]*?\n\}/.exec(html);
  assert.ok(m, '有 unbindHint');
  const unbindHint = new Function('return ' + m[0])();
  assert.ok(!/解除綁定/.test(unbindHint({ cubs: [], requests: [{ type: '服務員', status: '待審核' }] }, true)), '審核中的服務員');
  assert.match(unbindHint({ cubs: [], requests: [{ type: '服務員', status: '待審核' }] }, true), /撤回/);
  assert.ok(!/解除綁定/.test(unbindHint({ cubs: [], requests: [{ type: '孩子', status: '待審核' }] }, false)), '還沒有孩子的家長');
  assert.match(unbindHint({ cubs: [{ relation: '家長' }] }, false), /解除綁定/, '有孩子的家長');
  assert.ok(!/解除綁定/.test(unbindHint({ cubs: [{ relation: '本人' }] }, false)), '只有本人綁定（沒有按鈕）');
});
