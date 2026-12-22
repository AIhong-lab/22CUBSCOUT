// 上線前試用找到的問題（SPEC 附錄第 114 點）：註冊版面與錯誤處理、返回鍵保留、LINE 瀏覽器提示、網址切換、
// 個資說明準備中、等待審核說明、兩個孩子的提示、批次核准連結、忘記密碼的聯絡方式。測試資料一律虛構。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { loadGas } = require('../gas-mock.js');
const Logic = require('../../gas/Logic.js');

const ROOT = path.join(__dirname, '..', '..');
const GAS = 'https://script.google.com/macros/s/TEST/exec';
const PAGE = 'https://pages.test/web/';
const SHOT = process.env.SHOT_DIR || '';

function world(opt) {
  const env = loadGas(opt);
  const r = env.ctx.setupCore_();
  const call = (token, action, data = {}) => env.api({ action, token, ...data });
  const L = env.api({ action: 'register', code: r.firstLeaderInvite.code, childName: '', username: 'leader01', password: 'leaderpass1', nickname: '小狼團長' }).token;
  const made = env.ctx.ensureDefaultAdmin_();
  const O = env.api({ action: 'login', username: made.username, password: made.password }).token;
  call(L, 'squadSave', { type: 'add', name: '一小隊' });
  return { env, call, L, O, made };
}

(async () => {
  const A = world();
  const B = world({ keepPlaceholders: true }); // 個資說明還有【請填寫】
  const v = A.env.api({ action: 'consentText' }).version;
  // 帳號問題的聯絡方式（和官網的聯絡方式分開）
  { const cur = A.call(A.O, 'officialGet').official; assert.equal(A.call(A.O, 'officialSave', { official: { ...cur, text: { ...cur.text, accountHelp: '請私訊測試用的 LINE 官方帳號' } } }).ok, true); }

  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8').replace(/^const GAS_URL = '[^']*';/m, `const GAS_URL = '${GAS}';`);
  const browser = await chromium.launch();
  const errors = [];
  const sent = [];
  const ctxOf = async (W, vp, extra = {}) => {
    const context = await browser.newContext(Object.assign({ viewport: vp, serviceWorkers: 'block' }, extra));
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.route('https://pages.test/**', (rt) => rt.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
    await page.route(GAS, (rt) => {
      const pd = rt.request().postData();
      try { sent.push(JSON.parse(pd).action); } catch (e) {}
      const body = W.env.ctx.doPost({ parameter: {}, postData: { contents: pd } }).t;
      rt.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body }).catch(() => {});
    });
    page.on('dialog', (d) => d.accept());
    return { context, page };
  };
  const inView = async (page, sel) => page.evaluate((s) => { const el = document.querySelector(s); if (!el) return false; const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }, sel);
  const noHScroll = async (page, label) => { const sw = await page.evaluate(() => document.documentElement.scrollWidth); assert.ok(sw <= 390, label + ' 有橫向捲動 ' + sw); };

  // ═════ ① 註冊第 2 步：390 寬兩位孩子、錯誤標紅並捲到訊息、常見密碼先擋、返回鍵保留、後端退回保留 ═════
  let { context, page } = await ctxOf(A, { width: 390, height: 700 });
  await page.goto(PAGE + '#signup');
  await page.locator('[data-id="家長"]').click();
  await page.locator('#addKid').click();
  const kidW = await page.locator('input[name=child]').evaluateAll((xs) => xs.map((x) => x.getBoundingClientRect().width));
  assert.equal(kidW.length, 2);
  kidW.forEach((w) => assert.ok(w >= 200, '姓名欄寬度 ' + w));
  assert.ok(await page.locator('.kid-row').nth(1).locator('[data-rmkid]').isVisible(), '第二行有刪除');
  await noHScroll(page, '註冊第 2 步');
  if (SHOT) await page.screenshot({ path: path.join(SHOT, 'trial-signup-2kids-390.png'), fullPage: true });
  await page.locator('input[name=child]').nth(0).fill('測試小狼甲');
  await page.locator('input[name=child]').nth(1).fill('測試小狼乙');
  await page.fill('#nk', '測試小狼甲媽媽');
  await page.fill('#u', 'mom01');
  await page.fill('#p', 'mompass12'); await page.fill('#p2', 'mompass12');
  // 沒選分團：兩個分團欄標紅、訊息在畫面上
  await page.locator('#su2go').click();
  await page.locator('#f .out .msg.err').waitFor();
  assert.match(await page.locator('#f .out').innerText(), /請選擇分團/);
  assert.equal(await page.locator('select[name=childSec][aria-invalid=true]').count(), 2);
  assert.ok(await inView(page, '#f .out .msg.err'), '錯誤訊息捲到畫面上');
  await page.locator('select[name=childSec]').nth(0).selectOption('小狼');
  assert.equal(await page.locator('select[name=childSec][aria-invalid=true]').count(), 1, '改了就不再標紅');
  await page.locator('select[name=childSec]').nth(1).selectOption('小狼');
  // 常見密碼：第 2 步就擋，不送到後端
  await page.fill('#p', '12345678'); await page.fill('#p2', '12345678');
  const n0 = sent.length;
  await page.locator('#su2go').click();
  await page.waitForFunction(() => /太常見/.test(document.querySelector('#f .out').innerText));
  assert.equal(await page.locator('#f .out .msg').count(), 1, '舊訊息先清掉');
  assert.equal(await page.locator('#p[aria-invalid=true]').count(), 1);
  assert.equal(await page.locator('select[aria-invalid=true]').count(), 0, '上一次的標紅清掉');
  assert.ok(!sent.slice(n0).includes('usernameCheck'), '沒有送到後端');
  // 前後端的常見密碼判斷一樣
  const samples = ['12345678', 'password', 'abcd1234', 'mom01', 'mom01123', 'aaaaaaaa', '12121212', 'mompass12', 'Tr33house!', 'qwertyuiop', 'abcdefgh'];
  assert.deepEqual(await page.evaluate((xs) => xs.map((x) => isWeakPw(x, 'mom01')), samples), samples.map((x) => Logic.isWeakPassword(x, 'mom01')));
  await page.fill('#p', 'mompass12'); await page.fill('#p2', 'mompass12');
  await page.locator('#su2go').click();
  await page.locator('input[name=agree]').waitFor();
  assert.match(await page.locator('#app h2').first().innerText(), /註冊第 3 步/);
  // 手機返回鍵：回到第 2 步，填的都還在
  await page.goBack();
  await page.locator('#su2go').waitFor();
  assert.deepEqual(await page.locator('input[name=child]').evaluateAll((xs) => xs.map((x) => x.value)), ['測試小狼甲', '測試小狼乙']);
  assert.deepEqual(await page.locator('select[name=childSec]').evaluateAll((xs) => xs.map((x) => x.value)), ['小狼', '小狼']);
  assert.equal(await page.inputValue('#u'), 'mom01');
  assert.equal(await page.inputValue('#p'), 'mompass12');
  // 再返回到第 1 步、重新選家長：還在
  await page.goBack();
  await page.locator('[data-id="家長"]').click();
  assert.equal(await page.locator('input[name=child]').nth(1).inputValue(), '測試小狼乙');
  // 第 3 步送出時帳號剛好被別人用走：退回第 2 步、保留、標紅帳號、訊息在畫面上
  await page.locator('#su2go').click();
  await page.locator('input[name=agree]').waitFor();
  assert.equal(A.env.api({ action: 'register', identity: '服務員', staffSection: '小狼', username: 'mom01', password: 'otherpass12', nickname: '測試服務員', agree: true }).ok, true);
  await page.locator('input[name=agree]').check();
  await page.locator('#f button[type=submit]').click();
  await page.locator('#su2go').waitFor();
  await page.locator('#f .out .msg.err').waitFor();
  assert.match(await page.locator('#f .out').innerText(), /已經有人使用|已被使用|帳號/);
  assert.equal(await page.locator('#u[aria-invalid=true]').count(), 1);
  assert.ok(await inView(page, '#f .out .msg.err'), '退回時捲到訊息');
  assert.deepEqual(await page.locator('input[name=child]').evaluateAll((xs) => xs.map((x) => x.value)), ['測試小狼甲', '測試小狼乙']);
  assert.equal(await page.inputValue('#p'), 'mompass12');
  if (SHOT) await page.screenshot({ path: path.join(SHOT, 'trial-signup-rejected-390.png') });
  // ═════ ② 在 /web/ 改網址：#event=不存在 → 活動已結束；#signup → 註冊 ═════
  await page.evaluate(() => { location.hash = '#event=EV-NOPE'; });
  await page.locator('#evEnded').waitFor();
  assert.match(await page.locator('#evEnded').innerText(), /活動已結束/);
  assert.equal(await page.locator('.loading').count(), 0);
  await page.evaluate(() => { location.hash = '#signup'; });
  await page.locator('[data-id="家長"]').waitFor();
  assert.match(await page.locator('#app h2').first().innerText(), /註冊第 1 步/);
  // 忘記密碼：用「帳號問題的聯絡方式」，不是官網的聯絡方式
  await page.evaluate(() => renderLogin());
  await page.locator('#forgot').click();
  await page.waitForFunction(() => /測試用的 LINE 官方帳號/.test(document.querySelector('#contactBox').innerText));
  assert.doesNotMatch(await page.locator('#contactBox').innerText(), /FB 粉絲專頁/);
  // 個資說明的範本文字不原樣給家長看
  assert.equal(await page.evaluate(() => consentShown({ content: '保存【請填寫：天數】後刪除' })), '保存（團長準備中）後刪除');
  assert.equal(await page.locator('#lineTip').count(), 0, '一般瀏覽器不顯示 LINE 提示');
  await context.close();

  // ═════ ③ LINE 內建瀏覽器：登入、註冊、等待審核畫面都有提示；等待審核有說明與聯絡方式 ═════
  assert.equal(A.env.api({ action: 'register', identity: '家長', childNames: ['測試小狼戊'], childSections: ['小狼'], username: 'wait01', password: 'waitpass12', nickname: '戊媽媽', consentVersion: v, agree: true }).ok, true);
  ({ context, page } = await ctxOf(A, { width: 390, height: 844 }, { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.0.0' }));
  await page.goto(PAGE + '#login');
  await page.locator('#lineTip').waitFor();
  assert.match(await page.locator('#lineTip').innerText(), /右上角「⋯」→「用預設瀏覽器開啟」，登入才會記住/);
  assert.equal(await page.locator('#a2hs').count(), 1);
  await page.locator('#signup').click();
  await page.locator('#lineTip').waitFor();
  await page.locator('[data-id="家長"]').click();
  await page.locator('#lineTip').waitFor();
  await page.evaluate(() => renderLogin());
  await page.fill('input[name=username]', 'wait01'); await page.fill('input[name=password]', 'waitpass12');
  await page.click('#f button[type=submit]');
  await page.locator('#waitNote').waitFor();
  assert.equal(await page.locator('#lineTip').count(), 1);
  assert.match(await page.locator('#waitNote').innerText(), /團長會在一週內審核，核准後登入就會看到孩子/);
  await page.waitForFunction(() => /測試用的 LINE 官方帳號/.test(document.querySelector('#waitContact').innerText));
  assert.match(await page.locator('#a2hs').textContent(), /iPhone（Safari）[\s\S]*Android（Chrome）/);
  if (SHOT) await page.screenshot({ path: path.join(SHOT, 'trial-wait-line-390.png'), fullPage: true });
  await context.close();

  // ═════ ④ 個資說明還有【請填寫】：註冊第 1 步就說「系統準備中」；後台首頁提醒 N 處 ═════
  ({ context, page } = await ctxOf(B, { width: 390, height: 844 }));
  await page.goto(PAGE + '#signup');
  await page.locator('#signupPrep').waitFor();
  assert.match(await page.locator('#signupPrep').innerText(), /系統準備中/);
  assert.equal(await page.locator('[data-id="家長"]').isDisabled(), true);
  assert.equal(await page.locator('[data-id="服務員"]').isDisabled(), false, '服務員沒有孩子可以先註冊');
  assert.ok(!/【請填寫/.test(await page.locator('#app').innerText()));
  await page.goto('about:blank');
  await page.goto(PAGE + '#login');
  await page.locator('input[name=username]').waitFor();
  await page.fill('input[name=username]', B.made.username); await page.fill('input[name=password]', B.made.password);
  await page.click('#f button[type=submit]');
  await page.waitForFunction(() => typeof state !== 'undefined' && state.me && state.mode === 'admin');
  await page.evaluate(() => { state.allMode = false; goAdmin('home'); });
  const todo = B.call(B.O, 'adminHome').alerts.consentTodo;
  assert.ok(todo > 0);
  await page.getByText(`個資說明還有 ${todo} 處【請填寫】`).waitFor();
  await context.close();

  // ═════ ⑤ 兩個孩子的家長：首頁提示還有誰、在哪個分團 ═════
  assert.equal(A.env.api({ action: 'register', identity: '家長', childNames: ['測試小狼丙', '測試小狼丁'], childSections: ['小狼', '小狼'], username: 'dad01', password: 'dadpass12', nickname: '丙爸爸', consentVersion: v, agree: true }).ok, true);
  // ═════ ⑥ 批次核准：勾「同名只有一位就連結」，先列出名單再確認；服務員跳過 ═════
  A.call(A.L, 'cubSave', { name: '測試小狼己', squad: '一小隊', joinDate: '2025-01-01' });
  assert.equal(A.env.api({ action: 'register', identity: '家長', childNames: ['測試小狼己'], childSections: ['小狼'], username: 'mom06', password: 'mom06pass12', nickname: '己媽媽', consentVersion: v, agree: true }).ok, true);
  assert.equal(A.env.api({ action: 'register', identity: '服務員', staffSection: '小狼', username: 'helper9', password: 'helper9pass1', nickname: '測試服務員乙', agree: true }).ok, true);
  ({ context, page } = await ctxOf(A, { width: 390, height: 844 }));
  await page.goto(PAGE + '#login');
  await page.locator('input[name=username]').waitFor();
  await page.fill('input[name=username]', 'leader01'); await page.fill('input[name=password]', 'leaderpass1');
  await page.click('#f button[type=submit]');
  await page.waitForFunction(() => typeof state !== 'undefined' && state.me && state.mode === 'admin');
  await page.evaluate(() => goAdmin('requests'));
  await page.locator('#batchLink').check();
  await page.locator('#batchOk').click();
  await page.locator('.sheet #bLink').waitFor();
  assert.match(await page.locator('.sheet #bLink').innerText(), /測試小狼己（[^）]+的申請，帳號 mom06） → 團員 測試小狼己（一小隊）/);
  // 附錄第 129 點：有要直接連結的，核准鈕先鎖住，勾了「我認得每一位申請人」才解鎖；另有「只核准新增的」
  assert.equal(await page.locator('.sheet #bGo').isDisabled(), true, '沒勾之前不能核准');
  assert.equal(await page.locator('.sheet #bLinkWarn').count(), 1);
  assert.match(await page.locator('.sheet #bGoNew').innerText(), /只核准新增的 2 筆，同名的先留著/);
  assert.match(await page.locator('.sheet #bNew').innerText(), /測試小狼丙[\s\S]*測試小狼丁/);
  assert.match(await page.locator('.sheet #bSkip').innerText(), /服務員申請請個別核准/);
  assert.equal(A.env.rows('綁定紀錄').length, 0, '確認前沒有寫入');
  await noHScroll(page, '批次核准確認');
  if (SHOT) { await page.waitForTimeout(600); await page.screenshot({ path: path.join(SHOT, 'trial-batch-preview-390.png') }); }
  await page.locator('.sheet #bLinkAck').check();
  assert.equal(await page.locator('.sheet #bGo').isDisabled(), false, '勾了才解鎖');
  await page.locator('.sheet #bGo').click();
  await page.waitForFunction(() => !document.querySelector('.sheet'));
  await page.waitForFunction(() => document.querySelectorAll('[data-req]').length === 2); // 只剩兩筆服務員申請（①那一位與這一位）
  assert.equal(A.env.rows('小狼名單').filter((x) => x[1] === '測試小狼己').length, 1, '沒有重複新增');
  assert.ok(!A.env.rows('管理員').some((x) => x[1] === '測試服務員乙'));
  await context.close();
  ({ context, page } = await ctxOf(A, { width: 390, height: 844 }));
  await page.goto(PAGE + '#login');
  await page.locator('input[name=username]').waitFor();
  await page.fill('input[name=username]', 'dad01'); await page.fill('input[name=password]', 'dadpass12');
  await page.click('#f button[type=submit]');
  await page.locator('#otherKids').waitFor();
  const cur = await page.evaluate(() => state.me.cubs.find((c) => c.cubId === state.cubId).name);
  const other = cur === '測試小狼丙' ? '測試小狼丁' : '測試小狼丙';
  assert.equal(await page.locator('#otherKids').innerText(), `還有 ${other}（幼童軍），點右上角「切換孩子」。`);
  await page.locator('#cubSel').selectOption({ label: other });
  await page.locator('#otherKids').waitFor();
  assert.match(await page.locator('#otherKids').innerText(), new RegExp(cur));
  await context.close();

  await browser.close();
  assert.deepEqual(errors, []);
  console.log('trialfix e2e：通過');
})().catch((e) => { console.error(e); process.exit(1); });
