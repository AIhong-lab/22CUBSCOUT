// 家長註冊還沒開放時，官網要先講（SPEC 附錄第 132 點）：
// 個資說明還有「【請填寫…】」時，團部系統的註冊頁把「家長」「羅浮童軍本人」關掉，
// 但官網「加入我們」「家長註冊教學」還叫家長按「註冊新帳號」「開始註冊」，照做會卡住。
// ① 這兩頁的按鈕下面加一句提醒，照後台個資說明的狀態自動顯示和消失（公開的 consentText 的 incomplete）。
// ② 註冊第 1 步三張身分卡的說明照句子斷行，不再剩一個字（電腦寬度「想看孩子的進／度」）。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const page = (p) => fs.readFileSync(path.join(ROOT, 'site', p, 'index.html'), 'utf8');
const siteJs = fs.readFileSync(path.join(ROOT, 'site', 'assets', 'site.js'), 'utf8');
const web = fs.readFileSync(path.join(ROOT, 'web', 'index.html'), 'utf8');
const { SIGNUP_PREP } = require('../tools/site-build.js');

/** 把 site.js 裡 <signupPrep> 這一段拿出來單獨跑 */
function prepFn() {
  const m = /\/\/ <signupPrep>[^\n]*\n([\s\S]*?)\n\s*\/\/ <\/signupPrep>/.exec(siteJs);
  assert.ok(m, 'site.js 要有 <signupPrep> 這一段');
  return new Function(m[1] + '\nreturn startSignupPrep;')();
}

test('① 加入我們：註冊按鈕下面有提醒，預設藏著（讀到後台狀態才決定要不要顯示）', () => {
  const join = page('join');
  const html = `<p class="note" id="signupPrep" hidden>${SIGNUP_PREP.join}</p>`;
  assert.ok(join.includes(html), '有提醒、預設 hidden');
  assert.ok(join.indexOf('id="joinSignup"') < join.indexOf('id="signupPrep"'), '在「註冊新帳號」後面');
  assert.ok(join.indexOf('id="signupPrep"') < join.indexOf('id="joinFaq"'), '在同一張「加入的步驟」卡片裡');
  assert.match(SIGNUP_PREP.join, /家長註冊還在準備中/);
  assert.match(SIGNUP_PREP.join, /服務員可以先註冊/, '服務員現在就能註冊，按鈕不拿掉');
});

test('① 家長註冊教學：「開始註冊」下面也有同一種提醒；列印版不加（紙本會印出來）', () => {
  const reg = page('join/register');
  assert.ok(reg.includes(`<p class="note" id="signupPrep" hidden>${SIGNUP_PREP.register}</p>`));
  assert.ok(reg.indexOf('>開始註冊<') < reg.indexOf('id="signupPrep"'));
  assert.doesNotMatch(page('join/register/print'), /id="signupPrep"/);
  // 其他頁沒有，不會多叫一次後端
  ['', 'about', 'calendar', 'units', 'progress', 'blog'].forEach((p) => assert.doesNotMatch(page(p), /id="signupPrep"/, p));
});

test('① 什麼時候顯示：後台說個資說明還沒填完才顯示；填好了、讀不到、沒有這個框都不顯示', async () => {
  const start = prepFn();
  const box = () => ({ hidden: true });
  const asked = [];
  const ask = (res) => (action) => { asked.push(action); return res instanceof Error ? Promise.reject(res) : Promise.resolve(res); };
  let b = box();
  assert.equal(await start(b, ask({ ok: true, incomplete: true, version: 1 })), true);
  assert.equal(b.hidden, false, '還沒填完：顯示');
  b = box();
  assert.equal(await start(b, ask({ ok: true, incomplete: false, version: 2 })), false);
  assert.equal(b.hidden, true, '填好了：不顯示');
  b = { hidden: false };
  await start(b, ask({ ok: true }));
  assert.equal(b.hidden, true, '沒有 incomplete：不顯示（不亂講）');
  b = box();
  await start(b, ask(new Error('offline')));
  assert.equal(b.hidden, true, '讀不到：不顯示');
  asked.length = 0;
  assert.equal(await start(null, ask({ incomplete: true })), false);
  assert.deepEqual(asked, [], '這一頁沒有提醒框：不呼叫後端');
  await start(box(), ask({ incomplete: true }));
  assert.deepEqual(asked, ['consentText'], '只讀公開的 consentText（家長版）');
});

test('① site.js 啟動時接上提醒；顯示的字寫在網頁裡，不用後端回來的字', () => {
  assert.match(siteJs, /startSignupPrep\(\$\('#signupPrep'\), post\);/);
  const m = /\/\/ <signupPrep>[^\n]*\n([\s\S]*?)\n\s*\/\/ <\/signupPrep>/.exec(siteJs)[1];
  assert.doesNotMatch(m, /innerHTML|textContent|insertAdjacentHTML/, '只切換 hidden，不寫入任何後端的文字');
});

test('② 註冊第 1 步：三張身分卡的說明照句子斷行，每塊最多 8 個字，字一個都沒變', () => {
  assert.match(web, /\n {2}\.ph \{ display: inline-block; \}/, '團部系統也有 .ph');
  const cards = {
    家長: '孩子在團裡，想看孩子的進度',
    服務員: '協助團集會、點名、簽核',
    羅浮本人: '18 歲以上（成年）自己註冊、看自己的紀錄；未滿 18 歲請家長選「家長」幫你註冊',
  };
  for (const [id, text] of Object.entries(cards)) {
    const m = new RegExp(`<button data-id="${id}"[^>]*>[\\s\\S]*?<span class="s">([\\s\\S]*?)</span></button>`).exec(web);
    assert.ok(m, id + ' 的卡片');
    const segs = [...m[1].matchAll(/<span class="ph">([^<]*)<\/span>/g)].map((x) => x[1]);
    assert.ok(segs.length >= 2, id + ' 有切');
    assert.equal(segs.join(''), text.replace(/「/g, '「').replace(/」/g, '」'), id + '：接起來和原句一樣');
    assert.equal(m[1].replace(/<span class="ph">[^<]*<\/span>/g, ''), '', id + '：全部包在塊裡');
    segs.forEach((s) => assert.ok([...s.replace(/[ 0-9]/g, '')].length <= 8, `${id}：「${s}」太長`));
  }
});
