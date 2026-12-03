// 榮譽章：紅章、綠章、金章（SPEC 附錄第 101 點）。測試資料一律虛構。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Logic = require('../gas/Logic.js');
const { loadGas } = require('./gas-mock.js');

const PHOTO = 'data:image/jpeg;base64,' + Buffer.from('fake-jpeg-bytes').toString('base64');

function world() {
  const env = loadGas(); // 模擬時間 2026-11-14 10:00（第二期：11 月～隔年 4 月）
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
  const made = env.ctx.ensureDefaultAdmin_();
  const O = env.api({ action: 'login', username: made.username, password: made.password }).token;
  const help = call(O, 'inviteCreate', { section: '小狼', role: '服務員', name: '小狼服務員' });
  const A = env.api({ action: 'register', code: help.code, childName: '', username: 'helper01', password: 'helperpass1', nickname: '小狼服務員' }).token;
  call(L, 'squadSave', { type: 'add', name: '一小隊' });
  const v = env.api({ action: 'consentText' }).version;
  const kid = (name, u) => {
    const k = call(L, 'cubSave', { name, squad: '一小隊', joinDate: '2025-01-01' });
    const P = env.api({ action: 'register', code: k.code, childName: name, username: u, password: u + 'pass12', nickname: name + '媽媽', consentVersion: v }).token;
    return { id: k.cubId, P };
  };
  const a = kid('測試小狼甲', 'mom01'), b = kid('測試小狼乙', 'mom02');
  const meet = (date, name, type) => {
    call(L, 'meetingSave', { lines: date + ' ' + name + (type === '大活動' ? '（大活動）' : '') });
    return env.rows('集會行事曆').filter((x) => x[1] === date).pop()[0];
  };
  const setting = (key, value) => {
    const sh = env.sheet('設定'), vals = sh.getRange(1, 1, sh.getLastRow(), 3).getValues();
    const i = vals.findIndex((r) => r[0] === key);
    sh.getRange(i >= 0 ? i + 1 : sh.getLastRow() + 1, 1, 1, 3).setValues([[key, value, '']]);
    env.ctx.DB_CACHE_ = {};
  };
  return { env, call, L, O, A, a, b, meet, setting };
}

test('期別：5～10 月第一期、11 月～隔年 4 月第二期', () => {
  assert.deepEqual([Logic.honorPeriod('2026-05-01').key, Logic.honorPeriod('2026-10-31').key], ['2026-1', '2026-1']);
  assert.deepEqual([Logic.honorPeriod('2026-11-01').key, Logic.honorPeriod('2027-04-30').key], ['2026-2', '2026-2']);
  assert.equal(Logic.honorPeriod('2027-01-15').start, '2026-11-01');
  assert.equal(Logic.honorPeriod('2027-01-15').end, '2027-04-30');
  assert.equal(Logic.honorPrevPeriod(Logic.honorPeriod('2026-11-14')).key, '2026-1');
  assert.equal(Logic.honorPrevPeriod(Logic.honorPeriod('2026-06-01')).key, '2025-2');
  assert.equal(Logic.honorPeriodOfKey('2026-2').start, '2026-11-01');
  assert.equal(Logic.honorPeriodOfKey('亂寫'), null);
});

test('換章：紅 5 換綠 1、綠 5 換金 1、金 3 可申請榮譽狀；只算已核發', () => {
  const ok = (type, kind, count) => ({ type, kind, count, status: '已核發' });
  let t = Logic.honorTotals([ok('出席', '紅', 4), { type: '成績', kind: '紅', count: 9, status: '待審核' }, { type: '其他', kind: '紅', count: 9, status: '已撤銷' }]);
  assert.deepEqual([t.red, t.green, t.gold, t.hold], [4, 0, 0, { gold: 0, green: 0, red: 4 }]);
  t = Logic.honorTotals([ok('出席', '紅', 27), ok('特殊活動', '綠', 1)]);
  assert.deepEqual([t.red, t.green, t.gold, t.hold], [27, 6, 1, { gold: 1, green: 1, red: 2 }]);
  // 75 枚紅章 ＝ 15 綠 ＝ 3 金 → 可申請 1 張；登記申請後金章歸零
  t = Logic.honorTotals([ok('其他', '紅', 75)]);
  assert.deepEqual([t.gold, t.canApply], [3, 1]);
  t = Logic.honorTotals([ok('其他', '紅', 75), ok('榮譽狀', '紅', 1)]);
  assert.deepEqual([t.gold, t.hold.gold, t.canApply, t.certs], [3, 0, 0, 1]);
});

test('成績紅章上限：每期不超過該期出席次數（大活動不算）', () => {
  assert.equal(Logic.honorGradeGrant(20, 15, 0), 15);
  assert.equal(Logic.honorGradeGrant(3, 15, 14), 1);
  assert.equal(Logic.honorGradeGrant(3, 15, 15), 0);
  const p = Logic.honorPeriod('2026-11-14');
  const recs = [{ meetingId: 'M1', date: '2026-11-07', status: '出席', type: '一般' }, { meetingId: 'M2', date: '2026-11-08', status: '遲到', type: '一般' },
    { meetingId: 'M3', date: '2026-11-09', status: '請假', type: '一般' }, { meetingId: 'M4', date: '2026-11-10', status: '出席', type: '大活動' }, { meetingId: 'M5', date: '2026-10-10', status: '出席', type: '一般' }];
  assert.equal(Logic.honorAttended(recs, p), 2);
});

test('出席紅章：準時出席的人才發；可以改；大活動不發', () => {
  const { env, call, L, A, a, b, meet } = world();
  const m = meet('2026-11-14', '團集會');
  call(A, 'attendanceSave', { meetingId: m, marks: { [a.id]: '出席', [b.id]: '遲到' } });
  const g = call(A, 'honorAttendGet', { meetingId: m });
  assert.equal(g.enabled, true, JSON.stringify(g));
  assert.deepEqual(g.cubs.map((c) => [c.name, c.has]), [['測試小狼甲', false]], '遲到的不列');
  // 勾了遲到的人也不會發
  const s = call(A, 'honorAttendSave', { meetingId: m, cubIds: [a.id, b.id] });
  assert.deepEqual([s.added, s.removed, s.total], [1, 0, 1]);
  assert.equal(call(A, 'honorAttendSave', { meetingId: m, cubIds: [a.id] }).added, 0, '重複儲存不會多發');
  const row = env.rows('榮譽章紀錄')[0];
  assert.deepEqual([row[1], row[2], row[3], row[4], row[5], row[6], row[8], row[15]], [a.id, '出席', '紅', 1, '2026-11-14', '2026-2', '已核發', m]);
  assert.equal(call(a.P, 'cubDetail', { cubId: a.id }).honor.totals.red, 1);
  // 取消勾選 → 拿掉
  assert.equal(call(A, 'honorAttendSave', { meetingId: m, cubIds: [] }).removed, 1);
  assert.equal(env.rows('榮譽章紀錄').length, 0);
  // 大活動、未來的集會
  const big = meet('2026-11-13', '大露營', '大活動');
  assert.equal(call(A, 'honorAttendGet', { meetingId: big }).enabled, false);
  assert.equal(call(A, 'honorAttendSave', { meetingId: big, cubIds: [a.id] }).code, 'BAD_INPUT');
  assert.equal(call(A, 'honorAttendSave', { meetingId: meet('2026-11-21', '下週'), cubIds: [a.id] }).code, 'BAD_INPUT');
  assert.equal(call(a.P, 'honorAttendSave', { meetingId: m, cubIds: [a.id] }).code, 'FORBIDDEN');
});

test('成績紅章：家長只填達標科數；審核時套用出席上限', () => {
  const { env, call, L, A, a, b, meet } = world();
  ['2026-11-07', '2026-11-14'].forEach((d) => call(A, 'attendanceSave', { meetingId: meet(d, '團集會'), marks: { [a.id]: '出席' } }));
  call(A, 'attendanceSave', { meetingId: meet('2026-11-08', '大露營', '大活動'), marks: { [a.id]: '出席' } });
  assert.equal(call(a.P, 'honorApply', { cubId: a.id, type: '成績', count: 0 }).code, 'BAD_INPUT');
  assert.equal(call(b.P, 'honorApply', { cubId: a.id, type: '成績', count: 3 }).code, 'NOT_FOUND', '只能幫自己的孩子申請');
  const r = call(a.P, 'honorApply', { cubId: a.id, type: '成績', count: 5, note: '上學期期中' });
  assert.ok(r.id, JSON.stringify(r));
  assert.equal(call(a.P, 'honorApply', { cubId: a.id, type: '成績', count: 2 }).code, 'BAD_INPUT', '同一期只能有一筆在等審核');
  const row = env.rows('榮譽章紀錄')[0];
  assert.deepEqual([row[2], row[4], row[6], row[8], row[10]], ['成績', 0, '2026-2', '待審核', 5]);
  let v = call(a.P, 'cubDetail', { cubId: a.id }).honor;
  assert.equal(v.totals.red, 0, '待審核不算');
  assert.deepEqual([v.pending.length, v.pending[0].asked, v.pending[0].mine], [1, 5, true]);
  assert.deepEqual([v.periods[0].key, v.periods[0].attended, v.periods[0].issued], ['2026-2', 2, 0]);
  assert.equal(JSON.stringify(v).includes(env.rows('帳號').find((x) => x[1] === 'mom01')[0]), false, '不回傳帳號ID');
  // 後台
  assert.equal(call(L, 'adminHome').alerts.honorPending, 1);
  const list = call(A, 'honorList');
  assert.deepEqual([list.pending[0].name, list.pending[0].asked, list.pending[0].attended, list.pending[0].grant, list.pending[0].by], ['測試小狼甲', 5, 2, 2, '測試小狼甲媽媽']);
  assert.equal(call(a.P, 'honorList').code, 'FORBIDDEN');
  const rv = call(A, 'honorReview', { id: r.id, ok: true });
  assert.deepEqual([rv.status, rv.count], ['已核發', 2], '達標 5 科、出席 2 次 → 發 2 枚');
  v = call(a.P, 'cubDetail', { cubId: a.id }).honor;
  assert.equal(v.totals.red, 2);
  assert.match(v.recent[0].reply, /出席 2 次核發 2 枚/);
  assert.equal(call(A, 'honorReview', { id: r.id, ok: true }).code, 'NOT_FOUND', '不能重複審核');
  // 已到上限：再申請會被擋在審核
  const r2 = call(a.P, 'honorApply', { cubId: a.id, type: '成績', count: 1 });
  assert.equal(call(A, 'honorReview', { id: r2.id, ok: true }).code, 'BAD_INPUT');
  assert.equal(call(A, 'honorReview', { id: r2.id, ok: false, reply: '下次集會後再申請' }).status, '不核發');
  // 服務員直接登記也套用上限
  const g = call(A, 'honorGrant', { cubIds: [a.id, b.id], type: '成績', count: 3 });
  assert.deepEqual([g.added, g.skipped], [0, 2]);
});

test('特殊表現紅章：文字＋照片；團部決定枚數；照片只有審核的人看得到，過期自動刪', () => {
  const { env, call, L, A, a, b } = world();
  assert.equal(call(a.P, 'honorApply', { cubId: a.id, type: '特殊表現', title: '' }).code, 'BAD_INPUT');
  assert.equal(call(a.P, 'honorApply', { cubId: a.id, type: '特殊表現', title: '校內作文比賽第二名', date: '2099-01-01' }).code, 'BAD_INPUT');
  assert.equal(call(a.P, 'honorApply', { cubId: a.id, type: '特殊表現', title: '校內作文比賽第二名', photo: 'data:text/html;base64,AAAA', photoOk: true }).code, 'BAD_INPUT');
  assert.equal(call(a.P, 'honorApply', { cubId: a.id, type: '特殊表現', title: '校內作文比賽第二名', photo: PHOTO }).code, 'BAD_INPUT', '附照片要勾同意');
  const r = call(a.P, 'honorApply', { cubId: a.id, type: '特殊表現', title: '校內作文比賽第二名', date: '2026-11-01', photo: PHOTO, photoOk: true });
  assert.ok(r.id, JSON.stringify(r));
  assert.equal(env.drive.blobs.length, 1);
  assert.equal(JSON.stringify(env.rows('榮譽章紀錄')).includes('base64'), false, '照片不進試算表');
  const v = call(a.P, 'cubDetail', { cubId: a.id }).honor;
  assert.equal(v.pending[0].hasPhoto, true);
  assert.equal(JSON.stringify(v).includes('BLOB-'), false, '不回傳檔案ID');
  // 看照片：服務員可以，家長不行
  assert.equal(call(A, 'honorPhoto', { id: r.id }).photo, PHOTO);
  assert.equal(call(a.P, 'honorPhoto', { id: r.id }).code, 'FORBIDDEN');
  // 審核要給枚數
  assert.equal(call(A, 'honorReview', { id: r.id, ok: true }).code, 'BAD_INPUT');
  assert.equal(call(A, 'honorReview', { id: r.id, ok: true, count: 3 }).count, 3);
  assert.equal(call(a.P, 'cubDetail', { cubId: a.id }).honor.totals.red, 3);
  // 保留 30 天後由每日排程刪掉
  assert.equal(env.ctx.purgeHonorPhotos_(), 0);
  env.advance(31 * 86400000);
  assert.equal(env.ctx.purgeHonorPhotos_(), 1);
  assert.equal(env.drive.blobs[0].trashed, true);
  const A2 = env.api({ action: 'login', username: 'helper01', password: 'helperpass1' }).token;
  assert.equal(call(A2, 'honorPhoto', { id: r.id }).code, 'NOT_FOUND');
  // 家長取消待審核的申請：列與照片都刪
  const B2 = env.api({ action: 'login', username: 'mom02', password: 'mom02pass12' }).token, A1 = env.api({ action: 'login', username: 'mom01', password: 'mom01pass12' }).token;
  const r2 = call(B2, 'honorApply', { cubId: b.id, type: '特殊表現', title: '社區服務表揚', photo: PHOTO, photoOk: true });
  assert.ok(r2.id, JSON.stringify(r2));
  assert.equal(call(A1, 'honorCancel', { cubId: a.id, id: r2.id }).code, 'NOT_FOUND');
  assert.equal(call(B2, 'honorCancel', { cubId: b.id, id: r2.id }).removed, 1);
  assert.equal(env.drive.blobs[1].trashed, true);
  assert.equal(env.rows('榮譽章紀錄').length, 1);
});

test('特殊活動發章、撤銷、榮譽狀；個資處理時一併清掉', () => {
  const { env, call, L, O, A, a, b } = world();
  assert.equal(call(A, 'honorGrant', { cubIds: [a.id], type: '特殊活動', count: 2 }).code, 'BAD_INPUT', '要寫活動名稱');
  assert.equal(call(A, 'honorGrant', { cubIds: [a.id], type: '出席', count: 1, note: 'x' }).code, 'BAD_INPUT');
  const g = call(A, 'honorGrant', { cubIds: [a.id, b.id, a.id], type: '特殊活動', kind: '綠', count: 1, note: '大露營' });
  assert.equal(g.added, 2);
  for (let i = 0; i < 7; i++) call(L, 'honorGrant', { cubIds: [a.id], type: '其他', count: 10, note: '補登舊紀錄' });
  // 甲：紅 70 ＋ 綠 1 → 綠 15 → 金 3
  const list = call(A, 'honorList');
  const ca = list.cubs.find((c) => c.cubId === a.id);
  assert.deepEqual([ca.red, ca.hold, ca.canApply], [70, { gold: 3, green: 0, red: 0 }, 1]);
  assert.equal(list.canRevoke, false);
  assert.equal(call(L, 'honorList').canRevoke, true);
  // 榮譽狀：團長登記，服務員不行；乙不夠
  assert.equal(call(A, 'honorCert', { cubId: a.id }).code, 'FORBIDDEN');
  assert.equal(call(L, 'honorCert', { cubId: b.id }).code, 'BAD_INPUT');
  assert.ok(call(L, 'honorCert', { cubId: a.id }).id);
  assert.equal(call(L, 'honorCert', { cubId: a.id }).code, 'BAD_INPUT', '金章用掉了');
  const d = call(A, 'honorCub', { cubId: a.id });
  assert.deepEqual([d.totals.hold.gold, d.totals.certs, d.rows.length], [0, 1, 9]);
  // 撤銷：團長；只改狀態
  const one = d.rows.find((x) => x.type === '特殊活動');
  assert.equal(call(A, 'honorRevoke', { id: one.id }).code, 'FORBIDDEN');
  assert.equal(call(L, 'honorRevoke', { id: one.id }).status, '已撤銷');
  assert.equal(env.rows('榮譽章紀錄').length, 10, '紀錄留著');
  assert.equal(call(L, 'honorRevoke', { id: one.id }).code, 'BAD_INPUT');
  // 完全刪除：這位的列都刪掉
  call(L, 'cubLeave', { cubId: b.id, leftDate: '2026-11-14', reason: '退團' });
  assert.equal(env.rows('榮譽章紀錄').filter((x) => x[1] === b.id).length, 1);
  const ex = call(O, 'privacyExecute', { cubId: b.id, mode: 'delete', confirmName: '測試小狼乙' });
  assert.ok(ex.counts, JSON.stringify(ex));
  assert.equal(env.rows('榮譽章紀錄').filter((x) => x[1] === b.id).length, 0);
});

test('其他分團預設不啟用；打開設定後才有', () => {
  const { env, call, O, a, setting } = world();
  assert.equal(call(O, 'honorList', { _sec: '童軍' }).enabled, false);
  assert.equal(call(O, 'honorGrant', { _sec: '童軍', cubIds: ['x'], type: '其他', count: 1, note: 'x' }).code, 'FORBIDDEN');
  const def = Logic.SETTINGS.find((s) => s.key === '啟用榮譽章（童軍）');
  assert.deepEqual([def.def, Logic.SETTINGS.find((s) => s.key === '啟用榮譽章').def], [false, true]);
  setting('啟用榮譽章（童軍）', '是');
  assert.equal(call(O, 'honorList', { _sec: '童軍' }).enabled, true);
  // 小狼關掉之後家長端沒有榮譽章
  assert.ok(call(a.P, 'cubDetail', { cubId: a.id }).honor);
  setting('啟用榮譽章', '否');
  assert.equal(call(a.P, 'cubDetail', { cubId: a.id }).honor, null);
  assert.equal(call(a.P, 'honorApply', { cubId: a.id, type: '成績', count: 1 }).code, 'FORBIDDEN');
});
