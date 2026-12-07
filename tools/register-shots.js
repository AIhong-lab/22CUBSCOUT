#!/usr/bin/env node
// 家長註冊教學的截圖（SPEC 附錄第 113 點）：用模擬後端與「虛構資料」走一遍註冊流程，存成 site/join/register/img/*.jpg。
// 畫面改了再重新產生：node tools/register-shots.js（需要 Playwright；不在 npm test 裡）。
// 截圖裡的姓名、帳號全部是虛構的，不可以換成真實資料。
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { loadGas } = require('../tests/gas-mock.js');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'site', 'join', 'register', 'img');
const GAS = 'https://script.google.com/macros/s/TEST/exec';
const PAGE = 'https://pages.test/web/';
/** 虛構的孩子與家長 */
const KID = '林小安', NICK = '林小安媽媽', USER = 'xiaoan_mom', PASS = 'xiaoan2026go';

(async () => {
  const env = loadGas();
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
  call(L, 'squadSave', { type: 'add', name: '一小隊' });
  call(L, 'meetingSave', { lines: '2026-12-13 團集會' }); // 家長首頁「下次集會／我要請假」要有一場之後的集會
  // 開放報名的活動（模擬時間 2026-11-14）
  call(L, 'eventSave', { title: '冬季親子健行', desc: '一日健行，請穿運動鞋、帶水壺。', date: '2026-12-12', endDate: '', regStart: '2026-11-10T08:00', regEnd: '2026-11-30T23:59', fee: 200,
    targets: '全團', questions: [{ label: '午餐', type: 'choice', options: ['葷', '素'], required: true }] });

  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8').replace(/^const GAS_URL = '[^']*';/m, `const GAS_URL = '${GAS}';`);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.route('https://pages.test/**', (rt) => rt.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
  await page.route(GAS, (rt) => {
    const body = env.ctx.doPost({ parameter: {}, postData: { contents: rt.request().postData() } }).t;
    rt.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body }).catch(() => {});
  });
  fs.mkdirSync(OUT, { recursive: true });
  const shot = async (name) => { await page.waitForTimeout(300); await page.screenshot({ path: path.join(OUT, name + '.jpg'), type: 'jpeg', quality: 62 }); console.log('  ' + name); };

  // 1. 登入畫面
  await page.goto(PAGE + '#login');
  await page.locator('#signup').waitFor();
  await shot('1-login');
  // 2. 選身分
  await page.click('#signup');
  await page.locator('[data-id="家長"]').waitFor();
  await shot('2-identity');
  // 3. 填資料
  await page.click('[data-id="家長"]');
  await page.fill('input[name=child]', KID);
  await page.selectOption('select[name=childSec]', '小狼');
  await page.fill('#nk', NICK);
  await page.fill('#u', USER);
  await page.fill('#p', PASS);
  await page.fill('#p2', PASS);
  await page.setViewportSize({ width: 390, height: 1080 }); // 整張表單一次拍進來（下方導覽列是固定的，不用整頁截圖）
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('3-form');
  await page.setViewportSize({ width: 390, height: 760 });
  // 4. 個資說明
  await page.click('#su2go');
  await page.locator('input[name=agree]').waitFor();
  await page.check('input[name=agree]');
  await page.locator('input[name=agree]').scrollIntoViewIfNeeded();
  await shot('4-consent');
  // 5. 等待審核
  await page.click('#f button[type=submit]');
  await page.locator('#reload').waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('5-pending');

  // 團長核准（模擬後台），並簽核兩項剛入團的項目，畫面上才有進度
  const req = call(L, 'requestList').items.find((x) => x.type === '孩子');
  const ok = call(L, 'requestApprove', { requestId: req.requestId, mode: 'new', name: KID, squad: '一小隊', joinDate: '2026-09-01' });
  if (!ok.ok) throw new Error('核准失敗：' + ok.message);
  const cubId = env.rows('小狼名單').find((x) => x[1] === KID)[0];
  const newbie = env.rows('項目總表').filter((x) => x[2] === '剛入團' && !(x[7] || '')).map((x) => x[0]);
  call(L, 'signoff', { cubIds: [cubId], itemIds: newbie.slice(0, 2), date: '2026-11-08' });

  // 6. 審核通過後的首頁
  await page.click('#reload');
  await page.locator('nav.tabs button[data-v=progress]').waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('6-home');
  // 7. 看進度：徽章（技能章）只列開始做的，全部的章連到官網（附錄第 117 點）
  await page.click('nav.tabs button[data-v=progress]');
  await page.waitForTimeout(600);
  await page.click('#pseg button[data-seg=badges]');
  await page.locator('#allBadges').waitFor();
  await page.evaluate(() => { const el = document.querySelector('#allBadges'); window.scrollTo(0, Math.max(0, el.getBoundingClientRect().bottom + window.scrollY - 640)); });
  await shot('7-progress');
  // 8. 報名活動
  await page.click('nav.tabs button[data-v=home]');
  const go = page.locator('#evCard [data-evgo]').first();
  await go.waitFor();
  await go.click();
  await page.locator('#kidChips button, #kidChips [data-kid]').first().waitFor();
  await page.locator('#kidChips button, #kidChips [data-kid]').first().click();
  await page.evaluate(() => { const el = document.querySelector('#kidChips'); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 140); });
  await shot('8-event');
  // 9. 我的（新增孩子、修改密碼、連結 LINE）
  await page.click('nav.tabs button[data-v=mine]');
  await page.waitForTimeout(500);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('9-mine');

  await browser.close();
  console.log('截圖已存到 ' + path.relative(process.cwd(), OUT));
})().catch((e) => { console.error(e); process.exit(1); });
