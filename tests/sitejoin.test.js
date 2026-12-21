// 附錄第 117 點：進程與技能章只放官網、分團只在「加入我們」裡出現
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, 'site', p, 'index.html'), 'utf8');
const web = fs.readFileSync(path.join(ROOT, 'web', 'index.html'), 'utf8');
const navOf = (h) => /<nav id="nav">([\s\S]*?)<\/nav>/.exec(h)[1];
const current = (h) => (/<a data-p="(\w+)"[^>]*aria-current/.exec(navOf(h)) || [])[1];

test('官網導覽列：關於我們→about/、有「進程與技能章」；分團頁、註冊教學亮「加入我們」', () => {
  const home = read('');
  const nav = navOf(home);
  assert.match(nav, /<a data-p="about" href="about\/">關於我們<\/a>/);
  assert.match(nav, /<a data-p="progress" href="progress\/">進程與技能章<\/a>/);
  assert.doesNotMatch(nav, /href="units\/"/, '導覽列不直接放分團');
  assert.equal(current(read('about')), 'about');
  assert.equal(current(read('units')), 'join');
  assert.equal(current(read('units/cub')), 'join');
  assert.equal(current(read('join/register')), 'join');
  assert.equal(current(read('progress/beaver')), 'progress');
});

test('官網首頁：沒有五個分團、沒有「進程與章」小卡；副標題搬到加入我們', () => {
  const home = read('');
  assert.doesNotMatch(home, /data-block="units"/);
  assert.doesNotMatch(home, /class="unit /, '首頁沒有分團卡片');
  assert.doesNotMatch(home, /id="subtitle"/);
  assert.doesNotMatch(home, />進程與章</);
  const join = read('join');
  assert.match(join, /<section id="units"><h2>五個分團<\/h2><p id="subtitle" class="lead">5 歲到 26 歲，分成五個分團。<\/p>/);
  ['beaver', 'cub', 'scout', 'venture', 'rover'].forEach((s) => assert.match(join, new RegExp(`class="unit u-${s}"[^>]*href="\\.\\./units/${s}/"`)));
  assert.ok(join.indexOf('id="units"') < join.indexOf('id="ageGuide"'), '年齡對照在五個分團下面');
});

test('官網分團頁：麵包屑回加入我們、有「回加入我們」與「看這個分團的技能章」', () => {
  const u = read('units/cub');
  assert.match(u, /<nav class="crumb"[^>]*><a href="\.\.\/\.\.\/join\/">加入我們<\/a> › <a href="\.\.\/\.\.\/units\/">五個分團<\/a><\/nav>/);
  assert.match(u, /回加入我們/);
  assert.match(u, /href="\.\.\/\.\.\/progress\/cub\/#badges">看這個分團的技能章</);
  assert.match(read('units/rover'), /看這個分團的進程</, '羅浮沒有技能章');
  assert.match(read('units/scout'), /看這個分團的專科章</);
  assert.match(read('units'), /回加入我們/);
});

test('官網進程與技能章：先選分團；稚齡、小狼有內容，童軍以上直接顯示童軍總會的內容', () => {
  const idx = read('progress');
  ['beaver', 'cub', 'scout', 'venture', 'rover'].forEach((s) => assert.match(idx, new RegExp(`href="\\.\\./progress/${s}/"`)));
  assert.doesNotMatch(read('progress/cub'), /data-wip/);
  assert.doesNotMatch(read('progress/beaver'), /id="catWip"/);
  ['scout', 'venture', 'rover'].forEach((s) => { const h = read('progress/' + s); assert.match(h, /data-wip="1"/); assert.match(h, /id="catWip" hidden><h2>內容準備中<\/h2>/); assert.match(h, /以下是中華民國童軍總會公布的內容。/); });
  assert.doesNotMatch(idx, /整理中/, '選分團的卡片不再寫整理中');
  assert.match(read('progress/venture'), /data-pg="童軍"/, '行義的章圖用童軍的');
  assert.match(read('progress/cub'), /id="catGroups"/, '技能章有分類篩選');
  const js = fs.readFileSync(path.join(ROOT, 'site', 'assets', 'site.js'), 'utf8');
  assert.match(js, /post\('unitImages'\)/, '團長上傳的章圖也用在官網');
  assert.match(js, /box\.dataset\.wip === '1' && !\(data\.units \|\| \[\]\)\.length/, '有資料就顯示，沒有資料才是準備中（附錄第 120 點）');
});

// ═════ 外部 UI/UX 修補檔套用後，團長的決定（2026-12-11） ═════
/** site/ 底下所有產生的網頁 */
const allPages = () => {
  const out = [];
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f); else if (e.name.endsWith('.html')) out.push(f);
  });
  walk(path.join(ROOT, 'site'));
  return out;
};

test('官網：沒有「待團長提供」這類占位字；加入我們沒有 #contact、#fee；頁尾沒有「聯絡方式：」那一行', () => {
  const files = allPages();
  assert.ok(files.length >= 23, '官網頁數 ' + files.length);
  files.forEach((f) => {
    const h = fs.readFileSync(f, 'utf8'), name = path.relative(ROOT, f);
    assert.doesNotMatch(h, /待團長提供|待團長確認|待提供|請填寫/, name + ' 不可有占位字');
    assert.doesNotMatch(h, /id="(contact|fee)"/, name + ' 沒有 #contact、#fee');
    assert.doesNotMatch(h, /#contact|#fee"/, name + ' 沒有連到 #contact、#fee 的連結');
    const foot = /<footer>[\s\S]*?<\/footer>/.exec(h);
    if (foot) assert.doesNotMatch(foot[0], /聯絡方式：/, name + ' 頁尾沒有「聯絡方式：」');
  });
  // 產生程式與 site.js 也不留
  const build = fs.readFileSync(path.join(ROOT, 'tools', 'site-build.js'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'site', 'assets', 'site.js'), 'utf8');
  [build, js].forEach((s) => { assert.doesNotMatch(s, /待團長提供/); assert.doesNotMatch(s, /#contact|#fee\b|id="contact"|id="fee"/); });
  // 聯絡與收費沿用後台四欄勾選（#infoCard 預設藏著，有勾而且有內容才顯示）
  const join = read('join');
  assert.match(join, /<section class="card" id="infoCard" hidden><h2>聯絡與集會資訊<\/h2><dl class="faq" id="infoList"><\/dl><div id="infoFb"><\/div><\/section>/);
  assert.match(join, /<p id="footInfo" hidden><\/p>/);
});

test('黃領巾是幼童軍入團後參加團集會 4 次以上（寫在幼童軍分團頁；2026-12-21 起加入步驟不寫），沒有「體驗 2 次」', () => {
  const step = /<li><b>來體驗<\/b>[\s\S]*?<\/li>/.exec(read('join'))[0];
  assert.doesNotMatch(step, /黃領巾/, '加入步驟只講體驗');
  assert.doesNotMatch(step, /2 次/);
  const cub = read('units/cub');
  assert.match(cub, /正式入團後，要參加團集會 4 次以上、完成「剛入團」各項，經團長評核才頒發黃領巾。/);
  assert.doesNotMatch(cub, /2 次/);
  // 和後端的規則一致（體驗所需出席次數預設 4；剛入團：入團後參加團集會 4 次以上）
  const logic = fs.readFileSync(path.join(ROOT, 'gas', 'Logic.js'), 'utf8');
  assert.match(logic, /入團後參加團集會 ?4 ?次以上/);
});

test('系統：訪客首頁維持兩顆大按鈕，不放登入表單；登入頁沒有連到 join/#contact', () => {
  const home = /\nfunction renderHome\(\) \{[\s\S]*?\n\}\n/.exec(web)[0];
  assert.match(home, /<div class="quick big2" id="homeQuick">\s*<button class="pri" data-go="login">[\s\S]*?\$\{signedIn\(\) \? '回到我的頁面' : '我已經有帳號，登入'\}<\/button>\s*<button data-go="join">[\s\S]*?我是新家長，先看看<\/button>\s*<\/div>/);
  assert.doesNotMatch(home, /loginFormHtml|bindLoginForm|id="loginCard"|id="homeJoin"/);
  assert.match(home, /\$\$\('\[data-go\]'\)\.forEach\(\(b\) => \{ b\.onclick = \(\) => \(b\.dataset\.go === 'join' \? goOfficial\('join\/', '加入我們'\) : onPublicTab\(b\.dataset\.go\)\); \}\);/);
  // 登入頁：表單抽成 loginFormHtml／bindLoginForm，只有 renderLogin 用
  assert.equal(web.split('loginFormHtml(').length - 1, 1, 'loginFormHtml 只在 renderLogin 用');
  assert.equal(web.split('bindLoginForm()').length - 1, 2, 'bindLoginForm：定義一次、renderLogin 呼叫一次');
  assert.doesNotMatch(web, /join\/#contact|id="loginContact"|#contact\b/);
  // 「這是 22 團官方家長系統」那一行：骨架和畫好的一樣
  const line = '<p class="muted small" style="margin:4px 0 0">這是 22 團官方家長系統，由本團團部提供。</p></section>';
  assert.equal(web.split(line).length - 1, 2, '#bootHome 與 renderHome 各一行');
});

test('官網行事曆 #calDay：預設藏著、沒有寫死的提示文字', () => {
  ['', 'calendar'].forEach((p) => assert.match(read(p), /<div id="calDay" class="mcal-day" aria-live="polite" hidden><\/div>/, p || 'home'));
  ['units/cub', 'news'].forEach((p) => assert.doesNotMatch(read(p), /id="calDay"/));
});

test('系統：訪客的進程與章查詢頁、分團頁都搬到官網，只剩轉址', () => {
  ['beaverIntroHtml', 'homeIntroHtml', 'wireHomeIntro', 'openUnitSheet', 'catalogItemsHtml', 'SEC_TEXT', 'id="secCards"', 'data-boot="sec:'].forEach((k) => assert.ok(!web.includes(k), k));
  assert.match(web, /function renderCatalog\(view, opt = \{\}\) \{[\s\S]{0,300}goOfficial\(path, '進程與技能章', opt\)/);
  assert.match(web, /function renderSectionPage\(sec, opt = \{\}\) \{[\s\S]{0,200}goOfficial\('units\/'/);
  assert.match(web, /<p>請到官網查看。<\/p>/, 'GAS 版沒有官網路徑時的說明');
  // 首頁兩個大按鈕（骨架和畫好的一樣）
  ['我已經有帳號，登入', '我是新家長，先看看'].forEach((t) => assert.ok(web.split(`>${t}<`).length - 1 >= 1 && web.includes(`</span>${t}</button>`), t));
  assert.match(web, /看全部\$\{esc\(BL\(\)\)\}與合格標準 ›/);
});
