// 匯入與匯出（SPEC 附錄第 85 點）：舊的頒章紀錄、舊的出席紀錄、活動、單一團員的完整紀錄。測試資料一律虛構。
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
  const help = call(O, 'inviteCreate', { section: '小狼', role: '服務員', name: '小狼服務員' });
  const A = env.api({ action: 'register', code: help.code, childName: '', username: 'helper01', password: 'helperpass1', nickname: '小狼服務員' }).token;
  call(L, 'squadSave', { type: 'add', name: '一小隊' });
  const add = (name) => call(L, 'cubSave', { name, squad: '一小隊', joinDate: '2025-01-01' }).cubId;
  return { env, call, L, A, a: add('測試小狼甲'), b: add('測試小狼乙') };
}

test('匯入舊的頒章紀錄：全部檢查通過才寫入；較低級別一併補上；已有的略過；可以先試跑', () => {
  const { env, call, L, A, a, b } = world();
  const rows = [
    { name: '測試小狼甲', unit: '狼級', date: '2026/3/1' },
    { name: '測試小狼甲', unit: '羚羊', date: '2025-09-01' },
    { name: '測試小狼乙', unit: '嚮導', date: '2026-05-05' },
  ];
  assert.equal(call(A, 'awardImport', { rows }).code, 'FORBIDDEN', '服務員不能匯入');
  // 有錯就整批不寫，並指出哪一列
  const bad = call(L, 'awardImport', { rows: rows.concat([{ name: '不存在的人', unit: '狼', date: '2026-01-01' }, { name: '測試小狼乙', unit: '火星', date: '2026-01-01' }, { name: '測試小狼乙', unit: '鹿', date: '2030-01-01' }]) });
  assert.match(bad.message, /第 4 列：名單裡找不到「不存在的人」[\s\S]*第 5 列：找不到級別或章「火星」[\s\S]*第 6 列：頒發日期不可以是未來/);
  assert.equal(env.rows('頒章紀錄').length, 0);
  // 試跑：不寫入
  const dry = call(L, 'awardImport', { rows, dryRun: true });
  assert.deepEqual([dry.awards, dry.dryRun], [4, true], JSON.stringify(dry));
  assert.equal(env.rows('頒章紀錄').length, 0);
  const r = call(L, 'awardImport', { rows });
  assert.equal(r.awards, 4, '甲：剛入團（自動補）、羚羊、狼；乙：嚮導');
  const aw = env.rows('頒章紀錄').map((x) => [x[0], x[1], x[2]]);
  assert.deepEqual(aw.filter((x) => x[0] === a).sort((p, q) => (p[2] < q[2] ? -1 : 1)), [[a, '剛入團', '2025-09-01'], [a, '羚羊', '2025-09-01'], [a, '狼', '2026-03-01']], '羚羊用自己的日期，剛入團用羚羊的日期');
  assert.deepEqual(aw.filter((x) => x[0] === b), [[b, '嚮導', '2026-05-05']]);
  assert.equal(env.rows('小狼名單').find((x) => x[0] === a)[4], '狼', '目前級別跟著更新');
  const d = call(L, 'cubAdminDetail', { cubId: a });
  assert.ok(d.units.filter((u) => ['剛入團', '羚羊', '狼'].includes(u.unit)).every((u) => u.status === '已頒發'));
  // 再匯入一次：全部略過，不重複寫
  const again = call(L, 'awardImport', { rows });
  assert.deepEqual([again.awards, again.skipped.length], [0, 3]);
  assert.equal(env.rows('頒章紀錄').length, 4);
  assert.ok(env.rows('操作日誌').some((x) => x[2] === '匯入頒章紀錄'));
  assert.equal(env.sent.length, 0, '匯入不發通知');
});

test('匯入舊的出席紀錄：沒有集會就新增；已有點名的不覆蓋；入團前的不寫', () => {
  const { env, call, L, A, a, b } = world();
  call(L, 'meetingSave', { lines: '2026-10-11 團集會' });
  const mid = env.rows('集會行事曆')[0][0];
  call(L, 'attendanceSave', { meetingId: mid, marks: { [a]: '請假' } });
  const data = { dates: ['2026-10-11', '2026/10/25', '2024-12-01'], rows: [{ name: '測試小狼甲', marks: ['出席', '遲到', '出席'] }, { name: '測試小狼乙', marks: ['出席', '', ''] }] };
  assert.equal(call(A, 'attendanceImport', data).code, 'FORBIDDEN');
  assert.match(call(L, 'attendanceImport', { dates: ['2026-10-11'], rows: [{ name: '測試小狼甲', marks: ['有來'] }] }).message, /「有來」看不懂/);
  assert.match(call(L, 'attendanceImport', { dates: ['2030-01-01'], rows: [{ name: '測試小狼甲', marks: ['出席'] }] }).message, /未來的日期/);
  const dry = call(L, 'attendanceImport', { ...data, dryRun: true });
  assert.deepEqual([dry.added, dry.newMeetings, dry.skipped], [2, 2, 2], JSON.stringify(dry));
  assert.equal(env.rows('集會行事曆').length, 1);
  const r = call(L, 'attendanceImport', data);
  assert.deepEqual([r.added, r.newMeetings, r.skipped], [2, 2, 2], '甲 10/11 已請假不覆蓋、2024-12-01 在入團前不寫');
  assert.equal(env.rows('集會行事曆').length, 3);
  const att = env.rows('出席紀錄').map((x) => [x[1], x[2]]);
  assert.deepEqual(att.filter((x) => x[0] === a).map((x) => x[1]).sort(), ['請假', '遲到']);
  assert.deepEqual(att.filter((x) => x[0] === b).map((x) => x[1]), ['出席']);
  assert.equal(call(L, 'attendanceImport', data).added, 0, '再匯入一次不會重複');
});

test('匯入活動、匯出一位團員的完整紀錄', () => {
  const { env, call, L, A, a } = world();
  const rows = [{ title: '冬季露營', date: '2026/12/12', endDate: '2026-12-13', regStart: '2026-11-20 08:00', regEnd: '2026-12-05', fee: '1200', capacity: '40', desc: '兩天一夜' }, { title: '春季健行', date: '2027-03-06', regStart: '2027-02-01', regEnd: '2027-02-28', fee: '', capacity: '' }];
  assert.equal(call(A, 'eventImport', { rows }).code, 'FORBIDDEN');
  assert.match(call(L, 'eventImport', { rows: [{ title: '', date: '2026-12-12' }] }).message, /第 1 列/);
  assert.equal(call(L, 'eventImport', { rows }).added, 2);
  const ev = env.rows('活動');
  assert.deepEqual(ev.map((x) => [x[1], x[3], x[4], x[5], x[6], x[7], x[14], x[15]]), [['冬季露營', '2026-12-12', '2026-12-13', '2026-11-20T08:00', '2026-12-05T23:59', 1200, '小狼', 40], ['春季健行', '2027-03-06', '2027-03-06', '2027-02-01T00:00', '2027-02-28T23:59', 0, '小狼', '']]);
  assert.equal(call(L, 'eventAdminList').events.length, 2);
  // 匯出
  call(L, 'awardImport', { rows: [{ name: '測試小狼甲', unit: '剛入團', date: '2025-06-01' }] });
  call(L, 'attendanceImport', { dates: ['2026-10-11'], rows: [{ name: '測試小狼甲', marks: ['出席'] }] });
  const x = call(A, 'cubExport', { cubId: a });
  assert.match(x.filename, /^測試小狼甲_紀錄_2026-11-14\.csv$/);
  const flat = x.rows.map((r) => r.join('|')).join('\n');
  assert.match(flat, /測試小狼甲\|小狼\|一小隊\|2025-01-01/);
  assert.match(flat, /小狼\|剛入團\|2025-06-01/);
  assert.match(flat, /2026-10-11\|團集會\|出席/);
  const signed = x.rows.find((r) => r[1] === '進程' && r[2] === '剛入團');
  assert.ok(signed && signed[6] && !/^A/.test(signed[6]) || signed[6] === '團長', '簽核人顯示姓名：' + (signed && signed[6]));
  const acct = env.rows('帳號').map((r) => r[0]), code = env.rows('小狼名單').find((r) => r[0] === a)[5];
  assert.ok(!acct.some((id) => flat.includes(id)) && !flat.includes(code), '不含帳號ID、綁定碼');
});
