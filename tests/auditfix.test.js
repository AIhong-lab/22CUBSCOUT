// 完整檢查與資安審查（2026-12-18）的必修項目（SPEC 附錄第 125 點）。測試資料一律虛構。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGas } = require('./gas-mock.js');

// ① 註冊防機器人：註冊票＋隱藏欄（模擬環境預設關掉，這裡打開）
function guarded() {
  const env = loadGas({ signupGuard: true });
  env.ctx.setupCore_();
  const v = env.api({ action: 'consentText' }).version;
  const apply = (extra = {}) => env.api({ action: 'register', identity: '家長', childNames: ['測試小狼丙'], childSections: ['小狼'], username: 'mom_test', password: 'mompass123', nickname: '丙媽媽', consentVersion: v, ...extra });
  return { env, apply };
}

test('① 沒有註冊票：不建立帳號，請家長重新整理頁面', () => {
  const { env, apply } = guarded();
  const before = env.rows('帳號').length;
  const r = apply();
  assert.equal(r.ok, false);
  assert.match(r.message, /重新整理/);
  assert.equal(env.rows('帳號').length, before, '沒有新帳號');
});

test('① 拿票後不到 3 秒就送出：退回；等一下再按就可以', () => {
  const { env, apply } = guarded();
  const t = env.api({ action: 'signupTicket' }).ticket;
  assert.match(t, /^[0-9a-f]{24}$/);
  env.advance(1000);
  const fast = apply({ signupTicket: t });
  assert.equal(fast.ok, false);
  assert.match(fast.message, /太快/);
  env.advance(3000);
  const ok = apply({ signupTicket: t });
  assert.ok(ok.token, JSON.stringify(ok));
});

test('① 隱藏的「網站」欄有填字：不建立帳號', () => {
  const { env, apply } = guarded();
  const before = env.rows('帳號').length;
  const t = env.api({ action: 'signupTicket' }).ticket;
  env.advance(5000);
  const r = apply({ signupTicket: t, website: 'http://spam.example' });
  assert.equal(r.ok, false);
  assert.equal(env.rows('帳號').length, before);
  assert.equal(env.rows('註冊申請').length, 0, '沒有申請');
});

test('① 註冊票只能用一次、過 6 小時就失效', () => {
  const { env, apply } = guarded();
  const t = env.api({ action: 'signupTicket' }).ticket;
  env.advance(5000);
  assert.ok(apply({ signupTicket: t }).token);
  const again = apply({ signupTicket: t, username: 'mom_test2' });
  assert.equal(again.ok, false, '同一張票不能再註冊第二個帳號');
  const t2 = env.api({ action: 'signupTicket' }).ticket;
  env.advance(6 * 3600000 + 1000);
  const old = apply({ signupTicket: t2, username: 'mom_test3' });
  assert.equal(old.ok, false);
  assert.match(old.message, /太久/);
});

test('① 羅浮本人註冊也要註冊票', () => {
  const { env } = guarded();
  const rv = env.api({ action: 'consentText', audience: '羅浮本人' }).version;
  const r = env.api({ action: 'register', identity: '羅浮本人', selfName: '測試羅浮甲', username: 'rover_test', password: 'roverpass1', consentVersion: rv });
  assert.equal(r.ok, false);
  assert.match(r.message, /重新整理/);
});

test('① 領票有限速：一分鐘最多 60 張', () => {
  const { env } = guarded();
  let last;
  for (let i = 0; i < 61; i++) last = env.api({ action: 'signupTicket' });
  assert.equal(last.ok, false);
  assert.match(last.message, /稍後再試/);
});

test('① 指令碼屬性 SIGNUP_GUARD=off 可以緊急關掉（模擬環境預設關掉）', () => {
  const env = loadGas();
  assert.equal(env.props.SIGNUP_GUARD, 'off');
  const env2 = loadGas({ signupGuard: true });
  assert.equal(env2.props.SIGNUP_GUARD, undefined, '正式環境沒有這個屬性＝打開');
});

test('① 網頁：註冊表單有隱藏欄、領票、送出時帶票；後端還沒更新時領票失敗也照常送出', () => {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'web', 'index.html'), 'utf8');
  assert.match(html, /name="website"[^>]*tabindex="-1"/, '隱藏欄不能被 Tab 鍵選到');
  assert.match(html, /apiRaw\('signupTicket'\).*\.catch\(\(\) => \{\}\)/, '領不到票（後端還是舊版）不會跳錯誤');
  assert.match(html, /signupTicket: ctx\.signupTicket/);
  assert.match(html, /website: ctx\.website/);
});
