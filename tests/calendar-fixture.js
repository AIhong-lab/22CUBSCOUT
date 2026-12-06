// 官網行事曆測試用的虛構行事曆（SPEC 附錄第 109 點）。測試資料一律虛構。
'use strict';
/** 虛構的行事曆（和團長的格式一樣：表頭上方有年份、團群欄、五個分團欄打 ▲、活動內容與值日生欄） */
const ROWS = [
  ['', '116年 - 團集會行事曆'],
  ['', '說明', '', '', '', '', '', '▲ 總團活動'],
  ['', '日期', '星期', '團群會', '稚齡', '小狼', '童軍', '行義', '羅浮', '活動地點', '集散地點時間', '活動內容', '值日生'],
  ['', '1/1', '五', '全團', '▲', '▲', '▲', '▲', '▲', '七星山', '08:30 停車場', '傳統登山（王小明負責）', '值日甲隊'],
  ['', '2/4～2/10', '', '', '春節連假', '', '', '', '', '', '', '', ''],
  ['', '1/16～1/17', '六～日', '小狼', '', '▲', '', '', '', '某某林場', '', '冬令營', ''],
  ['', '2/27～3/1', '', '童軍以上', '', '', '▲', '▲', '▲', '某營地（暫定）', '', '訓練營', ''],
  ['', '7月底8月初', '', '', '', '▲', '', '', '', '', '', '小隊長訓練營', ''],
  ['', '12/31', '三', '服務員', '', '', '', '', '', '團部', '', '服務員歲末', ''],
  ['', '12/24～12/26', '', '', '行憲紀念日連假', '', '', '', '', '', '', '', ''],
];

/** 把二維陣列做成最小的 xlsx（只有 Logic 會讀的那幾個檔） */
function xlsxEntries(rows) {
  const shared = [];
  const si = (t) => { let i = shared.indexOf(t); if (i < 0) { shared.push(t); i = shared.length - 1; } return i; };
  const col = (i) => String.fromCharCode(65 + i);
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const sheet = '<worksheet><sheetData>' + rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((v, ci) => (v === '' ? `<c r="${col(ci)}${ri + 1}" s="1"/>` : `<c r="${col(ci)}${ri + 1}" t="s"><v>${si(v)}</v></c>`)).join('') + '</row>').join('') + '</sheetData></worksheet>';
  return {
    'xl/workbook.xml': '<workbook><sheets><sheet state="visible" name="說明" sheetId="2" r:id="rId5"/><sheet state="visible" name="行事曆" sheetId="1" r:id="rId4"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId4" Type="x" Target="worksheets/sheet1.xml"/><Relationship Id="rId5" Type="x" Target="worksheets/sheet2.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst>' + shared.map((t) => `<si><t>${esc(t)}</t></si>`).join('') + '<si><r><t>不</t></r><r><t>用</t></r></si></sst>',
    'xl/worksheets/sheet1.xml': sheet,
    'xl/worksheets/sheet2.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>這張沒有表頭</t></is></c></row></sheetData></worksheet>',
  };
}

module.exports = { ROWS, xlsxEntries };
