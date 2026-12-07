#!/usr/bin/env node
// 家長註冊教學 A4 單張上的 QR Code（SPEC 附錄第 113 點）：內容是團部系統網址（官網網址＋web/）。
// 產生 site/assets/qr-web.svg，<desc> 記下編進去的網址；tools/site-build.js --check 會比對網址，換網址後要重新產生。
// 用法：npm i --no-save qrcode && node tools/qr-web.js
'use strict';
const fs = require('fs');
const path = require('path');
const { SITE_URL } = require('./site-build.js');

const URL_TEXT = SITE_URL + 'web/';
const OUT = path.join(__dirname, '..', 'site', 'assets', 'qr-web.svg');

let QR;
try { QR = require('qrcode'); } catch (e) {
  console.error('需要 qrcode 套件：先執行 npm i --no-save qrcode，再執行 node tools/qr-web.js');
  process.exit(1);
}
const qr = QR.create(URL_TEXT, { errorCorrectionLevel: 'M' });
const n = qr.modules.size, m = 4; // 四格白邊
let d = '';
for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.modules.get(x, y)) d += `M${x + m} ${y + m}h1v1h-1z`;
const s = n + m * 2;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}" shape-rendering="crispEdges"><desc>${URL_TEXT}</desc><rect width="${s}" height="${s}" fill="#fff"/><path fill="#000" d="${d}"/></svg>\n`;
fs.writeFileSync(OUT, svg);
console.log('已產生 ' + path.relative(process.cwd(), OUT) + '（' + URL_TEXT + '）');
