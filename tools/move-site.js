#!/usr/bin/env node
// 搬家用：一次換掉網站網址、後端（GAS）網址、GitHub repo 位置（SPEC 附錄第 104 點）。
// 目前的值從程式裡讀（網站網址：gas/Menu.js 的 DEFAULT_WEB_URL；後端：web/index.html 的 GAS_URL），
// 只換「現在的說明與程式」；SPEC、CHANGELOG、交接手冊的變更紀錄是歷史，不改。
//
// 用法（預設只列出會改哪些地方，加 --write 才真的寫入）：
//   node tools/move-site.js --web-url https://新組織.github.io/22CUBSCOUT/
//   node tools/move-site.js --gas-url https://script.google.com/macros/s/新的部署ID/exec
//   node tools/move-site.js --repo 新組織/22CUBSCOUT
//   可以一次給好幾個；--root <資料夾> 只給測試用。
'use strict';
const fs = require('fs');
const path = require('path');

/** 官網每一頁（由 tools/site-build.js 產生，分享預覽圖寫了完整網址；附錄第 106 點） */
function sitePages() {
  const out = [];
  const walk = (d) => { const abs = path.join(__dirname, '..', d); if (!fs.existsSync(abs)) return; fs.readdirSync(abs, { withFileTypes: true }).forEach((e) => { const rel = d + '/' + e.name; if (e.isDirectory()) walk(rel); else if (e.name === 'index.html' || rel === 'site/404.html') out.push(rel); }); };
  walk('site');
  return out.sort();
}
/** 會被換掉的檔案（相對 repo 根目錄）。新增會寫網址的檔案時要加進來 */
const FILES = {
  web: ['gas/Menu.js', 'README.md', 'docs/HANDOVER.md', 'docs/MANUAL.md', 'docs/MANUAL-parent.md', 'docs/MANUAL-staff.md', 'docs/SETUP.md', 'docs/LAUNCH-CHECKLIST.md', 'docs/announce/1220-line.md', 'docs/announce/1227-reminder.md',
    'tests/admin.test.js', 'tests/parentline.test.js', 'tools/site-build.js', 'web/index.html', 'site/sitemap.xml'].concat(sitePages()),
  gas: ['web/index.html', 'site/assets/site.js'],
  repo: ['README.md', 'docs/HANDOVER.md', 'docs/SETUP.md'],
};
/** 歷史紀錄：這些列不改（交接手冊的變更紀錄每一筆都以「- 日期」開頭） */
const isHistoryLine = (file, line) => file === 'docs/HANDOVER.md' && /^- (\*\*)?\d{4}-\d{2}-\d{2}/.test(line);

function arg(name) { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; }
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function current(root) {
  const menu = fs.readFileSync(path.join(root, 'gas/Menu.js'), 'utf8').match(/^var DEFAULT_WEB_URL = '([^']+)';/m);
  const gas = fs.readFileSync(path.join(root, 'web/index.html'), 'utf8').match(/^const GAS_URL = '([^']+)';/m);
  const readme = fs.readFileSync(path.join(root, 'docs/SETUP.md'), 'utf8').match(/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/blob\//);
  return { web: menu && menu[1], gas: gas && gas[1], repo: readme && readme[1] };
}

/** 網站網址：同時換掉完整網址與不分大小寫的主機名稱（GitHub Pages 的網址是小寫） */
function webPatterns(oldUrl, newUrl) {
  const pairs = [[oldUrl, newUrl]];
  const o = new URL(oldUrl), n = new URL(newUrl);
  if (o.host !== n.host) pairs.push([o.host, n.host]);
  return pairs;
}

function run(root, opts) {
  const cur = current(root);
  const plan = [];
  if (opts.web) {
    if (!/^https:\/\/[^\s'"]+\/$/.test(opts.web)) throw new Error('--web-url 要是 https:// 開頭、結尾有 / 的網站根目錄網址（不要加 web/）');
    if (/\/web\/$/.test(opts.web)) throw new Error('--web-url 是網站根目錄，不要加 web/');
    plan.push(['web', webPatterns(cur.web, opts.web)]);
  }
  if (opts.gas) {
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(opts.gas)) throw new Error('--gas-url 要是 https://script.google.com/macros/s/…/exec');
    plan.push(['gas', [[cur.gas, opts.gas]]]);
  }
  if (opts.repo) {
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(opts.repo)) throw new Error('--repo 要寫成 擁有者/名稱');
    plan.push(['repo', [['github.com/' + cur.repo + '/', 'github.com/' + opts.repo + '/']]]);
  }
  if (!plan.length) throw new Error('請至少給 --web-url、--gas-url、--repo 其中一個');
  const changes = {};
  plan.forEach(([kind, pairs]) => {
    FILES[kind].forEach((f) => {
      const p = path.join(root, f);
      if (!fs.existsSync(p)) return;
      const src = changes[f] ? changes[f].text : fs.readFileSync(p, 'utf8');
      let n = 0;
      const text = src.split('\n').map((line) => {
        if (isHistoryLine(f, line)) return line;
        let out = line;
        pairs.forEach(([a, b]) => {
          if (!a || a === b) return;
          const re = new RegExp(escRe(a), 'gi');
          out = out.replace(re, () => { n++; return b; });
        });
        return out;
      }).join('\n');
      if (n) changes[f] = { text, count: (changes[f] ? changes[f].count : 0) + n };
    });
  });
  if (opts.write) Object.entries(changes).forEach(([f, c]) => fs.writeFileSync(path.join(root, f), c.text));
  return { current: cur, changes: Object.fromEntries(Object.entries(changes).map(([f, c]) => [f, c.count])) };
}

if (require.main === module) {
  try {
    const root = arg('--root') ? path.resolve(arg('--root')) : path.join(__dirname, '..');
    const write = process.argv.includes('--write');
    const r = run(root, { web: arg('--web-url'), gas: arg('--gas-url'), repo: arg('--repo'), write });
    console.log('目前：網站 ' + r.current.web + '\n　　　後端 ' + r.current.gas + '\n　　　repo ' + r.current.repo);
    const files = Object.entries(r.changes);
    if (!files.length) console.log('沒有要改的地方。');
    files.forEach(([f, n]) => console.log((write ? '已改 ' : '會改 ') + f + '（' + n + ' 處）'));
    if (!write && files.length) console.log('確認無誤後加上 --write 再執行一次。');
    if (write && r.changes['gas/Menu.js']) console.log('提醒：gas/Menu.js 改了，要把 gas/Config.js 與 web/index.html 的 APP_VERSION 一起加一版，再 npm run build、部署後端。');
    if (write && arg('--web-url')) console.log('網站網址換了：註冊教學 A4 上的 QR Code 要重新產生：npm i --no-save qrcode && node tools/qr-web.js（不重新產生 npm test 會失敗）。');
    if (write && r.changes['site/assets/site.js']) console.log('site/assets/site.js 改了：官網每一頁連結上的版本參數（?v=）要跟著換，請執行 npm run build。');
    if (write && files.length) console.log('接著：npm test、npm run test:web，再到 Apps Script 的指令碼屬性改 WEB_URL（有設的話）、重新安裝 LINE 圖文選單。');
  } catch (e) { console.error('錯誤：' + e.message); process.exit(1); }
}
module.exports = { run, current, FILES };
