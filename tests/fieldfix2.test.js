// 模擬環境以各角色實測找到的問題（SPEC 附錄第 106 點）：後端的部分。測試資料一律虛構。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadGas } = require('./gas-mock.js');

const ROOT = path.join(__dirname, '..');

function world() {
  const env = loadGas(); // 模擬時間 2026-11-14
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
  const made = env.ctx.ensureDefaultAdmin_();
  const O = env.api({ action: 'login', username: made.username, password: made.password }).token;
  const inv = call(O, 'inviteCreate', { section: '童軍', role: '團長', title: '團長', name: '童軍團長' });
  const S = env.api({ action: 'register', code: inv.code, childName: '', username: 'scoutlead', password: 'scoutpass1', nickname: '童軍團長' }).token;
  const v = env.api({ action: 'consentText' }).version;
  call(L, 'squadSave', { type: 'add', name: '一小隊' });
  return { env, call, L, O, S, v };
}

test('第 5 項：「從已註冊的帳號指定」只列和自己分團有關、已通過審核的帳號；後端就過濾，不只是畫面藏起來', () => {
  const { env, call, L, O, S, v } = world();
  // 小狼的家長
  const wolf = call(L, 'cubSave', { name: '測試小狼甲', squad: '一小隊', joinDate: '2025-01-01' });
  env.api({ action: 'register', code: wolf.code, childName: '測試小狼甲', username: 'wolfmom', password: 'wolfmompass1', nickname: '小狼媽媽', consentVersion: v });
  // 童軍的家長，以及他幫孩子建的「童軍本人」帳號（稱呼是孩子全名）
  const scout = call(S, 'cubSave', { name: '測試童軍甲', joinDate: '2025-01-01' });
  const P = env.api({ action: 'register', code: scout.code, childName: '測試童軍甲', username: 'scoutmom', password: 'scoutmompass1', nickname: '童軍媽媽', consentVersion: v }).token;
  assert.ok(call(P, 'parentCreateScoutAccount', { cubId: scout.cubId, username: 'kid_scout', password: 'kidpass12', nickname: '測試童軍甲' }).username);
  // 還在審核中的申請（沒有任何綁定）
  env.api({ action: 'register', identity: '服務員', username: 'pending01', password: 'pendingpass1', nickname: '審核中的人', consentVersion: v });

  const names = (tok) => call(tok, 'adminCandidates', { q: '' }).accounts.map((a) => a.username).sort();
  const wolfList = names(L);
  assert.ok(wolfList.includes('wolfmom'), '自己分團的家長要列出來');
  assert.ok(!wolfList.includes('scoutmom'), '其他分團的家長不列');
  assert.ok(!wolfList.includes('kid_scout'), '童軍本人帳號不列');
  assert.ok(!wolfList.includes('pending01'), '審核中的帳號不列');
  assert.ok(wolfList.includes('scoutlead'), '其他分團已經是管理員的人可以列（兼任）');
  // 回傳只有帳號、稱呼與帳號ID
  call(L, 'adminCandidates', { q: '' }).accounts.forEach((a) => assert.deepEqual(Object.keys(a).sort(), ['accountId', 'nickname', 'username']));
  // 最高管理員（總團）例外：看得到全部，但未成年的童軍本人帳號一律不列
  const all = names(O);
  ['wolfmom', 'scoutmom', 'pending01'].forEach((u) => assert.ok(all.includes(u), u));
  assert.ok(!all.includes('kid_scout'), '未成年本人帳號誰都不列');
  // 用稱呼搜尋也一樣擋得住
  assert.deepEqual(call(L, 'adminCandidates', { q: '測試童軍' }).accounts, []);
});

test('第 6 項：讀名單的 API 一樣檢查權限（服務員不能做個資處理）', () => {
  const { env, call, O } = world();
  const help = call(O, 'inviteCreate', { section: '小狼', role: '服務員', name: '小狼服務員' });
  const A = env.api({ action: 'register', code: help.code, childName: '', username: 'helper01', password: 'helperpass1', nickname: '小狼服務員' }).token;
  assert.equal(call(A, 'privacyPreview', { cubId: 'C001', mode: 'anonymize' }).code, 'FORBIDDEN');
  assert.equal(call(A, 'privacyExecute', { cubId: 'C001', mode: 'anonymize' }).code, 'FORBIDDEN');
});

test('第 7 項：出席 0 次的期別不能申請成績紅章（家長畫面也擋，後端再擋一次）', () => {
  const { env, call, L, v } = world();
  const k = call(L, 'cubSave', { name: '測試小狼乙', squad: '一小隊', joinDate: '2025-01-01' });
  const P = env.api({ action: 'register', code: k.code, childName: '測試小狼乙', username: 'mom02', password: 'mom02pass12', nickname: '測試媽媽', consentVersion: v }).token;
  const r0 = call(P, 'honorApply', { cubId: k.cubId, type: '成績', count: 3 });
  assert.equal(r0.code, 'BAD_INPUT');
  assert.match(r0.message, /出席/);
  // 出席一次之後就可以
  call(L, 'meetingSave', { lines: '2026-11-07 團集會' });
  const mid = env.rows('集會行事曆').filter((x) => x[1] === '2026-11-07').pop()[0];
  call(L, 'attendanceSave', { meetingId: mid, marks: { [k.cubId]: '出席' } });
  assert.ok(call(P, 'honorApply', { cubId: k.cubId, type: '成績', count: 3 }).id);
});

test('第 15 項：活動的繳費方式存在「活動」第 18 欄；登入後的活動清單看得到，公開資料不帶', () => {
  const { env, call, L, v } = world();
  const k = call(L, 'cubSave', { name: '測試小狼丙', squad: '一小隊', joinDate: '2025-01-01' });
  const P = env.api({ action: 'register', code: k.code, childName: '測試小狼丙', username: 'mom03', password: 'mom03pass12', nickname: '丙媽媽', consentVersion: v }).token;
  const ev = call(L, 'eventSave', { title: '冬季露營', desc: '兩天一夜', date: '2026-12-20', regStart: '2026-11-01T00:00', regEnd: '2026-12-10T23:59', fee: 500, questions: [], payInfo: '集會時交給團長\n或轉帳（帳號請私訊）' });
  assert.ok(ev.id, JSON.stringify(ev));
  assert.equal(env.rows('活動').find((r) => r[0] === ev.id)[17], '集會時交給團長\n或轉帳（帳號請私訊）');
  assert.equal(call(P, 'eventList').events.find((e) => e.id === ev.id).payInfo, '集會時交給團長\n或轉帳（帳號請私訊）');
  assert.equal(call(L, 'eventAdminList').events.find((e) => e.id === ev.id).payInfo, '集會時交給團長\n或轉帳（帳號請私訊）');
  const pub = env.api({ action: 'siteInfo' }).events.find((e) => e.id === ev.id);
  assert.ok(pub && !('payInfo' in pub), '公開資料不帶繳費方式');
  // 修改時沒帶就清空；500 字以內
  call(L, 'eventSave', { id: ev.id, title: '冬季露營', desc: '兩天一夜', date: '2026-12-20', regStart: '2026-11-01T00:00', regEnd: '2026-12-10T23:59', fee: 500, questions: [], payInfo: 'x'.repeat(800) });
  assert.equal(env.rows('活動').find((r) => r[0] === ev.id)[17].length, 500);
});

test('第 13 項：童軍初級的晉級條件分清楚「直接入團」與「由幼童軍升團」兩種', () => {
  const csv = fs.readFileSync(path.join(ROOT, 'data/sections/級別與章說明.csv'), 'utf8').split('\n').find((l) => /^童軍、行義,初級,/.test(l));
  assert.match(csv, /（直接入團）凡年滿11歲/);
  assert.match(csv, /（由幼童軍升團）幼童軍升團後/);
});

test('第 16 項：官網每頁有 favicon 與分享預覽（og:title、og:description、og:image），根目錄有 favicon.ico', () => {
  const { pages, render } = require('../tools/site-build.js');
  pages().forEach((p) => {
    const h = render(p);
    assert.match(h, /<link rel="icon"[^>]+web\/icons\/icon-192\.png/, p.dir);
    assert.match(h, /<meta property="og:title" content="[^"]+">/, p.dir);
    assert.match(h, /<meta property="og:description" content="[^"]+">/, p.dir);
    assert.match(h, /<meta property="og:image" content="https:\/\/[^"]+\/web\/icons\/icon-512\.png">/, p.dir);
  });
  const ico = fs.readFileSync(path.join(ROOT, 'site/favicon.ico'));
  assert.deepEqual([ico.readUInt16LE(0), ico.readUInt16LE(2), ico.readUInt16LE(4)], [0, 1, 1], 'ICO 檔頭');
  assert.equal(ico.slice(22, 26).toString('latin1'), '\x89PNG');
});

test('三處版本號一致（gas/Config.js、web/index.html、dist/）', () => {
  const ver = (f, re) => (fs.readFileSync(path.join(ROOT, f), 'utf8').match(re) || [])[1];
  const g = ver('gas/Config.js', /^var APP_VERSION = '([^']+)';/m);
  assert.equal(ver('web/index.html', /^const APP_VERSION = '([^']+)';/m), g);
  assert.equal(ver('dist/Code.gs', /^var APP_VERSION = '([^']+)';/m), g);
  assert.equal(ver('dist/Index.html', /^const APP_VERSION = '([^']+)';/m), g);
});

test('第 5 項（方案 A 的主流程）：剛註冊的服務員不會出現在「從已註冊的帳號指定」，但團長在帳號申請核准後就是服務員，之後也找得到', () => {
  const { env, call, L, S, v } = world();
  env.api({ action: 'register', identity: '服務員', staffSection: '小狼', username: 'newhelper', password: 'newhelperpass1', nickname: '新來的服務員', consentVersion: v });
  const names = () => call(L, 'adminCandidates', { q: '' }).accounts.map((a) => a.username);
  assert.ok(!names().includes('newhelper'), '審核前不列');
  const req = call(L, 'requestList').items.find((x) => x.type === '服務員');
  assert.ok(req, '團長在帳號申請看得到');
  assert.equal(call(L, 'requestApprove', { requestId: req.requestId, name: '新來的服務員' }).ok, true);
  const acc = env.rows('帳號').find((x) => x[1] === 'newhelper')[0];
  assert.ok(env.rows('管理員').some((x) => x[0] === acc && x[2] === '服務員'), '核准後就是服務員');
  assert.ok(!names().includes('newhelper'), '已經是小狼的服務員：小狼團長的清單不重複列');
  assert.ok(call(S, 'adminCandidates', { q: 'newhelper' }).accounts.some((a) => a.username === 'newhelper'), '其他分團（童軍）團長要請他兼任時找得到');
});
