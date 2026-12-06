// 網頁測試共用：在 https://pages.test/ 放官網（site/），https://pages.test/web/ 放系統，和正式網站的結構一樣。
// 系統的公開進程與章查詢會轉到官網（附錄第 108 點），所以會走到官網的測試都用這個。
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');

/**
 * @param {string|function} webBody 系統網頁的內容（函式時每次重新產生）
 * @param {string} gasUrl 測試用的後端網址（官網的 site.js 也換成它）
 * @returns 給 page.route / context.route 用的處理函式
 */
function siteRoute(webBody, gasUrl) {
  const siteJs = fs.readFileSync(path.join(ROOT, 'site/assets/site.js'), 'utf8').replace(/^const GAS_URL = '[^']*';/m, `const GAS_URL = '${gasUrl}';`);
  return (rt) => {
    const u = new URL(rt.request().url());
    let rel = decodeURIComponent(u.pathname).replace(/^\//, '');
    if (rel.includes('..')) return rt.fulfill({ status: 404, body: '' });
    if (rel === 'web' || rel.startsWith('web/')) {
      if (rel === 'web' || rel === 'web/' || rel === 'web/index.html') return rt.fulfill({ contentType: 'text/html; charset=utf-8', body: typeof webBody === 'function' ? webBody() : webBody });
      const f = path.join(ROOT, rel);
      return fs.existsSync(f) && fs.statSync(f).isFile() ? rt.fulfill({ path: f }) : rt.fulfill({ status: 404, body: '' });
    }
    if (rel === 'assets/site.js') return rt.fulfill({ contentType: 'text/javascript; charset=utf-8', body: siteJs });
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    const f = path.join(ROOT, 'site', rel);
    return fs.existsSync(f) && fs.statSync(f).isFile() ? rt.fulfill({ path: f }) : rt.fulfill({ status: 404, body: 'not found' });
  };
}

module.exports = { siteRoute };
