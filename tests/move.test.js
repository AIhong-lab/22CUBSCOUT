// 搬家用的換網址工具（SPEC 附錄第 104 點）：在暫存資料夾裡的複本上跑，不會動到 repo。測試資料一律虛構。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { run, current, FILES } = require('../tools/move-site.js');

const ROOT = path.join(__dirname, '..');
function copy() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'move-'));
  const files = new Set([].concat(FILES.web, FILES.gas, FILES.repo));
  files.forEach((f) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.copyFileSync(path.join(ROOT, f), path.join(dir, f)); });
  return dir;
}

test('換網址：一次換掉網站、後端、repo，歷史紀錄不改', () => {
  const dir = copy();
  const old = current(dir);
  const histBefore = fs.readFileSync(path.join(dir, 'docs/HANDOVER.md'), 'utf8').split('\n').filter((l) => /^- \d{4}-/.test(l));
  const dry = run(dir, { web: 'https://test-org.github.io/22CUBSCOUT/', gas: 'https://script.google.com/macros/s/TESTID/exec', repo: 'test-org/22CUBSCOUT' });
  assert.ok(Object.keys(dry.changes).length >= 8);
  assert.equal(current(dir).web, old.web, '沒加 --write 不寫入');
  run(dir, { web: 'https://test-org.github.io/22CUBSCOUT/', gas: 'https://script.google.com/macros/s/TESTID/exec', repo: 'test-org/22CUBSCOUT', write: true });
  const now = current(dir);
  assert.deepEqual(now, { web: 'https://test-org.github.io/22CUBSCOUT/', gas: 'https://script.google.com/macros/s/TESTID/exec', repo: 'test-org/22CUBSCOUT' });
  assert.match(fs.readFileSync(path.join(dir, 'site/assets/site.js'), 'utf8'), /^const GAS_URL = 'https:\/\/script\.google\.com\/macros\/s\/TESTID\/exec';/m, '官網和系統一起換');
  const oldHost = new URL(old.web).host;
  const files = new Set([].concat(FILES.web, FILES.gas, FILES.repo));
  files.forEach((f) => {
    const lines = fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter((l) => !/^- \d{4}-/.test(l));
    assert.ok(!lines.some((l) => l.toLowerCase().includes(oldHost.toLowerCase())), f + ' 還有舊網址');
    assert.ok(!lines.some((l) => l.includes(old.gas)), f + ' 還有舊後端網址');
  });
  const histAfter = fs.readFileSync(path.join(dir, 'docs/HANDOVER.md'), 'utf8').split('\n').filter((l) => /^- \d{4}-/.test(l));
  assert.deepEqual(histAfter, histBefore, '變更紀錄不改');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('換網址：格式不對就不做', () => {
  const dir = copy();
  assert.throws(() => run(dir, { web: 'http://x.example/' }), /https/);
  assert.throws(() => run(dir, { web: 'https://x.github.io/22CUBSCOUT/web/' }), /web\//);
  assert.throws(() => run(dir, { gas: 'https://evil.example/exec' }), /script\.google\.com/);
  assert.throws(() => run(dir, {}), /至少/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('repo 裡寫網站網址的地方都在換網址工具的清單裡', () => {
  const host = new URL(current(ROOT).web).host;
  const skip = /^(\.git|node_modules|dist)\//;
  const hist = new Set(['docs/SPEC.md', 'docs/CHANGELOG.md', 'docs/SETUP-0B.md']);
  const found = [];
  const walk = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).forEach((e) => {
    const rel = d ? d + '/' + e.name : e.name;
    if (skip.test(rel + '/')) return;
    if (e.isDirectory()) return walk(rel);
    if (!/\.(js|html|md|yml|json)$/.test(e.name) || hist.has(rel) || rel === 'tests/move.test.js') return;
    const t = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    if (t.split('\n').some((l) => l.toLowerCase().includes(host.toLowerCase()) && !/^- \d{4}-/.test(l))) found.push(rel);
  });
  walk('');
  found.forEach((f) => assert.ok(FILES.web.includes(f), f + ' 寫了網站網址，要加進 tools/move-site.js 的 FILES.web'));
});
