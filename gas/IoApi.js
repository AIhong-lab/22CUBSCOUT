// 匯入與匯出（SPEC 附錄第 85 點）：舊的頒章紀錄、舊的出席紀錄、活動、單一團員的完整紀錄。
// 匯入一律「全部檢查通過才寫入」，而且只新增、不覆蓋既有紀錄；dryRun=true 只檢查不寫入（給畫面預覽）。
// 團員名單匯入沿用 cubImport（TeamApi.js）；行事曆匯入沿用 meetingSave 的多行格式；整套備份沿用 backupNow（Backup.js）。

var IO_MAX_AWARD_ROWS = 500, IO_MAX_ATT_DATES = 60, IO_MAX_ATT_ROWS = 200, IO_MAX_EVENTS = 30;

/** 目前分團「姓名 → 團員」；同名的記在 dup（匯入時不知道是哪一位，要擋下來） */
function ioCubsByName_() {
  var by = {}, dup = {};
  secCubs_().forEach(function (c) {
    if (c.status === '已匿名') return;
    if (by[c.name]) dup[c.name] = true;
    by[c.name] = c;
  });
  return { by: by, dup: dup };
}
function ioDate_(v) {
  var m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/.exec(Logic.clean(v));
  var d = m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : '';
  return Logic.isDateStr(d) ? d : '';
}

/**
 * 匯入舊的頒章紀錄：rows = [{ name, unit, date }]（每列一位團員的一個級別或章）。
 * 等於替每一列做一次「補登頒章」：該級（章）的項目全部打勾、寫一筆頒章，不發通知；
 * 進程較低的級別沒有紀錄時，用同一天一併補上。已經有頒章紀錄的略過。
 */
registerAdmin_('awardImport', 'backfill', function (req, who) {
  var rows = Array.isArray(req.rows) ? req.rows : [];
  if (!rows.length) throw new ApiError(ERR.BAD_INPUT, '沒有可以匯入的資料。');
  if (rows.length > IO_MAX_AWARD_ROWS) throw new ApiError(ERR.BAD_INPUT, '一次最多匯入 ' + IO_MAX_AWARD_ROWS + ' 列，請分批。');
  return withLock_(function () {
    var sec = curSec_(), cubs = ioCubsByName_(), items = sectionItems_(sec), today = today_(), levels = Logic.levelsOf(sec);
    var unitOk = {};
    items.forEach(function (i) { if (i.enabled) unitOk[i.category + '|' + i.unit] = true; });
    var errors = [], list = [], seen = {};
    rows.forEach(function (r, i) {
      var no = '第 ' + (i + 1) + ' 列', name = Logic.clean(r && r.name), unit = Logic.clean(r && r.unit).replace(/級$/, ''), date = ioDate_(r && r.date);
      if (!cubs.by[name]) { errors.push(no + '：名單裡找不到「' + name + '」'); return; }
      if (cubs.dup[name]) { errors.push(no + '：有兩位以上叫「' + name + '」，請到團員頁個別補登'); return; }
      var category = Logic.isLevelOf(sec, unit) ? Logic.CATEGORY.PROGRESS : Logic.CATEGORY.BADGE;
      if (!unitOk[category + '|' + unit]) { errors.push(no + '：找不到級別或章「' + unit + '」（' + name + '）'); return; }
      if (!date) { errors.push(no + '：頒發日期不正確（' + name + '　' + unit + '）'); return; }
      if (date > today) { errors.push(no + '：頒發日期不可以是未來（' + name + '　' + unit + '）'); return; }
      var k = name + '|' + category + '|' + unit;
      if (seen[k]) { errors.push(no + '：「' + name + '　' + unit + '」重複了'); return; }
      seen[k] = true;
      list.push({ cub: cubs.by[name], category: category, unit: unit, date: date });
    });
    if (errors.length) throw new ApiError(ERR.BAD_INPUT, errors.slice(0, 30).join('\n') + (errors.length > 30 ? '\n……還有 ' + (errors.length - 30) + ' 個問題' : ''));
    // 低的級別先處理，檔案裡有寫日期的就用它；沒寫的較低級別用較高那一級的日期補上
    list.sort(function (a, b) { return levels.indexOf(a.unit) - levels.indexOf(b.unit); });
    var comps = loadCompletions_(), awards = loadAwards_(), newComps = [], newAwards = [], skipped = [], now = new Date(), touched = {};
    var apply = function (cub, category, unit, date) {
      var p = Logic.planBackfill({ cubId: cub.cubId, section: cub.section, category: category, unit: unit, date: date, occasion: '', signer: who.account.accountId, items: items, completions: comps, awards: awards });
      if (p.alreadyAwarded) return false;
      p.missingLowerLevels.forEach(function (lv) { apply(cub, Logic.CATEGORY.PROGRESS, lv, date); });
      // 補過較低級別後重算一次，避免同一項目重複寫入
      p = Logic.planBackfill({ cubId: cub.cubId, section: cub.section, category: category, unit: unit, date: date, occasion: '', signer: who.account.accountId, items: items, completions: comps, awards: awards });
      p.newCompletions.forEach(function (c) { comps.push(c); newComps.push(Logic.completionToRow(c)); });
      awards.push(p.award);
      newAwards.push([p.award.cubId, p.award.unit, p.award.date, '', '匯入', p.award.signer, now, secCell_(cub.section)]);
      touched[cub.cubId] = true;
      return true;
    };
    list.forEach(function (x) { if (!apply(x.cub, x.category, x.unit, x.date)) skipped.push(x.cub.name + '　' + x.unit); });
    var result = { awards: newAwards.length, completions: newComps.length, skipped: skipped, dryRun: !!req.dryRun };
    if (req.dryRun || !newAwards.length) return result;
    appendRows_(SHEET.COMPLETIONS, newComps);
    appendRows_(SHEET.AWARDS, newAwards);
    logOp_(who.account.accountId, '匯入頒章紀錄', newAwards.length + ' 筆', '', '完成紀錄 ' + newComps.length + ' 筆');
    Object.keys(touched).forEach(function (id) { refreshCubLevel_(id); });
    return result;
  });
});

/**
 * 匯入舊的出席紀錄（點名表）：dates = ['2026-09-06', …]，rows = [{ name, marks: ['出席','','請假', …] }]。
 * 那一天沒有集會就新增一場「團集會」；已經有點名紀錄的格子不覆蓋。
 */
registerAdmin_('attendanceImport', 'manageCalendar', function (req, who) {
  var dates = (Array.isArray(req.dates) ? req.dates : []).map(ioDate_), rows = Array.isArray(req.rows) ? req.rows : [];
  if (!dates.length || !rows.length) throw new ApiError(ERR.BAD_INPUT, '沒有可以匯入的資料。第一列要是日期，之後每列一位團員。');
  if (dates.length > IO_MAX_ATT_DATES) throw new ApiError(ERR.BAD_INPUT, '一次最多匯入 ' + IO_MAX_ATT_DATES + ' 場集會，請分批。');
  if (rows.length > IO_MAX_ATT_ROWS) throw new ApiError(ERR.BAD_INPUT, '一次最多匯入 ' + IO_MAX_ATT_ROWS + ' 位，請分批。');
  return withLock_(function () {
    var sec = curSec_(), cubs = ioCubsByName_(), today = today_(), errors = [], seenD = {}, seenN = {};
    dates.forEach(function (d, i) {
      if (!d) errors.push('第 ' + (i + 2) + ' 欄：日期不正確（請用 2026-09-06 這種寫法）');
      else if (d > today) errors.push('第 ' + (i + 2) + ' 欄：' + d + ' 是未來的日期');
      else if (seenD[d]) errors.push('第 ' + (i + 2) + ' 欄：' + d + ' 重複了');
      seenD[d] = true;
    });
    var list = [];
    rows.forEach(function (r, i) {
      var no = '第 ' + (i + 2) + ' 列', name = Logic.clean(r && r.name), marks = Array.isArray(r && r.marks) ? r.marks : [];
      if (!cubs.by[name]) { errors.push(no + '：名單裡找不到「' + name + '」'); return; }
      if (cubs.dup[name]) { errors.push(no + '：有兩位以上叫「' + name + '」，請在點名頁個別補'); return; }
      if (seenN[name]) { errors.push(no + '：「' + name + '」重複了'); return; }
      seenN[name] = true;
      var ms = dates.map(function (d, j) {
        var m = Logic.clean(marks[j]);
        if (m && Logic.ATTEND_MARKS.indexOf(m) < 0) errors.push(no + '：「' + m + '」看不懂，只能是出席、遲到、請假或空白（' + name + '）');
        return m;
      });
      list.push({ cub: cubs.by[name], marks: ms });
    });
    if (errors.length) throw new ApiError(ERR.BAD_INPUT, errors.slice(0, 30).join('\n') + (errors.length > 30 ? '\n……還有 ' + (errors.length - 30) + ' 個問題' : ''));
    // 每個日期找目前分團看得到的集會（自己分團的優先，其次全團）；沒有就新增
    var meetings = loadMeetings_().filter(function (m) { return m.enabled && Logic.targetIncludes(m.target, sec); });
    var ids = loadMeetings_().map(function (m) { return m.meetingId; }), now = new Date(), newMeetings = [], midOf = {};
    dates.forEach(function (d) {
      var same = meetings.filter(function (m) { return m.date === d; });
      var hit = same.filter(function (m) { return m.target === sec; })[0] || same[0];
      if (hit) { midOf[d] = hit.meetingId; return; }
      var id = newId_('M', ids); ids.push(id);
      midOf[d] = id;
      newMeetings.push([id, d, '團集會', '匯入', '是', who.account.accountId, now, '一般', '是', sec, '']);
    });
    var has = {};
    loadAttendance_().forEach(function (a) { has[a.meetingId + '|' + a.cubId] = true; });
    var add = [], skipped = 0;
    list.forEach(function (x) {
      dates.forEach(function (d, j) {
        if (!x.marks[j]) return;
        // 入團（或體驗開始）之前的日期不寫，避免出席率分母錯亂
        var since = x.cub.trialStart && (!x.cub.joinDate || x.cub.trialStart < x.cub.joinDate) ? x.cub.trialStart : x.cub.joinDate;
        if (since && d < since) { skipped++; return; }
        if (has[midOf[d] + '|' + x.cub.cubId]) { skipped++; return; }
        add.push([midOf[d], x.cub.cubId, x.marks[j], who.account.accountId, now]);
      });
    });
    var result = { added: add.length, newMeetings: newMeetings.length, skipped: skipped, dryRun: !!req.dryRun };
    if (req.dryRun || !add.length) return result;
    appendRows_(SHEET.MEETINGS, newMeetings);
    appendRows_(SHEET.ATTENDANCE, add);
    logOp_(who.account.accountId, '匯入出席紀錄', add.length + ' 筆', '', '新增集會 ' + newMeetings.length + ' 場');
    return result;
  });
});

/** 匯入活動：rows = [{ title, date, endDate, regStart, regEnd, fee, capacity, desc }]；對象是目前分團，題目之後在活動頁再加 */
registerAdmin_('eventImport', 'manageEvents', function (req, who) {
  var rows = Array.isArray(req.rows) ? req.rows : [];
  if (!rows.length) throw new ApiError(ERR.BAD_INPUT, '沒有可以匯入的資料。');
  if (rows.length > IO_MAX_EVENTS) throw new ApiError(ERR.BAD_INPUT, '一次最多匯入 ' + IO_MAX_EVENTS + ' 個活動。');
  // 「2026/12/5 08:00」或「2026-12-05」→ 'YYYY-MM-DDTHH:mm'；沒寫時間時，開始＝00:00、結束＝23:59
  var stamp = function (v, end) {
    var parts = Logic.clean(v).split(/[ T]+/), d = ioDate_(parts[0]), t = /^(\d{1,2}):(\d{2})/.exec(parts[1] || '');
    return d ? d + 'T' + (t ? ('0' + t[1]).slice(-2) + ':' + t[2] : end ? '23:59' : '00:00') : '';
  };
  return withLock_(function () {
    var errors = [], list = [];
    rows.forEach(function (r, i) {
      var v = Logic.validateEvent({ title: r.title, desc: r.desc, date: ioDate_(r.date), endDate: ioDate_(r.endDate) || ioDate_(r.date), regStart: stamp(r.regStart, false), regEnd: stamp(r.regEnd, true), fee: Logic.clean(r.fee), capacity: Logic.clean(r.capacity), questions: [] });
      if (!v.ok) errors.push('第 ' + (i + 1) + ' 列（' + Logic.clean(r.title) + '）：' + v.error); else list.push(v.event);
    });
    if (errors.length) throw new ApiError(ERR.BAD_INPUT, errors.join('\n'));
    var result = { added: list.length, dryRun: !!req.dryRun };
    if (req.dryRun) return result;
    var ids = loadEvents_().map(function (e) { return e.id; }), now = new Date(), target = eventTargets_(who, undefined);
    appendRows_(SHEET.EVENTS, list.map(function (e) {
      var id = newId_('E', ids); ids.push(id);
      return [id, e.title, e.desc, e.date, e.endDate, e.regStart, e.regEnd, e.fee, '[]', '開放', who.account.accountId, now, '', '', target, e.capacity || '', '{}'];
    }));
    logOp_(who.account.accountId, '匯入活動', list.length + ' 個', '', list.map(function (e) { return e.title; }).join('、'));
    return result;
  });
});

/**
 * 匯出一位團員的完整紀錄（轉團、留存用）：基本資料、頒章、每個項目的完成情形、出席。
 * 只有文字與日期；簽核人顯示姓名，不含任何帳號ID、綁定碼。
 */
registerAdmin_('cubExport', 'viewOverview', function (req) {
  var cub = findCub_(req.cubId), names = adminNames_();
  var items = {}, comps = loadCompletions_().filter(function (c) { return c.cubId === cub.cubId && Logic.isCountedCompletion(c); });
  loadItems_().items.forEach(function (i) { items[i.id] = i; });
  var meetings = {};
  loadMeetings_().forEach(function (m) { meetings[m.meetingId] = m; });
  var rows = [['22團 團員紀錄', cub.name], ['匯出日期', today_()], [],
    ['基本資料'], ['姓名', '分團', '小隊', '入團日', '目前級別', '狀態', '職務'],
    [cub.name, cub.section, cub.squad, cub.joinDate, cub.level, cub.status, cub.role], [],
    ['頒章紀錄'], ['分團', '級別或章', '頒發日期', '場合', '備註']];
  loadAwards_().filter(function (a) { return a.cubId === cub.cubId; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; })
    .forEach(function (a) { rows.push([a.sec, a.unit, a.date, a.occasion, a.note]); });
  rows.push([], ['完成的項目'], ['分團', '類別', '級別或章', '大項', '項目', '完成日期', '簽核人', '備註']);
  comps.sort(function (a, b) { return a.date < b.date ? -1 : 1; }).forEach(function (c) {
    var it = items[c.itemId] || { sec: '', category: '', unit: '', section: '', text: '（項目已不存在）' + c.itemId };
    rows.push([it.sec, it.category, it.unit, it.section, it.text, c.date, names[c.signer] || '', c.note]);
  });
  rows.push([], ['出席紀錄'], ['日期', '集會', '狀態']);
  loadAttendance_().filter(function (a) { return a.cubId === cub.cubId && meetings[a.meetingId] && meetings[a.meetingId].enabled; })
    .map(function (a) { return [meetings[a.meetingId].date, meetings[a.meetingId].name, a.status]; })
    .sort(function (a, b) { return a[0] < b[0] ? -1 : 1; }).forEach(function (r) { rows.push(r); });
  return { filename: cub.name + '_紀錄_' + today_() + '.csv', rows: rows };
});
