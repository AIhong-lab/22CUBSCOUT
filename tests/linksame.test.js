// 批次核准的「同名直接連結」（SPEC 附錄第 129 點，2026-12-22 整站總表的必修項）：
// 外人只要知道孩子的全名就能送申請，團長批次核准時勾了「同名直接連結」，對方的帳號就會連上那個孩子。
// 只改網頁：勾選框旁邊寫清楚風險；確認視窗列出每一筆的申請人稱呼與帳號，團長勾「我認得每一位申請人」才能核准；
// 多一顆「只核准新增的，同名的先留著」。測試資料一律虛構。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const web = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** 把網頁裡 <batchConfirm> 這一段拿出來單獨跑 */
function batchFns() {
  const m = /\/\/ <batchConfirm>[^\n]*\n([\s\S]*?)\n\/\/ <\/batchConfirm>/.exec(web);
  assert.ok(m, '網頁要有 <batchConfirm> 這一段');
  return new Function('esc', m[1] + '\nreturn { batchConfirmHtml, batchWho, BATCH_LINK_WARN, BATCH_LINK_ACK };')(esc);
}

const ITEMS = [
  { requestId: 'R1', type: '孩子', name: '測試小狼己', nickname: '己媽媽', username: 'mom06' },
  { requestId: 'R2', type: '孩子', name: '測試小狼丙', nickname: '丙爸爸', username: 'dad01' },
  { requestId: 'R3', type: '服務員', name: '測試服務員乙', nickname: '測試服務員乙', username: 'helper9' },
];
const PV = {
  preview: true,
  willLink: [{ name: '測試小狼己', nickname: '己媽媽', cubName: '測試小狼己', squad: '一小隊', status: '在團' }],
  willNew: [{ name: '測試小狼丙', nickname: '丙爸爸' }],
  skipped: [{ name: '測試服務員乙', nickname: '測試服務員乙', reason: '服務員申請請個別核准' }],
};

test('勾選框旁邊有提醒：同名的人不一定是家長，不確定就不要勾', () => {
  const { BATCH_LINK_WARN } = batchFns();
  assert.match(BATCH_LINK_WARN, /知道孩子全名的人都能送申請/);
  assert.match(BATCH_LINK_WARN, /出席、進程和請假/);
  assert.match(BATCH_LINK_WARN, /不確定就不要勾/);
  assert.match(web, /<input type="checkbox" id="batchLink">[^\n]*<\/label>\s*<p class="msg warn small" id="batchLinkWarn">\$\{esc\(BATCH_LINK_WARN\)\}<\/p>/, '提醒緊接在勾選框下面，一直看得到');
  assert.doesNotMatch(BATCH_LINK_WARN, /\n/, '.msg 會保留換行，提醒寫成一行');
});

test('確認視窗：有要連結的，列出申請人稱呼與帳號，沒勾「我認得每一位申請人」不能核准', () => {
  const { batchConfirmHtml, BATCH_LINK_ACK } = batchFns();
  const html = batchConfirmHtml(PV, ITEMS);
  assert.match(html, /<ul id="bLink"><li>測試小狼己（己媽媽的申請，帳號 mom06） → 團員 測試小狼己（一小隊）<\/li><\/ul>/);
  assert.match(html, /id="bLinkWarn"/);
  assert.match(html, /<input type="checkbox" id="bLinkAck">/);
  assert.ok(html.includes(esc(BATCH_LINK_ACK)));
  assert.match(html, /<button class="btn green" id="bGo" disabled>確定核准 2 筆<\/button>/, '有要連結的：核准鈕先鎖住');
  assert.match(html, /<button class="btn ghost" id="bGoNew">只核准新增的 1 筆，同名的先留著<\/button>/);
  // 提醒放在名單前面，團長先看到提醒再看名單
  assert.ok(html.indexOf('id="bLinkWarn"') < html.indexOf('id="bLink"'));
  assert.ok(html.indexOf('id="bLinkAck"') < html.indexOf('id="bGo"'));
});

test('確認視窗：沒有要連結的，照舊直接可以核准，沒有多餘的勾選框', () => {
  const { batchConfirmHtml } = batchFns();
  const html = batchConfirmHtml({ preview: true, willLink: [], willNew: PV.willNew, skipped: PV.skipped }, ITEMS);
  assert.match(html, /<button class="btn green" id="bGo">確定核准 1 筆<\/button>/);
  assert.doesNotMatch(html, /bLinkAck|bLinkWarn|bGoNew|disabled/);
  assert.match(html, /<ul id="bSkip"><li>測試服務員乙（測試服務員乙的申請）：服務員申請請個別核准<\/li><\/ul>/);
});

test('確認視窗：全部都是要連結的，沒有「只核准新增的」；什麼都不能核准時只有說明', () => {
  const { batchConfirmHtml } = batchFns();
  const only = batchConfirmHtml({ preview: true, willLink: PV.willLink, willNew: [], skipped: [] }, ITEMS);
  assert.match(only, /id="bGo" disabled>確定核准 1 筆</);
  assert.doesNotMatch(only, /bGoNew/);
  const none = batchConfirmHtml({ preview: true, willLink: [], willNew: [], skipped: PV.skipped }, ITEMS);
  assert.doesNotMatch(none, /id="bGo"/);
  assert.match(none, /沒有可以批次核准的申請，請個別處理。/);
});

test('申請人：姓名＋稱呼對不到唯一一筆申請時不寫帳號；文字一律跳脫', () => {
  const { batchWho, batchConfirmHtml } = batchFns();
  // 兩筆同名又同稱呼：分不出是哪一筆，就不寫帳號（不亂猜）
  const twins = [{ type: '孩子', name: '測試小狼庚', nickname: '庚家長', username: 'a01' }, { type: '孩子', name: '測試小狼庚', nickname: '庚家長', username: 'a02' }];
  assert.equal(batchWho({ name: '測試小狼庚', nickname: '庚家長' }, twins), '庚家長的申請');
  assert.equal(batchWho({ name: '測試小狼庚', nickname: '' }, []), '沒有填稱呼的申請');
  // 舊後端的預覽沒有稱呼，也不會壞
  assert.equal(batchWho({ name: '測試小狼庚' }, undefined), '沒有填稱呼的申請');
  const bad = { preview: true, willLink: [{ name: '<b>x</b>', nickname: '"><script>', cubName: '<i>y</i>', squad: '', status: '體驗' }], willNew: [], skipped: [] };
  const html = batchConfirmHtml(bad, [{ type: '孩子', name: '<b>x</b>', nickname: '"><script>', username: '<u>' }]);
  assert.doesNotMatch(html, /<script>|<b>x<\/b>|<i>y<\/i>|<u>/);
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;（&quot;&gt;&lt;script&gt;的申請，帳號 &lt;u&gt;） → 團員 &lt;i&gt;y&lt;\/i&gt;・體驗者/);
});

test('送出：確定核准照原本的設定送；「只核准新增的」一定帶 linkSame: false；勾了才解鎖', () => {
  assert.match(web, /ack\.onchange = \(\) => \{ go\.disabled = !ack\.checked; \};/, '勾了「我認得每一位申請人」才解鎖');
  assert.match(web, /if \(ack && !ack\.checked\) return;/, '就算按鈕被改成可以按，沒勾也不送出');
  assert.match(web, /goNew\.onclick = \(\) => send\(goNew, Object\.assign\(\{\}, body, \{ linkSame: false \}\)\);/);
  // 附錄第 131 點：有勾選框時多送 linkAck（預覽裡要連結的申請編號）；沒有要連結的照原本的設定送
  assert.match(web, /go\.onclick = \(\) => \{ if \(ack && !ack\.checked\) return; send\(go, ack \? Object\.assign\(\{\}, body, \{ linkAck: [^;]+\}\) : body\); \};/);
});

test('個別核准：同名時仍預設「連結到現有團員」，但提醒先確認申請人是不是家長', () => {
  assert.match(web, /已經有同名的團員，可能是爸爸或媽媽已經申請過。核准前請先確認申請人真的是這個孩子的家長，再選「連結到現有團員」；不認得申請人就先不要核准。/);
});
