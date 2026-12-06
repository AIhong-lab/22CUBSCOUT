/**
 * 榮譽章：紅章、綠章、金章（SPEC 附錄第 101 點）
 * 依《崇善童軍文教基金會榮譽制度暨獎學（助）金申請辦法》與小狼團紅章發放辦法：
 * - 出席紅章：一般團集會準時、服裝儀容通過、全程參與，點名後由服務員勾選核發（遲到不發）。
 * - 成績紅章：家長只填「達標科數」（系統不存分數），服務員確認後核發；每期不超過該期出席次數。
 * - 特殊表現紅章：家長填事蹟，可附一張獎狀照片；團部審核後決定枚數。
 * - 特殊活動紅章：大露營、童軍節等，由服務員一次發給多位（紅章或綠章）。
 * - 換章：紅 5 → 綠 1、綠 5 → 金 1、金 3 → 可申請榮譽狀（Logic.honorTotals 計算，不另外存）。
 * 一列一筆記在「榮譽章紀錄」。照片只放在雲端硬碟的系統資料夾（不進試算表、不公開），審核後過了保留天數自動刪除。
 * 只有「待審核」的列可以刪（家長取消）；已核發的要撤銷只改狀態，並寫操作日誌。
 */

var HONOR_FOLDER_NAME = '22團榮譽章佐證照片（系統用，請勿公開分享）';
var HONOR_MAX_PENDING = 10;
var HONOR_MAX_COUNT = 10;

/** 這個分團有沒有啟用榮譽章（小狼預設啟用；其他分團要自己在設定打開） */
function honorEnabled_(section) {
  var sec = Logic.sectionOf(section || curSec_()), values = loadSettings_().values;
  if (sec === Logic.DEFAULT_SECTION) return values['啟用榮譽章'] !== false;
  return values['啟用榮譽章（' + sec + '）'] === true;
}

function loadHonor_() {
  if (!ss_().getSheetByName(SHEET.HONOR)) return [];
  return readRows_(SHEET.HONOR).filter(function (r) { return Logic.clean(r[0]) && Logic.clean(r[1]); }).map(function (r) {
    return {
      id: Logic.clean(r[0]), cubId: Logic.clean(r[1]), type: Logic.clean(r[2]), kind: Logic.clean(r[3]) === '綠' ? '綠' : '紅',
      count: Math.max(0, Math.floor(Number(r[4]) || 0)), date: dateStr_(r[5]), period: Logic.clean(r[6]), note: Logic.clean(r[7]),
      status: Logic.clean(r[8]), applicant: Logic.clean(r[9]), asked: Math.max(0, Math.floor(Number(r[10]) || 0)), photoId: Logic.clean(r[11]),
      handler: Logic.clean(r[12]), handledAt: Logic.clean(r[13]), section: Logic.sectionOf(r[14]), meetingId: Logic.clean(r[15]), reply: Logic.clean(r[16]),
      _row: r._row
    };
  });
}

/** 第一次寫入前確定分頁存在（舊試算表還沒重新執行 setup 時自動補上；只新增分頁，不動其他資料） */
function ensureHonorSheet_() {
  if (!ss_().getSheetByName(SHEET.HONOR)) { ensureSheet_(SHEET.HONOR, { created: [], warnings: [], fixed: [] }); invalidate_(SHEET.HONOR); }
}

function honorRow_(h) {
  return [h.id, h.cubId, h.type, h.kind, h.count, h.date, h.period, h.note, h.status, h.applicant || '', h.asked || '', h.photoId || '',
    h.handler || '', h.handledAt || '', Logic.sectionOf(h.section) === Logic.DEFAULT_SECTION ? '' : Logic.sectionOf(h.section), h.meetingId || '', h.reply || ''];
}

function honorFolder_() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('HONOR_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* 資料夾被刪掉了，重建 */ } }
  var folder = DriveApp.createFolder(HONOR_FOLDER_NAME);
  props.setProperty('HONOR_FOLDER_ID', folder.getId());
  return folder;
}
function trashHonorPhoto_(fileId) {
  if (!fileId) return;
  try { DriveApp.getFileById(fileId).setTrashed(true); } catch (e) { /* 已經不在了 */ }
}

/** 某位團員某一期的出席次數（一般團集會）與已發的成績紅章 */
function honorGradeState_(cubId, period, rows) {
  var mById = {};
  loadMeetings_().forEach(function (m) { if (m.enabled && Logic.isDateStr(m.date)) mById[m.meetingId] = m; });
  var recs = loadAttendance_().filter(function (a) { return a.cubId === cubId && mById[a.meetingId]; })
    .map(function (a) { return { meetingId: a.meetingId, date: mById[a.meetingId].date, status: a.status, type: mById[a.meetingId].type }; });
  var issued = (rows || loadHonor_()).filter(function (h) { return h.cubId === cubId && h.type === '成績' && h.period === period.key && h.status === Logic.HONOR_STATUS.OK; })
    .reduce(function (s, h) { return s + h.count; }, 0);
  return { attended: Logic.honorAttended(recs, period), issued: issued };
}

/** 給家長看的榮譽章資料（白名單；不帶帳號ID、檔案ID） */
function honorView_(cub, today, accountId) {
  if (!honorEnabled_(cub.section) || cub.status === '已匿名') return null;
  var all = loadHonor_(), rows = all.filter(function (h) { return h.cubId === cub.cubId; });
  var period = Logic.honorPeriod(today), prev = Logic.honorPrevPeriod(period);
  var st = Logic.HONOR_STATUS;
  var one = function (h) { return { id: h.id, type: h.type, kind: h.kind, count: h.count, asked: h.asked, date: h.date, note: h.note, status: h.status, reply: h.reply, hasPhoto: !!h.photoId, mine: !!accountId && h.applicant === accountId }; };
  var byDate = function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; };
  return {
    totals: Logic.honorTotals(rows), rate: Logic.HONOR_RATE,
    canApply: cub.status === '在團',
    periods: [period, prev].map(function (p) { var g = honorGradeState_(cub.cubId, p, all); return { key: p.key, label: p.label, attended: g.attended, issued: g.issued }; }),
    pending: rows.filter(function (h) { return h.status === st.PENDING; }).sort(byDate).map(one),
    recent: rows.filter(function (h) { return h.status === st.OK || h.status === st.NO; }).sort(byDate).slice(0, 30).map(one)
  };
}

/** 家長端共用檢查：綁定、同意、家長權限、分團有啟用 */
function honorBinding_(who, cubId) {
  var binding = loadBindings_().filter(function (b) { return b.accountId === who.account.accountId && b.cubId === cubId; })[0];
  var cub = binding && loadCubs_().filter(function (c) { return c.cubId === cubId; })[0];
  if (!binding || !cub) throw new ApiError(ERR.NOT_FOUND, '找不到這位團員的資料。');
  if (bindingNeedsConsent_(binding, cub.section)) throw new ApiError(ERR.NEED_CONSENT, '個資告知內容已更新，請先閱讀並同意。');
  if (isMinorSelf_(binding, cub.section)) throw new ApiError(ERR.FORBIDDEN, '申請要由家長的帳號操作。');
  if (!honorEnabled_(cub.section)) throw new ApiError(ERR.FORBIDDEN, '這個分團目前沒有使用榮譽章。');
  return cub;
}

/**
 * 家長申請：{ cubId, type: '成績'|'特殊表現', … }
 * 成績：count（達標科數）、period（這一期或上一期的鍵）、note（例如「下學期期末」）。系統不收分數。
 * 特殊表現：title（比賽或事蹟）、date、photo（選填，JPEG data URL）、photoOk（附照片時必須同意）。
 */
function apiHonorApply_(req, who) {
  var type = Logic.clean(req.type);
  if (type !== '成績' && type !== '特殊表現') throw new ApiError(ERR.BAD_INPUT, '請選擇要申請成績紅章還是特殊表現紅章。');
  var photo = type === '特殊表現' && req.photo ? req.photo : '';
  if (photo && !Logic.isHonorPhoto(photo)) throw new ApiError(ERR.BAD_INPUT, '照片格式不對或太大，請重新選一張。');
  if (photo && req.photoOk !== true) throw new ApiError(ERR.BAD_INPUT, '請先勾選同意上傳照片。');
  return withLock_(function () {
    var cub = honorBinding_(who, Logic.clean(req.cubId));
    if (cub.status !== '在團') throw new ApiError(ERR.BAD_INPUT, '在團的團員才能申請。');
    var today = today_(), rows = loadHonor_();
    var mine = rows.filter(function (h) { return h.cubId === cub.cubId && h.status === Logic.HONOR_STATUS.PENDING; });
    if (mine.length >= HONOR_MAX_PENDING) throw new ApiError(ERR.BAD_INPUT, '等待審核的申請太多了，請等團部審核後再申請。');
    var h = { id: newId_('H', rows.map(function (x) { return x.id; })), cubId: cub.cubId, type: type, kind: '紅', count: 0, status: Logic.HONOR_STATUS.PENDING,
      applicant: who.account.accountId, section: cub.section };
    if (type === '成績') {
      var n = Math.floor(Number(req.count));
      if (!(n >= 1 && n <= 30)) throw new ApiError(ERR.BAD_INPUT, '請填寫達標科數（1～30）。');
      var cur = Logic.honorPeriod(today), prev = Logic.honorPrevPeriod(cur);
      var p = Logic.clean(req.period) === prev.key ? prev : cur;
      if (mine.some(function (x) { return x.type === '成績' && x.period === p.key; })) throw new ApiError(ERR.BAD_INPUT, '這一期已經有一筆成績紅章在等審核，請先等團部處理，或取消後重新申請。');
      // 成績紅章不會超過那一期的出席次數：出席 0 次的期別不能申請（附錄第 106 點）
      if (!(honorGradeState_(cub.cubId, p, rows).attended > 0)) throw new ApiError(ERR.BAD_INPUT, p.label + '還沒有出席紀錄，成績紅章不會超過出席次數，所以這一期還不能申請。');
      h.asked = n; h.date = today; h.period = p.key; h.note = Logic.clean(req.note).slice(0, 60);
    } else {
      var title = Logic.clean(req.title).slice(0, 80), date = Logic.clean(req.date) || today;
      if (!title) throw new ApiError(ERR.BAD_INPUT, '請填寫比賽名稱、名次或事蹟。');
      if (!Logic.isDateStr(date) || date > today) throw new ApiError(ERR.BAD_INPUT, '請填寫正確的日期（不能是未來的日期）。');
      h.asked = 0; h.date = date; h.period = Logic.honorPeriod(date).key; h.note = title;
      if (photo) {
        var blob = Utilities.newBlob(Utilities.base64Decode(photo.slice(photo.indexOf(',') + 1)), 'image/jpeg', h.id + '.jpg');
        h.photoId = honorFolder_().createFile(blob).getId();
      }
    }
    ensureHonorSheet_();
    appendRows_(SHEET.HONOR, [honorRow_(h)]);
    logOp_(who.account.accountId, '申請' + type + '紅章', cub.cubId, '', h.id + (h.photoId ? '（附照片）' : ''));
    return { id: h.id };
  });
}
AUTHED_ACTIONS.honorApply = apiHonorApply_;

/** 家長取消自己還沒審核的申請（刪掉那一列與照片） */
function apiHonorCancel_(req, who) {
  return withLock_(function () {
    var cub = honorBinding_(who, Logic.clean(req.cubId));
    var h = loadHonor_().filter(function (x) { return x.id === Logic.clean(req.id) && x.cubId === cub.cubId; })[0];
    if (!h || h.status !== Logic.HONOR_STATUS.PENDING || h.applicant !== who.account.accountId) throw new ApiError(ERR.NOT_FOUND, '找不到這筆申請，可能已經審核了。');
    trashHonorPhoto_(h.photoId);
    deleteRows_(SHEET.HONOR, [h._row]);
    logOp_(who.account.accountId, '取消紅章申請', cub.cubId, h.id, '');
    return { removed: 1 };
  });
}
AUTHED_ACTIONS.honorCancel = apiHonorCancel_;

// ───────────── 後台 ─────────────

function requireHonor_() { if (!honorEnabled_()) throw new ApiError(ERR.FORBIDDEN, curSec_() + '目前沒有使用榮譽章，可以在「設定」打開。'); }

/** 目前分團等待審核的申請筆數（後台首頁提醒用） */
function honorPendingCount_() {
  if (!honorEnabled_()) return 0;
  var mine = {};
  secCubs_().forEach(function (c) { mine[c.cubId] = true; });
  return loadHonor_().filter(function (h) { return h.status === Logic.HONOR_STATUS.PENDING && mine[h.cubId]; }).length;
}

/** 找目前分團的一筆紀錄 */
function findHonor_(id, rows) {
  var h = (rows || loadHonor_()).filter(function (x) { return x.id === Logic.clean(id); })[0];
  if (!h) throw new ApiError(ERR.NOT_FOUND, '找不到這筆紀錄，請重新整理。');
  findCub_(h.cubId); // 不在目前分團會丟 NOT_FOUND
  return h;
}

registerAdmin_('honorList', 'signoff', function (req, who) {
  if (!honorEnabled_()) return { enabled: false, pending: [], cubs: [], period: null };
  var today = today_(), period = Logic.honorPeriod(today), all = loadHonor_(), acc = accountsById_();
  var cubs = secCubs_().filter(function (c) { return c.status === '在團' || c.status === Logic.TRIAL; }), by = {};
  secCubs_().forEach(function (c) { by[c.cubId] = c; });
  var per = {};
  all.forEach(function (h) { if (by[h.cubId]) (per[h.cubId] = per[h.cubId] || []).push(h); });
  return {
    enabled: true, today: today, period: { key: period.key, label: period.label }, rate: Logic.HONOR_RATE,
    canRevoke: Logic.can(who.admin.role, 'award'),
    pending: all.filter(function (h) { return h.status === Logic.HONOR_STATUS.PENDING && by[h.cubId]; }).map(function (h) {
      var c = by[h.cubId], out = { id: h.id, cubId: c.cubId, name: c.name, squad: c.squad, type: h.type, asked: h.asked, date: h.date, note: h.note, hasPhoto: !!h.photoId,
        by: (acc[h.applicant] || {}).nickname || '（帳號已刪除）' };
      if (h.type === '成績') {
        var p = Logic.honorPeriodOfKey(h.period) || period, g = honorGradeState_(c.cubId, p, all);
        out.period = p.label; out.attended = g.attended; out.issued = g.issued; out.grant = Logic.honorGradeGrant(h.asked, g.attended, g.issued);
      }
      return out;
    }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }),
    cubs: cubs.map(function (c) {
      var t = Logic.honorTotals(per[c.cubId] || []);
      return { cubId: c.cubId, name: c.name, squad: c.squad, red: t.red, hold: t.hold, certs: t.certs, canApply: t.canApply };
    }),
    squads: squadsOf_(cubs)
  };
});

/** 一位團員的全部紀錄 */
registerAdmin_('honorCub', 'signoff', function (req) {
  requireHonor_();
  var cub = findCub_(req.cubId), names = adminNames_();
  var rows = loadHonor_().filter(function (h) { return h.cubId === cub.cubId; });
  return {
    cub: { cubId: cub.cubId, name: cub.name, squad: cub.squad }, totals: Logic.honorTotals(rows), rate: Logic.HONOR_RATE,
    rows: rows.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; }).slice(0, 300).map(function (h) {
      return { id: h.id, type: h.type, kind: h.kind, count: h.count, date: h.date, note: h.note, status: h.status, reply: h.reply, by: names[h.handler] || '' };
    })
  };
});

/** 看佐證照片（只有可以審核的人；回傳 data URL，不給雲端硬碟連結） */
registerAdmin_('honorPhoto', 'signoff', function (req) {
  requireHonor_();
  var h = findHonor_(req.id);
  if (!h.photoId) throw new ApiError(ERR.NOT_FOUND, '這筆申請沒有照片，或照片已經過了保留期限。');
  try {
    var blob = DriveApp.getFileById(h.photoId).getBlob();
    return { photo: 'data:image/jpeg;base64,' + Utilities.base64Encode(blob.getBytes()) };
  } catch (e) { throw new ApiError(ERR.NOT_FOUND, '照片已經不在了。'); }
});

/** 審核：{ id, ok, count, kind, reply }。ok=true 核發（特殊表現由團部決定枚數；成績依達標科數並套用出席上限），false＝這次不核發 */
registerAdmin_('honorReview', 'signoff', function (req, who) {
  requireHonor_();
  var reply = Logic.clean(req.reply).slice(0, 80);
  return withLock_(function () {
    var all = loadHonor_(), h = findHonor_(req.id, all);
    if (h.status !== Logic.HONOR_STATUS.PENDING) throw new ApiError(ERR.NOT_FOUND, '這筆申請已經處理過了，請重新整理。');
    var before = h.status;
    if (req.ok === false) {
      h.status = Logic.HONOR_STATUS.NO; h.count = 0;
    } else {
      var n = Math.floor(Number(req.count));
      if (h.type === '成績') {
        if (!(n >= 1 && n <= 30)) n = h.asked;
        var p = Logic.honorPeriodOfKey(h.period) || Logic.honorPeriod(today_()), g = honorGradeState_(h.cubId, p, all);
        var grant = Logic.honorGradeGrant(n, g.attended, g.issued);
        if (!grant) throw new ApiError(ERR.BAD_INPUT, '這一期的成績紅章已經發到出席次數的上限（出席 ' + g.attended + ' 次、已發 ' + g.issued + ' 枚）。可以等出席次數增加後再核發，或按「這次不核發」。');
        h.count = grant;
        if (grant < n && !reply) reply = '達標 ' + n + ' 科，依本期出席 ' + g.attended + ' 次核發 ' + grant + ' 枚';
      } else {
        if (!(n >= 1 && n <= HONOR_MAX_COUNT)) throw new ApiError(ERR.BAD_INPUT, '請填寫要核發的枚數（1～' + HONOR_MAX_COUNT + '）。');
        h.count = n;
        h.kind = Logic.clean(req.kind) === '綠' ? '綠' : '紅';
      }
      h.status = Logic.HONOR_STATUS.OK;
    }
    h.handler = who.account.accountId; h.handledAt = nowStamp_(); h.reply = reply;
    // 保留天數設 0：審核完就刪照片
    if (h.photoId && Number(loadSettings_().values['榮譽章照片保留天數']) === 0) { trashHonorPhoto_(h.photoId); h.photoId = ''; }
    updateRows_(SHEET.HONOR, [{ row: h._row, values: honorRow_(h) }]);
    logOp_(who.account.accountId, '審核紅章申請', h.cubId, before, h.id + ' ' + h.status + (h.count ? ' ' + h.kind + '章 ' + h.count + ' 枚' : ''));
    return { status: h.status, count: h.count };
  });
});

/**
 * 直接發章：{ cubIds, type, kind, count, date, note }
 * 特殊活動、其他、特殊表現：每人發 count 枚。成績：每人最多發到該期出席次數的上限（超過的自動減少，0 枚的略過）。
 */
registerAdmin_('honorGrant', 'signoff', function (req, who) {
  requireHonor_();
  var type = Logic.clean(req.type), kind = Logic.clean(req.kind) === '綠' ? '綠' : '紅';
  if (Logic.HONOR_TYPES.indexOf(type) < 0 || type === '出席') throw new ApiError(ERR.BAD_INPUT, '請選擇類別（成績、特殊表現、特殊活動或其他）。出席紅章請在點名頁核發。');
  var n = Math.floor(Number(req.count));
  if (!(n >= 1 && n <= (type === '成績' ? 30 : HONOR_MAX_COUNT))) throw new ApiError(ERR.BAD_INPUT, '請填寫枚數（1～' + (type === '成績' ? 30 : HONOR_MAX_COUNT) + '）。');
  if (type === '成績') kind = '紅';
  var date = Logic.clean(req.date) || today_();
  if (!Logic.isDateStr(date) || date > today_()) throw new ApiError(ERR.BAD_INPUT, '請填寫正確的日期（不能是未來的日期）。');
  var note = Logic.clean(req.note).slice(0, 80);
  if (!note && type !== '成績') throw new ApiError(ERR.BAD_INPUT, '請填寫說明（例如活動名稱）。');
  var ids = (Array.isArray(req.cubIds) ? req.cubIds : []).map(Logic.clean).filter(String);
  if (!ids.length || ids.length > 200) throw new ApiError(ERR.BAD_INPUT, '請先勾選要發章的團員。');
  return withLock_(function () {
    var all = loadHonor_(), used = all.map(function (x) { return x.id; }), period = Logic.honorPeriod(date), seen = {}, add = [], capped = 0, skipped = 0;
    ids.forEach(function (id) {
      if (seen[id]) return;
      seen[id] = true;
      var cub = findCub_(id), count = n;
      if (type === '成績') {
        var g = honorGradeState_(cub.cubId, period, all);
        count = Logic.honorGradeGrant(n, g.attended, g.issued);
        if (count < n) capped++;
        if (!count) { skipped++; return; }
      }
      var h = { id: newId_('H', used), cubId: cub.cubId, type: type, kind: kind, count: count, date: date, period: period.key, note: note, status: Logic.HONOR_STATUS.OK,
        handler: who.account.accountId, handledAt: nowStamp_(), section: cub.section };
      used.push(h.id);
      add.push(honorRow_(h));
    });
    if (add.length) {
      ensureHonorSheet_();
      appendRows_(SHEET.HONOR, add);
      logOp_(who.account.accountId, '發' + type + kind + '章', add.length + ' 位', '', date + ' 每人 ' + n + ' 枚' + (note ? '：' + note : ''));
    }
    return { added: add.length, capped: capped, skipped: skipped };
  });
});

/** 撤銷一筆已核發的紀錄（只改狀態，紀錄留著）。團長 */
registerAdmin_('honorRevoke', 'award', function (req, who) {
  requireHonor_();
  return withLock_(function () {
    var h = findHonor_(req.id);
    if (h.status !== Logic.HONOR_STATUS.OK) throw new ApiError(ERR.BAD_INPUT, '只有已核發的紀錄可以撤銷。');
    var before = h.type + ' ' + h.kind + '章 ' + h.count + ' 枚 ' + h.date;
    h.status = Logic.HONOR_STATUS.REVOKED; h.reply = Logic.clean(req.reply).slice(0, 80) || h.reply;
    h.handler = who.account.accountId; h.handledAt = nowStamp_();
    updateRows_(SHEET.HONOR, [{ row: h._row, values: honorRow_(h) }]);
    logOp_(who.account.accountId, '撤銷榮譽章', h.cubId, before, h.id + ' ' + h.status);
    return { status: h.status };
  });
});

/** 登記已申請榮譽狀（每張用掉 3 枚金章）。團長 */
registerAdmin_('honorCert', 'award', function (req, who) {
  requireHonor_();
  var date = Logic.clean(req.date) || today_();
  if (!Logic.isDateStr(date) || date > today_()) throw new ApiError(ERR.BAD_INPUT, '請填寫正確的日期（不能是未來的日期）。');
  return withLock_(function () {
    var cub = findCub_(req.cubId), all = loadHonor_();
    var t = Logic.honorTotals(all.filter(function (h) { return h.cubId === cub.cubId; }));
    if (t.canApply < 1) throw new ApiError(ERR.BAD_INPUT, '金章滿 ' + Logic.HONOR_RATE.goldPerCert + ' 枚才能申請榮譽狀。');
    var h = { id: newId_('H', all.map(function (x) { return x.id; })), cubId: cub.cubId, type: Logic.HONOR_CERT, kind: '紅', count: 1, date: date, period: Logic.honorPeriod(date).key,
      note: Logic.clean(req.note).slice(0, 80), status: Logic.HONOR_STATUS.OK, handler: who.account.accountId, handledAt: nowStamp_(), section: cub.section };
    appendRows_(SHEET.HONOR, [honorRow_(h)]);
    logOp_(who.account.accountId, '登記榮譽狀申請', cub.cubId, '', h.id + ' ' + date);
    return { id: h.id };
  });
});

// ───────────── 出席紅章（點名之後） ─────────────

/** 這場集會誰可以拿出席紅章：準時出席的人（遲到、請假不發）；has＝已經發了 */
registerAdmin_('honorAttendGet', 'attendance', function (req) {
  var m = findMeeting_(req.meetingId);
  if (!honorEnabled_() || m.type !== '一般') return { enabled: false, cubs: [] };
  var st = {}, has = {};
  loadAttendance_().forEach(function (a) { if (a.meetingId === m.meetingId) st[a.cubId] = a.status; });
  loadHonor_().forEach(function (h) { if (h.type === '出席' && h.meetingId === m.meetingId && h.status === Logic.HONOR_STATUS.OK) has[h.cubId] = true; });
  var cubs = cubsOnDate_(m.date, m.type).filter(function (c) { return st[c.cubId] === '出席'; });
  return { enabled: true, saved: Object.keys(has).length > 0,
    cubs: cubs.map(function (c) { return { cubId: c.cubId, name: c.name, squad: c.squad, has: !!has[c.cubId] }; }) };
});

/** 儲存出席紅章：{ meetingId, cubIds }＝這場集會（目前分團）要發的人；沒勾到的把先前發的拿掉 */
registerAdmin_('honorAttendSave', 'attendance', function (req, who) {
  requireHonor_();
  var want = {};
  (Array.isArray(req.cubIds) ? req.cubIds : []).slice(0, 500).forEach(function (id) { want[Logic.clean(id)] = true; });
  return withLock_(function () {
    var m = findMeeting_(req.meetingId);
    if (m.type !== '一般') throw new ApiError(ERR.BAD_INPUT, '出席紅章只在一般團集會核發；大活動請到「榮譽章 → 發章」選特殊活動。');
    if (m.date > today_()) throw new ApiError(ERR.BAD_INPUT, '集會還沒到，不能先發出席紅章。');
    var st = {}, mine = {};
    loadAttendance_().forEach(function (a) { if (a.meetingId === m.meetingId) st[a.cubId] = a.status; });
    cubsOnDate_(m.date, m.type).forEach(function (c) { mine[c.cubId] = c; });
    var all = loadHonor_(), used = all.map(function (x) { return x.id; }), cur = {};
    all.forEach(function (h) { if (h.type === '出席' && h.meetingId === m.meetingId && h.status === Logic.HONOR_STATUS.OK && mine[h.cubId]) cur[h.cubId] = h; });
    var add = [], del = [], period = Logic.honorPeriod(m.date);
    Object.keys(mine).forEach(function (id) {
      var ok = want[id] && st[id] === '出席';
      if (ok && !cur[id]) {
        var h = { id: newId_('H', used), cubId: id, type: '出席', kind: '紅', count: 1, date: m.date, period: period.key, note: m.name, status: Logic.HONOR_STATUS.OK,
          handler: who.account.accountId, handledAt: nowStamp_(), section: mine[id].section, meetingId: m.meetingId };
        used.push(h.id); add.push(honorRow_(h));
      } else if (!ok && cur[id]) del.push(cur[id]._row);
    });
    // 先刪再加（刪除會讓列號位移，新增一律接在最後面）
    if (del.length) deleteRows_(SHEET.HONOR, del);
    if (add.length) { ensureHonorSheet_(); appendRows_(SHEET.HONOR, add); }
    if (add.length || del.length) logOp_(who.account.accountId, '出席紅章', m.meetingId, '', m.date + ' 發 ' + add.length + ' 位、取消 ' + del.length + ' 位');
    return { added: add.length, removed: del.length, total: Object.keys(cur).length + add.length - del.length };
  });
});

// ───────────── 清理 ─────────────

/** 每日排程：審核後超過保留天數的佐證照片丟進垃圾桶，並清掉紀錄上的檔案ID */
function purgeHonorPhotos_() {
  if (!ss_().getSheetByName(SHEET.HONOR)) return 0;
  var keep = Number(loadSettings_().values['榮譽章照片保留天數']);
  if (!(keep >= 0)) keep = 30;
  var today = today_();
  return withLock_(function () {
    var upd = [];
    loadHonor_().forEach(function (h) {
      if (!h.photoId || h.status === Logic.HONOR_STATUS.PENDING) return;
      var day = Logic.isDateStr(h.handledAt.slice(0, 10)) ? h.handledAt.slice(0, 10) : h.date;
      if (Logic.isDateStr(day) && (Date.parse(today) - Date.parse(day)) / 86400000 < keep) return;
      trashHonorPhoto_(h.photoId);
      h.photoId = '';
      upd.push({ row: h._row, values: honorRow_(h) });
    });
    updateRows_(SHEET.HONOR, upd);
    return upd.length;
  });
}

/** 個資處理（匿名化、完全刪除）時：這位團員的申請說明與照片一併清掉（枚數留著不影響統計；完全刪除則整列刪掉） */
function honorPrivacy_(cubId, mode) {
  if (!ss_().getSheetByName(SHEET.HONOR)) return;
  var rows = loadHonor_().filter(function (h) { return h.cubId === cubId; });
  rows.forEach(function (h) { trashHonorPhoto_(h.photoId); });
  if (mode === 'delete') { deleteRows_(SHEET.HONOR, rows.map(function (h) { return h._row; })); return; }
  updateRows_(SHEET.HONOR, rows.map(function (h) { h.photoId = ''; if (h.type === '特殊表現') h.note = ''; h.reply = ''; return { row: h._row, values: honorRow_(h) }; }));
}
