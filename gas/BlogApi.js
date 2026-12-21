// ───────────── 網誌（SPEC 附錄第 123 點） ─────────────
// 團長寫給家長看的文章：招募家長服務員與服務員、讀書會筆記、團長分享。
// 只有最高管理員、總團（沒有最高管理員時的團長）能寫、改、刪，和全團公告同一個層級（canManageAll_）。
// 「網誌」「網誌圖片」兩個分頁第一次存檔時才建立，不用重新跑 setup。
// 公開：只回「發布」而且「公開」的文章；「登入」的文章只給 22 團的團員與家長（和下載專區同一個條件）；草稿只在後台。

var BLOG_LIST_MAX = 100;
var BLOG_NOT_ELIGIBLE = '這些文章只給 22 團的團員、家長、團長與服務員看。如果你是 22 團的家長，請等團長審核通過後再來看。';

/** 第一次用到時才建立兩個分頁（和榮譽章一樣） */
function ensureBlogSheets_() {
  [SHEET.BLOG, SHEET.BLOG_IMAGES].forEach(function (name) {
    if (!ss_().getSheetByName(name)) { ensureSheet_(name, { created: [], headerFixed: [], headerMismatch: [], warnings: [], fixed: [] }); invalidate_(name); }
  });
}
/** 分頁還沒建立時當作沒有文章（讀的時候不建立分頁） */
function blogSheetReady_(name) { return !!ss_().getSheetByName(name); }

function loadBlog_() {
  if (!blogSheetReady_(SHEET.BLOG)) return [];
  return readRows_(SHEET.BLOG).filter(function (r) { return Logic.clean(r[0]); }).map(function (r) {
    var links = [];
    try { links = JSON.parse(String(r[7] || '[]')); } catch (e) { links = []; }
    if (!Array.isArray(links)) links = [];
    return {
      id: Logic.clean(r[0]), title: Logic.clean(r[1]), content: String(r[2] === undefined || r[2] === null ? '' : r[2]),
      category: Logic.clean(r[3]), status: Logic.clean(r[4]) === '發布' ? '發布' : '草稿', audience: Logic.clean(r[5]) === '登入' ? '登入' : '公開',
      byline: Logic.clean(r[6]), links: links.filter(function (x) { return x && /^https:\/\//.test(String(x.url || '')); }).map(function (x) { return { title: Logic.clean(x.title) || '附件', url: String(x.url) }; }),
      author: Logic.clean(r[8]), createdAt: ms_(r[9]), publishedAt: ms_(r[10]), updatedBy: Logic.clean(r[11]), updatedAt: ms_(r[12]), _row: r._row
    };
  });
}

/** 一篇文章的圖片（依順序） */
function loadBlogImages_(id) {
  if (!blogSheetReady_(SHEET.BLOG_IMAGES)) return [];
  return readRows_(SHEET.BLOG_IMAGES).filter(function (r) { return Logic.clean(r[0]) === id; })
    .sort(function (a, b) { return Number(a[1]) - Number(b[1]); })
    .map(function (r) { return String(r[2] || ''); }).filter(Logic.isUnitImage);
}
function blogImageCounts_() {
  var n = {};
  if (!blogSheetReady_(SHEET.BLOG_IMAGES)) return n;
  readRows_(SHEET.BLOG_IMAGES).forEach(function (r) { var id = Logic.clean(r[0]); if (id) n[id] = (n[id] || 0) + 1; });
  return n;
}

var blogDate_ = function (ms) { return ms ? Utilities.formatDate(new Date(ms), TZ, 'yyyy-MM-dd') : ''; };

/** 列表用（沒有內文全文和圖片） */
function blogSummary_(p, imgN) {
  return { id: p.id, title: p.title, category: p.category, byline: p.byline, audience: p.audience, date: blogDate_(p.publishedAt), excerpt: Logic.blogExcerpt(p.content, 80), images: imgN || 0 };
}
/** 單篇（給讀的人） */
function blogFull_(p) {
  return { id: p.id, title: p.title, category: p.category, byline: p.byline, audience: p.audience, date: blogDate_(p.publishedAt), content: p.content, links: p.links, images: loadBlogImages_(p.id) };
}
var blogPublished_ = function (p) { return p.status === '發布'; };
var blogSort_ = function (a, b) { return b.publishedAt - a.publishedAt; };

/** 公開：發布中、公開的文章列表（快取 5 分鐘，後台存檔後清掉）。另外告訴網頁有沒有只給團員家長看的文章 */
function apiBlog_() { return cachedPublic_('PUB_BLOG', buildBlog_); }
function buildBlog_() {
  var all = loadBlog_().filter(blogPublished_), n = blogImageCounts_();
  return {
    posts: all.filter(function (p) { return p.audience === '公開'; }).sort(blogSort_).slice(0, BLOG_LIST_MAX).map(function (p) { return blogSummary_(p, n[p.id]); }),
    memberPosts: all.filter(function (p) { return p.audience === '登入'; }).length > 0
  };
}
PUBLIC_ACTIONS.blog = apiBlog_;

/** 公開：單篇。只給發布中、公開的文章；只給登入看的文章回 needLogin（不回標題和內容） */
function apiBlogPost_(req) {
  var id = Logic.clean(req && req.id);
  var p = id ? loadBlog_().filter(function (x) { return x.id === id && blogPublished_(x); })[0] : null;
  if (!p) throw new ApiError(ERR.NOT_FOUND, '找不到這篇文章，可能已經下架。');
  if (p.audience !== '公開') return { post: null, needLogin: true };
  return { post: blogFull_(p) };
}
PUBLIC_ACTIONS.blogPost = apiBlogPost_;

/** 登入後：22 團的團員與家長看全部發布中的文章（公開＋只給登入看）；帶 id 時回單篇 */
function apiBlogMember_(req, who) {
  var ok = !!who.admin || accountSections_(who).length > 0;
  if (!ok) return { eligible: false, notice: BLOG_NOT_ELIGIBLE, posts: [], post: null };
  var all = loadBlog_().filter(blogPublished_);
  var id = Logic.clean(req && req.id);
  if (id) {
    var p = all.filter(function (x) { return x.id === id; })[0];
    if (!p) throw new ApiError(ERR.NOT_FOUND, '找不到這篇文章，可能已經下架。');
    return { eligible: true, post: blogFull_(p) };
  }
  var n = blogImageCounts_();
  return { eligible: true, posts: all.sort(blogSort_).slice(0, BLOG_LIST_MAX).map(function (p) { return blogSummary_(p, n[p.id]); }) };
}
AUTHED_ACTIONS.blogMember = apiBlogMember_;

function requireBlogWriter_(who) {
  if (!canManageAll_(who)) throw new ApiError(ERR.FORBIDDEN, '網誌由最高管理員或總團撰寫。');
}

/** 後台：全部文章（含草稿）；帶 id 時回單篇全部內容（編輯用） */
registerAdmin_('blogList', 'postNotice', function (req, who) {
  requireBlogWriter_(who);
  var names = adminNames_(), list = loadBlog_();
  var id = Logic.clean(req.id);
  if (id) {
    var p = list.filter(function (x) { return x.id === id; })[0];
    if (!p) throw new ApiError(ERR.NOT_FOUND, '找不到這篇文章。');
    var o = blogFull_(p); o.status = p.status; o.updatedBy = names[p.updatedBy] || ''; o.updatedAt = p.updatedAt;
    return { post: o, hints: Logic.BLOG_CATEGORY_HINTS, limits: Logic.BLOG_LIMITS };
  }
  var n = blogImageCounts_();
  return {
    hints: Logic.BLOG_CATEGORY_HINTS, limits: Logic.BLOG_LIMITS,
    posts: list.sort(function (a, b) { return (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt); }).map(function (p) {
      var o = blogSummary_(p, n[p.id]); o.status = p.status; o.updatedBy = names[p.updatedBy] || ''; o.updated = blogDate_(p.updatedAt || p.createdAt);
      return o;
    })
  };
});

/** 後台：新增或修改。圖片整組換掉（最多 12 張，每張都檢查格式和大小） */
registerAdmin_('blogSave', 'postNotice', function (req, who) {
  requireBlogWriter_(who);
  var v = Logic.validateBlog(req);
  if (v.errors.length) throw new ApiError(ERR.BAD_INPUT, v.errors[0]);
  var p = v.post, me = who.account.accountId, now = new Date();
  return withLock_(function () {
    ensureBlogSheets_();
    var list = loadBlog_(), id = Logic.clean(req.id), old = null;
    if (id) {
      old = list.filter(function (x) { return x.id === id; })[0];
      if (!old) throw new ApiError(ERR.NOT_FOUND, '找不到這篇文章，可能已經被刪除。');
    } else id = newId_('B', list.map(function (x) { return x.id; }));
    var published = p.status === '發布' ? (old && old.publishedAt ? new Date(old.publishedAt) : now) : (old && old.publishedAt ? new Date(old.publishedAt) : '');
    var row = [id, p.title, p.content, p.category, p.status, p.audience, p.byline, JSON.stringify(p.links), old ? old.author : me, old && old.createdAt ? new Date(old.createdAt) : now, published, me, now];
    if (old) updateRows_(SHEET.BLOG, [{ row: old._row, values: row }]);
    else appendRows_(SHEET.BLOG, [row]);
    // 圖片：先刪掉這篇原本的，再照新的順序寫入
    var oldImgRows = readRows_(SHEET.BLOG_IMAGES).filter(function (r) { return Logic.clean(r[0]) === id; }).map(function (r) { return r._row; });
    if (oldImgRows.length) deleteRows_(SHEET.BLOG_IMAGES, oldImgRows);
    if (p.images.length) appendRows_(SHEET.BLOG_IMAGES, p.images.map(function (img, i) { return [id, i + 1, img, now]; }));
    logOp_(me, old ? '修改網誌' : '新增網誌', id, old ? old.title + '（' + old.status + '）' : '', p.title + '（' + p.status + (p.audience === '登入' ? '、只給登入看' : '') + '）');
    return { id: id, status: p.status };
  });
});

/** 後台：刪除（文章和圖片一起刪） */
registerAdmin_('blogDelete', 'postNotice', function (req, who) {
  requireBlogWriter_(who);
  var id = Logic.clean(req.id);
  return withLock_(function () {
    var p = loadBlog_().filter(function (x) { return x.id === id; })[0];
    if (!p) throw new ApiError(ERR.NOT_FOUND, '找不到這篇文章，可能已經被刪除。');
    deleteRows_(SHEET.BLOG, [p._row]);
    if (blogSheetReady_(SHEET.BLOG_IMAGES)) {
      var rows = readRows_(SHEET.BLOG_IMAGES).filter(function (r) { return Logic.clean(r[0]) === id; }).map(function (r) { return r._row; });
      if (rows.length) deleteRows_(SHEET.BLOG_IMAGES, rows);
    }
    logOp_(who.account.accountId, '刪除網誌', id, p.title, '');
    return { deleted: id };
  });
});
