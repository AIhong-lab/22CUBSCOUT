// 離團又回來（2026-12-11 團長問「如果那個人離團又回來呢」，孩子和大人都會發生）。測試資料一律虛構。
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
  const W = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
  const made = env.ctx.ensureDefaultAdmin_();
  const O = env.api({ action: 'login', username: made.username, password: made.password }).token;
  const inv = call(O, 'inviteCreate', { section: '童軍', role: '團長', title: '團長', name: '童軍團長' });
  const S = env.api({ action: 'register', code: inv.code, childName: '', username: 'scoutlead', password: 'scoutleadpass1', nickname: '童軍團長' }).token;
  const help = call(O, 'inviteCreate', { section: '小狼', role: '服務員', name: '小狼服務員' });
  const A = env.api({ action: 'register', code: help.code, childName: '', username: 'helper01', password: 'helperpass1', nickname: '小狼服務員' }).token;
  call(W, 'squadSave', { type: 'add', name: '一小隊' });
  const kid = call(W, 'cubSave', { name: '測試小狼甲', squad: '一小隊', joinDate: '2024-01-01' });
  const v = env.api({ action: 'consentText' }).version;
  const P = env.api({ action: 'register', code: kid.code, childName: '測試小狼甲', username: 'mom01', password: 'mompass12', nickname: '家長', consentVersion: v }).token;
  return { env, call, W, O, S, A, P, kid, v };
}
const row = (env, id) => env.rows('小狼名單').find((r) => r[0] === id);

test('復團：同一筆資料改回在團，舊紀錄和家長綁定接得上，重新產生綁定碼', () => {
  const { env, call, W, A, P, kid } = world();
  call(W, 'backfill', { cubId: kid.cubId, unit: '狼', date: '2025-01-01', includeLower: true });
  assert.match(call(W, 'cubRejoin', { cubId: kid.cubId, date: '2026-11-01' }).message, /只有離團的團員/, '在團的不能復團');
  call(W, 'cubLeave', { cubId: kid.cubId, leftDate: '2025-06-30', leaveReason: '不續團' });
  assert.equal(row(env, kid.cubId)[5], '', '離團時綁定碼失效');
  // 家長畫面標示已離團
  const pd = call(P, 'cubDetail', { cubId: kid.cubId });
  assert.deepEqual([pd.cub.left, pd.cub.leftDate], [true, '2025-06-30']);
  assert.equal(call(A, 'cubRejoin', { cubId: kid.cubId, date: '2026-11-01' }).code, 'FORBIDDEN', '服務員不能復團');
  assert.match(call(W, 'cubRejoin', { cubId: kid.cubId, date: '2025-01-01' }).message, /不可早於離團日/);
  assert.match(call(W, 'cubRejoin', { cubId: kid.cubId, date: '2026-12-01' }).message, /不可晚於今天/);
  const r = call(W, 'cubRejoin', { cubId: kid.cubId, date: '2026-11-01' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.moved, false);
  const x = row(env, kid.cubId);
  assert.deepEqual([x[2], x[3], x[7], x[8], x[11], x[12]], ['一小隊', '2026-11-01', '在團', '', '小狼', ''], '小隊保留、入團日＝復團日、離團日和原因清掉');
  assert.ok(x[5] && x[5] === r.code, '有新的綁定碼');
  assert.equal(env.rows('小狼名單').length, 1, '沒有多出一個人');
  const d = call(P, 'cubDetail', { cubId: kid.cubId });
  assert.equal(d.cub.left, false);
  assert.equal(d.cub.currentLevel, '狼', '以前的級別還在');
  const log = env.rows('操作日誌').find((l) => l[2] === '復團');
  assert.ok(log && String(log[4]).includes('2025-06-30') && String(log[4]).includes('2024-01-01'), '原本的入團日、離團日寫進日誌');
  assert.match(call(W, 'cubRejoin', { cubId: kid.cubId, date: '2026-11-01' }).message, /只有離團的團員/, '不能復團兩次');
});

test('復團：年紀大了回到後面的分團；不能回到前面的分團；已匿名的不能復團', () => {
  const { env, call, W, S, P, kid } = world();
  call(W, 'cubLeave', { cubId: kid.cubId, leftDate: '2024-06-30' });
  assert.match(call(W, 'cubRejoin', { cubId: kid.cubId, date: '2026-11-01', toSection: '稚齡' }).message, /原分團，或回到後面的分團/);
  const r = call(W, 'cubRejoin', { cubId: kid.cubId, date: '2026-11-01', toSection: '童軍' });
  assert.deepEqual([r.ok, r.section, r.moved], [true, '童軍', true]);
  const x = row(env, kid.cubId);
  assert.deepEqual([x[11], x[2], x[7]], ['童軍', '', '在團'], '到童軍、小隊清空');
  assert.deepEqual(env.rows('升團紀錄')[0].slice(0, 4), [kid.cubId, '小狼', '童軍', '2026-11-01']);
  assert.equal(call(S, 'cubAdminDetail', { cubId: kid.cubId }).cub.section, '童軍', '童軍團長看得到');
  assert.equal(call(P, 'cubDetail', { cubId: kid.cubId }).cub.section, '童軍', '家長綁定跟著走');
  // 已匿名
  const k2 = call(W, 'cubSave', { name: '測試小狼乙', joinDate: '2024-01-01' });
  call(W, 'cubLeave', { cubId: k2.cubId, leftDate: '2024-06-30' });
  assert.equal(call(W, 'privacyExecute', { cubId: k2.cubId, mode: 'anonymize', confirmName: '測試小狼乙' }).ok, true);
  assert.match(call(W, 'cubRejoin', { cubId: k2.cubId, date: '2026-11-01' }).message, /個資已經處理過/);
});

test('同名提醒：新增、匯入、核准遇到同名的離團團員，提醒改用復團', () => {
  const { env, call, W, P, kid, v } = world();
  call(W, 'cubLeave', { cubId: kid.cubId, leftDate: '2025-06-30' });
  // 單筆新增
  const s1 = call(W, 'cubSave', { name: '測試小狼甲', joinDate: '2026-11-01' });
  assert.equal(s1.needConfirm, true);
  assert.match(s1.warnings[0], /復團/);
  assert.equal(env.rows('小狼名單').length, 1, '還沒確認就不新增');
  // 匯入：試算有列出，正式匯入先問
  const dry = call(W, 'cubImport', { lines: '測試小狼甲\n測試小狼丙', dryRun: true });
  assert.deepEqual(dry.leftSame, ['測試小狼甲']);
  const im = call(W, 'cubImport', { lines: '測試小狼甲\n測試小狼丙' });
  assert.equal(im.needConfirm, true);
  assert.ok(im.warnings.some((w) => /同名、已離團/.test(w)));
  // 核准：另一位家長申請同名孩子
  call(P, 'requestChildren', { childNames: ['測試小狼甲'], consentVersion: v });
  const it = call(W, 'requestList').items.find((x) => x.name === '測試小狼甲');
  assert.deepEqual(it.sameName, []);
  assert.deepEqual(it.leftSame.map((x) => x.cubId), [kid.cubId]);
  const plan = call(W, 'requestApproveBatch', { requestIds: [it.requestId], preview: true });
  assert.ok(JSON.stringify(plan).includes('復團'), JSON.stringify(plan));
  // 確認是不同的人：照樣可以新增
  assert.equal(call(W, 'cubSave', { name: '測試小狼甲', joinDate: '2026-11-01', confirm: true }).ok, true);
});

test('個資處理只給離團的團員', () => {
  const { call, W, kid } = world();
  assert.match(call(W, 'privacyPreview', { cubId: kid.cubId, mode: 'anonymize' }).message, /請先「標記離團」/);
  const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');
  assert.ok(html.includes(`\${L && (c.status === '離團' || c.status === '升團') ? '<button class="dg" id="priv">個資處理</button>' : ''}`), '個資處理按鈕只在離團的團員');
  assert.ok(html.includes(`<button id="rejoin">復團</button>`));
});

test('大人離開又回來：職務拿掉後簽核人顯示帳號稱呼；停用的帳號不收 LINE 通知', () => {
  const { env, call, W, O } = world();
  const accs = call(O, 'accountList').accounts;
  const helperId = accs.find((a) => a.username === 'helper01').accountId;
  const leaderId = accs.find((a) => a.username === 'leader01').accountId;
  assert.equal(env.ctx.adminNames_()[helperId], '小狼服務員');
  assert.equal(call(W, 'adminRemove', { accountId: helperId }).ok, true);
  env.ctx.DB_CACHE_ = {};
  assert.equal(env.ctx.adminNames_()[helperId], '小狼服務員', '拿掉職務後以前簽的核仍顯示稱呼');
  // LINE 通知名單：停用的帳號不算
  const sh = env.sheet('管理員');
  const i = env.rows('管理員').findIndex((r) => r[0] === leaderId) + 1;
  sh.getRange(i + 1, 6).setValues([['Uline-test']]);
  env.ctx.DB_CACHE_ = {};
  assert.ok(env.ctx.linkedLineIds_('小狼').includes('Uline-test'));
  assert.ok(env.ctx.linkedLeaderLineIds_().includes('Uline-test'));
  const ah = env.sheet('帳號');
  const j = env.rows('帳號').findIndex((r) => r[0] === leaderId) + 1;
  ah.getRange(j + 1, 6).setValues([['停用']]);
  env.ctx.DB_CACHE_ = {};
  assert.ok(!env.ctx.linkedLineIds_('小狼').includes('Uline-test'), '停用後不再推播');
  assert.ok(!env.ctx.linkedLeaderLineIds_().includes('Uline-test'));
});
