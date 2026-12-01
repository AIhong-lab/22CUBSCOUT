// 團長交辦的改進清單（SPEC 附錄第 96 點）：隱私、資安、技能章枚數、核對標示。測試資料一律虛構。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGas } = require('./gas-mock.js');

function leader(env, r) {
  return env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '團長' }).token;
}

test('① 個資告知還有【請填寫】範本時不能同意；團長存好新版本後才可以', () => {
  const env = loadGas({ keepPlaceholders: true });
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = leader(env, r);
  const cub = call(L, 'cubSave', { name: '測試小狼甲', squad: '', joinDate: '2025-03-01' });
  const c = env.api({ action: 'consentText' });
  assert.equal(c.incomplete, true, '告訴網頁範本還沒填完');
  assert.ok(c.placeholders.length >= 2, '列出要填的地方');
  const reg = env.api({ action: 'register', code: cub.code, childName: '測試小狼甲', username: 'parent01', password: 'parentpass1', nickname: '甲媽媽', consentVersion: c.version });
  assert.equal(reg.ok, false);
  assert.match(reg.message, /個資說明還沒填寫完成/);
  const req = env.api({ action: 'register', identity: '家長', childNames: ['測試小狼乙'], username: 'parent02', password: 'parentpass2', nickname: '乙媽媽', consentVersion: c.version });
  assert.match(req.message, /個資說明還沒填寫完成/, '自己申請的註冊也擋');
  // 設定頁：告訴團長還有哪些要填
  const sg = call(L, 'settingsGet');
  assert.ok(sg.consent.placeholders.some((x) => /180 天/.test(x)));
  // 團長存一版填好的
  const saved = call(L, 'consentSave', { content: '親愛的家長您好：離團後 180 天內匿名化，備份 8 週輪替。聯絡：22 團 LINE 官方帳號。' });
  assert.equal(saved.ok, true, JSON.stringify(saved));
  const c2 = env.api({ action: 'consentText' });
  assert.equal(c2.incomplete, false);
  assert.equal(env.api({ action: 'register', code: cub.code, childName: '測試小狼甲', username: 'parent01', password: 'parentpass1', nickname: '甲媽媽', consentVersion: c2.version }).ok, true);
  // 不能存一版還有範本的（否則所有家長都要重新同意、卻又不能同意）
  const bad = call(L, 'consentSave', { content: '親愛的家長您好：新的一版，聯絡方式【請填寫：聯絡方式】。' });
  assert.equal(bad.ok, false);
  assert.match(bad.message, /還有 1 個地方沒填/);
  assert.equal(env.api({ action: 'consentText' }).version, c2.version, '版本沒有變');
});

test('④ 密碼雜湊加強：舊的 2000 次照樣能登入，登入成功時換成新的次數', () => {
  const env = loadGas();
  const r = env.ctx.setupCore_();
  leader(env, r);
  const row = env.sheet('帳號').data.findIndex((x) => x[1] === 'leader01');
  const acc = env.sheet('帳號').data[row];
  assert.ok(String(acc[3]).startsWith(env.ctx.HASH_ITERATIONS + '$'), '新帳號用新的次數');
  assert.ok(env.ctx.HASH_ITERATIONS >= 4000);
  // 模擬舊帳號：2000 次
  acc[3] = env.ctx.Logic.hashPassword('leaderpass1', acc[4], 2000, env.ctx.hmacHex_);
  env.ctx.clearAllCaches_();
  const t = env.api({ action: 'login', username: 'leader01', password: 'leaderpass1' });
  assert.equal(t.ok, true, '舊密碼照樣能登入');
  assert.ok(String(env.sheet('帳號').data[row][3]).startsWith(env.ctx.HASH_ITERATIONS + '$'), '登入後換成新的次數');
  assert.equal(env.api({ action: 'login', username: 'leader01', password: 'leaderpass1' }).ok, true, '換完還能登入');
  assert.equal(env.api({ action: 'login', username: 'leader01', password: 'wrongpass1' }).ok, false);
});

test('⑤ 管理用函式：網頁訪客叫不動；排程（真的觸發器）照常', () => {
  const env = loadGas();
  env.ctx.setupCore_();
  env.flags.activeUser = ''; // 網頁訪客：取不到使用者
  for (const fn of ['menuDefaultAdmin', 'menuSetLeader', 'menuAddOwner', 'menuRemoveOwner', 'menuInstallRichMenu', 'menuShowAllSheets', 'menuHideSystemSheets']) {
    assert.throws(() => env.ctx[fn](), /擁有者/, fn);
  }
  assert.throws(() => env.ctx.dailyJob(), /擁有者/, '沒有觸發器編號就要擁有者');
  assert.throws(() => env.ctx.dailyJob({ triggerUid: 'fake' }), /擁有者/, '亂編的觸發器編號不算');
  assert.throws(() => env.ctx.weeklyBackup(), /擁有者/);
  // setup 已經裝好每日、每週排程：用真的觸發器編號呼叫照常執行
  const daily = env.triggers.find((t) => t.getHandlerFunction() === 'dailyJob');
  const weekly = env.triggers.find((t) => t.getHandlerFunction() === 'weeklyBackup');
  assert.ok(daily && weekly, 'setup 有裝排程');
  assert.doesNotThrow(() => env.ctx.dailyJob({ triggerUid: daily.getUniqueId() }));
  assert.doesNotThrow(() => env.ctx.weeklyBackup({ triggerUid: weekly.getUniqueId() }));
  // 擁有者在編輯器手動執行也可以
  env.flags.activeUser = 'owner@example.test';
  assert.doesNotThrow(() => env.ctx.dailyJob());
});

test('⑦ 帳號名稱檢查：限速，超過時不透露結果', () => {
  const env = loadGas();
  env.ctx.setupCore_();
  let last;
  for (let i = 0; i < 40; i++) last = env.api({ action: 'usernameCheck', username: 'someone' + i });
  assert.equal(last.ok, true);
  assert.equal(last.available, null, '超過限速：不說有沒有人用');
  assert.match(last.message, /送出時會再確認/);
});

test('⑩ 晉級所需技能章枚數：預設 0 不影響；設了之後要拿到幾個章才達標，達標日取第 N 個章的日期', () => {
  const env = loadGas();
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = leader(env, r);
  const cub = call(L, 'cubSave', { name: '測試小狼甲', squad: '', joinDate: '2024-01-01' }).cubId;
  const ids = (unit) => env.rows('項目總表').filter((x) => x[2] === unit && !x[7] && x[6] !== '否').map((x) => x[0]);
  call(L, 'settingsSave', { changes: { '晉級所需出席次數': '0', '晉級間隔月數': '0', '剛入團所需出席次數': '0' } });
  call(L, 'backfill', { cubId: cub, unit: '剛入團', date: '2024-02-01' });
  call(L, 'signoff', { cubIds: [cub], itemIds: ids('羚羊'), date: '2024-03-01' });
  const lion = () => call(L, 'cubAdminDetail', { cubId: cub }).units.find((u) => u.unit === '羚羊');
  assert.equal(lion().eligible, true, '預設 0：不要求');
  const s = call(L, 'settingsGet').settings.find((x) => x.key === '晉級所需技能章枚數：羚羊');
  assert.ok(s, '設定頁有這一項');
  assert.equal(s.value, '0');
  assert.equal(call(L, 'settingsSave', { changes: { '晉級所需技能章枚數：羚羊': '2' } }).ok, true);
  let u = lion();
  assert.equal(u.eligible, false);
  assert.equal(u.badgeRequired, 2);
  assert.equal(u.badgeHave, 0);
  call(L, 'backfill', { cubId: cub, unit: '嚮導', date: '2024-04-01' });
  assert.equal(lion().eligible, false);
  call(L, 'backfill', { cubId: cub, unit: '環保', date: '2024-05-10' });
  u = lion();
  assert.equal(u.eligible, true);
  assert.equal(u.eligibleDate, '2024-05-10', '達標日是第 2 個章的日期');
  // 家長看得到條件（不含簽核人等內部欄位）
  const v = env.api({ action: 'consentText' }).version;
  const code = env.rows('小狼名單').find((x) => x[0] === cub)[5];
  const P = env.api({ action: 'register', code, childName: '測試小狼甲', username: 'parent01', password: 'parentpass1', nickname: '甲媽媽', consentVersion: v }).token;
  call(L, 'settingsSave', { changes: { '晉級所需技能章枚數：羚羊': '3' } });
  const pv = call(P, 'cubDetail', { cubId: cub }).units.find((x) => x.unit === '羚羊');
  assert.equal(pv.badgeRequired, 3);
  assert.equal(pv.badgeHave, 2);
});

test('⑪ 童軍、羅浮進程「核對中」：團長確認後公開查詢不再標示', () => {
  const env = loadGas();
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  leader(env, r);
  const made = env.ctx.ensureDefaultAdmin_();
  const O = env.api({ action: 'login', username: made.username, password: made.password }).token;
  assert.equal(env.api({ action: 'catalog', section: '童軍' }).verified, false);
  assert.equal(env.api({ action: 'catalog' }).verified, true, '幼童軍不需要核對');
  const inv = call(O, 'inviteCreate', { section: '童軍', role: '服務員', title: '服務員', name: '童軍服務員' });
  const A = env.api({ action: 'register', code: inv.code, childName: '', username: 'scouthelper', password: 'scouthelp1', nickname: '童軍服務員' }).token;
  assert.equal(call(A, 'progressVerify', { _sec: '童軍', verified: true }).code, 'FORBIDDEN', '服務員不能確認');
  assert.equal(call(O, 'progressVerify', { _sec: '童軍', verified: true }).ok, true);
  assert.equal(env.api({ action: 'catalog', section: '童軍' }).verified, true);
  assert.equal(env.api({ action: 'catalog', section: '行義' }).verified, true, '行義和童軍共用');
  assert.equal(env.api({ action: 'catalog', section: '羅浮' }).verified, false);
  assert.equal(call(O, 'progressVerify', { _sec: '童軍', verified: false }).ok, true, '可以取消');
  assert.equal(env.api({ action: 'catalog', section: '童軍' }).verified, false);
});

test('外部複檢 ⑤：試算表的其他編輯者從選單執行也不行，只有檔案擁有者（或指令碼屬性 OWNER_EMAILS 列的人）', () => {
  const env = loadGas();
  env.ctx.setupCore_();
  // 別的編輯者按選單：目前使用者＝執行身分＝他自己
  env.flags.activeUser = 'editor@example.test'; env.flags.effectiveUser = 'editor@example.test';
  for (const fn of ['menuDefaultAdmin', 'menuAddOwner', 'menuShowAllSheets']) assert.throws(() => env.ctx[fn](), /擁有者/, fn);
  assert.throws(() => env.ctx.setup(), /擁有者/);
  // 檔案擁有者本人
  env.flags.activeUser = 'owner@example.test'; env.flags.effectiveUser = 'owner@example.test';
  assert.doesNotThrow(() => env.ctx.menuShowAllSheets());
  // 共用雲端硬碟（檔案沒有擁有者）：要在指令碼屬性列出
  env.flags.fileOwner = '';
  assert.throws(() => env.ctx.menuShowAllSheets(), /OWNER_EMAILS/);
  env.props.OWNER_EMAILS = 'owner@example.test, deputy@example.test';
  assert.doesNotThrow(() => env.ctx.menuShowAllSheets());
  env.flags.activeUser = 'deputy@example.test'; env.flags.effectiveUser = 'deputy@example.test';
  assert.doesNotThrow(() => env.ctx.menuShowAllSheets(), '列出的人可以');
});

test('外部複檢 ⑦：限速的計數不能超過暫存上限 6 小時（真實環境會出錯，註冊會卡住）', () => {
  const env = loadGas();
  env.ctx.setupCore_();
  const r = env.api({ action: 'usernameCheck', username: 'someone1' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.available, true);
});
