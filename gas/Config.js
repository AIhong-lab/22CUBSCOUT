/**
 * 試算表結構與系統常數（SPEC 第四節）
 *
 * ⚠️ 維護守則：既有欄位不得刪除或重排；要加欄位只能加在陣列最後面，setup() 會自動補上。
 */

var TZ = 'Asia/Taipei';

/** 密碼雜湊次數（0B 實測 1000 次約 380 毫秒；雜湊字串會記錄次數，日後調整不影響舊密碼） */
// 密碼雜湊次數（附錄第 96 點由 2000 提高；舊帳號在下次登入成功時自動換成新的次數）
var HASH_ITERATIONS = 4000;

/** 第一位團長邀請碼的有效時數（setup 產生） */
var FIRST_LEADER_INVITE_HOURS = 72;

var SHEET = {
  CUBS: '小狼名單',
  ACCOUNTS: '帳號',
  SESSIONS: '登入工作階段',
  BINDINGS: '綁定紀錄',
  ADMINS: '管理員',
  INVITES: '管理員邀請',
  ITEMS: '項目總表',
  UNITS: '級別與章說明',
  DETAILS: '進程細項',
  COMPLETIONS: '完成紀錄',
  AWARDS: '頒章紀錄',
  MEETINGS: '集會行事曆',
  ATTENDANCE: '出席紀錄',
  PERIODS: '年度出席設定',
  EXTRA: '額外出席',
  NOTIFY: '通知紀錄',
  FAILURES: '失敗紀錄',
  CONSENT: '告知同意內容',
  REQUESTS: '註冊申請',
  SQUAD_STAFF: '小隊輔',
  ROLES: '職務紀錄',
  NOTICES: '公告',
  SITE: '網站內容',
  EVENTS: '活動',
  EVENT_REGS: '活動報名',
  UNIT_IMAGES: '章圖',
  SETTINGS: '設定',
  PERMS: '權限設定',
  PROMOTIONS: '升團紀錄',
  REGIS: '年度登記',
  REGIS_FEES: '登記費用',
  LINE_LINKS: 'LINE 連結',
  HONOR: '榮譽章紀錄',
  BLOG: '網誌',
  BLOG_IMAGES: '網誌圖片',
  LOG: '操作日誌'
};

/**
 * 團長平常需要自己打開修改的分頁（SPEC 附錄第 30 點）；排在最前面且一律顯示。
 * 其他分頁是系統自己寫入的紀錄，setup() 會把它們隱藏起來（只是隱藏，資料不動）。
 */
var EDITABLE_SHEETS = [SHEET.ITEMS, SHEET.DETAILS, SHEET.UNITS, SHEET.SETTINGS, SHEET.CONSENT];

/** 各分頁標題列（順序即欄位順序） */
var HEADERS = {};
HEADERS[SHEET.CUBS] = ['小狼ID', '姓名', '小隊', '入團日', '目前級別', '綁定碼', '綁定碼剩餘次數', '狀態', '離團日', '體驗開始日', '職務', '分團', '離開原因'];
HEADERS[SHEET.ACCOUNTS] = ['帳號ID', '帳號名稱', '稱呼', '密碼雜湊', '密碼鹽', '狀態', '建立時間', '最後登入時間', '臨時碼雜湊', '臨時碼到期時間'];
HEADERS[SHEET.SESSIONS] = ['憑證雜湊', '帳號ID', '建立時間', '到期時間'];
HEADERS[SHEET.BINDINGS] = ['帳號ID', '小狼ID', '綁定時間', '同意時間', '同意版本', '關係'];
HEADERS[SHEET.ADMINS] = ['帳號ID', '姓名', '角色', '加入時間', '指定人', 'LINE userId', 'LINE 連結時間', '分團', '職稱'];
HEADERS[SHEET.INVITES] = ['邀請碼', '角色', '姓名', '建立人', '建立時間', '到期時間', '狀態', '使用者帳號ID', '使用時間', '分團', '職稱'];
HEADERS[SHEET.ITEMS] = ['項目ID', '類別', '級別或章名', '大項', '項目內容', '排序', '啟用', '分團'];
HEADERS[SHEET.UNITS] = ['名稱', '類別', '分類', '說明', '晉級條件', '排序', '分團'];
HEADERS[SHEET.DETAILS] = ['項目ID', '分組', '細項內容', '通過標準', '生活應用', '排序', '啟用'];
HEADERS[SHEET.COMPLETIONS] = ['小狼ID', '項目ID', '完成日期', '簽核人', '備註', '回報人', '回報狀態'];
HEADERS[SHEET.AWARDS] = ['小狼ID', '級別或章名', '頒發日期', '頒發場合', '備註', '簽核人', '登錄時間', '分團'];
HEADERS[SHEET.MEETINGS] = ['集會ID', '日期', '名稱', '備註', '啟用', '建立人', '建立時間', '類型', '計入進程', '分團', '預排項目'];
HEADERS[SHEET.ATTENDANCE] = ['集會ID', '小狼ID', '狀態', '點名人', '點名時間'];
HEADERS[SHEET.PERIODS] = ['年度名稱', '開始日', '結束日', '應出席總數', '備註', '分團'];
HEADERS[SHEET.EXTRA] = ['年度名稱', '小狼ID', '額外出席次數', '備註', '設定人', '設定時間'];
HEADERS[SHEET.NOTIFY] = ['小狼ID', '級別或章名', '通知類型', '通知時間'];
HEADERS[SHEET.FAILURES] = ['類型', '對象', '時間'];
HEADERS[SHEET.REQUESTS] = ['申請ID', '帳號ID', '類型', '填寫姓名', '申請時間', '狀態', '處理人', '處理時間', '小狼ID', '同意版本', '備註', '分團'];
HEADERS[SHEET.SQUAD_STAFF] = ['小隊', '帳號ID', '設定人', '設定時間', '分團'];
HEADERS[SHEET.ROLES] = ['小狼ID', '小隊', '職務', '開始日', '結束日', '設定人', '設定時間'];
HEADERS[SHEET.EVENTS] = ['活動ID', '標題', '說明', '活動日期', '結束日期', '報名開始', '報名結束', '每人費用', '題目', '狀態', '建立人', '建立時間', '存檔試算表ID', '封存時間', '分團', '人數上限', '身分費用', '繳費方式'];
HEADERS[SHEET.EVENT_REGS] = ['報名ID', '活動ID', '帳號ID', '姓名', '身分別', '答案', '應繳金額', '已繳', '報名時間', '狀態', '更新人', '更新時間', '家長回報繳費', '回報備註'];
HEADERS[SHEET.UNIT_IMAGES] = ['名稱', '類別', '圖片', '更新人', '更新時間', '分團'];
HEADERS[SHEET.SITE] = ['鍵', '內容', '更新人', '更新時間'];
HEADERS[SHEET.NOTICES] = ['公告ID', '標題', '內容', '置頂', '集會ID', '發布人', '發布時間', '狀態', '分團'];
HEADERS[SHEET.CONSENT] = ['版本', '內容', '生效日', '對象'];
HEADERS[SHEET.SETTINGS] = ['鍵', '值', '說明'];
HEADERS[SHEET.PERMS] = ['功能代碼', '功能名稱', '分類', '最低權限', '停用分團', '更新人', '更新時間'];
// 升團（附錄第 69、80 點）：同一筆團員改到下一個分團，原本的入團日、小隊、職務記在這裡
HEADERS[SHEET.PROMOTIONS] = ['小狼ID', '原分團', '新分團', '升團日', '原入團日', '原小隊', '原職務', '設定人', '設定時間'];
// 續團確認與三項登記（附錄第 70、80 點）：每年度每人一列；類型 童軍／服務員／團（團登記一個分團一列）
HEADERS[SHEET.REGIS] = ['年度', '類型', '對象ID', '分團', '續團', '已登記', '應繳金額', '已繳', '備註', '更新人', '更新時間'];
HEADERS[SHEET.REGIS_FEES] = ['年度', '童軍登記費', '服務員登記費', '團登記費', '備註', '更新人', '更新時間'];
// 家長連結 LINE（附錄第 95 點）：LINE userId 只存在這裡，不回傳給網頁
HEADERS[SHEET.LINE_LINKS] = ['帳號ID', 'LINE userId', '連結時間'];
// 榮譽章（附錄第 101 點）：一列一筆。類別 出席／成績／特殊表現／特殊活動／其他／榮譽狀；章別 紅／綠；狀態 待審核／已核發／不核發／已撤銷
HEADERS[SHEET.HONOR] = ['紀錄ID', '小狼ID', '類別', '章別', '枚數', '日期', '期別', '說明', '狀態', '申請人', '申請數', '照片檔案ID', '處理人', '處理時間', '分團', '集會ID', '處理備註'];
// 網誌（附錄第 123 點）：附件連結是 JSON 陣列 [{ title, url }]；圖片另放「網誌圖片」，列表才不會太重
HEADERS[SHEET.BLOG] = ['文章ID', '標題', '內容', '分類', '狀態', '誰可以看', '署名', '附件連結', '作者帳號ID', '建立時間', '發布時間', '更新人', '更新時間'];
HEADERS[SHEET.BLOG_IMAGES] = ['文章ID', '順序', '圖片', '更新時間'];
HEADERS[SHEET.LOG] = ['時間', '操作人', '動作', '對象', '修改前', '修改後'];

/**
 * 需設為「純文字」格式的欄（1 起算），避免試算表把日期字串或全數字代碼自動轉型。
 */
var TEXT_COLUMNS = {};
// 姓名、小隊、稱呼等使用者輸入的欄也設成純文字：輸入「=」開頭的字不會被當成公式（附錄第 78 點）
TEXT_COLUMNS[SHEET.CUBS] = [1, 2, 3, 4, 6, 9, 10];
TEXT_COLUMNS[SHEET.ACCOUNTS] = [1, 2, 3];
TEXT_COLUMNS[SHEET.BINDINGS] = [1, 2];
TEXT_COLUMNS[SHEET.ADMINS] = [1, 2];
TEXT_COLUMNS[SHEET.INVITES] = [1, 8];
TEXT_COLUMNS[SHEET.ITEMS] = [1];
TEXT_COLUMNS[SHEET.DETAILS] = [1];
TEXT_COLUMNS[SHEET.COMPLETIONS] = [1, 2, 3, 4];
TEXT_COLUMNS[SHEET.AWARDS] = [1, 3, 6];
TEXT_COLUMNS[SHEET.MEETINGS] = [1, 2, 3, 4];
TEXT_COLUMNS[SHEET.ATTENDANCE] = [1, 2, 4];
TEXT_COLUMNS[SHEET.PERIODS] = [2, 3];
TEXT_COLUMNS[SHEET.EXTRA] = [2];
TEXT_COLUMNS[SHEET.NOTIFY] = [1];
TEXT_COLUMNS[SHEET.CONSENT] = [3];
TEXT_COLUMNS[SHEET.REQUESTS] = [1, 2, 4, 9];
TEXT_COLUMNS[SHEET.SQUAD_STAFF] = [2];
TEXT_COLUMNS[SHEET.ROLES] = [1, 4, 5];
TEXT_COLUMNS[SHEET.PROMOTIONS] = [1, 4, 5];
TEXT_COLUMNS[SHEET.LINE_LINKS] = [1, 2];
TEXT_COLUMNS[SHEET.REGIS] = [1, 3];
TEXT_COLUMNS[SHEET.NOTICES] = [1, 5];
TEXT_COLUMNS[SHEET.SITE] = [1, 2];
TEXT_COLUMNS[SHEET.EVENTS] = [1, 2, 3, 4, 5, 6, 7, 9, 13, 17, 18];
TEXT_COLUMNS[SHEET.EVENT_REGS] = [1, 2, 3, 4, 5, 6, 14];
TEXT_COLUMNS[SHEET.UNIT_IMAGES] = [1, 2, 3];
TEXT_COLUMNS[SHEET.HONOR] = [1, 2, 6, 7, 8, 10, 12, 13, 14, 16, 17];
TEXT_COLUMNS[SHEET.BLOG] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 12];
TEXT_COLUMNS[SHEET.BLOG_IMAGES] = [1, 3];
TEXT_COLUMNS[SHEET.PERMS] = [1, 2, 3, 4, 5];
// 操作日誌會寫進使用者輸入的稱呼、帳號、內容（附錄第 125 點③）
TEXT_COLUMNS[SHEET.LOG] = [2, 3, 4, 5, 6];

/**
 * 後端版本（SPEC 附錄第 72 點）：每次改 gas/ 的程式都要更新，並同步改 web/index.html 的 APP_VERSION。
 * 網頁登入後比對兩邊，不一樣就在後台首頁提醒團長「後端還是舊版，請部署新版本」。
 */
var APP_VERSION = '2026-12-22a';

/** API 錯誤代碼（前端依代碼處理，訊息直接顯示給使用者） */
var ERR = {
  MOVED: 'MOVED',
  SESSION_EXPIRED: 'SESSION_EXPIRED',
  BAD_LOGIN: 'BAD_LOGIN',
  LOCKED: 'LOCKED',
  CODE_INVALID: 'CODE_INVALID',
  BAD_INPUT: 'BAD_INPUT',
  NEED_CONSENT: 'NEED_CONSENT',
  NAME_TAKEN: 'NAME_TAKEN',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  SERVER_ERROR: 'SERVER_ERROR'
};

/** 給使用者看的錯誤；message 會直接顯示，不可含內部細節 */
function ApiError(code, message) {
  this.code = code;
  this.message = message;
}
