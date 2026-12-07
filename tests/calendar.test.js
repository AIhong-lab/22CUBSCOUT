// 官網行事曆讀團長的雲端硬碟試算表（SPEC 附錄第 109 點）。測試資料一律虛構。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Logic = require('../gas/Logic.js');
const { loadGas } = require('./gas-mock.js');

const { ROWS, xlsxEntries } = require('./calendar-fixture.js');

test('行事曆解析：只回日期、團群、地點；連假不列；記號決定分團；跨月、看不懂的日期也排得對', () => {
  const r = Logic.parseCalendar(ROWS, {});
  assert.equal(r.error, '');
  assert.equal(r.year, 2027, '民國 116 年');
  assert.deepEqual(r.items.map((x) => x.text), ['1/1', '1/16～1/17', '2/27～3/1', '7月底8月初', '12/31']);
  const [a, b, c, d, e] = r.items;
  assert.deepEqual([a.date, a.week, a.group, a.place], ['2027-01-01', '五', '全團', '七星山']);
  assert.deepEqual(a.groups, Logic.SECTIONS);
  assert.deepEqual([b.date, b.end, b.week, b.group, b.groups], ['2027-01-16', '2027-01-17', '六～日', '幼童軍', ['小狼']]);
  assert.deepEqual([c.end, c.group, c.groups], ['2027-03-01', '童軍以上', ['童軍', '行義', '羅浮']]);
  assert.deepEqual([d.date, d.groups, d.group], ['', ['小狼'], '幼童軍']);
  assert.equal(e.week, '五', '星期依日期算（試算表寫錯也不影響）');
  assert.deepEqual([e.group, e.groups, e.place], ['服務員', [], '團部']);
  const json = JSON.stringify(r);
  ['王小明', '傳統登山', '08:30', '冬令營', '值日甲隊'].forEach((t) => assert.ok(!json.includes(t), '不讀活動內容、集合時間、值日生：' + t));
  assert.equal(Logic.parseCalendar([['a', 'b']]).error.length > 0, true, '沒有表頭時有說明');
});

test('行事曆團群：▲優先於團群欄文字；分團欄空格＝沒參加（附錄第 112 點）', () => {
  const H = ROWS.slice(0, 3);
  const r = Logic.parseCalendar(H.concat([
    ['', '3/13～3/14', '', '羅浮以上', '', '', '', '▲', '▲', '某營地', '', '', ''],
    ['', '4/10', '六', '童軍以上', '', '', '▲', '▲', '▲', '某公園', '', '', ''],
    ['', '5/8', '六', '', '', '', '▲', '', '', '某山', '', '', ''],
  ]), {});
  const [a, b, c] = r.items;
  assert.deepEqual([a.group, a.groups], ['行義童軍、羅浮童軍', ['行義', '羅浮']], '文字和▲對不上時用▲寫團群');
  assert.deepEqual([b.group, b.groups], ['童軍以上', ['童軍', '行義', '羅浮']], '對得上時沿用原文字');
  assert.deepEqual(c.groups, ['童軍'], '空格的分團不算參加');
});

test('xlsx 讀取與雲端硬碟網址', () => {
  const en = xlsxEntries(ROWS);
  const list = Logic.xlsxSheetList(en['xl/workbook.xml'], en['xl/_rels/workbook.xml.rels']);
  assert.deepEqual(list, [{ name: '說明', path: 'xl/worksheets/sheet2.xml' }, { name: '行事曆', path: 'xl/worksheets/sheet1.xml' }]);
  const shared = Logic.xlsxSharedStrings(en['xl/sharedStrings.xml']);
  assert.equal(shared[shared.length - 1], '不用', '一格裡分段的字接起來');
  const rows = Logic.xlsxRows(en['xl/worksheets/sheet1.xml'], shared);
  assert.equal(rows[3][9], '七星山');
  assert.equal(rows[4][4], '春節連假');
  const id = '1AbCdEfGhIjKlMnOpQrStUvWxYz012345';
  assert.equal(Logic.driveFileId(`https://docs.google.com/spreadsheets/d/${id}/edit?usp=sharing`), id);
  assert.equal(Logic.driveFileId(`https://drive.google.com/file/d/${id}/view`), id);
  assert.equal(Logic.driveFileId(`https://drive.google.com/open?id=${id}`), id);
  assert.equal(Logic.driveFileId(id), id);
  assert.equal(Logic.driveFileId('https://evil.example/d/' + id), '');
});

function world() {
  const env = loadGas();
  env.ctx.setupCore_();
  const made = env.ctx.ensureDefaultAdmin_();
  const O = env.api({ action: 'login', username: made.username, password: made.password }).token;
  return { env, O };
}
const XID = '1XlsxCalendarFileIdForTests000001';
const GID = '1GoogleSheetCalendarIdForTests001';

test('官網設定填行事曆試算表：xlsx 與 Google 試算表都讀得到；公開資料沒有檔案ID、只有日期團群地點', () => {
  const { env, O } = world();
  env.drive.calFiles = {
    [XID]: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', name: '22團116年團集會行事曆.xlsx', entries: xlsxEntries(ROWS) },
    [GID]: { mime: 'application/vnd.google-apps.spreadsheet', name: '行事曆', sheets: [[['只有說明']], ROWS] },
  };
  assert.equal(env.api({ action: 'siteInfo' }).calendar, null, '沒設定時是 null（官網用系統的集會）');
  const cur = env.api({ action: 'officialGet', token: O }).official;
  const r = env.api({ action: 'officialSave', token: O, official: { ...cur, calendarFile: `https://drive.google.com/file/d/${XID}/view?usp=sharing` } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.calendar, { count: 5, year: 2027, error: '' });
  assert.equal(env.api({ action: 'officialGet', token: O }).official.calendarFile, XID, '只存檔案ID');
  const pub = env.api({ action: 'siteInfo' });
  assert.ok(!('calendarFile' in pub.official), '公開資料不帶檔案ID');
  assert.ok(!JSON.stringify(pub).includes(XID));
  assert.equal(pub.calendar.items.length, 5);
  assert.deepEqual(Object.keys(pub.calendar.items[0]).sort(), ['date', 'dateTbd', 'end', 'group', 'groups', 'place', 'placeTbd', 'sort', 'text', 'week']);
  // Google 試算表
  const r2 = env.api({ action: 'officialSave', token: O, official: { ...cur, calendarFile: `https://docs.google.com/spreadsheets/d/${GID}/edit` } });
  assert.equal(r2.calendar.count, 5);
  assert.equal(env.api({ action: 'siteInfo' }).calendar.items[0].place, '七星山');
  // 打不開的檔案：存得進去，但告訴團長原因；公開資料是空的
  env.drive.calFiles[GID].missing = true;
  const r3 = env.api({ action: 'officialSave', token: O, official: { ...cur, calendarFile: GID } });
  assert.match(r3.calendar.error, /打不開/);
  // 不是雲端硬碟網址
  assert.equal(env.api({ action: 'officialSave', token: O, official: { ...cur, calendarFile: 'https://evil.example/x' } }).code, 'BAD_INPUT');
  // 清空就回到系統的集會
  assert.equal(env.api({ action: 'officialSave', token: O, official: { ...cur, calendarFile: '' } }).ok, true);
  assert.equal(env.api({ action: 'siteInfo' }).calendar, null);
});
