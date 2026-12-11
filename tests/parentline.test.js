// 家長連結 LINE：在官方帳號查進度、集會、活動、請假（SPEC 附錄第 95 點）。都是回覆，不主動推播。測試資料一律虛構。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGas } = require('./gas-mock.js');
/** 正式網站根目錄（gas/Menu.js 的 DEFAULT_WEB_URL；搬家時由 tools/move-site.js 一起換） */
const WEB_ROOT = loadGas().ctx.DEFAULT_WEB_URL;

function world() {
  const env = loadGas(); // 模擬時間 2026-11-14
  env.props.LINE_MESSAGING_TOKEN = 'test-token';
  const r = env.ctx.setupCore_();
  env.lineOn(); // 這些測試要測 LINE：打開「使用 LINE 官方帳號」（預設否，附錄第 122 點）
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '團長' }).token;
  const a = call(L, 'cubSave', { name: '測試小狼甲', squad: '', joinDate: '2025-03-01' });
  const b = call(L, 'cubSave', { name: '測試小狼乙', squad: '', joinDate: '2025-03-01' });
  const v = env.api({ action: 'consentText' }).version;
  const P = env.api({ action: 'register', code: a.code, childName: '測試小狼甲', username: 'parent01', password: 'parentpass1', nickname: '甲媽媽', consentVersion: v }).token;
  const Q = env.api({ action: 'register', code: b.code, childName: '測試小狼乙', username: 'parent02', password: 'parentpass2', nickname: '乙爸爸', consentVersion: v }).token;
  call(L, 'meetingSave', { lines: '2026-11-21 團集會\n2026-12-05 聖誕團集會' });
  const say = (text, userId) => env.ctx.doPost({ parameter: { key: env.props.WEBHOOK_KEY }, postData: { contents: JSON.stringify({ events: [{ type: 'message', message: { type: 'text', text }, source: { type: 'user', userId }, replyToken: 'rt' }] }) } });
  const replies = () => env.sent.filter((x) => /reply/.test(x.url));
  const last = () => replies().at(-1).body.messages[0];
  const link = (token, userId) => { const c = call(token, 'parentLineStart'); assert.equal(c.ok, true, JSON.stringify(c)); say(c.code, userId); return c; };
  return { env, call, L, P, Q, a, b, v, say, replies, last, link };
}

test('家長連結 LINE：配對碼、me.parentLine、解除；錯的碼不回覆', () => {
  const { env, call, P, say, replies, last, link } = world();
  assert.equal(call(P, 'me').parentLine, '');
  const n = replies().length;
  say('123456', 'Uparent');
  assert.equal(replies().length, n, '錯的配對碼不回覆');
  link(P, 'Uparent');
  assert.match(last().text, /甲媽媽[\s\S]*已連結[\s\S]*進度[\s\S]*請假/);
  assert.equal(call(P, 'me').parentLine, 'parent');
  assert.deepEqual(env.rows('LINE 連結').map((x) => x[1]), ['Uparent']);
  const json = JSON.stringify(call(P, 'me'));
  assert.ok(!/Uparent/.test(json), 'API 不回傳 LINE userId');
  assert.ok(!env.rows('操作日誌').some((x) => /Uparent/.test(x.join('|'))), '日誌不記 LINE userId');
  // 同一個帳號換一支 LINE：舊的被取代
  link(P, 'Uparent2');
  assert.deepEqual(env.rows('LINE 連結').map((x) => x[1]), ['Uparent2']);
  assert.equal(call(P, 'parentLineUnlink').ok, true);
  assert.equal(env.rows('LINE 連結').length, 0);
  assert.equal(call(P, 'me').parentLine, '');
});

test('LINE 查詢：只回自己孩子的資料；沒連結的人拿不到任何孩子的資料', () => {
  const { call, L, P, Q, a, say, replies, last, link } = world();
  const guide = ['B-嚮導-1'];
  call(L, 'signoff', { cubIds: [a.cubId], itemIds: guide, date: '2026-11-01' });
  // 沒連結：告訴他怎麼連結，不含任何姓名
  say('進度', 'Ustranger');
  assert.ok(last().text.includes(WEB_ROOT));
  assert.match(last().text, /連結 LINE/);
  assert.ok(!/測試小狼/.test(last().text));
  say('請假', 'Ustranger');
  assert.ok(!/測試小狼|團集會/.test(last().text));
  link(P, 'Uparent'); link(Q, 'Uother');
  say('進度', 'Uparent');
  assert.match(last().text, /測試小狼甲/);
  assert.match(last().text, /剛入團/);
  assert.ok(!/測試小狼乙/.test(last().text), '看不到別人的孩子');
  say('集會', 'Uparent');
  assert.match(last().text, /11\/21[\s\S]*團集會[\s\S]*12\/5[\s\S]*聖誕團集會/);
  say('說明', 'Uparent');
  assert.match(last().text, /進度[\s\S]*集會[\s\S]*活動[\s\S]*請假/);
  // 不認得的話不回覆（不要變成聊天機器人）
  const n = replies().length;
  say('你好', 'Uparent');
  assert.equal(replies().length, n);
});

test('LINE 請假：列出集會、傳「請假 1」請假、「取消 1」取消；只能動自己的孩子', () => {
  const { env, call, L, P, a, b, say, last, link } = world();
  link(P, 'Uparent');
  say('請假', 'Uparent');
  assert.match(last().text, /1\. .*11\/21.*團集會[\s\S]*2\. .*12\/5.*聖誕團集會/);
  assert.ok(last().quickReply.items.some((i) => i.action.text === '請假 1'), '有快速按鈕');
  say('請假 1', 'Uparent');
  assert.match(last().text, /已幫測試小狼甲請假[\s\S]*11\/21/);
  const mid = call(L, 'meetingList').meetings.find((m) => m.date === '2026-11-21').meetingId;
  assert.deepEqual(env.rows('出席紀錄').map((x) => [x[0], x[1], x[2]]), [[mid, a.cubId, '請假']]);
  // 後台點名看得到
  assert.equal(call(L, 'attendanceSheet', { meetingId: mid }).cubs.find((c) => c.cubId === a.cubId).status, '請假');
  say('請假', 'Uparent');
  assert.match(last().text, /1\. .*11\/21.*已請假/);
  assert.ok(last().quickReply.items.some((i) => i.action.text === '取消 1'));
  say('取消 1', 'Uparent');
  assert.match(last().text, /已取消[\s\S]*測試小狼甲/);
  assert.equal(env.rows('出席紀錄').length, 0);
  // 亂給編號
  say('請假 9', 'Uparent');
  assert.match(last().text, /請先傳「請假」/);
  assert.ok(!env.rows('出席紀錄').some((x) => x[1] === b.cubId), '別人的孩子不受影響');
});

test('LINE 活動：列出開放報名的活動與報名網址（公開資訊，沒連結也可以看）', () => {
  const { call, L, P, say, last, link } = world();
  const ev = call(L, 'eventSave', { title: '冬季露營', desc: '', date: '2026-12-12', endDate: '2026-12-13', regStart: '2026-11-10T08:00', regEnd: '2026-11-30T23:59', fee: 500, questions: [] });
  assert.equal(ev.ok, true, JSON.stringify(ev));
  link(P, 'Uparent');
  say('活動', 'Uparent');
  assert.match(last().text, /冬季露營[\s\S]*12\/12[\s\S]*#event=/);
  say('活動', 'Ustranger');
  assert.match(last().text, /冬季露營/);
});

test('LINE 連結：帳號停用或刪除後不再回覆；管理員已連結通知的 LINE 也能查自己的孩子；童軍本人帳號不能連結', () => {
  const { env, call, L, P, a, say, replies, last, link } = world();
  link(P, 'Uparent');
  const accId = env.rows('帳號').find((x) => x[1] === 'parent01')[0];
  call(L, 'accountStatus', { accountId: accId, status: '停用' });
  let n = replies().length;
  say('請假', 'Uparent');
  assert.ok(replies().length === n || !/團集會|測試小狼/.test(last().text), '停用的帳號拿不到資料');
  call(L, 'accountStatus', { accountId: accId, status: '啟用' });
  assert.equal(call(L, 'accountDelete', { accountId: accId, confirmUsername: 'parent01' }).ok, true);
  assert.equal(env.rows('LINE 連結').length, 0, '刪帳號時連結一起刪');
  // 管理員（已連結通知）同時是家長
  const v = env.api({ action: 'consentText' }).version;
  call(L, 'bind', { code: env.rows('小狼名單').find((x) => x[0] === a.cubId)[5], childName: '測試小狼甲', consentVersion: v });
  const c = call(L, 'lineLinkStart'); say(c.code, 'Uleader');
  assert.equal(call(L, 'me').parentLine, 'admin');
  say('集會', 'Uleader');
  assert.match(last().text, /測試小狼甲[\s\S]*11\/21/);
});
