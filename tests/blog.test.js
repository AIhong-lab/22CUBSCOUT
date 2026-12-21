// 網誌（SPEC 附錄第 123 點）：只有最高管理員或總團能寫；草稿不公開；只給登入看的文章只給團員家長。測試資料一律虛構。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadGas } = require('./gas-mock.js');
const Logic = require('../gas/Logic.js');

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function world() {
  const env = loadGas();
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const W = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
  const made = env.ctx.ensureDefaultAdmin_();
  const O = env.api({ action: 'login', username: made.username, password: made.password }).token;
  const help = call(O, 'inviteCreate', { section: '小狼', role: '服務員', name: '小狼服務員' });
  const A = env.api({ action: 'register', code: help.code, childName: '', username: 'helper01', password: 'helperpass1', nickname: '小狼服務員' }).token;
  call(W, 'squadSave', { type: 'add', name: '一小隊' });
  const kid = call(W, 'cubSave', { name: '測試小狼甲', squad: '一小隊', joinDate: '2024-01-01' });
  const v = env.api({ action: 'consentText' }).version;
  const P = env.api({ action: 'register', code: kid.code, childName: '測試小狼甲', username: 'mom01', password: 'mompass12', nickname: '家長', consentVersion: v }).token;
  return { env, call, W, O, A, P };
}

test('網誌：檢查標題、內文、連結、圖片', () => {
  const ok = Logic.validateBlog({ title: ' 招募家長服務員 ', content: '第一段\r\n\r\n## 小標\n[圖1]', category: '招募夥伴', status: '發布', audience: '登入', links: [{ title: '報名表', url: 'https://forms.gle/example' }, { title: '', url: '' }], images: [PNG] });
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.post.title, '招募家長服務員');
  assert.equal(ok.post.content, '第一段\n\n## 小標\n[圖1]');
  assert.deepEqual(ok.post.links, [{ title: '報名表', url: 'https://forms.gle/example' }], '空白的連結列不算');
  assert.equal(ok.post.audience, '登入');
  assert.equal(Logic.validateBlog({ title: 'x', status: '發布' }).errors[0], '發布前請先寫內文。');
  assert.equal(Logic.validateBlog({ title: 'x', status: '草稿' }).errors.length, 0, '草稿可以先不寫內文');
  assert.equal(Logic.validateBlog({ title: 'x', status: '亂填', audience: '亂填' }).post.status, '草稿', '不認得的狀態一律當草稿');
  assert.equal(Logic.validateBlog({ title: 'x', audience: '亂填' }).post.audience, '公開');
  assert.ok(Logic.validateBlog({ title: '' }).errors.length);
  assert.ok(Logic.validateBlog({ title: 'x'.repeat(61) }).errors.length);
  assert.ok(Logic.validateBlog({ title: 'x', content: 'y'.repeat(20001) }).errors.length);
  for (const url of ['javascript:alert(1)', 'http://example.com', 'data:text/html,<b>', 'https://a.com/"onmouseover=x', 'https://a b']) {
    assert.ok(Logic.validateBlog({ title: 'x', links: [{ title: 't', url }] }).errors.length, url);
  }
  assert.ok(Logic.validateBlog({ title: 'x', links: Array(6).fill({ title: 't', url: 'https://a.com' }) }).errors.length, '連結最多 5 個');
  for (const img of ['data:image/png;base64,PGh0bWw+PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==', 'data:image/webp;base64,UklGRiQAAABBVkkg', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:text/html;base64,PGI+', 'https://a.com/x.png', 'data:image/png;base64,' + 'A'.repeat(45000)]) {
    assert.ok(Logic.validateBlog({ title: 'x', images: [img] }).errors.length, img.slice(0, 30));
  }
  assert.ok(Logic.validateBlog({ title: 'x', images: Array(13).fill(PNG) }).errors.length, '圖片最多 12 張');
  const WEBP = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==';
  assert.deepEqual(Logic.validateBlog({ title: 'x', images: [WEBP, 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='] }).errors, [], 'WebP、JPEG 檔頭正確');
  assert.equal(Logic.blogExcerpt('## 小標\n[圖1]\n第一段文字', 80), '小標 第一段文字');
  assert.equal(Logic.blogExcerpt('一'.repeat(90), 80), '一'.repeat(80) + '…');
});

test('網誌：只有最高管理員能寫；草稿、只給登入看的文章不公開；分頁第一次存檔才建立', () => {
  const { env, call, W, O, A, P } = world();
  // 還沒有任何文章：公開讀也不會出錯
  // 已經在用的系統沒有這兩個分頁（不重新跑 setup）
  for (const n of ['網誌', '網誌圖片']) env.ctx.ss_().deleteSheet(env.ctx.ss_().getSheetByName(n));
  env.ctx.clearAllCaches_();
  const none = env.api({ action: 'blog' });
  assert.deepEqual([none.ok, none.posts, none.memberPosts], [true, [], false]);
  // 有最高管理員時，分團團長、服務員、家長都不能寫
  for (const t of [W, A, P]) assert.equal(call(t, 'blogSave', { title: '測試', content: '內文', status: '發布' }).code, 'FORBIDDEN');
  for (const t of [W, A, P]) assert.equal(call(t, 'blogList').code, 'FORBIDDEN');
  const draft = call(O, 'blogSave', { title: '草稿一篇', content: '還在寫', status: '草稿' });
  assert.equal(draft.ok, true, JSON.stringify(draft));
  assert.ok(env.ctx.ss_().getSheetByName('網誌') && env.ctx.ss_().getSheetByName('網誌圖片'), '第一次存檔時建立兩個分頁');
  const pub = call(O, 'blogSave', { title: '招募家長服務員', content: '我們需要幫手。\n\n報名請點下面的連結', category: '招募夥伴', byline: '團長', status: '發布', links: [{ title: '報名表', url: 'https://forms.gle/example' }], images: [PNG, PNG] });
  const mem = call(O, 'blogSave', { title: '讀書會筆記', content: '只給家長看', category: '親職與讀書會', status: '發布', audience: '登入' });
  assert.equal(pub.ok && mem.ok, true);
  const list = env.api({ action: 'blog' });
  assert.deepEqual(list.posts.map((x) => x.title), ['招募家長服務員'], '公開列表只有發布、公開的');
  assert.equal(list.memberPosts, true);
  assert.equal(list.posts[0].images, 2);
  assert.equal(list.posts[0].content, undefined, '列表不帶全文');
  const one = env.api({ action: 'blogPost', id: pub.id });
  assert.equal(one.post.images.length, 2);
  assert.deepEqual(one.post.links, [{ title: '報名表', url: 'https://forms.gle/example' }]);
  assert.equal(one.post.author, undefined, '不回作者帳號');
  assert.equal(env.api({ action: 'blogPost', id: draft.id }).code, 'NOT_FOUND', '草稿用網址也看不到');
  const lock = env.api({ action: 'blogPost', id: mem.id });
  assert.deepEqual([lock.post, lock.needLogin], [null, true], '只給登入看的文章不回內容');
  assert.equal(env.api({ action: 'blogPost', id: 'B../../x' }).code, 'NOT_FOUND');
  // 登入後：家長、服務員看得到兩篇發布的；草稿看不到
  for (const t of [P, A]) {
    const m = call(t, 'blogMember');
    assert.deepEqual(m.posts.map((x) => x.title).sort(), ['招募家長服務員', '讀書會筆記'].sort());
    assert.equal(call(t, 'blogMember', { id: mem.id }).post.content, '只給家長看');
    assert.equal(call(t, 'blogMember', { id: draft.id }).code, 'NOT_FOUND');
  }
  assert.notEqual(env.api({ action: 'blogMember' }).ok, true, '沒登入不能用');
  // 後台列表有草稿
  const adm = call(O, 'blogList');
  assert.deepEqual(adm.posts.map((x) => x.status).sort(), ['發布', '發布', '草稿'].sort());
  assert.equal(call(O, 'blogList', { id: pub.id }).post.images.length, 2);
  // 改成草稿 → 公開列表、單篇都不見；發布日期保留
  const firstDate = env.api({ action: 'blogPost', id: pub.id }).post.date;
  call(O, 'blogSave', { id: pub.id, title: '招募家長服務員', content: '我們需要幫手。', status: '草稿', images: [PNG] });
  assert.deepEqual(env.api({ action: 'blog' }).posts, [], '改草稿後馬上從公開列表拿掉（快取已清）');
  assert.equal(env.rows('網誌圖片').filter((r) => r[0] === pub.id).length, 1, '圖片整組換掉');
  call(O, 'blogSave', { id: pub.id, title: '招募家長服務員', content: '我們需要幫手。', status: '發布' });
  assert.equal(env.api({ action: 'blogPost', id: pub.id }).post.date, firstDate);
  assert.equal(env.rows('網誌圖片').filter((r) => r[0] === pub.id).length, 0);
  assert.equal(call(O, 'blogSave', { id: 'Bnotthere', title: 'x', content: 'y' }).code, 'NOT_FOUND');
  assert.equal(call(O, 'blogSave', { title: 'x', content: 'y', images: ['data:image/svg+xml;base64,PHN2Zz4='] }).code, 'BAD_INPUT');
  // 刪除
  assert.equal(call(W, 'blogDelete', { id: mem.id }).code, 'FORBIDDEN');
  assert.equal(call(O, 'blogDelete', { id: mem.id }).ok, true);
  assert.equal(env.api({ action: 'blog' }).memberPosts, false);
  assert.ok(env.rows('操作日誌').some((l) => l[2] === '刪除網誌'));
  // 內文照原樣存成文字（開頭是 = 也不會變公式）
  const f = call(O, 'blogSave', { title: '=1+1', content: '=HYPERLINK("https://a.com")\n<script>alert(1)</script>', status: '發布' });
  const got = env.api({ action: 'blogPost', id: f.id }).post;
  assert.deepEqual([got.title, got.content], ['=1+1', '=HYPERLINK("https://a.com")\n<script>alert(1)</script>'], '後端原樣存，網頁顯示時跳脫');
});

test('網誌：沒有最高管理員時，團長可以寫', () => {
  const env = loadGas();
  const r = env.ctx.setupCore_();
  const W = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
  assert.equal(env.api({ action: 'blogSave', token: W, title: '團長的話', content: '你好', status: '發布' }).ok, true);
});

// 網誌排版：官網（site.js）和團部系統（web/index.html）用同一段程式，內容一律先跳脫
function grab(file) {
  const src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const a = src.indexOf('// <blogHtml>'), b = src.indexOf('// </blogHtml>');
  assert.ok(a >= 0 && b > a, file + ' 要有 blogHtml');
  return src.slice(a, b);
}
test('網誌排版：官網和系統同一段；跳脫 HTML、只連 https、圖片只收 data:image', () => {
  const s1 = grab('site/assets/site.js'), s2 = grab('web/index.html');
  const norm = (s) => s.replace(/^\s+/gm, '');
  assert.equal(norm(s1), norm(s2), '兩邊的 blogHtml 要一樣');
  const esc = (s) => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const blogHtml = new Function('esc', s1 + '\nreturn blogHtml;')(esc);
  const h = blogHtml('<img src=x onerror=alert(1)>\n\n## 小標\n\n請看 https://a.com/x?a=1&b=2。和 javascript:alert(1)\n\n[圖2]\n\n<a href="javascript:x">y</a>', [PNG, PNG, 'data:image/svg+xml;base64,PHN2Zz4=']);
  assert.ok(!/<img src=x/.test(h) && h.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(h.includes('<h2>小標</h2>'));
  assert.ok(h.includes('<a href="https://a.com/x?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">https://a.com/x?a=1&amp;b=2</a>。'), h);
  assert.ok(!/href="javascript/.test(h));
  assert.equal((h.match(/<img /g) || []).length, 2, '圖2 放在原處、圖1 放最後；svg 不顯示');
  assert.ok(h.indexOf('文章圖片 2') < h.indexOf('文章圖片 1'));
  assert.ok(!h.includes('svg'));
  assert.equal(blogHtml('', []), '');
  assert.ok(blogHtml('a https://x.com/"><script>', []).includes('&lt;script&gt;'));
});
