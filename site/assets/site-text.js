// 22 團官網：把後台「官網設定」的文字變成網頁內容（附錄第 128 點）。
// site.js（訪客的瀏覽器）與 tools/site-prerender.js（發佈網站時先把文字寫進網頁）共用同一份，兩邊畫出來才會一樣。
// 這裡的函式不碰網頁、不連網路；內容一律先跳脫。
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SiteText = api;
})(this, function () {
  'use strict';
  const esc = (s) => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /** 段落文字：跳脫後換行 */
  const para = (t) => String(t || '').split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  /**
   * 長文字（關於我們、集會時間、加入說明；附錄第 118 點）：一段的第一行很短、後面還有內容時，第一行當小標（真正的 h2）；
   * 太長的段落在句號切開，每段大約不超過四行，手機上比較好讀。內容照樣先跳脫。
   */
  const isHead = (line, more) => more && line.length <= 16 && !/[。，；：:,.]$/.test(line);
  const chunks = (t) => {
    if (t.length <= 72) return [t];
    const out = []; let cur = '';
    t.split(/(?<=[。！？])/).forEach((x) => { if (cur && (cur + x).length > 72) { out.push(cur); cur = x; } else cur += x; });
    if (cur) out.push(cur);
    return out;
  };
  const rich = (t) => String(t || '').split(/\n{2,}/).map((p) => {
    const lines = p.split('\n').map((x) => x.trim()).filter(Boolean);
    if (!lines.length) return '';
    const head = isHead(lines[0], lines.length > 1) ? lines.shift() : '';
    return (head ? `<h2>${esc(head)}</h2>` : '') + lines.map((l) => chunks(l).map((c) => `<p>${esc(c)}</p>`).join('')).join('');
  }).join('');
  /** 還是範本、或還有【請填寫】的文字：訪客看到「準備中」 */
  const isDraft = (t) => !String(t || '').trim() || /【(這是範本|請填寫)/.test(String(t));
  /** 官網資訊四欄（附錄第 115 點）：只拿有勾「在官網顯示」、有內容、不是範本的；沒有就不顯示（不寫「準備中」） */
  const INFO_LABEL = [['contact', '聯絡方式'], ['fee', '收費'], ['time', '集會時間'], ['place', '集會地點']];
  const shownInfo = (o, keys) => INFO_LABEL.filter(([k]) => !keys || keys.indexOf(k) >= 0).map(([k, label]) => {
    const x = ((o && o.info) || {})[k];
    return x && x.show && !isDraft(x.text) ? [k, label, String(x.text)] : null;
  }).filter(Boolean);
  const safeUrl = (u) => (/^https:\/\//.test(String(u || '')) ? String(u) : '');
  return { esc, para, rich, isDraft, shownInfo, safeUrl, INFO_LABEL };
});
