// 雕琢（SPEC 附錄第 86 點）：不退回家長回報、批次核准帳號申請、註冊先檢查帳號、小隊長點名、錯誤訊息用「團員」。測試資料一律虛構。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGas } = require('./gas-mock.js');

function world() {
  const env = loadGas(); // 模擬時間 2026-11-14 10:00
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
  const made = env.ctx.ensureDefaultAdmin_();
  const O = env.api({ action: 'login', username: made.username, password: made.password }).token;
  const inv = call(O, 'inviteCreate', { section: '童軍', role: '團長', title: '團長', name: '童軍團長' });
  const S = env.api({ action: 'register', code: inv.code, childName: '', username: 'scoutlead', password: 'scoutleadpass1', nickname: '童軍團長' }).token;
  call(L, 'squadSave', { type: 'add', name: '一小隊' });
  const v = env.api({ action: 'consentText' }).version;
  return { env, call, L, O, S, v };
}

test('家長回報不退回（童軍以鼓勵為主）：只能確認；還沒確認的留著', () => {
  const { env, call, L, v } = world();
  const k = call(L, 'cubSave', { name: '測試小狼甲', squad: '一小隊', joinDate: '2025-01-01' });
  const P = env.api({ action: 'register', code: k.code, childName: '測試小狼甲', username: 'mom01', password: 'mompass12', nickname: '媽媽', consentVersion: v }).token;
  const id = env.rows('項目總表').find((x) => x[2] === '剛入團' && !x[7])[0];
  call(P, 'itemReport', { cubId: k.cubId, itemIds: [id] });
  const r = call(L, 'reportReview', { entries: [{ cubId: k.cubId, itemId: id }], ok: false });
  assert.equal(r.code, 'BAD_INPUT');
  assert.match(r.message, /不退回/);
  assert.equal(env.rows('完成紀錄')[0][6], '待確認', '回報還在');
  assert.equal(call(L, 'reportReview', { entries: [{ cubId: k.cubId, itemId: id }] }).changed, 1);
});

test('帳號申請批次核准：同名的跳過留給個別處理；服務員要個別核准（附錄第 114 點）', () => {
  const { env, call, L, v } = world();
  call(L, 'cubSave', { name: '測試小狼甲', squad: '一小隊', joinDate: '2025-01-01' });
  const reg = (u, names) => env.api({ action: 'register', identity: '家長', childNames: names, childSections: names.map(() => '小狼'), username: u, password: u + 'pass12', nickname: u, consentVersion: v, agree: true });
  assert.equal(reg('mom01', ['測試小狼甲']).ok, true); // 已有同名團員 → 跳過
  assert.equal(reg('mom02', ['測試小狼乙', '測試小狼丙']).ok, true);
  assert.equal(reg('dad02', ['測試小狼乙']).ok, true); // 同一批裡同名 → 第二筆跳過
  assert.equal(env.api({ action: 'register', identity: '服務員', staffSection: '小狼', staffName: '測試服務員', username: 'helper9', password: 'helper9pass1', nickname: '測試服務員', agree: true }).ok, true);
  const items = call(L, 'requestList').items;
  assert.equal(items.length, 5);
  const P = env.api({ action: 'login', username: 'mom02', password: 'mom02pass12' }).token;
  assert.equal(call(P, 'requestApproveBatch', { requestIds: items.map((x) => x.requestId) }).code, 'FORBIDDEN');
  const r = call(L, 'requestApproveBatch', { requestIds: items.map((x) => x.requestId), joinDate: '2026-11-14' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.approved, 2, '乙、丙（服務員不在批次裡核准）');
  assert.deepEqual(r.skipped.map((x) => x.name).sort(), ['測試小狼乙', '測試小狼甲', '測試服務員']);
  assert.ok(r.skipped.filter((x) => x.name !== '測試服務員').every((x) => /同名/.test(x.reason)));
  assert.match(r.skipped.find((x) => x.name === '測試服務員').reason, /服務員申請請個別核准/);
  assert.deepEqual(env.rows('小狼名單').map((x) => [x[1], x[3], x[7], x[11]]).slice(1), [['測試小狼乙', '2026-11-14', '在團', '小狼'], ['測試小狼丙', '2026-11-14', '在團', '小狼']]);
  assert.equal(call(P, 'me').cubs.length, 2, '家長馬上看得到兩個孩子');
  assert.equal(call(L, 'requestList').items.length, 3, '跳過的還在待審核（含服務員）');
  assert.ok(!env.rows('管理員').some((x) => x[1] === '測試服務員'), '服務員沒有被批次核准');
});

test('註冊前先檢查帳號能不能用', () => {
  const { env } = world();
  const chk = (username) => env.api({ action: 'usernameCheck', username });
  assert.deepEqual([chk('newuser1').available, chk('leader01').available, chk('ADMIN').available], [true, false, false]);
  assert.match(chk('leader01').message, /已經有人使用/);
  assert.equal(chk('a b').available, false);
  assert.match(chk('a b').message, /4～20/);
});

test('小隊長用本人帳號幫自己的小隊點名：只能點今天、只能點自己小隊', () => {
  const { env, call, O, S, v } = world();
  call(S, 'squadSave', { type: 'add', name: '老鷹小隊' });
  call(S, 'squadSave', { type: 'add', name: '獵豹小隊' });
  const a = call(S, 'cubSave', { name: '測試童軍甲', squad: '老鷹小隊', joinDate: '2025-01-01' });
  const b = call(S, 'cubSave', { name: '測試童軍乙', squad: '老鷹小隊', joinDate: '2025-01-01' });
  const c = call(S, 'cubSave', { name: '測試童軍丙', squad: '獵豹小隊', joinDate: '2025-01-01' });
  const P = env.api({ action: 'register', code: a.code, childName: '測試童軍甲', username: 'mom01', password: 'mompass12', nickname: '媽媽', consentVersion: v }).token;
  const K = env.api({ action: 'login', username: call(P, 'parentCreateScoutAccount', { cubId: a.cubId, username: 'kid_scout', password: 'kidpass12' }).username, password: 'kidpass12' }).token;
  call(S, 'meetingSave', { lines: '2026-11-14 團集會\n2026-11-28 團集會' });
  // 還不是小隊長：不能點
  assert.equal(call(K, 'cubDetail', { cubId: a.cubId }).canSquadRoll, false);
  assert.equal(call(K, 'squadRoll', { cubId: a.cubId }).code, 'FORBIDDEN');
  env.sheet('小狼名單').data.find((x) => x[0] === a.cubId)[10] = '小隊長';
  env.ctx.clearAllCaches_();
  assert.equal(call(K, 'cubDetail', { cubId: a.cubId }).canSquadRoll, true);
  assert.equal(call(P, 'cubDetail', { cubId: a.cubId }).canSquadRoll, false, '家長的帳號不行，要小隊長本人');
  assert.equal(call(P, 'squadRoll', { cubId: a.cubId }).code, 'FORBIDDEN');
  const sheet = call(K, 'squadRoll', { cubId: a.cubId });
  assert.equal(sheet.ok, true, JSON.stringify(sheet));
  assert.deepEqual([sheet.meeting.date, sheet.squad], ['2026-11-14', '老鷹小隊']);
  assert.deepEqual(sheet.members.map((m) => m.name).sort(), ['測試童軍乙', '測試童軍甲']);
  // 存：別小隊的人會被忽略
  const r = call(K, 'squadRoll', { cubId: a.cubId, marks: { [a.cubId]: '出席', [b.cubId]: '遲到', [c.cubId]: '出席' } });
  assert.equal(r.changed, 2);
  assert.deepEqual(env.rows('出席紀錄').map((x) => [x[1], x[2]]).sort(), [[a.cubId, '出席'], [b.cubId, '遲到']].sort());
  assert.equal(call(K, 'squadRoll', { cubId: a.cubId, marks: { [a.cubId]: '亂填' } }).code, 'BAD_INPUT');
  assert.ok(env.rows('操作日誌').some((x) => x[2] === '小隊長點名'));
  // 關掉設定就不能用
  assert.equal(call(O, 'settingsSave', { changes: { 開放小隊長點名: '否' } }).ok, true);
  assert.equal(call(K, 'squadRoll', { cubId: a.cubId }).code, 'FORBIDDEN');
  assert.equal(call(K, 'cubDetail', { cubId: a.cubId }).canSquadRoll, false);
});

test('錯誤訊息用「團員」，不寫「小狼」', () => {
  const { call, L, S } = world();
  const k = call(S, 'cubSave', { name: '測試童軍甲', joinDate: '2025-01-01' });
  assert.equal(call(S, 'cubJoin', { cubId: k.cubId }).message, '這位團員不是體驗者。');
  assert.match(call(L, 'signoff', { cubIds: [], itemIds: [], date: '2026-11-14' }).message, /團員/);
});
