#!/usr/bin/env node
// 發佈網站時，先把後台「官網設定」的公開文字寫進官網網頁（SPEC 附錄第 128 點）。
// 為什麼：關於我們、集會資訊、主標副標原本要等網頁打開後才由 site.js 向後端讀；
// 不跑 JavaScript 的搜尋與 AI 讀取工具只看得到「載入中…」。先寫進去，它們就讀得到；訪客打開後 site.js 照樣換成最新的。
//
// 用法：node tools/site-prerender.js <網站資料夾>            向後端讀 siteInfo（和訪客一樣的公開資料）
//       node tools/site-prerender.js <網站資料夾> --data x.json  用檔案裡的 siteInfo（測試用）
// 讀不到、格式不對：什麼都不改、照常結束（網站和以前一樣靠 site.js），不會讓發佈失敗。
// 替換一律用函式（使用者的文字裡有 $ 也不會被當成特殊符號）。
// 只寫官網原本就會顯示的東西，判斷和畫法用 site/assets/site-text.js（和 site.js 同一份）；整頁被關掉的頁不寫。
'use strict';
const fs = require('fs');
const path = require('path');
const T = require('../site/assets/site-text.js');

/** 後端網址：和 site.js 同一個（搬家時 tools/move-site.js 只換 site.js） */
function gasUrl() {
  const m = fs.readFileSync(path.join(__dirname, '..', 'site', 'assets', 'site.js'), 'utf8').match(/^const GAS_URL = '([^']+)';/m);
  return m && /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(m[1]) ? m[1] : '';
}

async function fetchSiteInfo(url, ms) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms || 25000);
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'siteInfo' }), signal: ctl.signal });
    return await res.json();
  } finally { clearTimeout(timer); }
}

/** 把 html 裡剛好出現一次的 from 換成 to；找不到或不只一次就不換（網頁結構改了時寧可不寫，也不要寫錯地方） */
function swap(html, from, to, miss) {
  const i = html.indexOf(from);
  if (i < 0 || html.indexOf(from, i + 1) >= 0) { if (miss) miss.push(from.slice(0, 40)); return html; }
  return html.slice(0, i) + to + html.slice(i + from.length);
}
const SKEL = '<div class="skel" role="status"><span class="vh">載入中…</span><i></i><i></i><i></i></div>';

/**
 * 一頁的內容：data 是 siteInfo 的回應（about、activity、fb、official）。回傳 { html, miss }。
 * 規則和 site.js 的 applyConfig／draw 一樣（只做不需要日期、不會過期的部分）。
 */
function prerenderPage(html, data) {
  const miss = [];
  const page = (html.match(/<body data-page="([a-z]+)"/) || [])[1] || '';
  const o = data.official || {};
  const pages = o.pages || {}, t = o.text || {};
  const open = (id) => pages[id] !== false;
  const fb = T.safeUrl(data.fb);
  // 整頁關掉的頁：不寫任何內容（訪客看到「沒有開放」，搜尋也不該讀到）
  if (page !== 'home' && page !== 'notfound' && !open(page)) return { html, miss };

  // 頁尾：集會時間、地點、聯絡方式（每一頁都有）
  const fInfo = T.shownInfo(o, ['time', 'place', 'contact']);
  if (t.footer) html = swap(html, '<p id="footerText" hidden>集會地點與聯絡方式請見「加入我們」。</p>', `<p id="footerText">${T.esc(t.footer)}</p>`, miss);
  else if (fInfo.some(([k]) => k === 'contact') && open('join')) html = swap(html, '<p id="footerText" hidden>', '<p id="footerText">', miss);
  if (fInfo.length) html = swap(html, '<p id="footInfo" hidden></p>', `<p id="footInfo">${fInfo.map(([, label, text]) => `<span class="footinfo-i">${T.esc(label)}：${T.esc(text).replace(/\n/g, '　')}</span>`).join('')}</p>`, miss);

  if (page === 'home') {
    if (t.tagline) html = swap(html, '<h1 id="tagline">在戶外，學會自己動手</h1>', `<h1 id="tagline">${T.esc(t.tagline)}</h1>`, miss);
    // 副標：原本的句子留在 data-d，site.js 在團長清空副標時換回它（附錄第 119 點）
    if (t.heroSub) html = html.replace(/<p id="heroSub">([^<]*)<\/p>/, (m, d) => `<p id="heroSub" data-d="${d.replace(/"/g, '&quot;')}">${T.esc(t.heroSub)}</p>`);
    // 首頁最下面的 FB 卡片（附錄第 130 點）：發佈時就寫好，訪客打開時不會晚一步才跳出來
    if (fb) html = swap(html, '<a class="card" id="fbLink" href="about/" hidden>FB 粉絲專頁</a>', `<a class="card" id="fbLink" href="${T.esc(fb)}" rel="noopener">FB 粉絲專頁</a>`, miss);
    if (fb) {
      html = html.replace(/(<script type="application\/ld\+json" id="ldOrg">)([^<]*)(<\/script>)/, (m, a, json, b) => {
        const ld = JSON.parse(json);
        ld.sameAs = [fb];
        return a + JSON.stringify(ld).replace(/</g, '\\u003c') + b;
      });
    }
  }
  if (page === 'about') {
    if (!T.isDraft(data.about)) html = swap(html, `<div id="aboutText" class="text dyn">${SKEL}</div>`, `<div id="aboutText" class="text dyn">${T.rich(data.about)}</div>`, miss);
    if (data.activity) html = swap(html, '<section class="card" id="activityCard" hidden><h2>集會時間與地點</h2><div id="activityText" class="text"></div></section>',
      `<section class="card" id="activityCard"><h2>集會時間與地點</h2><div id="activityText" class="text">${T.rich(data.activity)}</div></section>`, miss);
  }
  if (page === 'join') {
    if (t.subtitle) html = html.replace(/<p id="subtitle" class="lead">[^<]*<\/p>/, () => `<p id="subtitle" class="lead">${T.esc(t.subtitle)}</p>`);
    if (!T.isDraft(t.join)) html = swap(html, '<section class="card" id="joinMore" hidden><h2>說明與常見問題</h2><div id="joinText" class="text"></div></section>',
      `<section class="card" id="joinMore"><h2>說明與常見問題</h2><div id="joinText" class="text">${T.rich(t.join)}</div></section>`, miss);
    const info = T.shownInfo(o);
    if (info.length || fb) {
      html = swap(html, '<section class="card" id="infoCard" hidden><h2>聯絡與集會資訊</h2><dl class="faq" id="infoList"></dl><div id="infoFb"></div></section>',
        `<section class="card" id="infoCard"><h2>聯絡與集會資訊</h2><dl class="faq" id="infoList">${info.map(([k, label, text]) => `<dt>${T.esc(label)}</dt><dd data-info="${k}">${T.esc(text)}</dd>`).join('')}</dl><div id="infoFb">${fb ? `<p><a class="btn s" rel="noopener" href="${T.esc(fb)}">22 團 FB 粉絲專頁</a></p>` : ''}</div></section>`, miss);
      const how = info.length ? '用這一頁最下面「聯絡與集會資訊」的方式找我們' + (fb ? '（FB 粉絲專頁可以私訊）' : '') : '到這一頁最下面的 FB 粉絲專頁私訊我們，或團集會時直接找團長（集會時間在「行事曆」頁）';
      html = html.replace(/<span id="joinHow">[^<]*<\/span>/, () => `<span id="joinHow">${how}</span>`);
    }
  }
  return { html, miss };
}

/** 網站資料夾裡的官網網頁（不含系統 web/） */
function sitePages(dir) {
  const out = [];
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
    const f = path.join(d, e.name);
    if (e.isDirectory()) { if (path.relative(dir, f) !== 'web') walk(f); } else if (/\.html$/.test(e.name)) out.push(f);
  });
  walk(dir);
  return out;
}

function prerender(dir, data) {
  if (!data || data.ok !== true || !data.official || typeof data.official !== 'object') return { changed: 0, skipped: '後端回應格式不對' };
  let changed = 0;
  const miss = [];
  sitePages(dir).forEach((f) => {
    const before = fs.readFileSync(f, 'utf8');
    const r = prerenderPage(before, data);
    r.miss.forEach((m) => miss.push(path.relative(dir, f) + '：' + m));
    if (r.html !== before) { fs.writeFileSync(f, r.html); changed++; }
  });
  return { changed, miss };
}

async function main() {
  const dir = process.argv[2];
  if (!dir || !fs.existsSync(path.join(dir, 'index.html'))) { console.error('用法：node tools/site-prerender.js <網站資料夾>'); process.exit(1); }
  const di = process.argv.indexOf('--data');
  let data = null;
  try {
    if (di > 0) data = JSON.parse(fs.readFileSync(process.argv[di + 1], 'utf8'));
    else {
      const url = gasUrl();
      if (!url) throw new Error('site.js 裡找不到後端網址');
      data = await fetchSiteInfo(url);
    }
  } catch (e) {
    console.log('::warning::讀不到後台官網設定，網頁維持原樣（' + e.message + '）');
    return;
  }
  const r = prerender(dir, data);
  if (r.skipped) { console.log('::warning::' + r.skipped + '，網頁維持原樣'); return; }
  (r.miss || []).forEach((m) => console.log('::warning::找不到要寫入的位置 ' + m));
  console.log('已把官網設定的文字寫進 ' + r.changed + ' 頁');
}

if (require.main === module) main();
module.exports = { prerender, prerenderPage, sitePages, gasUrl, swap };
