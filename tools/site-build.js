#!/usr/bin/env node
// 22 團官網（SPEC 附錄第 103 點）：產生 site/ 底下每一頁的 index.html。
// 每一頁都是獨立的網頁（Google 收錄得到），共用 site/assets/site.css 與 site.js；
// 行事曆、公告、活動、功能開關由 site.js 向後端公開 API 讀。
// 用法：node tools/site-build.js（產生）、node tools/site-build.js --check（只檢查是否一致）。
'use strict';
/** 團的正式名稱（2026-12-06 團長指定，SPEC 附錄第 105 點） */
const TEAM_NAME = '臺北市22團崇善文教基金會童軍團';
/** 網站根目錄網址（分享到 LINE、FB 時的預覽圖要完整網址）；搬家時由 tools/move-site.js 一起換（附錄第 104、106 點） */
const SITE_URL = 'https://aihong-lab.github.io/22CUBSCOUT/';
/** 團集會的地點（附錄第 128 點）：寫進每一頁的說明、「加入我們」的家長常問與結構化資料，讓搜尋和 AI 對得上「北投」。
 *  地點有變時只改這裡，再 npm run build */
const PLACE = '北投樹屋';
const PLACE_NOTE = '北投樹屋（近捷運北投站）';
/**
 * 搜尋引擎驗證碼（附錄第 128 點）：團長在 Google Search Console／Bing Webmaster Tools 選「HTML 標記」驗證時，
 * 把 content="…" 引號裡那串填在這裡，npm run build 後首頁會多一行 meta。只能是英數字、底線、減號。空白＝不放。
 */
const SEARCH_VERIFY = { google: '', bing: '' };
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/** 共用樣式與程式的版本參數：檔案內容雜湊的前 8 碼。內容沒變就不變（建置結果固定）；改了 site.css／site.js 後
 *  每一頁的連結跟著換，訪客的瀏覽器才不會拿舊的快取檔配新的頁面。改完這兩個檔要重新 npm run build。 */
const ASSET_VER = {};
function assetVer(name) {
  if (!ASSET_VER[name]) ASSET_VER[name] = crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, '..', 'site', 'assets', name))).digest('hex').slice(0, 8);
  return ASSET_VER[name];
}

const OUT = path.join(__dirname, '..', 'site');

/** 五個分團的固定介紹（一般性的說明，不含任何人的資料）；slug 和系統網址一致（web/#cub 等）。
 *  年齡依中華民國童軍總會網站〈我國童軍運動的發展〉（附錄第 109 點） */
const UNITS = [
  { sec: '稚齡', name: '稚齡童軍', slug: 'beaver', ages: '5～8 歲', short: '用遊戲認識大自然，學著照顧自己。',
    prog: { card: '地球、星星、月亮、太陽四級；技能章依興趣挑戰。', ready: true, badge: '技能章', search: '例如：諾言、交通、種植', intro: '依序完成地球、星星、月亮、太陽四級，完成該級項目並經團長評定後頒授。技能章依興趣挑戰，分服務類、運動類、技巧類。', src: '內容依據中華民國童軍總會〈稚齡童軍活動進程〉與〈稚齡童軍技能章合格標準〉。' },
    long: '稚齡童軍是孩子進童軍的第一站。服務員帶孩子玩遊戲、聽故事、做手作、到戶外看看，學著照顧自己，也學著和別人相處。進程分為地球、星星、月亮、太陽四級。' },
  { sec: '小狼', name: '幼童軍', slug: 'cub', ages: '8～12 歲', short: '分小隊活動，一級一級學新本領。',
    prog: { card: '剛入團後依序是羚羊、狼、鹿、豹四級；技能章依興趣挑戰。', ready: true, badge: '技能章', search: '例如：結繩、國旗、游泳', intro: '從剛入團（黃領巾）開始，依序完成羚羊、狼、鹿、豹四級，完成該級項目並經評核後頒授。項目下方的「本團細項」可以展開看細節。技能章分服務類、健身類、技巧類。', src: '內容依據中華民國童軍總會〈幼童軍活動進程〉與〈幼童軍技能章合格標準〉；「本團細項」由本團自訂。' },
    long: '幼童軍分小隊活動。從剛入團開始，依序完成羚羊、狼、鹿、豹四級，也可以挑戰各種技能章。集會有遊戲、繩結、手作、戶外活動，也會出去服務。正式入團後，要參加團集會 4 次以上、完成「剛入團」各項，經團長評核才頒發黃領巾。' },
  { sec: '童軍', name: '童軍', slug: 'scout', ages: '11～15 歲', short: '露營、野炊、繩結，練習自己規劃與領導。',
    prog: { card: '初級、中級、高級、獅級、長城、國花；專科章依興趣挑戰。', badge: '專科章', search: '例如：露營、結繩、急救', intro: '依序完成初級、中級、高級、獅級、長城、國花：童軍從初級開始，行義童軍從高級接著往上（兩個分團共用同一套）。專科章依興趣挑戰。', src: '內容依據中華民國童軍總會〈童軍、行義童軍訓練進程〉與〈童軍、行義童軍專科章考驗標準〉。' },
    long: '童軍的活動由小隊自己分工、自己規劃。露營、野炊、繩結、看地圖、用指北針，都是基本功。進程和專科章，照自己的興趣和能力一個一個拿。' },
  { sec: '行義', name: '行義童軍', slug: 'venture', ages: '14～18 歲', short: '走更遠的路，開始服務別人。',
    prog: { card: '從高級接著往上：獅級、長城、國花；專科章依興趣挑戰。', badge: '專科章', search: '例如：露營、結繩、急救', intro: '行義童軍和童軍共用同一套進程：從高級接著往上，依序完成獅級、長城、國花。專科章依興趣挑戰。', src: '內容依據中華民國童軍總會〈童軍、行義童軍訓練進程〉與〈童軍、行義童軍專科章考驗標準〉。' },
    long: '行義童軍走更遠的路線、做更難的活動，也開始負責服務和帶學弟妹。規劃、溝通、解決問題，都在活動裡練。' },
  { sec: '羅浮', name: '羅浮童軍', slug: 'rover', ages: '17～26 歲', short: '以服務為主，團裡的活動常靠他們幫忙。',
    prog: { card: '見習羅浮、授銜羅浮、服務羅浮三個階段。', badge: '', search: '例如：服務、露營', intro: '依序為見習羅浮、授銜羅浮、服務羅浮。見習羅浮的「途徑1」「途徑2」完成其中一條；服務羅浮的「主題活動」任選一項。羅浮童軍沒有技能章。', src: '內容依據中華民國童軍總會〈羅浮童軍組織與進程〉。' },
    long: '羅浮童軍以服務為主：幫忙團務、參加社區服務，也繼續認識自己。22 團很多活動都靠羅浮幫忙。' },
];

/** 家長註冊教學的步驟（網頁版與 A4 列印版共用；附錄第 113 點）：t 標題、s 列印版一句話、p 網頁版說明、img 截圖 */
const REG_STEPS = [
  { t: '打開團部系統', s: '掃上方 QR Code 或打開網址，按「登入」→「第一次來？註冊新帳號」',
    p: '<p>用手機打開團部系統（官網右上角「登入」也會到這裡），在「登入」按鈕的正下方按「<b>第一次來？註冊新帳號</b>」。如果團長給了你「綁定碼」，改按下面的「我有綁定碼」，就不用等審核。</p>', img: [['1-login', '登入畫面的「第一次來？註冊新帳號」']] },
  { t: '選「家長」', s: '身分選「家長」（同時是服務員的選「服務員」）',
    p: '<p>身分選「<b>家長</b>」。同時是家長和服務員的，選「服務員」，下一步可以一起填孩子。</p>', img: [['2-identity', '選身分']] },
  { t: '填孩子與帳號', s: '填孩子全名、選分團，再設定你的稱呼、帳號（英文或數字）與密碼（至少 8 個字）',
    p: '<ul><li>孩子的<b>全名</b>，旁邊選孩子的分團；不清楚就選「不確定（由團長指定）」。兩個以上的孩子按「＋ 再加一位孩子」。</li><li>你的稱呼：孩子姓名＋稱呼，例如「王小明媽媽」。</li><li>帳號：4～20 個英文字母、數字或底線，例如 <b>xiaoming_mom</b>。</li><li>密碼：至少 8 個字，太常見的（例如 12345678）會被擋。</li><li>「記住我」只在自己的手機勾。</li></ul>', img: [['3-form', '填寫資料']] },
  { t: '看個資說明並送出', s: '閱讀個資說明，勾選同意，按「同意並送出申請」',
    p: '<p>閱讀個資說明，勾「我已閱讀並同意」，按「<b>同意並送出申請</b>」。按「不同意」不會建立帳號，也不會留下任何資料。</p>', img: [['4-consent', '個資說明']] },
  { t: '等審核（審核中）', s: '團長會在一週內審核，核准後登入就會看到孩子',
    p: '<p>送出後會看到「<b>申請已送出，謝謝您</b>」，下面的申請狀態是「審核中」。<b>團長會在一週內審核，核准後登入就會看到孩子</b>（系統會把你的帳號連到孩子，叫做「綁定」），不用再申請一次。想知道好了沒，按「看看審核好了沒」。超過一週還沒通過，請直接問團長。</p>', img: [['5-pending', '等待審核']] },
  { t: '看孩子的進度、請假', s: '首頁看這一級的進度；請假按首頁「下次集會」的「我要請假」；全部技能章的合格標準在官網「進程與技能章」',
    p: '<p>核准後登入，首頁最上面是孩子的卡片，正下方是「<b>下次集會</b>」。<b>不能來的話，按「我要請假」</b>，點名時服務員就會看到；計畫改變，在同一個地方按「取消請假」。更後面的集會要請假、或想看每一場的出席，按「看出席紀錄 ›」。下方分頁「<b>孩子的進度</b>」可以看每一級要做什麼；「章」（徽章）列出孩子已經開始做的章。<b>還沒開始的章，按「看全部技能章與合格標準 ›」到官網看</b>，官網的「進程與技能章」也看得到。</p>', img: [['6-home', '家長首頁'], ['7-progress', '孩子的章與「看全部技能章與合格標準」']] },
  { t: '報名活動', s: '首頁「活動報名」按「報名」，點孩子名字快速帶入後送出',
    p: '<p>首頁的「活動報名」列出可以報名的活動，按「<b>報名</b>」，上方「快速帶入」點孩子的名字就會填好姓名和身分別，一次可以幫全家報名。網站不收款，請照活動頁的「繳費方式」繳費。</p>', img: [['8-event', '活動報名表']] },
  // LINE 官方帳號暫停中（附錄第 122、125 點⑥）：不寫「連結 LINE」；恢復使用時再加回來
  { t: '我的', s: '「我的」可以新增孩子、改密碼、登出',
    p: '<p>「<b>我的</b>」可以新增孩子、修改稱呼與密碼、看個資說明、登出。</p>', img: [['9-mine', '我的']] },
];

/**
 * 孩子幾歲該去哪個分團（附錄第 114 點；內容已由團長確認，2026-12-10）。依 UNITS 的年齡；
 * 交界的年齡兩個分團都可以，依年級與孩子的狀況由團長建議。
 */
const AGE_GUIDE = [
  ['5～7 歲', '幼兒園中班～國小一年級', ['稚齡']],
  ['8 歲', '國小二、三年級', ['稚齡', '小狼']],
  ['9～10 歲', '國小三～五年級', ['小狼']],
  ['11～12 歲', '國小五年級～國中一年級', ['小狼', '童軍']],
  ['13 歲', '國中一、二年級', ['童軍']],
  ['14～15 歲', '國中二年級～高中一年級', ['童軍', '行義']],
  ['16 歲', '高中一、二年級', ['行義']],
  ['17～18 歲', '高中二年級～大學一年級', ['行義', '羅浮']],
  ['19～26 歲', '大學以上', ['羅浮']],
];

/** 白話小詞典（附錄第 114、115 點；內容已由團長確認，2026-12-10；官網不放個人姓名）：家長常聽到、但不一定懂的詞 */
const GLOSSARY = [
  ['團集會', '各分團固定的聚會，平常在樹屋舉行，內容有遊戲、技能練習、小隊活動。大活動（露營、健行）另外公告時間與地點。'],
  ['分團', '22 團依年齡分成稚齡童軍、幼童軍、童軍、行義童軍、羅浮童軍五個分團，各分團有自己的團長與服務員。'],
  ['小隊', '同一個分團裡再分成的小組，大約 6～8 人，一起活動、一起完成任務。'],
  ['小隊長', '由小隊裡年紀較大、有經驗的孩子擔任，帶領小隊、照顧學弟妹。'],
  ['服務員', '帶領團集會的大人（多半是志工家長或資深童軍），協助點名、教技能、簽核進度。'],
  ['團長', '各分團的負責人，安排集會、審核家長註冊、頒發各級與章。羅浮童軍的負責人叫「群長」。'],
  ['進程（闖關）', '孩子在童軍裡一級一級往上的學習內容，例如幼童軍的羚羊、狼、鹿、豹四級。團部系統裡稚齡、幼童軍叫「闖關」，其他分團叫「進程」。'],
  ['項目', '每一級要完成的一件件事情，例如「會打平結」。服務員確認孩子做到了，就會在系統裡打勾。'],
  ['技能章（專科章）', '依興趣自己選擇挑戰的章，例如游泳、急救、露營。稚齡童軍、幼童軍叫「技能章」，童軍、行義童軍叫「專科章」；羅浮童軍沒有這種章。'],
  ['頒章（晉級）', '完成一級或一個章的全部項目後，由團長在集會上頒發，系統會記下頒發日期。'],
  ['體驗', '還沒正式入團、先來參加幾次團集會，看看孩子喜不喜歡。'],
  ['團部系統', '22 團的網站系統（網址的 /web/），家長登入後可以看孩子的進度與出席、線上請假、報名活動。'],
  ['綁定', '把家長的帳號和孩子連在一起。家長註冊後由團長審核，審核通過就自動綁定，家長就看得到孩子的紀錄。團長也可以先給家長一組「綁定碼」，在登入頁按「我有綁定碼」輸入，就直接綁定，不用等審核。'],
  ['臨時碼', '忘記密碼時，團長產生的一組一次性代碼，用它設定新密碼。'],
  ['榮譽章', '鼓勵孩子的紅章、綠章、金章：出席、學校成績、特殊表現都可以得到紅章；集滿 5 枚紅章換 1 枚綠章，5 枚綠章換 1 枚金章。目前幼童軍先開始。'],
  ['升團', '孩子年齡到了，從一個分團升到下一個分團（例如幼童軍升童軍）。之前的紀錄會一起帶過去，家長的帳號不用重新註冊。'],
  ['行義童軍', '14 到 18 歲（大約國中二年級到高中）的分團，接在童軍之後，走更遠的路線，也開始帶學弟妹。進程和童軍共用同一套。'],
  ['羅浮童軍', '17 到 26 歲的分團，以服務為主，幫忙團務、參加社區服務。成年的羅浮可以用自己的帳號登入團部系統。'],
];

/**
 * 照片版位（附錄第 118 點）：圖檔放在 site/assets/photos/，檔名固定（副檔名 .webp、.jpg 或 .jpeg），放好後執行 npm run build。
 * 沒有這個檔案時整塊不產生；瀏覽器載入失敗時由 site.js 把整塊藏起來。每張最多 300KB（登入頁小橫幅 80KB）。
 * 提醒：照片裡看得到孩子正臉的，要先有家長同意；不要放有姓名牌的照片。
 */
const PHOTO_DIR = path.join(__dirname, '..', 'site', 'assets', 'photos');
const PHOTO_SLOTS = {
  'home-hero': { w: 1600, h: 900, alt: '22 團的孩子在戶外活動', max: 300 },
  ...Object.fromEntries(UNITS.map((u) => ['unit-' + u.slug, { w: 1200, h: 800, alt: u.name + '的活動照片', max: 300 }])),
  join: { w: 1200, h: 800, alt: '來體驗團集會的孩子與家長', max: 300 },
  'login-banner': { w: 800, h: 300, alt: '22 團的孩子在戶外活動', max: 80 }, // 系統登入頁用（web/index.html 的 LOGIN_PHOTO）
};
/** 這個版位實際放了哪個檔案（沒有就回 ''） */
function photoFile(key) { return ['.webp', '.jpg', '.jpeg'].map((e) => key + e).find((f) => fs.existsSync(path.join(PHOTO_DIR, f))) || ''; }
function photo(r, key) {
  const f = photoFile(key), s = PHOTO_SLOTS[key];
  return f ? `<figure class="photo" data-photo="${key}"><img src="${r}assets/photos/${f}" width="${s.w}" height="${s.h}" alt="${s.alt}" loading="${key === 'home-hero' ? 'eager' : 'lazy'}"></figure>` : '';
}
/** 照片太大時回錯誤訊息 */
function photoProblem() {
  return Object.keys(PHOTO_SLOTS).map((k) => { const f = photoFile(k); return f && fs.statSync(path.join(PHOTO_DIR, f)).size > PHOTO_SLOTS[k].max * 1024 ? `site/assets/photos/${f} 超過 ${PHOTO_SLOTS[k].max}KB，請縮小後再放` : ''; }).filter(Boolean).join('；');
}

/** 「歡迎新家長」小卡（附錄第 118 點；內容已由團長確認，2026-12-10；官網不放個人姓名） */
/** 中華民國童軍總會「進程標準」頁：童軍以上的進程與專科章以這裡為準（附錄第 120 點） */
const SCOUT_STD_URL = 'https://www.scout.org.tw/autopage/70/466';
/**
 * 家長註冊還沒開放時的提醒（附錄第 132 點）：後台的個資說明還有「【請填寫…】」時，團部系統不讓家長註冊。
 * 「加入我們」「家長註冊教學」的註冊按鈕下面先藏著這一句，site.js 讀到後台還沒填完才顯示；填好了自動不顯示，不用改程式。
 */
const SIGNUP_PREP = {
  join: '家長註冊還在準備中，暫時還不能註冊，可以先來體驗集會。開放後這段提醒就會拿掉。服務員可以先註冊。',
  register: '家長註冊還在準備中，暫時還不能註冊。教學可以先看，開放後這段提醒就會拿掉，再照著做就好。',
};

const WELCOME_CARDS = [
  ['孩子會做什麼', '每次團集會大約兩小時：唱歌、玩團康遊戲，學繩結、生火這類生活技能，也會到戶外健行、露營。孩子分成小隊，學著自己動手、互相幫忙。'],
  ['第一次來要準備什麼', '穿方便活動的衣服和運動鞋，帶水壺就可以。制服等決定入團後再準備。家長可以留下來一起看。'],
];

/**
 * 「加入我們」的家長常問（附錄第 128 點）：用家長會問的原句寫，搜尋和 AI 摘要比較會直接引用。
 * 內容都取自官網已經寫好的說明（年齡、地點、團集會、體驗、加入步驟）；收費和集會頻率等團長提供再加。
 * 同一份也放進結構化資料 FAQPage，所以答案只用純文字。
 */
const JOIN_FAQ = [
  ['孩子幾歲可以參加童軍？', `5 到 26 歲都可以。依年齡分成${UNITS.map((u) => `${u.name}（${u.ages}）`).join('、')}五個分團；年齡交界的孩子兩個分團都可以選。`],
  ['團集會在哪裡？', `平常在${PLACE_NOTE}。露營、健行等大活動另外公告時間與地點。`],
  ['團集會一次多久？日期在哪裡看？', '每次大約兩小時。各分團的日期排在「行事曆」頁。'],
  ['可以先體驗再決定嗎？', '可以。先帶孩子來參加一兩次團集會，看看孩子喜不喜歡，再決定要不要入團。'],
  ['家長可以一起來嗎？', '可以，家長可以留下來一起看。第一次來穿方便活動的衣服和運動鞋，帶水壺就可以。'],
  ['要怎麼報名入團？', '先來體驗，決定入團後在團部系統註冊帳號，填孩子的姓名與分團，等團長審核。審核通過後就能在網站上看進度、請假、報名活動。'],
];

/** 結構化資料（JSON-LD，附錄第 128 點）：給搜尋引擎與 AI 看的團名、地點、問答。< 換成 \u003c，內容不會提早結束 script */
const ldJson = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
/** 首頁的團體資料：別名取自「關於我們」與 FB 粉絲專頁的名稱；FB 網址由發佈時的 tools/site-prerender.js 從後台補上（sameAs） */
function orgLd() {
  return { '@context': 'https://schema.org', '@type': 'Organization', name: TEAM_NAME,
    alternateName: ['崇善童軍北市22團', '崇善童軍團', '童子軍臺北市第二十二團'],
    url: SITE_URL, logo: SITE_URL + 'web/icons/icon-512.png', image: SITE_URL + 'assets/og-image.png', foundingDate: '1964',
    description: `臺北市的童軍團，團集會平常在${PLACE_NOTE}。依年齡分成稚齡童軍、幼童軍、童軍、行義童軍、羅浮童軍五個分團，收 5 到 26 歲。`,
    location: { '@type': 'Place', name: PLACE, address: { '@type': 'PostalAddress', addressLocality: '北投區', addressRegion: '臺北市', addressCountry: 'TW' } } };
}
/** 「加入我們」的問答（和畫面上的家長常問同一份） */
function faqLd() {
  return { '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: JOIN_FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) };
}

/**
 * 短說明照句子斷行（附錄第 130 點）：中文沒有空格，瀏覽器會在任何一個字後面換行，卡片窄的時候「繩結」「四級」會被拆成兩行。
 * 把逗號、分號、冒號、～ 後面切開，每一句包成不拆開的一塊（.ph 是 inline-block）：放得下就同一行，放不下整句換到下一行；
 * 一句比一行還長時，句子裡面照舊自己換行。只有一句的不包。文字本身不變。
 */
const ph = (t) => { const parts = String(t).split(/(?<=[，；：～])/); return parts.length > 1 ? parts.map((x) => `<span class="ph">${x}</span>`).join('') : t; };
/**
 * 分團卡、進程卡的短說明切得更細（電腦版一排五張，卡片裡一行只放得下 7～8 個字）：頓號後面也切，再照 PH_CUT 在這些詞前面切，
 * 每一塊最多 7 個字（tests/polish1222.test.js 會數），整塊放得下就不會從詞中間拆開。改卡片文字時，超過 7 個字的那一句要在 PH_CUT 加切點。
 */
const PH_CUT = ['認識大自然', '學新本領', '規劃與領導', '團裡的活動', '常靠他們', '依序是', '羚羊', '依興趣挑戰', '接著往上', '三個階段'];
const phCard = (t) => String(t).split(new RegExp('(?<=[，；：～、])|(?=' + PH_CUT.join('|') + ')')).filter(Boolean).map((x) => `<span class="ph">${x}</span>`).join('');

/** 載入中的骨架佔位（灰色條狀；「載入中…」留給報讀軟體，fail() 仍認得；讀不到時 site.js 換成錯誤＋重試按鈕） */
const SKEL = '<div class="skel" role="status"><span class="vh">載入中…</span><i></i><i></i><i></i></div>';

/** 每一頁：id（和後端 OFFICIAL_PAGES 一致，home 一定開）、路徑、標題、描述、內容 */
function pages() {
  // ages＝false：「加入我們」頁下面有年齡對照表，卡片不再重複寫年齡（2026-12-21 設計審查）
  const unitCards = (root, ages = true) => `<div class="units">${UNITS.map((u) => `<a class="unit u-${u.slug}" data-unit="${u.sec}" href="${root}units/${u.slug}/"><b>${u.name}</b>${ages ? `<small>${u.ages}</small>` : ''}<p>${phCard(u.short)}</p></a>`).join('')}</div>`;
  const list = [
    { id: 'home', dir: '', title: TEAM_NAME, desc: TEAM_NAME + '：團集會平常在臺北市北投區的' + PLACE_NOTE + '。稚齡童軍、幼童軍、童軍、行義童軍、羅浮童軍五個分團，收 5 到 26 歲。行事曆、公告、活動報名和加入方式都在這裡。',
      ld: [orgLd()],
      // 首頁載入時版面不跳（附錄第 130 點）：公告、活動報名兩張卡一開始藏著（hidden data-empty），site.js 讀到有內容才打開；
      // 行事曆一開始佔滿一列（.solo），還沒畫出來時由 site.css 先留高度
      body: (r) => `<section class="hero" data-block="hero"><div class="wrap"><h1 id="tagline">在戶外，學會自己動手</h1>
<p id="heroSub">孩子可以先來玩幾次，喜歡再決定入團。</p>
<div class="cta"><a class="btn p" data-p="join" href="${r}join/">加入我們</a><a class="hero-link" data-p="about" href="${r}about/">關於我們</a></div></div><div class="mtn" aria-hidden="true"></div></section>
${photo(r, 'home-hero')}
<div class="wrap stack">
<div class="two solo" id="homeTwo">
<section class="card" data-block="calendar" data-p="calendar"><h2>近期行事曆</h2><div id="homeCal" class="dyn">${SKEL}</div><div id="calDay" class="mcal-day" aria-live="polite" hidden></div><a class="more" href="${r}calendar/">完整行事曆</a></section>
<section class="card" data-block="news" data-p="news" hidden data-empty="1"><h2>最新公告</h2><div id="homeNews" class="dyn">${SKEL}</div><a class="more" href="${r}news/">所有公告</a></section>
</div>
<section class="card" data-block="events" data-p="events" hidden data-empty="1"><h2>活動報名</h2><div id="homeEvents" class="dyn">${SKEL}</div><a class="more" href="${r}events/">所有活動</a></section>
<section class="join" data-block="join" data-p="join"><div><h2>想讓孩子加入？</h2><p>歡迎先來體驗一次集會，再決定要不要入團。</p></div><a class="btn" href="${r}join/">看加入方式</a></section>
<section data-block="links"><div class="links">
<a class="card" data-p="gallery" href="${r}gallery/">活動花絮<small>每次活動的相簿</small></a><a class="card locked" data-p="downloads" href="${r}web/#downloads">下載專區<small>登入後使用</small></a><a class="card" id="fbLink" href="${r}about/" hidden>FB 粉絲專頁</a>
</div></section>
</div>` },
    // 關於我們（附錄第 117 點）：22 團的介紹；分團介紹只放在「加入我們」
    { id: 'about', dir: 'about', title: '關於我們', desc: '認識' + TEAM_NAME + '：團的由來、特色，以及在' + PLACE + '的團集會。',
      body: (r) => `<div class="wrap stack"><h1>關於我們</h1><section class="card"><div id="aboutText" class="text dyn">${SKEL}</div></section>
<section class="card" id="activityCard" hidden><h2>集會時間與地點</h2><div id="activityText" class="text"></div></section>
<section class="join" data-p="join"><div><h2>想讓孩子加入？</h2><p>五個分團的介紹、年齡與加入方式都在「加入我們」。</p></div><a class="btn" href="${r}join/">看加入我們</a></section></div>` },
    { id: 'join', dir: 'join', title: '加入我們', desc: '如何加入' + TEAM_NAME + '：5 到 26 歲分成五個分團，團集會在' + PLACE_NOTE + '。各分團招收對象、體驗流程、線上申請與家長常問。',
      ld: [faqLd()],
      body: (r) => `<div class="wrap stack"><section class="card"><h1>加入我們</h1>
<p>${TEAM_NAME}依年齡分成五個分團，歡迎先來體驗，再決定要不要入團。</p></section>
${photo(r, 'join')}
<section id="units"><h2>五個分團</h2><p id="subtitle" class="lead">5 歲到 26 歲，分成五個分團。</p>${unitCards(r, false)}<p class="more"><a href="${r}units/">五個分團的介紹</a></p></section>
<section id="welcome"><h2>第一次來體驗</h2><div class="three">
${WELCOME_CARDS.map(([t, d]) => `<div class="card wcard"><h3>${t}</h3><p>${d}</p></div>`).join('\n')}
</div></section>
<section class="card" id="ageGuide"><h2>孩子幾歲，該去哪個分團？</h2>
<table class="tbl"><thead><tr><th>年齡</th><th>大約年級</th><th>分團</th></tr></thead><tbody>${AGE_GUIDE.map(([a, g, secs]) => `<tr><td>${a}</td><td>${ph(g)}</td><td>${secs.map((x) => UNITS.find((u) => u.sec === x)).map((u, i) => `<span class="agel">${i ? '<span>或</span>' : ''}<a class="tl" href="${r}units/${u.slug}/">${u.name}</a></span>`).join('')}</td></tr>`).join('')}</tbody></table>
<div class="note"><p>年齡交界（8 歲、11～12 歲、14～15 歲、17～18 歲）兩個分團都可以。怎麼選：</p>
<ul><li><b>先看年級</b>：同年級的同學大多在哪個分團，就先去那個分團，比較容易交到朋友。</li><li><b>再看孩子</b>：喜歡跟著大哥哥大姊姊挑戰的，可以選大一點的分團；第一次離開爸媽參加團體活動的，可以先從小一點的分團開始。</li><li><b>兄弟姊妹</b>：不一定要同一個分團，各自照年級選就好。</li><li><b>還是不確定</b>：先來體驗時問團長；註冊時分團選「不確定（由團長指定）」就好。</li></ul></div></section>
<section class="card"><h2>加入的步驟</h2><ol class="steps">
<li><b>先聊聊</b>：<span id="joinHow">團集會時直接找團長（集會時間在「行事曆」頁）</span>，告訴我們孩子幾歲、讀幾年級，我們幫你找適合的分團。</li>
<li><b>來體驗</b>：先來參加一兩次集會，看看孩子喜不喜歡，再決定要不要入團。</li>
<li><b>線上申請</b>：在網站註冊帳號、填孩子的姓名與分團，等團長審核。</li>
<li><b>正式入團</b>：審核通過後，就能在網站上看進度、請假、報名活動。</li></ol>
<p class="cta"><a class="btn p" id="joinSignup" href="${r}web/#signup">註冊新帳號</a><a class="btn s" id="joinLogin" href="${r}web/#login">登入</a></p>
<p class="note" id="signupPrep" hidden>${SIGNUP_PREP.join}</p>
<p class="textlinks"><a class="tl" href="${r}join/register/">家長註冊教學（圖解）</a><a class="tl" href="${r}join/glossary/">白話小詞典</a></p></section>
<section class="card" id="joinFaq"><h2>家長常問</h2><dl class="faq">${JOIN_FAQ.map(([q, a]) => `<dt>${q}</dt><dd>${a}</dd>`).join('')}</dl></section>
<section class="card" id="joinMore" hidden><h2>說明與常見問題</h2><div id="joinText" class="text"></div></section>
<section class="card" id="infoCard" hidden><h2>聯絡與集會資訊</h2><dl class="faq" id="infoList"></dl><div id="infoFb"></div></section></div>` },
    // 家長註冊教學（附錄第 113 點）：截圖由 tools/register-shots.js 用虛構資料產生；id 不在官網設定的頁面開關裡，所以一定看得到
    { id: 'register', dir: 'join/register', title: '家長註冊教學', desc: TEAM_NAME + '團部系統的家長註冊教學：註冊、等待審核、綁定孩子、看進度、報名活動。',
      body: (r) => `<div class="wrap stack"><section class="card"><h1>家長註冊教學</h1>
<p>孩子已經在 22 團（或正在體驗）的家長，請用手機註冊團部系統。註冊後可以看孩子的進度與出席、線上請假、報名活動。全程約 3 分鐘，不用下載 App。</p>
<p class="note">請準備：孩子的<b>全名</b>（要和團裡登記的一樣）、孩子在哪個分團，以及一組你記得住的帳號和密碼。</p>
<p class="cta"><a class="btn p" href="${r}web/#signup">開始註冊</a><a class="btn s" href="${r}join/register/print/">列印版（A4，有 QR Code）</a></p>
<p class="note" id="signupPrep" hidden>${SIGNUP_PREP.register}</p></section>
<section class="card" id="newFamily"><h2>還沒入團的家長</h2>
<p>孩子還沒加入 22 團的話，請<b>先帶孩子來體驗幾次團集會</b>，和團長聊過、決定入團後，再照下面的步驟註冊。體驗的時間在「行事曆」頁，團集會時直接找團長。</p>
<div id="regContact" class="text" hidden></div>
<p class="cta"><a class="btn s" href="${r}join/">看加入我們</a></p>
<p class="note">這份教學（含 A4 列印版）同時給已經在團和剛要加入的家長看，步驟都一樣。</p></section>
${REG_STEPS.map((st, i) => `<section class="card regstep"><h2>${i + 1}. ${st.t}</h2>${st.p}${(st.img || []).map(([f, alt]) => `<figure class="shot"><img src="img/${f}.jpg" width="390" height="${f === '3-form' ? 1080 : 760}" alt="${alt}" loading="lazy"><figcaption>${alt}（畫面中的姓名、帳號都是範例）</figcaption></figure>`).join('')}</section>`).join('\n')}
<section class="card"><h2>常見問題</h2><dl class="faq">
<dt>忘記密碼怎麼辦？</dt><dd>請聯絡團長。團長會給你一組「臨時碼」，到登入畫面按「忘記密碼？」輸入帳號、臨時碼和新密碼。</dd>
<dt>爸爸、媽媽都要註冊嗎？</dt><dd>可以各自註冊同一個孩子，團長審核時會把你們連到同一位孩子。也可以只有一位註冊。</dd>
<dt>有兩個孩子在不同分團？</dt><dd>註冊時按「＋ 再加一位孩子」，每位孩子各選分團，一次申請就好。已經註冊的，到「我的 → 新增孩子」。</dd>
<dt>從 LINE 點開網站，登入後又被登出？</dt><dd>LINE 裡的瀏覽器有時不會記住登入。按右上角「⋯」→「用預設瀏覽器開啟」，用 Safari 或 Chrome 登入並勾「記住我」（只在自己的手機勾）。</dd>
<dt>想變成手機桌面上的圖示？</dt><dd>iPhone 用 Safari 打開系統，按下方「分享」→「加入主畫面」；Android 用 Chrome 打開，右上角「⋮」→「安裝應用程式」或「加到主畫面」。</dd>
<dt>網站會收集哪些資料？</dt><dd>你的帳號和稱呼，以及孩子的姓名、分團、小隊、入團日期、進程、出席和請假紀錄。報名活動時，會記下你在報名表填的姓名、身分別和回答。不收孩子的生日、身分證字號、電話、地址。註冊時會先請你看完整的「個資說明」。</dd>
</dl><p><a class="btn s" href="${r}join/">回加入我們</a></p></section></div>` },
    { id: 'register', dir: 'join/register/print', title: '家長註冊教學（列印版）', desc: TEAM_NAME + '團部系統家長註冊教學的 A4 列印版。',
      body: (r) => `<div class="wrap printsheet"><p class="noprint cta"><button class="btn p" type="button" data-print>列印這一頁</button><a class="btn s" href="${r}join/register/">回圖解教學</a></p>
<article class="a4"><header><p class="team">${TEAM_NAME}</p><h1>家長註冊教學</h1><p>用手機註冊團部系統，就可以看孩子的進度與出席、線上請假、報名活動。</p></header>
<div class="a4grid"><figure class="qr"><img src="${r}assets/qr-web.svg" width="240" height="240" alt="團部系統網址的 QR Code"><figcaption>用手機相機掃描</figcaption></figure>
<div><p class="url">${SITE_URL}web/</p><p>請準備：孩子的<b>全名</b>、孩子的分團、一組帳號和密碼。</p><p>不用下載 App；建議用 Safari（iPhone）或 Chrome（Android）打開。</p></div></div>
<ol class="a4steps">${REG_STEPS.map((st) => `<li><b>${st.t}</b>：${st.s}</li>`).join('')}</ol>
<p class="a4note">還沒入團的家長：請先帶孩子來體驗團集會，決定入團後再註冊。已經在團的家長，現在就可以註冊。</p>
<p class="a4note"><b>團長會在一週內審核，核准後登入就會看到孩子。</b></p>
<div class="ask"><p id="printAsk">有問題請找（請手寫聯絡方式）：</p><div id="printContact" class="text" hidden></div></div>
<p class="small">忘記密碼請聯絡團長拿「臨時碼」。圖解版：${SITE_URL}join/register/</p></article></div>` },
    // 白話小詞典（附錄第 114 點）：id 不在官網設定的頁面開關裡，所以一定看得到
    { id: 'glossary', dir: 'join/glossary', title: '白話小詞典', desc: TEAM_NAME + '家長常聽到的童軍用語：團集會、小隊、進程（闖關）、技能章、綁定、服務員等。',
      body: (r) => `<div class="wrap stack"><section class="card"><h1>白話小詞典</h1>
<p>剛加入的家長常聽到這些詞，這裡用白話解釋。還有不懂的，團集會時直接問服務員。</p>
<label class="search"><span>搜尋</span><input type="search" id="glossQ" placeholder="例如：綁定、進程" autocomplete="off"></label>
<p class="muted" id="glossNone" hidden>沒有找到相關的詞</p>
<dl class="faq" id="glossary">${GLOSSARY.map(([t, d]) => `<dt>${t}</dt><dd>${d}</dd>`).join('')}</dl>
<p class="cta"><a class="btn s" href="${r}join/">回加入我們</a><a class="btn s" href="${r}join/register/">家長註冊教學（圖解）</a></p></section></div>` },
    // 五個分團（附錄第 117 點）：分團只出現在「加入我們」底下，導覽列亮「加入我們」
    { id: 'units', dir: 'units', title: '五個分團', desc: TEAM_NAME + '的稚齡童軍、幼童軍、童軍、行義童軍、羅浮童軍五個分團：年齡與特色。團集會在' + PLACE_NOTE + '。',
      body: (r) => `<div class="wrap stack">${crumb(r, [])}<h1>五個分團</h1><p>從 5 歲到 26 歲，依年齡分成五個分團。點分團看介紹、近期集會與公告。</p>
${unitCards(r)}${backJoin(r)}</div>` },
    ...UNITS.map((u) => ({ id: 'units', unit: u.sec, dir: 'units/' + u.slug, title: u.name, desc: `${TEAM_NAME}的${u.name}（${u.ages}）：${u.short}團集會在${PLACE_NOTE}。`,
      body: (r) => `<div class="wrap stack">${crumb(r, [['units/', '五個分團']])}<section class="card u-${u.slug} unit-head"><h1>${u.name}</h1><p class="ages">${u.ages}</p><p>${u.long}</p>
<p class="cta"><a class="btn p" data-p="join" href="${r}join/">加入我們</a><a class="btn s" id="unitProg" data-p="progress" href="${r}progress/${u.slug}/${u.prog.badge ? '#badges' : ''}">看這個分團的${u.prog.badge || '進程'}</a></p></section>
${photo(r, 'unit-' + u.slug)}
<div class="two"><section class="card" data-p="calendar"><h2>近期集會與活動</h2><div id="unitCal" class="dyn">${SKEL}</div><a class="more" href="${r}calendar/">完整行事曆</a></section>
<section class="card" data-p="news"><h2>公告</h2><div id="unitNews" class="dyn">${SKEL}</div><a class="more" href="${r}news/">所有公告</a></section></div>${backJoin(r)}</div>` })),
    { id: 'calendar', dir: 'calendar', title: '行事曆', desc: TEAM_NAME + '的集會與活動行事曆。',
      body: () => `<div class="wrap stack"><section class="card"><h1>行事曆</h1><div class="chips" id="calFilter"></div><div id="calMonth" class="dyn">${SKEL}</div><div id="calDay" class="mcal-day" aria-live="polite" hidden></div><div id="calTbd" hidden></div>
<details class="sub" id="calAll"><summary>用清單看全部</summary><div id="calList" class="dyn"></div></details></section></div>` },
    { id: 'news', dir: 'news', title: '公佈欄', desc: TEAM_NAME + '的公告。',
      body: () => `<div class="wrap stack"><section class="card"><h1>公佈欄</h1><div class="chips" id="newsFilter"></div><div id="newsList" class="dyn">${SKEL}</div></section></div>` },
    // 網誌（附錄第 123 點）：列表和單篇（?id=）都由 site.js 向公開 API 讀；只給團員家長看的文章到系統登入後看
    { id: 'blog', dir: 'blog', title: '網誌', desc: TEAM_NAME + '團長寫給家長的文章：招募家長服務員與服務員、讀書會筆記、團務說明。',
      body: (r) => `<div class="wrap stack"><section class="card" id="blogBox"><h1>網誌</h1><p class="muted">團長想跟家長說的事，還有招募夥伴、讀書會筆記，都寫在這裡。</p><div class="chips" id="blogFilter"></div><div id="blogList" class="dyn">${SKEL}</div>
<p class="muted" id="blogMember" hidden>有些文章只給 22 團的團員與家長看，<a href="${r}web/#blog">登入團部系統</a>後在「網誌」查看。</p></section><article class="card" id="blogPost" hidden>${SKEL}</article></div>` },
    { id: 'events', dir: 'events', title: '活動報名', desc: TEAM_NAME + '開放報名的活動。',
      body: () => `<div class="wrap stack"><section class="card"><h1>活動報名</h1><p class="muted">報名前請先登入團部系統；按「登入來報名」會進到登入畫面，登入後直接打開報名表。第一次來？先註冊一個帳號，大約 3 分鐘。</p><div id="eventList" class="dyn">${SKEL}</div></section></div>` },
    { id: 'progress', dir: 'progress', title: '進程與技能章', desc: TEAM_NAME + '各分團的進程與技能章（專科章）：每一級的項目與每個章的合格標準。',
      body: (r) => `<div class="wrap stack"><section class="card"><h1>進程與技能章</h1><p>先選分團，再看「進程」或「技能章」。內容依據中華民國童軍總會公布的標準。</p>
<p class="muted">點卡片看各級項目。</p>
<div class="units pickunit">${UNITS.map((u) => `<a class="unit u-${u.slug}" data-unit="${u.sec}" href="${r}progress/${u.slug}/"><b>${u.name}</b><small>${u.ages}</small><p>${phCard(u.prog.card)}</p><span class="go">看${u.name}的進程</span></a>`).join('')}</div>
<p class="muted">家長登入<a href="${r}web/#login">團部系統</a>後，可以看自己孩子的進度。</p></section></div>` },
    // 各分團的進程與章（附錄第 108、117 點）：內容由 site.js 向公開 API catalog 讀（團長改項目後最多 5 分鐘就更新）；行義和童軍是同一套。
    // 童軍、行義、羅浮直接顯示童軍總會公布的內容（附錄第 120 點）；ready 沒設的分團只有在系統還沒有資料時顯示「內容準備中」
    ...UNITS.map((u) => ({ id: 'progress', unit: u.sec, dir: 'progress/' + u.slug, title: `${u.name}的進程${u.prog.badge ? '與' + u.prog.badge : ''}`,
      desc: `${TEAM_NAME}${u.name}的各級進程項目${u.prog.badge ? '與' + u.prog.badge : ''}：${u.prog.intro}`,
      body: (r) => `<div class="wrap stack"><section class="card u-${u.slug} unit-head"><h1>${u.name}的進程${u.prog.badge ? '與' + u.prog.badge : ''}</h1><p class="ages">${u.ages}</p><p>${u.prog.intro}</p>
<nav class="chips unitnav" aria-label="其他分團">${UNITS.map((x) => `<a data-unit="${x.sec}" href="${r}progress/${x.slug}/"${x === u ? ' aria-current="page"' : ''}>${x.name}</a>`).join('')}</nav></section>
<section class="card" id="catalog" data-sec="${u.sec}" data-pg="${u.sec === '行義' ? '童軍' : u.sec}" data-badge="${u.prog.badge}"${u.prog.ready ? '' : ' data-wip="1"'}>
<div class="chips cattabs" id="catTabs"><a href="#progress" data-v="progress">進程</a>${u.prog.badge ? `<a href="#badges" data-v="badges">${u.prog.badge}</a>` : ''}</div>
<label class="search"><span>搜尋</span><input type="search" id="catQ" placeholder="${u.prog.search}" autocomplete="off"></label>
<div class="chips" id="catGroups" hidden></div>
<p class="note" id="catVerify" hidden>以下是中華民國童軍總會公布的內容。</p>
<div id="catBody" class="dyn">${SKEL}</div></section>
${u.prog.ready ? '' : `<section class="card" id="catWip" hidden><h2>內容準備中</h2><p>${u.name}的進程${u.prog.badge ? '與' + u.prog.badge : ''}會依中華民國童軍總會公布的內容放在這裡，目前還在準備。</p><p class="cta"><a class="btn p" href="${SCOUT_STD_URL}" rel="noopener">先到童軍總會看進程標準</a></p><p class="muted">會開啟童軍總會的網站。</p></section>`}
<p class="muted">${u.prog.src}家長登入<a href="${r}web/#login">團部系統</a>後，可以看自己孩子的進度。</p></div>` })),
    { id: 'gallery', dir: 'gallery', title: '活動花絮', desc: TEAM_NAME + '的活動花絮，照片請到 FB 粉絲專頁觀看。',
      body: () => `<div class="wrap stack"><section class="card"><h1>活動花絮</h1><p class="muted">照片都放在 22 團的 FB 粉絲專頁，這個網站不放照片。每一則花絮按「看相簿」就會打開那一本相簿。</p><div id="galleryList" class="dyn">${SKEL}</div></section></div>` },
    { id: 'downloads', dir: 'downloads', title: '下載專區', desc: TEAM_NAME + '的表單與文件下載（團員與家長登入後使用）。',
      body: (r) => `<div class="wrap stack"><section class="card" id="dlLogin"><h1>下載專區</h1><p>下載專區的表單與文件只給 22 團的團員與家長（含團長、服務員）使用，請先登入團部系統。</p>
<p class="cta"><a class="btn p" href="${r}web/#downloads">登入後查看</a></p><p class="muted">還沒有帳號：登入畫面按「註冊新帳號」送出申請，團長審核通過後就能使用。</p></section></div>` },
    // 找不到網頁（2026-12-21 設計審查）：GitHub Pages 遇到不存在的網址會顯示網站根目錄的 404.html。
    // 網址可能在任何一層，所以連結一律用 SITE_URL 開頭的完整網址（root）；id 不在官網設定的頁面開關裡，一定看得到
    { id: 'notfound', dir: '', file: '404.html', root: SITE_URL, noindex: true, title: '找不到這一頁', desc: TEAM_NAME + '：找不到這一頁。',
      body: (r) => `<div class="wrap stack"><section class="card" id="notFound"><h1>找不到這一頁</h1><p>網址可能打錯了，或這一頁已經搬家。從首頁或「加入我們」再找一次。</p>
<p class="cta"><a class="btn p" href="${r}">回首頁</a><a class="btn s" href="${r}join/">看加入我們</a></p></section></div>` },
  ];
  return list;
}

const NAV = [['about', '關於我們', 'about/'], ['join', '加入我們', 'join/'], ['calendar', '行事曆', 'calendar/'], ['news', '公佈欄', 'news/'], ['blog', '網誌', 'blog/'],
  ['events', '活動報名', 'events/'], ['progress', '進程與技能章', 'progress/'], ['gallery', '活動花絮', 'gallery/'], ['downloads', '下載專區', 'downloads/']];
/** 導覽列亮哪一個：分團頁、註冊教學、小詞典都在「加入我們」底下（附錄第 117 點） */
const NAV_OF = { units: 'join', register: 'join', glossary: 'join' };
/** 麵包屑：加入我們 › … */
const crumb = (r, list) => `<nav class="crumb" aria-label="目前位置"><a href="${r}join/">加入我們</a>${list.map(([h, t]) => ` › <a href="${r}${h}">${t}</a>`).join('')}</nav>`;
const backJoin = (r) => `<p class="backjoin"><a class="btn s" href="${r}join/">回加入我們</a></p>`;

const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src https://script.google.com https://script.googleusercontent.com; base-uri 'none'; form-action 'none'; object-src 'none'";

function render(p) {
  const depth = p.dir ? p.dir.split('/').length : 0;
  const r = p.root || '../'.repeat(depth);
  const title = p.id === 'home' ? p.title : `${p.title}｜${TEAM_NAME}`;
  return `<!doctype html>
<html lang="zh-Hant" data-theme="A">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<!-- 這個檔案由 tools/site-build.js 產生，不要直接改 -->
<title>${title}</title>
<meta name="description" content="${p.desc}">${p.noindex ? '\n<meta name="robots" content="noindex">' : ''}
<link rel="icon" type="image/png" sizes="192x192" href="${r}web/icons/icon-192.png">
<link rel="apple-touch-icon" href="${r}web/icons/apple-touch-icon.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${TEAM_NAME}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${p.desc}">
<meta property="og:url" content="${SITE_URL}${p.dir ? p.dir + '/' : ''}">
<meta property="og:image" content="${SITE_URL}assets/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
${p.id === 'home' ? verifyMeta() : ''}${(p.ld || []).map((o) => `<script type="application/ld+json" id="${o['@type'] === 'Organization' ? 'ldOrg' : 'ldFaq'}">${ldJson(o)}</script>\n`).join('')}${p.redirect ? `<meta http-equiv="refresh" content="0; url=${r}${p.redirect}">\n` : ''}<link rel="stylesheet" href="${r}assets/site.css?v=${assetVer('site.css')}">
<script src="${r}assets/site-text.js?v=${assetVer('site-text.js')}"></script>
<script src="${r}assets/site.js?v=${assetVer('site.js')}"></script>
</head>
<body data-page="${p.id}" data-root="${r}"${p.unit ? ` data-unit="${p.unit}"` : ''}>
<a class="skip" href="#main">跳到主要內容</a>
<header class="top"><div class="bar">
<a class="brand" href="${r}"><b>22</b><span><i>臺北市<wbr>22團</i><i>崇善文教基金會童軍團</i></span></a>
<button class="menu" type="button" aria-expanded="false" aria-controls="nav">選單</button>
<nav id="nav">${NAV.map(([id, t, href]) => `<a data-p="${id}" href="${r}${href}"${id === (NAV_OF[p.id] || p.id) ? ` aria-current="${id === p.id && !p.unit ? 'page' : 'true'}"` : ''}>${t}</a>`).join('')}</nav>
<a class="login" id="loginBtn" href="${r}web/#login" aria-label="登入，將前往家長系統">登入</a>
</div></header>
<main id="main" tabindex="-1">
<div id="closed" class="wrap" hidden><section class="card"><h1>這個頁面目前沒有開放</h1><p><a href="${r}">回首頁</a></p></section></div>
<div id="content">
${p.body(r)}
</div>
</main>
<footer><div class="wrap"><p><b>${TEAM_NAME}</b></p><p id="footerText" hidden>集會地點與聯絡方式請見「加入我們」。</p><p id="footInfo" hidden></p><p><a href="${r}web/">團部系統（家長、服務員登入）</a></p><p>想像 App 一樣用手機打開：先到<a href="${r}web/#login">團部系統的登入畫面</a>，畫面下方有「把網站放到手機主畫面」的說明。</p></div></footer>
</body>
</html>
`;
}

/** 搜尋引擎驗證碼的 meta（只放在首頁；格式不對就不放，避免把奇怪的字寫進網頁） */
function verifyMeta() {
  const ok = (v) => /^[A-Za-z0-9_-]{8,100}$/.test(v || '');
  return (ok(SEARCH_VERIFY.google) ? `<meta name="google-site-verification" content="${SEARCH_VERIFY.google}">\n` : '')
    + (ok(SEARCH_VERIFY.bing) ? `<meta name="msvalidate.01" content="${SEARCH_VERIFY.bing}">\n` : '');
}

/**
 * sitemap.xml（附錄第 128 點）：給 Google、Bing 的網頁清單，在 Search Console 提交這個網址。
 * 不收錄的頁（noindex）、列印版、要登入才能用的下載專區不放。GitHub 專案網站沒辦法放 robots.txt（只能在網域根目錄），所以靠手動提交。
 */
const SITEMAP_SKIP = ['join/register/print', 'downloads'];
function sitemap(list) {
  const urls = list.filter((p) => !p.noindex && !p.file && SITEMAP_SKIP.indexOf(p.dir) < 0).map((p) => SITE_URL + (p.dir ? p.dir + '/' : ''));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${u}</loc></url>`).join('\n')}\n</urlset>\n`;
}

/** 網站根目錄的 favicon.ico（舊瀏覽器、LINE 會直接要這個檔）：把 192 像素的 App 圖示包成 ICO（內含 PNG） */
function faviconIco() {
  const png = fs.readFileSync(path.join(__dirname, '..', 'web', 'icons', 'icon-192.png'));
  const head = Buffer.alloc(22);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4); // ICO、1 張圖
  head.writeUInt8(192, 6); head.writeUInt8(192, 7); head.writeUInt8(0, 8); head.writeUInt8(0, 9);
  head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12); head.writeUInt32LE(png.length, 14); head.writeUInt32LE(22, 18);
  return Buffer.concat([head, png]);
}

/** 註冊教學 A4 上的 QR Code 要是目前的系統網址（換網址後要執行 node tools/qr-web.js 重新產生；附錄第 113 點） */
function qrProblem() {
  const f = path.join(OUT, 'assets', 'qr-web.svg');
  if (!fs.existsSync(f)) return '找不到 site/assets/qr-web.svg';
  const m = /<desc>([^<]*)<\/desc>/.exec(fs.readFileSync(f, 'utf8'));
  return m && m[1] === SITE_URL + 'web/' ? '' : 'QR Code 的網址和 SITE_URL 不一致，請執行 npm i --no-save qrcode && node tools/qr-web.js';
}

function build(check) {
  const qp = qrProblem() || photoProblem();
  if (qp) { console.error(qp); process.exit(1); }
  const want = pages().map((p) => [path.join(OUT, p.dir, p.file || 'index.html'), render(p)]);
  want.push([path.join(OUT, 'favicon.ico'), faviconIco()]);
  want.push([path.join(OUT, 'sitemap.xml'), sitemap(pages())]);
  const same = (f, h) => fs.existsSync(f) && (Buffer.isBuffer(h) ? fs.readFileSync(f).equals(h) : fs.readFileSync(f, 'utf8') === h);
  const diff = want.filter(([f, h]) => !same(f, h)).map(([f]) => path.relative(OUT, f));
  if (check) {
    if (diff.length) { console.error('官網頁面和 tools/site-build.js 不一致，請執行 node tools/site-build.js：' + diff.join('、')); process.exit(1); }
    console.log('官網頁面與產生程式一致（' + (want.length - 2) + ' 頁＋favicon＋sitemap）');
    return;
  }
  want.forEach(([f, h]) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, h); });
  console.log('已產生官網 ' + (want.length - 2) + ' 頁＋favicon＋sitemap' + (diff.length ? '（更新：' + diff.join('、') + '）' : '（沒有變動）'));
}

if (require.main === module) build(process.argv.includes('--check'));
module.exports = { SIGNUP_PREP, UNITS, pages, render, SITE_URL, qrProblem, AGE_GUIDE, GLOSSARY, PHOTO_SLOTS, photoFile, photoProblem, WELCOME_CARDS, JOIN_FAQ, PLACE, PLACE_NOTE, sitemap, SITEMAP_SKIP, SEARCH_VERIFY };
