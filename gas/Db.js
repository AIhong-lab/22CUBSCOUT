/**
 * 試算表存取層：一律批次讀寫（getValues/setValues），寫入由呼叫端包在 withLock_ 裡。
 * 同一次執行內的讀取結果會快取，寫入後自動失效。
 */

var DB_CACHE_ = {};

// 同一次執行只開一次試算表、每個分頁只找一次（openById 很慢，原本每讀一個分頁就開一次；SPEC 附錄第 58 點）
var SS_CACHE_ = null, SHEET_CACHE_ = {};
function ss_() {
  if (SS_CACHE_) return SS_CACHE_;
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  SS_CACHE_ = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  SHEET_CACHE_ = {};
  return SS_CACHE_;
}

function sheet_(name) {
  var book = ss_();
  if (SHEET_CACHE_[name]) return SHEET_CACHE_[name];
  var sh = book.getSheetByName(name);
  if (sh) SHEET_CACHE_[name] = sh;
  if (!sh) throw new Error('找不到分頁：' + name + '（請先執行 setup）');
  return sh;
}

/**
 * 分頁的伺服器暫存（SPEC 附錄第 58、93 點）：每次請求最花時間的是打開試算表、一張一張讀分頁。
 * 所有分頁讀過之後都存進 CacheService，下一個請求直接拿，全部都在暫存時連試算表都不用打開。
 *
 * 怎麼保證不會讀到舊資料（版本號）：
 * - 每張分頁有一個版本號（SC_V_分頁）。寫入（appendRows_/updateRows_/deleteRows_）後一律換新版本號；
 *   直接在試算表編輯時 onEdit 把全部換新（clearAllCaches_）。
 * - 暫存的資料帶著「讀試算表之前」拿到的版本號（SC_M_分頁 記版本與段數，SC_D_分頁_版本_段 是內容）。
 *   讀暫存時版本號不一樣就當作沒有、重讀試算表。所以有人正好在寫入時，別人讀到的舊資料放進暫存也不會被拿來用。
 * - 版本號不見了（過期或被清掉）時，先放新的版本號、再讀試算表。
 * - 寫入時（withLock_ 裡）一律直接讀試算表，不用暫存。
 * 日期存成 {"$d": 毫秒}，讀回來還原成日期；太大的分頁分段存。
 */
var SHEET_CACHE_SECONDS = 21600; // 6 小時（有版本號保護，放久一點沒關係）
var SHEET_CACHE_CHUNK = 30000;   // 每段字數（CacheService 一個值最多 100KB）
var SHEET_CACHE_MAX_CHUNKS = 60; // 超過就不暫存（約 180 萬字）
var CACHE_META_ = null, IN_LOCK_ = false;
function sheetCacheOn_(name) { return !!HEADERS[name] && name !== SHEET.LOG; }
function cacheNames_() { return Object.keys(SHEET).map(function (k) { return SHEET[k]; }).filter(sheetCacheOn_); }
function newCacheTag_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 12); }
/** 這次請求開始時，一次拿齊所有分頁的版本號與段數 */
function cacheMeta_() {
  if (CACHE_META_) return CACHE_META_;
  var keys = [];
  cacheNames_().forEach(function (n) { keys.push('SC_V_' + n, 'SC_M_' + n); });
  try { CACHE_META_ = CacheService.getScriptCache().getAll(keys) || {}; } catch (e) { CACHE_META_ = {}; }
  return CACHE_META_;
}
function cacheGet_(name) {
  var meta = cacheMeta_(), v = meta['SC_V_' + name], m = meta['SC_M_' + name];
  if (!v || !m) return null;
  try {
    m = JSON.parse(m);
    if (m.tag !== v || !(m.n > 0)) return null;
    var keys = [];
    for (var i = 0; i < m.n; i++) keys.push('SC_D_' + name + '_' + v + '_' + i);
    var got = CacheService.getScriptCache().getAll(keys), text = '';
    for (var j = 0; j < keys.length; j++) { if (typeof got[keys[j]] !== 'string') return null; text += got[keys[j]]; }
    return JSON.parse(text, function (k, x) { return x && typeof x === 'object' && typeof x.$d === 'number' && Object.keys(x).length === 1 ? new Date(x.$d) : x; });
  } catch (e) { return null; }
}
/** 讀試算表「之前」先確定版本號（沒有就放一個新的），讀完用這個版本號存 */
function cacheTagBeforeRead_(name) {
  var meta = cacheMeta_(), v = meta['SC_V_' + name];
  if (v) return v;
  v = newCacheTag_();
  try { CacheService.getScriptCache().put('SC_V_' + name, v, SHEET_CACHE_SECONDS); meta['SC_V_' + name] = v; } catch (e) { return ''; }
  return v;
}
/** tag 一定要是讀試算表「之前」拿到的版本號（cacheTagBeforeRead_） */
function cachePut_(name, rows, tag) {
  if (!tag) return;
  try {
    var text = JSON.stringify(rows, function (k, x) { var raw = this[k]; return raw instanceof Date ? { $d: raw.getTime() } : x; });
    // 分段：不可以把表情符號（兩個字元組成）切在兩段中間，否則存進暫存會壞掉
    var put = {}, n = 0, pos = 0;
    while (pos < text.length || n === 0) {
      var end = Math.min(text.length, pos + SHEET_CACHE_CHUNK);
      var code = text.charCodeAt(end - 1);
      if (end < text.length && code >= 0xD800 && code <= 0xDBFF) end--;
      put['SC_D_' + name + '_' + tag + '_' + n] = text.slice(pos, end);
      pos = end; n++;
      if (n > SHEET_CACHE_MAX_CHUNKS) return;
    }
    var c = CacheService.getScriptCache();
    c.putAll(put, SHEET_CACHE_SECONDS);
    var meta = JSON.stringify({ tag: tag, n: n });
    c.put('SC_M_' + name, meta, SHEET_CACHE_SECONDS);
    cacheMeta_()['SC_M_' + name] = meta;
  } catch (e) { /* 暫存失敗不影響主要操作 */ }
}
function readAll_(name) {
  if (DB_CACHE_[name]) return DB_CACHE_[name];
  var useCache = sheetCacheOn_(name) && !IN_LOCK_;
  if (useCache) { var hit = cacheGet_(name); if (hit) { DB_CACHE_[name] = hit; return hit; } }
  var tag = sheetCacheOn_(name) ? cacheTagBeforeRead_(name) : '';
  var sh = sheet_(name);
  var last = sh.getLastRow();
  var width = HEADERS[name].length;
  var rows = last > 0 ? sh.getRange(1, 1, last, width).getValues() : [];
  DB_CACHE_[name] = rows;
  if (tag) cachePut_(name, rows, tag);
  return rows;
}

/** 清掉所有暫存（setup、直接編輯試算表時） */
function clearAllCaches_() {
  DB_CACHE_ = {};
  try {
    // 所有分頁換新版本號：舊的暫存全部不算數
    var put = {}, meta = cacheMeta_();
    cacheNames_().forEach(function (n) { var v = newCacheTag_(); put['SC_V_' + n] = v; meta['SC_V_' + n] = v; });
    CacheService.getScriptCache().putAll(put, SHEET_CACHE_SECONDS);
    removeCatalogCache_();
  } catch (e) { /* 不影響主要操作 */ }
  clearPublicCache_();
}

/** 簡易觸發器：有人直接在試算表編輯時清掉暫存。只清暫存、不讀不寫資料，網頁訪客呼叫也無害 */
function onEdit(e) { clearAllCaches_(); }

/** 讀資料列（不含標題），每列附上試算表列號 _row */
function readRows_(name) {
  return readAll_(name).slice(1).map(function (r, i) { r = r.slice(); r._row = i + 2; return r; });
}

/** 寫入「之後」換新版本號（一定要在寫進試算表之後，見上面的說明） */
function invalidate_(name) {
  delete DB_CACHE_[name];
  if (!sheetCacheOn_(name)) return;
  var v = newCacheTag_();
  try { CacheService.getScriptCache().put('SC_V_' + name, v, SHEET_CACHE_SECONDS); cacheMeta_()['SC_V_' + name] = v; } catch (e) { /* 不影響寫入 */ }
}

function appendRows_(name, rows) {
  if (!rows.length) return;
  var sh = sheet_(name);
  var width = HEADERS[name].length;
  var data = rows.map(function (r) {
    var x = r.slice(0, width);
    while (x.length < width) x.push('');
    return x;
  });
  var start = sh.getLastRow() + 1;
  // 超過試算表目前列數時先加列（getRange 不會自動擴充）
  var need = start + data.length - 1 - sh.getMaxRows();
  if (need > 0) sh.insertRowsAfter(sh.getMaxRows(), need);
  // [修補] 寫入前先確保 TEXT_COLUMNS 為純文字格式，避免新擴充列把日期或全數字代碼自動轉型
  // 相鄰的欄合併成一次設定（附錄第 125 點③：操作日誌 2～6 欄只要一次）
  textColumnRuns_(name, width).forEach(function (run) {
    sh.getRange(start, run[0], data.length, run[1]).setNumberFormat('@');
  });
  sh.getRange(start, 1, data.length, width).setValues(data);
  invalidate_(name);
}

/** TEXT_COLUMNS 裡相鄰的欄合併：回傳 [[起始欄, 欄數], …] */
function textColumnRuns_(name, width) {
  var cols = (TEXT_COLUMNS[name] || []).filter(function (c) { return c <= width; }).slice().sort(function (a, b) { return a - b; });
  var runs = [];
  cols.forEach(function (c) {
    var last = runs[runs.length - 1];
    if (last && last[0] + last[1] === c) last[1]++; else runs.push([c, 1]);
  });
  return runs;
}

/** 更新多列：updates = [{row, values}]；相鄰列合併成一次 setValues */
function updateRows_(name, updates) {
  if (!updates.length) return;
  var sh = sheet_(name);
  var width = HEADERS[name].length;
  var sorted = updates.slice().sort(function (a, b) { return a.row - b.row; });
  var i = 0;
  while (i < sorted.length) {
    var j = i;
    while (j + 1 < sorted.length && sorted[j + 1].row === sorted[j].row + 1) j++;
    var block = sorted.slice(i, j + 1).map(function (u) {
      var x = u.values.slice(0, width);
      while (x.length < width) x.push('');
      return x;
    });
    // 附錄第 125 點③：舊的列可能還沒設純文字（附錄第 78 點以前建立的）。文字欄這次要寫入 = + - @ 開頭的字時先設成純文字，不會被當成公式
    (TEXT_COLUMNS[name] || []).forEach(function (col) {
      if (col <= width && block.some(function (x) { return typeof x[col - 1] === 'string' && /^[=+\-@]/.test(x[col - 1]); })) sh.getRange(sorted[i].row, col, block.length, 1).setNumberFormat('@');
    });
    sh.getRange(sorted[i].row, 1, block.length, width).setValues(block);
    i = j + 1;
  }
  invalidate_(name);
}

/** 刪除多列（由下往上，連續列合併成一次 deleteRows） */
function deleteRows_(name, rowNos) {
  if (!rowNos.length) return;
  var sh = sheet_(name);
  var sorted = rowNos.slice().sort(function (a, b) { return b - a; });
  var i = 0;
  while (i < sorted.length) {
    var j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] - 1) j++;
    sh.deleteRows(sorted[j], i === j ? 1 : sorted[i] - sorted[j] + 1);
    i = j + 1;
  }
  invalidate_(name);
}

/** 寫入用鎖；同時有人操作時排隊，最多等 20 秒 */
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new ApiError(ERR.SERVER_ERROR, '目前使用人數較多，請稍後再試一次。');
  var was = IN_LOCK_;
  try {
    // 拿到鎖後直接讀試算表（不用暫存），避免用到別人寫入前的資料
    DB_CACHE_ = {}; CACHE_META_ = null; IN_LOCK_ = true;
    return fn();
  } finally {
    IN_LOCK_ = was;
    lock.releaseLock();
  }
}

// ───────────── 型別轉換 ─────────────

/** 儲存格 → 'YYYY-MM-DD'（試算表可能已自動轉成 Date） */
function dateStr_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  var s = Logic.clean(v).replace(/\//g, '-');
  var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  return m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : s;
}

/** 儲存格 → 毫秒數（時間戳記欄） */
function ms_(v) {
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'number') return v;
  var t = Date.parse(Logic.clean(v));
  return isNaN(t) ? 0 : t;
}

function today_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }

// ───────────── 讀取成物件 ─────────────

function validDateStr_(v) { var d = dateStr_(v); return Logic.isDateStr(d) ? d : ''; }

function loadCubs_() {
  return readRows_(SHEET.CUBS).filter(function (r) { return Logic.clean(r[0]); }).map(function (r) {
    return {
      cubId: Logic.clean(r[0]), name: Logic.clean(r[1]), squad: Logic.clean(r[2]), joinDate: validDateStr_(r[3]),
      level: Logic.clean(r[4]), code: Logic.normalizeCode(r[5]), codeUsesLeft: Number(r[6]) || 0,
      status: Logic.clean(r[7]), leftDate: validDateStr_(r[8]), trialStart: validDateStr_(r[9]), role: Logic.clean(r[10]), section: Logic.sectionOf(r[11]), leaveReason: Logic.clean(r[12]), _row: r._row, _raw: r
    };
  });
}

function loadAccounts_() {
  return readRows_(SHEET.ACCOUNTS).filter(function (r) { return Logic.clean(r[0]); }).map(function (r) {
    return {
      accountId: Logic.clean(r[0]), username: Logic.clean(r[1]), nickname: Logic.clean(r[2]),
      passwordHash: Logic.clean(r[3]), salt: Logic.clean(r[4]), status: Logic.clean(r[5]) || '啟用',
      tempCodeHash: Logic.clean(r[8]), tempCodeExpiresAt: ms_(r[9]), _row: r._row, _raw: r
    };
  });
}

function loadBindings_() {
  return readRows_(SHEET.BINDINGS).filter(function (r) { return Logic.clean(r[0]); }).map(function (r) {
    return { accountId: Logic.clean(r[0]), cubId: Logic.clean(r[1]), consentAt: ms_(r[3]), consentVersion: Number(r[4]) || 0, relation: Logic.clean(r[5]) || Logic.RELATION.PARENT, _row: r._row, _raw: r };
  });
}

/** 管理員分頁全部列（一人可有多列：每個分團一列，總團一列；SPEC 附錄第 68 點） */
function loadAdminRows_() {
  return readRows_(SHEET.ADMINS).filter(function (r) { return Logic.clean(r[0]); }).map(function (r) {
    return {
      accountId: Logic.clean(r[0]), name: Logic.clean(r[1]), role: Logic.clean(r[2]), lineUserId: Logic.clean(r[5]),
      section: Logic.clean(r[2]) === Logic.CENTRAL ? '' : Logic.sectionOf(r[7]), title: Logic.clean(r[8]), _row: r._row, _raw: r
    };
  });
}

/**
 * 在某分團有權限的管理員（每人一筆；總團視為團長）。沒指定分團時用目前請求的分團（CUR_SEC_），再沒有就是小狼。
 * 管理員（admin 帳號）在每個分團都是團長，沒有該分團的列時也會列出來（scope＝管理員）。
 */
function loadAdmins_(section) {
  var sec = Logic.sectionOf(section || (typeof CUR_SEC_ !== 'undefined' && CUR_SEC_) || '');
  var rows = loadAdminRows_(), line = {};
  rows.forEach(function (r) { if (r.lineUserId) line[r.accountId] = r.lineUserId; });
  var list = Logic.effectiveAdmins(rows, sec);
  // 每一位最高管理員在每個分團都是團長（附錄第 79 點可以有多位）
  ownerIds_().forEach(function (ownerAcc) {
    if (list.some(function (a) { return a.accountId === ownerAcc; })) return;
    var orow = rows.filter(function (r) { return r.accountId === ownerAcc; })[0];
    if (orow) list.push(Object.assign({}, orow, { role: Logic.ROLE.LEADER, scope: '管理員', _synthetic: true }));
  });
  // LINE 通知是跟著人走的：同一人任何一列有連結都算
  return list.map(function (a) {
    return a.lineUserId || !line[a.accountId] ? a : Object.assign({}, a, { lineUserId: line[a.accountId] });
  });
}

function loadInvites_() {
  return readRows_(SHEET.INVITES).filter(function (r) { return Logic.clean(r[0]); }).map(function (r) {
    return {
      code: Logic.normalizeCode(r[0]), role: Logic.clean(r[1]), name: Logic.clean(r[2]), createdBy: Logic.clean(r[3]),
      expiresAt: ms_(r[5]), status: Logic.clean(r[6]),
      section: Logic.clean(r[1]) === Logic.CENTRAL ? '' : Logic.sectionOf(r[9]), title: Logic.clean(r[10]), _row: r._row, _raw: r
    };
  });
}

/** 註冊申請：類型 孩子/服務員；狀態 待審核/已核准/已退回（處理後清掉填寫姓名，只留連結的小狼ID） */
function loadRequests_() {
  return readRows_(SHEET.REQUESTS).filter(function (r) { return Logic.clean(r[0]); }).map(function (r) {
    return {
      requestId: Logic.clean(r[0]), accountId: Logic.clean(r[1]), type: Logic.clean(r[2]), name: Logic.clean(r[3]), at: ms_(r[4]),
      status: Logic.clean(r[5]), cubId: Logic.clean(r[8]), consentVersion: Number(r[9]) || 0, note: Logic.clean(r[10]), section: Logic.requestSectionOf(r[11]), _row: r._row, _raw: r
    };
  });
}

function loadItems_() { return Logic.parseItems(readAll_(SHEET.ITEMS)); }

/** 進程細項（團自訂，只顯示）：{byItem, errors}；分頁不存在（尚未重跑 setup）時視為沒有細項 */
function loadDetails_() {
  if (!ss_().getSheetByName(SHEET.DETAILS)) return { byItem: {}, errors: [] };
  var ids = {};
  loadItems_().items.forEach(function (it) { ids[it.id] = true; });
  return Logic.parseDetails(readAll_(SHEET.DETAILS), ids);
}

/** 細項白名單（只回傳這四個欄位） */
function detailsView_(byItem, itemId) {
  return (byItem[itemId] || []).map(function (g) { return { group: g.group, standard: g.standard, life: g.life, subs: g.subs.slice() }; });
}

/** 級別與章說明，全部分團（容錯：略過空白列與名稱空白列）；sec 是分團（空白＝小狼） */
function loadAllUnits_() {
  return readRows_(SHEET.UNITS).filter(function (r) { return Logic.clean(r[0]); }).map(function (r) {
    return { name: Logic.clean(r[0]), category: Logic.clean(r[1]), group: Logic.clean(r[2]), desc: Logic.clean(r[3]), rule: Logic.clean(r[4]), order: Number(r[5]) || 9999, sec: Logic.progressSec(r[6]), _row: r._row };
  });
}

/**
 * 某分團的級別與章說明：{ '類別|名稱': {...} }。稚齡和小狼都有「種植」章，所以一律要指定分團（附錄第 77 點）。
 * @param section 分團；沒給時用目前分團（後台請求），再沒有就是小狼
 */
function loadUnits_(section) {
  var sec = Logic.progressSec(section || (typeof CUR_SEC_ !== 'undefined' && CUR_SEC_) || '');
  var map = {};
  loadAllUnits_().forEach(function (u) { if (u.sec === sec) map[u.category + '|' + u.name] = u; });
  return map;
}

/** 公開進程查詢的快取（每個有進程的分團一份） */
function removeCatalogCache_() {
  var c = CacheService.getScriptCache();
  Object.keys(Logic.PROGRESS_MODULES).forEach(function (sec) { c.remove('CATALOG2' + (sec === Logic.DEFAULT_SECTION ? '' : '_' + sec)); });
}

/** 分團欄要寫的值：小狼留空（和舊資料一樣），其他寫分團名稱 */
function secCell_(section) { var s = Logic.progressSec(section); return s === Logic.DEFAULT_SECTION ? '' : s; }

/** 某分團的項目（含停用）；item.sec 是分團 */
function sectionItems_(section) {
  var sec = Logic.progressSec(section);
  return loadItems_().items.filter(function (it) { return it.sec === sec; });
}

function loadCompletions_() {
  return readRows_(SHEET.COMPLETIONS).filter(function (r) { return Logic.clean(r[0]) && Logic.clean(r[1]); }).map(function (r) {
    var c = Logic.rowToCompletion(r);
    c.date = dateStr_(r[2]);
    c._row = r._row;
    return c;
  });
}

function loadAwards_() {
  return readRows_(SHEET.AWARDS).filter(function (r) { return Logic.clean(r[0]) && Logic.clean(r[1]); }).map(function (r) {
    return { cubId: Logic.clean(r[0]), unit: Logic.clean(r[1]), date: dateStr_(r[2]), occasion: Logic.clean(r[3]), note: Logic.clean(r[4]), signer: Logic.clean(r[5]), sec: Logic.progressSec(r[7]), _row: r._row };
  });
}

function loadMeetings_() {
  return readRows_(SHEET.MEETINGS).filter(function (r) { return Logic.clean(r[0]); }).map(function (r) {
    return { meetingId: Logic.clean(r[0]), date: dateStr_(r[1]), name: Logic.clean(r[2]), note: Logic.clean(r[3]), enabled: Logic.clean(r[4]) !== '否', type: Logic.clean(r[7]) === '大活動' ? '大活動' : '一般', counts: Logic.clean(r[8]) !== '否', target: Logic.targetOf(r[9]), plan: parseJson_(r[10], []), _row: r._row };
  });
}

function loadAttendance_() {
  return readRows_(SHEET.ATTENDANCE).filter(function (r) { return Logic.clean(r[0]) && Logic.clean(r[1]); }).map(function (r) {
    return { meetingId: Logic.clean(r[0]), cubId: Logic.clean(r[1]), status: Logic.clean(r[2]), signer: Logic.clean(r[3]), _row: r._row };
  });
}

function loadPeriods_() {
  return readRows_(SHEET.PERIODS).filter(function (r) { return Logic.clean(r[0]); }).map(function (r) {
    return { name: Logic.clean(r[0]), start: dateStr_(r[1]), end: dateStr_(r[2]), total: Number(r[3]) || 0, note: Logic.clean(r[4]), target: Logic.targetOf(r[5]), _row: r._row };
  });
}

/**
 * 某分團某天適用的年度出席設定（附錄第 73 點，團長 2026-11-19 決定）：
 * 先找該分團自己的；沒有就用管理員或總團做的「全團」預設。
 */
function sectionPeriod_(section, date) {
  var all = loadPeriods_(), sec = Logic.sectionOf(section);
  return Logic.periodOf(all.filter(function (p) { return p.target === sec; }), date) ||
    Logic.periodOf(all.filter(function (p) { return p.target === Logic.ALL; }), date);
}

function loadExtra_() {
  return readRows_(SHEET.EXTRA).filter(function (r) { return Logic.clean(r[0]) && Logic.clean(r[1]); }).map(function (r) {
    return { period: Logic.clean(r[0]), cubId: Logic.clean(r[1]), count: Number(r[2]) || 0 };
  });
}

function loadConsents_() {
  return readRows_(SHEET.CONSENT).filter(function (r) { return Logic.clean(r[0]) && Logic.clean(r[1]); }).map(function (r) {
    return { version: Number(r[0]) || 0, content: String(r[1]), effective: dateStr_(r[2]), audience: Logic.clean(r[3]) };
  });
}

/** 個資告知分兩份（附錄第 73 點⑲）：對象空白＝家長版（含童軍本人），「羅浮本人」＝成年人版；版本各自計算 */
function consentAudience_(v) { return Logic.clean(v) === Logic.ROVER_AUDIENCE ? Logic.ROVER_AUDIENCE : ''; }
function latestConsent_(audience) {
  var aud = consentAudience_(audience);
  var list = loadConsents_().filter(function (c) { return c.audience === aud; });
  var v = Logic.latestConsentVersion(list);
  return list.filter(function (c) { return c.version === v; })[0] || null;
}
function latestConsentVersionFor_(audience) { var c = latestConsent_(audience); return c ? c.version : 0; }

/** 本人綁定且屬於成年的分團（羅浮）＝成年本人：用成年人版告知、權限和家長一樣 */
function isAdultSelf_(binding, section) { return binding.relation === Logic.RELATION.SELF && Logic.ADULT_SELF_SECTIONS.indexOf(Logic.sectionOf(section)) >= 0; }
/** 未成年的本人帳號（童軍、行義本人）：權限另外限制 */
function isMinorSelf_(binding, section) { return binding.relation === Logic.RELATION.SELF && !isAdultSelf_(binding, section); }
function bindingAudience_(binding, section) { return isAdultSelf_(binding, section) ? Logic.ROVER_AUDIENCE : ''; }
function bindingNeedsConsent_(binding, section) { return Logic.needsReconsent(binding, latestConsentVersionFor_(bindingAudience_(binding, section))); }

function loadSettings_() { return Logic.parseSettings(readAll_(SHEET.SETTINGS)); }

/** 讀取動態權限設定；若試算表尚未建立「權限設定」分頁，自動退回內建預設值不報錯 */
function loadPermRules_() {
  var rows = ss_().getSheetByName(SHEET.PERMS) ? readAll_(SHEET.PERMS) : [];
  return Logic.parsePermRules(rows, loadSettings_().values);
}

/** 寫操作日誌（不得寫入密碼、臨時碼、登入憑證） */
function logOp_(actor, action, target, before, after) {
  appendRows_(SHEET.LOG, [[new Date(), actor || '', action, target || '', before || '', after || '']]);
}

/** 升團紀錄（附錄第 69、80 點） */
function loadPromotions_() {
  if (!ss_().getSheetByName(SHEET.PROMOTIONS)) return [];
  return readRows_(SHEET.PROMOTIONS).filter(function (r) { return Logic.clean(r[0]); }).map(function (r) {
    return { cubId: Logic.clean(r[0]), from: Logic.sectionOf(r[1]), to: Logic.sectionOf(r[2]), date: dateStr_(r[3]), joinDate: dateStr_(r[4]), squad: Logic.clean(r[5]), role: Logic.clean(r[6]) };
  });
}

/**
 * 紀錄跟著人走（附錄第 69 點）：這位團員在「其他分團」拿到的章與升團經過，新分團的團長與家長都看得到。
 * 白名單：分團、名稱、類別、頒發日期；升團的原分團、新分團、日期。
 */
function cubHistory_(cub) {
  var mine = Logic.progressSec(cub.section);
  var awards = loadAwards_().filter(function (a) { return a.cubId === cub.cubId && a.sec !== mine; }).map(function (a) {
    return { section: a.sec, unit: a.unit, category: Logic.isLevelOf(a.sec, a.unit) ? Logic.CATEGORY.PROGRESS : Logic.CATEGORY.BADGE, date: a.date };
  }).sort(function (a, b) { return Logic.SECTIONS.indexOf(a.section) - Logic.SECTIONS.indexOf(b.section) || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0); });
  var promotions = loadPromotions_().filter(function (p) { return p.cubId === cub.cubId; }).map(function (p) { return { from: p.from, to: p.to, date: p.date }; });
  return { awards: awards, promotions: promotions };
}
