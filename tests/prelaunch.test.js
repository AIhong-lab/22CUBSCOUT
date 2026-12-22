// 上線前試用第二批（SPEC 附錄第 115 點）：分團團長產生臨時碼、官網四項資訊、審核時間文字、先註冊後匯入不重複。測試資料一律虛構。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadGas } = require('./gas-mock.js');
const Logic = require('../gas/Logic.js');

const ROOT = path.join(__dirname, '..');

function world(opt) {
  const env = loadGas(opt);
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
  const made = env.ctx.ensureDefaultAdmin_();
  const O = env.api({ action: 'login', username: made.username, password: made.password }).token;
  call(L, 'squadSave', { type: 'add', name: '一小隊' });
  const v = env.api({ action: 'consentText' }).version;
  const reg = (u, names, sec = '小狼') => env.api({ action: 'register', identity: '家長', childNames: names, childSections: names.map(() => sec), username: u, password: u + 'pass12', nickname: u, consentVersion: v, agree: true });
  const login = (u, p) => env.api({ action: 'login', username: u, password: p || u + 'pass12' }).token;
  const viaInvite = (data, u) => {
    const inv = call(O, 'inviteCreate', data);
    return env.api({ action: 'register', code: inv.code, childName: '', username: u, password: u + 'pass12', nickname: u }).token;
  };
  return { env, call, L, O, v, reg, login, viaInvite };
}

test('A：分團團長可以替自己分團的家長、服務員產生臨時碼；不能碰其他分團、團長、總團', () => {
  const { env, call, L, O, reg, login, viaInvite } = world();
  assert.equal(reg('mom01', ['測試小狼甲']).ok, true);          // 小狼家長（還在審核中也算）
  assert.equal(reg('mom02', ['測試稚齡乙'], '稚齡').ok, true);  // 稚齡家長
  const H = viaInvite({ section: '小狼', role: '服務員', name: '測試服務員' }, 'helper01');
  const BL = viaInvite({ section: '稚齡', role: '團長', name: '測試稚齡團長' }, 'beaver01');
  const C = viaInvite({ role: '總團', title: '團部' }, 'central01');
  assert.ok(H && BL && C);
  const all = call(O, 'accountList');
  assert.equal(all.scope, 'all');
  const idOf = (u) => all.accounts.find((x) => x.username === u).accountId;

  // 小狼團長：只看到小狼的家長與服務員
  const mine = call(L, 'accountList');
  assert.equal(mine.ok, true, JSON.stringify(mine));
  assert.equal(mine.scope, 'section');
  assert.deepEqual(mine.accounts.map((x) => x.username).sort(), ['helper01', 'mom01']);
  const t = call(L, 'accountTempCode', { accountId: idOf('mom01') });
  assert.equal(t.ok, true, JSON.stringify(t));
  assert.match(t.message, /所有裝置都已登出/);
  assert.equal(call(L, 'accountTempCode', { accountId: idOf('helper01') }).ok, true);
  for (const u of ['mom02', 'beaver01', 'central01', 'admin']) {
    const x = call(L, 'accountTempCode', { accountId: idOf(u) });
    assert.equal(x.code, 'FORBIDDEN', u);
    assert.match(x.message, /請聯絡總團/);
  }
  // 停用、刪除仍只有「帳號管理」
  assert.equal(call(L, 'accountStatus', { accountId: idOf('mom01'), status: '停用' }).code, 'FORBIDDEN');
  assert.equal(call(L, 'accountDelete', { accountId: idOf('mom01'), confirmUsername: 'mom01' }).code, 'FORBIDDEN');
  // 稚齡團長只看到稚齡的家長；服務員不能用
  assert.deepEqual(call(BL, 'accountList').accounts.map((x) => x.username), ['mom02']);
  const H2 = login('helper01'); // helper01 剛被產生臨時碼，原本的登入已失效
  assert.equal(call(H, 'me').code, 'SESSION_EXPIRED');
  assert.equal(call(H2, 'accountList').code, 'FORBIDDEN');
  assert.equal(call(H2, 'accountTempCode', { accountId: idOf('mom01') }).code, 'FORBIDDEN');
  // 總團照舊看全部
  assert.equal(call(C, 'accountList').scope, 'all');
  // 產生臨時碼會讓那個帳號在所有裝置登出
  const P = login('mom02');
  assert.equal(call(P, 'me').ok, true);
  assert.equal(call(BL, 'accountTempCode', { accountId: idOf('mom02') }).ok, true);
  assert.equal(call(P, 'me').code, 'SESSION_EXPIRED');
  // me 的分頁權限帶 tab_tempcode
  assert.equal(call(L, 'me').tabs.tab_tempcode, true);
  assert.equal(call(H2, 'me').tabs.tab_tempcode, false);
  assert.ok(env.rows('操作日誌').some((r) => r[2] === '產生臨時碼'));
});

test('A：已架設的系統（權限設定分頁沒有這一列）直接用預設；權限設定可以把它關掉', () => {
  const { env, call, L, O, reg } = world();
  reg('mom01', ['測試小狼甲']);
  // 模擬舊版 setup 產生的權限設定分頁：真的把試算表裡 tab_tempcode 那一列拿掉（附錄第 116 點）
  const sh = env.ss.getSheetByName('權限設定');
  assert.ok(sh, '有權限設定分頁');
  const before = sh.data.length;
  sh.data = sh.data.filter((r) => !r || r[0] !== 'tab_tempcode');
  assert.equal(sh.data.length, before - 1, '確實拿掉了一列');
  assert.ok(!env.rows('權限設定').some((r) => r[0] === 'tab_tempcode'));
  const rules = Logic.parsePermRules(Logic.defaultPermRows().filter((r) => r[0] !== 'tab_tempcode'), {});
  assert.equal(rules.tab_tempcode.level, '團長');
  // 分團團長預設仍能看本分團帳號、產生臨時碼
  const list = call(L, 'accountList');
  assert.equal(list.ok, true, JSON.stringify(list));
  assert.equal(list.scope, 'section');
  const mom = list.accounts.find((x) => x.username === 'mom01');
  assert.ok(mom);
  const t = call(L, 'accountTempCode', { accountId: mom.accountId });
  assert.equal(t.ok, true, JSON.stringify(t));
  assert.ok(!env.rows('權限設定').some((r) => r[0] === 'tab_tempcode'), '沒有自己補回那一列（不用跑 setup）');
  const save = call(O, 'permSettingsSave', { updates: [{ id: 'tab_tempcode', level: '停用' }] });
  assert.equal(save.ok, true, JSON.stringify(save));
  assert.equal(call(L, 'accountList').code, 'FORBIDDEN');
});

test('A：網頁的帳號頁在分團模式只給臨時碼，並提醒會登出所有裝置', () => {
  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8');
  assert.match(html, /hasTab\('tab_tempcode', L\)/);
  assert.match(html, /產生臨時碼會讓這個帳號在所有裝置登出/);
});

test('8：系統網址只有一個來源（DEFAULT_WEB_URL），臨時碼、通知按鈕、圖文選單都用 webUrl_()', () => {
  const env = loadGas();
  assert.equal(env.ctx.webUrl_(), env.ctx.DEFAULT_WEB_URL);
  assert.match(env.ctx.DEFAULT_WEB_URL, /\/$/, '根目錄網址以 / 結尾，後面接 web/');
  const gas = fs.readdirSync(path.join(ROOT, 'gas')).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(ROOT, 'gas', f), 'utf8')).join('\n');
  assert.doesNotMatch(gas.replace(/DEFAULT_WEB_URL\s*=\s*'[^']*'/, ''), /aihong-lab\.github\.io/i, '網址只寫在 DEFAULT_WEB_URL');
});

test('B：官網資訊四欄，有勾而且有內容才公開；舊設定的聯絡方式自動搬過來、拿掉「或在本頁線上申請」', () => {
  const d = Logic.defaultOfficial();
  assert.deepEqual(Logic.OFFICIAL_INFO.map((x) => x[0]), ['contact', 'fee', 'time', 'place']);
  assert.equal(d.info.contact.show, false, '四欄預設一律不顯示（附錄第 116 點），團長自己勾');
  assert.notEqual(d.info.contact.text, '', '聯絡方式先放建議文字');
  assert.deepEqual([d.info.fee, d.info.time, d.info.place], [{ text: '', show: false }, { text: '', show: false }, { text: '', show: false }]);
  assert.ok(!('contact' in d.text), '聯絡方式不在 text 裡了');
  // 舊版設定
  const old = Logic.normalizeOfficial({ text: { contact: '請私訊 22 團 FB 粉絲專頁「崇善童軍北市22團」，或在本頁線上申請。\n設立單位：財團法人崇善童軍文教基金會' } });
  assert.deepEqual(old.info.contact, { text: '請私訊 22 團 FB 粉絲專頁「崇善童軍北市22團」。', show: false }, '搬過來的也不顯示');
  assert.equal(Logic.normalizeOfficial({ info: { contact: '純文字的舊格式' } }).info.contact.show, false);
  assert.equal(Logic.normalizeOfficial({ text: { contact: '' } }).info.contact.show, false);
  // 勾了但空白 → 不顯示；太長 → 錯誤
  assert.equal(Logic.normalizeOfficial({ info: { fee: { text: ' ', show: true } } }).info.fee.show, false);
  assert.equal(Logic.normalizeOfficial({ info: { time: { text: 'x'.repeat(201), show: true } } }, true).errors.length, 1);

  const { env, call, O } = world();
  const cur = call(O, 'officialGet');
  assert.deepEqual(cur.infoFields.map((x) => x[0]), ['contact', 'fee', 'time', 'place']);
  const next = { ...cur.official, info: { contact: { text: '請私訊 LINE 官方帳號', show: true }, fee: { text: '每學期 1000 元（範例）', show: false }, time: { text: '每週六下午', show: true }, place: { text: '', show: true } } };
  assert.equal(call(O, 'officialSave', { official: next }).ok, true);
  const pub = env.api({ action: 'siteInfo' }).official.info;
  assert.deepEqual(pub, { contact: { text: '請私訊 LINE 官方帳號', show: true }, time: { text: '每週六下午', show: true } }, '沒勾的收費、空白的地點不公開');
  assert.equal(call(O, 'officialGet').official.info.fee.text, '每學期 1000 元（範例）', '沒勾的內容仍保留在後台');
});

test('B：網頁與官網不再寫「聯絡方式團長還在準備中」，忘記密碼頁不帶「或在本頁線上申請」', () => {
  const site = fs.readFileSync(path.join(ROOT, 'site/assets/site.js'), 'utf8');
  const web = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8');
  assert.doesNotMatch(site, /聯絡方式團長還在準備中/);
  assert.doesNotMatch(web, /或在本頁線上申請/);
  const m = /^const OFFICIAL_SUGGEST_INFO = (\{.*\});$/m.exec(web);
  assert.ok(m);
  const want = {};
  Object.entries(Logic.defaultOfficial().info).forEach(([k, v]) => { if (v.text) want[k] = v.text; });
  assert.deepEqual(JSON.parse(m[1]), want, '建議文字和後端預設一樣');
});

test('C：審核時間的說法一致（等待畫面、註冊教學、A4、公告草稿）', () => {
  const S = '團長會在一週內審核，核准後登入就會看到孩子';
  const web = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8');
  assert.ok(web.includes(`const WAIT_NOTE = '${S}。';`));
  const reg = fs.readFileSync(path.join(ROOT, 'site/join/register/index.html'), 'utf8');
  const print = fs.readFileSync(path.join(ROOT, 'site/join/register/print/index.html'), 'utf8');
  assert.ok(reg.includes(S) && print.includes(S));
  for (const f of ['1220-line.md', '1220-speech.md', '1227-reminder.md']) assert.ok(fs.readFileSync(path.join(ROOT, 'docs/announce', f), 'utf8').includes(S), f);
  // 10：還沒入團的家長；11：請假在首頁「下次集會」卡的「我要請假」（附錄第 118 點）
  assert.match(reg, /id="newFamily"[\s\S]*先帶孩子來體驗/);
  assert.match(reg, /同時給已經在團和剛要加入的家長看/);
  assert.match(print, /還沒入團的家長：請先帶孩子來體驗團集會/);
  assert.match(reg, /我要請假/);
});

test('D：家長先註冊、核准時建立團員，之後匯入名單不會重複建檔', () => {
  const { env, call, L, reg } = world();
  call(L, 'squadSave', { type: 'add', name: '二小隊' });
  assert.equal(reg('mom01', ['測試小狼甲']).ok, true);
  assert.equal(reg('mom02', ['測試小狼丙']).ok, true); // 還在審核中
  const rid = call(L, 'requestList').items.find((x) => x.name === '測試小狼甲').requestId;
  assert.equal(call(L, 'requestApprove', { requestId: rid, mode: 'new', name: '測試小狼甲', squad: '', joinDate: '2026-11-14' }).ok, true);
  const count = () => env.rows('小狼名單').length;
  const before = count();
  const lines = '測試小狼甲 一小隊 2024-09-01\n測試小狼乙 二小隊 2025-02-01\n測試小狼丙 一小隊 2025-03-01';
  // 先檢查（不寫入）
  const dry = call(L, 'cubImport', { lines, dryRun: true });
  assert.equal(dry.ok, true, JSON.stringify(dry));
  assert.equal(dry.added, 2);
  assert.deepEqual(dry.skipped.map((x) => [x.name, x.existingSquad, x.existingJoinDate, x.differs]), [['測試小狼甲', '', '2026-11-14', true]]);
  assert.deepEqual(dry.pending, ['測試小狼丙']);
  assert.equal(count(), before, 'dryRun 不寫入');
  // 沒確認時先提醒
  const ask = call(L, 'cubImport', { lines });
  assert.equal(ask.needConfirm, true);
  assert.match(ask.warnings.join(''), /不會重複建檔/);
  assert.equal(count(), before);
  const r = call(L, 'cubImport', { lines, confirm: true });
  assert.equal(r.added, 2);
  assert.equal(count(), before + 2);
  assert.equal(env.rows('小狼名單').filter((x) => x[1] === '測試小狼甲').length, 1, '沒有第二位測試小狼甲');
  // 既有的那一位沒被改
  const a = env.rows('小狼名單').find((x) => x[1] === '測試小狼甲');
  assert.equal(a[2], '');
  // 審核中的那位：核准時預設連結到匯入的團員（同名候選只有一位）
  const req2 = call(L, 'requestList').items.find((x) => x.name === '測試小狼丙');
  assert.equal(req2.sameName.length, 1);
  const pv = call(L, 'requestApproveBatch', { requestIds: [req2.requestId], linkSame: true, preview: true });
  assert.deepEqual(pv.willLink.map((x) => x.name), ['測試小狼丙']);
  // 全部都已經在名單上：不新增
  assert.equal(call(L, 'cubImport', { lines: '測試小狼乙 二小隊 2025-02-01', confirm: true }).added, 0);
});

test('13：官網行事曆重複的列合併、未定的列標清楚', () => {
  const { ROWS } = require('./calendar-fixture.js');
  const H = ROWS.slice(0, 3);
  const r = Logic.parseCalendar(H.concat([
    ['', '4/10', '六', '', '', '', '▲', '', '', '某公園', '', '', ''],
    ['', '4/10', '六', '', '', '', '', '▲', '', '某公園', '', '', ''], // 同一天同地點，另一個分團 → 合併
    ['', '4/10', '六', '', '', '', '', '', '▲', '某山', '', '', ''],   // 同一天不同地點 → 不合併
    ['', '5/1', '六', '', '', '', '▲', '', '', '未定', '', '', ''],
    ['', '未定', '', '', '', '', '▲', '', '', '某營地', '', '', ''],
  ]), {});
  assert.equal(r.error, '');
  const a = r.items.filter((x) => x.text === '4/10');
  assert.equal(a.length, 2);
  const park = a.find((x) => x.place === '某公園');
  assert.deepEqual(park.groups, ['童軍', '行義']);
  assert.equal(park.group, '童軍、行義童軍');
  const may = r.items.find((x) => x.text === '5/1');
  assert.deepEqual([may.place, may.placeTbd, may.dateTbd], ['', true, false]);
  const tbd = r.items.find((x) => x.text === '未定');
  assert.equal(tbd.dateTbd, true);
  assert.ok(!('labels' in park));
});

test('12：加入我們的年齡交界怎麼選、詞典有榮譽章、升團、行義、羅浮；草稿標示已拿掉，官網不放個人姓名', () => {
  const join = fs.readFileSync(path.join(ROOT, 'site/join/index.html'), 'utf8');
  const glo = fs.readFileSync(path.join(ROOT, 'site/join/glossary/index.html'), 'utf8');
  assert.match(join, /年齡交界[\s\S]*先看年級[\s\S]*再看孩子/);
  for (const t of ['榮譽章', '升團', '行義童軍', '羅浮童軍', '體驗', '服務員', '團集會', '小隊', '綁定']) assert.match(glo, new RegExp(`<dt>${t}`), t);
  // 團長已確認內容（2026-12-10），草稿標示已拿掉
  assert.doesNotMatch(glo, /草稿，待團長確認/);
  assert.doesNotMatch(join, /草稿，待團長確認/);
  for (const f of [join, glo]) assert.doesNotMatch(f, /Rick/);
  assert.match(join, /id="infoCard" hidden/);
  assert.doesNotMatch(join, /contactText/);
});

test('官網產生的網頁都沒有「草稿，待團長確認」標示（團長已確認內容，2026-12-10）；產生程式與樣式也沒有 .draft', () => {
  const files = [];
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
    const f = path.join(d, e.name);
    if (e.isDirectory()) walk(f); else if (/\.(html|js|css)$/.test(e.name)) files.push(f);
  });
  walk(path.join(ROOT, 'site'));
  assert.ok(files.filter((f) => f.endsWith('index.html')).length > 10, '找不到官網網頁');
  for (const f of files) {
    const s = fs.readFileSync(f, 'utf8');
    const rel = path.relative(ROOT, f);
    assert.doesNotMatch(s, /草稿[，,、\s]*待(團長)?確認/, rel);
    assert.doesNotMatch(s, /class="[^"]*\bdraft\b/, rel);
  }
  const build = fs.readFileSync(path.join(ROOT, 'tools/site-build.js'), 'utf8');
  assert.doesNotMatch(build, /草稿[，,、\s]*待/);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'site/assets/site.css'), 'utf8'), /\.draft\b/);
});

test('M1（附錄第 116 點）：分團團長的帳號清單只看得到本分團的孩子與本分團的身分', () => {
  const { env, call, L, O, v, login, viaInvite } = world();
  // 同一位家長在小狼、稚齡各有一個孩子
  assert.equal(env.api({ action: 'register', identity: '家長', childNames: ['測試小狼甲', '測試稚齡乙'], childSections: ['小狼', '稚齡'], username: 'mom01', password: 'mom01pass12', nickname: 'mom01', consentVersion: v, agree: true }).ok, true);
  const BL = viaInvite({ section: '稚齡', role: '團長', name: '測試稚齡團長' }, 'beaver01');
  const approveAll = (tok, sec) => {
    const items = env.api({ action: 'requestList', token: tok, _sec: sec }).items;
    items.forEach((r) => { const x = env.api({ action: 'requestApprove', token: tok, _sec: sec, requestId: r.requestId, mode: 'new', squad: sec === '小狼' ? '一小隊' : '', joinDate: '2026-11-01' }); assert.equal(x.ok, true, JSON.stringify(x)); });
  };
  approveAll(L, '小狼'); approveAll(BL, '稚齡');
  // 同一個人也是稚齡的服務員
  const add = env.api({ action: 'staffSave', token: O, accountId: call(O, 'accountList').accounts.find((x) => x.username === 'mom01').accountId, section: '稚齡', role: '服務員', name: '測試稚齡服務員' });
  const all = call(O, 'accountList').accounts.find((x) => x.username === 'mom01');
  assert.deepEqual(all.cubs.slice().sort(), ['測試小狼甲', '測試稚齡乙'], '總團看得到全部');
  const cub = call(L, 'accountList');
  assert.equal(cub.scope, 'section');
  const m = cub.accounts.find((x) => x.username === 'mom01');
  assert.deepEqual(m.cubs, ['測試小狼甲'], '小狼團長看不到稚齡的孩子');
  assert.ok(!/稚齡/.test(m.role), '小狼團長看不到稚齡的身分：' + m.role);
  assert.ok(!JSON.stringify(cub).includes('測試稚齡乙'));
  const bv = env.api({ action: 'accountList', token: BL, _sec: '稚齡' });
  const b = bv.accounts.find((x) => x.username === 'mom01');
  assert.deepEqual(b.cubs, ['測試稚齡乙']);
  assert.ok(!JSON.stringify(bv).includes('測試小狼甲'), '稚齡團長看不到小狼的孩子');
  if (add.ok) assert.match(b.role, /服務員/, '本分團的身分照常顯示');
  // 其他給分團團長的清單：待審核、批次預覽都只有本分團（或未指定）的申請
  assert.equal(env.api({ action: 'register', identity: '家長', childNames: ['測試小狼丙', '測試稚齡丁'], childSections: ['小狼', '稚齡'], username: 'dad01', password: 'dad01pass12', nickname: 'dad01', consentVersion: v, agree: true }).ok, true);
  const rl = call(L, 'requestList');
  assert.ok(JSON.stringify(rl).includes('測試小狼丙'));
  assert.ok(!JSON.stringify(rl).includes('測試稚齡丁'), '小狼的待審核清單沒有稚齡的孩子');
  const pv = call(L, 'requestApproveBatch', { requestIds: rl.items.map((x) => x.requestId), preview: true });
  assert.ok(!JSON.stringify(pv).includes('測試稚齡丁'));
  void login;
});

test('批次連結預覽帶申請人稱呼：兩筆同名看得出是誰申請的', () => {
  const { env, call, L, v } = world();
  call(L, 'cubSave', { name: '測試小宇', squad: '一小隊', joinDate: '2025-01-01' });
  const reg = (u, nick) => env.api({ action: 'register', identity: '家長', childNames: ['測試小宇'], childSections: ['小狼'], username: u, password: u + 'pass12', nickname: nick, consentVersion: v, agree: true });
  assert.equal(reg('mom01', '小宇媽媽').ok, true);
  assert.equal(reg('dad01', '小宇爸爸').ok, true);
  const ids = call(L, 'requestList').items.map((x) => x.requestId);
  const pv = call(L, 'requestApproveBatch', { requestIds: ids, linkSame: true, preview: true });
  assert.deepEqual(pv.willLink.map((x) => x.nickname).sort(), ['小宇媽媽', '小宇爸爸']);
  assert.ok(pv.willLink.every((x) => x.cubName === '測試小宇'));
  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8');
  // 附錄第 129 點：連結的每一筆改由 batchWho 寫「稱呼的申請，帳號 …」
  assert.match(html, /（\$\{batchWho\(x, items\)\}） → 團員/, '網頁顯示「（稱呼的申請，帳號）→ 團員」');
});

test('M3、窄螢幕、註冊密碼：網頁原始碼檢查', () => {
  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8');
  assert.match(html, /hero\.insertAdjacentHTML\('beforeend', `<p class="msg info small" id="otherKids">/, '還有 X 的提示在孩子卡裡');
  assert.match(html, /<span class="kw-l">切換孩子<\/span><span class="kw-s">切換<\/span>/);
  assert.match(html, /function dropDraftPw\(screen\)/);
});
