/**
 * 家長連結 LINE（SPEC 附錄第 95 點）
 * - 家長在網站「我的」拿 6 位數配對碼，在 22 團 LINE 官方帳號的聊天室輸入 → 連結。
 * - 連結後在 LINE 傳「進度」「集會」「活動」「請假」，系統回覆自己孩子的資料。全部都是「回覆」，不佔推播額度；不主動推播。
 * - LINE userId 只存在「LINE 連結」分頁，不回傳給網頁、不寫進操作日誌。
 * - 登入網站仍然用帳號密碼（不用 LINE Login）。
 */

/** 分頁還沒建立（舊系統還沒重跑 setup）時當作沒有人連結 */
function loadLineLinks_() {
  var rows;
  try { rows = readRows_(SHEET.LINE_LINKS); } catch (e) { return []; }
  return rows.filter(function (r) { return Logic.clean(r[0]) && Logic.clean(r[1]); }).map(function (r) {
    return { accountId: Logic.clean(r[0]), lineUserId: Logic.clean(r[1]), _row: r._row };
  });
}

/** 這個帳號的 LINE 連結狀態：'parent'（家長連結）、'admin'（已用管理員身分連結通知）、''（沒有） */
function lineLinkedOf_(accountId) {
  if (loadLineLinks_().some(function (x) { return x.accountId === accountId; })) return 'parent';
  if (loadAdminRows_().some(function (a) { return a.accountId === accountId && a.lineUserId; })) return 'admin';
  return '';
}

/** LINE userId → 啟用中的帳號（家長連結優先；管理員連結通知的 LINE 也算）。找不到回 null */
function accountOfLine_(lineUserId) {
  var link = loadLineLinks_().filter(function (x) { return x.lineUserId === lineUserId; })[0];
  var accountId = link ? link.accountId : '';
  if (!accountId) {
    var adm = loadAdminRows_().filter(function (a) { return a.lineUserId === lineUserId; })[0];
    accountId = adm ? adm.accountId : '';
  }
  var acc = accountId ? accountsById_()[accountId] : null;
  return acc && acc.status === '啟用' ? acc : null;
}

/** 刪除帳號時一起刪（呼叫端已持有鎖） */
function removeLineLinksOf_(accountId) {
  var mine = loadLineLinks_().filter(function (x) { return x.accountId === accountId; });
  if (mine.length) deleteRows_(SHEET.LINE_LINKS, mine.map(function (x) { return x._row; }));
}

/** 取得 10 分鐘內有效的配對碼 */
AUTHED_ACTIONS.parentLineStart = function (req, who) {
  assertNotScoutSelf_(who);
  if (!lineOn_()) throw new ApiError(ERR.BAD_INPUT, '22 團目前暫停使用 LINE 官方帳號，暫時不能連結 LINE。');
  try { sheet_(SHEET.LINE_LINKS); } catch (e) { throw new ApiError(ERR.SERVER_ERROR, '系統還沒準備好這個功能，請聯絡團長（需要重新執行 setup）。'); }
  var cache = CacheService.getScriptCache();
  var code;
  for (var i = 0; i < 20; i++) {
    code = String(100000 + randInt_(900000));
    if (!cache.get('PAIR_' + code) && !cache.get('PPAIR_' + code)) break;
  }
  cache.put('PPAIR_' + code, who.account.accountId, 600);
  return { code: code, expiresInMin: 10 };
};

AUTHED_ACTIONS.parentLineUnlink = function (req, who) {
  return withLock_(function () {
    removeLineLinksOf_(who.account.accountId);
    logOp_(who.account.accountId, '解除 LINE 連結（家長）', '', '', '');
    return {};
  });
};

/** 配對碼正確 → 連結；一個帳號只連一支 LINE，一支 LINE 也只連一個帳號（新的取代舊的） */
function handleParentPairing_(code, lineUserId, replyToken) {
  var cache = CacheService.getScriptCache();
  var accountId = cache.get('PPAIR_' + code);
  if (!accountId) return false;
  cache.remove('PPAIR_' + code);
  var name = withLock_(function () {
    var acc = accountsById_()[accountId];
    if (!acc || acc.status !== '啟用') return null;
    var old = loadLineLinks_().filter(function (x) { return x.accountId === accountId || x.lineUserId === lineUserId; });
    if (old.length) deleteRows_(SHEET.LINE_LINKS, old.map(function (x) { return x._row; }));
    appendRows_(SHEET.LINE_LINKS, [[accountId, lineUserId, new Date()]]);
    logOp_(accountId, '連結 LINE（家長）', '', '', ''); // 不記 userId
    return acc.nickname || acc.username;
  });
  if (name) lineReply_(replyToken, '✅ ' + name + '，已連結 22 團網站。\n' + PARENT_LINE_HELP);
  return true;
}

var PARENT_LINE_HELP = '在這裡傳下面的字就可以查：\n・進度：孩子目前的級別與挑戰\n・集會：接下來的集會\n・活動：開放報名的活動\n・請假：幫孩子請假或取消請假';
var PARENT_LINE_WORDS = ['進度', '集會', '活動', '請假', '說明', '功能', '幫助', '選單'];

function mdOf_(date) { var p = String(date).split('-'); return Number(p[1]) + '/' + Number(p[2]); }

/** 用帳號組出和登入時一樣的身分（不需要登入憑證；只在 LINE 已連結時使用） */
function whoOfLine_(acc) { return whoOfAccount_(acc, '', ''); }

/** 這個帳號綁定、還在團（或體驗中）的孩子 */
function lineKids_(acc) {
  var cubs = {};
  loadCubs_().forEach(function (c) { cubs[c.cubId] = c; });
  return loadBindings_().filter(function (b) { return b.accountId === acc.accountId; })
    .map(function (b) { return cubs[b.cubId]; })
    .filter(function (c) { return c && (c.status === '在團' || c.status === Logic.TRIAL); });
}

/**
 * 家長的關鍵字。回傳 undefined＝不是家長的關鍵字（交給管理員關鍵字處理）。
 * 沒連結的人只會收到「怎麼連結」與公開的活動資訊，拿不到任何孩子的資料。
 */
function parentKeyword_(text, lineUserId, replyToken) {
  var mLeave = /^(請假|取消)\s*(\d{1,2})$/.exec(text);
  if (PARENT_LINE_WORDS.indexOf(text) < 0 && !mLeave) return undefined;
  var acc = accountOfLine_(lineUserId);
  if (text === '活動') return lineReply_(replyToken, lineEventsText_(acc));
  if (!acc) {
    return lineReply_(replyToken, '查看進度請開啟網頁並登入：\n' + webUrl_() + '\n\n想在 LINE 直接查進度、請假：登入後到「我的 → 連結 LINE」拿配對碼，再把 6 位數字傳到這裡。');
  }
  if (text === '說明' || text === '功能' || text === '幫助' || text === '選單') return lineReply_(replyToken, PARENT_LINE_HELP);
  var who = whoOfLine_(acc), kids = lineKids_(acc);
  if (!kids.length) return lineReply_(replyToken, '這個帳號還沒有加入孩子。到網站「我的」新增，或問團長。\n' + webUrl_());
  if (mLeave) return lineReply_(replyToken, lineLeaveDo_(who, lineUserId, mLeave[1] === '請假', Number(mLeave[2])));
  if (text === '請假') { var lv = lineLeaveList_(who, kids, lineUserId); return lineReply_(replyToken, lv.text, lv.quick); }
  var parts = kids.map(function (cub) {
    var view;
    try { view = apiCubDetail_({ cubId: cub.cubId }, who); }
    catch (e) { return '【' + cub.name + '】' + (e && e.code === ERR.NEED_CONSENT ? '個資說明有更新，請先登入網站看過並同意。' : '暫時查不到，請稍後再試。'); }
    return text === '進度' ? lineProgressText_(cub, view) : lineMeetingsText_(cub, view);
  });
  return lineReply_(replyToken, (parts.join('\n\n') + '\n\n' + webUrl_()).slice(0, 4500));
}

function lineProgressText_(cub, view) {
  var head = '【' + cub.name + '】' + (Logic.SECTION_FULL[cub.section] || cub.section);
  if (cub.status === Logic.TRIAL) return head + '\n體驗中' + (view.trial ? '：已出席 ' + view.trial.count + '／' + view.trial.need + ' 次' : '');
  if (view.hasProgress === false || !view.units.length) return head + '\n出席 ' + view.attendance.counts.attended + ' 次、請假 ' + view.attendance.counts.leave + ' 次';
  var S = Logic.STATUS, prog = view.units.filter(function (u) { return u.category === Logic.CATEGORY.PROGRESS; });
  var lv = function (u) { return Logic.levelLabel(u); };
  var lines = [head, '目前：' + (view.cub.currentLevel ? lv(view.cub.currentLevel) : '還沒拿到第一個級別')];
  prog.filter(function (u) { return u.status === S.IN_PROGRESS || u.status === S.DONE_PENDING; }).slice(0, 2).forEach(function (u) {
    lines.push(u.status === S.DONE_PENDING ? '🎉 ' + lv(u.unit) + '項目都完成了，等頒章' : '挑戰中：' + lv(u.unit) + ' ⭐ ' + u.done + '／' + u.total);
  });
  var badges = view.units.filter(function (u) { return u.category !== Logic.CATEGORY.PROGRESS; });
  var got = badges.filter(function (u) { return u.status === S.AWARDED; }).length;
  var doing = badges.filter(function (u) { return u.status === S.IN_PROGRESS || u.status === S.DONE_PENDING; }).map(function (u) { return u.unit + ' ' + u.done + '／' + u.total; });
  if (badges.length) lines.push('章：已拿到 ' + got + ' 個' + (doing.length ? '；進行中：' + doing.slice(0, 5).join('、') : ''));
  return lines.join('\n');
}

function lineMeetingsText_(cub, view) {
  var up = (view.attendance.upcoming || []).slice(0, 4);
  return '【' + cub.name + '】接下來的集會\n' + (up.length ? up.map(function (m) { return '・' + mdOf_(m.date) + ' ' + m.name + (m.leave ? '（已請假）' : ''); }).join('\n') : '行事曆還沒有之後的集會。');
}

/** 開放報名的活動（公開資訊）；有連結的人只列自己分團與全團的 */
function lineEventsText_(acc) {
  var secs = null;
  if (acc) { secs = {}; lineKids_(acc).forEach(function (c) { secs[c.section] = true; }); if (!Object.keys(secs).length) secs = null; }
  var list = publicEvents_().filter(function (e) {
    return e.state === '報名中' && (!secs || e.targets.indexOf(Logic.ALL) >= 0 || e.targets.some(function (t) { return secs[t]; }));
  }).slice(0, 5);
  if (!list.length) return '目前沒有開放報名的活動。\n' + webUrl_();
  return '🎪 開放報名的活動\n' + list.map(function (e) {
    return '・' + e.title + '（' + mdOf_(e.date) + '）報名到 ' + mdOf_(e.regEnd.slice(0, 10)) + '\n' + webUrl_() + 'web/#event=' + encodeURIComponent(e.id);
  }).join('\n');
}

/** 列出可以請假的集會，並把清單暫存 10 分鐘（之後傳「請假 1」「取消 1」用） */
function lineLeaveList_(who, kids, lineUserId) {
  var opts = [], lines = [], multi = kids.length > 1;
  kids.forEach(function (cub) {
    var view;
    try { view = apiCubDetail_({ cubId: cub.cubId }, who); } catch (e) { return; }
    (view.attendance.upcoming || []).slice(0, multi ? 3 : 6).forEach(function (m) {
      if (opts.length >= 12) return;
      opts.push({ c: cub.cubId, n: cub.name, m: m.meetingId, d: m.date, t: m.name, leave: !!m.leave });
      lines.push(opts.length + '. ' + (multi ? cub.name + '　' : '') + mdOf_(m.date) + ' ' + m.name + (m.leave ? '（已請假）' : ''));
    });
  });
  if (!opts.length) return { text: '接下來沒有可以請假的集會。' };
  CacheService.getScriptCache().put('LV_' + lineUserId, JSON.stringify(opts), 600);
  return {
    text: '🌙 要請哪一場的假？\n' + lines.join('\n') + '\n\n請假傳「請假 1」，取消請假傳「取消 1」（數字換成上面的編號）。',
    quick: opts.map(function (o, i) { return (o.leave ? '取消 ' : '請假 ') + (i + 1); })
  };
}

function lineLeaveDo_(who, lineUserId, want, no) {
  var raw = CacheService.getScriptCache().get('LV_' + lineUserId), opts;
  try { opts = JSON.parse(raw || '[]'); } catch (e) { opts = []; }
  var o = opts[no - 1];
  if (!o) return '請先傳「請假」看有哪些集會，再傳編號。';
  try {
    apiParentLeave_({ cubId: o.c, meetingId: o.m, leave: want }, who);
  } catch (e) {
    return e instanceof ApiError ? e.message : '沒有成功，請稍後再試，或到網站操作。';
  }
  CacheService.getScriptCache().remove('LV_' + lineUserId);
  return want ? '✅ 已幫' + o.n + '請假：' + mdOf_(o.d) + ' ' + o.t + '。\n要取消請再傳「請假」。' : '✅ 已取消' + o.n + ' ' + mdOf_(o.d) + ' ' + o.t + ' 的請假。';
}
