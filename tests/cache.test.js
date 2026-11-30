// 試算表分頁的伺服器暫存（SPEC 附錄第 93 點）：開或不開暫存，整套操作的結果必須一模一樣；寫入後一定讀到新資料。測試資料一律虛構。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGas } = require('./gas-mock.js');

/** 一整套常見操作，回傳每一步的結果（拿來比對） */
function scenario(cacheOn) {
  const env = loadGas();
  env.flags.sheetCache = cacheOn;
  const out = [];
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => { const x = env.api({ action, token, ...data }); out.push([action, x]); return x; };
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '團長' }).token;
  call(L, 'squadSave', { type: 'add', name: '一小隊' });
  const a = call(L, 'cubSave', { name: '測試小狼甲', squad: '一小隊', joinDate: '2025-03-01' });
  const b = call(L, 'cubSave', { name: '測試小狼乙', squad: '一小隊', joinDate: '2025-03-01' });
  const v = env.api({ action: 'consentText' }).version;
  const P = env.api({ action: 'register', code: a.code, childName: '測試小狼甲', username: 'parent01', password: 'parentpass1', nickname: '甲媽媽', consentVersion: v }).token;
  call(L, 'meetingSave', { lines: '2026-11-14 團集會\n2026-11-28 團集會' });
  const mid = call(L, 'meetingList').meetings.find((m) => m.date === '2026-11-14').meetingId;
  call(L, 'attendanceSheet', { meetingId: mid });
  call(L, 'attendanceSave', { meetingId: mid, marks: { [a.cubId]: '出席', [b.cubId]: '遲到' } });
  call(L, 'attendanceSheet', { meetingId: mid });
  call(L, 'attendanceSave', { meetingId: mid, marks: { [b.cubId]: '請假' } });
  call(L, 'attendanceSheet', { meetingId: mid });
  const guide = env.rows('項目總表').filter((x) => x[2] === '嚮導' && !x[7]).map((x) => x[0]);
  call(L, 'signoffData');
  call(L, 'signoff', { cubIds: [a.cubId], itemIds: guide, date: '2026-11-01' });
  call(L, 'adminHome');
  call(L, 'award', { date: '2026-11-14', entries: [{ cubId: a.cubId, unit: '嚮導' }] });
  call(L, 'cubAdminDetail', { cubId: a.cubId });
  call(P, 'cubDetail', { cubId: a.cubId });
  call(P, 'parentLeave', { cubId: a.cubId, meetingId: call(P, 'cubDetail', { cubId: a.cubId }).attendance.upcoming[0].meetingId, leave: true });
  call(L, 'attendanceOverview');
  call(L, 'cubList');
  call(L, 'adminHome');
  call(L, 'noticeSave', { title: '公告一', content: '內容' });
  env.api({ action: 'notices' });
  call(L, 'noticeList');
  call(P, 'me');
  call(L, 'logout');
  out.push(['loginAgain', env.api({ action: 'login', username: 'leader01', password: 'leaderpass1' }).ok]);
  // 去掉每次都不同的值（憑證、時間戳記類），隨機產生的編號換成出現順序
  let text = JSON.stringify(out, (k, x) => (k === 'token' || k === 'code' || k === 'at' || /Time$|At$/.test(k) ? undefined : x));
  const ids = [];
  JSON.parse(text, (k, x) => { if ((k === 'id' || /Id$/.test(k)) && typeof x === 'string' && x && !ids.includes(x)) ids.push(x); return x; });
  ids.sort((p, q) => q.length - p.length).forEach((x, i) => { text = text.split(x).join('#' + i); });
  return JSON.parse(text);
}

test('暫存開或不開，整套操作的結果一模一樣', () => {
  assert.deepEqual(scenario(true), scenario(false));
});

test('暫存：第二次讀不用碰試算表；寫入後立刻讀到新資料；日期型別保留', () => {
  const env = loadGas();
  env.flags.sheetCache = true;
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '團長' }).token;
  call(L, 'cubSave', { name: '測試小狼甲', squad: '', joinDate: '2025-03-01' });
  call(L, 'cubList');
  // 數一下讀了幾次試算表
  let reads = 0;
  const book = env.ctx.ss_();
  const orig = book.getSheetByName.bind(book);
  book.getSheetByName = (n) => { const sh = orig(n); if (!sh) return sh; return new Proxy(sh, { get: (t, p) => (p === 'getRange' ? (...a) => { reads++; return t.getRange(...a); } : typeof t[p] === 'function' ? t[p].bind(t) : t[p]) }); };
  env.ctx.SS_CACHE_ = book; env.ctx.SHEET_CACHE_ = {};
  reads = 0;
  const list = call(L, 'cubList');
  assert.equal(list.cubs.length, 1);
  assert.equal(reads, 0, '暫存都在時不用讀試算表');
  // 寫入後：下一次讀到新資料
  call(L, 'cubSave', { name: '測試小狼乙', squad: '', joinDate: '2025-04-01' });
  assert.equal(call(L, 'cubList').cubs.length, 2);
  // 日期：從暫存讀回來還是日期（入團日、登入時間）
  const joined = call(L, 'cubList').cubs.map((c) => c.joinDate).sort();
  assert.deepEqual(joined, ['2025-03-01', '2025-04-01']);
  const rows = env.ctx.readRows_('帳號');
  assert.ok(rows[0][6] instanceof env.ctx.Date || Object.prototype.toString.call(rows[0][6]) === '[object Date]', '建立時間還是日期');
});

test('暫存：別人寫入時正在讀的舊資料不會被當成新的（版本號保護）', () => {
  const env = loadGas();
  env.flags.sheetCache = true;
  env.ctx.setupCore_();
  const name = '小狼名單';
  env.ctx.clearAllCaches_();
  // 甲請求：開始時拿到版本，讀到「舊」資料
  env.ctx.DB_CACHE_ = {}; env.ctx.CACHE_META_ = null;
  const tag = env.ctx.cacheTagBeforeRead_(name); // 讀試算表之前拿到的版本號
  const old = env.ctx.sheet_(name).getRange(1, 1, 1, 13).getValues();
  // 乙請求：寫入並換版本
  env.ctx.CACHE_META_ = null;
  env.ctx.appendRows_(name, [['C9', '測試小狼丙', '', '2025-01-01', '', 'X', 1, '在團']]);
  // 甲把舊資料放進暫存（帶的是舊版本）
  env.ctx.cachePut_(name, old, tag);
  // 之後的請求不能拿到甲的舊資料
  env.ctx.DB_CACHE_ = {}; env.ctx.CACHE_META_ = null;
  const rows = env.ctx.readRows_(name);
  assert.ok(rows.some((x) => x[0] === 'C9'), '要讀到新寫入的那一列');
});

test('暫存：很大的分頁分段存，讀回來一樣；直接編輯試算表後（onEdit）不會讀到舊的', () => {
  const env = loadGas();
  env.flags.sheetCache = true;
  env.ctx.setupCore_();
  const big = [];
  for (let i = 0; i < 3000; i++) big.push(['C' + i, 'P-羚羊-1', '2026-01-01', 'ACC', '很長的備註'.repeat(3), '', '']);
  env.ctx.appendRows_('完成紀錄', big);
  env.ctx.DB_CACHE_ = {}; env.ctx.CACHE_META_ = null;
  const first = env.ctx.readRows_('完成紀錄');
  env.ctx.DB_CACHE_ = {}; env.ctx.CACHE_META_ = null;
  const second = env.ctx.readRows_('完成紀錄');
  assert.equal(second.length, 3000);
  assert.deepEqual(second.map((r) => r.join('|')), first.map((r) => r.join('|')));
  // 直接改試算表 → onEdit 清掉
  env.sheet('完成紀錄').getRange(2, 1, 1, 1).setValues([['CHANGED']]);
  env.ctx.onEdit({});
  env.ctx.DB_CACHE_ = {}; env.ctx.CACHE_META_ = null;
  assert.equal(env.ctx.readRows_('完成紀錄')[0][0], 'CHANGED');
});

test('暫存：分段時不會把表情符號切壞', () => {
  const env = loadGas();
  env.flags.sheetCache = true;
  env.ctx.setupCore_();
  const content = ('🐾'.repeat(3) + 'a').repeat(17000); // 很長、而且表情符號會落在分段的地方（每組 7 個字元，分段點會切到表情符號）
  env.ctx.appendRows_('公告', [['N1', '標題', content, '否', '', 'ACC', new Date(), '顯示', '全團']]);
  env.ctx.DB_CACHE_ = {}; env.ctx.CACHE_META_ = null;
  env.ctx.readRows_('公告');
  // 模擬環境的暫存和真實的一樣以 UTF-8 存：不成對的半個表情符號會變成「�」
  env.ctx.DB_CACHE_ = {}; env.ctx.CACHE_META_ = null;
  const back = env.ctx.readRows_('公告').find((r) => r[0] === 'N1');
  assert.equal(back[2], content);
});
