// 暫停 LINE 官方帳號（SPEC 附錄第 122 點）：設定「使用 LINE 官方帳號」＝否（預設）時，
// 網站不提供連結 LINE、系統不傳任何 LINE 訊息（推播、回覆、選單安裝都不做）。測試資料一律虛構。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGas } = require('./gas-mock.js');

const KEY = '使用 LINE 官方帳號';

function world() {
  const env = loadGas();
  env.props.LINE_MESSAGING_TOKEN = 'test-token'; // token 還在，但設定是「否」
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '團長' }).token;
  const cub = call(L, 'cubSave', { name: '測試小狼甲', squad: '', joinDate: '2025-03-01' });
  const v = env.api({ action: 'consentText' }).version;
  const P = env.api({ action: 'register', code: cub.code, childName: '測試小狼甲', username: 'parent01', password: 'parentpass1', nickname: '甲媽媽', consentVersion: v }).token;
  return { env, call, L, P, cubId: cub.cubId };
}
const lineCalls = (env) => env.sent.filter((x) => /api(-data)?\.line\.me/.test(x.url));
const say = (env, text, userId) => env.ctx.doPost({ parameter: { key: env.props.WEBHOOK_KEY }, postData: { contents: JSON.stringify({ events: [{ type: 'message', message: { type: 'text', text }, source: { type: 'user', userId }, replyToken: 'rt' }] }) } });

test('預設不使用 LINE 官方帳號：設定分頁有這一列、值是「否」', () => {
  const { env, call, L } = world();
  const row = env.rows('設定').find((r) => r[0] === KEY);
  assert.ok(row, 'setup 會補上這一列');
  assert.equal(row[1], '否');
  assert.equal(call(L, 'me').lineOn, false);
});

test('暫停時：不能連結 LINE、後台不提醒連結、不傳任何 LINE 訊息', () => {
  const { env, call, L, P, cubId } = world();
  assert.equal(call(L, 'lineLinkStart').ok, false, '管理員不能取得配對碼');
  assert.match(call(L, 'lineLinkStart').message, /暫停/);
  assert.equal(call(P, 'parentLineStart').ok, false, '家長不能取得配對碼');
  const al = call(L, 'adminHome').alerts;
  assert.equal(al.noLineAdmin, false, '不提醒「還沒有管理員連結 LINE」');
  assert.equal(al.lineQuota, null, '不查推播額度');
  // 有人在官方帳號傳訊息：不回覆
  say(env, '進度', 'Ustranger');
  say(env, '123456', 'Ustranger');
  // 有團員達標、每日排程：不推播
  const eco = env.rows('項目總表').filter((r) => r[2] === '環保' && !r[7]).map((r) => r[0]);
  call(L, 'signoff', { cubIds: [cubId], itemIds: eco, date: '2026-10-01' });
  env.ctx.runDaily_();
  // 試算表選單安裝圖文選單：說明已暫停、不呼叫 LINE
  env.ctx.menuInstallRichMenu();
  assert.match(env.ui.alerts.at(-1), /暫停|不使用/);
  assert.equal(lineCalls(env).length, 0, '完全沒有呼叫 LINE');
});

test('改成「是」之後一切照舊', () => {
  const { env, call, L } = world();
  assert.equal(call(L, 'settingsSave', { changes: { [KEY]: '是' } }).ok, true);
  assert.equal(call(L, 'me').lineOn, true);
  assert.match(String(call(L, 'lineLinkStart').code), /^\d{6}$/);
  assert.equal(call(L, 'adminHome').alerts.noLineAdmin, true);
  say(env, '進度', 'Ustranger');
  assert.ok(lineCalls(env).some((x) => /reply/.test(x.url)), '關鍵字會回覆');
});
