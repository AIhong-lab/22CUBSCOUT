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

// ② 下載的 CSV 擋公式：網頁裡的 csvSafe 拿出來單獨測
function webFn(name) {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'web', 'index.html'), 'utf8');
  const m = html.match(new RegExp('^const ' + name + ' = .*;$', 'm'));
  assert.ok(m, '網頁要有 ' + name);
  return { fn: new Function(m[0] + '\nreturn ' + name + ';')(), html };
}

test('② CSV：= + - @ Tab 開頭的文字前面加 \'，數字與負數照舊', () => {
  const { fn: csvSafe } = webFn('csvSafe');
  assert.equal(csvSafe('=HYPERLINK("http://x","點我")'), '\'=HYPERLINK("http://x","點我")');
  assert.equal(csvSafe('+886912'), "'+886912");
  assert.equal(csvSafe('-1+cmd'), "'-1+cmd");
  assert.equal(csvSafe('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(csvSafe('\t=1'), "'\t=1");
  assert.equal(csvSafe('-'), '-', '只有一個減號（空白欄）照舊');
  assert.equal(csvSafe('-3'), '-3');
  assert.equal(csvSafe(-3), '-3');
  assert.equal(csvSafe(0), '0');
  assert.equal(csvSafe(null), '');
  assert.equal(csvSafe('測試小狼甲'), '測試小狼甲');
});

test('② 網頁所有自己組 CSV 的地方都經過 csvSafe；匯入時拿掉匯出加的 \'', () => {
  const { fn: unguardCell, html } = webFn('unguardCell');
  assert.match(html, /function downloadCsv\(filename, rows\) \{\n  const csv = rows\.map\(\(r\) => r\.map\(\(v\) => \{ const t = csvSafe\(v\);/);
  assert.match(html, /lines\.map\(\(r\) => r\.map\(\(v\) => '"' \+ csvSafe\(v \|\| ''\)/);
  assert.equal(unguardCell("'=1"), '=1');
  assert.equal(unguardCell("'abc"), "'abc", '一般的撇號不動');
  assert.match(html, /row\.push\(unguardCell\(cell\.trim\(\)\)\)/);
});

// ③ 操作日誌與稱呼擋公式
test('③ 稱呼不能用 = + - @ 開頭（註冊與修改稱呼都擋）', () => {
  const env = loadGas();
  const r = env.ctx.setupCore_();
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '團長' }).token;
  const bad = env.api({ action: 'updateNickname', token: L, nickname: '=IMPORTXML("http://x","a")' });
  assert.equal(bad.ok, false);
  assert.match(bad.message, /開頭/);
  for (const c of ['+', '-', '@']) assert.equal(env.ctx.Logic.validateNickname(c + '媽媽').ok, false, c);
  assert.equal(env.ctx.Logic.validateNickname('王小明媽媽').ok, true);
  const v = env.api({ action: 'consentText' }).version;
  const reg = env.api({ action: 'register', identity: '家長', childNames: ['測試小狼丁'], childSections: ['小狼'], username: 'mom_eq', password: 'mompass123', nickname: '=1+1', consentVersion: v });
  assert.equal(reg.ok, false);
  assert.match(reg.message, /開頭/);
});

test('③ 操作日誌的文字欄都是純文字（寫進去的等號不會變成公式）', () => {
  const env = loadGas();
  env.ctx.setupCore_();
  env.ctx.logOp_('U0001', '修改稱呼', 'someone', '舊', '=HYPERLINK("http://x.example")');
  const cols = env.sheet('操作日誌').textCols;
  for (const c of [2, 3, 4, 5, 6]) assert.ok(cols.has(c), '第 ' + c + ' 欄');
});

test('③ 更新舊的列時，文字欄寫入等號開頭的字會先設成純文字', () => {
  const env = loadGas();
  const r = env.ctx.setupCore_();
  env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '團長' });
  const sh = env.sheet('帳號');
  sh.textCols.clear(); // 模擬附錄第 78 點以前建立、還沒設純文字的舊列
  const row = sh.getRange(2, 1, 1, sh.getLastColumn()).getValues()[0];
  row[2] = '=1+1';
  env.ctx.updateRows_('帳號', [{ row: 2, values: row }]);
  assert.ok(sh.textCols.has(3), '稱呼欄變成純文字');
  assert.ok(!sh.textCols.has(4), '其他欄不動');
});

// ④（必修第 1 項）公開資料的權限由後端擋
function permEnv() {
  const env = loadGas();
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '團長' }).token;
  call(L, 'noticeSave', { title: '測試公告', content: '測試內容', target: '全團' });
  const set = (id, level) => { const s = call(L, 'permSettingsSave', { updates: [{ id, level }] }); assert.equal(s.ok, true, JSON.stringify(s)); };
  return { env, call, L, set };
}

test('① 公佈欄設成「已登入」：訪客拿不到公告，登入的人拿得到', () => {
  const { env, call, L, set } = permEnv();
  assert.ok(env.api({ action: 'notices' }).notices.length >= 1, '預設公開');
  set('pub_notices', '已登入');
  assert.equal(env.api({ action: 'notices' }).notices.length, 0, '訪客');
  assert.equal(env.api({ action: 'siteInfo', bundle: true }).notices.length, 0, '一趟拿齊的也擋');
  assert.equal(env.api({ action: 'publicHome' }).notices.length, 0);
  assert.ok(call(L, 'notices').notices.length >= 1, '登入的人');
  assert.equal(call('壞掉的登入', 'notices').notices.length, 0, '登入過期當成訪客，不會出錯');
});

test('① 行事曆、簡介、進程、技能章設成「僅管理員」或「停用」：訪客拿不到', () => {
  const { env, set } = permEnv();
  set('pub_calendar', '僅管理員');
  set('pub_about', '停用');
  const s = env.api({ action: 'siteInfo' });
  assert.deepEqual(s.meetings, []);
  assert.deepEqual(s.events, []);
  assert.equal(s.calendar, null);
  assert.equal(s.activity, '');
  assert.equal(s.about, '');
  const h = env.api({ action: 'publicHome' }).site;
  assert.deepEqual(h.meetings, []);
  assert.equal(h.about, '');
  const full = (() => { const e2 = loadGas(); e2.ctx.setupCore_(); return e2.api({ action: 'catalog' }); })();
  assert.ok(full.units.some((u) => u.category === '進程') && full.units.some((u) => u.category === '技能章'));
  set('pub_progress', '停用');
  let c = env.api({ action: 'catalog' });
  assert.ok(c.units.length && c.units.every((u) => u.category === '技能章'), '只剩技能章');
  set('pub_progress', '公開');
  set('pub_badges', '已登入');
  c = env.api({ action: 'catalog' });
  assert.ok(c.units.length && c.units.every((u) => u.category === '進程'), '只剩進程');
});

test('① 網頁由 Apps Script 直接提供時，內嵌的首頁資料也照權限', () => {
  const { env, set } = permEnv();
  set('pub_notices', '停用');
  set('pub_badges', '停用');
  const b = env.ctx.bootData_();
  assert.equal(b.notices.length, 0);
  assert.ok(b.catalog.units.every((u) => u.category !== '技能章'));
});

test('① 全部公開（預設）時，公開資料跟原本一樣、不用查登入', () => {
  const { env, call, L } = permEnv();
  const a = env.api({ action: 'siteInfo', bundle: true });
  assert.ok(a.notices.length >= 1);
  assert.equal(JSON.stringify(call(L, 'catalog').units), JSON.stringify(env.api({ action: 'catalog' }).units));
});

// ⑤ 註冊教學寫清楚收集哪些資料（要和 docs/PRIVACY.md 一致）
test('⑤ 註冊教學「網站會收集哪些資料？」列出出席、請假與活動報名，沒有說「只有」', () => {
  const page = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'site', 'join', 'register', 'index.html'), 'utf8');
  const m = page.match(/<dt>網站會收集哪些資料？<\/dt><dd>(.*?)<\/dd>/);
  assert.ok(m);
  for (const w of ['分團', '小隊', '入團日期', '進程', '出席', '請假', '報名活動', '個資說明']) assert.ok(m[1].includes(w), w);
  assert.ok(!/只有帳號/.test(m[1]));
  const privacy = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'docs', 'PRIVACY.md'), 'utf8');
  for (const w of ['小隊', '入團日期', '出席', '請假', '活動報名']) assert.ok(privacy.includes(w), '個資說明本來就有：' + w);
});

// ⑥ LINE 官方帳號暫停（附錄第 122 點）：註冊教學不叫家長連結 LINE
test('⑥ 註冊教學（圖解與 A4 列印版）沒有「連結 LINE」', () => {
  const fs = require('node:fs'), path = require('node:path');
  for (const f of ['join/register/index.html', 'join/register/print/index.html']) {
    const page = fs.readFileSync(path.join(__dirname, '..', 'site', f), 'utf8');
    assert.ok(!/連結 (22 團 )?LINE/.test(page), f);
    assert.ok(!/LINE 官方帳號/.test(page), f);
  }
});

// ⑦ 後台沒填聯絡方式時，新家長不會看到「先和我們聯絡」卻找不到人
test('⑦ 沒有聯絡方式時：加入步驟、註冊教學改寫團集會找團長；A4 那格請團長手寫；FB 卡片預設藏著', () => {
  const fs = require('node:fs'), path = require('node:path');
  const page = (f) => fs.readFileSync(path.join(__dirname, '..', 'site', f), 'utf8');
  const js = fs.readFileSync(path.join(__dirname, '..', 'site', 'assets', 'site.js'), 'utf8');
  const join = page('join/index.html'), reg = page('join/register/index.html'), print = page('join/register/print/index.html'), home = page('index.html');
  for (const [f, p] of [['join', join], ['register', reg]]) {
    assert.ok(!p.includes('先和我們聯絡'), f + ' 沒有「先和我們聯絡」');
    assert.ok(p.includes('團集會時直接找團長'), f + ' 有團集會找團長');
    assert.ok(p.includes('「行事曆」頁'), f + ' 指到行事曆（純文字，附錄第 121 點不做小連結）');
  }
  assert.match(print, /<div class="ask"><p id="printAsk">有問題請找（請手寫聯絡方式）：<\/p><div id="printContact" class="text" hidden><\/div><\/div>/);
  assert.match(home, /<a class="card" id="fbLink" href="about\/" hidden>FB 粉絲專頁<\/a>/, 'FB 卡片讀到網址才顯示');
  assert.match(js, /fbA\.hidden = false/);
  assert.match(js, /#printContact/);
  assert.match(js, /set\('#printAsk', '有問題請找：'\)/);
});
