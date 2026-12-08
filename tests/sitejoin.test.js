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
  assert.match(join, /<section id="units"><h2>五個分團<\/h2><p id="subtitle" class="lead">從 5 歲到 26 歲，五個分團陪孩子一路成長。<\/p>/);
  ['beaver', 'cub', 'scout', 'venture', 'rover'].forEach((s) => assert.match(join, new RegExp(`class="unit u-${s}"[^>]*href="\\.\\./units/${s}/"`)));
  assert.ok(join.indexOf('id="units"') < join.indexOf('id="ageGuide"'), '年齡對照在五個分團下面');
});

test('官網分團頁：麵包屑回加入我們、有「回加入我們」與「看這個分團的技能章 ›」', () => {
  const u = read('units/cub');
  assert.match(u, /<nav class="crumb"[^>]*><a href="\.\.\/\.\.\/join\/">加入我們<\/a> › <a href="\.\.\/\.\.\/units\/">五個分團<\/a><\/nav>/);
  assert.match(u, /回加入我們/);
  assert.match(u, /href="\.\.\/\.\.\/progress\/cub\/#badges">看這個分團的技能章 ›/);
  assert.match(read('units/rover'), /看這個分團的進程 ›/, '羅浮沒有技能章');
  assert.match(read('units/scout'), /看這個分團的專科章 ›/);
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

test('系統：訪客的進程與章查詢頁、分團頁都搬到官網，只剩轉址', () => {
  ['beaverIntroHtml', 'homeIntroHtml', 'wireHomeIntro', 'openUnitSheet', 'catalogItemsHtml', 'SEC_TEXT', 'id="secCards"', 'data-boot="sec:'].forEach((k) => assert.ok(!web.includes(k), k));
  assert.match(web, /function renderCatalog\(view, opt = \{\}\) \{[\s\S]{0,300}goOfficial\(path, '進程與技能章', opt\)/);
  assert.match(web, /function renderSectionPage\(sec, opt = \{\}\) \{[\s\S]{0,200}goOfficial\('units\/'/);
  assert.match(web, /<p>請到官網查看。<\/p>/, 'GAS 版沒有官網路徑時的說明');
  // 首頁兩個大按鈕（骨架和畫好的一樣）
  ['我已經有帳號，登入', '我是新家長，先看看'].forEach((t) => assert.ok(web.split(`>${t}<`).length - 1 >= 1 && web.includes(`</span>${t}</button>`), t));
  assert.match(web, /看全部\$\{esc\(BL\(\)\)\}與合格標準 ›/);
});
