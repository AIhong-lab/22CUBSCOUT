/**
 * 小隊輔、正副小隊長、公告欄、批次匯入、家長線上請假（SPEC 附錄第 45 點）
 */

// ───────────── 小隊輔（每個小隊負責的服務員或團長） ─────────────

function loadSquadStaff_() {
  return readRows_(SHEET.SQUAD_STAFF).filter(function (r) { return Logic.clean(r[0]) && Logic.clean(r[1]); }).map(function (r) {
    return { squad: Logic.clean(r[0]), accountId: Logic.clean(r[1]), section: Logic.sectionOf(r[4]), _row: r._row, _raw: r };
  });
}

/** 某分團某小隊的小隊輔姓名（只取仍是該分團管理員的人；各分團的小隊名稱可以重複） */
function squadStaffNames_(squad, section) {
  if (!squad) return [];
  var sec = Logic.sectionOf(section), names = adminNamesIn_(sec);
  return loadSquadStaff_().filter(function (s) { return s.squad === squad && s.section === sec && names[s.accountId]; }).map(function (s) { return names[s.accountId]; });
}

/** 某管理員在某分團負責的小隊（依小隊清單順序），給點名、簽核預設用 */
function squadsOfStaff_(accountId, section) {
  var sec = Logic.sectionOf(section), mine = {};
  loadSquadStaff_().forEach(function (s) { if (s.accountId === accountId && s.section === sec) mine[s.squad] = true; });
  return squadListOf_(sec).filter(function (q) { return mine[q]; });
}

/** 設定某小隊的小隊輔（整組取代）；只能選現任管理員 */
registerAdmin_('squadStaffSave', 'manageSquadStaff', function (req, who) {
  var squad = Logic.clean(req.squad);
  var ids = (req.accountIds || []).map(Logic.clean).filter(String);
  return withLock_(function () {
    if (squadListOf_().indexOf(squad) < 0) throw new ApiError(ERR.NOT_FOUND, '找不到這個小隊。');
    var names = adminNamesIn_();
    if (ids.some(function (id) { return !names[id]; })) throw new ApiError(ERR.BAD_INPUT, '小隊輔只能選團長或服務員，請重新整理後再試。');
    var cur = loadSquadStaff_().filter(function (s) { return s.squad === squad && s.section === curSec_(); });
    var before = cur.map(function (s) { return names[s.accountId] || '（已移除）'; }).join('、');
    if (cur.length) deleteRows_(SHEET.SQUAD_STAFF, cur.map(function (s) { return s._row; }));
    var now = new Date(), seen = {};
    var rows = ids.filter(function (id) { if (seen[id]) return false; seen[id] = true; return true; }).map(function (id) { return [squad, id, who.account.accountId, now, curSec_()]; });
    appendRows_(SHEET.SQUAD_STAFF, rows);
    logOp_(who.account.accountId, '設定小隊輔', squad, before, rows.map(function (r) { return names[r[1]]; }).join('、'));
    return { count: rows.length };
  });
});

// ───────────── 正副小隊長（目前職務＋任期紀錄） ─────────────

function loadRoles_() {
  return readRows_(SHEET.ROLES).filter(function (r) { return Logic.clean(r[0]); }).map(function (r) {
    return { cubId: Logic.clean(r[0]), squad: Logic.clean(r[1]), role: Logic.clean(r[2]), start: dateStr_(r[3]), end: dateStr_(r[4]), _row: r._row, _raw: r };
  });
}

/** 任期紀錄（白名單），新的在前 */
function roleHistory_(cubId) {
  return loadRoles_().filter(function (x) { return x.cubId === cubId; })
    .sort(function (a, b) { return a.start < b.start ? 1 : -1; })
    .map(function (x) { return { squad: x.squad, role: x.role, start: x.start, end: x.end }; });
}

/**
 * 結束某位小狼目前的職務（換小隊、離團、升團、被取代時呼叫）：清掉名單上的職務、任期紀錄補上結束日。
 * 呼叫端需已在 withLock_ 內。row 為要寫回的小狼列（會被修改但不在這裡寫入）。
 */
function endRoleInRow_(cub, row, endDate) {
  if (!Logic.clean(row[10])) return false;
  row[10] = '';
  var open = loadRoles_().filter(function (x) { return x.cubId === cub.cubId && !x.end; });
  if (open.length) updateRows_(SHEET.ROLES, open.map(function (x) {
    var v = HEADERS[SHEET.ROLES].map(function (h, j) { return x._raw[j] === undefined ? '' : x._raw[j]; });
    v[4] = endDate;
    return { row: x._row, values: v };
  }));
  return true;
}

/**
 * 能不能擔任正副小隊長：狼級以上可以；小隊裡真的沒有狼級以上的在團小狼時，羚羊級也可以（SPEC 附錄第 45 點）。
 * @return {{ok: boolean, reason?: string}}
 */
function canLeadSquad_(cub, cubs) {
  // 級別資格只適用小狼（其他分團的進程第 2 期才做，先不限制）
  if (cub.section !== Logic.DEFAULT_SECTION) return { ok: true };
  if (Logic.ROLE_LEVELS.indexOf(cub.level) >= 0) return { ok: true };
  var seniors = (cubs || secCubs_()).filter(function (c) { return c.status === '在團' && c.squad === cub.squad && Logic.ROLE_LEVELS.indexOf(c.level) >= 0; });
  if (cub.level === '羚羊' && cub.squad && !seniors.length) return { ok: true };
  return { ok: false, reason: cub.level === '羚羊' ? cub.squad + '有狼級以上的小狼（' + seniors.map(function (c) { return c.name; }).join('、') + '），請由他們擔任' : '狼級以上才能擔任（小隊沒有狼級以上時，羚羊級也可以）；' + cub.name + ' 目前是' + (cub.level || '尚未晉級') };
}

/** 設定職務：role = 小隊長／副小隊長／''（卸任）。資格見 canLeadSquad_；每小隊正副各一位，換人先確認 */
registerAdmin_('cubRoleSave', 'manageRoles', function (req, who) {
  var role = Logic.clean(req.role);
  if (role && Logic.CUB_ROLES.indexOf(role) < 0) throw new ApiError(ERR.BAD_INPUT, '職務只能是小隊長或副小隊長。');
  var date = Logic.clean(req.date) ? requireDate_(Logic.clean(req.date), '開始日') : today_();
  return withLock_(function () {
    var cub = findCub_(req.cubId);
    if (cub.status !== '在團') throw new ApiError(ERR.BAD_INPUT, '只有在團的團員可以擔任職務。');
    var row = cubRow_(cub);
    var cur = Logic.clean(row[10]);
    if (cur === role) return { changed: 0 };
    var ups = [];
    if (role) {
      if (!cub.squad) throw new ApiError(ERR.BAD_INPUT, '請先幫這位團員設定小隊。');
      var can = canLeadSquad_(cub);
      if (!can.ok) throw new ApiError(ERR.BAD_INPUT, '不能擔任' + role + '：' + can.reason + '。');
      var holder = secCubs_().filter(function (c) { return c.cubId !== cub.cubId && c.status === '在團' && c.squad === cub.squad && c.role === role; })[0];
      if (holder && !req.confirm) return { needConfirm: true, warnings: [cub.squad + '的' + role + '目前是 ' + holder.name + '，確定後會改由 ' + cub.name + ' 擔任。'] };
      if (holder) { var hr = cubRow_(holder); endRoleInRow_(holder, hr, date); ups.push({ row: holder._row, values: hr }); }
    }
    endRoleInRow_(cub, row, date);
    row[10] = role;
    ups.push({ row: cub._row, values: row });
    updateRows_(SHEET.CUBS, ups);
    if (role) appendRows_(SHEET.ROLES, [[cub.cubId, cub.squad, role, date, '', who.account.accountId, new Date()]]);
    logOp_(who.account.accountId, '設定職務', cub.cubId, cur || '隊員', role || '隊員');
    return { changed: 1 };
  });
});

// ───────────── 公告欄（不用登入也看得到；不可放任何孩子的個資） ─────────────

function loadNotices_() {
  return readRows_(SHEET.NOTICES).filter(function (r) { return Logic.clean(r[0]); }).map(function (r) {
    return {
      id: Logic.clean(r[0]), title: Logic.clean(r[1]), content: String(r[2] === undefined || r[2] === null ? '' : r[2]), pinned: Logic.clean(r[3]) === '是',
      meetingId: Logic.clean(r[4]), poster: Logic.clean(r[5]), at: ms_(r[6]), visible: Logic.clean(r[7]) !== '下架', target: Logic.targetOf(r[8]), _row: r._row, _raw: r
    };
  });
}

function noticeView_(n, meetings, names) {
  var m = n.meetingId ? meetings[n.meetingId] : null;
  var o = { id: n.id, title: n.title, content: n.content, pinned: n.pinned, target: n.target, date: n.at ? Utilities.formatDate(new Date(n.at), TZ, 'yyyy-MM-dd') : '', meeting: m ? { date: m.date, name: m.name } : null };
  if (names) { o.visible = n.visible; o.poster = names[n.poster] || ''; o.meetingId = n.meetingId; }
  return o;
}

function noticeMeetings_() {
  var map = {};
  loadMeetings_().forEach(function (m) { if (m.enabled && Logic.isDateStr(m.date)) map[m.meetingId] = m; });
  return map;
}

/**
 * 公開：顯示中的公告，置頂在前、新的在前。只回標題、內容、日期、對象（全團或分團）與連結的集會。
 * 公開首頁只顯示全團公告，分團頁加上該分團的公告（由網頁依 target 篩選，附錄第 73 點⑭）；每個對象最多 30 則。
 */
function apiNotices_() { return cachedPublic_('PUB_NOTICES', buildNotices_); }
function buildNotices_() {
  var meetings = noticeMeetings_();
  var per = {};
  var list = loadNotices_().filter(function (n) { return n.visible; })
    .sort(function (a, b) { return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.at - a.at; })
    .filter(function (n) { per[n.target] = (per[n.target] || 0) + 1; return per[n.target] <= 30; });
  return { notices: list.map(function (n) { return noticeView_(n, meetings, null); }) };
}
PUBLIC_ACTIONS.notices = apiNotices_;

/** 公告對象（附錄第 73 點⑭）：全團公告只有管理員或總團能發、能改；分團公告由該分團團長、服務員 */
function canEditNotice_(who, n) { return n.target === Logic.ALL ? canManageAll_(who) : n.target === curSec_(); }

registerAdmin_('noticeList', 'postNotice', function (req, who) {
  var meetings = noticeMeetings_(), names = adminNames_(), today = today_();
  // 全團模式（附錄第 91 點）：最高管理員、總團只看全團公告與全團集會
  var all = req.scope === 'all' && (who.isOwner || who.isCentral);
  var inScope = function (t) { return all ? t === Logic.ALL : Logic.targetIncludes(t, curSec_()); };
  return {
    section: curSec_(), canManageAll: canManageAll_(who), allScope: all,
    notices: loadNotices_().filter(function (n) { return inScope(n.target); }).sort(function (a, b) { return b.at - a.at; }).map(function (n) {
      var o = noticeView_(n, meetings, names); o.canEdit = canEditNotice_(who, n); return o;
    }),
    meetings: Object.keys(meetings).map(function (k) { return meetings[k]; }).filter(function (m) { return m.date >= today && inScope(m.target); })
      .sort(function (a, b) { return a.date < b.date ? -1 : 1; }).slice(0, 30).map(function (m) { return { meetingId: m.meetingId, date: m.date, name: m.name }; })
  };
});

registerAdmin_('noticeSave', 'postNotice', function (req, who) {
  var title = Logic.clean(req.title), content = String(req.content || '').replace(/\r\n/g, '\n').trim();
  if (!title || title.length > 60) throw new ApiError(ERR.BAD_INPUT, '請填寫公告標題（最多 60 字）。');
  if (content.length > 2000) throw new ApiError(ERR.BAD_INPUT, '公告內容最多 2000 字。');
  var meetingId = Logic.clean(req.meetingId);
  return withLock_(function () {
    var linked = meetingId ? noticeMeetings_()[meetingId] : null;
    if (meetingId && (!linked || !Logic.targetIncludes(linked.target, curSec_()))) throw new ApiError(ERR.BAD_INPUT, '找不到連結的集會，請重新選擇。');
    var target = req.target === undefined ? null : Logic.clean(req.target) === Logic.ALL ? Logic.ALL : curSec_();
    if (target === Logic.ALL && !canManageAll_(who)) throw new ApiError(ERR.FORBIDDEN, '全團公告由管理員或總團發布。');
    var list = loadNotices_();
    if (req.id) {
      var n = list.filter(function (x) { return x.id === Logic.clean(req.id) && Logic.targetIncludes(x.target, curSec_()); })[0];
      if (!n) throw new ApiError(ERR.NOT_FOUND, '找不到這則公告。');
      if (!canEditNotice_(who, n)) throw new ApiError(ERR.FORBIDDEN, '全團公告由管理員或總團修改。');
      var v = HEADERS[SHEET.NOTICES].map(function (h, j) { return n._raw[j] === undefined ? '' : n._raw[j]; });
      v[1] = title; v[2] = content; v[3] = req.pinned ? '是' : '否'; v[4] = meetingId;
      if (target) v[8] = target;
      if (req.visible !== undefined) v[7] = req.visible ? '顯示' : '下架';
      updateRows_(SHEET.NOTICES, [{ row: n._row, values: v }]);
      logOp_(who.account.accountId, '修改公告', n.id, n.title, title + (v[7] === '下架' ? '（下架）' : ''));
      return { id: n.id };
    }
    var id = newId_('N', list.map(function (x) { return x.id; }));
    appendRows_(SHEET.NOTICES, [[id, title, content, req.pinned ? '是' : '否', meetingId, who.account.accountId, new Date(), '顯示', target || curSec_()]]);
    logOp_(who.account.accountId, '發布公告', id, '', title);
    return { id: id };
  });
});

// ───────────── 批次匯入名單 ─────────────

/**
 * 每行一位：「姓名 小隊 入團日」，用空白、逗號或 Tab 分隔；小隊、入團日可省略（入團日預設今天）。
 * 全部檢查通過才寫入；和在團小狼同名時先確認。
 */
/**
 * 批次匯入名單（附錄第 45 點）。先註冊後匯入不會重複建檔（附錄第 115 點，團長 2026-12-07 確認）：
 * 家長先註冊、團長核准時已經建立的團員（同一分團、在團或體驗、同名），匯入時一律略過，不會再新增一位；
 * 略過的會列出現有的小隊、入團日，和名單不同時請團長到團員名單自己改（不自動覆蓋既有資料）。
 * 還在審核中的申請（同名）也列出來，匯入後到「帳號申請」選「連結到現有團員」。
 * dryRun：只檢查、不寫入。
 */
registerAdmin_('cubImport', 'manageCubs', function (req, who) {
  var lines = String(req.lines || '').split(/\r?\n/).map(function (x) { return x.trim(); }).filter(String);
  if (!lines.length) throw new ApiError(ERR.BAD_INPUT, '請貼上名單，每行一位：姓名 小隊 入團日。');
  if (lines.length > 100) throw new ApiError(ERR.BAD_INPUT, '一次最多匯入 100 位。');
  return withLock_(function () {
    var settings = loadSettings_().values, squads = squadListOf_(), today = today_();
    var norm = function (n) { return Logic.clean(n).replace(/\s+/g, ''); };
    var existing = {};
    // 同名的離團團員（2026-12-11 團長問「離團又回來」）：可能是同一個孩子回來，提醒改用「復團」，不要建成另一個人
    var leftNames = {};
    secCubs_().forEach(function (c) {
      if (c.status === '在團' || c.status === Logic.TRIAL) (existing[norm(c.name)] = existing[norm(c.name)] || []).push(c);
      else if (Logic.isLeftStatus(c.status)) leftNames[norm(c.name)] = true;
    });
    var pendingNames = {}, leftSame = [];
    loadRequests_().forEach(function (r) { if (r.status === '待審核' && r.type !== '服務員' && r.section === curSec_() && r.name) pendingNames[norm(r.name)] = true; });
    var errors = [], skipped = [], pending = [], parsed = [], seen = {};
    lines.forEach(function (line, i) {
      var parts = line.split(/[\s,，\t]+/).filter(String);
      var name = parts[0], squad = '', date = today, no = '第 ' + (i + 1) + ' 行';
      if (!name || name.length > 30) { errors.push(no + '：姓名不正確'); return; }
      parts.slice(1).forEach(function (p) {
        var d = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/.exec(p);
        if (d) date = d[1] + '-' + ('0' + d[2]).slice(-2) + '-' + ('0' + d[3]).slice(-2);
        else squad = p;
      });
      if (!Logic.isDateStr(date) || date > today) { errors.push(no + '：入團日不正確（' + name + '）'); return; }
      if (squad && squads.indexOf(squad) < 0) { errors.push(no + '：「' + squad + '」不在小隊清單（' + name + '）'); return; }
      if (seen[norm(name)]) { errors.push(no + '：名單裡「' + name + '」重複了'); return; }
      seen[norm(name)] = true;
      var ex = existing[norm(name)];
      if (ex) {
        var c = ex[0];
        var cur = c.status === Logic.TRIAL ? c.trialStart : c.joinDate;
        skipped.push({ name: name, squad: squad, joinDate: date, existingSquad: c.squad || '', existingJoinDate: cur || '', status: c.status, count: ex.length,
          differs: (squad && squad !== (c.squad || '')) || date !== (cur || '') || c.status === Logic.TRIAL });
        return;
      }
      if (pendingNames[norm(name)]) pending.push(name);
      if (leftNames[norm(name)]) leftSame.push(name);
      parsed.push([name, squad, date]);
    });
    if (errors.length) throw new ApiError(ERR.BAD_INPUT, errors.join('\n'));
    if (req.dryRun) return { dryRun: true, added: parsed.length, skipped: skipped, pending: pending, leftSame: leftSame };
    if ((skipped.length || leftSame.length) && !req.confirm) {
      var warnings = [];
      if (skipped.length) warnings.push('以下 ' + skipped.length + ' 位已經在名單上（多半是家長先註冊、團長核准時建立的），這次會略過，不會重複建檔：' +
        skipped.map(function (x) { return x.name; }).join('、') + '。', '小隊或入團日和名單不同的，匯入後請到團員名單修改。');
      if (leftSame.length) warnings.push(leftSameWarning_(leftSame));
      return { needConfirm: true, warnings: warnings };
    }
    var ids = loadCubs_().map(function (c) { return c.cubId; }), codes = allCodes_(), rows = [];
    parsed.forEach(function (p) {
      var id = newId_('C', ids); ids.push(id);
      var code = Logic.generateCode(settings['綁定碼長度'], randInt_, codes); codes[code] = true;
      rows.push([id, p[0], p[1], p[2], '', code, settings['綁定碼可用次數'], '在團', '', '', '', curSec_()]);
    });
    if (rows.length) appendRows_(SHEET.CUBS, rows);
    logOp_(who.account.accountId, '批次匯入團員', rows.length + ' 位' + (skipped.length ? '（略過已在名單上的 ' + skipped.length + ' 位）' : ''), '', '');
    return { added: rows.length, skipped: skipped, pending: pending, leftSame: leftSame };
  });
});

/** 同名離團團員的提醒（cubImport、cubSave 共用） */
function leftSameWarning_(names) {
  return '名單上已經有同名、已離團的團員：' + names.join('、') + '。如果是同一個孩子回來，請按「取消」，到團員名單（狀態選「離團」）打開他，按「⋯ → 復團」，以前的出席、進程和章都會接上；確定是不同的人才繼續。';
}

// ───────────── 家長線上請假（只能幫自己綁定的孩子、只能請今天以後的集會） ─────────────

function apiParentLeave_(req, who) {
  return withLock_(function () {
    var cubId = Logic.clean(req.cubId);
    var binding = loadBindings_().filter(function (b) { return b.accountId === who.account.accountId && b.cubId === cubId; })[0];
    if (!binding) throw new ApiError(ERR.NOT_FOUND, '找不到這位團員的資料。');
    var cubObj = loadCubs_().filter(function (c) { return c.cubId === cubId; })[0];
    var isSelf = isMinorSelf_(binding, cubObj ? cubObj.section : '');
    if (!resolveWhoPerms_(who, !isSelf, isSelf, cubObj ? cubObj.section : '').tabs.parent_leave) {
      throw new ApiError(ERR.FORBIDDEN, '你的身分或分團目前沒有開放線上請假。');
    }
    if (bindingNeedsConsent_(binding, cubObj ? cubObj.section : '')) throw new ApiError(ERR.NEED_CONSENT, '個資說明有更新，請先看過並同意。');
    var m = loadMeetings_().filter(function (x) { return x.meetingId === Logic.clean(req.meetingId); })[0];
    if (!m || !m.enabled || !Logic.isDateStr(m.date)) throw new ApiError(ERR.NOT_FOUND, '找不到這場集會。');
    if (m.date < today_()) throw new ApiError(ERR.BAD_INPUT, '這場集會已經過了，請聯絡團長或服務員。');
    var cubSec = (loadCubs_().filter(function (c) { return c.cubId === cubId; })[0] || {}).section;
    if (!Logic.targetIncludes(m.target, cubSec)) throw new ApiError(ERR.BAD_INPUT, '這場集會不需要請假。');
    if (!cubsOnDate_(m.date, m.type, cubSec).some(function (c) { return c.cubId === cubId; })) throw new ApiError(ERR.BAD_INPUT, '這場集會不需要請假。');
    var cur = loadAttendance_().filter(function (a) { return a.meetingId === m.meetingId && a.cubId === cubId; })[0];
    if (cur && Logic.isPresent(cur.status)) throw new ApiError(ERR.BAD_INPUT, '這場集會已經點名為' + cur.status + '，要修改請聯絡團長或服務員。');
    var want = req.leave !== false;
    if (want && !cur) appendRows_(SHEET.ATTENDANCE, [[m.meetingId, cubId, '請假', who.account.accountId, new Date()]]);
    if (!want && cur) deleteRows_(SHEET.ATTENDANCE, [cur._row]);
    if ((want && !cur) || (!want && cur)) logOp_(who.account.accountId, want ? '家長請假' : '家長取消請假', cubId, '', m.date);
    return { leave: want };
  });
}
AUTHED_ACTIONS.parentLeave = apiParentLeave_;

// ───────────── 小隊長點名（附錄第 86 點）：正副小隊長用自己的「本人帳號」，只能點今天、只能點自己的小隊 ─────────────

function canSquadRoll_(binding, cub) {
  return !!binding && binding.relation === Logic.RELATION.SELF && cub.status === '在團' && Logic.CUB_ROLES.indexOf(cub.role) >= 0 && !!cub.squad &&
    loadSettings_().values['開放小隊長點名'] !== false;
}

/** { cubId }＝取得今天的點名單；{ cubId, marks:{ 團員ID: 狀態 } }＝儲存 */
function apiSquadRoll_(req, who) {
  var run = function () {
    var cubId = Logic.clean(req.cubId);
    var binding = loadBindings_().filter(function (b) { return b.accountId === who.account.accountId && b.cubId === cubId; })[0];
    var cub = binding && loadCubs_().filter(function (c) { return c.cubId === cubId; })[0];
    if (!cub || !canSquadRoll_(binding, cub)) throw new ApiError(ERR.FORBIDDEN, '只有正副小隊長本人可以幫小隊點名。');
    var today = today_();
    var m = loadMeetings_().filter(function (x) { return x.enabled && x.date === today && Logic.targetIncludes(x.target, cub.section); })
      .sort(function (a, b) { return (a.target === cub.section ? 0 : 1) - (b.target === cub.section ? 0 : 1); })[0];
    if (!m) throw new ApiError(ERR.NOT_FOUND, '今天沒有集會，不用點名。');
    var members = cubsOnDate_(m.date, m.type, cub.section).filter(function (c) { return c.squad === cub.squad; });
    var existing = {};
    loadAttendance_().forEach(function (a) { if (a.meetingId === m.meetingId) existing[a.cubId] = a; });
    if (req.marks === undefined || req.marks === null) {
      return { meeting: { meetingId: m.meetingId, date: m.date, name: m.name }, squad: cub.squad,
        members: members.map(function (c) { return { cubId: c.cubId, name: c.name, status: (existing[c.cubId] || {}).status || '' }; }) };
    }
    var marks = req.marks || {}, valid = {};
    members.forEach(function (c) { valid[c.cubId] = true; });
    var add = [], upd = [], del = [], now = new Date(), changed = 0;
    Object.keys(marks).slice(0, 100).forEach(function (id) {
      if (!valid[id]) return;
      var want = marks[id], cur = existing[id];
      if (want !== '' && Logic.ATTEND_MARKS.indexOf(want) < 0) throw new ApiError(ERR.BAD_INPUT, '點名狀態只能是出席、遲到、請假或空白。');
      if (cur && cur.status === want) return;
      changed++;
      if (!want) { if (cur) del.push(cur._row); return; }
      if (cur) upd.push({ row: cur._row, values: [m.meetingId, id, want, who.account.accountId, now] });
      else add.push([m.meetingId, id, want, who.account.accountId, now]);
    });
    updateRows_(SHEET.ATTENDANCE, upd);
    appendRows_(SHEET.ATTENDANCE, add);
    deleteRows_(SHEET.ATTENDANCE, del);
    if (changed) logOp_(who.account.accountId, '小隊長點名', m.meetingId, '', cub.squad + ' ' + m.date + ' 變更 ' + changed + ' 人');
    return { changed: changed };
  };
  return req.marks === undefined || req.marks === null ? run() : withLock_(run);
}
AUTHED_ACTIONS.squadRoll = apiSquadRoll_;

/**
 * 家長為「童軍／行義／羅浮」孩子建立「本人帳號」（有手機時使用）：
 * 建立後該帳號僅綁定這一位團員（關係＝本人），無法看到其他團員或他分團內容。
 */
function apiParentCreateScoutAccount_(req, who) {
  return withLock_(function () {
    var cubId = Logic.clean(req.cubId);
    var binding = loadBindings_().filter(function (b) {
      return b.accountId === who.account.accountId && b.cubId === cubId && b.relation !== Logic.RELATION.SELF;
    })[0];
    if (!binding) throw new ApiError(ERR.FORBIDDEN, '只有已綁定該團員的家長可以建立童軍本人帳號。');
    var cub = loadCubs_().filter(function (c) { return c.cubId === cubId; })[0];
    if (!cub) throw new ApiError(ERR.NOT_FOUND, '找不到這位團員的資料。');
    if (Logic.SELF_ELIGIBLE_SECTIONS.indexOf(cub.section) < 0) {
      throw new ApiError(ERR.BAD_INPUT, '只有童軍、行義、羅浮可以建立本人帳號。');
    }
    if (!resolveWhoPerms_(who, true, false, cub.section).tabs.parent_create_scout) {
      throw new ApiError(ERR.FORBIDDEN, '總團目前沒有開放家長建立本人帳號。');
    }
    var settings = loadSettings_().values;
    var nick = Logic.clean(req.nickname) || cub.name;
    checkAccountInput_(req.username, req.password, nick, settings);
    if (isReservedUsername_(req.username) || findAccountByName_(req.username)) {
      throw new ApiError(ERR.NAME_TAKEN, '這個帳號名稱已經有人使用，請換一個。');
    }
    var accounts = loadAccounts_();
    var accountId = newId_('U', accounts.map(function (a) { return a.accountId; }));
    var salt = randomHex_(32);
    var hash = Logic.hashPassword(String(req.password), salt, HASH_ITERATIONS, hmacHex_);
    var now = new Date();
    appendRows_(SHEET.ACCOUNTS, [[accountId, Logic.clean(req.username), nick, hash, salt, '啟用', now, '', '', '']]);
    bindCub_(accountId, cub, binding.consentVersion || latestConsentVersionFor_(''), Logic.RELATION.SELF, true);
    logOp_(who.account.accountId, '家長建立童軍本人帳號', cub.cubId, '', Logic.clean(req.username) + '（' + cub.section + '）');
    return { accountId: accountId, username: Logic.clean(req.username), cubName: cub.name, section: cub.section };
  });
}
AUTHED_ACTIONS.parentCreateScoutAccount = apiParentCreateScoutAccount_;

// ───────────── 網站內容：認識 22 團（原「了解幼童軍」）、活動時間說明、FB 網址（SPEC 附錄第 49 點） ─────────────

var SITE_KEYS = ['about', 'activity', 'fb', 'official'];
/** siteContentSave 寫的三個鍵（official 由 officialSave 另外寫） */
var SITE_TEXT_KEYS = ['about', 'activity', 'fb'];
/**
 * 還沒設定「認識 22 團」（或試算表裡還是舊範本）時顯示的內容（附錄第 110 點）：
 * 依公開報導與本團招生簡報整理，請總團審核後到後台「網站內容」修改。
 */
var DEFAULT_ABOUT = [
  '臺北市22團崇善文教基金會童軍團（崇善童軍團）',
  '',
  '團的由來',
  '民國 53 年，萬大路玫瑰聖母堂（當時在長泰街）的神父為了讓教區的青少年有正當、有益的休閒活動，成立了童子軍臺北市第二十二團。民國 87 年 6 月 15 日，由團員與團友捐助成立「財團法人崇善童軍文教基金會」。民國 113 年（2024 年）全團舉行 60 週年團慶。',
  '',
  '五個分團，同一團',
  '稚齡童軍（5～8 歲）、幼童軍（8～12 歲）、童軍（11～15 歲）、行義童軍（14～18 歲）、羅浮童軍（17～26 歲）。大的帶小的，小的跟著大的學。',
  '',
  '我們的特色',
  '探索自然：登山、露營、戶外冒險。',
  '學習技能：童軍工程和生活技能，自己動手做、自己想辦法。',
  '團隊合作：在小隊裡和夥伴分工，學著溝通、負責。',
  '國際視野：有機會參加國際交流，認識不同的文化。',
  '品格與領導：在服務和挑戰裡練出自信，也學著照顧別人、帶人。',
  '',
  '一年裡會做什麼？',
  '元旦全團爬七星山、冬令營與夏令營、元宵、三五童軍節、童軍工程營、五月團慶與社區童軍大會、游泳、端午、中秋才藝團集會、歲末活動；童軍以上另有飛鷹訓練營。大活動之間是固定的團集會，多半在樹屋舉行。實際日期看團裡的公告。',
  '',
  '怎麼加入？',
  '可以先帶孩子來參加團集會，喜歡再入團。各分團收幾歲、還有沒有名額，請先問我們：可以到官網「加入我們」線上申請，或私訊 22 團 FB 粉絲專頁「崇善童軍北市22團」。'
].join('\n');

function loadSite_() {
  var o = {};
  readRows_(SHEET.SITE).forEach(function (r) { var k = Logic.clean(r[0]); if (SITE_KEYS.indexOf(k) >= 0) o[k] = { value: String(r[1] === undefined || r[1] === null ? '' : r[1]), _row: r._row }; });
  return o;
}
function siteValues_() {
  var s = loadSite_();
  // 試算表裡還是當初的範本（有「【這是範本」）時，用上面整理好的內容（附錄第 110 點）
  var about = s.about && !/【這是範本/.test(s.about.value) ? s.about.value : DEFAULT_ABOUT;
  return { about: about, activity: s.activity ? s.activity.value : '', fb: s.fb ? s.fb.value : '' };
}
/** 官網的功能開關與文字（附錄第 103 點）；沒設定或壞掉時用預設（全部開） */
function officialOf_() { var s = loadSite_(); return Logic.normalizeOfficial(s.official ? s.official.value : '', false); }
/** 公開用的官網設定：拿掉行事曆試算表的檔案ID（試算表裡有活動內容與人名，不能讓人拿到檔案ID，附錄第 109 點） */
function publicOfficial_() {
  var o = officialOf_(); delete o.calendarFile; delete o.downloads;
  // 官網資訊四欄只公開有勾「在官網顯示」而且有內容的（附錄第 115 點）
  var info = {};
  Object.keys(o.info || {}).forEach(function (k) { var x = o.info[k]; if (x && x.show && x.text) info[k] = { text: x.text, show: true }; });
  o.info = info;
  return o;
}

// ───────────── 下載專區：只給團員與家長（附錄第 110 點） ─────────────
var DOWNLOAD_NOT_ELIGIBLE = '下載專區只開放 22 團的團員、家長、團長與服務員。如果你是 22 團的家長，請等團長審核通過後再來看。';
/** 下載專區的檔案：要登入，而且是團長、服務員，或綁定在團／體驗中的團員（和活動報名同一個條件） */
function apiDownloadList_(req, who) {
  var ok = accountSections_(who).length > 0;
  var items = ok ? (officialOf_().downloads || []).map(function (x) { return { title: x.title, note: x.note, url: x.url }; }) : [];
  return { eligible: ok, notice: ok ? '' : DOWNLOAD_NOT_ELIGIBLE, items: items };
}
AUTHED_ACTIONS.downloadList = apiDownloadList_;

/**
 * 讀行事曆試算表（附錄第 109 點）：Google 試算表或 .xlsx 都可以；找第一張有「日期」「活動地點」表頭的工作表。
 * 只回日期、團群、地點（Logic.parseCalendar），試算表裡其他欄位（活動內容、值日生）一律不讀出來。
 * @return { year, items, error }；讀不到時 error 有說明（只給後台看）
 */
function readOfficialCalendar_(fileId) {
  var file;
  try { file = DriveApp.getFileById(fileId); } catch (e) { return { year: 0, items: [], error: '打不開這個檔案：請確認網址正確，而且部署後端的 Google 帳號看得到這個檔案。' }; }
  var mime = '', title = '';
  try { mime = file.getMimeType(); title = file.getName(); } catch (e) { /* 取不到就照 xlsx 試 */ }
  var tables = [];
  try {
    if (mime === 'application/vnd.google-apps.spreadsheet') {
      SpreadsheetApp.openById(fileId).getSheets().forEach(function (sh) { tables.push(function () { return sh.getDataRange().getDisplayValues(); }); });
    } else {
      var blob = file.getBlob();
      blob.setContentType('application/zip');
      var parts = {};
      Utilities.unzip(blob).forEach(function (b) { parts[b.getName()] = b; });
      var text = function (n) { return parts[n] ? parts[n].getDataAsString('UTF-8') : ''; };
      if (!parts['xl/workbook.xml']) return { year: 0, items: [], error: '這個檔案不是試算表（請用 Google 試算表或 Excel 的 .xlsx）。' };
      var shared = Logic.xlsxSharedStrings(text('xl/sharedStrings.xml'));
      Logic.xlsxSheetList(text('xl/workbook.xml'), text('xl/_rels/workbook.xml.rels')).forEach(function (s) { tables.push(function () { return Logic.xlsxRows(text(s.path), shared, 1000); }); });
    }
  } catch (e2) { return { year: 0, items: [], error: '讀取試算表失敗，請稍後再試。' }; }
  var first = null;
  for (var i = 0; i < tables.length; i++) {
    var rows = tables[i]();
    if (!Logic.calendarHeader(rows)) continue;
    var r = Logic.parseCalendar(rows, { title: title, year: Number(today_().slice(0, 4)) });
    if (!r.error) return r;
    if (!first) first = r;
  }
  return first || { year: 0, items: [], error: '找不到表頭：要有一列寫著「日期」和「活動地點」。' };
}
/** 公開的官網行事曆（快取 30 分鐘；後台有動作時一起清掉）；沒設定時回 null，官網改用系統的集會 */
function officialCalendar_() {
  var id = officialOf_().calendarFile;
  if (!id) return null;
  var cache = CacheService.getScriptCache(), key = 'PUB_CAL';
  try { var hit = cache.get(key); if (hit) { var c = JSON.parse(hit); if (c.id === id) return c.data; } } catch (e) { /* 重讀 */ }
  var r = readOfficialCalendar_(id);
  var data = { year: r.year, ok: !r.error, items: r.items.map(function (x) { return { date: x.date, end: x.end, text: x.text, week: x.week, sort: x.sort, groups: x.groups, group: x.group, place: x.place, dateTbd: !!x.dateTbd, placeTbd: !!x.placeTbd }; }) };
  try { var json = JSON.stringify({ id: id, data: data }); if (json.length <= PUB_CHUNK_CHARS) cache.put(key, json, 1800); } catch (e3) { /* 不快取 */ }
  return data;
}

/** 公開：認識 22 團、活動時間說明、FB 網址，以及這個月 1 日以後、啟用中的集會（只有日期、名稱、類型、備註） */
/**
 * bundle：首頁一趟拿齊公開資料（附錄第 97 點）。內容就是分開呼叫 siteInfo、notices、unitImages 的結果（各自的公開快取），
 * 沒有多給任何東西；章圖太大（超過約 25 萬字）時給 null，網頁再單獨要一次。
 */
function apiSiteInfo_(req) {
  var site = cachedPublic_('PUB_SITE', buildSiteInfo_);
  if (!(req && req.bundle)) return site;
  var out = {};
  Object.keys(site).forEach(function (k) { out[k] = site[k]; });
  out.notices = apiNotices_().notices;
  var images = apiUnitImages_().images;
  out.images = JSON.stringify(images).length > 250000 ? null : images;
  return out;
}
function buildSiteInfo_() {
  var today = today_(), from = today.slice(0, 8) + '01';
  var v = siteValues_();
  var meetings = loadMeetings_().filter(function (m) { return m.enabled && Logic.isDateStr(m.date) && m.date >= from; })
    .sort(function (a, b) { return a.date < b.date ? -1 : 1; }).slice(0, 200)
    .map(function (m) { return { date: m.date, name: m.name, type: m.type, note: m.note, target: m.target }; });
  return { about: v.about, activity: v.activity, fb: v.fb, official: publicOfficial_(), calendar: officialCalendar_(), today: today, meetings: meetings, events: publicEvents_(), publicTabs: Logic.resolvePermissions(loadPermRules_(), { loggedIn: false }).tabs };
}
PUBLIC_ACTIONS.siteInfo = apiSiteInfo_;

registerAdmin_('siteContentGet', 'manageSettings', function () { return siteValues_(); });

registerAdmin_('siteContentSave', 'manageSettings', function (req, who) {
  var text = function (v) { return String(v === undefined || v === null ? '' : v).replace(/\r\n/g, '\n').trim(); };
  var next = { about: text(req.about), activity: text(req.activity), fb: Logic.clean(req.fb) };
  if (next.about.length > 5000) throw new ApiError(ERR.BAD_INPUT, '「認識 22 團」最多 5000 字。');
  if (next.activity.length > 1000) throw new ApiError(ERR.BAD_INPUT, '「活動時間說明」最多 1000 字。');
  if (next.fb && !/^https:\/\/((www|m)\.)?(facebook\.com|fb\.com|fb\.me)\/[^\s<>"']{1,300}$/.test(next.fb)) throw new ApiError(ERR.BAD_INPUT, 'FB 網址請貼 Facebook 粉絲專頁的網址（https://www.facebook.com/…）。');
  return withLock_(function () {
    var cur = loadSite_(), ups = [], adds = [], now = new Date();
    SITE_TEXT_KEYS.forEach(function (k) {
      var row = [k, next[k], who.account.accountId, now];
      if (cur[k]) { if (cur[k].value !== next[k]) ups.push({ row: cur[k]._row, values: row }); } else adds.push(row);
    });
    if (ups.length) updateRows_(SHEET.SITE, ups);
    if (adds.length) appendRows_(SHEET.SITE, adds);
    logOp_(who.account.accountId, '修改網站內容', '認識 22 團／活動時間／FB', '', '');
    return { changed: ups.length + adds.length };
  });
});

// ───────────── 22 團官網的功能開關（SPEC 附錄第 103 點） ─────────────

registerAdmin_('officialGet', 'manageSettings', function () {
  return { official: officialOf_(), pages: Logic.OFFICIAL_PAGES, blocks: Logic.OFFICIAL_BLOCKS, themes: Logic.OFFICIAL_THEMES, sections: Logic.SECTIONS, infoFields: Logic.OFFICIAL_INFO };
});

registerAdmin_('officialSave', 'manageSettings', function (req, who) {
  var r = Logic.normalizeOfficial(req.official, true);
  if (r.errors.length) throw new ApiError(ERR.BAD_INPUT, r.errors.slice(0, 5).join('\n'));
  var json = JSON.stringify(r.value);
  if (json.length > 40000) throw new ApiError(ERR.BAD_INPUT, '內容太多了，請減少花絮或下載的筆數、或縮短文字。');
  var out = withLock_(function () {
    var cur = loadSite_(), now = new Date(), row = ['official', json, who.account.accountId, now];
    if (cur.official) { if (cur.official.value !== json) updateRows_(SHEET.SITE, [{ row: cur.official._row, values: row }]); }
    else appendRows_(SHEET.SITE, [row]);
    logOp_(who.account.accountId, '修改官網設定', '官網', '', '');
    return { official: r.value };
  });
  // 有設定行事曆試算表時順便讀一次，告訴團長讀到幾筆（讀不到時說原因）
  if (r.value.calendarFile) {
    try { CacheService.getScriptCache().remove('PUB_CAL'); } catch (e) { /* 不影響 */ }
    var cal = readOfficialCalendar_(r.value.calendarFile);
    out.calendar = { count: cal.items.length, year: cal.year, error: cal.error };
  }
  return out;
});

// ───────────── 升團（SPEC 附錄第 69、80 點） ─────────────

/**
 * 升團：同一筆團員改到下一個分團（稚齡→小狼→童軍→行義→羅浮），團員ID、家長綁定、舊紀錄都不變。
 * 由原分團的團長（或 admin、總團切到原分團）操作；升團日由團長指定（每年五月團慶），新分團的入團日＝升團日。
 * 小隊清空、職務卸任；原本的入團日、小隊、職務寫進「升團紀錄」。新分團的目前級別依新分團的頒章重算（童軍→行義接續）。
 */
registerAdmin_('cubPromote', 'manageCubs', function (req, who) {
  var date = requireDate_(Logic.clean(req.date), '升團日');
  return withLock_(function () {
    var cub = findCub_(req.cubId); // 只找得到目前分團（原分團）的團員
    if (cub.status !== '在團') throw new ApiError(ERR.BAD_INPUT, '只有在團的團員可以升團。');
    var to = Logic.SECTIONS[Logic.SECTIONS.indexOf(cub.section) + 1];
    if (!to) throw new ApiError(ERR.BAD_INPUT, '羅浮是最後一個分團，不能再升團；離開 22 團請用「標記離團」。');
    var row = cubRow_(cub), oldRole = Logic.clean(row[10]);
    endRoleInRow_(cub, row, date);
    row[2] = ''; row[3] = date; row[9] = ''; row[11] = to; row[12] = '';
    row[4] = Logic.currentLevelOf(loadAwards_().filter(function (a) { return a.cubId === cub.cubId; }), to);
    updateRows_(SHEET.CUBS, [{ row: cub._row, values: row }]);
    appendRows_(SHEET.PROMOTIONS, [[cub.cubId, cub.section, to, date, cub.joinDate, cub.squad, oldRole, who.account.accountId, new Date()]]);
    logOp_(who.account.accountId, '升團', cub.cubId, cub.section, to + ' ' + date);
    return { toSection: to };
  });
});

// ───────────── 復團（2026-12-11 團長問「如果那個人離團又回來呢」） ─────────────

/**
 * 復團：離團（或升團離開 22 團）的團員回來，用同一筆資料改回「在團」，團員ID、家長綁定、以前的出席、進程、章、登記都接得上。
 * 由原分團的團長操作（findCub_ 只找目前分團）；年紀大了要回到後面的分團時帶 toSection（只能原分團或更後面）。
 * 入團日＝復團日（和升團一樣，年資與出席從回來那天算）；原本的入團日、離團日、離開原因寫進操作紀錄。
 * 舊綁定碼離團時已失效，這裡重新產生一組；已綁定的家長不受影響。已匿名的團員不能復團（名字已經清掉）。
 */
registerAdmin_('cubRejoin', 'manageCubs', function (req, who) {
  var date = requireDate_(Logic.clean(req.date) || today_(), '復團日');
  if (date > today_()) throw new ApiError(ERR.BAD_INPUT, '復團日不可晚於今天。');
  return withLock_(function () {
    var cub = findCub_(req.cubId);
    if (!Logic.isLeftStatus(cub.status)) throw new ApiError(ERR.BAD_INPUT, cub.status === '已匿名' ? '這位團員的個資已經處理過，不能復團，請新增團員。' : '只有離團的團員可以復團。');
    if (cub.leftDate && date < cub.leftDate) throw new ApiError(ERR.BAD_INPUT, '復團日不可早於離團日（' + cub.leftDate + '）。');
    var to = Logic.clean(req.toSection) ? Logic.clean(req.toSection) : cub.section;
    if (!Logic.isSection(to) || Logic.SECTIONS.indexOf(to) < Logic.SECTIONS.indexOf(cub.section)) throw new ApiError(ERR.BAD_INPUT, '復團只能回到原分團，或回到後面的分團。');
    var settings = loadSettings_().values;
    var row = cubRow_(cub), moved = to !== cub.section;
    if (moved || (row[2] && squadListOf_().indexOf(Logic.clean(row[2])) < 0)) row[2] = '';
    row[3] = date;
    row[5] = Logic.generateCode(settings['綁定碼長度'], randInt_, allCodes_());
    row[6] = settings['綁定碼可用次數'];
    row[7] = '在團'; row[8] = ''; row[9] = ''; row[10] = ''; row[11] = to; row[12] = '';
    if (moved) row[4] = Logic.currentLevelOf(loadAwards_().filter(function (a) { return a.cubId === cub.cubId; }), to);
    updateRows_(SHEET.CUBS, [{ row: cub._row, values: row }]);
    if (moved) appendRows_(SHEET.PROMOTIONS, [[cub.cubId, cub.section, to, date, cub.joinDate, cub.squad, '', who.account.accountId, new Date()]]);
    logOp_(who.account.accountId, '復團', cub.cubId, cub.status + ' ' + cub.leftDate + '（入團 ' + cub.joinDate + (cub.leaveReason ? '，' + cub.leaveReason : '') + '）',
      '在團 ' + date + (moved ? '（回到' + to + '）' : ''));
    return { section: to, code: row[5], moved: moved };
  });
});
