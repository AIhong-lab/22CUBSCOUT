// 22 團官網（SPEC 附錄第 103 點）：每一頁共用的程式。
// 這個 repo 是公開的：這裡唯一的設定值是後端網址（必須和 web/index.html 的 GAS_URL 一樣，npm test 會檢查）。
// 只讀公開資料（行事曆、公告、活動、官網設定、進程與章），不碰任何登入後的資料。
const GAS_URL = 'https://script.google.com/macros/s/AKfycbww6S893jbjV5pUZs1Azk7ccnLd0MwJ9o2mf3olcYkryY0aOxFIYO1q8MCWhLsUvK5IUw/exec';

(function () {
  'use strict';
  const CACHE_KEY = 'site:pub', CACHE_MS = 6 * 3600 * 1000;
  const UNITS = [
    ['稚齡', '稚齡童軍', 'beaver'], ['小狼', '幼童軍', 'cub'], ['童軍', '童軍', 'scout'], ['行義', '行義童軍', 'venture'], ['羅浮', '羅浮童軍', 'rover'],
  ];
  const FULL = Object.fromEntries(UNITS.map((u) => [u[0], u[1]]));
  const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 私密瀏覽等情況：不存也沒關係 */ } },
  };

  // 被別的網站框住時不顯示內容（meta 的 CSP 不能用 frame-ancestors）
  if (window.top !== window.self) { document.documentElement.style.display = 'none'; return; }
  // 外觀：先用上次記住的，避免畫面閃一下（官網設定讀到後再更新）
  const lastTheme = ls.get('site:theme');
  if (/^[ABC]$/.test(lastTheme || '')) document.documentElement.dataset.theme = lastTheme;

  // 文字處理和發佈時先寫進網頁的程式共用（site-text.js，附錄第 128 點）
  const { esc, para, rich, isDraft, shownInfo, safeUrl } = window.SiteText;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const md = (d) => { const x = String(d || ''); return x.length >= 10 ? `${+x.slice(5, 7)}/${+x.slice(8, 10)}` : x; };
  const wk = (d) => { const t = new Date(String(d).slice(0, 10) + 'T00:00:00'); return isNaN(t) ? '' : WEEK[t.getDay()]; };
  const unitName = (t) => (t === '全團' ? '全團' : FULL[t] || t || '');

  async function post(action, data) {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), 30000) : 0;
    try {
      const res = await fetch(window.__GAS_URL || GAS_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ action }, data || {})), signal: ctl ? ctl.signal : undefined });
      const j = await res.json();
      if (!j.ok) throw new Error(j.message || 'error');
      return j;
    } finally { clearTimeout(timer); }
  }

  /** 公開資料：先用手機裡存的（6 小時內），同時背景更新 */
  function cached() {
    try { const c = JSON.parse(ls.get(CACHE_KEY) || 'null'); return c && Date.now() - c.at < CACHE_MS ? c.data : null; } catch (e) { return null; }
  }
  async function load() {
    const [site, news] = await Promise.all([post('siteInfo'), post('notices').catch(() => ({ notices: [] }))]);
    const data = {
      official: site.official || null, about: site.about || '', activity: site.activity || '', fb: site.fb || '', today: site.today || '',
      meetings: site.meetings || [], events: site.events || [], notices: news.notices || [], calendar: site.calendar || null,
    };
    ls.set(CACHE_KEY, JSON.stringify({ at: Date.now(), data }));
    return data;
  }

  const page = () => document.body.dataset.page;
  const ROOT = () => document.body.dataset.root || '';
  const sys = (hash) => ROOT() + 'web/' + (hash ? '#' + hash : '');

  /** 功能開關：關掉的頁面、首頁區塊、分團都藏起來；整頁關掉時顯示「沒有開放」 */
  function applyConfig(o, d) {
    if (!o) return;
    // 「認識 22 團」還沒填（還是範本）：選單與首頁按鈕先不放（直接打網址仍會看到「準備中」；附錄第 106 點）
    const aboutDraft = !!d && isDraft(d.about);
    if (/^[ABC]$/.test(o.theme)) { document.documentElement.dataset.theme = o.theme; ls.set('site:theme', o.theme); }
    const pages = o.pages || {}, home = o.home || {}, units = o.units || {};
    $$('[data-p],[data-block],[data-unit]').forEach((el) => {
      if (el === document.body) return;
      const ds = el.dataset;
      el.hidden = (ds.p && pages[ds.p] === false) || (ds.p === 'about' && aboutDraft && el.tagName === 'A') || (ds.block && home[ds.block] === false) || (ds.unit && units[ds.unit] === false) || false;
    });
    const off = page() !== 'home' && (pages[page()] === false || (document.body.dataset.unit && units[document.body.dataset.unit] === false));
    $('#closed').hidden = !off;
    $('#content').hidden = off;
    const t = o.text || {};
    if ($('#tagline') && t.tagline) $('#tagline').textContent = t.tagline;
    // 副標沒填時要明確寫回頁面原本的句子，不然看過網站的人會先看到手機裡存的舊句子，而且不會被換掉（附錄第 119 點）
    const hs = $('#heroSub');
    if (hs) { if (!hs.dataset.d) hs.dataset.d = hs.textContent; hs.textContent = t.heroSub || hs.dataset.d; }
    if ($('#subtitle') && t.subtitle) $('#subtitle').textContent = t.subtitle;
    // 頁尾：有自己的文字就用；沒有時，「加入我們」真的有聯絡方式才寫「請見加入我們」，否則不寫（附錄第 106 點）
    const ft = $('#footerText');
    const fInfo = shownInfo(o, ['time', 'place', 'contact']);
    if (t.footer) { ft.textContent = t.footer; ft.hidden = false; }
    else ft.hidden = !fInfo.some(([k]) => k === 'contact') || pages.join === false;
    // 頁尾也列出有勾顯示的集會時間、地點、聯絡方式（附錄第 115 點）
    const fi = $('#footInfo');
    if (fi) { fi.innerHTML = fInfo.map(([, label, text]) => `<span class="footinfo-i">${esc(label)}：${esc(text).replace(/\n/g, '　')}</span>`).join(''); fi.hidden = !fInfo.length; }
  }

  const empty = (t) => `<p class="muted">${esc(t)}</p>`;
  /** 空白時的說明（附錄第 118 點；和系統同一句） */
  const NO_NOTICE = '目前沒有新公告。有消息會先貼在這裡。';
  const NO_EVENT = '最近沒有要報名的活動，下次集會見。';
  // 照片版位（附錄第 118 點）：圖載入失敗時整塊藏起來
  const hidePhoto = (img) => { const f = img && img.closest && img.closest('figure.photo'); if (f) f.hidden = true; };
  document.addEventListener('error', (e) => hidePhoto(e.target), true);
  $$('figure.photo img').forEach((img) => { if (img.complete && !img.naturalWidth) hidePhoto(img); });
  const tag = (t) => `<span class="tag">${esc(unitName(t))}</span>`;
  /** 某個分團看得到的：全團＋該分團（活動可以複選） */
  const forUnit = (targets, u) => !u || [].concat(targets || []).some((t) => t === '全團' || t === u);
  const shownUnit = (o, targets) => { const un = (o && o.units) || {}; const ts = [].concat(targets || []); return ts.some((t) => t === '全團' || un[t] !== false); };

  function calRows(list) {
    return list.map((m) => `<div class="row"><span class="d">${md(m.date)}（${wk(m.date)}）</span><span class="t">${esc(m.name)}${m.type === '大活動' ? ' <span class="tag strong">大活動</span>' : ''}${m.note ? `<small>${esc(m.note)}</small>` : ''}</span>${tag(m.target)}</div>`).join('');
  }
  function newsRows(list, open) {
    return list.map((n) => open
      ? `<details class="row news"><summary><span class="d">${md(n.date)}</span><span class="t">${n.pinned ? '<span class="tag strong">置頂</span> ' : ''}${esc(n.title)}</span>${tag(n.target)}</summary><div class="text">${para(n.content)}${n.meeting ? `<p class="muted">相關集會：${md(n.meeting.date)} ${esc(n.meeting.name)}</p>` : ''}</div></details>`
      : `<div class="row"><span class="d">${md(n.date)}</span><span class="t">${n.pinned ? '<span class="tag strong">置頂</span> ' : ''}${esc(n.title)}</span>${tag(n.target)}</div>`).join('');
  }
  /** 活動：首頁只列出來看（view=true）；活動報名頁的按鈕進到系統，報名要登入（附錄第 109 點） */
  function eventRows(list, view) {
    return list.map((e) => {
      const when = md(e.date) + (e.endDate && e.endDate !== e.date ? '～' + md(e.endDate) : '');
      const open = e.state === '報名中';
      return `<div class="event"><div><b>${esc(e.title)}</b><p>${when}・${esc(e.state)}${open && e.regEnd ? `，報名到 ${md(e.regEnd)}` : ''}${e.capacity && typeof e.left === 'number' ? `・剩 ${e.left} 位` : ''}</p>
        <p class="muted">對象：${(e.targets || []).map(unitName).map(esc).join('、') || '全團'}</p></div>
        ${view ? '' : `<a class="btn ${open ? 'p' : 's'}" href="${esc(sys('event=' + encodeURIComponent(e.id)))}">${open ? '登入來報名' : '看活動'}</a>`}</div>`;
    }).join('');
  }
  // ═════ 團長的行事曆試算表（附錄第 109 點）：日期、團群、地點 ═════
  /** 未定的日期、地點標示清楚（附錄第 115 點）；舊後端沒有 dateTbd 時用日期是否解析得出來判斷 */
  const TBD = (t) => ` <span class="tag tbd">${t}</span>`;
  const dateTbd = (x) => (x.dateTbd !== undefined ? !!x.dateTbd : !x.date);
  const calDate = (x) => esc(x.text) + (x.week ? `（${esc(x.week)}）` : '') + (dateTbd(x) ? TBD('日期未定') : '');
  const calPlace = (x) => (x.place && !x.placeTbd ? esc(x.place) : TBD('地點未定'));
  /** 首頁、分團頁的幾筆 */
  function sheetRows(list) {
    return list.map((x) => `<div class="row"><span class="d">${calDate(x)}</span><span class="t">${calPlace(x)}</span><span class="tag">${esc(x.group || '全團')}</span></div>`).join('');
  }
  // ═════ 月曆（附錄第 120 點）：有活動的日子標顏色，下面列出這個月的活動；可以換月份 ═════
  const pad2 = (n) => String(n).padStart(2, '0');
  const SLUG = Object.fromEntries(UNITS.map((u) => [u[0], u[2]]));
  /** 月曆格子裡寫的分團（兩個字，附錄第 130 點）：不只靠圈圈的顏色分辨是哪個分團 */
  const ABBR = { 稚齡: '稚齡', 小狼: '幼童', 童軍: '童軍', 行義: '行義', 羅浮: '羅浮' };
  /**
   * @param {Element} el 放月曆的地方
   * @param {Array} entries [{ start, end, groups, row }]：start／end 是 YYYY-MM-DD，groups 是分團（空的＝全團），row 是那一筆的 HTML
   * @param {string} today YYYY-MM-DD
   * @param {{max?: number, none?: string}} opt max＝下面最多列幾筆（首頁用）
   */
  function mountMonth(el, entries, today, opt) {
    opt = opt || {};
    const dated = entries.filter((e) => e.start).sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
    const first = today.slice(0, 7);
    // 一打開是這個月（附錄第 121 點）；這個月之後沒有活動時，下面提示下一場在哪個月
    let ym = first;
    // 月曆下方「當天活動」的框（首頁、行事曆頁才有）
    const dayBox = document.getElementById('calDay');
    const shift = (v, n) => { const d = new Date(Date.UTC(+v.slice(0, 4), +v.slice(5, 7) - 1 + n, 1)); return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1); };
    const show = () => {
      const y = +ym.slice(0, 4), m = +ym.slice(5, 7);
      const days = new Date(Date.UTC(y, m, 0)).getUTCDate(), lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
      const from = ym + '-01', to = ym + '-' + pad2(days);
      const inMonth = dated.filter((e) => e.start <= to && (e.end || e.start) >= from);
      // 每一天：全團的活動（實心圈）或哪幾個分團的活動（各分團顏色的空心圈，最多三圈）
      const on = {};
      inMonth.forEach((e) => {
        for (let d = 1; d <= days; d++) {
          const k = ym + '-' + pad2(d);
          if (k < e.start || k > (e.end || e.start)) continue;
          const day = on[d] || (on[d] = { all: false, secs: [] });
          const gs = (e.groups || []).filter((g) => SLUG[g]);
          if (!gs.length) day.all = true;
          gs.forEach((g) => { if (day.secs.indexOf(g) < 0) day.secs.push(g); });
        }
      });
      const used = { all: false, secs: {}, multi: false };
      const dayCls = (d) => {
        const x = on[d]; if (!x) return '';
        if (x.all) { used.all = true; return 'on all'; }
        const order = UNITS.map((u) => u[0]).filter((g) => x.secs.indexOf(g) >= 0).slice(0, 3);
        order.forEach((g) => { used.secs[g] = true; });
        return 'on ' + order.map((g, i) => `r${i + 1}-${SLUG[g]}`).join(' ');
      };
      const dayText = (d) => { const x = on[d]; return x.all ? '全團活動' : x.secs.map((g) => FULL[g]).join('、') + '活動'; };
      // 日期下面的字：全團、分團兩個字；同一天有兩個以上分團寫「多團」（圖例會說明，點日期看是哪幾個）
      const dayMark = (d) => { const x = on[d]; if (x.all) return '全團'; if (x.secs.length > 1) { used.multi = true; return '多團'; } return ABBR[x.secs[0]] || ''; };
      const cells = [];
      for (let i = 0; i < lead; i++) cells.push('<td></td>');
      for (let d = 1; d <= days; d++) {
        const k = ym + '-' + pad2(d);
        // 有活動的日期格可點：點後在月曆下方的 #calDay 顯示當天活動（沒有 #calDay 的頁面，日期格不做成按鈕）
        cells.push(`<td class="${dayCls(d)}${k === today ? ' today' : ''}"${on[d] && dayBox ? ` data-d="${k}" tabindex="0" role="button" aria-label="${k} ${dayText(d)}，點一下看當天活動"` : ''}><span>${d}</span>${on[d] ? `<small class="mcal-g" aria-hidden="true">${dayMark(d)}</small>` : ''}${on[d] || k === today ? `<i class="vh">${k === today ? '今天' : ''}${on[d] ? dayText(d) : ''}</i>` : ''}</td>`);
      }
      while (cells.length % 7) cells.push('<td></td>');
      const rows = [];
      for (let i = 0; i < cells.length; i += 7) rows.push('<tr>' + cells.slice(i, i + 7).join('') + '</tr>');
      const list = opt.max ? inMonth.slice(0, opt.max) : inMonth;
      const later = inMonth.length ? null : dated.find((e) => e.start > to);
      const jump = later ? `<p class="mcal-next">下一場在 ${+later.start.slice(0, 4)} 年 ${+later.start.slice(5, 7)} 月。<button type="button" class="btn s" data-ym="${later.start.slice(0, 7)}">看 ${+later.start.slice(5, 7)} 月</button></p>` : '';
      el.dataset.ym = ym;
      el.innerHTML = `<div class="mcal"><div class="mcal-nav"><button type="button" data-m="-1" aria-label="上個月"${ym <= first ? ' disabled' : ''}>‹</button><b aria-live="polite">${y} 年 ${m} 月</b><button type="button" data-m="1" aria-label="下個月">›</button></div>
<table class="mcal-t"><thead><tr>${WEEK.map((w) => `<th scope="col">${w}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>
<p class="mcal-legend" aria-hidden="true">${ym === first ? '<span><i class="lg today"></i>今天</span>' : ''}${used.all ? '<span><i class="lg all"></i>全團</span>' : ''}${UNITS.filter((u) => used.secs[u[0]]).map((u) => `<span><i class="lg r1-${u[2]}"></i>${esc(u[1])}</span>`).join('')}${used.multi ? '<span>多團：同一天有兩個以上分團</span>' : ''}</p>
<div class="mcal-list">${list.map((e) => e.row).join('') || empty(opt.none || '這個月沒有排定的活動。') + jump}${opt.max && inMonth.length > list.length ? `<p class="muted">這個月還有 ${inMonth.length - list.length} 筆，請看完整行事曆。</p>` : ''}</div></div>`;
      // #calDay 預設藏著：這個月有可以點的日期才顯示提示；沒有活動的月份（或資料讀不到、月曆沒畫出來）不顯示。
      // 已經點出來的那一天還在這個月就留著（資料更新後重畫），換到別的月份就清掉。
      // 文字沒變時不重寫，報讀軟體（aria-live）才不會每換一個月就再念一次提示。
      if (dayBox) {
        const cur = dayBox.dataset.day || '';
        if (cur.slice(0, 7) === ym && on[+cur.slice(8, 10)]) showDay(cur);
        else {
          const tip = el.querySelector('td[data-d]') ? '點一個有圈圈的日期，看當天的集會與活動' : '';
          delete dayBox.dataset.day;
          if (dayBox.children.length || dayBox.textContent !== tip) dayBox.textContent = tip;
          dayBox.hidden = !tip;
        }
      }
    };
    /** 點日期：在 #calDay 顯示那一天的活動（沒有 #calDay 的頁面不做事） */
    const showDay = (k) => {
      const box = dayBox;
      if (!box) return;
      box.hidden = false;
      const day = dated.filter((e) => k >= e.start && k <= (e.end || e.start));
      box.dataset.day = k;
      box.innerHTML = `<h3>${+k.slice(5, 7)} 月 ${+k.slice(8, 10)} 日</h3>` + (day.length ? day.map((e) => e.row).join('') : empty('這天沒有排定的活動。'));
      // 手機上月曆占滿一屏，當天活動在下面看不到：不在畫面裡就捲到看得到（只捲需要的距離）
      const r = box.getBoundingClientRect(), vh = window.innerHeight || document.documentElement.clientHeight;
      if (r.top < 0 || r.bottom > vh) {
        const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        box.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
      }
    };
    el.onclick = (ev) => {
      const cell = ev.target.closest('td[data-d]');
      if (cell) { showDay(cell.dataset.d); return; }
      const j = ev.target.closest('button[data-ym]');
      if (j) { ym = j.dataset.ym; show(); const h = el.querySelector('.mcal-nav b'); if (h) { h.tabIndex = -1; h.focus(); } return; }
      const b = ev.target.closest('button[data-m]'); if (!b || b.disabled) return; ym = shift(ym, +b.dataset.m); show(); const nb = el.querySelector(`button[data-m="${b.dataset.m}"]`); if (nb && !nb.disabled) nb.focus();
    };
    // 鍵盤也可以點日期（Enter 或空白鍵）
    el.onkeydown = (ev) => {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      const cell = ev.target && ev.target.closest ? ev.target.closest('td[data-d]') : null;
      if (cell) { ev.preventDefault(); showDay(cell.dataset.d); }
    };
    show();
  }
  /** 服務員內部的會議不放在給家長看的行事曆（附錄第 121 點）：名稱或團群寫「服務員」的列不顯示 */
  const forFamily = (x) => !/服務員/.test(String(x.name || '') + String(x.group || ''));
  const sheetEntries = (list) => list.map((x) => ({ start: dateTbd(x) ? '' : x.date, end: x.end || x.date, groups: x.group === '全團' || (x.groups || []).length >= UNITS.length ? [] : (x.groups || []), row: sheetRows([x]) }));
  const meetEntries = (list) => list.map((m) => ({ start: m.date, end: m.date, groups: m.target && m.target !== '全團' ? [m.target] : [], row: calRows([m]) }));

  /** 行事曆頁：一打開就列出全部團群（附錄第 114 點，不用先選），上方按鈕可以只看某個團群（記住選擇） */
  function drawSheetCal(cal, o) {
    const un = (o && o.units) || {};
    const opts = [['all', '全部分團']].concat(UNITS.filter((u) => un[u[0]] !== false).map((u) => [u[0], u[1]]));
    const filter = $('#calFilter'), list = $('#calList');
    const show = (v, keep) => {
      if (keep) ls.set('site:calSec', v);
      filter.hidden = false;
      filter.innerHTML = opts.map(([k, t]) => `<button type="button" data-v="${esc(k)}" aria-pressed="${k === v}">${esc(t)}</button>`).join('');
      const rows = v === 'all' ? cal : cal.filter((x) => x.groups.indexOf(v) >= 0);
      list.dataset.rows = String(rows.length);
      const tbd = rows.filter((x) => dateTbd(x));
      const month = $('#calMonth');
      if (month) {
        mountMonth(month, sheetEntries(rows), drawSheetCal.today || new Date().toISOString().slice(0, 10));
        const tb = $('#calTbd'); if (tb) { tb.hidden = !tbd.length; tb.innerHTML = tbd.length ? '<h2>日期未定</h2>' + sheetRows(tbd) : ''; }
      }
      list.innerHTML = rows.length ? `<table class="tbl cal"><thead><tr><th>日期</th><th>分團</th><th>活動地點</th></tr></thead><tbody>${rows.map((x) => `<tr><td>${calDate(x)}</td><td>${esc(x.group || '全團')}</td><td>${calPlace(x)}</td></tr>`).join('')}</tbody></table>${rows.some((x) => dateTbd(x) || !x.place || x.placeTbd) ? '<p class="muted">標「未定」的是日期或地點還沒確定，確定後會更新。</p>' : ''}` : empty('這個分團近期沒有排定的活動。');
    };
    const cur = ls.get('site:calSec');
    show(cur && opts.some((x) => x[0] === cur) ? cur : 'all');
    filter.onclick = (ev) => { const b = ev.target.closest('button[data-v]'); if (b) show(b.dataset.v, true); };
  }

  /** 篩選按鈕（全部＋顯示中的分團） */
  function chips(el, o, onPick) {
    if (!el) return;
    const un = (o && o.units) || {};
    const opts = [['', '全部'], ['全團', '全團']].concat(UNITS.filter((u) => un[u[0]] !== false).map((u) => [u[0], u[1]]));
    el.innerHTML = opts.map(([v, t], i) => `<button type="button" data-v="${esc(v)}" aria-pressed="${i === 0}">${esc(t)}</button>`).join('');
    el.onclick = (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      $$('button', el).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      onPick(b.dataset.v);
    };
  }

  function draw(d) {
    const o = d.official;
    applyConfig(o, d);
    const today = d.today || new Date().toISOString().slice(0, 10);
    const meetings = d.meetings.filter((m) => m.date >= today && shownUnit(o, m.target) && forFamily(m));
    const notices = d.notices.filter((n) => shownUnit(o, n.target));
    const events = d.events.filter((e) => shownUnit(o, e.targets));
    const set = (sel, html) => { const el = $(sel); if (el) el.innerHTML = html; };
    const fb = safeUrl(d.fb);
    const fbA = $('#fbLink');
    // 首頁 FB 卡片：讀到 FB 網址才顯示（附錄第 125 點⑦）；讀不到就一直藏著，不會連到別頁
    if (fbA) { if (fb) { fbA.href = fb; fbA.rel = 'noopener'; fbA.hidden = false; } else fbA.hidden = true; }

    // 行事曆：有設定團長的行事曆試算表就用它（只有日期、團群、地點，附錄第 109 點）；沒有就用系統裡的集會
    const cal = d.calendar && d.calendar.ok ? d.calendar.items.filter((x) => (x.end || x.date || x.sort) >= today && shownUnit(o, x.groups.length ? x.groups : ['全團']) && forFamily(x)) : null;
    const pick = ls.get('site:calSec'); // 使用者選的團群（'all'＝全部）
    // 首頁
    if (cal) {
      const mine = pick && pick !== 'all' ? cal.filter((x) => x.groups.indexOf(pick) >= 0) : cal;
      if ($('#homeCal')) {
        mountMonth($('#homeCal'), sheetEntries(mine), today, { max: 5 });
        if (pick && pick !== 'all') $('#homeCal').insertAdjacentHTML('beforeend', `<p class="muted">只列出${esc(FULL[pick] || pick)}的活動，到完整行事曆可以換分團。</p>`);
      }
    } else if ($('#homeCal')) mountMonth($('#homeCal'), meetEntries(meetings), today, { max: 5, none: '這個月沒有排定的集會。' });
    set('#homeNews', newsRows(notices.slice(0, 5)) || empty(NO_NOTICE));
    set('#homeEvents', (eventRows(events.filter((e) => e.state === '報名中').slice(0, 3), true) || empty(NO_EVENT)) + (events.some((e) => e.state === '報名中') ? '<p class="muted">報名前請先登入團部系統。第一次來？先註冊一個帳號，大約 3 分鐘。</p>' : ''));
    // 首頁不放空的區塊（2026-12-21 設計審查）：沒有公告、沒有報名中的活動時整張卡藏起來（公佈欄、活動報名頁照舊寫「目前沒有…」）；
    // 公告藏起來時行事曆佔滿一整列。官網設定關掉的區塊（data-block）照舊由 applyConfig 決定
    const hideEmpty = (sel, none) => { const el = $(sel), card = el && el.closest('section'); if (!card) return; if (none) { card.hidden = true; card.dataset.empty = '1'; } else if (card.dataset.empty) { delete card.dataset.empty; if (!o) card.hidden = false; } };
    hideEmpty('#homeNews', !notices.length);
    hideEmpty('#homeEvents', !events.some((e) => e.state === '報名中'));
    const two = $('#homeTwo');
    if (two) two.classList.toggle('solo', $$('section', two).filter((x) => !x.hidden).length < 2);
    // 分團頁
    const u = document.body.dataset.unit;
    if (u) {
      set('#unitCal', (cal ? sheetRows(cal.filter((x) => x.groups.indexOf(u) >= 0).slice(0, 6)) : calRows(meetings.filter((m) => forUnit(m.target, u)).slice(0, 6))) || empty('近期沒有排定的集會。'));
      set('#unitNews', newsRows(notices.filter((n) => forUnit(n.target, u)).slice(0, 6), true) || empty(NO_NOTICE));
    }
    // 行事曆、公佈欄
    const calDraw = (v) => {
      const ms = meetings.filter((m) => !v || m.target === v);
      if ($('#calMonth')) mountMonth($('#calMonth'), meetEntries(ms), today, { none: '這個月沒有排定的集會。' });
      set('#calList', calRows(ms) || empty('沒有排定的集會。'));
    };
    drawSheetCal.today = today;
    if ($('#calList') && cal) drawSheetCal(cal, o);
    else if ($('#calList')) { chips($('#calFilter'), o, calDraw); calDraw(''); }
    const newsDraw = (v) => set('#newsList', newsRows(notices.filter((n) => !v || n.target === v), true) || empty(NO_NOTICE));
    if ($('#newsList')) { chips($('#newsFilter'), o, newsDraw); newsDraw(''); }
    set('#eventList', eventRows(events) || empty(NO_EVENT));
    // 關於、加入
    set('#aboutText', isDraft(d.about) ? empty('這一頁的內容團長還在準備中。') : rich(d.about));
    if ($('#activityCard') && d.activity) { $('#activityCard').hidden = false; set('#activityText', rich(d.activity)); }
    const t = (o && o.text) || {};
    if ($('#joinMore') && !isDraft(t.join)) { $('#joinMore').hidden = false; set('#joinText', rich(t.join)); }
    // 首頁「歡迎新家長」的「費用與時間」（附錄第 118 點）：照官網設定有勾顯示的收費、集會時間；都沒勾就整張不出現
    const wf = $('#wFee'), feeInfo = shownInfo(o, ['fee', 'time']);
    if (wf) { set('#wFeeList', feeInfo.map(([k, label, text]) => `<dt>${esc(label)}</dt><dd data-info="${k}">${esc(text)}</dd>`).join('')); wf.hidden = !feeInfo.length; }
    // 聯絡與集會資訊（附錄第 115 點）：只放有勾顯示的；一項都沒有、也沒有 FB 網址時整張卡不出現
    const info = shownInfo(o);
    if ($('#infoCard')) {
      set('#infoList', info.map(([k, label, text]) => `<dt>${esc(label)}</dt><dd data-info="${k}">${esc(text)}</dd>`).join(''));
      set('#infoFb', fb ? `<p><a class="btn s" rel="noopener" href="${esc(fb)}">22 團 FB 粉絲專頁</a></p>` : '');
      $('#infoCard').hidden = !info.length && !fb;
      // 加入步驟第 1 步：有聯絡方式時直接說去哪裡找（附錄第 121 點）
      // 只有 FB、沒有勾任何聯絡資訊時：先說私訊 FB，再留團集會找團長的退路（2026-12-21 設計審查）
      if ($('#joinHow') && info.length) set('#joinHow', '用這一頁最下面「聯絡與集會資訊」的方式找我們' + (fb ? '（FB 粉絲專頁可以私訊）' : ''));
      else if ($('#joinHow') && fb) set('#joinHow', '到這一頁最下面的 FB 粉絲專頁私訊我們，或團集會時直接找團長（集會時間在「行事曆」頁）');
    }
    // 註冊教學「還沒入團的家長」：有勾顯示的聯絡方式才帶出來
    const rc = $('#regContact'), contact = shownInfo(o, ['contact'])[0];
    if (rc) { rc.innerHTML = contact ? `<p><b>聯絡方式</b></p>${para(contact[2])}` : ''; rc.hidden = !contact; }
    // A4 列印版「有問題請找」：有勾顯示的聯絡方式就印出來；沒有就留空格給團長手寫（附錄第 125 點⑦）
    const pc = $('#printContact');
    if (pc && contact) { pc.innerHTML = para(contact[2]); pc.hidden = false; set('#printAsk', '有問題請找：'); }
    // 花絮、下載
    const gal = ((o && o.gallery) || []).slice().sort((a, b) => (a.date < b.date ? 1 : -1));
    set('#galleryList', gal.map((g) => `<div class="event"><div><b>${esc(g.title)}</b>${g.date ? `<p>${esc(g.date.replace(/-/g, '/'))}</p>` : ''}${g.note ? `<p class="muted">${esc(g.note)}</p>` : ''}</div><a class="btn s" rel="noopener" href="${esc(safeUrl(g.url))}">看相簿</a></div>`).join('') || (empty('花絮整理中，下次活動後會放上來。') + (fb ? `<p><a class="btn s" rel="noopener" href="${esc(fb)}">到 FB 粉絲專頁看照片</a></p>` : '')));
  }

  // ═════ 各分團的進程與章（附錄第 108 點）：讀公開 API catalog，畫出每一級、每一項與每一個章；可以搜尋 ═════
  /** 不加「級」的級別名稱（和 Logic.levelLabel 一樣） */
  const LEVEL_PLAIN = ['剛入團', '長城', '國花', '見習羅浮', '授銜羅浮', '服務羅浮'];
  const lvName = (x) => (LEVEL_PLAIN.indexOf(x) >= 0 || /級$/.test(x) ? x : x + '級');
  function loadCatalog(sec) {
    const key = 'site:cat:' + sec;
    let c = null;
    try { c = JSON.parse(ls.get(key) || 'null'); } catch (e) { c = null; }
    const fresh = post('catalog', { section: sec }).then((d) => {
      const data = { units: d.units || [], levels: d.levels || [], badgeGroups: d.badgeGroups || null, badgeLabel: d.badgeLabel || '', verified: d.verified };
      ls.set(key, JSON.stringify({ at: Date.now(), data }));
      return data;
    });
    // 暫存過期也先拿來畫（背景會換成新的），家長不用對著「載入中」等後端醒來（附錄第 121 點）
    return { cached: c && c.data ? c.data : null, fresh };
  }
  /** 本團細項（只有幼童軍有）：收合在項目下面 */
  function subHtml(it, mk) {
    const gs = it.details || [];
    if (!gs.length) return '';
    const n = gs.reduce((a, g) => a + (g.subs || []).length, 0);
    // 摘要：第一條細項的前 14 字（從該組自己的細項摘錄，不編造；超過才加 …）
    const first = (gs[0] && (gs[0].subs || [])[0]) || '';
    const cut = first.length > 14 ? first.slice(0, 14) + '…' : first;
    return `<details class="sub"><summary>本團細項 ${n} 條${first ? `<span class="subsum">：${mk(cut)}</span>` : ''}</summary>${gs.map((g) => `${gs.length > 1 && g.group ? `<p class="g">${mk(g.group)}</p>` : ''}<ul>${(g.subs || []).map((t) => `<li>${mk(t)}</li>`).join('')}</ul>${g.standard ? `<p class="std">通過標準：${mk(g.standard)}</p>` : ''}${g.life ? `<p class="std">生活應用：${mk(g.life)}</p>` : ''}`).join('')}</details>`;
  }
  /** 一級或一個章的項目：依大項分組，編號接續 */
  function itemsHtml(u, mk) {
    const groups = [];
    u.items.forEach((it) => { let g = groups.find((x) => x.name === it.section); if (!g) groups.push((g = { name: it.section, items: [] })); g.items.push(it); });
    const named = groups.length > 1 || (groups[0] && groups[0].name && groups[0].name !== '－');
    let n = 0;
    return groups.map((g) => { const start = n + 1; n += g.items.length;
      return `${named ? `<h3 class="grp">${mk(g.name)}</h3>` : ''}<ol class="items" start="${start}">${g.items.map((it) => `<li>${mk(it.text)}${subHtml(it, mk)}</li>`).join('')}</ol>`; }).join('');
  }
  // ───── 章的圖示（和團部系統 web/index.html 的 triBadge 同一個樣子）：三角形＋分類顏色＋章名第一個字；團長上傳的章圖優先 ─────
  const FLEUR = '<g fill="#FFD84D" transform="translate(50 36)"><path d="M0-8C3-5 3-1 0 3C-3-1-3-5 0-8Z"/><path d="M-1 1C-4-4-9-2-7 2C-5 0-3 1-1 3Z"/><path d="M1 1C4-4 9-2 7 2C5 0 3 1 1 3Z"/><rect x="-5" y="3" width="10" height="2.2" rx="1.1"/></g>';
  const BADGE_COLOR = { 健身類: '#0B8A3E', 運動類: '#0B8A3E', 服務類: '#E3101B', 技巧類: '#1360B5', 技能類: '#1360B5', 興趣類: '#8A4FBF' };
  const triBadge = (color, ch) => `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 7L95 86H5Z" fill="#F5C21B" stroke="#F5C21B" stroke-width="10" stroke-linejoin="round"/><path d="M50 15L87 81H13Z" fill="${color}" stroke="${color}" stroke-width="5" stroke-linejoin="round"/>${FLEUR}<text x="50" y="64" font-size="25" font-weight="700" fill="#fff" text-anchor="middle" dominant-baseline="middle">${esc(ch)}</text></svg>`;
  /** 公開章圖（unitImages）：鍵小狼「類別|名稱」，其他分團「分團|類別|名稱」 */
  let imgs = null;
  try { const c = JSON.parse(ls.get('site:img') || 'null'); if (c && Date.now() - c.at < CACHE_MS) imgs = c.data; } catch (e) { imgs = null; }
  const okImg = (src) => /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(String(src || ''));
  function iconHtml(u, pg, big) {
    const key = (pg === '小狼' ? '' : pg + '|') + u.category + '|' + u.unit;
    const src = imgs && imgs[key];
    const cls = 'bic' + (big ? ' big' : '');
    if (okImg(src)) return `<span class="${cls} img"><img src="${src}" alt=""></span>`;
    if (u.category !== '技能章') return '';
    return BADGE_COLOR[u.group] ? `<span class="${cls}">${triBadge(BADGE_COLOR[u.group], String(u.unit).slice(0, 1))}</span>` : `<span class="${cls} mono">${esc(String(u.unit).slice(0, 1))}</span>`;
  }
  let catGroup = '';
  function drawCatalog(data) {
    const box = $('#catalog'), body = $('#catBody'), pg = box.dataset.pg || box.dataset.sec;
    // 童軍以上直接顯示童軍總會公布的內容（附錄第 120 點）；只有系統裡還沒有這個分團的資料時才顯示「準備中」
    const wip = box.dataset.wip === '1' && !(data.units || []).length;
    box.hidden = wip;
    if ($('#catWip')) $('#catWip').hidden = !wip;
    if (wip) return;
    const label = data.badgeLabel || box.dataset.badge || '技能章';
    const levels = (data.levels || []).map((l) => data.units.find((u) => u.category === '進程' && u.unit === l)).filter(Boolean);
    const badges = data.units.filter((u) => u.category === '技能章');
    const hasBadges = !!box.dataset.badge && badges.length > 0;
    const view = location.hash === '#badges' && hasBadges ? 'badges' : 'progress';
    $$('#catTabs a').forEach((a) => { a.setAttribute('aria-current', String(a.dataset.v === view)); a.hidden = a.dataset.v === 'badges' && !hasBadges; });
    $('#catVerify').hidden = data.verified !== false;
    const qi = $('#catQ');
    qi.placeholder = view === 'badges' ? `搜尋${label}名稱或內容` : (box.dataset.ph || (box.dataset.ph = qi.placeholder));
    // 分類（服務類、健身類、技巧類）：只有技能章頁有
    const groups = (data.badgeGroups || []).slice();
    badges.forEach((u) => { if (u.group && groups.indexOf(u.group) < 0) groups.push(u.group); });
    const gb = $('#catGroups');
    gb.hidden = view !== 'badges' || !groups.length;
    if (view === 'badges' && groups.length) {
      if (catGroup && groups.indexOf(catGroup) < 0) catGroup = '';
      gb.innerHTML = [['', '全部']].concat(groups.map((g) => [g, g])).map(([v, t]) => `<button type="button" data-g="${esc(v)}" aria-pressed="${v === catGroup}">${esc(t)}</button>`).join('');
      $$('button', gb).forEach((b) => { b.onclick = () => { catGroup = b.dataset.g; drawCatalog(data); }; });
    }
    if (!levels.length && !badges.length) { body.innerHTML = empty('這個分團的進程還沒整理好，好了就會放上來。'); return; }
    const q = qi.value.trim();
    const mk = q ? (t) => esc(t).split(esc(q)).join(`<mark>${esc(q)}</mark>`) : (t) => esc(t);
    if (view === 'progress') {
      if (q) {
        // 搜尋進程：級別、大項、項目、本團細項
        const hits = [];
        levels.forEach((u) => u.items.forEach((it) => {
          if ((u.unit + it.section + it.text).includes(q) || (it.details || []).some((g) => (g.group + (g.subs || []).join('') + g.standard + g.life).includes(q))) hits.push({ u, it });
        }));
        body.innerHTML = `<p class="muted" id="catCount">找到 ${hits.length} 項</p>` + (hits.length ? `<ul class="hits">${hits.map(({ u, it }) => `<li><span class="tag">${esc(lvName(u.unit))}${it.section && it.section !== '－' ? '・' + mk(it.section) : ''}</span> ${mk(it.text)}${subHtml(it, mk)}</li>`).join('')}</ul>` : empty('找不到符合的項目，換個關鍵字試試。'));
        return;
      }
      body.innerHTML = `<p class="muted">共 ${levels.length} 級，點一級展開項目。</p>` + levels.map((u, i) => `<details class="lv"${i === 0 ? ' open' : ''} data-unit-name="${esc(u.unit)}"><summary>${iconHtml(u, pg)}<b>${esc(lvName(u.unit))}</b><small>${u.items.length} 項</small></summary>
        ${u.desc ? `<p>${esc(u.desc)}</p>` : ''}${u.rule ? `<p class="rule"><b>晉級條件：</b>${esc(u.rule)}</p>` : ''}${itemsHtml(u, mk)}</details>`).join('');
      return;
    }
    // 技能章：依分類篩選、依名稱或內容搜尋；點一個章展開章圖與合格標準
    const match = (u) => !q || (u.unit + (u.desc || '') + u.items.map((it) => it.text).join('')).includes(q);
    const list = badges.filter((u) => (!catGroup || u.group === catGroup) && match(u));
    const order = groups.concat(list.some((u) => !u.group) ? [''] : []);
    body.innerHTML = `<p class="muted" id="catCount">${q || catGroup ? `找到 ${list.length} 個${esc(label)}` : `共 ${badges.length} 個${esc(label)}`}，點一個章看合格標準。</p>` + (list.length ? order.map((g) => {
      const part = list.filter((u) => (u.group || '') === g);
      if (!part.length) return '';
      return `<h2 class="bgrp">${esc(g || '其他')}<small>${part.length} 個</small></h2><div class="blist">` + part.map((u) => `<details class="lv badge" data-unit-name="${esc(u.unit)}"${q && part.length === 1 && list.length === 1 ? ' open' : ''}><summary>${iconHtml(u, pg)}<b>${mk(u.unit)}</b><small>${esc(g || '')}${g ? '・' : ''}${u.items.length} 項</small></summary>
        <div class="bdetail">${iconHtml(u, pg, true)}<div><h3 class="bname">${esc(u.unit)}${esc(label)}</h3>${u.desc ? `<p>${mk(u.desc)}</p>` : ''}<p class="std"><b>合格標準</b></p>${itemsHtml(u, mk)}</div></div></details>`).join('') + '</div>';
    }).join('') : empty(`找不到符合的${label}，換個關鍵字或分類試試。`));
  }
  function startCatalog() {
    const box = $('#catalog');
    if (!box) return;
    const { cached: c, fresh } = loadCatalog(box.dataset.sec);
    let data = c;
    const redraw = () => { if (data) drawCatalog(data); };
    $('#catQ').oninput = redraw;
    window.addEventListener('hashchange', redraw);
    redraw();
    // 第一次打開要等後端回應：超過 5 秒先說明，讀不到時給「再試一次」（附錄第 121 點）
    const retry = '<p><button type="button" class="btn s" id="catRetry">再試一次</button></p>';
    const slow = setTimeout(() => { if (!data && $('#catBody')) $('#catBody').insertAdjacentHTML('beforeend', '<p class="muted" id="catSlow">資料還在路上，第一次打開會比較久。如果一直沒有出現，請按「再試一次」。</p>' + retry); }, 5000);
    box.addEventListener('click', (ev) => { if (ev.target.closest('#catRetry')) location.reload(); });
    fresh.then((d) => { clearTimeout(slow); data = d; redraw(); }).catch(() => { clearTimeout(slow); if (!data) $('#catBody').innerHTML = empty('暫時讀不到資料。') + retry; });
    // 章圖（團長上傳的）：讀到後重畫
    post('unitImages').then((d) => { imgs = (d && d.images) || {}; ls.set('site:img', JSON.stringify({ at: Date.now(), data: imgs })); redraw(); }).catch(() => {});
  }

  // <blogHtml>（網誌內文排版，SPEC 附錄第 123 點；官網 site.js 和系統 web/index.html 一字不差，npm test 會比對）
  // 內容一律先跳脫：空一行分段、「## 」開頭是小標、單獨一行 [圖1] 放第 1 張圖、https 網址變連結；沒放進內文的圖片排在最後
  const BLOG_IMG_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
  const BLOG_URL_RE = /https:\/\/[^\s<>"'\u3000-\u303f\uff00-\uffef]+/g;
  const blogLink = (s) => {
    let out = '', last = 0;
    String(s).replace(BLOG_URL_RE, (u, at) => {
      const tail = /[.,!?;:)\]]+$/.exec(u);
      const url = tail ? u.slice(0, -tail[0].length) : u;
      out += esc(s.slice(last, at)) + `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>`;
      last = at + url.length;
      return u;
    });
    return out + esc(s.slice(last));
  };
  const blogHtml = (text, imgs) => {
    const list = imgs || [], used = {};
    const img = (n) => {
      const src = list[n - 1];
      if (used[n] || !BLOG_IMG_RE.test(String(src || ''))) return '';
      used[n] = true;
      return `<figure class="bimg"><img src="${src}" alt="文章圖片 ${n}" loading="lazy"></figure>`;
    };
    const body = String(text || '').replace(/\r\n?/g, '\n').split(/\n{2,}/).map((p) => {
      const t = p.trim();
      if (!t) return '';
      const m = /^\[圖(\d{1,2})\]$/.exec(t);
      if (m) return img(+m[1]);
      if (/^## /.test(t) && t.indexOf('\n') < 0) return `<h2>${esc(t.slice(3).trim())}</h2>`;
      return `<p>${t.split('\n').map(blogLink).join('<br>')}</p>`;
    }).join('');
    return body + list.map((_, i) => img(i + 1)).join('');
  };
  // </blogHtml>

  // ═════ 網誌（附錄第 123 點）：列表讀公開的 blog；網址帶 ?id= 時讀單篇 blogPost。只給團員家長看的文章要到系統登入後看 ═════
  const blogMeta = (p) => [p.date && esc(p.date), p.category && `<span class="tag">${esc(p.category)}</span>`, p.byline && esc(p.byline)].filter(Boolean).join('・');
  const blogUrl = (id) => ROOT() + 'blog/?id=' + encodeURIComponent(id);
  function blogArticle(p) {
    const links = (p.links || []).map((x) => (safeUrl(x.url) ? `<li><a href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener noreferrer">${esc(x.title || '附件')}</a></li>` : '')).join('');
    return `<p class="backjoin"><a class="btn s" href="${ROOT()}blog/">回網誌列表</a></p><h1>${esc(p.title)}</h1><p class="muted bmeta">${blogMeta(p)}</p>
      <div class="text blogtext">${blogHtml(p.content, p.images)}</div>${links ? `<h2>附件</h2><ul class="blinks">${links}</ul>` : ''}`;
  }
  function startBlog() {
    const box = $('#blogList');
    if (!box) return;
    const art = $('#blogPost'), listCard = $('#blogBox');
    let id = '';
    try { id = new URLSearchParams(location.search).get('id') || ''; } catch (e) { id = ''; }
    const retry = '<p><button type="button" class="btn s" data-blog-retry>再試一次</button></p>';
    document.addEventListener('click', (ev) => { if (ev.target.closest('[data-blog-retry]')) location.reload(); });
    if (id) {
      listCard.hidden = true; art.hidden = false;
      post('blogPost', { id }).then((d) => {
        if (d.needLogin) { art.innerHTML = `<h1>網誌</h1><p>這篇文章只給 22 團的團員與家長看，請先登入團部系統。</p><p class="cta"><a class="btn p" href="${esc(sys('blog=' + encodeURIComponent(id)))}">登入後查看</a></p><p><a href="${ROOT()}blog/">回網誌列表</a></p>`; return; }
        art.innerHTML = blogArticle(d.post);
        document.title = d.post.title + '｜' + document.title.replace(/^網誌｜/, '');
      }).catch((e) => { art.innerHTML = `<h1>網誌</h1>${empty(/找不到/.test(e.message) ? e.message : '暫時讀不到這篇文章，請檢查網路後再試一次。')}${retry}<p><a href="${ROOT()}blog/">回網誌列表</a></p>`; });
      return;
    }
    post('blog').then((d) => {
      const posts = d.posts || [];
      const cats = [...new Set(posts.map((p) => p.category).filter(Boolean))];
      const drawList = (c) => {
        const list = posts.filter((p) => !c || p.category === c);
        box.innerHTML = list.length ? list.map((p) => `<a class="row brow" href="${esc(blogUrl(p.id))}"><span class="t"><b>${esc(p.title)}</b><small>${blogMeta(p)}</small><small class="bex">${esc(p.excerpt)}</small></span></a>`).join('') : empty('還沒有文章。');
      };
      const f = $('#blogFilter');
      if (f && cats.length > 1) {
        f.innerHTML = ['', ...cats].map((c) => `<button type="button" data-c="${esc(c)}" aria-pressed="${c ? 'false' : 'true'}">${esc(c || '全部')}</button>`).join('');
        f.onclick = (ev) => { const b = ev.target.closest('button'); if (!b) return; $$('button', f).forEach((x) => x.setAttribute('aria-pressed', String(x === b))); drawList(b.dataset.c); };
      }
      drawList('');
      if ($('#blogMember')) $('#blogMember').hidden = !d.memberPosts;
    }).catch(() => { box.innerHTML = empty('暫時讀不到文章，請檢查網路後再試一次。') + retry; });
  }

  // <signupPrep>（tests/signupprep.test.js 會把這一段拿出來單獨跑）
  /** 家長註冊還沒開放時顯示提醒（附錄第 132 點）：只看公開的 consentText 的 incomplete，只切換 hidden，字寫在網頁裡 */
  function startSignupPrep(box, ask) {
    if (!box) return Promise.resolve(false);
    return ask('consentText').then((c) => { box.hidden = !(c && c.incomplete === true); return !box.hidden; }).catch(() => { box.hidden = true; return false; });
  }
  // </signupPrep>

  function fail() {
    $$('.dyn').forEach((el) => { if (/載入中/.test(el.textContent)) el.innerHTML = empty('暫時讀不到資料，請檢查網路後再試一次。') + '<p><button type="button" class="btn s" data-retry>重新載入</button></p>'; });
    // 重試：整頁重新載入（和晉級內頁的 #catRetry 同一個做法），各區會再向後端讀一次
    $$('[data-retry]').forEach((b) => { b.onclick = () => location.reload(); });
  }

  function start() {
    // 已登入過（勾「記住我」）的人：右上角直接進系統
    const lb = $('#loginBtn');
    if (lb && ls.get('token')) { lb.textContent = '進入系統'; lb.href = sys(''); }
    // 手機選單
    const mb = $('.menu'), nav = $('#nav');
    if (mb && nav) mb.onclick = () => { const open = mb.getAttribute('aria-expanded') !== 'true'; mb.setAttribute('aria-expanded', String(open)); document.body.classList.toggle('nav-open', open); };
    // 家長註冊教學的列印版（附錄第 113 點）
    $$('[data-print]').forEach((b) => { b.onclick = () => window.print(); });
    startCatalog();
    startBlog();
    // 家長註冊還沒開放：加入我們、註冊教學的按鈕下面提醒一句（附錄第 132 點）
    startSignupPrep($('#signupPrep'), post);
    // 白話小詞典搜尋：dt／dd 成對顯示或隱藏，零結果顯示提示
    const gq = $('#glossQ');
    if (gq) {
      const terms = $$('#glossary dt').map((dt) => [dt, dt.nextElementSibling]);
      gq.addEventListener('input', () => {
        const q = gq.value.trim();
        let n = 0;
        terms.forEach(([dt, dd]) => {
          const hit = !q || (dt.textContent + (dd ? dd.textContent : '')).includes(q);
          dt.hidden = !hit; if (dd) dd.hidden = !hit;
          if (hit) n++;
        });
        const none = $('#glossNone'); if (none) none.hidden = n > 0;
      });
    }
    const c = cached();
    if (c) draw(c);
    load().then(draw).catch(() => { if (!c) fail(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
  window.__site = { applyConfig, isDraft };
})();
